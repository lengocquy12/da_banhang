import {digest,instant} from '../stock/ledger.js';
import {event,orderFor,references,word} from './shared.js';

export const oldSummary='Đã báo có nhưng cần đối chiếu liên kết và từng dòng giao dịch với ngân hàng.';

export function transactionTime(s) {
  if(typeof s!=='string')return null;
  try {
    const t=s.replace(' ','T');
    return instant(/(Z|\+07:00)$/.test(t)?t:t+'+07:00');
  } catch {return null;}
}

// Cùng báo có có thể tới từ GET hoặc webhook, với cách viết mã khác nhau.
// Chuẩn hóa theo đúng chỉ mục biên nhận. Giờ ngân hàng có thể chỉ tới giây.
export async function lineIdentity(q,row,reference,amount,at){
  const [{key}]=await q('SELECT managed_transfer_key($1) AS key',[reference]);
  return {key,fingerprint:digest(['payos-transfer',row.request_id,key,amount,at.slice(0,19)])};
}

async function validate(q,row,response,cfg){
  if(!row.link_id || !row.qr || row.cancelled_at || response.id!==row.link_id ||
    response.orderCode!==Number(row.order_code) || response.amount!==Number(row.amount))
    return {problem:'Liên kết hoặc số tiền khác yêu cầu gốc. Tra lại đúng mã payOS.'};
  if(response.status!=='PAID')return {problem:'Trạng thái payOS chưa xác nhận đủ tiền.'};
  if(response.currency!==undefined && response.currency!=='VND')return {problem:'Yêu cầu không khớp VND.'};
  if(response.accountNumber!==undefined && response.accountNumber!==cfg.accountNumber)
    return {problem:'Tài khoản nhận trên yêu cầu không khớp.'};
  const keys=new Set(),lines=[];
  let total=0;
  for(const item of response.transactions){
    if(!item || typeof item!=='object')return {problem:'Thiếu dữ liệu giao dịch.'};
    if(item.accountNumber!==cfg.accountNumber)return {problem:'Có dòng sai hoặc thiếu tài khoản nhận.'};
    if(item.currency!==undefined && item.currency!=='VND')return {problem:'Có dòng không khớp VND.'};
    if(item.paymentLinkId!==undefined && item.paymentLinkId!==row.link_id ||
      item.orderCode!==undefined && item.orderCode!==response.orderCode)
      return {problem:'Có giao dịch không khớp liên kết payOS.'};
    if(item.code!==undefined && item.code!=='00' || item.status!==undefined && !['PAID','SUCCESS'].includes(item.status))
      return {problem:'Có dòng chưa xác nhận trạng thái thành công.'};
    if(!Number.isSafeInteger(item.amount) || item.amount<=0 || !Number.isSafeInteger(total+item.amount))
      return {problem:'Số tiền từng giao dịch phải là số nguyên đồng dương hợp lệ.'};
    const at=transactionTime(item.transactionDateTime);
    if(!at || Date.parse(at)<Date.parse(row.claimed_at)-2000)
      return {problem:'Cần kiểm tra thời điểm nhận của từng giao dịch.'};
    let reference;
    try {reference=word(item.reference);} catch {return {problem:'Có dòng thiếu hoặc sai mã giao dịch.'};}
    const {key,fingerprint}=await lineIdentity(q,row,reference,item.amount,at);
    if(!key || reference==='Chưa rõ')return {problem:'Thiếu mã giao dịch để đối chiếu.'};
    if(keys.has(key))return {problem:'Trùng mã giao dịch trong cùng lần tra. Kiểm tra từng khoản trên sao kê.'};
    keys.add(key);
    total+=item.amount;
    lines.push({reference,amount:item.amount,at,fingerprint});
  }
  if(response.amountRemaining!==0 || total!==response.amountPaid || total!==response.amount)
    return {problem:'Tổng các giao dịch chưa khớp số đã trả hoặc số tiền yêu cầu.'};
  // Khi đã có bảng kê đầy đủ, lần tra kế tiếp không được âm thầm
  // thay tiền, thời gian hoặc mã, dù cộng lại vẫn ra cùng số tổng.
  const previous=await q(`SELECT fingerprint,managed_transfer_key(reference) AS key,
      detail->>'batch'='true' AS batch FROM pay_events
    WHERE channel=$1 AND order_id=$2 AND source='payos' AND detail->>'requestId'=$3
      AND (detail->>'batch'='true' OR detail->>'verifiedLine'='true')`,
    [row.channel,row.order_id,row.request_id]);
  const proofs=new Set(lines.map(line=>line.fingerprint));
  if(previous.some(p=>(p.batch || keys.has(p.key)) && !proofs.has(p.fingerprint)))
    return {problem:'Mã, số tiền hoặc giờ nhận khác lần tra trước. Kiểm tra lại từng dòng với ngân hàng.'};
  return {lines};
}

// Chỉ gọi dưới khóa shop sau khi SDK đã xác minh chữ ký và tra lại yêu cầu.
// Lưu toàn bộ hoặc không lưu dòng nào. Không dùng tổng để tạo biên nhận.
export async function lookupLines(ctx,q,row,response,cfg,automatic){
  const {lines,problem}=await validate(q,row,response,cfg);
  if(problem)return {problem};
  const {channel}=ctx,id=row.order_id,code=Number(row.order_code);
  const order=await orderFor(q,channel,id);
  const saved=[];
  for(const {reference,amount,at,fingerprint} of lines){
    const refs=await references(q,channel,reference);
    const excess=!refs.length && amount>order.due?amount-order.due:0;
    const reason=excess?'Vượt số còn nợ. Kiểm tra chứng từ gốc, chưa ghi thu hoặc hoàn.':
      refs.length?'Mã đã có chứng từ. So lại tài khoản, số tiền và giờ nhận trước khi nối.':
        'Một trong các giao dịch của cùng mã payOS. Đối chiếu riêng với sao kê.';
    saved.push(await event(q,channel,{source:'payos',orderId:id,reference,amount,fingerprint,reason,
      detail:{orderCode:code,requestId:row.request_id,at,currency:'VND',via:automatic?'lookup-auto':'lookup',
        batch:true,...(excess?{excess}:{})}}));
  }
  // Nếu webhook đến trước, dùng lại đúng dòng đã lưu và đánh dấu dòng đó
  // thuộc bảng kê. Lần tra sau không được thay mã này bằng một mã khác.
  const linked=await q(`UPDATE pay_events SET detail=detail || '{"batch":true}'::jsonb
    WHERE channel=$1 AND order_id=$2 AND source='payos' AND detail->>'requestId'=$3
      AND detail->>'verifiedLine'='true' AND detail->>'batch' IS DISTINCT FROM 'true'
      AND request_id=ANY($4::uuid[]) RETURNING request_id`,
    [channel,id,row.request_id,saved.map(e=>e.eventId)]);
  // Bản cũ lưu tổng dưới mã yêu cầu. Chỉ thay cảnh báo tổng hoặc sự cố tra
  // của cùng liên kết. Không sửa báo có riêng, ghi chú, biên nhận hay số dư.
  const replaced=await q(`UPDATE pay_events SET state='resolved',resolved_at=clock_timestamp(),
    actor=$6,decision='Đã tra được từng giao dịch. Đối chiếu riêng từng mã, không ghi tiền theo tổng.',
    detail=detail || $7::jsonb
    WHERE channel=$1 AND order_id=$2 AND source='payos' AND state='review'
      AND reference=$3 AND amount=$4 AND detail->>'orderCode'=$3
      AND (detail->>'requestId' IS NULL OR detail->>'requestId'=$5)
      AND ((reason=$8 AND detail->>'requestId' IS NULL) OR detail->>'issuance'='true'
        OR detail->>'lookupId'=$5 AND detail->>'batchIssue'='true')
    RETURNING request_id`,[channel,id,String(code),row.amount,row.request_id,ctx.actor||ctx.role,
      JSON.stringify({outcome:'itemized',replacedBy:saved.map(e=>e.eventId)}),oldSummary]);
  const pending=saved.filter(e=>e.state==='review');
  const replayed=!replaced.length && !linked.length && saved.every(e=>e.replayed);
  if(pending.length)await q(`UPDATE pay_qr SET state='review' WHERE channel=$1 AND request_id=$2
    AND state IN ('pending','creating')`,[channel,row.request_id]);
  return {state:pending.length?'review':'resolved',replayed,
    reason:pending.length?'Còn '+pending.length+' khoản cần đối chiếu trên đơn.':'Các giao dịch đã có kết quả đối chiếu.'};
}
