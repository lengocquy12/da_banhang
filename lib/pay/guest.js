import QRCode from 'qrcode';
import {query} from '../orders/managed-read.js';
import {check} from '../orders/validation.js';
import {orderFor} from './shared.js';
import {provider,qrInfo} from './qr.js';

// Mã đơn nội bộ phải lấy từ token tra cứu web đã xác thực ở máy chủ.
// Khách chỉ nhận số tiền, hạn, trạng thái và cách thanh toán còn hiệu lực.
async function customer(ctx,q,row) {
  if(!row || !row.guest_token)return null;
  const order=await orderFor(q,ctx.channel,row.order_id);
  const info=qrInfo(row,order,ctx);
  const state=info.state==='creating'?'review':info.state;
  const pending=state==='pending' && row.provider===provider(ctx);
  return {state:!pending && state==='pending'?'invalid':state,amount:info.amount,expiresAt:info.expiresAt,
    provider:info.provider,simulation:row.provider==='practice',checkout:pending?info.checkout:null,
    image:pending && row.qr?await QRCode.toDataURL(row.qr,{margin:2,width:240}):null};
}

export async function paymentForOrder(ctx,tx,orderId) {
  const q=query(tx);
  const [row]=await q(`SELECT * FROM pay_qr WHERE channel=$1 AND order_id=$2 ORDER BY recorded_at DESC LIMIT 1`,[ctx.channel,orderId]);
  return customer(ctx,q,row);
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
