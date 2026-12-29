import {InvalidSignatureError} from '@payos/node';
import {query} from '../orders/managed-read.js';
import {check} from '../orders/validation.js';
import {digest,uuid} from '../stock/ledger.js';
import {locked,event,orderFor} from './shared.js';
import {config,client,sameChannel} from './provider.js';
import {applyVerified,qrInfo} from './qr.js';
import {enqueue} from './queue.js';
import {finishDeposit} from './deposit.js';
import {lookupLines,oldSummary} from './lookup.js';

const readRow=(q,channel,id)=>q('SELECT * FROM pay_qr WHERE channel=$1 AND request_id=$2',[channel,id]);
const terminal=status=>['CANCELLED','EXPIRED'].includes(status);
const pending=status=>status==='PENDING';
const validLink=(row,response)=>response?.orderCode===Number(row.order_code) &&
  response.amount===Number(row.amount) && typeof response.id==='string' && response.id.length>0 &&
  (row.link_id===response.id || !row.link_id && (row.claimed_at || ['creating','review'].includes(row.state)));

async function review(ctx,q,row,reason,proof={}) {
  let fingerprint=proof.issuance?digest(['issuance',row.request_id]):digest([row.request_id,reason,proof]);
  if(row.purpose==='deposit'){
    await q(`UPDATE pay_qr SET state='review' WHERE channel=$1 AND request_id=$2
      AND state IN ('pending','creating')`,[ctx.channel,row.request_id]);
    // Khi lỗi tái diễn sau một bảng kê hợp lệ, cần cảnh báo mới. Trong
    // cùng đợt lỗi chỉ lưu một lần, giữ nguyên quyết định lần trước.
    if(proof.batchIssue || proof.issuance || reason===oldSummary){
      const [last]=await q(`SELECT request_id FROM pay_events
        WHERE channel=$1 AND order_id=$2 AND source='payos' AND state='resolved'
          AND detail->>'orderCode'=$3 AND detail->>'outcome'='itemized'
        ORDER BY resolved_at DESC,request_id DESC LIMIT 1`,[ctx.channel,row.order_id,String(row.order_code)]);
      if(last)fingerprint=digest([fingerprint,last.request_id]);
    }
  }
  return event(q,ctx.channel,{source:row.provider,orderId:row.order_id,amount:Number(row.amount),
    reference:String(row.order_code),reason,fingerprint,
    detail:{orderCode:Number(row.order_code),...proof}});
}

async function closed(ctx,q,row) {
  await q(`UPDATE pay_qr SET state='invalid',cancelled_at=clock_timestamp()
    WHERE channel=$1 AND request_id=$2`,[ctx.channel,row.request_id]);
  if(row.purpose==='deposit') {
    // Bằng chứng đóng chưa thu chỉ giải quyết cảnh báo cấp mã của đúng yêu cầu.
    const resolved=await q(`UPDATE pay_events SET state='resolved',resolved_at=clock_timestamp(),
      actor=$4,decision='payOS xác nhận đóng mã, chưa thu tiền.'
      WHERE channel=$1 AND order_id=$2 AND source='payos' AND detail->>'orderCode'=$3
        AND detail->>'issuance'='true' AND state='review' RETURNING request_id`,
      [ctx.channel,row.order_id,String(row.order_code),ctx.actor||ctx.role]);
    if(resolved.length)await finishDeposit(q,ctx.channel,row.order_id,ctx.store?.printing);
    if(config(ctx)?.issue)await enqueue(q,ctx.channel,row.order_id);
  }
  return {state:'invalid',reason:'payOS xác nhận mã đã hủy hoặc hết hạn, chưa thu tiền.'};
}
async function practiceStatus(ctx,row,cfg) {
  return locked(ctx,async(q,tx)=>{
    const [missing]=await q(`SELECT reference,detail FROM pay_events WHERE channel=$1 AND source='practice'
      AND order_id=$2 AND detail->>'missing'='true' AND detail->>'orderCode'=$3
      ORDER BY recorded_at DESC LIMIT 1`,[ctx.channel,row.order_id,String(row.order_code)]);
    if(!missing)return {state:row.state,reason:row.state==='paid'?'Đã ghi biên nhận.':'Chưa thấy giao dịch mô phỏng.'};
    return applyVerified({...ctx,paymentOrigin:'simulation-lookup'},q,tx,{success:true,code:'00'},{
      orderCode:Number(row.order_code),paymentLinkId:row.link_id,code:'00',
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
  if(row.purpose==='deposit' && !row.claimed_at)
    return {state:row.state,reason:'Yêu cầu chưa được cấp.'};
  if(cfg.provider==='practice')return practiceStatus(ctx,row,cfg);
  const api=client(ctx).paymentRequests,code=Number(row.order_code);
  let response,badSignature=false;
  try {response=await api.get(code);} catch(error) {
    // Không giữ nội dung phản hồi chưa xác thực hay lỗi thô của nhà cung cấp.
    badSignature=error instanceof InvalidSignatureError;
  }
  const result=await locked(ctx,async(q,tx)=>{
    const [current]=await readRow(q,ctx.channel,row.request_id);
    if(current.state==='paid')return {state:'paid',reason:'Đã có biên nhận. Không ghi thêm.'};
    const deposit=current.purpose==='deposit';
    if(!response) {
      if(deposit && badSignature)return review(ctx,q,current,
        'Không xác minh được chữ ký phản hồi payOS. Kiểm tra cấu hình và tra lại yêu cầu.',{issuance:true});
      if(deposit && automatic && current.checks<3)return {state:current.state,reason:'Đang chờ kết nối lại.'};
      return review(ctx,q,current,'Chưa tra được trạng thái payOS. Kiểm tra kết nối và tra lại trước khi cấp mã khác.',
        deposit?{issuance:true}:{});
    }
    if(deposit && Array.isArray(response.transactions) && response.transactions.length>1){
      check(sameChannel(current,cfg),'QR','Kênh nhận tiền đã thay đổi. Tra lại đúng yêu cầu.');
      const result=await lookupLines(ctx,q,current,response,cfg,automatic);
      if(result.problem)return review(ctx,q,current,result.problem,{batchIssue:true,lookupId:current.request_id});
      if(result.state==='resolved' && !result.replayed)await finishDeposit(q,ctx.channel,current.order_id,ctx.store?.printing);
      return result;
    }
    if(!validLink(current,response))return review(ctx,q,current,'Mã hoặc số tiền tra được chưa khớp yêu cầu gốc.');
    if(!current.link_id) {
      const at=Date.parse(response.createdAt);
      if(!Number.isFinite(at) || Math.abs(at-Date.parse(current.claimed_at??current.recorded_at))>60000)
        return review(ctx,q,current,'Không xác minh được thời điểm tạo liên kết cần đối chiếu.');
    }
    const transactions=response.transactions;
    if(response.status==='PAID' || response.amountPaid>0 || transactions?.length)
      await q("UPDATE pay_qr SET state='review' WHERE channel=$1 AND request_id=$2 AND state='pending'",
        [ctx.channel,current.request_id]);
    if(response.status==='PAID') {
      if(automatic && !deposit)return review(ctx,q,current,'payOS báo đã nhận nhưng chưa có biên nhận từ webhook. Tra lại và đối chiếu ngân hàng.',{missing:true});
      const item=Array.isArray(transactions) && transactions.length===1 && transactions[0];
      // Một báo có đã ký nhưng lệch tiền vẫn phải lưu đúng số và mã giao dịch
      // để đối chiếu. applyVerified chỉ ghi tự động nếu khớp tuyệt đối QR.
      const mismatch=deposit && item && Number.isSafeInteger(item.amount) && item.amount>0 && item.amount!==response.amount;
      if(!item || !current.link_id || deposit && !current.qr || (response.currency && response.currency!=='VND') ||
        !mismatch && (response.amountRemaining!==0 || response.amountPaid!==response.amount || item.amount!==response.amount))
        return review(ctx,q,current,oldSummary);
      // SDK 2.0.6 không trả trường currency trong GET. Chỉ dùng VND của link
      // đã xác minh lúc tạo (khớp id, tiền và tài khoản). Không suy diễn mã mất ACK.
      return applyVerified({...ctx,paymentOrigin:automatic?'lookup-auto':'lookup'},q,tx,{success:true,code:'00'},{
        orderCode:code,paymentLinkId:response.id,currency:item.currency??'VND',
        code:'00',accountNumber:item.accountNumber,reference:item.reference,amount:item.amount,
        transactionDateTime:item.transactionDateTime},cfg);
    }
    if(response.amountPaid!==0 || response.amountRemaining!==response.amount ||
      !Array.isArray(transactions) || transactions.length || !pending(response.status) && !terminal(response.status))
      return review(ctx,q,current,'Trạng thái hoặc giao dịch chưa rõ. Đối chiếu với ngân hàng trước khi nhận tiền.');
    if(current.cancelled_at)return {state:'invalid',reason:'Đã xác nhận đóng yêu cầu.'};
    if(terminal(response.status))return closed(ctx,q,current);
    const order=await orderFor(q,ctx.channel,current.order_id);
    if(qrInfo(current,order,ctx).state==='pending') {
      if(deposit)await q(`UPDATE pay_qr SET checks=0,next_check_at=clock_timestamp()+interval '30 seconds'
        WHERE channel=$1 AND request_id=$2`,[ctx.channel,current.request_id]);
      return {state:'pending',reason:'payOS chưa nhận tiền.'};
    }
    // Mất phản hồi tạo link. GET không cho biết QR và tài khoản nhận khi chưa
    // thanh toán nên chỉ hủy yêu cầu trống trước khi cho phép cấp lại.
    if(!current.link_id && Date.now()-Date.parse(current.claimed_at??current.recorded_at)<15000 && current.state==='creating')
      return {state:'creating',reason:'Đang chờ kết quả cấp mã.'};
    await q("UPDATE pay_qr SET state='invalid',link_id=$3 WHERE channel=$1 AND request_id=$2",
      [ctx.channel,current.request_id,response.id]);
    return {cancel:true};
  });
  if(!result.cancel)return result;
  let stopped;
  try {stopped=await api.cancel(code,'Yeu cau khong con hieu luc');}catch { /* Phải tra lại, không coi là đã hủy. */ }
  return locked(ctx,async q=>{
    const [current]=await readRow(q,ctx.channel,row.request_id);
    if(current.state==='paid')return {state:'paid',reason:'Đã có biên nhận. Không ghi thêm.'};
    if(current.cancelled_at)return {state:'invalid',reason:'Đã xác nhận đóng yêu cầu.'};
    if(!validLink(current,stopped) || !terminal(stopped.status) || stopped.amountPaid!==0 ||
      stopped.amountRemaining!==stopped.amount || !Array.isArray(stopped.transactions) || stopped.transactions.length)
      return review(ctx,q,current,'Đã khóa mã tại shop. Chưa xác nhận hủy trên payOS, cần tra lại.',
        current.purpose==='deposit'?{issuance:true}:{});
    return closed(ctx,q,current);
  });
}

// Đặt ở tiến trình bán được phép nhận payOS. Không tạo liên kết, không hẹn
// giờ khi import, không gọi mạng trên DB phục hồi, nghiệm thu hoặc thực hành.
export async function syncPayments(ctx) {
  const cfg=config(ctx);
  if(ctx.role!=='owner' || cfg?.provider!=='payos')return {checked:0};
  const entries=await ctx.db.transaction(tx=>query(tx)(`SELECT request_id,purpose FROM pay_qr
    WHERE channel=$1 AND provider='payos' AND state IN ('creating','pending','invalid','review')
      AND cancelled_at IS NULL AND (recipient_tag IS NULL OR recipient_tag=$2)
      AND (purpose='balance' AND recorded_at<clock_timestamp()-interval '15 seconds' OR
        purpose='deposit' AND claimed_at IS NOT NULL AND checks<7 AND next_check_at<=clock_timestamp()
        AND account=$3 AND snapshot->>'accountNumber'=$4)
    ORDER BY next_check_at NULLS LAST,recorded_at DESC`,[ctx.channel,cfg.tag,cfg.account,cfg.accountNumber]),true);
  let applied=0,checked=0;
  for(const entry of entries) {
    if(entry.purpose==='deposit') {
      // Một tiến trình giành lượt tra. Sau khi dừng đột ngột chỉ tra lại theo mã cũ.
      const [claimed]=await locked(ctx,q=>q(`UPDATE pay_qr SET checks=checks+1,
        next_check_at=clock_timestamp()+least(600,30*(1<<checks))*interval '1 second'
        WHERE channel=$1 AND request_id=$2 AND state<>'paid' AND cancelled_at IS NULL
          AND checks<7 AND next_check_at<=clock_timestamp() RETURNING request_id`,[ctx.channel,entry.request_id]));
      if(!claimed)continue;
    }
    const result=await reconcile(ctx,{requestId:entry.request_id},true);
    checked++;
    if(result.state==='applied')applied++;
    if(!result.replayed && !['pending','creating'].includes(result.state))ctx.onOrder?.();
  }
  return {checked,applied};
}
