import {randomUUID} from 'node:crypto';
import {persist,confirmOrder} from '../orders/managed.js';
import {policyView,savePolicy,staffDeposit,depositFor,finishDeposit} from '../pay/deposit.js';
import {enqueue} from '../pay/queue.js';
import {oldSummary} from '../pay/lookup.js';
import {query,complete,findOrder,rooms} from '../orders/managed-read.js';
import {check,integer,text,reason,catalogFor} from '../orders/validation.js';
import {describe} from '../../public/rules.js';
import {digest,stale,uuid,instant} from '../stock/ledger.js';
import {stockLock} from '../stock/index.js';
import {catalogOnly,policyFields,policyRequired} from '../web/catalog.js';

// Checkout đã khóa shop và đối chiếu giá. web_requests giữ UUID ngoài theo nguồn.
// Ghi phiên bản đầu của đơn trong cùng giao dịch bằng ID nhật ký nội bộ.
export async function intake(tx,channel,{source,requestId,lines,contact,confirm,ctx,policyRevision,printerRevision,draft}) {
  check(['web','zalo','manual'].includes(source) && uuid(requestId) &&
    (complete(contact) || draft===true && source!=='web' && !confirm) && lines.length);
  const q=query(tx);
  const scope=channel+':'+source,customer=source+':'+randomUUID();
  const catalog=await catalogFor(q,channel,scope);
  const selected=new Set();
  const items=lines.map(({sku,quantity,price})=>{
    const v=catalog.find(v=>v.sku===sku && v.active);
    check(v?.inventory && !selected.has(sku) && v.available>=integer(quantity,999),
      'SHORT',sku+' chưa kiểm kê hoặc không đủ hàng. Kiểm tra lại giỏ.');
    selected.add(sku);
    return {sku,quantity,name:describe(v),color:v.color,size:v.size,price:integer(price),
      key:customer,comment:'',draftLine:null};
  });
  const [region]=await q(`INSERT INTO draft_rooms(scope,channel,room_id,revision) VALUES($1,$2,$3,1)
    ON CONFLICT(scope) DO UPDATE SET revision=draft_rooms.revision+1 RETURNING revision`,[scope,channel,source]);
  const number=region.revision;
  await q("INSERT INTO draft_customers VALUES($1,$2,$3,$4,'')",[scope,customer,number,contact.recipient||'Nháp #'+number]);
  await q('INSERT INTO draft_orders(scope,customer) VALUES($1,$2)',[scope,customer]);
  const order={source,channel,scope,customer,roomId:source,number,contact,draftVersion:0,version:0,
    lines:items,payments:[],stage:'waiting',status:'draft',packingNote:''};
  const answer=await persist(q,order,{id:randomUUID(),op:'intake'},digest([source,requestId,lines,contact]),
    {reason:source==='web'?'Khách gửi giỏ hàng':source==='manual'?'Nhập đơn tại shop':'Nhân viên nhập đơn Zalo',fields:Object.keys(contact)});
  if(confirm) {
    const current=await findOrder(q,{channel,roomId:source},customer);
    const request={op:'confirm',id:randomUUID(),data:{verified:true,printerRevision,policyRevision}};
    await confirmOrder(q,ctx,current,request,digest([requestId,source,'confirm']),{temporary:source==='web'});
  }
  return {orderId:order.id,code:answer.code,total:answer.total};
}

export async function resolveOrder(q,channel,id) {
  const [row]=await q(`SELECT r.room_id AS "roomId",m.customer FROM managed_orders m
    JOIN draft_rooms r USING(channel,scope) WHERE m.channel=$1 AND m.id=$2`,[channel,integer(id,2147483647)]);
  check(row,'ORDER','Không tìm thấy đơn trong shop này.');
  return findOrder(q,{channel,roomId:row.roomId},row.customer);
}

// Phiên bản mới phản ánh tiền về/đã hoàn mà không biến đối soát thành biên nhận thứ hai.
export async function refreshOrder(tx,channel,orderId,op,reference) {
  const q=query(tx),order=await resolveOrder(q,channel,orderId);
  return persist(q,order,{id:randomUUID(),op},digest([orderId,op,order.version,reference]),
    {reason:reference,fields:[]});
}

async function returns(q,channel,orderId) {
  return q(`SELECT d.number,d.op,d.source,d.occurred_at AS "occurredAt",p.id AS "parcelId",p.sku,
    (m.detail->>'quantity')::int AS quantity,(m.detail->>'cost')::bigint AS cost,l.price,
    r.reason,r.recorded_at AS approved FROM stock_documents d JOIN stock_movements m USING(channel,number)
    JOIN stock_parcels p ON p.channel=d.channel AND p.order_id=d.order_id AND p.id=(m.detail->>'parcel')::uuid
    JOIN managed_lines l ON l.order_id=p.order_id AND l.version=p.order_version AND l.position=p.position
    LEFT JOIN shop_returns r ON r.channel=d.channel AND r.document_no=d.number AND r.parcel_id=p.id
    WHERE d.channel=$1 AND d.order_id=$2 AND ((d.op='return' AND m.detail->>'from'='delivered')
      OR (d.op='fail' AND m.detail->>'from'='transit'))
    ORDER BY d.number`,[channel,orderId]);
}
async function allocations(q,channel,orderId) {
  return q(`SELECT a.request_id AS id,s.reference,s.occurred_at AS "occurredAt",a.fee,a.amount,
    a.amount-coalesce((SELECT sum(r.amount) FROM shop_cod_refunds r WHERE r.order_id=a.order_id AND
      r.channel=a.channel AND r.settlement_id=a.request_id),0) AS remaining
    FROM pay_allocations a JOIN pay_settlements s USING(channel,request_id)
    WHERE a.channel=$1 AND a.order_id=$2 ORDER BY s.occurred_at`,[channel,orderId]);
}
async function adjust(ctx,op,data) {
  const {db,channel,role,requestId,actor}=ctx;
  check(role==='owner' && uuid(requestId) && data.verified===true,'DENIED','Chủ shop cần xác nhận chứng từ.');
  const hash=digest([op,data]),note=reason(data);
  return db.transaction(async tx=>{
    const q=query(tx);
    await stockLock(q,channel);
    const [old]=await q(`SELECT fingerprint,order_id FROM shop_returns WHERE channel=$1 AND request_id=$2
      UNION ALL SELECT fingerprint,order_id FROM shop_cod_refunds WHERE channel=$1 AND request_id=$2`,[channel,requestId]);
    if(old) {
      check(hash===old.fingerprint,'KEY_CONFLICT','Mã yêu cầu đã dùng cho nội dung khác.');
      return {id:old.order_id};
    }
    const o=await resolveOrder(q,channel,data.id);
    stale(o.version===data.version && o.stock?.state==='shipped' && o.status==='confirmed');
    if(op==='approve') {
      const row=(await returns(q,channel,o.id)).find(r=>r.number===data.number && r.parcelId===data.parcelId);
      check(row && !row.approved,'RETURN','Chứng từ trả không hợp lệ hoặc đã duyệt.');
      const value=row.price*row.quantity;
      check(Number.isSafeInteger(value) && o.returned+value<=o.total);
      await q(`INSERT INTO shop_returns(channel,order_id,parcel_id,document_no,quantity,amount,cost,request_id,reason,actor,fingerprint)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [channel,o.id,row.parcelId,row.number,row.quantity,value,row.cost,requestId,note,actor,hash]);
    } else {
      const a=(await allocations(q,channel,o.id)).find(r=>r.id===data.settlementId);
      const amount=integer(data.amount,Number.MAX_SAFE_INTEGER);
      check(a && amount<=o.refund && amount<=Number(a.remaining),'LIMIT','Vượt tiền cần hoàn hoặc gốc COD đã về.');
      const at=instant(data.occurredAt);
      check(Date.parse(at)>=Date.parse(a.occurredAt),'TIME','Chưa nhận tiền COD tại thời điểm này.');
      const account=text(data.account,80,true),reference=text(data.reference,100,true);
      const [dup]=await q(`SELECT 1 FROM managed_payments WHERE channel=$1 AND reference_key=managed_transfer_key($2)
        UNION ALL SELECT 1 FROM finance_entries WHERE channel=$1 AND reference_key=managed_transfer_key($2)
        UNION ALL SELECT 1 FROM pay_settlements WHERE channel=$1 AND reference_key=managed_transfer_key($2)
        UNION ALL SELECT 1 FROM shop_cod_refunds WHERE channel=$1 AND reference_key=managed_transfer_key($2)`,[channel,reference]);
      check(!dup,'TRANSFER','Đã có chứng từ chứa mã chuyển khoản này.');
      await q(`INSERT INTO shop_cod_refunds(channel,order_id,request_id,settlement_id,amount,account,reference,reason,occurred_at,actor,fingerprint)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,[channel,o.id,requestId,a.id,amount,account,reference,note,at,actor,hash]);
    }
    await refreshOrder(tx,channel,o.id,op,note);
    return {id:o.id};
  });
}

async function list(q,{channel,role},search='') {
    const term=text(search,160).toLocaleLowerCase('vi-VN').trim();
    const groups=await rooms(q,channel,true);
    const states=await q(`SELECT m.id,h.state,t.tracking,
      (SELECT c.phone FROM managed_contacts c WHERE c.order_id=m.id ORDER BY version DESC LIMIT 1) AS phone_search,
      EXISTS(SELECT 1 FROM stock_parcels p WHERE p.channel=m.channel AND p.order_id=m.id AND p.transit>0) AS moving,
      EXISTS(SELECT 1 FROM pay_events e WHERE e.channel=m.channel AND e.order_id=m.id AND e.state='review')
      OR EXISTS(SELECT 1 FROM stock_documents d JOIN stock_movements v USING(channel,number)
        WHERE d.channel=m.channel AND d.order_id=m.id AND d.op IN ('return','fail')
        AND NOT EXISTS (SELECT 1 FROM shop_returns r WHERE r.channel=d.channel AND r.document_no=d.number AND r.parcel_id::text=v.detail->>'parcel')) AS review,
      (SELECT recorded_at FROM managed_journal j WHERE j.order_id=m.id AND j.version=m.version) AS updated
      FROM managed_orders m LEFT JOIN stock_orders h ON h.channel=m.channel AND h.order_id=m.id
      LEFT JOIN pay_shipments t ON t.channel=m.channel AND t.order_id=m.id WHERE m.channel=$1`,[channel]);
    const byId=new Map(states.map(s=>[s.id,s]));
    return groups.flatMap(g=>g.orders.map(o=>{
      if(role==='staff') {
        for(const key of ['returned','settled','net','payment','refund','unheldPayment'])delete o[key];
        if(o.deposit)o.deposit=staffDeposit(o.deposit);
      }
      const {phone_search,...state}=byId.get(o.id)??{};
      if(term && ![o.code,o.recipient,o.nickname,o.username,state.tracking,...(o.goods??[]).flatMap(l=>[l.sku,l.name])]
        .some(v=>v?.toLocaleLowerCase('vi-VN').includes(term)) &&
        !(/^[+0-9 .()-]{3,}$/.test(term) && phone_search?.replace(/^\+84/,'0').includes(term.replace(/[ .()-]/g,'').replace(/^\+84/,'0'))))return null;
      return {...o,...state,review:!!(state.review||o.deposit?.review),roomId:g.roomId,createdAt:g.createdAt};
    }).filter(Boolean));
}

// Không cần trả toàn bộ danh sách và số tiền các đơn khi chỉ mở đầu ca.
async function shift(q,ctx) {
  const {channel,store,health={}}=ctx;
  const [counts]=await q(`SELECT
    (count(*) FILTER (WHERE coalesce(m.status,'draft')='draft'))::int AS waiting,
    (count(*) FILTER (WHERE m.status='confirmed' AND m.stage IN ('waiting','packing') AND h.state='held'))::int AS packing,
    (count(*) FILTER (WHERE m.status='confirmed' AND m.stage='ready' AND h.state='held'))::int AS ready
    FROM draft_rooms r JOIN draft_orders d USING(scope)
    LEFT JOIN managed_orders m USING(scope,customer)
    LEFT JOIN stock_orders h ON h.channel=r.channel AND h.order_id=m.id
    WHERE r.channel=$1`,[channel]);
  const pending=await q(`SELECT m.id,r.room_id AS "roomId",d.customer,c.number,
    coalesce(m.source,'tiktok_live') AS source,coalesce(nullif(p.recipient,''),c.nickname) AS recipient,
    coalesce(j.recorded_at,r.created_at) AS at
    FROM draft_rooms r JOIN draft_orders d USING(scope) JOIN draft_customers c USING(scope,customer)
    LEFT JOIN managed_orders m USING(scope,customer)
    LEFT JOIN managed_journal j ON j.order_id=m.id AND m.version=j.version
    LEFT JOIN LATERAL (SELECT recipient FROM managed_contacts WHERE order_id=m.id ORDER BY version DESC LIMIT 1) p ON true
    WHERE r.channel=$1 AND coalesce(m.status,'draft')='draft'
    ORDER BY coalesce(j.recorded_at,r.created_at) DESC,c.number DESC LIMIT 6`,[channel]);
  const low=await q(`SELECT v.sku,v.color,v.size,p.name,b.good-b.held AS available
    FROM draft_variants v JOIN draft_products p USING(channel,code)
    JOIN stock_balances b ON b.channel=v.channel AND b.sku=v.sku
    WHERE v.channel=$1 AND v.active AND b.good-b.held<=3 ORDER BY available,v.sku`,[channel]);
  const print=await q(`SELECT j.order_id AS id,j.state,j.created_at AS at
    FROM print_jobs j JOIN managed_orders m ON m.id=j.order_id AND m.channel=j.channel
    WHERE j.channel=$1 AND m.status<>'cancelled'
    AND (j.state IN ('review','unknown') OR (j.state IN ('sent','waiting') AND j.error_code IS NOT NULL)
      OR (j.state='sending' AND j.updated_at < clock_timestamp()-interval '75 seconds'))
    AND NOT EXISTS(SELECT 1 FROM print_jobs newer WHERE newer.channel=j.channel AND newer.order_id=j.order_id
      AND newer.created_at>j.created_at AND newer.state IN ('simulated','sent') AND newer.error_code IS NULL)
    ORDER BY j.created_at DESC`,[channel]);
  const [web]=await q("SELECT enabled,to_jsonb(s)->'policy' AS policy FROM web_settings s WHERE channel=$1",[channel]);
  // Trạng thái nhận giỏ có thể đổi ngay trong ca. Đọc lại cấu hình đã lưu,
  // riêng việc đóng cổng khách bằng cấu hình máy chủ luôn có hiệu lực.
  const receiving=!!web?.enabled && !catalogOnly(ctx) && ctx.env?.SHOP_WEB_ENABLED!=='0' &&
    (!policyRequired(ctx) || policyFields.every(k=>web.policy?.[k]?.trim()));
  const [stock]=await q('SELECT started_at FROM stock_settings WHERE channel=$1',[channel]);
  const policy=await policyView(q,ctx,false);
  const expired=[];
  if(policy.required) {
    const rows=await list(q,ctx);
    const held=rows.filter(o=>o.status==='confirmed' && o.state==='held');
    counts.deposit=held.filter(o=>o.deposit&&!o.deposit.ready&&!o.deposit.review).length;
    counts.review=rows.filter(o=>o.review).length;
    for(const o of held)if(o.deposit?.expiredHold && o.deposit.review){
      const {received,missing,holdEnd}=o.deposit;
      expired.push({id:o.id,received,missing,holdEnd,items:o.items});
    }
    const available=held.filter(o=>!o.review&&(!o.deposit||o.deposit.ready&&!o.deposit.temporary));
    counts.packing=available.filter(o=>o.stage!=='ready').length;
    counts.ready=available.filter(o=>o.stage==='ready').length;
  }
  const printer=await store.printing.status(q,channel);
  return {counts,pending,expired,low,print,stock:!!stock?.started_at,policy,
    connections:{web:receiving,live:health.live===true,printer:printer.enabled,simulated:printer.simulated,printReady:health.print===true,
      ...(ctx.role==='owner'?{pay:health.pay===true,backupAt:health.backupAt??null}:{})}};
}

export async function orders(ctx,op,data={}) {
  const {store,channel,db,role,requestId}=ctx;
  check(role==='owner'||role==='staff','DENIED','Cần đăng nhập quản lý.');
  if(op==='list')return db.transaction(tx=>list(query(tx),ctx,data.search),true);
  if(op==='policy')return db.transaction(tx=>policyView(query(tx),ctx),true);
  if(op==='savePolicy'||op==='waive'){
    check(role==='owner' && uuid(requestId),'DENIED','Chỉ chủ shop được thay đổi chính sách hoặc miễn cọc.');
    return db.transaction(async tx=>{
      const q=query(tx);
      await stockLock(q,channel);
      if(op==='savePolicy')return savePolicy(q,ctx,data);
      const note=reason(data),hash=digest([op,data]);
      const [old]=await q('SELECT fingerprint,answer FROM managed_journal WHERE channel=$1 AND request_id=$2',[channel,requestId]);
      if(old){check(old.fingerprint===hash,'KEY_CONFLICT','Mã thao tác đã dùng.');return old.answer;}
      const o=await resolveOrder(q,channel,data.id);
      stale(o.version===data.version);
      check(o.status==='confirmed' && o.stock?.state==='held' && !o.stock.overdue && o.deposit?.missing>0 &&
        !o.deposit.review,'DEPOSIT','Chỉ miễn khi còn thiếu cọc, còn giữ và không có giao dịch cần đối chiếu.');
      const answer=await persist(q,o,{op,id:requestId},hash,{reason:note,fields:['waiver']});
      await q(`UPDATE order_deposits SET waived_by=$3,waived_at=clock_timestamp(),waiver_reason=$4,waiver_version=$5
        WHERE channel=$1 AND order_id=$2`,[channel,o.id,ctx.actor||role,note,answer.version]);
      await q("UPDATE stock_orders SET expires_at=NULL WHERE channel=$1 AND order_id=$2 AND state='held'",[channel,o.id]);
      await enqueue(q,channel,o.id);
      await finishDeposit(q,channel,o.id,store.printing);
      return answer;
    });
  }
  if(op==='shift')return db.transaction(tx=>shift(query(tx),ctx),true);
  if(op==='approve'||op==='codRefund')return adjust(ctx,op,data);
  const detail=()=>db.transaction(async tx=>{
    const q=query(tx);
    if(op==='detail' && data.probe===true) {
      const [o]=await q(`SELECT m.id,coalesce(m.version,0) AS version,d.version AS "draftVersion",
          h.version AS "stockVersion",p.version AS "shipmentVersion"
        FROM draft_rooms r JOIN draft_orders d USING(scope) LEFT JOIN managed_orders m USING(scope,customer)
        LEFT JOIN stock_orders h ON h.channel=r.channel AND h.order_id=m.id
        LEFT JOIN pay_shipments p ON p.channel=r.channel AND p.order_id=m.id
        WHERE r.channel=$1 AND ${data.id?'m.id=$2':'r.room_id=$2 AND d.customer=$3'}`,
        data.id?[channel,integer(data.id,2147483647)]:[channel,text(data.roomId,20,true),text(data.customer,100,true)]);
      check(o,'ORDER','Không tìm thấy đơn trong shop này.');
      const d=await depositFor(q,channel,o.id);
      return {version:o.version,draftVersion:o.draftVersion,printer:await store.printing.status(q,channel,o.id),
        ...(d?{deposit:role==='owner'?d:staffDeposit(d)}:{}),
        ...(role==='owner'?{stockVersion:o.stockVersion??undefined,shipmentVersion:o.shipmentVersion??undefined}:{})};
    }
    const o=data.id?await resolveOrder(q,channel,data.id):await findOrder(q,{channel,roomId:text(data.roomId,20,true)},text(data.customer,100,true));
    const printer=await store.printing.status(q,channel,o.id);
    if(role==='staff') {
      const {id,number,source,code,version,draftVersion,stage,customer,roomId,status,contact,lines,total,due,items}=o;
      return {id,number,source,code,version,draftVersion,stage,customer,roomId,status,contact,lines,total,due,items,
        policyRevision:o.policyRevision,policyAmount:o.policyAmount,deposit:staffDeposit(o.deposit),
        printer,stock:o.stock?.state,moving:o.stock?.parcels.some(p=>p.transit>0)??false,stale:o.stale};
    }
    const signals=o.deposit?.review?await q(`SELECT request_id AS id,source,reference,amount,reason,
      detail->>'at' AS "occurredAt",detail->>'issuance'='true' AS issuance,
      detail->>'excess' AS excess,detail->>'note' AS note,detail->>'requestId' AS "requestId",
      detail->>'missing'='true' AS missing, detail->>'batch'='true' AS batch,
      (source='payos' AND (detail->>'batchIssue'='true' OR reason=$3 AND detail->>'requestId' IS NULL)) AS "lookupIssue"
      FROM pay_events WHERE channel=$1 AND order_id=$2 AND state='review' AND source<>'cod'
      ORDER BY recorded_at,request_id`,[channel,o.id,oldSummary]):[];
    const decisions=o.deposit?await q(`SELECT op,actor,recorded_at AS at,answer->>'reason' AS reason,
      answer->>'timing' AS timing,answer->>'state' AS state,answer->>'outcome' AS outcome
      FROM pay_actions WHERE channel=$1 AND answer->>'orderId'=$2
        AND op IN ('resolve','reviewReceipt','continueOrder','additional') ORDER BY recorded_at DESC`,[channel,String(o.id)]):[];
    return {...o,printer,signals,decisions,returns:o.id?await returns(q,channel,o.id):[],allocations:o.id?await allocations(q,channel,o.id):[],
      refunds:o.id?await q('SELECT reference,amount,reason,occurred_at FROM shop_cod_refunds WHERE channel=$1 AND order_id=$2',[channel,o.id]):[],
      shipment:o.id?(await q('SELECT carrier,tracking,amount,version FROM pay_shipments WHERE channel=$1 AND order_id=$2',[channel,o.id]))[0]:null};
  },true);
  if(op==='detail')return detail();
  if(op==='write'||op==='staff') {
    const keys={confirm:['verified','printerRevision','contact','policyRevision'],stage:['stage'],contact:['phone','recipient','address','note','reason']};
    const transport=role==='owner' && ['ship','deliver'].includes(data.op);
    check(typeof data.op==='string' && (op==='staff'?role==='staff':role==='owner') && (Object.hasOwn(keys,data.op)||transport),
      'DENIED','Không có quyền thực hiện.');
    const fields=transport?['source','version','shipmentVersion','verified']:keys[data.op];
    check(data.action && typeof data.action==='object' && !Array.isArray(data.action) &&
      Object.keys(data.action).every(k=>fields.includes(k)),'DENIED','Thông tin không hợp lệ cho thao tác này.');
    const o=await detail();
    if(transport) {
      const {source,version,shipmentVersion,verified}=data.action;
      check(verified===true && Number.isInteger(shipmentVersion) && shipmentVersion>0,'VERIFY','Cần kiểm tra đúng vận đơn.');
      const result=await store.stockWrite(channel,{id:requestId,op:'delivery',data:{
        orderId:o.id,orderVersion:data.version,action:data.op,source,version,shipmentVersion
      }});
      return {code:o.code,number:result.number};
    }
    const res=await store.manage({channel,roomId:o.roomId},{id:requestId,customer:o.customer,op:data.op,
      data:data.action,version:data.version,draftVersion:data.draftVersion});
    return {code:res.code,version:res.version};
  }
  check(false,'OP','Thao tác không hợp lệ.');
}
