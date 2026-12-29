import {check} from '../orders/validation.js';
import {digest,instant,settings,stale,uuid} from '../stock/ledger.js';
import {amount,event,makeReceipt,orderFor,references,word} from './shared.js';
import {finishDeposit,paidDeposit} from './deposit.js';
import {enqueue} from './queue.js';
import {depositConfig} from './provider.js';
import {oldSummary} from './lookup.js';

// once() đã khóa shop. Các lệnh này không được gọi ngân hàng trong giao dịch.
const reviewMessage='Đối chiếu từng giao dịch chưa rõ trước khi tiếp tục.';
const owner=ctx=>word(ctx.actor||ctx.role,100);
const unresolved=(q,channel,id)=>q(`SELECT *,managed_transfer_key(reference) AS ref_key FROM pay_events
  WHERE channel=$1 AND order_id=$2 AND state='review' ORDER BY recorded_at FOR UPDATE`,[channel,id]);

async function retireSignal(q,e) {
  // Chỉ đóng yêu cầu đã cảnh báo ở ứng dụng. Không suy diễn payOS đã hủy.
  await q(`UPDATE pay_qr SET state='invalid',
      cancelled_at=CASE WHEN provider='practice' THEN clock_timestamp() ELSE cancelled_at END
    WHERE channel=$1 AND order_id=$2 AND purpose='deposit' AND provider=$3
      AND (request_id::text=$4 OR order_code::text=$5) AND state IN ('pending','review','creating')`,
    [e.channel,e.order_id,e.source,e.detail.requestId??null,String(e.detail.orderCode??'')]);
}

async function conclude(ctx,q,e,reason,outcome,receipt=null){
  const [saved]=await q(`UPDATE pay_events SET state='resolved',decision=$3,actor=$4,resolved_at=clock_timestamp(),
      detail=detail || $5::jsonb
    WHERE channel=$1 AND request_id=$2 AND state='review' RETURNING state`,
    [ctx.channel,e.request_id,reason,owner(ctx),JSON.stringify({outcome,receipt})]);
  stale(saved);
  await retireSignal(q,e);
  return {...saved,eventId:e.request_id,orderId:e.order_id,outcome,receipt,reason};
}

export async function resolve(ctx,q,data) {
  check(uuid(data.eventId));
  const reason=word(data.reason,240);
  const [e]=await q(`SELECT e.*,d.order_id IS NOT NULL AS deposit FROM pay_events e
    LEFT JOIN order_deposits d USING(channel,order_id)
    WHERE e.channel=$1 AND e.request_id=$2 AND e.state='review' FOR UPDATE OF e`,[ctx.channel,data.eventId]);
  stale(e);
  if(!e.deposit || e.source==='cod')return conclude(ctx,q,e,reason,'checked');
  if(e.detail.issuance){
    check(e.source!=='payos','REVIEW','Cần tra lại mã cũ trên payOS. Chưa có xác nhận đóng mã.');
    const result=await conclude(ctx,q,e,reason,'checked');
    await finishDeposit(q,ctx.channel,e.order_id,ctx.store?.printing);
    return result;
  }
  if(data.decision==='unrelated'){
    check(!e.detail.batchIssue && !(e.source==='payos' && e.reason===oldSummary && !e.detail.requestId),
      'REVIEW','Đây là cảnh báo tổng. Tra lại từng giao dịch trên payOS.');
    const row=await orderFor(q,ctx.channel,e.order_id);
    stale(data.orderId===row.orderId && data.version===row.version);
    check(data.verified===true,'VERIFY','Xác minh khoản này không thuộc đơn.');
    const result=await conclude(ctx,q,e,reason,'unrelated');
    await finishDeposit(q,ctx.channel,row.orderId,ctx.store?.printing);
    if(!row.overdue)await enqueue(q,ctx.channel,row.orderId);
    return result;
  }
  // Máy cũ có thể chỉ gửi ghi chú. Giữ nguyên cờ review kể cả khi quét kho xen giữa.
  check(data.decision==null,'REVIEW','Cần xác minh báo có tại đơn để ghi hoặc nối biên nhận.');
  await q(`UPDATE pay_events SET detail=detail || jsonb_build_object('checkingBy',$3::text,
    'checkingAt',clock_timestamp(),'note',$4::text) WHERE channel=$1 AND request_id=$2`,
    [ctx.channel,e.request_id,owner(ctx),reason]);
  return {state:'review',orderId:e.order_id,eventId:e.request_id,reason};
}

async function checkStock(q,channel,row){
  check(row.stock==='held' && row.fullyHeld && !row.hasRefund && !row.gross && !row.approved && !row.refunded,
    'HOLD','Cần kiểm tra hàng đang giữ, giao hàng và chứng từ hoàn tại đơn gốc.');
  const balances=await q(`SELECT b.good,b.held,h.quantity FROM stock_holds h
    JOIN stock_balances b USING(channel,sku)
    WHERE h.channel=$1 AND h.order_id=$2 AND h.quantity>0 ORDER BY h.sku FOR UPDATE OF b,h`,[channel,row.orderId]);
  check(balances.length && balances.every(b=>b.good!=null && b.good>=b.held && b.held>=b.quantity),
    'HOLD','Không còn đủ hàng đang giữ. Kiểm tra lại tồn.');
}

async function renew(ctx,q,row,note){
  const {channel}=ctx,id=row.orderId;
  const policy=row.depositPolicy;
  const [original]=await q(`SELECT account_number,bank FROM deposit_policies
    WHERE channel=$1 AND revision=$2`,[channel,row.deposit.revision]);
  check(row.direct>0 && row.deposit.missing>0 && policy?.enabled && policy.mode===row.deposit.mode &&
    policy.account===row.deposit.account && original.account_number===policy.accountNumber &&
    original.bank===policy.bank && depositConfig(ctx,policy)?.issue,
    'DEPOSIT','Cần kiểm tra lại tài khoản và chính sách cọc.');
  const previous=await q(`SELECT provider,state,claimed_at FROM pay_qr
    WHERE channel=$1 AND order_id=$2 AND cancelled_at IS NULL AND state<>'paid' FOR UPDATE`,[channel,id]);
  check(previous.every(r=>r.provider==='practice'||r.state==='creating'&&!r.claimed_at),
    'REVIEW','Chưa xác nhận mã trước đã dừng. Không cấp mã mới.');
  await q(`UPDATE pay_qr SET state='invalid',cancelled_at=clock_timestamp()
    WHERE channel=$1 AND order_id=$2 AND cancelled_at IS NULL AND state<>'paid'`,[channel,id]);
  const minutes=Math.min(15,(await settings(q,channel)).minutes??15);
  const [saved]=await q(`UPDATE stock_orders SET version=version+1,expires_at=clock_timestamp()+$4*interval '1 minute'
    WHERE channel=$1 AND order_id=$2 AND version=$3 AND state='held' AND expires_at<=clock_timestamp()
    RETURNING expires_at`,[channel,id,row.stockVersion,minutes]);
  stale(saved);
  const requestId=await enqueue(q,channel,id);
  check(requestId,'REVIEW','Chưa đủ điều kiện cấp mã cho phần cọc còn thiếu.');
  return {state:'renewed',orderId:id,requestId,reason:note,previousEnd:new Date(row.holdEnd).toISOString(),
    expiresAt:new Date(saved.expires_at).toISOString(),amount:row.deposit.missing,received:row.direct};
}

async function excess(ctx,q,row,data,keys){
  const extra=data.amount-row.due;
  const note='Chuyển vượt số còn thu '+extra.toLocaleString('vi-VN')+'đ. Kiểm tra chứng từ gốc, chưa ghi tiền.';
  const result=await event(q,ctx.channel,{source:row.deposit.mode,orderId:row.orderId,
    reference:word(data.reference),amount:data.amount,reason:note,
    fingerprint:digest(['excess',row.orderId,keys.reference,data.amount]),
    detail:{manual:true,excess:extra,at:instant(data.occurredAt),account:row.deposit.account,actor:owner(ctx),
      requestId:row.deposit.requestId}});
  return {...result,orderId:row.orderId,excess:extra};
}

const matches=(e,keys,data)=>e.ref_key===keys.reference && Number(e.amount)===data.amount &&
  e.reference!=='Chưa rõ' && (e.detail.requestId || e.detail.missing);

async function verifiedReceipt(ctx,q,tx,row,data,signal,keys){
  const refs=await references(q,ctx.channel,word(data.reference));
  if(refs.length){
    const [p]=refs;
    check(signal && refs.length===1 && p.origin==='managed' && p.order_id===row.orderId &&
      p.method==='bank' && p.direction==='in' && Number(p.amount)===data.amount,
      'DUPLICATE','Mã này đã có trong đơn hoặc sổ quỹ.');
    const [same]=await q(`SELECT 1 FROM managed_payments WHERE channel=$1 AND order_id=$2 AND id=$3
      AND account_key=$4 AND abs(extract(epoch FROM occurred_at-$5::timestamptz))<=60`,
      [ctx.channel,row.orderId,p.id,keys.account,instant(data.occurredAt)]);
    check(same,'REVIEW','Kiểm tra tài khoản và giờ trên biên nhận cũ.');
    return {paymentId:p.id,linked:true,version:row.version};
  }
  check(data.amount<=row.due,'DUE','Khoản chuyển vượt số còn phải thu. Kiểm tra chứng từ gốc.');
  return makeReceipt(tx,ctx.channel,row,data,ctx.requestId);
}

export async function transfer(ctx,q,tx,op,data) {
  const {channel}=ctx,row=await orderFor(q,channel,data.orderId),d=row.deposit;
  stale(row.version===data.version && (data.stockVersion==null || row.stockVersion===data.stockVersion));
  check(data.verified===true,'VERIFY','Chỉ ghi nhận sau khi kiểm tra tài khoản thực nhận.');
  check(row.status==='confirmed','DUE','Kiểm tra trạng thái và chứng từ đơn gốc.');
  check(!row.tracking || row.stock==='held','COD','Đã giao hãng. Đối chiếu khoản thu hộ và ghi tại đơn gốc.');
  const resume=op==='continueOrder',review=op==='reviewReceipt';
  if(!d){
    check(op==='manual','DEPOSIT','Đơn không áp dụng cọc cố định.');
    check(amount(data.amount)<=row.due,'DUE','Khoản chuyển vượt số còn phải thu.');
    check(!(await references(q,channel,word(data.reference))).length,'DUPLICATE','Mã này đã có trong đơn hoặc sổ quỹ.');
    return makeReceipt(tx,channel,row,data,ctx.requestId);
  }
  await checkStock(q,channel,row);
  const pending=await unresolved(q,channel,row.orderId);
  // Dữ liệu cũ có thể còn hạn dù đã đủ cọc. Xét trước khi ghi để chính
  // khoản mới không thể tự làm đơn quá hạn đủ điều kiện.
  const paidBefore=op==='additional' && !pending.length && paidDeposit(d);
  let reason,timing,signal;
  if(resume){
    stale(data.stockVersion===row.stockVersion);
    check(d.expiredHold && d.review && (d.missing>0 && row.direct>0 || pending.length),'DEPOSIT','Chỉ tiếp tục đơn hết hạn còn giữ hàng và có khoản cần kiểm tra.');
    reason=word(data.reason,240);
    if(data.renew===true){
      check(row.overdue && d.missing>0 && !pending.length && !data.eventId && data.amount==null && !data.reference,'REVIEW',reviewMessage);
      return renew(ctx,q,row,reason);
    }
  } else {
    check(!d.expiredHold && (!row.overdue || paidBefore),'DEPOSIT','Đã hết giữ. Đối chiếu tại đơn trước khi tiếp tục.');
  }
  const when=instant(data.occurredAt),paid=amount(data.amount),reference=word(data.reference);
  check(word(data.account,80)===d.account && Date.parse(when)>=new Date(d.startedAt).getTime()-2000,
    'DEPOSIT','Tài khoản hoặc thời điểm thực nhận chưa khớp.');
  const [keys]=await q('SELECT managed_transfer_key($1) AS reference,managed_transfer_key($2) AS account',[reference,d.account]);
  check(keys.reference && keys.account,'VERIFY','Cần mã giao dịch hợp lệ.');
  if(review || resume && (pending.length || data.eventId)){
    reason=word(data.reason,240);
    signal=pending.find(e=>e.request_id===data.eventId);
    check(signal && signal.source!=='cod' && !signal.detail.issuance && !signal.detail.excess &&
      matches(signal,keys,data),'REVIEW','Kiểm tra mã giao dịch và số báo có đúng với cảnh báo.');
    check(!pending.some(e=>e.source==='payos' && (e.detail.issuance || e.detail.batchIssue || e.reason===oldSummary)),
      'REVIEW',reviewMessage);
  }else if(!resume){
    check(op==='additional'?d.ready && !d.temporary && !d.review:d.missing>0 && !d.waived,
      'DEPOSIT','Cọc đã thay đổi. Kiểm tra khoản khách chuyển thêm tại đơn.');
    if(d.review || pending.length){
      const [e]=pending;
      // Tương thích đường nhập đã xác minh sau ghi chú ở màn hình cũ. Khoản
      // riêng không đóng cảnh báo khác và không mở quyền soạn/giao.
      const same=e && matches(e,keys,data);
      const checking=e?.detail.checkingBy===owner(ctx);
      const separate=checking && !d.temporary && e.ref_key!==keys.reference && !e.detail.issuance;
      check(op==='manual' && pending.length===1 && e.source!=='cod' && !e.detail.excess && !e.detail.batch &&
        !e.detail.batchIssue && e.reason!==oldSummary &&
        (same && (e.detail.missing || checking) || separate),
        'REVIEW',reviewMessage);
      if(same && checking){signal=e;reason=e.detail.note;}
    }
  }
  if(!signal && paid>row.due){
    check(!(await references(q,channel,reference)).length,'DUPLICATE','Mã đã ghi ở chứng từ khác.');
    return excess(ctx,q,row,data,keys);
  }
  const reported=signal?.detail.at;
  const at=reported && /(?:Z|\+07:00)$/.test(reported)?Date.parse(reported):0;
  if(at)check(Math.abs(at-Date.parse(when))<=60000,'TIME','Giờ thực nhận chưa khớp báo có. Kiểm tra lại sao kê.');
  if(resume){
    // Biên nhận đã xác minh không ngầm đóng một liên kết khác có thể còn thu tiền.
    const [unknown]=await q(`SELECT 1 FROM pay_qr WHERE channel=$1 AND order_id=$2 AND provider='payos'
      AND claimed_at IS NOT NULL AND cancelled_at IS NULL AND state<>'paid'
      AND request_id IS DISTINCT FROM $3::uuid LIMIT 1`,[channel,row.orderId,signal?.detail.requestId??null]);
    check(!unknown,'REVIEW','Chưa xác nhận mã payOS trước đã dừng. Tra lại yêu cầu trước khi tiếp tục.');
    timing=Math.max(Date.parse(when),at||0)>new Date(d.holdEnd).getTime()?'late':'onTime';
    check(timing!=='late'||data.acceptLate===true,'LATE','Tiền về sau khi hết giữ. Chủ shop cần xác nhận riêng.');
  }
  const result=await verifiedReceipt(ctx,q,tx,row,data,signal,keys);
  if(signal)await conclude(ctx,q,signal,reason,'receipt',result.paymentId);
  // Nếu hết hạn ngay lúc ghi, rollback cả biên nhận và biến động kho của lệnh này.
  const fresh=await orderFor(q,channel,row.orderId);
  check(fresh.stock==='held' && fresh.fullyHeld && (resume || !fresh.overdue || paidBefore),'HOLD','Hạn giữ đã đổi. Mở lại đơn để kiểm tra.');
  await enqueue(q,channel,row.orderId);
  await finishDeposit(q,channel,row.orderId,ctx.store?.printing);
  return {...result,orderId:row.orderId,...(reason?{reason,eventId:signal?.request_id??null}:{}),
    ...(resume?{timing,previousEnd:new Date(d.holdEnd).toISOString(),occurredAt:when}:{})};
}
