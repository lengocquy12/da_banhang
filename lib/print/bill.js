import {check} from '../orders/validation.js';
import {settings} from '../stock/ledger.js';
import {orderStock} from '../stock/orders.js';
import {calculateDeposit,depositFor} from '../pay/deposit.js';

export const clean=value=>String(value??'').normalize('NFC').replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu,' ').replace(/\s+/gu,' ').trim();
const vnd=new Intl.NumberFormat('vi-VN');
const money=v=>vnd.format(v)+'đ';
const date=new Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit',
  hour:'2-digit',minute:'2-digit',hourCycle:'h23'});

// Lịch sử mô phỏng được dựng từ phiếu bất biến. Không dùng đường đọc này để cấp phép in.
export async function snapshot(q,channel,id,version,shipping=false) {
  const [row]=await q(`SELECT s.snapshot,s.created_at AS at FROM managed_slips s
    JOIN managed_orders m ON m.id=s.order_id WHERE m.channel=$1 AND m.id=$2 AND s.version=$3`,[channel,id,version]);
  check(row && row.snapshot.channel===channel && row.snapshot.version===version,'SLIP','Không có phiếu khớp phiên bản đơn.');
  const {roomId,number,code,slipCode,total,net,due,refund,lines}=row.snapshot;
  const [policy]=await q('SELECT fixed,waiver_version FROM order_deposits WHERE channel=$1 AND order_id=$2',[channel,id]);
  const deposit=policy?calculateDeposit(total,policy.fixed,net,!!policy.waiver_version&&policy.waiver_version<=version,due):null;
  // Chỉ nối thông tin giao của phiên bản đã chốt. Không sao chép liên hệ vào
  // lịch sử lệnh, phiếu bán công khai, ghi chú, tên tài liệu hoặc log Windows.
  let delivery;
  if(shipping) {
    const [c]=await q(`SELECT recipient,phone,address FROM managed_contacts
      WHERE order_id=$1 AND version<=$2 ORDER BY version DESC LIMIT 1`,[id,version]);
    check(c?.recipient && c.phone && c.address,'BILL_REVIEW','Thiếu thông tin giao hàng trên bản chốt.');
    delivery={recipient:clean(c.recipient),phone:clean(c.phone),address:clean(c.address)};
  }
  return {channel:clean(channel),roomId:clean(roomId),source:row.snapshot.source??'tiktok_live',number,code:clean(code),slipCode:clean(slipCode),version,
    ...(shipping?{delivery}:{}),...(deposit?{deposit}:{}),
    currentVersion:version,at:row.at,total,net,due,refund,
    lines:lines.map(({sku,name,quantity,price})=>({sku:clean(sku),name:clean(name),quantity,price}))};
}

// Mọi đường in cho khách, kể cả in lại thủ công, đều phải qua cùng điều kiện.
export async function currentBill(q,channel,id,version,{shipping=false,auto=false}={}) {
  const [order]=await q('SELECT version,status FROM managed_orders WHERE channel=$1 AND id=$2',[channel,id]);
  check(order?.status!=='cancelled','CANCELLED','Đơn đã hủy. Không thể in bill.');
  check(order?.status==='confirmed','STATUS','Cần xác nhận đơn trước khi in bill.');
  const d=await depositFor(q,channel,id);
  check(!d?.temporary,'BILL_REVIEW','Đơn web chưa được xác nhận sau cọc.');
  // Chỉ lúc giành lệnh tự in còn chờ mới được cập nhật phần tiền của cùng bill.
  if(order.version!==version) {
    const stageOnly=shipping && auto && order.version>version &&
      !(await q("SELECT 1 FROM managed_journal WHERE order_id=$1 AND version>$2 AND op<>'stage' LIMIT 1",[id,version])).length;
    if(!stageOnly && d && shipping && auto && order.version>version && !d.review && d.ready) {
      const [updates]=await q(`SELECT count(*) FILTER (WHERE j.op='receive')::int AS received,
          bool_and(j.op='stage' OR (j.op='receive' AND p.id IS NOT NULL AND p.direction='in' AND p.method='bank')) AS clean
        FROM managed_journal j LEFT JOIN managed_payments p USING(order_id,version)
        WHERE j.order_id=$1 AND j.version>$2 AND j.version<=$3`,[id,version,order.version]);
      check(updates.clean && updates.received>0,'STALE','Đối chiếu phiên bản đơn trước khi in.');
      version=order.version;
    } else check(stageOnly,'STALE','Đơn đã thay đổi. Tải lại trước khi in bill.');
  }
  const bill=await snapshot(q,channel,id,version,shipping);
  bill.currentVersion=order.version;
  if((await settings(q,channel)).startedAt){
    const stock=await orderStock(q,channel,id);
    const held=new Map(stock?.holds.map(h=>[h.sku,h.quantity]));
    for(const l of bill.lines)held.set(l.sku,(held.get(l.sku)??0)-l.quantity);
    const ready=stock?.state==='held' && (!stock.overdue || bill.net>0 || d?.waived) && [...held.values()].every(v=>v===0);
    const shipped=stock?.state==='shipped' && stock.parcels.length===bill.lines.length &&
      stock.parcels.every(p=>p.transit+p.delivered===p.quantity);
    check(ready || shipped,'BILL_REVIEW','Đơn thiếu hàng giữ, đã nhả, đã đối chiếu hoặc có hàng hoàn. Kiểm tra trước khi in.');
  }
  return bill;
}

export function rowsFor(bill,{practice,origin,paper}) {
  const rows=[];
  const line=(kind,text='',right)=>rows.push(right===undefined?{kind,text}:{kind,text,right});
  if(practice)line('center','THỰC HÀNH · DỮ LIỆU GIẢ');
  if(origin==='test'){
    line('title','IN THỬ');
    line('center','Máy in bill · '+paper+' mm');
    line('edge');
    line('strong','Bộ Gấu · Hồng · size 90');
    line('pair','2 × 65.000đ','130.000đ');
    line('total','Tổng 2 món','130.000đ');
    line('center','Kiểm tra dấu tiếng Việt và hai mép');
    line('edge');
    return rows;
  }
  line('center','@'+bill.channel);
  line('center',bill.source==='web'?'Website':bill.source==='zalo'?'Zalo':bill.source==='manual'?'Tại shop':'TikTok LIVE');
  line('title','PHIẾU BÁN HÀNG');
  if(origin==='reprint')line('center','BẢN IN LẠI');
  line('center',bill.slipCode);
  line('pair','Khách','#'+String(bill.number).padStart(3,'0'));
  line('pair','Ngày',date.format(new Date(bill.at)));
  if(bill.delivery) {
    line('rule');
    line('strong','Giao cho '+bill.delivery.recipient);
    line('text','Điện thoại '+bill.delivery.phone);
    line('text','Địa chỉ '+bill.delivery.address);
  }
  let items=0;
  for(const l of bill.lines){
    items+=l.quantity;
    line('rule');
    line('strong',l.name.replace(/size (\S+)/gi,'size\u00a0$1'));
    line('text','SKU '+l.sku);
    line('pair',l.quantity+' × '+money(l.price),money(l.quantity*l.price));
  }
  line('rule');
  line('pair','Tổng '+items+' món',money(bill.total));
  line('pair','Đã nhận ròng',money(bill.net));
  if(bill.deposit && !bill.refund) {
    const d=bill.deposit;
    if(d.missing)line('strong','Chờ cọc · Còn thiếu '+money(d.missing));
    else line('strong',d.waived?'Đã miễn cọc':!bill.due?'Đã thanh toán đủ':
      d.received>d.target?'Trả trước thêm '+money(d.received-d.target):'Đã nhận cọc');
    line('total',d.missing?'COD dự kiến sau cọc':'Còn thu hộ',money(d.cod));
    line('text','Đối chiếu số thu hộ trên vận đơn khi giao.');
  } else line('total',bill.refund?'Cần hoàn':'Còn thu',money(bill.refund||bill.due));
  line('rule');
  line('center','Cảm ơn bạn đã mua hàng!');
  line('center','Phiếu bán hàng · Không phải hóa đơn');
  return rows;
}
