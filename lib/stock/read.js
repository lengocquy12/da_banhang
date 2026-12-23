import {balance,settings,digest,code,fields} from './ledger.js';
import {variantIssues} from './identity.js';
import {ordinaryStep,splitPending} from './pending.js';
import {sourceIssues} from './sources.js';
import {lots} from './orders.js';
import {catalogFor} from '../orders/validation.js';

export async function openingInfo(q,channel) {
  const rows=await q(`SELECT m.id,m.version,m.stage,l.sku,l.name,l.color,l.size,l.quantity,l.position FROM managed_orders m
    JOIN managed_lines l ON l.order_id=m.id AND l.version=m.version
    WHERE m.channel=$1 AND m.status='confirmed' ORDER BY m.id,l.position`,[channel]);
  const map=new Map();
  for (const {id,version,stage,...line} of rows) {
    if(!map.has(id)) map.set(id,{id,code:code(id),version,stage,lines:[]});
    map.get(id).lines.push(line);
  }
  const orders=[...map.values()];
  const variants=await q('SELECT sku,code,color,size,active FROM draft_variants WHERE channel=$1 ORDER BY sku',[channel]);
  for(const o of orders)o.issues=variantIssues(o.id,o.lines,variants);
  return {orders,stamp:digest([orders,variants])};
}
export async function stockView(q,channel) {
  const cfg=await settings(q,channel);
  const enabled=!!cfg.startedAt;
  const [row]=await q('SELECT opening FROM stock_settings WHERE channel=$1',[channel]);
  const opening=row?.opening??null;
  const counts=await q('SELECT * FROM stock_balances WHERE channel=$1',[channel]);
  const bySku=new Map(counts.map(r=>[r.sku,balance(r)]));
  const holds=await q('SELECT sku,order_id,quantity FROM stock_holds WHERE channel=$1 AND quantity>0 ORDER BY order_id',[channel]);
  const pending=await q('SELECT sku,sum(pending)::int AS qty FROM stock_parcels WHERE channel=$1 AND pending>0 GROUP BY sku',[channel]);
  const catalog=(await catalogFor(q,channel,null)).map(v=>{
    const b=bySku.get(v.sku)??balance(v);
    return {...v,...b,available:b.good===null?null:b.good-b.held,returnPending:pending.find(p=>p.sku===v.sku)?.qty??0,
      holds:holds.filter(h=>h.sku===v.sku).map(h=>({code:code(h.order_id),quantity:h.quantity}))};
  });
  for(const v of catalog) if(v.returnPending) {
    const {qty,value,returnValue}=await splitPending(q,channel,v);
    v.pendingSplit={qty,value,returnValue};
  }
  return {...cfg,enabled,opening,catalog,...(enabled?{stamp:'',orders:[]}:await openingInfo(q,channel)),
    debts:opening?.debts??[],parcels:await lots(q,channel,null),
    suppliers:await q('SELECT code,name,contact,active,version FROM stock_suppliers WHERE channel=$1 ORDER BY code',[channel]),
    receipts:await q('SELECT id,number,version,posted,data,result FROM stock_receipts WHERE channel=$1 ORDER BY number DESC',[channel])};
}
export async function history(q,channel,sku) {
  return q(`SELECT number,op,recorded_at AS "recordedAt",occurred_at AS "occurredAt",reason,source,order_id AS "orderId",
    order_version AS "orderVersion",receipt_id AS "receiptId",after_state AS after,delta,detail
    FROM stock_movements JOIN stock_documents USING(channel,number) WHERE channel=$1 AND sku=$2 ORDER BY number DESC,seq DESC`,[channel,sku]);
}
// Chỉ đọc. Tính lại từ bút toán, đơn phiên bản hiện hành, giữ và từng dòng vận chuyển.
export async function reconcile(q,channel) {
  const issues=new Set(await sourceIssues(q,channel)),sums=new Map();
  const regular=new Map();
  const movements=await q('SELECT sku,number,delta,after_state,detail,op FROM stock_movements JOIN stock_documents USING(channel,number) WHERE channel=$1 ORDER BY number,seq',[channel]);
  for(const {sku,number,delta,after_state:after,detail,op} of movements) {
    const s=sums.get(sku)??{version:0};
    const normal=regular.get(sku)??{qty:0,value:0};
    if(op==='adjust' && ['pass','fail'].includes(detail.kind)) {
      const field=detail.kind==='pass'?'goodValue':'badValue';
      if(normal.value!=null && s[field]!=null && after[field]==null) {
        issues.add(sku+' · Phiếu '+number+' làm mất vốn đã biết khi kiểm hàng thường. Cần đối chiếu chứng từ gốc.');
      }
    }
    regular.set(sku,ordinaryStep(normal,{op,detail,delta}));
    for(const k of fields) {
      s[k]=delta[k]===null?null:(s[k]??0)+delta[k];
      if(s[k]!==after[k]) issues.add(sku+' · Phiếu '+number+' lệch '+k);
    }
    if(++s.version!==detail.version) issues.add(sku+' · Sai thứ tự bút toán '+number);
    sums.set(sku,s);
  }
  const parcels=await q('SELECT * FROM stock_parcels WHERE channel=$1',[channel]);
  const holds=await q('SELECT * FROM stock_holds WHERE channel=$1 AND quantity>0',[channel]);
  const rows=await q('SELECT * FROM stock_balances WHERE channel=$1',[channel]);
  for(const row of rows) {
    const b=balance(row),sku=b.sku,s=sums.get(sku);
    if(!s || [...fields,'version'].some(k=>b[k]!==s[k])) issues.add(sku+' · Sổ phát sinh khác số dư');
    if(b.held!==holds.filter(h=>h.sku===sku).reduce((n,h)=>n+h.quantity,0)) issues.add(sku+' · Sai lượng giữ');
    const parts=parcels.filter(p=>p.sku===sku);
    const ordinary=regular.get(sku)??{qty:0,value:0};
    const waiting=parts.filter(p=>p.pending);
    if(ordinary.qty+waiting.reduce((n,p)=>n+p.pending,0)!==b.pending ||
      waiting.reduce((n,p)=>n==null||p.amounts.pending==null?null:n+p.amounts.pending,ordinary.value)!==b.pendingValue) {
      issues.add(sku+' · Sai lượng hoặc vốn chờ kiểm thường và hàng hoàn');
    }
    for(const k of ['transit','returning','pending']) {
      const qty=parts.reduce((n,p)=>n+p[k],0);
      if(k==='pending'?qty>b[k]:qty!==b[k]) issues.add(sku+' · Sai lượng '+k);
      if(k!=='pending' && b[k+'Value']!==null && parts.every(p=>p.amounts[k]!=null)
          && b[k+'Value']!==parts.reduce((n,p)=>n+p.amounts[k],0)) issues.add(sku+' · Sai giá trị '+k);
    }
  }
  for(const order of (await openingInfo(q,channel)).orders) {
    for(const issue of order.issues)issues.add(issue);
  }
  const mismatch=await q(`WITH demand AS (
      SELECT m.id,l.sku,sum(l.quantity) qty FROM managed_orders m JOIN stock_orders s ON s.channel=m.channel AND s.order_id=m.id
      JOIN managed_lines l ON l.order_id=m.id AND l.version=m.version
      WHERE m.channel=$1 AND m.status='confirmed' AND s.state='held' GROUP BY m.id,l.sku
    ), actual AS (SELECT order_id id,sku,quantity qty FROM stock_holds WHERE channel=$1 AND quantity>0)
    SELECT id,sku FROM demand FULL JOIN actual USING(id,sku) WHERE demand.qty IS DISTINCT FROM actual.qty`,[channel]);
  for(const {id,sku} of mismatch) issues.add(code(id)+' · '+sku+' khác số đã giữ');
  if((await settings(q,channel)).startedAt) {
    const lost=await q(`SELECT m.id FROM managed_orders m LEFT JOIN stock_orders h ON h.order_id=m.id AND h.channel=m.channel
      WHERE m.channel=$1 AND m.status='confirmed' AND (h.state IS NULL OR h.state='cancelled')`,[channel]);
    for(const {id} of lost) issues.add(code(id)+' · Chưa đối chiếu kho');
  }
  const bad=await q(`SELECT p.order_id,p.sku FROM stock_parcels p JOIN managed_lines l ON p.order_id=l.order_id
    AND p.order_version=l.version AND p.position=l.position WHERE p.channel=$1 AND (l.sku<>p.sku OR l.quantity<>p.quantity)`,[channel]);
  for(const p of bad)issues.add(code(p.order_id)+' · '+p.sku+' khác dòng bàn giao');
  for(const p of parcels) {
    const ms=movements.filter(m=>m.detail.parcel===p.id);
    const received=ms.filter(m=>m.detail.to==='pending').reduce((n,m)=>n+m.detail.quantity,0);
    if(received!==p.pending+p.passed+p.bad || ms[0]?.detail.cost!==NumberOrNull(p.cost) ||
       ms[0]?.detail.quantity!==p.quantity) issues.add(p.sku+' · Sai lô '+p.source);
  }
  return [...issues];
}
const NumberOrNull=v=>v===null?null:Number(v);
