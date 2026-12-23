import {PayOS} from '@payos/node';
import QRCode from 'qrcode';
import {json} from 'express';
import {randomBytes,randomInt,randomUUID} from 'node:crypto';
import {query} from '../orders/managed-read.js';
import {check} from '../orders/validation.js';
import {digest,instant,stale,uuid} from '../stock/ledger.js';
import {event,locked,makeReceipt,once,orderFor,references,word} from './shared.js';

// Máy thực hành không khởi tạo SDK với khóa thật, kể cả khi ở cùng máy với bản bán.
function practice(ctx) {
  return ctx.practice===true && ['test','practice',undefined].includes(ctx.db.target);
}
function config(ctx) {
  if(practice(ctx))return {provider:'practice',account:'Ngân hàng mô phỏng',accountNumber:'DEMO'};
  const e=process.env;
  if(ctx.db.target!=='live' || ctx.practice!==false || e.PAYOS_ENABLED!=='1' ||
    !e.PAYOS_CHANNEL || e.PAYOS_CHANNEL!==ctx.channel || !e.PAYOS_CLIENT_ID || !e.PAYOS_API_KEY ||
    !e.PAYOS_CHECKSUM_KEY || !e.PAYOS_ACCOUNT?.trim() || !e.PAYOS_ACCOUNT_NUMBER?.trim() ||
    !/^https:\/\/[a-zA-Z0-9.-]+(?::\d+)?\/?$/.test(e.PAYOS_PUBLIC_URL??''))return null;
  return {provider:'payos',account:word(e.PAYOS_ACCOUNT,80),accountNumber:e.PAYOS_ACCOUNT_NUMBER.trim(),
    url:e.PAYOS_PUBLIC_URL.replace(/\/$/,'')};
}
export const provider=ctx=>config(ctx)?.provider??'off';
function client(checksumKey) {
  const e=process.env;
  return new PayOS({clientId:checksumKey?'local':e.PAYOS_CLIENT_ID,apiKey:checksumKey?'local':e.PAYOS_API_KEY,
    checksumKey:checksumKey??e.PAYOS_CHECKSUM_KEY,partnerCode:null,logger:null,logLevel:'off',timeout:8000,maxRetries:0,
    baseURL:'https://api-merchant.payos.vn'});
}
function valid(row,order) {
  return order?.held && row.version===order.version && row.stock_version===order.stockVersion &&
    order.due===Number(row.amount) && Date.parse(row.expires_at)>Date.now();
}
export function qrInfo(row,order) {
  const state=['pending','creating'].includes(row.state)&&!valid(row,order)?'invalid':row.state;
  return {requestId:row.request_id,orderId:row.order_id,state,provider:row.provider,
    amount:Number(row.amount),orderCode:Number(row.order_code),expiresAt:row.expires_at,
    checkout:state==='pending'?row.checkout:null};
}
async function view(ctx,id) {
  const result=await ctx.db.transaction(async tx=>{
    const q=query(tx);
    const [row]=await q('SELECT * FROM pay_qr WHERE channel=$1 AND request_id=$2',[ctx.channel,id]);
    check(row && row.provider===provider(ctx),'QR','Không tìm thấy yêu cầu thanh toán.');
    const order=await orderFor(q,ctx.channel,row.order_id);
    const info=qrInfo(row,order);
    return {...info,qr:info.state==='pending'?row.qr:null};
  },true);
  const {qr,...info}=result;
  return {...info,image:qr?await QRCode.toDataURL(qr,{margin:2,width:240}):null};
}
export async function readQR(ctx,data) {
  check(uuid(data.requestId));
  return view(ctx,data.requestId);
}
async function reserve(ctx,q,data,cfg) {
  const {channel,requestId}=ctx;
  const row=await orderFor(q,channel,data.orderId);
  stale(data.version===row.version);
  check(row.held && row.due>0,'HOLD','QR chỉ dành cho đơn còn thiếu tiền và đang được giữ hàng.');
  const [old]=await q(`SELECT * FROM pay_qr WHERE channel=$1 AND order_id=$2 AND state IN ('pending','creating')`,
    [channel,row.orderId]);
  if(old) {
    if(valid(old,row))return {requestId:old.request_id};
    await q("UPDATE pay_qr SET state='invalid' WHERE channel=$1 AND request_id=$2",[channel,old.request_id]);
  }
  const orderCode=randomInt(1000000000,99000000000),returnId=randomUUID(),sim=cfg.provider==='practice';
  const expiresAt=new Date(Math.min(Date.now()+15*60000,row.holdEnd && !row.direct ? Date.parse(row.holdEnd) : Infinity));
  check(expiresAt.getTime()>Date.now()+1000,'HOLD','Đã gần hết thời gian giữ. Kiểm tra lại đơn.');
  await q(`INSERT INTO pay_qr(channel,request_id,order_id,version,stock_version,amount,provider,order_code,
    link_id,account,qr,return_id,state,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
    [channel,requestId,row.orderId,row.version,row.stockVersion,row.due,cfg.provider,orderCode,sim?randomUUID():null,
      cfg.account,sim?'THUC HANH / KHONG CHUYEN TIEN / '+row.code+' / '+row.due+' VND / '+orderCode:null,
      returnId,sim?'pending':'creating',expiresAt.toISOString()]);
  return {requestId,orderCode,returnId,amount:row.due,expiresAt:expiresAt.toISOString()};
}

export async function issue(ctx,data) {
  const cfg=config(ctx);
  check(cfg,'QR','Chưa có cấu hình payOS đã xác nhận cho shop. Dùng COD hoặc chuyển khoản thủ công.');
  const {answer:request,fresh}=await once(ctx,'qr',data,q=>reserve(ctx,q,data,cfg));
  // Chỉ tác vụ vừa đặt chỗ được gọi mạng. Mất ACK hoặc timeout không tự tạo lại.
  if(cfg.provider==='payos' && fresh && request.orderCode) {
    const callback=cfg.url+'/payos/return/'+request.returnId;
    let link;
    try {
      const out=await client().paymentRequests.create({orderCode:request.orderCode,amount:request.amount,
        description:'DH'+String(request.orderCode).slice(-7),returnUrl:callback,cancelUrl:callback,
        expiredAt:Math.floor(Date.parse(request.expiresAt)/1000)});
      if(out.orderCode===request.orderCode && out.amount===request.amount && out.currency==='VND' &&
        out.status==='PENDING' && out.accountNumber===cfg.accountNumber && typeof out.paymentLinkId==='string' &&
        out.paymentLinkId && typeof out.qrCode==='string' && out.qrCode.length<=1600 &&
        /^https:\/\/pay\.payos\.vn\//.test(out.checkoutUrl))link=out;
    } catch {
      // Không đưa lỗi thô của SDK, header hoặc khóa vào log, API hay sổ.
    }
    await locked(ctx,async q=>{
      const [row]=await q('SELECT * FROM pay_qr WHERE channel=$1 AND request_id=$2',[ctx.channel,request.requestId]);
      const current=await orderFor(q,ctx.channel,row.order_id);
      if(row.state!=='creating')return;
      const state=!link?'review':valid(row,current)?'pending':'invalid';
      await q(`UPDATE pay_qr SET state=$3,link_id=$4,checkout=$5,qr=$6 WHERE channel=$1 AND request_id=$2`,
        [ctx.channel,request.requestId,state,link?.paymentLinkId??null,link?.checkoutUrl??null,link?.qrCode??null]);
      if(!link)await event(q,ctx.channel,{source:'payos',reference:String(request.orderCode),fingerprint:digest(request.requestId),
        orderId:row.order_id,amount:request.amount,reason:'Chưa rõ kết quả tạo QR. Đối chiếu payOS trước khi tạo mã mới.'});
    });
  }
  return view(ctx,request.requestId);
}

function transactionTime(s) {
  try {return instant(s.replace(' ','T')+'+07:00');} catch {return null;}
}
async function verify(sdk,body) {
  try {return await sdk.webhooks.verify(body);}
  catch {check(false,'SIGNATURE','Chữ ký hoặc dữ liệu không hợp lệ. Chưa ghi tiền.');}
}

async function applyVerified(ctx,q,tx,body,data,cfg) {
  const {channel}=ctx,{provider:source}=cfg;
  const reference=word(data.reference||'Chưa rõ');
  const fingerprint=digest([body.success,body.code,data]);
  const [prior]=await q(`SELECT request_id AS "eventId",state,reason FROM pay_events
      WHERE channel=$1 AND source=$2 AND fingerprint=$3`,[channel,source,fingerprint]);
  if(prior)return {...prior,replayed:true};
  const [qr]=await q(`SELECT * FROM pay_qr WHERE channel=$1 AND provider=$2 AND order_code=$3`,[channel,source,data.orderCode]);
  const record=(reason,state='review',detail={})=>event(q,channel,{source,fingerprint,reference,orderId:qr?.order_id,
    reason,state,amount:data.amount<0?null:data.amount,detail:{orderCode:data.orderCode,currency:data.currency,
      at:data.transactionDateTime,...detail}});
  if(body.success!==true || body.code!=='00' || data.code!=='00')return record('Chưa có xác nhận giao dịch thành công.');
  if(!qr || qr.link_id!==data.paymentLinkId)return record('Sai mã yêu cầu thanh toán hoặc mã đơn.');
  if(!data.reference.trim() || !data.paymentLinkId || data.accountNumber!==cfg.accountNumber ||
    data.currency!=='VND' || data.amount!==Number(qr.amount))return record('Sai tài khoản, mã giao dịch, số tiền hoặc đơn vị tiền.');
  const occurredAt=transactionTime(data.transactionDateTime);
  if(!occurredAt || Date.parse(occurredAt)<Date.parse(qr.recorded_at)-2000)return record('Cần kiểm tra thời điểm giao dịch.');
  const refs=await references(q,channel,reference);
  if(refs.length) {
    const [entry]=refs;
    if(refs.length===1 && entry.origin==='managed' && entry.order_id===qr.order_id && entry.direction==='in' &&
      entry.method==='bank' && Number(entry.amount)===data.amount) {
      return record('Đã có biên nhận cùng giao dịch. Không ghi thêm.','duplicate',{receipt:entry.id});
    }
    return record('Trùng mã giao dịch nhưng khác chứng từ hoặc số tiền.');
  }
  const order=await orderFor(q,channel,qr.order_id);
  if(qr.state!=='pending' || !valid(qr,order) || Date.parse(occurredAt)>Date.parse(qr.expires_at))
    return record('Giao dịch đến muộn hoặc đơn, khoản thu, lượt giữ hàng đã thay đổi.');
  const answer=await makeReceipt(tx,channel,order,{amount:data.amount,account:qr.account,reference,occurredAt});
  await q("UPDATE pay_qr SET state='paid' WHERE channel=$1 AND request_id=$2",[channel,qr.request_id]);
  return record('Đã ghi một biên nhận chuyển khoản.','applied',{receipt:answer.paymentId});
}

// Dùng SDK xác minh cùng cấu trúc webhook nhưng chỉ nhận tình huống định trước,
// ký bằng khóa ngẫu nhiên trong RAM và giới hạn vào DB thực hành.
export async function simulate(ctx,data) {
  check(practice(ctx) && uuid(data.requestId),'DENIED','Chỉ mô phỏng trong bản thực hành.');
  const cfg=config(ctx),sdk=client(randomBytes(32).toString('hex'));
  const {answer}=await once(ctx,'simulate',data,async(q,tx)=>{
    const [qr]=await q("SELECT * FROM pay_qr WHERE channel=$1 AND provider='practice' AND request_id=$2",
      [ctx.channel,data.requestId]);
    check(qr,'QR','Không tìm thấy yêu cầu mô phỏng của shop.');
    const kind=data.kind??'ok';
    check(['ok','signature','order','amount','currency','status','link'].includes(kind));
    const stamp=new Date(Date.parse(qr.recorded_at)+7*3600000).toISOString().slice(0,19).replace('T',' ');
    const fake={orderCode:kind==='order'?0:Number(qr.order_code),amount:Number(qr.amount)+(kind==='amount'?1:0),
      reference:word(data.reference||'TH-'+qr.order_code),currency:kind==='currency'?'USD':'VND',
      description:'Mô phỏng',desc:'Thực hành',code:kind==='status'?'01':'00',
      paymentLinkId:kind==='link'?'unknown':qr.link_id,transactionDateTime:stamp,accountNumber:cfg.accountNumber};
    const body={success:true,code:'00',data:fake,
      signature:kind==='signature'?'invalid':await sdk.crypto.createSignatureFromObj(fake,sdk.checksumKey)};
    const verified=await verify(sdk,body);
    return applyVerified(ctx,q,tx,body,verified,cfg);
  });
  return answer;
}

export function installWebhook(app,context) {
  app.post('/payos/webhook',json({limit:'24kb'}),async(req,res)=>{
    try {
      const ctx=await context(req),cfg=ctx&&config(ctx);
      if(cfg?.provider!=='payos')return res.sendStatus(404);
      const data=await verify(client(),req.body);
      await locked(ctx,(q,tx)=>applyVerified(ctx,q,tx,req.body,data,cfg));
      res.sendStatus(200);
    } catch(e) {
      res.sendStatus(e.code==='SIGNATURE'?400:503);
    }
  });
  app.get('/payos/return/:token',async(req,res)=>{
    res.set({'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});
    try {
      const ctx=await context(req);
      if(!ctx || provider(ctx)!=='payos' || !uuid(req.params.token))return res.sendStatus(404);
      const status=await ctx.db.transaction(async tx=>{
        const q=query(tx);
        const [qr]=await q("SELECT * FROM pay_qr WHERE channel=$1 AND return_id=$2 AND provider='payos'",
          [ctx.channel,req.params.token]);
        if(qr)return qrInfo(qr,await orderFor(q,ctx.channel,qr.order_id)).state;
      },true);
      if(!status)return res.sendStatus(404);
      res.type('text/plain').send(status==='paid'?'Đã nhận tiền. Cảm ơn bạn.':status==='invalid'?
        'Yêu cầu đã hết hiệu lực. Nếu đã chuyển tiền, hãy liên hệ shop.':
        'Shop chưa xác nhận nhận tiền. Không chuyển lần nữa. Hãy kiểm tra lại hoặc liên hệ shop.');
    } catch {res.sendStatus(503);}
  });
}
