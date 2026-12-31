// Dùng cùng điều kiện cho số đếm, danh sách gần đây và bộ lọc Đơn hàng.
export const stateOf=o=>o.state||o.stock?.state||o.stock;
export const needsReview=o=>o.review||o.refund>0||o.unheldPayment||o.deposit?.review;
export const held=o=>o.status==='confirmed'&&stateOf(o)==='held';
export const packable=o=>held(o)&&!needsReview(o)&&(!o.deposit||o.deposit.ready&&!o.deposit.temporary);

export function orderStatus(r) {
  const state=stateOf(r);
  if(r.status==='cancelled')return 'cancelled';
  if(needsReview(r))return 'review';
  if(r.moving||r.stock?.parcels?.some(p=>p.transit))return 'moving';
  if(held(r)&&r.deposit&&!r.deposit.ready)return 'deposit';
  if(state==='held')return r.stage==='ready'?'ready':'packing';
  if(state==='shipped'||state==='released')return state;
  return r.status;
}

export function matchesStatus(row,state) {
  if(!state||row.status===state)return true;
  if(state==='review')return !!needsReview(row);
  if(state==='packing'||state==='ready')return packable(row)&&(state==='ready')===(row.stage==='ready');
  return orderStatus(row)===state;
}

export const newestFirst=(a,b)=>new Date(b.updated||b.createdAt)-new Date(a.updated||a.createdAt)||
  (b.id??0)-(a.id??0)||b.number-a.number;
