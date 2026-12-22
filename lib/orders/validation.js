export class OrderError extends Error {
  constructor(code,message) { super(message); this.code=code; }
}
export function check(condition,code='INVALID',message='Kiểm tra lại thông tin vừa nhập.') {
  if (!condition) throw new OrderError(code,message);
}
export function text(value,limit=100,required=false) {
  check(typeof value==='string' && value.length<=limit && (!required || value.trim()) && !value.includes('\0'));
  return value.trim();
}
export function integer(value,max=100000000) {
  check(Number.isSafeInteger(value) && value>0 && value<=max,'NUMBER','Giá và số lượng phải là số nguyên dương trong giới hạn.');
  return value;
}
export function reason(data) {
  check(typeof data.reason==='string' && data.reason.trim(),'REASON','Hãy ghi lý do trước khi lưu.');
  return text(data.reason,240,true);
}

export async function catalogFor(q,channel,scope) {
  return q('SELECT v.*,p.name,p.aliases,l.price AS "livePrice" FROM draft_variants v JOIN draft_products p USING(channel,code) LEFT JOIN draft_prices l ON l.scope=$2 AND l.sku=v.sku WHERE v.channel=$1 ORDER BY v.code,v.sku',[channel,scope]);
}
