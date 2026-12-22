import {check,text} from '../orders/validation.js';

export function count(n,min=0) {
  check(Number.isSafeInteger(n) && n>=min && n<=1000000,'QUANTITY','Kiểm tra số lượng nguyên từ '+min+' đến 1.000.000.');
  return n;
}
export function money(n) {
  check(Number.isSafeInteger(n) && n>=0 && n<=9000000000000,'COST','Kiểm tra số tiền VND nguyên, tối đa 9.000 tỷ.');
  return n;
}
export const optional=n=>n==null?null:money(n);
export const times=(n,price)=>n===0?0:price==null?null:money(Number(BigInt(count(n))*BigInt(money(price))));
export const sum=list=>list.reduce((total,v)=>money(total+money(v)),0);
export const plus=(a,b)=>a===null || b===null?null:money(a+b);
// Chỉ làm tròn lúc chuyển giá trị. Lần chuyển cuối lấy toàn bộ phần dư.
export function portion(value,n,total) {
  if(!n) return 0;
  check(n<=total && n>0,'QUANTITY','Số lượng vượt phần còn lại.');
  if(value===null || n===total) return value;
  return money(Number((2n*BigInt(value)*BigInt(n)+BigInt(total))/(2n*BigInt(total))));
}
export function allocate(value,weights) {
  if(!value) return weights.map(()=>0);
  const total=BigInt(sum(weights));
  check(total>0,'BASIS','Tổng trị giá bằng 0. Chọn phân bổ theo số lượng.');
  const parts=weights.map((w,i)=>{
    const p=BigInt(w)*BigInt(money(value));
    return {i,amount:Number(p/total),rem:p%total};
  });
  const result=parts.map(p=>p.amount);
  let left=value-sum(result);
  for (const p of parts.sort((a,b)=>a.rem===b.rem?a.i-b.i:a.rem>b.rem?-1:1)) {
    if (!left--) break;
    result[p.i]++;
  }
  return result;
}
export function debt(d) {
  const paid=optional(d.paid),payable=optional(d.payable);
  check(paid===null || payable===null || paid<=payable,'DEBT','Đã trả không được vượt số phải trả cho nhà cung cấp.');
  return {payable,paid};
}
export function preview(d) {
  check(Array.isArray(d.lines) && d.lines.length>0 && d.lines.length<=200,'LINES','Phiếu cần từ 1 đến 200 dòng.');
  const skus=new Set();
  const rows=d.lines.map(l=>{
    const sku=text(l.sku,40,true);
    check(sku===l.sku && !skus.has(sku),'SKU','Gộp các dòng trùng SKU '+sku+' trước khi ghi.');
    skus.add(sku);
    if(l.ordered!=null) count(l.ordered);
    check(count(l.good)+count(l.pending)+count(l.bad)===count(l.received,1),'QUANTITY',sku+' · Tốt, chờ kiểm và lỗi phải khớp thực nhận.');
    const base=money(times(l.received,money(l.price))-money(l.discount??0));
    return {sku,base};
  });
  debt(d);
  const basis=d.basis??'value';
  check(['quantity','value'].includes(basis));
  const quantities=d.lines.map(l=>l.received);
  const discount=allocate(money(d.discount??0),basis==='quantity'?quantities:rows.map(l=>l.base));
  const net=rows.map((l,i)=>money(l.base-discount[i]));
  const fee=allocate(money(d.fee??0),basis==='quantity'?quantities:net);
  const lines=rows.map(({sku,base},i)=>{
    const l=d.lines[i],value=money(net[i]+fee[i]);
    const [goodValue,pendingValue,badValue]=allocate(value,[l.good,l.pending,l.bad]);
    return {sku,base,discount:discount[i],fee:fee[i],value,goodValue,pendingValue,badValue};
  });
  return {lines,total:sum(lines.map(l=>l.value))};
}
