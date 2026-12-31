import {randomUUID} from 'node:crypto';
import {createStore} from '../orders/store.js';
import {check,integer,text} from '../orders/validation.js';
import {count,money,times} from '../stock/cost.js';
import {settings} from '../stock/ledger.js';
import {openingInfo} from '../stock/read.js';
import {variantKey} from '../../client/stock-sources.js';
import {catalog,saveProducts} from './catalog.js';

const normalized=s=>s.normalize('NFKC').trim().replace(/\s+/gu,' ').toUpperCase();

function validate(data) {
  const name=text(data.name,100,true),price=integer(data.price),cost=money(data.cost);
  check(typeof data.publish==='boolean' && typeof data.image==='string');
  check(Array.isArray(data.variants) && data.variants.length && data.variants.length<=100,
    'LINES','Mỗi lần thêm từ 1 đến 100 dòng màu và size.');
  const seen=new Set();
  const variants=data.variants.map(row=>{
    check(row && typeof row==='object' && Object.keys(row).every(k=>['color','size','quantity'].includes(k)));
    const color=text(row.color,40),size=text(row.size,24),quantity=count(row.quantity);
    const key=variantKey({color,size});
    check(!seen.has(key),'VARIANT','Hai dòng trùng màu và size. Gộp số lượng vào một dòng.');
    seen.add(key);
    times(quantity,cost);
    return {color,size,quantity};
  });
  return {name,price,cost,variants};
}

// The shop row is already locked by web.write, including during retries and concurrent tabs.
async function nextCode(q,channel,name) {
  const existing=await q('SELECT code,name,aliases FROM draft_products WHERE channel=$1',[channel]);
  check(!existing.some(p=>normalized(p.name)===normalized(name)),'PRODUCT_EXISTS',
    'Đã có sản phẩm cùng tên. Xem lại trong Tồn kho để thêm màu hoặc size.');
  const skus=await q('SELECT sku FROM draft_variants WHERE channel=$1',[channel]);
  const used=new Set([...existing.flatMap(p=>[p.code,...p.aliases]),...skus.map(r=>r.sku)]
    .map(s=>normalized(s).split('-')[0]));
  let n=1,code;
  do {code='SP'+String(n++).padStart(3,'0');} while(used.has(code));
  return {code,empty:!existing.length && !skus.length};
}

async function recordCounts(q,channel,write,variants,cost,empty) {
  const cfg=await settings(q,channel);
  if(cfg.startedAt) {
    for(const {sku,quantity} of variants) {
      await write('adjust',{sku,kind:'count',quantity,version:0,cost,reason:'Kiểm đếm khi thêm sản phẩm'});
    }
    return false;
  }
  const {stamp,orders}=await openingInfo(q,channel);
  const [row]=await q('SELECT opening FROM stock_settings WHERE channel=$1',[channel]);
  const draft=row?.opening;
  // Only a genuinely empty shop can start tracking without reconciling older goods or orders.
  const start=empty && !orders.length && !draft && !cfg.version;
  const lines=variants.map(v=>({sku:v.sku,good:v.quantity,pending:0,bad:0,cost}));
  check(!draft || Array.isArray(draft.lines) && !draft.lines.some(l=>lines.some(v=>v.sku===l.sku)),
    'STALE','Cần kiểm tra lại nháp đầu kỳ trước khi thêm sản phẩm.');
  await write(start?'open':'openingDraft',{
    startedAt:new Date().toISOString(),minutes:cfg.minutes,orders:[],external:[],debts:[],
    ...draft,stamp,version:cfg.version,lines:[...(draft?.lines??[]),...lines]
  });
  return !start;
}

export async function createProduct(ctx,tx,q,data) {
  const {channel}=ctx;
  const {name,price,cost,variants}=validate(data);
  const {code,empty}=await nextCode(q,channel,name);
  variants.forEach((v,i)=>{v.sku=code+'-'+String(i+1).padStart(2,'0');});
  // Reuse the stock ledger on this transaction. A bad image or any failed count rolls it all back.
  const store=createStore({target:ctx.db.target,transaction:work=>work(tx)});
  const write=(op,data)=>store.stockWrite(channel,{op,id:randomUUID(),data});
  await write('sku',{code,name,aliases:[],variants,price,active:true});
  const pending=await recordCounts(q,channel,write,variants,cost,empty);

  // Invalidate older catalog forms without switching checkout on or replacing shop policies.
  await q(`INSERT INTO web_settings(channel,name,version,enabled) VALUES($1,'Tiem Sua Kid',1,false)
    ON CONFLICT(channel) DO UPDATE SET version=web_settings.version+1,updated_at=clock_timestamp()`,[channel]);
  await saveProducts(q,channel,[{code,image:data.image,variants:variants.map(({sku})=>({sku,enabled:data.publish}))}]);
  const published=data.publish && ctx.env?.SHOP_WEB_ENABLED!=='0' &&
    (await catalog(q,ctx,'web',variants.map(v=>v.sku))).products.length>0;
  return {code,name,variants,pending,published,quantity:variants.reduce((n,v)=>n+v.quantity,0)};
}
