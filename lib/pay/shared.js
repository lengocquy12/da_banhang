import {randomUUID} from 'node:crypto';
import {check, text, integer} from '../orders/validation.js';
import {query} from '../orders/managed-read.js';
import {managedStore} from '../orders/managed.js';
import {digest,uuid,instant} from '../stock/ledger.js';
import {depositMap,readPolicy} from './deposit.js';

export const amount=(v,zero=false)=>{
  check(Number.isSafeInteger(v) && v>=(zero?0:1),'AMOUNT','Số tiền phải là số nguyên đồng trong giới hạn.');
  return v;
};
export function word(v,n=100) {
  const value=text(v,n,true).normalize('NFKC');
  check(value.length<=n && !/[\u0000-\u001f\u007f]/u.test(value),'INPUT','Kiểm tra mã, quỹ và nội dung đã nhập.');
  return value;
}

// Mọi lệnh ORDER, STOCK và PAY dùng cùng hàng khóa shop. Không gọi dịch vụ ngoài tại đây.
export async function locked(ctx,fn) {
  return ctx.db.transaction(async tx=>{
    const q=query(tx);
    const [shop]=await q('SELECT channel FROM draft_shops WHERE channel=$1 FOR UPDATE',[ctx.channel]);
    check(shop,'SHOP','Không có shop được cấp quyền.');
    return fn(q,tx);
  });
}
export async function once(ctx,op,data,run) {
  const {channel,requestId,actor}=ctx;
  check(uuid(requestId),'ID','Thiếu mã yêu cầu hợp lệ.');
  const fingerprint=digest([op,data]);
  return locked(ctx,async(q,tx)=>{
    const [saved]=await q('SELECT fingerprint,answer FROM pay_actions WHERE channel=$1 AND request_id=$2',[channel,requestId]);
    if(saved) {
      check(saved.fingerprint===fingerprint,'CONFLICT','Mã yêu cầu trùng nhưng nội dung đã thay đổi.');
      return {answer:saved.answer,fresh:false};
    }
    const answer=await run(q,tx);
    await q(`INSERT INTO pay_actions(channel,request_id,op,fingerprint,answer,actor)
      VALUES($1,$2,$3,$4,$5,$6)`,[channel,requestId,op,fingerprint,JSON.stringify(answer),word(actor||ctx.role)]);
    return {answer,fresh:true};
  });
}

export async function references(q,channel,ref) {
  return q(`SELECT 'managed' AS origin,id,order_id,direction,method,amount FROM managed_payments
        WHERE channel=$1 AND reference_key=managed_transfer_key($2)
      UNION ALL SELECT 'finance',NULL,NULL,NULL,NULL,NULL FROM finance_entries
        WHERE channel=$1 AND reference_key=managed_transfer_key($2)
      UNION ALL SELECT 'refund',NULL,NULL,NULL,NULL,NULL FROM shop_cod_refunds
        WHERE channel=$1 AND reference_key=managed_transfer_key($2)
      UNION ALL SELECT 'stock',NULL,NULL,NULL,NULL,NULL FROM stock_receipts
        WHERE channel=$1 AND posted AND managed_transfer_key(data->>'external')=managed_transfer_key($2)
      UNION ALL SELECT 'cod',NULL,NULL,NULL,NULL,NULL FROM pay_settlements
        WHERE channel=$1 AND reference_key=managed_transfer_key($2)`,[channel,ref]);
}

export async function makeReceipt(tx,channel,row,{amount:paid,account,reference,occurredAt},id=randomUUID()) {
  const store=managedStore({transaction:fn=>fn(tx)});
  return store.manage({channel,roomId:row.roomId,payProvider:true},{
    op:'receive',id,customer:row.customer,version:row.version,draftVersion:row.draftVersion,
    data:{method:'bank',account:word(account,80),amount:amount(paid),reference:word(reference),
      occurredAt:instant(occurredAt),verified:true}
  });
}

export async function event(q,channel,{source,fingerprint,reference,orderId,amount:paid,reason,state='review',detail={}}) {
  const requestId=randomUUID();
  const [saved]=await q(`INSERT INTO pay_events(channel,request_id,source,fingerprint,reference,order_id,amount,reason,state,detail)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT(channel,source,fingerprint) DO NOTHING RETURNING request_id`,
    [channel,requestId,source,fingerprint,reference,orderId??null,paid??null,reason,state,JSON.stringify(detail)]);
  if(!saved) {
    const [old]=await q(`SELECT request_id AS "eventId",state,reason FROM pay_events WHERE channel=$1 AND source=$2 AND fingerprint=$3`,
      [channel,source,fingerprint]);
    return {...old,replayed:true};
  }
  return {eventId:requestId,state,reason};
}

// Theo dõi hàng đã giao bằng chứng từ gốc. Luân chuyển hàng trả chưa thay đổi giá bán.
export async function orderRows(q,channel,orderId=null) {
  if(orderId!=null)integer(orderId,2147483647);
  const rows=await q(`SELECT m.id AS "orderId",m.source,r.room_id AS "roomId",m.customer,m.status,m.version,
      m.draft_version AS "draftVersion",s.state AS stock,s.version AS "stockVersion",s.dispatch,
      d.order_id IS NOT NULL AS "hasDeposit",
      CASE WHEN d.order_id IS NOT NULL THEN (SELECT max(j.version) FROM managed_journal j
        WHERE j.order_id=m.id AND j.op NOT IN ('contact','stage')) END AS "moneyVersion",
      CASE WHEN d.order_id IS NOT NULL THEN NOT EXISTS (
        SELECT 1 FROM (
          SELECT l.sku,sum(l.quantity) AS qty FROM managed_lines l
            WHERE l.order_id=m.id AND l.version=m.version GROUP BY l.sku
          UNION ALL
          SELECT h.sku,-h.quantity AS qty FROM stock_holds h WHERE h.channel=m.channel AND h.order_id=m.id
        ) amounts GROUP BY sku HAVING sum(qty)<>0
      ) END AS "fullyHeld",
      EXISTS (SELECT FROM managed_payments p WHERE p.order_id=m.id AND p.direction='out') AS "hasRefund",
      s.expires_at AS "holdEnd",coalesce(s.expires_at<=clock_timestamp(),false) AS overdue,
      h.carrier,h.tracking,h.amount AS requested,h.advance,h.version AS "shipmentVersion",
      (SELECT sum(l.price::bigint*l.quantity) FROM managed_lines l WHERE l.order_id=m.id AND l.version=m.version) AS total,
      (SELECT sum(CASE direction WHEN 'in' THEN amount ELSE -amount END) FROM managed_payments WHERE order_id=m.id) AS direct,
      (SELECT sum(amount) FROM pay_allocations a WHERE a.channel=m.channel AND a.order_id=m.id) AS gross,
      (SELECT sum(amount) FROM shop_cod_refunds a WHERE a.channel=m.channel AND a.order_id=m.id) AS refunded,
      (SELECT sum(amount) FROM shop_returns a WHERE a.channel=m.channel AND a.order_id=m.id) AS approved,
      (SELECT sum(a.amount) FROM shop_returns a JOIN stock_documents d ON d.channel=a.channel AND d.number=a.document_no
        WHERE a.channel=m.channel AND a.order_id=m.id AND d.op='return') AS "soldReturns",
      (SELECT sum((mv.detail->>'quantity')::bigint*l.price)
       FROM stock_documents d JOIN stock_movements mv USING(channel,number)
       JOIN stock_parcels p ON p.channel=d.channel AND p.id=(mv.detail->>'parcel')::uuid AND p.order_id=d.order_id
       JOIN managed_lines l ON l.order_id=p.order_id AND l.version=p.order_version AND l.position=p.position
       WHERE d.channel=m.channel AND d.order_id=m.id AND d.op='deliver' AND mv.detail->>'to'='delivered') AS delivered,
      (SELECT max(d.occurred_at) FROM stock_documents d WHERE d.channel=m.channel AND d.order_id=m.id AND d.op='deliver') AS "lastDelivery",
      (SELECT jsonb_agg(jsonb_build_object('sku',p.sku,'transit',p.transit,'delivered',p.delivered,'returning',p."returning",
        'pending',p.pending,'passed',p.passed,'bad',p.bad) ORDER BY p.position)
       FROM stock_parcels p WHERE p.channel=m.channel AND p.order_id=m.id) AS parcels
    FROM managed_orders m JOIN draft_rooms r USING(scope,channel)
    LEFT JOIN order_deposits d ON d.channel=m.channel AND d.order_id=m.id
    LEFT JOIN stock_orders s ON s.channel=m.channel AND s.order_id=m.id
    LEFT JOIN pay_shipments h ON h.channel=m.channel AND h.order_id=m.id
    WHERE m.channel=$1 AND m.status<>'draft' AND ($2::integer IS NULL OR m.id=$2)
    ORDER BY m.id DESC`,[channel,orderId]);
  const policy=rows.some(row=>row.hasDeposit)?await readPolicy(q,channel):null;
  const deposits=policy?await depositMap(q,channel,orderId):null;
  for(const row of rows) {
    for(const k of ['total','direct','gross','refunded','approved','soldReturns','delivered']) row[k]=amount(Number(row[k]??0),true);
    for(const k of ['requested','advance'])if(row[k]!=null)row[k]=amount(Number(row[k]),true);
    row.parcels??=[];
    row.due=row.status==='confirmed'?Math.max(0,row.total-row.approved-row.direct-row.gross+row.refunded):0;
    row.cod=row.requested==null || row.status!=='confirmed'?0:Math.max(0,
      Math.min(row.requested,row.delivered-row.soldReturns-row.direct)-row.gross+row.refunded);
    row.held=row.stock==='held' && (!row.overdue || row.direct>0) && row.status==='confirmed';
    row.code='DH'+String(row.orderId).padStart(6,'0');
    row.deposit=deposits?.get(row.orderId)??null;
    // Cấu hình nhận chỉ dùng nội bộ để xác minh mã, không đi kèm dữ liệu đơn.
    if(row.deposit)Object.defineProperty(row,'depositPolicy',{value:policy});
  }
  return rows;
}
export async function orderFor(q,channel,id) {
  const [row]=await orderRows(q,channel,integer(id,2147483647));
  check(row,'ORDER','Không tìm thấy đơn đã chốt của shop.');
  return row;
}
