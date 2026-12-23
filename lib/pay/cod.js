import {check,integer} from '../orders/validation.js';
import {digest,instant,stale,uuid} from '../stock/ledger.js';
import {amount,event,makeReceipt,orderFor,orderRows,references,word} from './shared.js';

export async function shipment(ctx,q,data) {
  const {channel}=ctx;
  const row=await orderFor(q,channel,data.orderId);
  stale((row.shipmentVersion??0)===(data.version??0) && (data.orderVersion??row.version)===row.version);
  check(row.status==='confirmed' && (row.held || row.stock==='shipped' && !row.tracking),'STATE',
    'Cần đơn giữ hàng hoặc vận đơn chưa có thông tin hãng. Không sửa khi hàng đã đi.');
  const carrier=word(data.carrier,80),tracking=word(data.tracking);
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

async function preview(ctx,q,data) {
  const plan=batch(data),rows=await orderRows(q,ctx.channel),issues=[];
  if(plan.expected!==plan.net)issues.push('Số thực nhận lệch '+(plan.net-plan.expected).toLocaleString('vi-VN')+'đ so với gốc trừ phí.');
  const orders=[];
  for(const line of plan.items) {
    const row=rows.find(o=>o.orderId===line.orderId);
    check(row,'ORDER','Không tìm thấy đơn đã chốt của shop.');
    if(row.requested==null)issues.push(row.code+' chưa có vận đơn COD.');
    else if(line.amount>row.cod)issues.push(row.code+' vượt số đã giao còn thu '+row.cod.toLocaleString('vi-VN')+'đ.');
    if(row.lastDelivery && data.occurredAt && Math.floor(Date.parse(data.occurredAt)/1000)<Math.floor(new Date(row.lastDelivery).getTime()/1000)) {
      // Được ghi muộn đợt cũ nhưng chỉ trong phạm vi đã giao đến giây thực nhận.
      const [past]=await q(`SELECT sum((mv.detail->>'quantity')::bigint*l.price) AS delivered
        FROM stock_documents d JOIN stock_movements mv USING(channel,number)
        JOIN stock_parcels p ON p.channel=d.channel AND p.id=(mv.detail->>'parcel')::uuid AND p.order_id=d.order_id
        JOIN managed_lines l ON l.order_id=p.order_id AND l.version=p.order_version AND l.position=p.position
        WHERE d.channel=$1 AND d.order_id=$2 AND d.op='deliver' AND mv.detail->>'to'='delivered'
          AND d.occurred_at<date_trunc('second',$3::timestamptz)+interval '1 second'`,
        [ctx.channel,row.orderId,instant(data.occurredAt)]);
      if(line.amount>Number(past.delivered??0)-row.direct)
        issues.push(row.code+' có chứng từ giao sau thời điểm đối soát. Kiểm tra mốc thực nhận.');
    }
    orders.push({orderId:row.orderId,code:row.code,tracking:row.tracking,carrier:row.carrier,before:row.cod,
      after:row.cod-line.amount,version:row.version,stockVersion:row.stockVersion,shipmentVersion:row.shipmentVersion});
  }
  return {...plan,orders,issues,revision:digest([plan,orders])};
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
  return makeReceipt(tx,ctx.channel,row,data,ctx.requestId);
}

export async function resolve(ctx,q,data) {
  check(uuid(data.eventId));
  const [entry]=await q(`UPDATE pay_events SET state='resolved',decision=$3,actor=$4,resolved_at=clock_timestamp()
    WHERE channel=$1 AND request_id=$2 AND state='review' RETURNING state`,
    [ctx.channel,data.eventId,word(data.reason,240),word(ctx.actor||ctx.role)]);
  stale(entry);
  return entry;
}
