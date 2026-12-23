import {sourceKey} from '../../client/stock-sources.js';
import {createHash} from 'node:crypto';
import {check,text} from '../orders/validation.js';
import {count,plus,optional,portion} from './cost.js';

export const buckets=['good','pending','bad','transit','returning'];
export const fields=[...buckets,'held',...buckets.map(k=>k+'Value')];
export const uuid=s=>typeof s==='string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(s);
export const key=s=>sourceKey(text(s,100,true));
export const code=id=>'DH'+String(id).padStart(6,'0');
export const digest=data=>createHash('sha256').update(JSON.stringify(data,(_,v)=>
  v && typeof v==='object' && !Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v)).digest('hex');
export const stale=ok=>check(ok,'STALE','Đã có thay đổi. Đối chiếu phiên bản mới trước khi lưu.');
export function instant(s) {
  check(typeof s==='string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d{1,3})?)?(Z|\+07:00)$/.test(s)
    && Number.isFinite(Date.parse(s)) && Date.parse(s)<=Date.now()
    && new Date(s.slice(0,10)).toISOString().slice(0,10)===s.slice(0,10),'TIME','Kiểm tra lại thời điểm thực tế theo giờ Việt Nam.');
  return new Date(s).toISOString();
}
export async function settings(q,channel) {
  const [row]=await q('SELECT version,started_at AS "startedAt",minutes FROM stock_settings WHERE channel=$1',[channel]);
  return row??{version:0,minutes:null,startedAt:null};
}
export function balance(row) {
  const b={sku:row.sku,code:row.code,color:row.color,size:row.size,version:row.version??0,held:row.held??0};
  for(const k of buckets) {
    b[k]=row[k]??(k==='good'?null:0);
    b[k+'Value']=row[k+'_value']==null?(b[k]===0?0:null):Number(row[k+'_value']);
  }
  return b;
}
export function put(b,k,n,value) {
  if(!n) return;
  check(b[k]!==null,'UNCHECKED',b.sku+' chưa kiểm kê. Nhập số đếm trước khi tăng tồn.');
  b[k]=count(b[k]+count(n));
  b[k+'Value']=plus(b[k+'Value'],optional(value));
}
export function take(b,k,n,value=undefined) {
  check(b[k]!=null && b[k]>=count(n,1),'QUANTITY',b.sku+' không đủ số lượng để xử lý.');
  const total=b[k+'Value'];
  const part=value===undefined?portion(total,n,b[k]):value;
  b[k]-=n;
  b[k+'Value']=!b[k]?0:total==null||part==null?null:optional(total-part);
  return part;
}
const snapshot=b=>Object.fromEntries(fields.map(k=>[k,b[k]]));
export function document(q,channel,request) {
  const entries=[],balances=new Map();
  const doc={q,channel,op:request.op,source:'',reason:'',payload:request.data??{},answer:{},
    async lock(skus) {
      const list=[...new Set(skus)].sort();
      if(!list.length) return;
      const rows=await q(`SELECT v.sku,v.code,v.color,v.size,b.version,b.good,b.held,b.pending,b.bad,b.transit,b."returning",
          b.good_value,b.pending_value,b.bad_value,b.transit_value,b.returning_value
        FROM draft_variants v LEFT JOIN stock_balances b USING(channel,sku)
        WHERE v.channel=$1 AND v.sku=ANY($2::text[]) ORDER BY v.sku FOR UPDATE OF v`,[channel,list]);
      await q('SELECT sku FROM stock_balances WHERE channel=$1 AND sku=ANY($2::text[]) ORDER BY sku FOR UPDATE',[channel,list]);
      check(rows.length===list.length,'SKU','SKU không có trong danh mục shop hoặc đã thay đổi.');
      for (const row of rows) balances.set(row.sku,balance(row));
    },
    get(sku) {
      check(balances.has(sku),'SKU','Không tìm thấy SKU trong phiếu.');
      return balances.get(sku);
    },
    move(sku,detail,apply) {
      const b=doc.get(sku), before=snapshot(b);
      apply(b);
      check(b.held>=0 && b.held<=(b.good??0),'HELD',sku+' không đủ hàng tốt cho phần đã giữ.');
      b.version++;
      const after=snapshot(b);
      const delta=Object.fromEntries(fields.map(k=>[k,after[k]==null?null:after[k]-(before[k]??0)]));
      entries.push({sku,delta,after,detail:{...detail,version:b.version}});
    },
    async finish() {
      const skus=[...new Set(entries.map(l=>l.sku))].sort();
      for(const sku of skus) {
        const b=balances.get(sku);
        await q(`INSERT INTO stock_balances(channel,sku,code,color,size,version,good,held,pending,bad,transit,"returning",
          good_value,pending_value,bad_value,transit_value,returning_value)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
          ON CONFLICT(channel,sku) DO UPDATE SET version=excluded.version,good=excluded.good,held=excluded.held,
          pending=excluded.pending,bad=excluded.bad,transit=excluded.transit,"returning"=excluded."returning",
          good_value=excluded.good_value,pending_value=excluded.pending_value,bad_value=excluded.bad_value,
          transit_value=excluded.transit_value,returning_value=excluded.returning_value`,
          [channel,sku,b.code,b.color,b.size,b.version,b.good,b.held,b.pending,b.bad,b.transit,b.returning,...buckets.map(k=>b[k+'Value'])]);
      }
      const answer={...doc.answer,skus};
      const [saved]=await q(`INSERT INTO stock_documents(channel,request_id,fingerprint,op,source,event_key,order_id,order_version,
        receipt_id,reason,occurred_at,payload,answer) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,coalesce($11::timestamptz,clock_timestamp()),$12,$13)
        RETURNING number,answer`,[channel,request.id,digest([request.op,request.data]),doc.op,doc.source,doc.event??null,
        doc.orderId??null,doc.orderVersion??null,doc.receiptId??null,doc.reason,doc.at??null,JSON.stringify(doc.payload),JSON.stringify(answer)]);
      for(const [i,l] of entries.entries()) {
        await q('INSERT INTO stock_movements VALUES($1,$2,$3,$4,$5,$6,$7)',
          [channel,saved.number,i+1,l.sku,JSON.stringify(l.delta),JSON.stringify(l.after),JSON.stringify(l.detail)]);
      }
      return {...saved.answer,number:saved.number};
    }
  };
  return doc;
}
