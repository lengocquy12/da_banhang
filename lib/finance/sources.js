import { digest, code } from '../stock/ledger.js';
import { check } from '../orders/validation.js';

export const integer = n => n == null ? null : BigInt(n);
export const plus = (...values) => values.includes(null) ? null : values.reduce((a,b)=>a+b,0n);
const time = date => new Date(date).toISOString();
const parts = ['good','pending','bad','transit','returning'];
const labels = {good:'hàng tốt',pending:'chờ kiểm',bad:'hàng lỗi',transit:'đang giao',returning:'đang hoàn'};

// Lấy vốn từ số dư gốc. "held" là tập con của "good", không phải một kho thứ sáu.
function inventory(stock,enabled,unapproved) {
  const missing=[], bySku=new Map();
  if(!enabled) missing.push('Kho chưa chốt kiểm kê');
  for(const row of stock) {
    const line={sku:row.sku,held:row.held,quantity:0,value:0n};
    for(const k of parts) {
      const qty=row[k];
      const value=qty===0?0n:integer(row[k+'_value']);
      line[k]={quantity:qty,value};
      if(qty==null) missing.push(row.sku+' chưa kiểm đếm');
      else if(value===null) missing.push(row.sku+' thiếu vốn '+labels[k]);
      line.quantity=qty==null||line.quantity==null?null:line.quantity+qty;
      line.value=plus(line.value,value);
    }
    bySku.set(line.sku,line);
  }
  // Món đã chuyển về kho vật lý nhưng chưa chấp thuận trả vẫn thuộc khách.
  for(const row of unapproved) {
    const line=bySku.get(row.sku);
    if(!line) continue;
    line.notApproved=(line.notApproved??0)+row.quantity;
    line.value=plus(line.value,row.cost==null?null:-row.cost);
    if(line.quantity!==null) line.quantity-=row.quantity;
    if(line.value<0n) {
      missing.push(row.sku+' cần đối chiếu hàng trả chưa duyệt');
      line.value=null;
    }
  }
  const lines=[...bySku.values()];
  const value=enabled?plus(...lines.map(l=>l.value)):null;
  const transit=enabled?plus(...lines.map(l=>l.transit.value)):null;
  const known=lines.reduce((s,l)=>s+(l.transit.value??0n),0n);
  check(value===null || known<=value,'COST','Vốn đang giao vượt tổng giá vốn hàng thuộc shop.');
  return {lines,missing:[...new Set(missing)],value,transit,enabled};
}

export function purchaseInfo(data) {
  const {payable,paid,inboundPaid,account}=data;
  const unknown=payable==null || paid==null || inboundPaid==null;
  if(unknown || (paid+inboundPaid>0n && !['cash','bank'].includes(account))) return 'Thiếu số phải trả, đã trả hoặc quỹ chi nhập hàng';
  if(paid>payable) return 'Đã trả nhiều hơn số phải trả trên phiếu';
  if(data.late && (paid!==0n || payable!==0n)) return 'Đã ghi nợ ở đầu kỳ, kiểm tra khoản trả thêm';
  return null;
}

// Đọc trên cùng snapshot PostgreSQL, mỗi nguồn có khóa riêng bất biến. Không dùng
// thời gian làm khóa hoặc đọc đơn hiện tại để định giá lại các đợt giao trước.
export async function sources(q,channel) {
  const read=sql=>q(sql,[channel]);
  const [settings]=await read('SELECT started_at,opening FROM stock_settings WHERE channel=$1');
  const stock=await read(`SELECT v.sku,b.good,b.held,b.pending,b.bad,b.transit,b."returning",b.good_value,b.pending_value,
    b.bad_value,b.transit_value,b.returning_value FROM draft_variants v LEFT JOIN stock_balances b USING(channel,sku)
    WHERE v.channel=$1 AND (v.active OR b.sku IS NOT NULL) ORDER BY v.sku`);
  // Giữ tạm không tạo doanh số hoặc công nợ. Một khoản đã thu thật (kể cả
  // cọc một phần) vẫn phải vào sổ đúng nguồn và còn là nghĩa vụ với khách.
  const rawOrders=await read(`SELECT o.id,o.source,o.status,r.room_id,
    coalesce((SELECT sum(price::bigint*quantity) FROM managed_lines l WHERE l.order_id=o.id AND l.version=o.version),0) AS total,
    s.amount AS cod,s.tracking FROM managed_orders o JOIN draft_rooms r USING(channel,scope)
    LEFT JOIN pay_shipments s ON s.channel=o.channel AND s.order_id=o.id
    LEFT JOIN order_deposits d ON d.channel=o.channel AND d.order_id=o.id
    WHERE o.channel=$1 AND o.status<>'draft'
      AND (d.temporary IS NOT TRUE OR EXISTS (SELECT 1 FROM managed_payments p
        WHERE p.channel=o.channel AND p.order_id=o.id)) ORDER BY o.id`);
  const orders=new Map(rawOrders.map(o=>[String(o.id),{...o,total:o.status==='cancelled'?0n:integer(o.total),cod:integer(o.cod)??0n}]));
  const events=[],review=[],unapproved=[],debts={};
  const event=(type,key,row,extra={})=>{
    const order=row.order_id==null?null:String(row.order_id),o=orders.get(order);
    events.push({key,type,order,source:o?.source??null,roomId:o?.source==='tiktok_live'?o.room_id:null,
      at:time(row.occurred_at??row.recorded_at),recordedAt:time(row.recorded_at),...extra});
  };
  for(const d of settings?.opening?.debts??[]) {
    const ref=d.supplier+' · '+d.source;
    if(d.payable==null || d.paid==null) review.push({key:ref,openingDebt:true,message:'Thiếu số nợ nhà cung cấp trong kiểm kê kho'});
    else if(d.payable>d.paid) debts[ref]=integer(d.payable)-integer(d.paid);
  }
  const payments=await read(`SELECT id,order_id,version,direction,amount,occurred_at,recorded_at,method,account,reference,
    receipt_id,reason FROM managed_payments WHERE channel=$1 ORDER BY id`);
  for(const row of payments) {
    event(row.direction==='in'?'deposit':'refund','ORDER:'+row.id,row,{
      document:'Biên nhận '+row.id,orderVersion:row.version,amount:integer(row.amount),account:row.method,
      accountName:row.account,reference:row.reference,note:row.reason,original:row.receipt_id?'ORDER:'+row.receipt_id:null});
  }
  const docs=await read(`SELECT d.number,d.op,d.order_id,d.order_version,d.source,d.occurred_at,d.recorded_at,d.reason,
      r.id AS receipt_id,r.number AS receipt_no,r.data,r.result
    FROM stock_documents d LEFT JOIN stock_receipts r ON d.channel=r.channel AND d.receipt_id=r.id AND r.posted
    WHERE d.channel=$1 AND d.op IN ('open','receipt','ship','deliver','return','fail','adjust','inspect','receive')
    ORDER BY d.number`);
  const moves=await read(`SELECT m.number,m.seq,m.detail,m.sku,m.delta,p.quantity AS parcel_qty,p.cost AS parcel_cost,
     p.position,p.order_version,p.order_id,l.price
    FROM stock_movements m JOIN stock_documents d USING(channel,number)
    LEFT JOIN stock_parcels p ON m.channel=p.channel AND m.detail->>'parcel'=p.id::text
    LEFT JOIN managed_lines l ON l.order_id=p.order_id AND l.version=p.order_version AND l.position=p.position
    WHERE m.channel=$1 AND d.op IN ('open','receipt','ship','deliver','return','fail','adjust','inspect','receive')
    ORDER BY m.number,m.seq`);
  const byDoc=Map.groupBy(moves,m=>m.number);
  const approvals=await read('SELECT * FROM shop_returns WHERE channel=$1 ORDER BY document_no');
  const byNumber=new Map(approvals.map(a=>[a.document_no+':'+a.parcel_id,a]));
  const delivered=new Map();
  for(const row of docs) {
    const {op,number,data,result}=row;
    const lines=byDoc.get(number)??[];
    const key='STOCK:'+number;
    const common={document:'Kho '+number,stockNo:number,reference:row.source,note:row.reason,orderVersion:row.order_version};
    if(op==='receipt') {
      if(!result) {review.push({key,message:'Không tìm thấy phiếu đã ghi kho'});continue;}
      const late=result.opening?.kind==='late';
      event('purchase',key,row,{...common,document:'PN'+row.receipt_no,reference:data.external||row.source,
        party:data.supplier,receiptId:row.receipt_id,amount:integer(result.total),
        account:data.account,accountName:data.accountName,paid:integer(data.paid),payable:integer(data.payable),
        inboundPaid:integer(data.inboundPaid??(!data.fee||data.payable===result.total?0:null)),
        fee:integer(data.fee??0),late,openingSource:result.opening?.source,
        lines:result.lines.map(l=>({sku:l.sku,value:integer(l.value)}))});
      continue;
    }
    if(op==='deliver'||op==='return'||op==='fail') {
      for(const m of lines) {
        const {parcel,quantity}=m.detail;
        const cost=integer(m.detail.cost);
        const line={...common,parcelId:parcel,position:m.position,orderVersion:m.order_version,sku:m.sku,quantity,cost};
        const lineKey=key+':'+m.seq;
        if(op==='fail' && row.order_id==null)continue;
        if(m.order_id==null || m.order_id!==row.order_id || !m.price) {
          review.push({key:lineKey,message:'Cần chứng từ bán gốc cho '+m.sku+' · '+row.source});continue;
        }
        const amount=integer(m.price)*integer(quantity);
        const used=delivered.get(parcel)??{quantity:0,cost:0n};
        if(op==='deliver') {
          used.quantity+=quantity;
          used.cost=plus(used.cost,cost);
          check(used.quantity<=m.parcel_qty && (m.parcel_cost==null||used.cost==null||used.cost<=integer(m.parcel_cost)),
            'LIMIT','Số lượng hoặc vốn giao vượt dòng xuất '+m.sku);
          delivered.set(parcel,used);
          event('delivered',lineKey,row,{...line,amount});
        } else {
          const approval=byNumber.get(number+':'+parcel);
          if(!approval || approval.parcel_id!==parcel || approval.order_id!==row.order_id || approval.quantity!==quantity ||
              integer(approval.amount)!==amount || integer(approval.cost)!==cost || op==='return' &&
              (used.quantity<quantity || used.cost!==null && cost!==null && cost>used.cost)) {
            if(op==='return')unapproved.push(line);
            review.push({key:lineKey,order:String(row.order_id),message:code(row.order_id)+' · '+m.sku+' × '+quantity+
              (op==='fail'?' giao thất bại, cần duyệt giá trị giảm':' đang chờ đối chiếu, duyệt giá trị trả')});
            continue;
          }
          if(op==='fail') {
            // Hàng chưa giao thành công vẫn là tài sản của shop. Chỉ ghi việc
            // đồng ý giảm phải thu và tính lại phần cọc cần hoàn của đơn.
            event('stock','FAIL:'+approval.request_id,approval,{...line,amount,note:approval.reason,
              actor:approval.actor,original:lineKey,operation:'approveFail',inventoryDelta:0n,transitDelta:0n});
            continue;
          }
          used.quantity-=quantity;
          used.cost=plus(used.cost,cost===null?null:-cost);
          event('return','RETURN:'+approval.request_id,approval,{...line,amount,note:approval.reason,actor:approval.actor,original:lineKey});
        }
      }
      if(op!=='fail')continue;
    }
    const delta=field=>plus(...lines.map(m=>integer(m.delta[field+'Value'])));
    const value=op==='adjust'||op==='open'?plus(...parts.map(delta)):0n;
    event(op==='ship'?'handover':'stock',key,row,{...common,operation:op,
      inventoryDelta:value,transitDelta:delta('transit'),skus:[...new Set(lines.map(m=>m.sku))]});
  }
  const settled=await read(`SELECT s.request_id,s.occurred_at,s.recorded_at,s.actor,s.reference,s.account,a.order_id,a.amount,a.fee
    FROM pay_settlements s JOIN pay_allocations a USING(channel,request_id) WHERE s.channel=$1 ORDER BY s.recorded_at,a.order_id`);
  for(const r of settled) event('settlement','COD:'+r.request_id+':'+r.order_id,r,{
    document:'Đối soát '+r.reference,reference:r.reference,actor:r.actor,account:'bank',accountName:r.account,
    gross:integer(r.amount),fee:integer(r.fee),net:integer(r.amount)-integer(r.fee)});
  for(const r of await read('SELECT * FROM shop_cod_refunds WHERE channel=$1 ORDER BY recorded_at')) {
    event('refund','COD-OUT:'+r.request_id,r,{document:'Hoàn COD',reference:r.reference,account:'bank',accountName:r.account,
      amount:integer(r.amount),actor:r.actor,note:r.reason,original:'COD:'+r.settlement_id+':'+r.order_id});
  }
  const current=inventory(stock,!!settings?.started_at,unapproved);
  const refs=events.map(e=>e.key).sort();
  const stamp=digest([refs,stock,rawOrders,debtsToString(debts),review.map(i=>i.key)]);
  return {events,orders,current,refs,stamp,review,debts};
}
function debtsToString(debts) {
  return Object.fromEntries(Object.entries(debts).map(([key,n])=>[key,String(n)]));
}
