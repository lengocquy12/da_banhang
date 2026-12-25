import { check, integer, text, reason } from './validation.js';
import { randomUUID } from 'node:crypto';

export function amounts(status,lines,payments,{settled=0,returned=0}={}) {
  const total = lines.reduce((n,l)=>n+l.quantity*l.price,0);
  const items = lines.reduce((n,l)=>n+l.quantity,0);
  const net = payments.reduce((n,p)=>n+(p.direction==='in'?p.amount:-p.amount),settled);
  check(Number.isSafeInteger(total) && Number.isSafeInteger(net) && net>=0 && returned>=0 && returned<=total,'LIMIT','Giá trị vượt giới hạn.');
  const owed = status==='confirmed'?total-returned:0;
  return {total,items,net,due:Math.max(0,owed-net),refund:Math.max(0,net-owed)};
}

// Dùng chính hàm sinh cột của PostgreSQL, kể cả khi đối chiếu ID sau mất ACK.
export async function paymentKeys(q,data) {
  const account=text(data.account,80,true);
  const reference=data.method==='bank'?text(data.reference,100,true):null;
  const [keys]=await q(`SELECT managed_transfer_key($1) AS account,managed_transfer_key($2) AS reference`,
    [account,reference]);
  check(keys.account && (reference===null || keys.reference),'VERIFY','Nhập quỹ và mã giao dịch hợp lệ.');
  return keys;
}
export async function readPayments(q,id) {
  const rows = await q(`SELECT id,direction,amount,occurred_at AS "occurredAt",recorded_at AS "recordedAt",
    method,account,reference,receipt_id AS "receiptId",reason FROM managed_payments WHERE order_id=$1 ORDER BY id`,[id]);
  for (const row of rows) row.amount=Number(row.amount);
  for (const row of rows) if (row.direction==='in') {
    row.remaining=row.amount-rows.filter(p=>p.receiptId===row.id).reduce((n,p)=>n+p.amount,0);
  }
  return rows;
}
export async function pay(q,order,op,data,keys) {
  const {status,channel,id,version,payments,due,refund}=order;
  const incoming=op==='receive';
  check(status==='confirmed'||(!incoming && status==='cancelled'),'STATUS','Kiểm tra trạng thái đơn trước khi ghi tiền.');
  const {method,occurredAt}=data;
  check(data.verified===true && ['cash','bank'].includes(method),'VERIFY','Xác nhận đã thực nhận hoặc thực hoàn.');
  const account=text(data.account,80,true).normalize('NFKC');
  const amount=integer(data.amount,Number.MAX_SAFE_INTEGER);
  const when=Date.parse(occurredAt);
  check(typeof occurredAt==='string' && /^\d{4}-\d\d-\d\dT([01]\d|2[0-3]):\d\d(:\d\d(\.\d{1,3})?)?(Z|[+-]\d\d:\d\d)$/.test(occurredAt)
    && Number.isFinite(when) && when<=Date.now()+60000 &&
    new Date(occurredAt.slice(0,10)).toISOString().slice(0,10)===occurredAt.slice(0,10),
    'TIME','Chọn đúng thời điểm thực hiện có múi giờ.');
  const direction=incoming?'in':'out';
  const receipt=incoming?null:payments.find(p=>p.id===data.receiptId && p.direction==='in');
  check(incoming?amount<=due:receipt && amount<=refund && amount<=receipt.remaining,
    'LIMIT','Khoản tiền vượt số còn thu, cần hoàn hoặc khoản thu gốc còn lại.');
  if (receipt) check(when>=new Date(receipt.occurredAt).getTime(),'TIME','Thời điểm hoàn phải sau khi nhận tiền.');
  if (method==='cash' && data.allowRepeat!==true) {
    const [match]=await q(`SELECT 1 FROM managed_payments WHERE order_id=$1 AND direction=$2
      AND method='cash' AND amount=$3 AND account_key=$4 LIMIT 1`,[id,direction,amount,keys.account]);
    check(!match,'CASH_REPEAT','Đã có khoản tiền mặt giống số tiền và quỹ. Đây là một khoản khác?');
  }
  const reference=method==='bank'?keys.reference:'TM-'+randomUUID().toUpperCase();
  if(method==='bank') {
    const [prior]=await q(`SELECT 1 FROM finance_entries WHERE channel=$1 AND reference_key=$2
      UNION ALL SELECT 1 FROM pay_settlements WHERE channel=$1 AND reference_key=$2
      UNION ALL SELECT 1 FROM pay_events WHERE channel=$1 AND state='applied' AND managed_transfer_key(reference)=$2
      UNION ALL SELECT 1 FROM shop_cod_refunds WHERE channel=$1 AND reference_key=$2 LIMIT 1`,[channel,reference]);
    check(!prior,'TRANSFER','Mã giao dịch đã có trong sổ hoặc đợt đối soát.');
  }
  if(incoming && order.stock?.state==='shipped') {
    const [carrier]=await q('SELECT 1 FROM pay_shipments WHERE channel=$1 AND order_id=$2 AND amount>0',[channel,id]);
    check(!carrier,'COD','Đã bàn giao thu hộ. Kiểm tra đợt đối soát để tránh ghi trùng.');
  }
  try {
    const [saved]=await q(`INSERT INTO managed_payments(channel,order_id,version,direction,amount,occurred_at,method,account,reference,receipt_id,reason)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
      [channel,id,version+1,direction,amount,occurredAt,method,account,reference,receipt?.id??null,incoming?'':reason(data)]);
    return saved.id;
  } catch(e) {
    check(e.code!=='23505'||e.constraint!=='managed_transfer','TRANSFER','Mã giao dịch đã được ghi nhận trên tài khoản này. Kiểm tra lại trước khi tiếp tục.');
    throw e;
  }
}
