import QRCode from 'qrcode';
import {query} from '../orders/managed-read.js';
import {check} from '../orders/validation.js';
import {orderFor} from './shared.js';
import {qrInfo} from './request.js';

// Mã đơn nội bộ phải lấy từ token tra cứu web đã xác thực ở máy chủ.
// Khách chỉ nhận số tiền, hạn, trạng thái và cách thanh toán còn hiệu lực.
async function customer(ctx,q,row,orderId=row.order_id) {
  const order=await orderFor(q,ctx.channel,orderId),d=order.deposit;
  if(!d && !row?.guest_token)return null;
  const info=row?.guest_token?qrInfo(row,order,ctx):null;
  let state=info?.state??'creating';
  if(d) {
    if(order.status!=='confirmed' || order.stock==='released' || d.waived)state='invalid';
    else if(d.review)state='review';
    else if(d.ready && !d.missing)state='paid';
    else if(!order.held || order.overdue || row && d.requestId && d.requestId!==row.request_id ||
      !order.depositPolicy?.enabled)state='invalid';
  } else if(state==='creating')state='review';
  const pending=state==='pending';
  const data={state,amount:info?.amount??d.missing,expiresAt:info?.expiresAt??d?.expiresAt??null,
    provider:info?.provider??null,simulation:info?.simulation??false,checkout:pending?info.checkout:null,
    image:pending && row.qr?await QRCode.toDataURL(row.qr,{margin:4,width:320}):null};
  if(d) {
    const {target,received,cod,missing,ready,review,temporary,waived}=d;
    const shipped=order.stock==='shipped';
    const delivered=shipped && order.parcels.some(p=>p.delivered>0) && !order.parcels.some(p=>p.transit>0);
    data.shipped=shipped;
    data.delivered=delivered;
    data.purpose='deposit';
    data.deposit={target,received,cod:delivered?0:cod,missing,ready:ready&&!review,review,temporary,waived,shipped,delivered};
    if(pending) {
      const {bank,accountNumber,account,description,notice}=info;
      Object.assign(data,{bank,accountNumber,account,description,notice});
    }
  }
  return data;
}

export async function paymentForOrder(ctx,tx,orderId) {
  const q=query(tx);
  const [row]=await q(`SELECT * FROM pay_qr WHERE channel=$1 AND order_id=$2
    ORDER BY sequence_no DESC NULLS LAST,recorded_at DESC LIMIT 1`,[ctx.channel,orderId]);
  if(!row) {
    const [deposit]=await q('SELECT 1 FROM order_deposits WHERE channel=$1 AND order_id=$2',[ctx.channel,orderId]);
    if(!deposit)return null;
  }
  return customer(ctx,q,row,orderId);
}

export async function guestPayment(ctx,data) {
  const found=ok=>check(ok,'WEB_NOT_FOUND','Không tìm thấy yêu cầu thanh toán này.');
  found(data && typeof data.token==='string' && /^[A-Za-z0-9_-]{43}$/.test(data.token) && Object.keys(data).length===1);
  return ctx.db.transaction(async tx=>{
    const q=query(tx);
    const [row]=await q('SELECT * FROM pay_qr WHERE channel=$1 AND guest_token=$2',[ctx.channel,data.token]);
    found(row);
    return customer(ctx,q,row);
  },true);
}
