import { createHash, randomBytes } from 'node:crypto';
import { query, complete } from '../orders/managed-read.js';
import { OrderError, check, text, integer } from '../orders/validation.js';
import { catalog, saveCatalog } from './catalog.js';
import { installShopRoutes } from './routes.js';
import { guestPayment, paymentForOrder } from '../pay/service.js';

export function installShop(app,context) {
  installShopRoutes(app,context,{readPublic,checkout,status,checkCart,guestPayment});
}

const keyPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const canonical = (_,v) => v && typeof v==='object' && !Array.isArray(v)
  ? Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])) : v;
const fingerprint = payload => createHash('sha256').update(JSON.stringify(payload,canonical)).digest('hex');
const only = (object,allowed) => object && typeof object==='object' && !Array.isArray(object)
  && Object.keys(object).every(k=>allowed.includes(k));
const choice = value => text(value,40,true);
const staff = ctx => check(ctx.role==='owner' || ctx.role==='staff','DENIED','Bạn không có quyền tạo đơn Zalo.');

function lineItems(lines) {
  check(Array.isArray(lines) && lines.length>0 && lines.length<=50,'WEB_CART','Giỏ cần có từ 1 đến 50 mã hàng.');
  const seen=new Set();
  return lines.map(line=>{
    check(only(line,['sku','quantity','price']));
    const sku=choice(line.sku);
    check(!seen.has(sku),'WEB_CART','Mỗi SKU chỉ được xuất hiện một lần trong giỏ.');
    seen.add(sku);
    return {sku,quantity:integer(line.quantity,999),price:integer(line.price)};
  });
}
function contactInfo(data) {
  check(only(data,['recipient','phone','address','note']));
  const contact={recipient:text(data.recipient,100,true),phone:text(data.phone,22,true).replace(/[ .()-]/g,''),
    address:text(data.address,400,true),note:text(data.note ?? '',300)};
  check(complete(contact) && contact.address.length>=5,'WEB_CONTACT','Kiểm tra tên người nhận, số di động và địa chỉ giao hàng đầy đủ.');
  return contact;
}
function review(lines,shop) {
  const bySku=new Map(shop.products.flatMap(p=>p.variants.map(v=>[v.sku,v])));
  const issues=[];
  let total=0;
  for (const {sku,quantity,price} of lines) {
    const v=bySku.get(sku);
    if (!v) issues.push({sku,type:'invalid'});
    else if (v.stock===null) issues.push({sku,type:'unknown'});
    else if (v.stock<quantity) issues.push({sku,type:'stock',stock:v.stock});
    else if (v.price!==price) issues.push({sku,type:'price',price:v.price});
    if (v) total+=v.price*quantity;
  }
  check(Number.isSafeInteger(total),'WEB_TOTAL','Giá trị đơn vượt giới hạn.');
  return {total,issues};
}

// One lock for replay, current catalog, availability check and actual ORDER write.
// Successful replies survive process restarts, later price changes and pausing the shop.
async function write(ctx,source,requestId,payload,perform) {
  const {db,channel}=ctx;
  check(typeof requestId==='string' && keyPattern.test(requestId),'WEB_REQUEST','Thiếu mã yêu cầu hợp lệ.');
  const signature=fingerprint(payload);
  return db.transaction(async tx=>{
    const q=query(tx);
    const [shop]=await q('SELECT channel FROM draft_shops WHERE channel=$1 FOR UPDATE',[channel]);
    check(shop,'WEB_SHOP','Không tìm thấy cửa hàng này.');
    const [prior]=await q(`SELECT fingerprint,answer,token FROM web_requests
      WHERE channel=$1 AND source=$2 AND request_id=$3`,[channel,source,requestId]);
    if (prior) {
      check(prior.fingerprint===signature,'WEB_CONFLICT','Mã yêu cầu đã được dùng với nội dung khác.');
      return prior.token ? {...prior.answer,token:prior.token} : prior.answer;
    }
    const answer=await perform(tx,q);
    const token=source==='web'?randomBytes(32).toString('base64url'):null;
    const actor=source==='web'?'guest':String(ctx.actor ?? ctx.role);
    await q(`INSERT INTO web_requests(channel,source,request_id,fingerprint,actor,order_id,token,answer)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,[channel,source,requestId,signature,actor,answer.orderId ?? null,token,JSON.stringify(answer)]);
    return token?{...answer,token}:answer;
  });
}

export async function checkout(ctx,source,data) {
  check(source==='web' || source==='zalo');
  if (source==='zalo') staff(ctx);
  check(only(data,['requestId','lines','contact']));
  const lines=lineItems(data.lines),contact=contactInfo(data.contact),requestId=data.requestId;
  let created=false;
  const answer=await write(ctx,source,requestId,{lines,contact},async (tx,q)=>{
    const shop=await catalog(q,ctx,source,lines.map(l=>l.sku));
    check(source!=='web' || shop.enabled,'WEB_CLOSED','Cửa hàng đang tạm dừng nhận yêu cầu mới.');
    const result=review(lines,shop);
    if (result.issues.length) {
      const detail=result.issues.map(i=>i.sku+' '+({invalid:'đã ngừng bán',unknown:'chưa kiểm kho',
        stock:'không đủ số lượng',price:'đã đổi giá'}[i.type])).join(', ');
      const error=new OrderError('WEB_REVIEW',detail+'. Kiểm tra lại giỏ trước khi gửi.');
      error.issues=result.issues;
      throw error;
    }
    const {orderId,code,total}=await ctx.createOrder(tx,{source,requestId,lines,contact});
    created=true;
    check(Number.isSafeInteger(orderId) && typeof code==='string' && Number(total)===result.total,
      'WEB_TOTAL','Giá trị đơn chưa khớp. Vui lòng kiểm tra giỏ.');
    return {orderId,code,total:result.total};
  });
  if (source==='web' && created) {
    // A disconnected manager cannot roll back a committed checkout. Polling reconciles missed signals.
    try { await ctx.onOrder?.(); } catch { /* best effort */ }
  }
  return answer;
}

const read=(ctx,mode,selection)=>ctx.db.transaction(tx=>catalog(query(tx),ctx,mode,selection),true);
export const readPublic = ctx=>read(ctx,'web');
export async function checkCart(ctx,data) {
  check(only(data,['lines']));
  const lines=lineItems(data.lines);
  return review(lines,await read(ctx,'web',lines.map(l=>l.sku)));
}

export async function web(ctx,op,data={}) {
  staff(ctx);
  if (op==='options') return read(ctx,'zalo');
  if (op==='zalo') return checkout(ctx,'zalo',{...data,requestId:ctx.requestId});
  check(ctx.role==='owner','DENIED','Chỉ chủ shop được thiết lập cửa hàng.');
  if (op==='catalog') return read(ctx,'owner');
  check(op==='save' && only(data,['name','version','enabled','products','policy']));
  return write(ctx,'settings',ctx.requestId,data,(_,q)=>saveCatalog(q,ctx.channel,data,ctx));
}

export async function status(ctx,data) {
  const denied=()=>new OrderError('WEB_NOT_FOUND','Không tìm thấy đơn với mã tra cứu này.');
  if (!only(data,['token']) || typeof data.token!=='string' || !/^[A-Za-z0-9_-]{43}$/.test(data.token)) throw denied();
  return ctx.db.transaction(async tx=>{
    const [row]=await query(tx)(`SELECT r.answer->>'code' AS code,m.id,m.status,m.stage,s.state,
      parcels.delivered,parcels.transit,parcels.returning_goods,parcels.returned
      FROM web_requests r JOIN managed_orders m ON m.channel=r.channel AND m.id=r.order_id
      LEFT JOIN stock_orders s ON s.channel=m.channel AND s.order_id=m.id
      LEFT JOIN LATERAL (
        SELECT bool_or(p.delivered>0) AS delivered,bool_or(p.transit>0) AS transit,
          bool_or(p."returning">0 OR p.pending>0) AS returning_goods,bool_or(p.bad>0 OR p.passed>0) AS returned
        FROM stock_parcels p WHERE p.channel=m.channel AND p.order_id=m.id
      ) parcels ON true
      WHERE r.channel=$1 AND r.source='web' AND r.token=$2`,[ctx.channel,data.token]);
    if (!row) throw denied();
    const state=row.status==='draft'?'Chờ shop xác nhận':row.status==='cancelled'?'Đã hủy':
      row.state==='released'?'Chờ shop kiểm tra lại tồn':
      row.returning_goods?'Đang xử lý giao và hoàn':
      row.transit?(row.delivered?'Đã giao một phần, còn hàng đang giao':'Đang giao hàng'):
      row.returned?(row.delivered?'Đã giao một phần':'Đã hoàn hàng'):
      row.delivered?'Đã giao hàng':row.state==='closed'?'Đã kết thúc':
      row.stage==='ready'?'Sẵn sàng giao':row.stage==='packing'?'Đang soạn hàng':'Đã xác nhận';
    const payment=await paymentForOrder(ctx,tx,row.id);
    return {code:row.code,state,...(payment?{payment}:{})};
  });
}
