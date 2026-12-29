import {currentBill} from '../print/bill.js';
import {variantIssues} from '../stock/identity.js';
import {orderStock} from '../stock/orders.js';
import {settings} from '../stock/ledger.js';
import { catalogFor,check } from './validation.js';
import { amounts,readPayments } from './receipts.js';
import {depositFor,depositMap,readPolicy} from '../pay/deposit.js';

export const orderCode = id=>id?'DH'+String(id).padStart(6,'0'):null;
export const complete = c=>Boolean(c?.recipient && c.address && /^(0|\+84)[35789]\d{8}$/.test(c.phone));
export function query(tx) {
  return async (sql,args=[]) => (await tx.query(sql,args)).rows;
}

const header = `SELECT r.channel,r.scope,r.room_id AS "roomId",r.created_at AS "createdAt",
  r.thousands,c.customer,c.number,c.nickname,c.username,d.version AS "draftVersion",m.id,
  COALESCE(m.source,'tiktok_live') AS source,
  COALESCE((SELECT sum(amount) FROM shop_returns WHERE channel=r.channel AND order_id=m.id),0) AS returned,
  COALESCE((SELECT sum(amount) FROM pay_allocations WHERE channel=r.channel AND order_id=m.id),0)
    -COALESCE((SELECT sum(amount) FROM shop_cod_refunds WHERE channel=r.channel AND order_id=m.id),0) AS settled,
  COALESCE(m.version,0) AS version,COALESCE(m.status,'draft') AS status,COALESCE(m.stage,'waiting') AS stage,
  COALESCE(m.packing_note,'') AS "packingNote",COALESCE(m.draft_version<>d.version,false) AS stale`;
const joins = ` FROM draft_rooms r JOIN draft_orders d USING(scope)
  JOIN draft_customers c USING(scope,customer) LEFT JOIN managed_orders m USING(scope,customer) `;

export async function findOrder(q,context,customer) {
  const [order]=await q(header+joins+'WHERE r.channel=$1 AND r.room_id=$2 AND c.customer=$3',
    [context.channel,context.roomId,customer]);
  check(order,'ROOM','Không tìm thấy đơn trong phiên của shop.');
  const {scope,channel,id,version}=order;
  order.code=orderCode(id);
  order.inventory=!!(await settings(q,channel)).startedAt;
  order.stock=order.inventory?await orderStock(q,channel,id):null;
  if(order.stock) [order.shipment]=await q('SELECT carrier,tracking,amount FROM pay_shipments WHERE channel=$1 AND order_id=$2',[channel,id]);
  // Nguồn đã dùng vẫn bị khóa nếu sau đó người bán bỏ hết các dòng của tin.
  order.sourceKeys=id?(await q('SELECT event_key FROM managed_sources WHERE scope=$1 AND customer=$2 ORDER BY event_key',
    [scope,customer])).map(r=>r.event_key):[];
  order.catalog=await catalogFor(q,channel,scope);
  order.draftLines=await q(`SELECT l.id AS "draftLine",l.event_key AS key,l.sku,l.name,l.quantity,l.price,e.comment
    FROM draft_lines l JOIN draft_events e USING(scope,customer,event_key)
    WHERE l.scope=$1 AND l.customer=$2 AND l.active ORDER BY l.id`,[scope,customer]);
  for (const [i,l] of order.draftLines.entries()) {
    // Tên trên dòng cũ đã chứa biến thể lúc chốt. Không định giá lại theo danh mục.
    const pieces=l.sku?l.name.split(' · ').slice(2):[];
    l.size=pieces.find(s=>s.startsWith('size '))?.slice(5)??'';
    l.color=pieces.find(s=>!s.startsWith('size '))??'';
    l.position=i+1;
  }
  order.lines=id?await q(`SELECT l.position,l.draft_line AS "draftLine",l.event_key AS key,
    l.sku,l.name,l.color,l.size,l.quantity,l.price,s.comment
    FROM managed_lines l JOIN managed_sources s USING(scope,customer,event_key)
    WHERE l.order_id=$1 AND l.version=$2 ORDER BY position`,[id,version]):order.draftLines;
  const [contact]=id?await q(`SELECT recipient,phone,address,note FROM managed_contacts
    WHERE order_id=$1 ORDER BY version DESC LIMIT 1`,[id]):[];
  order.contact=contact??{recipient:'',phone:'',address:'',note:''};
  order.payments=id?await readPayments(q,id):[];
  order.history=id?await q(`SELECT j.version,j.op,j.recorded_at AS at,j.reason,j.fields,j.answer,
    CASE WHEN j.op='confirm' THEN j.request_id END AS "confirmationId",
    s.version IS NOT NULL AS printable FROM managed_journal j LEFT JOIN managed_slips s USING(order_id,version)
    WHERE j.order_id=$1 ORDER BY j.version DESC`,[id]):[];
  order.variantIssues=variantIssues(id,order.lines.filter(l=>l.sku),order.catalog);
  order.settled=Number(order.settled);
  order.returned=Number(order.returned);
  const totals=amounts(order.status,order.lines,order.payments,order);
  const policy=await readPolicy(q,channel);
  const deposit=policy.configured?await depositFor(q,channel,id):null;
  return {...order,...totals,...(deposit?{deposit}:{}),policyRevision:policy.revision,
    policyAmount:policy.amount,unheldPayment:order.stock?.state==='released' && totals.net>0};
}

// Một dòng cho mỗi khách, không nhân số tiền khi có nhiều dòng và nhiều lần nhận.
export async function rooms(q,channel,desk=false) {
  const rows=await q(header+(desk?',p.recipient,v.goods':'')+`,v.items,v.total,COALESCE(h.state='released',false) AS released,
    COALESCE(j.answer->>'net','0') AS net, j.answer->>'paymentState' AS payment,
    CASE WHEN length(p.phone)>3 THEN '•••• '||right(p.phone,3) ELSE '' END AS phone,
    COALESCE(p.recipient<>'' AND p.address<>'' AND p.phone ~ '^(0|[+]84)[35789][0-9]{8}$',false) AND v.valid AS complete`
    +joins+`LEFT JOIN stock_orders h ON h.channel=m.channel AND h.order_id=m.id
    LEFT JOIN managed_journal j ON j.order_id=m.id AND j.version=m.version
    LEFT JOIN LATERAL (SELECT recipient,phone,address FROM managed_contacts
      WHERE order_id=m.id ORDER BY version DESC LIMIT 1) p ON true
    CROSS JOIN LATERAL (SELECT coalesce(sum(quantity),0) items,coalesce(sum(quantity::bigint*price),0) total,
      coalesce(bool_and(sku IS NOT NULL),false) valid ${desk?",jsonb_agg(jsonb_build_object('sku',sku,'quantity',quantity,'name',name) ORDER BY position) AS goods":''} FROM (
        SELECT quantity,price,sku,name,id AS position FROM draft_lines WHERE m.id IS NULL AND scope=r.scope AND customer=d.customer AND active
        UNION ALL SELECT quantity,price,sku,name,position FROM managed_lines WHERE order_id=m.id AND version=m.version
      ) lines) v WHERE r.channel=$1 ORDER BY r.created_at DESC,r.room_id,c.number`,[channel]);
  const result=new Map(),deposits=await depositMap(q,channel);
  for (const {roomId,createdAt,packingNote,scope,channel:shop,...o} of rows) {
    if (!result.has(roomId)) result.set(roomId,{roomId,createdAt,orders:[],
      totals:{draft:0,confirmed:0,due:0,refund:0,net:0,pending:0}});
    const {orders,totals}=result.get(roomId);
    o.code=orderCode(o.id);
    if(deposits.has(o.id))o.deposit=deposits.get(o.id);
    for (const k of ['net','total','items','returned','settled']) o[k]=Number(o[k]);
    o.unheldPayment=o.released && o.net>0;
    const owed=o.status==='confirmed'?o.total-o.returned:0;
    o.due=Math.max(0,owed-o.net);
    o.refund=Math.max(0,o.net-owed);
    if (o.status==='draft') totals.draft+=o.total;
    if(!o.deposit?.temporary)totals.confirmed+=owed;
    for(const k of ['due','refund','net'])if(k!=='due'||!o.deposit?.temporary)totals[k]+=o[k];
    if (o.status==='draft'||o.refund || (o.status==='confirmed' && (o.released||o.due||o.stage!=='ready'))) totals.pending++;
    check(Object.values(totals).every(Number.isSafeInteger),'LIMIT','Tổng phiên vượt giới hạn.');
    orders.push(o);
  }
  return [...result.values()];
}

export function managedReader(db,operations=false) {
  const read=fn=>db.transaction(async tx=>{
    // Mọi truy vấn chi tiết trong cùng ảnh chụp, kể cả khi tab khác vừa ghi.
    return fn(query(tx));
  },true);
  return {
    managedRooms:channel=>read(q=>rooms(q,channel)),
    managedDetail:(context,customer)=>read(q=>findOrder(q,context,customer)),
    slip:(context,customer,version,shipping=false,bill=false)=>read(async q=>{
      const order=await findOrder(q,context,customer);
      if(bill)return currentBill(q,context.channel,order.id,version,{shipping:operations});
      check(order.status!=='cancelled','CANCELLED','Đơn đã hủy. Dừng in phiếu soạn hàng.');
      check(order.status==='confirmed','STATUS','Cần xác nhận đơn trước khi in.');
      check(!order.deposit?.temporary,'DEPOSIT','Đơn web đang chờ cọc.');
      const params=[order.id,version??order.version];
      const [row]=await q('SELECT snapshot,created_at AS at FROM managed_slips WHERE order_id=$1 AND version=$2',params);
      check(row,'SLIP','Không có phiếu ở phiên bản này.');
      const result={...row.snapshot,at:row.at,currentVersion:order.version};
      if (shipping) [result.contact]=await q(`SELECT recipient,phone,address,note FROM managed_contacts
        WHERE order_id=$1 AND version<=$2 ORDER BY version DESC LIMIT 1`,params);
      return result;
    })
  };
}
