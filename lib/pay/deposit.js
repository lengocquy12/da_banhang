import {randomUUID} from 'node:crypto';
import {check,integer,text} from '../orders/validation.js';
import {digest,uuid} from '../stock/ledger.js';
import {config,depositConfig,practice} from './provider.js';

// Số dư của đơn, khoản cọc và tiền hãng thu là ba đại lượng khác nhau.
export function calculateDeposit(total,fixed,received=0,waived=false,due=Math.max(0,total-received)) {
  check([total,fixed,received,due].every(n=>Number.isSafeInteger(n)&&n>=0) && fixed>0,'LIMIT','Kiểm tra lại số tiền cọc.');
  const target=waived?0:Math.min(fixed,total);
  const missing=Math.min(due,Math.max(0,target-received)),excess=Math.max(0,received-total);
  return {fixed,target,received,missing,waived,excess,cod:excess?null:Math.max(0,total-Math.max(target,received)),
    ready:!missing&&!excess};
}

export async function readPolicy(q,channel) {
  const [row]=await q(`SELECT revision,amount,enabled,mode,account,account_number AS "accountNumber",bank
    FROM deposit_policies WHERE channel=$1 ORDER BY revision DESC LIMIT 1`,[channel]);
  return row?{...row,configured:true}:{revision:0,amount:null,enabled:false,configured:false};
}

export async function policyView(q,ctx,includePrinter=true) {
  const policy=await readPolicy(q,ctx.channel);
  const required=ctx.db.target==='live'||policy.configured;
  const provider=config(ctx),ready=!!depositConfig(ctx,policy)?.issue;
  const reason=!policy.configured?'Thiết lập mức cọc trước khi chốt đơn.':!policy.enabled?
    'Shop đang tạm dừng cấp mã mới.':!ready?'Kiểm tra kênh và tài khoản nhận tiền.':
    policy.mode==='practice'?'Mô phỏng tại máy. Không chuyển tiền thật.':
    policy.mode==='local'?'Chủ shop kiểm tra báo có tại đơn.':'Tự đối chiếu qua payOS.';
  const {amount,enabled,configured,revision}=policy;
  const view={required,amount,enabled,configured,revision,ready,reason};
  if(includePrinter && ctx.store?.printing)view.printer=await ctx.store.printing.status(q,ctx.channel);
  if(ctx.role==='owner')Object.assign(view,{mode:provider?.provider??'local',
    account:provider?.account??'',accountNumber:provider?.accountNumber??'',bank:'',...policy});
  return view;
}

export async function savePolicy(q,ctx,data) {
  const {channel,requestId}=ctx;
  check(ctx.role==='owner' && uuid(requestId),'DENIED','Chỉ chủ shop được đổi cọc.');
  const hash=digest(data);
  const [saved]=await q('SELECT fingerprint,revision FROM deposit_policies WHERE channel=$1 AND request_id=$2',[channel,requestId]);
  if(saved) {
    check(saved.fingerprint===hash,'KEY_CONFLICT','Mã thao tác đã dùng với dữ liệu khác.');
    return {revision:saved.revision};
  }
  const old=await readPolicy(q,channel);
  check(old.revision===data.revision,'STALE','Mức cọc đã thay đổi. Xem lại trước khi lưu.');
  const amount=integer(data.amount);
  check(typeof data.enabled==='boolean');
  let {mode,account,accountNumber,bank=''}=data;
  if(!data.enabled && old.configured)({mode,account,accountNumber,bank}=old);
  else if(practice(ctx)){
    check(!mode || mode==='practice','DENIED','Bản thử chỉ nhận cấu hình mô phỏng.');
    ({provider:mode,account,accountNumber}=config(ctx));
    bank='Mô phỏng';
  } else {
    check(ctx.db.target==='live' && !ctx.acceptance && ctx.practice===false && data.verified===true,
      'VERIFY','Xác minh đúng tài khoản nhận cọc trước khi lưu.');
    if(mode==='payos'){
      const cfg=config(ctx);
      check(cfg?.issue && cfg.provider==='payos','CHANNEL','Kiểm tra kênh payOS trên máy chủ.');
      account=cfg.account;accountNumber=cfg.accountNumber;bank='payOS';
    } else {
      check(mode==='local' && typeof bank==='string' && /^\d{6}$/.test(bank) &&
        typeof accountNumber==='string' && /^\d{6,19}$/.test(accountNumber),'ACCOUNT','Kiểm tra mã BIN 6 số và tài khoản nhận tiền.');
      account=text(account,80,true).normalize('NFKC');
      check(!/[\p{Cc}\p{Cf}]/u.test(account) && account.length<=80);
      check(depositConfig(ctx,{configured:true,mode,account,accountNumber,bank,enabled:true})?.issue,
        'CHANNEL','Cần dừng cấp mới qua payOS trước khi chuyển sang ngân hàng.');
    }
  }
  const revision=old.revision+1;
  await q(`INSERT INTO deposit_policies(channel,revision,amount,enabled,mode,account,account_number,bank,request_id,fingerprint,actor)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,[channel,revision,amount,data.enabled,mode,account,accountNumber,bank,
    requestId,hash,text(ctx.actor||ctx.role,100,true)]);
  return {revision};
}

export function verifyPolicy(policy,revision,web=false) {
  if(!policy.required)return;
  check(policy.ready,web?'WEB_CLOSED':'DEPOSIT',web?'Shop đang tạm dừng nhận cọc. Vui lòng thử lại sau.':policy.reason);
  check(policy.revision===revision,web?'WEB_POLICY':'STALE',
    'Chính sách cọc đã đổi thành '+policy.amount.toLocaleString('vi-VN')+'đ mỗi đơn. Vui lòng xem lại trước khi xác nhận.');
}

export async function pinPolicy(q,channel,id,policy,temporary) {
  if(!policy.configured)return;
  await q(`INSERT INTO order_deposits(channel,order_id,revision,fixed,temporary,confirmed_at)
    VALUES($1,$2,$3,$4,$5,CASE WHEN $5 THEN NULL ELSE clock_timestamp() END)`,[channel,id,policy.revision,policy.amount,temporary]);
  if(temporary)await q(`UPDATE stock_orders SET expires_at=least(expires_at,clock_timestamp()+interval '15 minutes')
    WHERE channel=$1 AND order_id=$2 AND state='held'`,[channel,id]);
}

// Đọc theo lô để bộ lọc, danh sách và phiếu chi tiết dùng cùng phép tính.
export async function depositMap(q,channel,id=null) {
  const rows=await q(`SELECT d.*,m.status,m.version,j.answer,h.state AS held,h.expires_at AS hold_end,
    p.account,p.mode,r.request_id,r.state AS qr_state,r.expires_at,
    coalesce(h.expires_at<=clock_timestamp(),false) AS overdue,
    r.original_end,coalesce(r.original_end<=clock_timestamp(),false) AS original_overdue,
    coalesce((SELECT sum(CASE direction WHEN 'in' THEN amount ELSE -amount END)
      FROM managed_payments WHERE order_id=d.order_id),0) AS direct,
    (SELECT count(*)::int FROM pay_events e WHERE e.channel=d.channel AND e.order_id=d.order_id
      AND e.state='review') AS pending_count
    FROM order_deposits d JOIN managed_orders m ON m.channel=d.channel AND m.id=d.order_id
    JOIN managed_journal j ON j.order_id=m.id AND j.version=m.version
    JOIN deposit_policies p ON p.channel=d.channel AND p.revision=d.revision
    LEFT JOIN stock_orders h ON h.channel=d.channel AND h.order_id=m.id
    LEFT JOIN LATERAL (SELECT request_id,state,expires_at,(snapshot->>'holdEnd')::timestamptz AS original_end
      FROM pay_qr WHERE channel=d.channel
      AND order_id=m.id AND purpose='deposit' ORDER BY sequence_no DESC LIMIT 1) r ON true
    WHERE d.channel=$1 AND ($2::integer IS NULL OR d.order_id=$2)`,[channel,id]);
  const map=new Map();
  for(const r of rows){
    const raw=calculateDeposit(r.answer.total,r.fixed,Number(r.direct),!!r.waived_at,r.answer.due);
    const terminal=r.status==='cancelled'||r.held==='released'||r.held==='closed';
    const shipped=r.held==='shipped',expired=r.expires_at && Date.parse(r.expires_at)<=Date.now();
    // Khi đã gỡ hạn giữ, chỉ đối chiếu báo có đến sau với mốc đã lưu.
    // Không biến hạn QR thành hạn kho hoặc khôi phục lượt giữ đã nhả.
    const disputed=r.pending_count>0;
    const historical=!r.hold_end && disputed && r.held==='held';
    const holdEnd=historical?r.original_end:r.hold_end;
    const pastEnd=historical?r.original_overdue:r.overdue;
    const expiredHold=r.held==='held' && pastEnd && !terminal && (raw.missing>0 || disputed);
    const partialExpired=expiredHold && raw.missing>0 && raw.received>0;
    // Mỗi báo có còn mở, kể cả thông báo thiếu webhook, đều chặn soạn và giao.
    const review=!!(disputed||raw.excess||r.answer.refund||partialExpired||
      raw.missing && r.qr_state==='review');
    // Đủ số tiền cọc và đã đối chiếu xong là hai điều kiện độc lập.
    const ready=raw.ready&&!terminal;
    const state=terminal?'invalid':review?'review':shipped?'shipped':raw.waived?'waived':
      ready?'paid':expired?'invalid':r.qr_state??'creating';
    map.set(r.order_id,{...raw,ready,review,state,revision:r.revision,temporary:r.temporary,mode:r.mode,
      account:r.account,expiresAt:r.expires_at??r.hold_end,requestId:r.request_id,startedAt:r.started_at,
      expiredHold,holdEnd,pendingCount:r.pending_count,
      waivedBy:r.waived_by,waiverReason:r.waiver_reason,waivedAt:r.waived_at});
  }
  return map;
}
export async function depositFor(q,channel,id){
  return id?(await depositMap(q,channel,id)).get(id)??null:null;
}

// Hết hạn là trạng thái suy ra từ hạn giữ và biên nhận. Không sinh chứng từ
// giả khi mở báo cáo, không đếm lại đơn đã có cảnh báo từ cổng.
export async function expiredChecks(q,channel,pending){
  const seen=new Set(pending.map(e=>e.orderId));
  const result=[];
  for(const [orderId,d] of await depositMap(q,channel)){
    if(!d.expiredHold || !d.review || seen.has(orderId))continue;
    const reference='DH'+String(orderId).padStart(6,'0');
    const reason='Hết hạn giữ · Đã nhận '+d.received.toLocaleString('vi-VN')+'đ, thiếu '+d.missing.toLocaleString('vi-VN')+'đ';
    result.push({orderId,reference,reason,view:'order'});
  }
  return result;
}
export function staffDeposit(d){
  if(!d)return null;
  const {fixed,ready,target,missing,received,cod,temporary,state,review,waived,expiresAt,expiredHold,holdEnd}=d;
  return {fixed,ready,target,missing,received,cod,temporary,state,review,waived,expiresAt,expiredHold,holdEnd};
}
export function requireReady(d) {
  check(!d || d.ready && !d.review && !d.temporary,'DEPOSIT',d?.review?'Cần đối chiếu tiền trước khi tiếp tục.':'Đơn chưa đủ cọc. Chưa thể soạn hoặc giao.');
}

// Đơn miễn cọc có target=0. Không dùng giá trị đó làm bằng chứng đã nộp đủ.
export function paidDeposit(d) {
  return d.ready && !d.temporary && !d.review && !d.waived && d.target>0 && d.received>=d.target;
}

// Một mốc xác nhận web duy nhất, cùng giao dịch biên nhận hoặc miễn cọc.
// Lệnh in do worker lấy sau commit. Không gọi máy in, mạng hoặc mở giao dịch lồng.
export async function finishDeposit(q,channel,id,printing){
  const d=await depositFor(q,channel,id);
  if(!d?.ready || d.review)return false;
  if(!d.temporary){
    // Đơn đã chốt có lệnh in riêng. Chỉ gỡ hạn dưới khóa shop, giữ lịch sử trong snapshot.
    if(d.holdEnd && paidDeposit(d))await q(`UPDATE stock_orders h SET expires_at=NULL
      FROM managed_orders m WHERE h.channel=$1 AND h.order_id=$2 AND h.state='held' AND h.expires_at IS NOT NULL
      AND m.channel=h.channel AND m.id=h.order_id AND m.status='confirmed'`,[channel,id]);
    return false;
  }
  const [row]=await q(`UPDATE order_deposits d SET temporary=false,confirmed_at=clock_timestamp()
    FROM managed_orders m JOIN stock_orders h ON h.channel=m.channel AND h.order_id=m.id
    WHERE d.channel=$1 AND d.order_id=$2 AND d.temporary AND m.channel=d.channel AND m.id=d.order_id
      AND m.status='confirmed' AND h.state='held' RETURNING m.version`,[channel,id]);
  if(row) {
    await q("UPDATE stock_orders SET expires_at=NULL WHERE channel=$1 AND order_id=$2 AND state='held'",[channel,id]);
    if(printing)await printing.confirmed(q,channel,id,row.version,randomUUID());
  }
  return !!row;
}
