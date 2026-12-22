import { shopPrice } from '../../public/rules.js';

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
  return q('SELECT v.*,p.name,p.aliases,l.price AS "livePrice",b.good-b.held AS available,s.started_at IS NOT NULL AS inventory,coalesce(b.version,0) AS "stockVersion" FROM draft_variants v JOIN draft_products p USING(channel,code) LEFT JOIN stock_balances b ON b.channel=v.channel AND b.sku=v.sku LEFT JOIN stock_settings s ON s.channel=v.channel LEFT JOIN draft_prices l ON l.scope=$2 AND l.sku=v.sku WHERE v.channel=$1 ORDER BY v.code,v.sku',[channel,scope]);
}

export function adjusted(data, base) {
  const price = integer(data.price);
  if (base !== null && price !== base) {
    check(data.confirmPrice === true && data.reason?.trim?.(), 'PRICE', 'Giá đã khác giá shop. Xác nhận và ghi lý do điều chỉnh.');
    return text(data.reason, 160, true);
  }
  return '';
}

// Mỗi dòng nguồn phải xuất hiện đúng một lần hoặc được bỏ có xác nhận.
// Mã vị trí do phân tích lại bình luận sinh ra, không phụ thuộc SKU khách chọn.
export function checkGroup(data,suggestion,catalog) {
  const slots=new Map(suggestion.lines.map(line=>[line.slot,line]));
  const decisions=[];
  const valid=(ok,message='Phiếu khác bình luận gốc. Kiểm tra lại từng món.')=>check(ok,'REVIEW',message);
  valid(Array.isArray(data.omitted??[]));
  for(const item of data.omitted??[]) {
    valid(item?.confirmed===true && slots.delete(item.slot));
    decisions.push({slot:item.slot,action:'omit',sku:suggestion.lines.find(line=>line.slot===item.slot).choice?.sku??null});
  }
  for(const item of data.lines) {
    valid(item && typeof item==='object');
    const {slot,action,sku,quantity,price,interpretation}=item;
    const variant=catalog.find(v=>v.active && v.sku===sku);
    if (action==='add') {
      valid(slot==null && item.confirmed===true && (variant || !sku));
    } else {
      const source=slots.get(slot);
      valid(source && slots.delete(slot));
      valid(action==='keep' || (action==='edit' && item.confirmed===true));
      valid(variant || (!sku && source.unknown),'Chọn SKU đang bán cho món đã nhận diện.');
      if (action==='keep') {
        valid(source.unknown || source.matches.some(v=>v.sku===sku),'Chọn đúng mẫu, màu và size hoặc bấm Sửa.');
        valid(source.missing.includes('quantity') || quantity===source.quantity);
        if (source.ambiguous) {
          valid(interpretation==='price' || (interpretation==='size' && variant.size===source.sizeToken),'Cần phân biệt giá và size.');
        }
        if (source.note && !source.unknown) valid(item.acceptNote===true,'Kiểm tra lại thông tin món hàng.');
      }
      valid(!interpretation || (source.ambiguous && ['price','size'].includes(interpretation)));
      const asked=source.ambiguous && interpretation==='price'?source.alternative:source.price;
      if (variant && asked!=null && asked!==shopPrice(variant)) {
        valid(item.acceptPrice===true,'Xác nhận chênh lệch giá của món này.');
      }
    }
    if (variant && price!==shopPrice(variant)) valid(action!=='keep','Bấm Sửa để thay đơn giá.');
    decisions.push({slot:slot??null,action,sku:sku??null,interpretation:interpretation??null,
      more:item.more===true,acceptPrice:item.acceptPrice===true});
  }
  valid(slots.size===0,'Còn món chưa xử lý. Chỉ bỏ món sau khi xác nhận.');
  return decisions;
}
