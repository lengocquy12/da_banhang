import {syncOrder,expired} from '../stock/orders.js';
import { createHash } from 'node:crypto';
import { describe,shopPrice } from '../../public/rules.js';
import { analyze } from '../../public/groups.js';
import { check,text,integer,reason,adjusted,checkGroup } from './validation.js';
import { findOrder,managedReader,query,complete,orderCode } from './managed-read.js';
import { amounts,pay,readPayments,paymentKeys } from './receipts.js';
import {catalog as publishedCatalog} from '../web/catalog.js';
import {policyView,verifyPolicy,pinPolicy,finishDeposit,requireReady} from '../pay/deposit.js';
import {enqueue} from '../pay/queue.js';

// Chỉ dùng thuật toán cũ để xác thực mã yêu cầu đã ghi trước migration 003.
const legacyKey=value=>text(value,100,true).normalize('NFKC').replace(/\s+/gu,'').toUpperCase();
function fingerprint({roomId},{op,customer,data,version,draftVersion},keys) {
  const normalized={...data};
  if (op==='receive'||op==='refund') {
    normalized.account=keys?.account??legacyKey(data.account);
    if (data.method==='bank') normalized.reference=keys?.reference??legacyKey(data.reference);
  }
  const canonical=(_,v)=>v && typeof v==='object' && !Array.isArray(v)?
    Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v;
  return (keys?'003:':'')+createHash('sha256').update(JSON.stringify([roomId,customer,op,version,draftVersion,normalized],canonical)).digest('hex');
}
function variant(order,item,original,data) {
  const quantity=integer(item.quantity,999),price=integer(item.price);
  if (original && original.sku===item.sku) {
    if (price!==original.price) reason(data);
    return {...original,price,quantity};
  }
  const v=order.catalog.find(v=>v.active && v.sku===item.sku);
  check(v,'SKU','Chọn đúng SKU, màu và size đang bán.');
  if (shopPrice(v)!==price) reason(data);
  return {...original,sku:v.sku,name:describe(v),size:v.size,color:v.color,quantity,price};
}
function edit(order,data) {
  check(Array.isArray(data.lines) && data.lines.length===order.lines.length,'LINES','Kiểm tra đầy đủ từng dòng trước khi lưu.');
  const lines=[];
  for(const [i,item] of data.lines.entries()) {
    const old=order.lines[i];
    check(item?.position===old.position,'LINES','Thứ tự dòng đã thay đổi.');
    if (item.remove!==true) lines.push(variant(order,item,old,data));
  }
  if(data.extra!==undefined) {
    check(Array.isArray(data.extra) && data.extra.length<=20 && lines.length+data.extra.length<=100,'LINES','Kiểm tra số dòng mua thêm.');
    for(const item of data.extra) {
      check(item && typeof item==='object');
      const line=variant(order,item,null,data);
      lines.push({...line,draftLine:null,key:order.lines[0].key,comment:order.lines[0].comment});
    }
  }
  check(lines.length,'EMPTY','Không bỏ dòng cuối. Hãy dùng Hủy đơn nếu cần.');
  order.lines=lines;
  if (data.packingNote!==undefined) order.packingNote=text(data.packingNote,300);
}
function validItems(o) {
  check(o.lines.length && o.lines.every(l=>l.sku && o.catalog.some(v=>v.sku===l.sku)),
    'SKU','Cần ít nhất một dòng và gắn SKU cho toàn bộ hàng tạm.');
}

// Một đơn đang chờ có thể đã được tạo trước lần đổi giá gần nhất. Kiểm tra lại
// giá của đúng kênh dưới khóa shop. Tạm đóng website không hủy các giỏ đã gửi.
async function verifyOffer(q,o) {
  check(o.inventory,'UNCHECKED','Chủ shop cần chốt kiểm kê kho trước khi xác nhận đơn.');
  const live=o.source==='tiktok_live';
  const variants=live?o.catalog:(await publishedCatalog(q,{channel:o.channel},'zalo',o.lines.map(l=>l.sku)))
    .products.flatMap(p=>p.variants);
  const prices=new Map(variants.filter(v=>!live||v.active).map(v=>[v.sku,shopPrice(v)]));
  const discounts=live?await q(`SELECT id,sku,price,base_price FROM draft_lines
    WHERE scope=$1 AND customer=$2 AND active AND reason<>''`,[o.scope,o.customer]):[];
  for(const l of o.lines) {
    const price=prices.get(l.sku);
    check(price!=null,'SKU',l.sku+' đã ngừng bán. Kiểm tra lại dòng hàng trước khi chốt.');
    // Giá LIVE đã có lý do điều chỉnh được giữ nếu giá gốc chưa đổi.
    if(l.price===price || discounts.some(d=>d.id===l.draftLine&&d.sku===l.sku&&d.price===l.price&&d.base_price===price))continue;
    check(false,'PRICE',l.sku+' có giá hiện tại '+price.toLocaleString('vi-VN')+
      'đ. Trao đổi với khách và sửa dòng hàng về đúng giá trước khi xác nhận.');
  }
}
function changeContact(order,data) {
  const fields=[];
  for(const [k,max] of Object.entries({recipient:100,phone:22,address:400,note:300})) {
    if (!Object.hasOwn(data,k)) continue;
    let value=text(data[k],max);
    if (k==='phone') value=value.replace(/[ .()-]/g,'');
    if (order.contact[k]!==value) fields.push(k);
    order.contact[k]=value;
  }
  if (order.status==='confirmed') check(complete(order.contact),'CONTACT','Đơn đã xác nhận cần đủ thông tin nhận hàng.');
  return fields;
}
function addFromChat(order,data,chat) {
  const suggestion=analyze(chat.comment,order,true);
  const source={draftLine:null,key:chat.key,comment:chat.comment};
  if (!suggestion.group) {
    // Tin tự do không nhận diện được sản phẩm vẫn cho chọn tay một SKU.
    check(!data.lines,'REVIEW','Mở lại phiếu để kiểm tra danh mục mới.');
    order.lines.push({...variant(order,data,null,data),...source});
    return;
  }
  check(data.verified===true && (!suggestion.reviewOnly || data.manual===true),
    'VERIFY','Cần kiểm tra và xác nhận bổ sung các món.');
  check(Array.isArray(data.lines) && data.lines.length>=1 && data.lines.length<=20,
    'LINES','Kiểm tra đủ từng dòng trước khi lưu.');
  const decisions=checkGroup(data,suggestion,order.catalog);
  for (const item of data.lines) {
    const line=variant(order,item,null,data);
    const v=order.catalog.find(v=>v.sku===line.sku);
    adjusted(item,shopPrice(v));
    check(!order.lines.some(l=>l.sku===line.sku) || item.more===true,
      'REPEAT','Xác nhận Mua thêm cho từng SKU đã có.');
    order.lines.push({...line,...source});
  }
  return decisions;
}
async function change(q,order,{op,data},chat,keys) {
  const {status,scope,customer}=order;
  const audit={reason:'',fields:[]};
  check(status!=='cancelled' || op==='refund','STATUS','Đơn đã hủy chỉ có thể hoàn khoản còn thiếu.');
  if (['contact','edit','add'].includes(op) && status==='confirmed') audit.reason=reason(data);
  if (op==='contact') {
    audit.fields=changeContact(order,data);
  } else if (op==='sync') {
    check(status==='draft' && order.stale && data.verified===true);
    order.lines=order.draftLines;
    audit.reason='Đã đối chiếu và thay bằng các dòng nháp mới nhất';
  } else if (op==='confirm') {
    check(status==='draft' && data.verified===true,'STATUS','Vui lòng xác nhận lại đơn nháp.');
    if(data.contact) audit.fields=changeContact(order,data.contact);
    check(complete(order.contact),'CONTACT','Nhập tên, số di động hợp lệ và địa chỉ nhận hàng.');
    validItems(order);
    order.status='confirmed';
  } else if (op==='cancel') {
    check(data.verified===true,'VERIFY','Cần xác nhận hủy đơn.');
    audit.reason=reason(data);
    order.status='cancelled';
    order.stage='stopped';
  } else if (op==='stage') {
    requireReady(order.deposit);
    check(!order.stock || order.stock.state==='held','STATE','Chỉ có thể soạn đơn đang giữ đủ hàng.');
    check(status==='confirmed' && (({waiting:'packing',packing:'ready'})[order.stage]===data.stage ||
      order.deposit && order.stage==='waiting' && data.stage==='ready') &&
      ['packing','ready'].includes(data.stage),'STATUS','Không thể chuyển trạng thái soạn hàng.');
    order.stage=data.stage;
  } else if (op==='edit') {
    edit(order,data);
    if (data.reason) audit.reason=reason(data);
    if (status==='confirmed') validItems(order);
  } else if (op==='add') {
    check(status==='confirmed' && chat && chat.key===data.key && chat.userId && 'u:'+chat.userId===customer &&
      (!chat.roomId || chat.roomId===order.roomId),'SOURCE','Cần bình luận của đúng khách trong phiên đang bán.');
    const [ended]=await q("SELECT 1 FROM draft_history WHERE scope=$1 AND op='end' LIMIT 1",[scope]);
    check(!ended,'ENDED','Phiên đã kết thúc. Không thể thêm từ bình luận.');
    const existing=await q(`SELECT 1 FROM draft_events WHERE scope=$1 AND event_key=$2
      UNION ALL SELECT 1 FROM managed_sources WHERE scope=$1 AND event_key=$2`,[scope,chat.key]);
    check(!existing.length,'SOURCE','Bình luận này đã phát sinh dòng đơn.');
    audit.decisions=addFromChat(order,data,chat);
  } else if (['receive','refund'].includes(op)) {
    audit.paymentId=await pay(q,order,op,data,keys);
    order.payments=await readPayments(q,order.id);
    if (op==='refund') audit.reason=reason(data);
  } else check(false,'OP','Thao tác không được hỗ trợ.');
  if (status==='confirmed' && ['edit','add'].includes(op)) order.stage='waiting';
  return audit;
}
export async function persist(q,o,request,hash,audit) {
  const {op,id:requestId}=request;
  const {scope,channel,customer,draftVersion,status,stage,packingNote}=o;
  const version=o.version+1;
  const args=[channel,scope,customer,draftVersion,version,status,stage,packingNote];
  const [row]=await q(o.id
    ? `UPDATE managed_orders SET version=$5,draft_version=$4,status=$6,stage=$7,packing_note=$8
       WHERE channel=$1 AND scope=$2 AND customer=$3 AND version=$5::integer-1 RETURNING id`
    : `INSERT INTO managed_orders(channel,scope,customer,draft_version,version,status,stage,packing_note,source)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,o.id?args:[...args,o.source??'tiktok_live']);
  check(row,'STALE','Đơn đã thay đổi. Mở lại trước khi lưu.');
  const id=row.id,code=orderCode(id);
  o.id=id;
  const totals=amounts(status,o.lines,o.payments,o);
  const paymentState=totals.refund?'refund':totals.net?(totals.due?'partial':'paid'):o.payments.length?'returned':'unpaid';
  const answer={code,version,status,stage,paymentState,...totals,paymentId:audit.paymentId??null};
  if(op==='receive' && o.stock?.state==='released') {
    answer.unheldPayment=true;
    answer.warning='Đã nhận tiền nhưng chưa giữ hàng. Đối chiếu tồn và xử lý trước khi giao.';
  }
  if (audit.decisions) answer.decisions=audit.decisions;
  await q(`INSERT INTO managed_journal(order_id,channel,version,request_id,fingerprint,op,reason,fields,answer)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,[id,channel,version,requestId,hash,op,audit.reason,audit.fields,JSON.stringify(answer)]);
  if (op==='contact'||op==='intake'||op==='confirm' && audit.fields.length) {
    const {recipient,phone,address,note}=o.contact;
    await q('INSERT INTO managed_contacts VALUES($1,$2,$3,$4,$5,$6)',[id,version,recipient,phone,address,note]);
  }
  for(const [index,l] of o.lines.entries()) {
    await q('INSERT INTO managed_sources VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',[scope,customer,l.key,l.comment]);
    await q(`INSERT INTO managed_lines(order_id,version,position,scope,customer,event_key,draft_line,sku,name,color,size,quantity,price)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
      [id,version,index+1,scope,customer,l.key,l.draftLine,l.sku,l.name,l.color,l.size,l.quantity,l.price]);
  }
  if (status==='confirmed') {
    const snapshot={...totals,code,channel,source:o.source,roomId:o.roomId,number:o.number,packingNote,version,slipCode:code+'-V'+version,
      lines:o.lines.map(({sku,name,color,size,quantity,price})=>({sku,name,color,size,quantity,price}))};
    await q('INSERT INTO managed_slips VALUES($1,$2,$3)',[id,version,JSON.stringify(snapshot)]);
  }
  return answer;
}

// Kiểm giá, ghi đơn, giữ hàng và ghi tác vụ trong giao dịch đã khóa shop.
export async function confirmOrder(q,ctx,order,request,hash,{temporary=false,operations=true}={}) {
  const {data,id}=request,{channel}=order;
  const policy=await policyView(q,ctx,false);
  verifyPolicy(policy,data.policyRevision,temporary);
  const audit=await change(q,order,request);
  if(operations||policy.configured)await verifyOffer(q,order);
  const answer=await persist(q,order,request,hash,audit);
  await syncOrder(q,order,request);
  if(policy.configured) {
    await pinPolicy(q,channel,order.id,policy,temporary);
    await enqueue(q,channel,order.id);
  }
  if(!temporary)await ctx.store.printing.confirmed(q,channel,order.id,answer.version,id,data.printerRevision);
  return answer;
}

export function managedStore(db,printing,operations=false,settings={}) {
  return {
    ...managedReader(db,operations),
    async manage(context,request,chat,valid=()=>true,released=new Set()) {
      const {channel,roomId}=context;
      const {id,op,customer,data,version,draftVersion}=request;
      check(typeof id==='string' && /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(id) &&
        data && typeof data==='object' && !Array.isArray(data) && typeof customer==='string');
      const verify=()=>check(valid(),'SESSION','Quyền quản lý đã thay đổi.');
      const saved=await db.transaction(async tx=>{
        const q=query(tx);
        // Cùng thứ tự khóa với ORDER-01, không tạo shop hay phòng từ lệnh quản lý.
        await q('SELECT channel FROM draft_shops WHERE channel=$1 FOR UPDATE',[channel]);
        const [room]=await q('SELECT scope FROM draft_rooms WHERE channel=$1 AND room_id=$2 FOR UPDATE',[channel,roomId]);
        verify();
        check(room,'ROOM','Không tìm thấy phiên trong shop.');
        const [old]=await q('SELECT fingerprint,answer FROM managed_journal WHERE channel=$1 AND request_id=$2',[channel,id]);
        const keys=op==='receive'||op==='refund'?await paymentKeys(q,data):null;
        const hash=fingerprint(context,request,keys);
        if(old) {
          const legacy=keys && !old.fingerprint.startsWith('003:');
          check(old.fingerprint===(legacy?fingerprint(context,request):hash),'KEY_CONFLICT','Mã thao tác đã được dùng với nội dung khác.');
          return old.answer;
        }
        for (const sku of await expired(q,channel)) released.add(sku);
        const order=await findOrder(q,context,customer);
        check(order.draftVersion===draftVersion && (!order.stale||op==='sync'),
          'DRAFT_CHANGED','Nháp đã thay đổi. Đối chiếu và cập nhật các dòng mới trước khi tiếp tục.');
        check(order.version===version,'STALE','Đơn đã thay đổi ở tab khác. Xem lại dữ liệu mới trước khi lưu.');
        if(op==='confirm'){
          const answer=await confirmOrder(q,{...settings,db,channel,store:{printing}},order,request,hash,{operations});
          verify();
          return answer;
        }
        if(op==='receive' && order.deposit && !context.payProvider)
          check(false,'DEPOSIT','Kiểm tra báo có và ghi chuyển khoản tại đơn.');
        // Hạ tổng xuống bằng tiền đã nhận sẽ vô tình chốt giỏ web quá hạn.
        if(order.deposit && (op==='edit'||op==='add'))
          check(!order.deposit.expiredHold && !order.deposit.review,'REVIEW','Đối chiếu tiền và hàng đang giữ trước khi thay đổi dòng hàng.');
        const audit=await change(q,order,request,chat,keys);
        const answer=await persist(q,order,request,hash,audit);
        await syncOrder(q,order,request);
        if(order.deposit && ['edit','add','cancel','refund'].includes(op)) {
          await enqueue(q,channel,order.id);
          if(['edit','add'].includes(op))await finishDeposit(q,channel,order.id,printing);
        }
        verify();
        return answer;
      });
      if(op==='confirm')printing.wake();
      return saved;
    }
  };
}
