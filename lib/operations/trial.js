import {randomUUID,randomBytes} from 'node:crypto';
import {EventEmitter} from 'node:events';
import {mkdir,writeFile} from 'node:fs/promises';
import {WebcastEvent} from 'tiktok-live-connector';
import {check} from '../orders/validation.js';
import {createStore} from '../orders/store.js';
import {context} from '../phase3/context.js';
import {finance} from '../finance/service.js';
import {checkout,web} from '../web/service.js';
import {localOwner} from './accounts.js';
import {prepareSimulator} from '../phase3/demo.js';

export function trialConnection(channel) {
  const emitter=new EventEmitter(),roomId='41001';
  emitter.connect=async()=>{
    for(const [i,content] of ['A01 hồng 90 x2 + N01','A01 100','A01 + N01','A01 hồng 90 x2 + N01'].entries())
      emitter.emit(WebcastEvent.CHAT,{user:{id:String(500+i),displayId:'mau_'+i,nickname:['Mẹ Bông','Mẹ Na','Mẹ Mít','Mẹ Thỏ'][i]},
        content,common:{roomId,msgId:String(40001+i)}});
    return {isConnected:true,roomId,roomInfo:{data:{id_str:roomId,owner:{id_str:'910123',display_id:'shop_nghiemthu'}}}};
  };
  emitter.disconnect=async()=>{};
  return emitter;
}

// Lệnh cục bộ riêng, tuyệt đối không gọi từ máy chủ bán hoặc từ một request.
export async function trialOwner(db) {
  check(db.target==='acceptance','TARGET');
  const file=new URL('../../.runtime/gd4/dang-nhap-thu.txt',import.meta.url);
  const channel='shop_nghiemthu';
  const exists=await db.transaction(async tx=>(await tx.query('SELECT 1 FROM shop_accounts WHERE channel=$1',[channel])).rowCount,true);
  if(exists)return;
  const password=randomBytes(18).toString('base64url');
  await mkdir(new URL('.',file),{recursive:true,mode:0o700});
  await writeFile(file,'Chỉ dùng cho nghiệm thu cô lập trên máy này.\nTên đăng nhập    chushop\nMật khẩu         '+password+
    '\nHãy đổi mật khẩu trong Tài khoản và xóa tệp sau khi vào thử.\n',{mode:0o600,flag:'wx'});
  await localOwner(db,channel,'chushop',password,{displayName:'Chủ shop thử'});
}

export async function seedTrial(db,channel) {
  check(db.target==='acceptance' && channel==='shop_nghiemthu','TARGET');
  const store=createStore(db,{operations:true});
  const room={channel,roomId:'41001'};
  const request=()=>context(db,channel,{role:'owner',actor:'Chủ shop thử',store});
  const action=(op,data)=>({op,id:randomUUID(),data});
  const samples=[
    ['A01','Bộ Gấu','Hồng','90',120000,'Đồ bộ'],['A01','Bộ Gấu','Hồng','100',120000,'Đồ bộ'],
    ['N01','Nón mây','Kem','',75000,'Phụ kiện'],['V01','Váy Cúc họa mi','Trắng','100',145000,'Váy'],
    ['Y01','Yếm Vịt con','Vàng','90',95000,'Đồ liền'],['A02','Bộ Sọc thủy thủ','Xanh','100',135000,'Đồ bộ'],
    ['T01','Túi Cáo nhỏ','Cam','',85000,'Phụ kiện'],['V02','Váy Dâu sữa','Hồng','90',150000,'Váy']
  ].map(([code,name,color,size,price,category])=>({code,name,color,size,price,category,sku:code==='A01'?'A01-H-'+size:code}));
  const complete=await db.transaction(async tx=>(await tx.query("SELECT 1 FROM shop_audit WHERE channel=$1 AND action='trial.ready'",[channel])).rowCount,true);
  if(complete)return;
  const existing=await store.open(room);
  for(const {code,name,color,size,price,sku} of samples)if(!existing.catalog.some(v=>v.sku===sku))
    await store.write(room,action('catalog',{code,name,color,size,price,sku,active:true,aliases:[]}));
  const {stamp,version,catalog}=await store.stockView(channel);
  const has=async(table)=>db.transaction(async tx=>(await tx.query('SELECT 1 FROM '+table+' WHERE channel=$1 LIMIT 1',[channel])).rowCount,true);
  if(!await has('stock_settings'))await store.stockWrite(channel,action('open',{stamp,version,
    startedAt:new Date(Date.now()-60000).toISOString(),minutes:null,orders:[],external:[],debts:[],
    lines:catalog.map(v=>({sku:v.sku,good:v.sku==='V02'?2:14,cost:60000}))}));
  if(!await has('finance_entries')) {
    const data={version:0,cash:2000000,bank:2000000,initialCapital:10000000,contributed:0,withdrawn:0,
      otherAssets:0,otherPayables:0,otherReceivables:0};
    const preview=await finance(request(),'preview',data);
    await finance(request(),'open',{...data,stamp:preview.stamp,verified:true});
  }
  if(!await has('web_settings'))await web(request(),'save',{version:0,name:'Tiem Sua Kid',enabled:true,
    policy:{contact:'Liên hệ tại máy thử',delivery:'Không giao hàng thật',returns:'Thử nhận đổi tại shop',privacy:'Chỉ dùng liên hệ giả'},
    products:[...Map.groupBy(samples,s=>s.code)].map(([code,items])=>({code,category:items[0].category,
      description:items[0].name+' · Bộ sưu tập dùng thử tại máy.',chart:'Size 90 · 10–12 kg\nSize 100 · 12–15 kg',
      variants:items.map(({sku,price})=>({sku,price,min:8,max:16,enabled:true}))}))});
  await prepareSimulator(request());
  for(const [source,recipient,phone,lines] of [
    ['web','Mẹ Bông','0900000011',[['A01-H-90',2,120000]]],
    ['zalo','Mẹ Na','0900000022',[['A01-H-100',1,120000],['N01',1,75000]]]
  ])await checkout(request(),source,{requestId:source==='web'?'f18ff5ba-7d4a-4d7f-8246-54dd078acb65':'9a043f02-d907-430e-a924-b3ccaf4b8953',
    contact:{recipient,phone,address:'Địa chỉ giả tại Đà Nẵng',note:'Đơn dùng thử'},
    lines:lines.map(([sku,quantity,price])=>({sku,quantity,price}))});
  await db.transaction(tx=>tx.query(`INSERT INTO shop_audit(id,channel,actor,action,object_id,outcome)
    VALUES($1,$2,'local','trial.ready','','ok')`,[randomUUID(),channel]));
}
