import {randomUUID} from 'node:crypto';
import {persist} from '../orders/managed.js';
import {query,complete,findOrder} from '../orders/managed-read.js';
import {check,integer,text,reason,catalogFor} from '../orders/validation.js';
import {describe} from '../../public/rules.js';
import {digest,stale,uuid,instant} from '../stock/ledger.js';
import {stockLock} from '../stock/index.js';

// Checkout đã khóa shop và đối chiếu giá. web_requests giữ UUID ngoài theo nguồn.
// Ghi phiên bản đầu của đơn trong cùng giao dịch bằng ID nhật ký nội bộ.
export async function intake(tx,channel,{source,requestId,lines,contact}) {
  check(['web','zalo'].includes(source) && uuid(requestId) && complete(contact) && lines.length);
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
  await q("INSERT INTO draft_customers VALUES($1,$2,$3,$4,'')",[scope,customer,number,contact.recipient]);
  await q('INSERT INTO draft_orders(scope,customer) VALUES($1,$2)',[scope,customer]);
  const order={source,channel,scope,customer,roomId:source,number,contact,draftVersion:0,version:0,
    lines:items,payments:[],stage:'waiting',status:'draft',packingNote:''};
  const answer=await persist(q,order,{id:randomUUID(),op:'intake'},digest([source,requestId,lines,contact]),
    {reason:source==='web'?'Khách gửi giỏ hàng':'Nhân viên nhập đơn Zalo',fields:Object.keys(contact)});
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

export async function orders(ctx,op,data={}) {
  const {store,channel,db,role,requestId}=ctx;
  check(role==='owner'||role==='staff','DENIED','Cần đăng nhập quản lý.');
  if(op==='list') {
    const groups=await store.managedRooms(channel);
    const states=await db.transaction(tx=>query(tx)(`SELECT m.id,h.state,
      EXISTS(SELECT 1 FROM stock_parcels p WHERE p.channel=m.channel AND p.order_id=m.id AND p.transit>0) AS moving,
      EXISTS(SELECT 1 FROM pay_events e WHERE e.channel=m.channel AND e.order_id=m.id AND e.state='review')
      OR EXISTS(SELECT 1 FROM stock_documents d JOIN stock_movements v USING(channel,number)
        WHERE d.channel=m.channel AND d.order_id=m.id AND d.op IN ('return','fail')
        AND NOT EXISTS (SELECT 1 FROM shop_returns r WHERE r.channel=d.channel AND r.document_no=d.number AND r.parcel_id::text=v.detail->>'parcel')) AS review,
      (SELECT recorded_at FROM managed_journal j WHERE j.order_id=m.id AND j.version=m.version) AS updated
      FROM managed_orders m LEFT JOIN stock_orders h ON h.channel=m.channel AND h.order_id=m.id WHERE m.channel=$1`,[channel]),true);
    const byId=new Map(states.map(s=>[s.id,s]));
    return groups.flatMap(g=>g.orders.map(o=>({...o,...byId.get(o.id),roomId:g.roomId,createdAt:g.createdAt})));
  }
  if(op==='approve'||op==='codRefund')return adjust(ctx,op,data);
  const detail=()=>db.transaction(async tx=>{
    const q=query(tx);
    const o=data.id?await resolveOrder(q,channel,data.id):await findOrder(q,{channel,roomId:text(data.roomId,20,true)},text(data.customer,100,true));
    if(role==='staff') {
      const {id,number,source,code,version,draftVersion,stage,customer,roomId,status,contact,lines,total,due,items}=o;
      return {id,number,source,code,version,draftVersion,stage,customer,roomId,status,contact,lines,total,due,items,
        stock:o.stock?.state};
    }
    return {...o,returns:o.id?await returns(q,channel,o.id):[],allocations:o.id?await allocations(q,channel,o.id):[],
      refunds:o.id?await q('SELECT reference,amount,reason,occurred_at FROM shop_cod_refunds WHERE channel=$1 AND order_id=$2',[channel,o.id]):[],
      shipment:o.id?(await q('SELECT carrier,tracking,amount FROM pay_shipments WHERE channel=$1 AND order_id=$2',[channel,o.id]))[0]:null};
  },true);
  if(op==='detail')return detail();
  if(op==='staff') {
    check(role==='staff' && ['confirm','contact','stage'].includes(data.op),'DENIED','Không có quyền thực hiện.');
    const o=await detail();
    const res=await store.manage({channel,roomId:o.roomId},{id:requestId,customer:o.customer,op:data.op,
      data:data.action,version:data.version,draftVersion:data.draftVersion});
    return {code:res.code,version:res.version};
  }
  check(false,'OP','Thao tác không hợp lệ.');
}
