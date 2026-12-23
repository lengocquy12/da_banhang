import {check} from '../orders/validation.js';
import {money,plus,portion,times} from './cost.js';

// Dựng riêng phần chờ thường từ các dòng bất biến, kể cả dữ liệu 004.
// Hàng hoàn luôn theo vốn còn lại trên dòng bàn giao, không bình quân với lô thường.
export function ordinaryStep(before,{op,detail,delta}) {
  if(detail.parcel)return before;
  const n=delta.pending;
  const qty=before.qty+n;
  if(op==='open' && Object.hasOwn(detail,'cost')) return {qty,value:times(qty,detail.cost)};
  if(op==='receipt' && n>0)return {qty,value:plus(before.value,detail.pendingValue??null)};
  if(op==='adjust' && detail.kind==='cost' && detail.bucket==='pending')return {qty,value:times(qty,detail.cost)};
  if(n<0 && before.qty>=-n) return {qty,value:!qty?0:before.value==null?null:
    money(before.value-portion(before.value,-n,before.qty))};
  return n===0?before:{qty,value:null};
}

export async function splitPending(q,channel,b,returns) {
  const parts=returns??await q('SELECT id,pending,amounts FROM stock_parcels WHERE channel=$1 AND sku=$2 AND pending>0',[channel,b.sku]);
  const qty=b.pending-parts.reduce((sum,p)=>sum+p.pending,0);
  check(qty>=0,'RECONCILE','Lệch số chờ kiểm của '+b.sku+'. Hãy đối chiếu nhật ký.');
  const returnValue=parts.reduce((v,p)=>plus(v,p.amounts.pending),0);
  let value=null;
  if(!qty)value=0;
  else if(b.pendingValue!=null && returnValue!=null)value=money(b.pendingValue-returnValue);
  else if(parts.length) {
    // Chỉ đọc nhật ký liên quan SKU khi tổng đã mất căn cứ vì có phần chưa biết.
    const rows=await q(`SELECT op,detail,delta FROM stock_movements JOIN stock_documents USING(channel,number)
      WHERE channel=$1 AND sku=$2 AND NOT (detail ? 'parcel') AND
        ((delta->>'pending')::int<>0 OR detail->>'bucket'='pending')
      ORDER BY number,seq`,[channel,b.sku]);
    const regular=rows.reduce(ordinaryStep,{qty:0,value:0});
    check(regular.qty===qty,'RECONCILE','Chưa xác minh được lượng chờ kiểm của '+b.sku+'. Hãy đối chiếu nhật ký.');
    value=regular.value;
  }
  return {qty,value,parts,returnValue};
}

export function afterParcel(parts,updated,bucket,base=0) {
  return parts.reduce((sum,p)=>p.id===updated.id?sum:plus(sum,p.amounts[bucket]),plus(base,updated.amounts[bucket]));
}
