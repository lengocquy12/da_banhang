import {query} from '../orders/managed-read.js';
import {check} from '../orders/validation.js';
import {digest,uuid} from '../stock/ledger.js';
import {locked,event,orderFor} from './shared.js';
import {config,client,sameChannel} from './provider.js';
import {applyVerified,qrInfo} from './qr.js';

const readRow=(q,channel,id)=>q('SELECT * FROM pay_qr WHERE channel=$1 AND request_id=$2',[channel,id]);
const terminal=status=>['CANCELLED','EXPIRED'].includes(status);
const pending=status=>status==='PENDING';
const validLink=(row,response)=>response?.orderCode===Number(row.order_code) &&
  response.amount===Number(row.amount) && typeof response.id==='string' && response.id.length>0 &&
  (row.link_id===response.id || !row.link_id && ['creating','review'].includes(row.state));

function review(ctx,q,row,reason,proof={}) {
  return event(q,ctx.channel,{source:row.provider,orderId:row.order_id,amount:Number(row.amount),
    reference:String(row.order_code),reason,fingerprint:digest([row.request_id,reason,proof]),
    detail:{orderCode:Number(row.order_code),...proof}});
}
async function practiceStatus(ctx,row,cfg) {
  return locked(ctx,async(q,tx)=>{
    const [missing]=await q(`SELECT reference,detail FROM pay_events WHERE channel=$1 AND source='practice'
      AND order_id=$2 AND detail->>'missing'='true' AND detail->>'orderCode'=$3
      ORDER BY recorded_at DESC LIMIT 1`,[ctx.channel,row.order_id,String(row.order_code)]);
    if(!missing)return {state:row.state,reason:row.state==='paid'?'Đã ghi biên nhận.':'Chưa thấy giao dịch mô phỏng.'};
    return applyVerified(ctx,q,tx,{success:true,code:'00'},{orderCode:Number(row.order_code),paymentLinkId:row.link_id,code:'00',
      amount:Number(row.amount),currency:'VND',accountNumber:cfg.accountNumber,reference:missing.reference,
      transactionDateTime:missing.detail.at},cfg);
  });
}

// SDK kiểm tra chữ ký phản hồi GET. Cả hai lời gọi ra ngoài đều tách khỏi
// transaction. Sau mỗi lần chờ mạng, đọc lại phiên bản và số còn thu dưới khóa.
export async function reconcile(ctx,data,automatic=false) {
  const cfg=config(ctx);
  check(ctx.role==='owner' && cfg && uuid(data.requestId),'QR','Chưa thể tra yêu cầu thanh toán.');
  const [row]=await ctx.db.transaction(tx=>readRow(query(tx),ctx.channel,data.requestId),true);
  check(row && sameChannel(row,cfg),'QR','Không tìm thấy yêu cầu của kênh này.');
  if(row.state==='paid')return {state:'paid',reason:'Đã có biên nhận. Không ghi thêm.'};
  if(cfg.provider==='practice')return practiceStatus(ctx,row,cfg);
  const api=client(ctx).paymentRequests,code=Number(row.order_code);
  let response;
  try {response=await api.get(code);} catch { /* Không lưu nội dung lỗi thô của nhà cung cấp. */ }
  const result=await locked(ctx,async(q,tx)=>{
    const [current]=await readRow(q,ctx.channel,row.request_id);
    if(current.state==='paid')return {state:'paid',reason:'Đã có biên nhận. Không ghi thêm.'};
    if(!response)return review(ctx,q,current,'Chưa tra được trạng thái payOS. Kiểm tra kết nối, đối chiếu và tra lại trước khi cấp mã khác.');
    if(!validLink(current,response))return review(ctx,q,current,'Mã hoặc số tiền tra được chưa khớp yêu cầu gốc.');
    const transactions=response.transactions;
    if(response.status==='PAID' || response.amountPaid>0 || transactions?.length)
      await q("UPDATE pay_qr SET state='review' WHERE channel=$1 AND request_id=$2 AND state='pending'",
        [ctx.channel,current.request_id]);
    if(response.status==='PAID') {
      if(automatic)return review(ctx,q,current,'payOS báo đã nhận nhưng chưa có biên nhận từ webhook. Tra lại và đối chiếu ngân hàng.',{missing:true});
      const item=Array.isArray(transactions) && transactions.length===1 && transactions[0];
      if(!item || !current.link_id || response.amountRemaining!==0 || response.amountPaid!==response.amount ||
        item.amount!==response.amount || (response.currency && response.currency!=='VND'))
        return review(ctx,q,current,'Đã báo có nhưng cần đối chiếu liên kết và từng dòng giao dịch với ngân hàng.');
      // SDK 2.0.6 không trả trường currency trong GET. Chỉ dùng VND của link
      // đã xác minh lúc tạo (khớp id, tiền và tài khoản). Không suy diễn mã mất ACK.
      return applyVerified(ctx,q,tx,{success:true,code:'00'},{orderCode:code,paymentLinkId:response.id,currency:item.currency??'VND',
        code:'00',accountNumber:item.accountNumber,reference:item.reference,amount:item.amount,
        transactionDateTime:item.transactionDateTime},cfg);
    }
    if(response.amountPaid!==0 || response.amountRemaining!==response.amount ||
      !Array.isArray(transactions) || transactions.length || !pending(response.status) && !terminal(response.status))
      return review(ctx,q,current,'Trạng thái hoặc giao dịch chưa rõ. Đối chiếu với ngân hàng trước khi nhận tiền.');
    if(terminal(response.status)) {
      await q("UPDATE pay_qr SET state='invalid',cancelled_at=clock_timestamp() WHERE channel=$1 AND request_id=$2",
        [ctx.channel,current.request_id]);
      return {state:'invalid',reason:'payOS xác nhận mã đã hủy hoặc hết hạn, chưa thu tiền.'};
    }
    const order=await orderFor(q,ctx.channel,current.order_id);
    if(qrInfo(current,order,ctx).state==='pending')return {state:'pending',reason:'payOS chưa nhận tiền.'};
    // Mất phản hồi tạo link. GET không cho biết QR và tài khoản nhận khi chưa
    // thanh toán nên chỉ hủy yêu cầu trống trước khi cho phép cấp lại.
    if(!current.link_id && Date.now()-Date.parse(current.recorded_at)<15000 && current.state==='creating')
      return {state:'creating',reason:'Đang chờ kết quả cấp mã.'};
    if(!current.link_id) {
      const at=Date.parse(response.createdAt);
      if(!Number.isFinite(at) || Math.abs(at-Date.parse(current.recorded_at))>60000)
        return review(ctx,q,current,'Không xác minh được thời điểm tạo liên kết cần đối chiếu.');
    }
    await q("UPDATE pay_qr SET state='invalid',link_id=$3 WHERE channel=$1 AND request_id=$2",
      [ctx.channel,current.request_id,response.id]);
    return {cancel:true};
  });
  if(!result.cancel)return result;
  let stopped;
  try {stopped=await api.cancel(code,'Yeu cau khong con hieu luc');}catch { /* Phải tra lại, không coi là đã hủy. */ }
  return locked(ctx,async q=>{
    const [current]=await readRow(q,ctx.channel,row.request_id);
    if(current.cancelled_at)return {state:'invalid',reason:'Đã xác nhận đóng yêu cầu.'};
    if(!validLink(current,stopped) || !terminal(stopped.status) || stopped.amountPaid!==0 ||
      stopped.amountRemaining!==stopped.amount || !Array.isArray(stopped.transactions) || stopped.transactions.length)
      return review(ctx,q,current,'Đã khóa mã tại shop. Chưa xác nhận hủy trên payOS, cần tra lại.');
    await q('UPDATE pay_qr SET cancelled_at=clock_timestamp() WHERE channel=$1 AND request_id=$2',
      [ctx.channel,current.request_id]);
    return {state:'invalid',reason:'Đã hủy yêu cầu chưa thu trên payOS.'};
  });
}

// Đặt ở tiến trình bán được phép nhận payOS. Không tạo liên kết, không hẹn
// giờ khi import, không gọi mạng trên DB phục hồi, nghiệm thu hoặc thực hành.
export async function syncPayments(ctx) {
  const cfg=config(ctx);
  if(ctx.role!=='owner' || cfg?.provider!=='payos')return {checked:0};
  const entries=await ctx.db.transaction(tx=>query(tx)(`SELECT request_id FROM pay_qr
    WHERE channel=$1 AND provider='payos' AND state IN ('creating','pending','invalid','review')
      AND cancelled_at IS NULL AND (recipient_tag IS NULL OR recipient_tag=$2)
      AND recorded_at<clock_timestamp()-interval '15 seconds'
    ORDER BY CASE WHEN state='pending' THEN 0 ELSE 1 END,recorded_at DESC`,[ctx.channel,cfg.tag]),true);
  let applied=0;
  for(const entry of entries) {
    const result=await reconcile(ctx,{requestId:entry.request_id},true);
    if(result.state==='applied')applied++;
  }
  return {checked:entries.length,applied};
}
