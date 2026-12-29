import {check,integer} from '../orders/validation.js';
import {digest,instant,stale,uuid} from '../stock/ledger.js';
import {amount,event,makeReceipt,orderFor,orderRows,references,word} from './shared.js';
import {finishDeposit,requireReady} from './deposit.js';
import {enqueue} from './queue.js';

export async function shipment(ctx,q,data) {
  const {channel}=ctx;
  const row=await orderFor(q,channel,data.orderId);
  stale((row.shipmentVersion??0)===(data.version??0) && (data.orderVersion??row.version)===row.version);
  check(row.status==='confirmed' && (row.held || row.stock==='shipped' && !row.tracking),'STATE',
    'Cần đơn giữ hàng hoặc vận đơn chưa có thông tin hãng. Không sửa khi hàng đã đi.');
  const carrier=word(data.carrier,80),tracking=word(data.tracking);
  if(row.deposit){
    requireReady(row.deposit);
    check(row.due===row.deposit.cod && data.orderVersion===row.version,'DUE','Kiểm tra lại tiền thu hộ theo đơn mới nhất.');
  }
  check(amount(data.amount,true)===row.due,'DUE','Số thu hộ phải bằng số còn thiếu sau cọc và khoản hoàn đã duyệt.');
  const [dup]=await q(`SELECT 1 FROM pay_shipments WHERE channel=$1 AND order_id<>$2
    AND managed_transfer_key(tracking)=managed_transfer_key($3)`,[channel,row.orderId,tracking]);
  check(!dup,'TRACKING','Mã vận đơn đã dùng cho một đơn khác.');
  const [saved]=await q(`INSERT INTO pay_shipments(channel,order_id,carrier,tracking,amount,advance,version,occurred_at)
    VALUES($1,$2,$3,$4,$5,$6,1,clock_timestamp()) ON CONFLICT(channel,order_id)
    DO UPDATE SET carrier=$3,tracking=$4,amount=$5,advance=$6,version=pay_shipments.version+1,recorded_at=clock_timestamp()
    RETURNING version`,[channel,row.orderId,carrier,tracking,row.due,row.direct]);
  return {...saved,orderId:row.orderId,carrier,tracking,amount:row.due,advance:row.direct};
}

function batch(data) {
  check(Array.isArray(data.items) && data.items.length>0 && data.items.length<=200,'BATCH','Chọn 1 đến 200 vận đơn.');
  const seen=new Set();
  let gross=0,fees=0;
  const items=data.items.map(item=>{
    const orderId=integer(item?.orderId,2147483647),fee=amount(item.fee,true),paid=amount(item.amount);
    check(!seen.has(orderId),'DUPLICATE','Mỗi đơn chỉ xuất hiện một lần trong một đợt.');
    seen.add(orderId);
    check(fee<=paid,'FEE','Phí vượt phần tiền về của đơn. Kiểm tra lại với hãng.');
    gross=amount(gross+paid);
    fees=amount(fees+fee,true);
    return {orderId,fee,amount:paid};
  }).sort((a,b)=>a.orderId-b.orderId);
  return {items,gross,fees,expected:gross-fees,net:amount(data.net,true)};
}

// Tính gộp cho cả đợt theo giây, đúng độ chính xác của ô thực nhận.
// Cùng một lịch sử phục vụ cả hạn mức khi ghi và việc rà soát chỉ đọc.
// $2=null chọn mọi vận đơn, $3=null chỉ xét các mốc đã có đối soát.
const timeline=`WITH tracked AS (
    SELECT channel,order_id,amount AS requested FROM pay_shipments
    WHERE channel=$1 AND ($2::integer[] IS NULL OR order_id=ANY($2))
  ), flow(order_id,ts,sold,cod,mark) AS (
    SELECT order_id,$3::timestamptz,0::numeric,0::numeric,true FROM tracked WHERE $3::timestamptz IS NOT NULL
    UNION ALL
    SELECT d.order_id,d.occurred_at,(mv.detail->>'quantity')::numeric*l.price,0,false
      FROM stock_documents d JOIN tracked t USING(channel,order_id)
      JOIN stock_movements mv ON mv.channel=d.channel AND mv.number=d.number
      JOIN stock_parcels p ON p.channel=d.channel AND p.id=(mv.detail->>'parcel')::uuid AND p.order_id=d.order_id
      JOIN managed_lines l ON l.order_id=p.order_id AND l.version=p.order_version AND l.position=p.position
      WHERE d.op='deliver' AND mv.detail->>'to'='delivered'
    UNION ALL
    SELECT r.order_id,r.recorded_at,-r.amount,0,false FROM shop_returns r JOIN tracked t USING(channel,order_id)
      JOIN stock_documents d ON d.channel=r.channel AND d.number=r.document_no WHERE d.op='return'
    UNION ALL
    SELECT m.order_id,m.occurred_at,CASE m.direction WHEN 'in' THEN -m.amount ELSE m.amount END,0,false
      FROM managed_payments m JOIN tracked t USING(channel,order_id)
    UNION ALL
    SELECT a.order_id,s.occurred_at,0,a.amount,true FROM pay_allocations a JOIN tracked t USING(channel,order_id)
      JOIN pay_settlements s USING(channel,request_id)
    UNION ALL
    SELECT r.order_id,r.occurred_at,0,-r.amount,false FROM shop_cod_refunds r JOIN tracked t USING(channel,order_id)
  ), moments AS (
    SELECT order_id,date_trunc('second',ts) AS at,sum(sold) AS sold,sum(cod) AS cod,bool_or(mark) AS to_check
      FROM flow GROUP BY 1,2
  ), balances AS (
    SELECT order_id,at,to_check,least(requested,sum(sold) OVER w)-sum(cod) OVER w AS remaining
      FROM moments JOIN tracked USING(order_id) WINDOW w AS (PARTITION BY order_id ORDER BY at)
  )`;

async function preview(ctx,q,data) {
  const plan=batch(data),rows=await orderRows(q,ctx.channel),issues=[];
  const at=data.occurredAt==null?null:instant(data.occurredAt);
  // Nhập bù làm giảm số còn thu tại giây chọn và mọi đợt đã ghi sau giây đó.
  const limits=at?await q(timeline+`
    SELECT order_id,min(remaining) AS available FROM balances
    WHERE to_check AND at>=date_trunc('second',$3::timestamptz) GROUP BY order_id`,
    [ctx.channel,plan.items.map(item=>item.orderId),at]):[];
  const byOrder=new Map(limits.map(r=>[r.order_id,BigInt(r.available)]));
  if(plan.expected!==plan.net)issues.push('Số thực nhận lệch '+(plan.net-plan.expected).toLocaleString('vi-VN')+'đ so với gốc trừ phí.');
  const orders=[];
  for(const line of plan.items) {
    const row=rows.find(o=>o.orderId===line.orderId);
    check(row,'ORDER','Không tìm thấy đơn đã chốt của shop.');
    const capacity=at?byOrder.get(row.orderId)??0n:BigInt(row.cod);
    const maximum=capacity<0n?0:capacity<BigInt(row.cod)?Number(capacity):row.cod;
    const excess=Math.max(0,line.amount-maximum);
    if(row.requested==null)issues.push(row.code+' chưa có vận đơn COD.');
    else if(excess)issues.push(row.code+' vượt số COD còn thu tại mốc thực nhận '+excess.toLocaleString('vi-VN')+
      'đ. Kiểm tra thời gian giao, tiền cọc và các đợt đã đối soát.');
    orders.push({orderId:row.orderId,code:row.code,tracking:row.tracking,carrier:row.carrier,before:row.cod,
      maximum,excess,after:row.cod-line.amount,version:row.version,stockVersion:row.stockVersion,shipmentVersion:row.shipmentVersion});
  }
  return {...plan,orders,issues,revision:digest([plan,orders])};
}

export async function codAudit(ctx,q) {
  return q(timeline+` SELECT s.reference,h.tracking,a.order_id AS "orderId",s.occurred_at AS "occurredAt",
      -x.remaining AS excess
    FROM pay_allocations a JOIN pay_settlements s USING(channel,request_id)
    JOIN pay_shipments h USING(channel,order_id)
    JOIN balances x ON x.order_id=a.order_id AND x.at=date_trunc('second',s.occurred_at)
    WHERE a.channel=$1 AND x.remaining<0 ORDER BY s.occurred_at,a.order_id`,[ctx.channel,null,null]);
}

export async function settle(ctx,q,data,mode,tx) {
  const {channel,requestId,actor}=ctx;
  if(mode==='preview')return preview(ctx,q,data);
  const reference=word(data.reference),account=word(data.account,80),occurredAt=instant(data.occurredAt);
  const plan=batch(data);
  const [keys]=await q('SELECT managed_transfer_key($1) AS reference,managed_transfer_key($2) AS account',[reference,account]);
  const fingerprint=digest([keys,occurredAt,plan]);
  const [old]=await q(`SELECT request_id,fingerprint FROM pay_settlements
    WHERE channel=$1 AND reference_key=managed_transfer_key($2)`,[channel,reference]);
  if(old) {
    check(old.fingerprint===fingerprint,'CONFLICT','Mã đợt đã ghi với nội dung khác. Đối chiếu trước khi lập đợt mới.');
    return {state:'settled',requestId:old.request_id,...plan,replayed:true};
  }
  const result=await preview(ctx,q,data);
  if((await references(q,channel,reference)).length)result.issues.push('Mã giao dịch đã có trong tiền đơn hàng hoặc sổ quỹ.');
  if(mode==='flag') {
    return event(q,channel,{source:'cod',fingerprint,reference,orderId:plan.items.length===1?plan.items[0].orderId:null,
      amount:plan.net,reason:result.issues.join(' ')||word(data.reason,240),detail:{...plan,account,occurredAt}});
  }
  check(!result.issues.length,'UNMATCHED',result.issues.join(' '));
  if(data.revision!=null)stale(result.revision===data.revision);
  await q(`INSERT INTO pay_settlements(channel,request_id,reference,account,occurred_at,actor,fingerprint,net)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,[channel,requestId,reference,account,occurredAt,word(actor||ctx.role),fingerprint,plan.net]);
  for(const line of plan.items)await q(`INSERT INTO pay_allocations(channel,request_id,order_id,amount,fee)
    VALUES($1,$2,$3,$4,$5)`,[channel,requestId,line.orderId,line.amount,line.fee]);
  for(const line of plan.items)await ctx.refreshOrder?.(tx,line.orderId,'settle',reference);
  return {state:'settled',requestId,...plan};
}

export async function manual(ctx,q,tx,data) {
  const row=await orderFor(q,ctx.channel,data.orderId);
  stale(row.version===data.version);
  check(data.verified===true,'VERIFY','Chỉ ghi nhận sau khi kiểm tra tài khoản thực nhận.');
  check(row.status==='confirmed' && amount(data.amount)<=row.due,'DUE','Khoản chuyển vượt số còn phải thu.');
  check(!row.tracking || row.stock==='held','COD','Đã giao hãng. Đối chiếu khoản thu hộ và ghi tại đơn gốc.');
  check(!(await references(q,ctx.channel,word(data.reference))).length,'DUPLICATE','Mã này đã có trong đơn hoặc sổ quỹ.');
  if(row.deposit){
    const d=row.deposit;
    check(row.held && d.missing>0 && data.amount<=d.missing && !row.overdue &&
      word(data.account,80)===d.account && Date.parse(instant(data.occurredAt))>=Date.parse(d.startedAt)-2000,
      'DEPOSIT','Số tiền, tài khoản hoặc thời hạn cọc chưa khớp.');
    if(d.review){
      const [match]=await q(`SELECT
          (count(*)=1 AND bool_and(coalesce(detail->>'missing'='true',false)
            AND managed_transfer_key(reference)=managed_transfer_key($3) AND amount=$4))
          OR (count(*)=0 AND EXISTS (
            SELECT 1 FROM pay_qr r JOIN pay_events e ON e.channel=r.channel AND e.order_id=r.order_id
            WHERE r.channel=$1 AND r.request_id=$5 AND r.state='review' AND r.order_id=$2
              AND e.state='resolved' AND e.detail->>'orderCode'=r.order_code::text
              AND e.resolved_at>=r.recorded_at AND e.decision<>'')) AS ok
        FROM pay_events WHERE channel=$1 AND order_id=$2 AND state='review'`,[ctx.channel,row.orderId,data.reference,data.amount,d.requestId]);
      check(match?.ok,'REVIEW','Đối chiếu giao dịch trước khi ghi cọc.');
    }
  }
  const result=await makeReceipt(tx,ctx.channel,row,data,ctx.requestId);
  if(row.deposit){
    await enqueue(q,ctx.channel,row.orderId);
    await finishDeposit(q,ctx.channel,row.orderId,ctx.store?.printing);
  }
  return result;
}

export async function resolve(ctx,q,data) {
  check(uuid(data.eventId));
  const [entry]=await q(`UPDATE pay_events SET state='resolved',decision=$3,actor=$4,resolved_at=clock_timestamp()
    WHERE channel=$1 AND request_id=$2 AND state='review' RETURNING state`,
    [ctx.channel,data.eventId,word(data.reason,240),word(ctx.actor||ctx.role)]);
  stale(entry);
  return entry;
}
