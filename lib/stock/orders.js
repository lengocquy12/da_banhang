import {splitPending,afterParcel} from './pending.js';
import {verifyVariants} from './identity.js';
import {randomUUID} from 'node:crypto';
import {check,text} from '../orders/validation.js';
import {count,portion,plus,allocate} from './cost.js';
import {code,document,key,settings,put,take,stale,uuid} from './ledger.js';
import {depositFor,requireReady} from '../pay/deposit.js';
import {enqueue} from '../pay/queue.js';

export const lots=async(q,channel,id)=> (await q(`SELECT id,sku,version,order_id AS "orderId",order_version AS "orderVersion",
  position,source,quantity,cost,transit,delivered,"returning",pending,passed,bad,amounts FROM stock_parcels
  WHERE channel=$1 AND order_id IS NOT DISTINCT FROM $2::integer ORDER BY position,sku,id`,[channel,id])).map(p=>({...p,cost:p.cost==null?null:Number(p.cost)}));
export async function orderStock(q,channel,id) {
  const [info]=id?await q(`SELECT state,version,expires_at AS "expiresAt",dispatch,
    coalesce(expires_at<=clock_timestamp(),false) AS overdue FROM stock_orders WHERE channel=$1 AND order_id=$2`,[channel,id]):[];
  if (!info) return null;
  const holds=await q('SELECT sku,quantity FROM stock_holds WHERE channel=$1 AND order_id=$2 AND quantity>0 ORDER BY sku',[channel,id]);
  return {...info,holds,parcels:info.state==='shipped'?await lots(q,channel,id):[]};
}
function group(lines) {
  const qty=new Map();
  for(const l of lines) qty.set(l.sku,count((qty.get(l.sku)??0)+count(l.quantity,1)));
  return qty;
}
async function state(d,id,next,minutes=null,dispatch=null) {
  await d.q(`INSERT INTO stock_orders(channel,order_id,state,version,expires_at,dispatch)
    VALUES($1,$2,$3,1,clock_timestamp()+$4::integer * interval '1 minute',$5)
    ON CONFLICT(channel,order_id) DO UPDATE SET state=$3,version=stock_orders.version+1,dispatch=$5,
      expires_at=CASE WHEN $3='held' AND stock_orders.state='held' THEN stock_orders.expires_at ELSE excluded.expires_at END`,
    [d.channel,id,next,next==='held'?minutes:null,dispatch]);
}
// Toàn bộ dòng cùng SKU dùng chung một hạn mức. Phần đơn đã giữ được tính lại cho chính đơn đó.
async function hold(d,id,lines,next,minutes,opening=false) {
  const {q,channel}=d,desired=group(lines);
  const old=group(await q('SELECT sku,quantity FROM stock_holds WHERE channel=$1 AND order_id=$2 AND quantity>0',[channel,id]));
  const skus=[...new Set([...old.keys(),...desired.keys()])].sort();
  if (!opening) await d.lock(skus);
  for(const sku of skus) {
    const b=d.get(sku),need=desired.get(sku)??0;
    check(b.good!==null,'UNCHECKED',sku+' · '+code(id)+' chưa kiểm kê, chưa thể giữ hàng.');
    const available=b.good-b.held+(old.get(sku)??0);
    check(need<=available,'SHORT',[sku,b.color,b.size,code(id)].filter(Boolean).join(' ')+' cần '+need+', còn '+available+', thiếu '+(need-available)+'.');
  }
  await state(d,id,next,minutes);
  for(const sku of skus) {
    const qty=desired.get(sku)??0,diff=qty-(old.get(sku)??0);
    if(!diff) continue;
    d.move(sku,{orderId:id,held:qty},b=>{b.held+=diff;});
    await q(`INSERT INTO stock_holds VALUES($1,$2,$3,$4) ON CONFLICT(channel,order_id,sku)
      DO UPDATE SET quantity=$4`,[channel,id,sku,qty]);
  }
}
export async function syncOrder(q,o,req) {
  if (!['confirm','edit','add','cancel'].includes(req.op)) return;
  const {channel,id,status}=o;
  if(status==='confirmed')verifyVariants(id,o.lines,o.catalog);
  const cfg=await settings(q,channel);
  if (!cfg.startedAt || status==='draft') return;
  const prev=await orderStock(q,channel,id);
  if(!prev && status==='cancelled') return;
  check(!prev || ['held','released'].includes(prev.state),'SHIPPED','Đã bàn giao hoặc đã đối chiếu. Dùng chứng từ trả hàng.');
  check(prev?.state!=='released'||status==='cancelled','RELEASED','Đã hết hạn. Kiểm tra và giữ lại trước khi sửa.');
  const op=status==='cancelled'?'release':req.op==='confirm'?'hold':'revise';
  const d=document(q,channel,{id:req.id,op,data:{orderId:id,version:o.version+1,lines:o.lines.map(({sku,quantity})=>({sku,quantity}))}});
  d.orderId=id;d.orderVersion=o.version+1;d.source=code(id);d.reason=req.data.reason?.trim()??'';
  const cancel=status==='cancelled';
  await hold(d,id,cancel?[]:o.lines,cancel?'cancelled':'held',cfg.minutes);
  await d.finish();
}
export async function expired(q,channel) {
  const due=await q(`SELECT h.order_id,m.version FROM stock_orders h JOIN managed_orders m ON m.channel=h.channel AND m.id=h.order_id
      WHERE h.channel=$1 AND h.state='held' AND h.expires_at<=clock_timestamp()
      AND NOT EXISTS (SELECT 1 FROM order_deposits d WHERE d.channel=h.channel AND d.order_id=h.order_id AND
        (d.waived_at IS NOT NULL OR EXISTS(SELECT 1 FROM pay_events e WHERE e.channel=h.channel AND e.order_id=h.order_id
          AND e.state='review' AND (coalesce(e.detail->>'issuance','false')<>'true' OR e.source='payos'))
          OR EXISTS(SELECT 1 FROM pay_qr r WHERE r.channel=h.channel AND r.order_id=h.order_id AND r.state='review'
            AND NOT EXISTS(SELECT 1 FROM pay_events e WHERE e.channel=r.channel AND e.order_id=r.order_id
              AND e.detail->>'orderCode'=r.order_code::text AND e.detail->>'issuance'='true'))))
      AND NOT EXISTS (SELECT 1 FROM managed_payments p WHERE p.order_id=h.order_id
        HAVING sum(CASE direction WHEN 'in' THEN amount ELSE -amount END)>0)
      ORDER BY h.order_id FOR UPDATE OF h`,[channel]);
  const skus=new Set();
  for(const {order_id:id,version} of due) {
    const d=document(q,channel,{id:randomUUID(),op:'expire',data:{orderId:id}});
    d.orderId=id;d.orderVersion=version;d.source=code(id);d.reason='Hết hạn giữ, chưa có tiền cọc';
    await hold(d,id,[],'released');
    await q(`UPDATE pay_qr SET state='invalid',cancelled_at=CASE WHEN provider='practice' OR state='creating' AND claimed_at IS NULL
      THEN clock_timestamp() END WHERE channel=$1 AND order_id=$2 AND purpose='deposit' AND state IN ('pending','creating')`,[channel,id]);
    for(const sku of (await d.finish()).skus) skus.add(sku);
  }
  return [...skus];
}

export async function parcel(d,sku,quantity,cost,source,where,order={},position=null) {
  const id=randomUUID();
  const amounts={transit:0,delivered:0,returning:0,pending:0,passed:0,bad:0,[where]:cost};
  await d.q(`INSERT INTO stock_parcels(channel,id,sku,source,order_id,order_version,position,version,
    quantity,cost,transit,delivered,"returning",pending,passed,bad,amounts)
    VALUES($1,$2,$3,$4,$5,$6,$7,1,$8,$9,$10,0,$11,0,0,0,$12)`,
    [d.channel,id,sku,source,order.id??null,order.version??null,position,quantity,cost,
      where==='transit'?quantity:0,where==='returning'?quantity:0,JSON.stringify(amounts)]);
  d.move(sku,{parcel:id,quantity,cost,source,orderId:order.id,position},b=>put(b,where,quantity,cost));
}
export async function carry(d,order,choice,minutes) {
  const {id,lines}=order;
  if(choice.state==='held') return hold(d,id,lines,'held',minutes,true);
  if(['closed','returned'].includes(choice.state)) return state(d,id,'closed');
  check(['transit','returning'].includes(choice.state),'STATE','Phân loại từng đơn cũ trước khi chốt.');
  const source=text(choice.source,100,true);
  await state(d,id,'shipped',null,source);
  // Không có vốn xuất gốc được đối chiếu thì để chưa biết, không lấy vốn tại shop thay thế.
  for(const l of lines) await parcel(d,l.sku,l.quantity,null,source,choice.state,order,l.position);
}
async function ship(d,order,info,lines) {
  const id=order.id;
  check(order.stage==='ready' && info.state==='held','STATE','Đơn phải sẵn sàng giao và được giữ đủ trước khi bàn giao.');
  const holds=group(info.holds),required=group(lines);
  check(holds.size===required.size && [...required].every(([k,n])=>holds.get(k)===n),'SHORT','Chưa giữ đủ hàng.');
  await d.lock([...required.keys()]);
  for(const [sku,quantity] of required) {
    const source=lines.filter(l=>l.sku===sku);
    const b=d.get(sku);
    const cost=portion(b.goodValue,quantity,b.good);
    const costs=cost===null?source.map(()=>null):allocate(cost,source.map(l=>l.quantity));
    d.move(sku,{quantity,cost,unit:cost===null?null:{value:b.goodValue,quantity:b.good},
      lines:source.map((l,i)=>({position:l.position,quantity:l.quantity,cost:costs[i]}))},row=>{
      row.held-=quantity;
      take(row,'good',quantity,cost);
    });
    await d.q('UPDATE stock_holds SET quantity=0 WHERE channel=$1 AND order_id=$2 AND sku=$3',[d.channel,id,sku]);
    for(const [i,l] of source.entries()) await parcel(d,sku,l.quantity,costs[i],d.source,'transit',order,l.position);
  }
  await state(d,id,'shipped',null,d.source);
}
async function transfer(d,p,action,data) {
  const {quantity:n}=data;
  count(n,1);
  const steps={deliver:['transit','delivered'],fail:['transit','returning'],return:['delivered','returning'],
    receive:['returning','pending'],inspect:['pending','passed']};
  check(Object.hasOwn(steps,action));
  const [from,to]=steps[action];
  check(n<=p[from],'LIMIT','Số lượng vượt phần còn lại của dòng bàn giao '+p.sku+'.');
  const value=portion(p.amounts[from],n,p[from]);
  const targets=action==='inspect'?[[to,count(data.good)],['bad',count(data.bad)]]:[[to,n]];
  check(targets.reduce((sum,pair)=>sum+pair[1],0)===n,'QUANTITY','Đạt và lỗi phải bằng số kiểm.');
  const values=value===null?targets.map(()=>null):allocate(value,targets.map(pair=>pair[1]));
  const b=d.get(p.sku);
  const pending=action==='inspect'?await splitPending(d.q,d.channel,b):null;
  const onRoad=['transit','returning'].includes(from) && b[from+'Value']===null?
    await d.q('SELECT id,amounts FROM stock_parcels WHERE channel=$1 AND sku=$2 AND (transit>0 OR "returning">0)',[d.channel,p.sku]):null;
  d.move(p.sku,{parcel:p.id,origin:p.source,position:p.position,quantity:n,cost:value,from,to,good:data.good,bad:data.bad},b=>{
    if(from!=='delivered') take(b,from,n,value);
    p[from]-=n;
    p.amounts[from]=p[from]===0?0:value===null?null:p.amounts[from]-value;
    if(pending)b.pendingValue=afterParcel(pending.parts,p,'pending',pending.value);
    if(onRoad)b[from+'Value']=afterParcel(onRoad,p,from);
    for(const [i,[k,num]] of targets.entries()) {
      if(!num) continue;
      p[k]+=num;p.amounts[k]=plus(p.amounts[k],values[i]);
      if(k!=='delivered') put(b,k==='passed'?'good':k,num,values[i]);
    }
  });
  await d.q(`UPDATE stock_parcels SET version=version+1,transit=$3,delivered=$4,"returning"=$5,pending=$6,passed=$7,bad=$8,
    amounts=$9 WHERE channel=$1 AND id=$2`,[d.channel,p.id,p.transit,p.delivered,p.returning,p.pending,p.passed,p.bad,JSON.stringify(p.amounts)]);
}
export async function transport(d,data,cfg,external) {
  const {action}=data,{channel,q}=d;
  check(['ship','rehold','deliver','fail','return','receive','inspect'].includes(action));
  d.op=action;
  d.reason=text(data.reason??'',240);
  d.source=text(data.source??'',100,action!=='rehold');
  d.at=data.occurredAt?data.occurredAt:null;
  let parcels,info;
  if(external) {
    check(uuid(data.id) && !['ship','rehold'].includes(action));
    parcels=(await lots(q,channel,null)).filter(l=>l.id===data.id);
    stale(parcels.length===1 && parcels[0].version===data.version);
  } else {
    check(Number.isSafeInteger(data.orderId));
    const [order]=await q("SELECT id,version,stage FROM managed_orders WHERE channel=$1 AND id=$2 AND status='confirmed' FOR UPDATE",[channel,data.orderId]);
    check(order,'ORDER','Không tìm thấy đơn xác nhận của shop.');
    info=await orderStock(q,channel,order.id);
    stale(order.version===data.orderVersion && info?.version===data.version);
    if(data.shipmentVersion!==undefined) {
      const [current]=await q('SELECT version FROM pay_shipments WHERE channel=$1 AND order_id=$2',[channel,order.id]);
      stale(current && current.version===data.shipmentVersion);
    }
    d.orderId=order.id;d.orderVersion=order.version;
    if(action==='ship'||action==='rehold') {
      const lines=await q('SELECT sku,position,quantity,name,color,size FROM managed_lines WHERE order_id=$1 AND version=$2 ORDER BY position',[order.id,order.version]);
      const variants=await q('SELECT sku,code,color,size FROM draft_variants WHERE channel=$1 AND sku=ANY($2::text[])',[channel,lines.map(l=>l.sku)]);
      verifyVariants(order.id,lines,variants);
      if(action==='rehold') {
        check(info.state==='released','STATE','Đơn chưa nhả hàng.');
        d.source=code(order.id);
        const deposit=await depositFor(q,channel,order.id);
        check(!deposit?.temporary && !deposit?.review,'DEPOSIT','Kiểm tra đơn đã hết giữ. Không tự gia hạn giỏ web.');
        await hold(d,order.id,lines,'held',cfg.minutes);
        if(deposit)await enqueue(q,channel,order.id);
        return;
      }
      // Chỉ một lần cho mỗi đơn (stock_ship_once) và mỗi mã bàn giao trong shop (stock_event).
      const [bill]=await q(`SELECT h.tracking,h.amount,j.answer->>'due' AS due FROM pay_shipments h
        JOIN managed_journal j ON j.order_id=h.order_id AND j.version=$3
        WHERE h.channel=$1 AND h.order_id=$2`,[channel,order.id,order.version]);
      const deposit=await depositFor(q,channel,order.id);
      requireReady(deposit);
      if(deposit)check(bill && Number(bill.amount)===deposit.cod && data.shipmentVersion!=null,
        'COD','Kiểm tra và xác nhận lại vận đơn trước khi giao.');
      if(bill) {
        // Chứng từ bàn giao nội bộ có thể khác mã vận đơn. Liên kết bằng (channel, order_id).
        check(Number(bill.amount)===Number(bill.due),'COD','Đơn đã thay đổi. Cập nhật số thu hộ trước khi bàn giao.');
      }
      d.event=JSON.stringify(['ship',key(d.source)]);
      const [opening]=await q("SELECT opening->'orders' AS orders,opening->'external' AS external FROM stock_settings WHERE channel=$1",[channel]);
      const prior=[...(opening.orders??[]),...(opening.external??[])];
      check(!prior.some(row=>['transit','returning'].includes(row.state) && key(row.source)===key(d.source)),
        'DUPLICATE','Mã bàn giao đã có trong kiểm kê đầu kỳ.');
      return ship(d,order,info,lines);
    }
    check(info.state==='shipped','STATE','Đơn chưa giao hãng.');
    parcels=info.parcels;
    await q('UPDATE stock_orders SET version=version+1 WHERE channel=$1 AND order_id=$2',[channel,order.id]);
  }
  if(data.id) parcels=parcels.filter(p=>p.id===data.id);
  else {
    check(['deliver','fail'].includes(action));
    parcels=parcels.filter(p=>p.transit);
  }
  check(parcels.length,'PARCEL','Không có dòng bàn giao phù hợp.');
  d.event=JSON.stringify([action,external?data.id:d.orderId,key(d.source)]);
  await d.lock(parcels.map(l=>l.sku));
  for(const p of parcels) await transfer(d,p,action,data.id?data:{quantity:p.transit});
}
