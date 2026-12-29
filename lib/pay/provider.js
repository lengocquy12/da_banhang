import {PayOS} from '@payos/node';
import {digest} from '../stock/ledger.js';
import {word} from './shared.js';

// Không đọc khóa thật khi chạy mô phỏng, kể cả khi có sẵn trong môi trường.
export function practice(ctx) {
  return ctx.practice===true && ['test','practice',undefined].includes(ctx.db.target) ||
    ctx.acceptance===true && ctx.db.target==='acceptance';
}

function settings(ctx) {
  if(practice(ctx))return {provider:'practice',account:'Ngân hàng mô phỏng',accountNumber:'DEMO',issue:true,
    reason:'Dữ liệu thử. Không chuyển khoản thật.'};
  const e=ctx.env??process.env;
  if(ctx.db.target!=='live' || ctx.practice!==false || ctx.acceptance)
    return {reason:'Thanh toán trực tuyến bị khóa ở môi trường này.'};
  const issue=e.PAYOS_ENABLED==='1' && e.SHOP_WEB_ENABLED!=='0';
  if(e.PAYOS_ENABLED!=='1' && e.PAYOS_RECONCILE!=='1')return {reason:'Chưa bật payOS. Có thể nhận COD hoặc chuyển khoản.'};
  if(!e.PAYOS_CHANNEL || e.PAYOS_CHANNEL!==ctx.channel)return {reason:'Chưa khớp kênh payOS của shop.'};
  if(['PAYOS_CLIENT_ID','PAYOS_API_KEY','PAYOS_CHECKSUM_KEY'].some(k=>!e[k]?.trim() || e[k]!==e[k].trim()))
    return {reason:'Thiếu khóa thanh toán hợp lệ trên máy chủ.'};
  let account;
  try {account=word(e.PAYOS_ACCOUNT,80);}catch {return {reason:'Kiểm tra tên quỹ nhận tiền.'};}
  const accountNumber=e.PAYOS_ACCOUNT_NUMBER?.trim();
  if(!accountNumber || !/^[a-zA-Z0-9_-]{1,64}$/.test(accountNumber))return {reason:'Kiểm tra tài khoản nhận tiền.'};
  let url;
  try {
    const origin=new URL(e.PAYOS_PUBLIC_URL);
    if(origin.protocol==='https:' && origin.href===origin.origin+'/' &&
       (!ctx.shopUrl || new URL(ctx.shopUrl).origin===origin.origin) &&
       !/^(localhost|127\.|0\.|\[::1\])/i.test(origin.hostname))url=origin.origin;
  } catch { /* Không trả lại giá trị cấu hình. */ }
  if(!url)return {reason:'Cần địa chỉ HTTPS trùng địa chỉ cửa hàng để nhận kết quả.'};
  return {provider:'payos',account,accountNumber,issue,url,
    tag:digest([ctx.channel,e.PAYOS_CLIENT_ID,accountNumber]),reason:issue?
      'Đã nạp cấu hình. Cần kiểm tra webhook và đối chiếu với ngân hàng.':
      'Đã dừng cấp mã mới. Vẫn tiếp nhận, tra cứu các yêu cầu trước đây.'};
}

export function paymentStatus(ctx) {
  const cfg=settings(ctx);
  return {provider:cfg.provider??'off',issuing:!!cfg.issue,receiving:!!cfg.provider,reason:cfg.reason};
}
export const provider=ctx=>paymentStatus(ctx).provider;
export function config(ctx) {
  const cfg=settings(ctx);
  return cfg.provider?cfg:null;
}
export function client(ctx,checksumKey) {
  const e=checksumKey?{}:ctx.env??process.env;
  return new PayOS({clientId:checksumKey?'local':e.PAYOS_CLIENT_ID,apiKey:checksumKey?'local':e.PAYOS_API_KEY,
    checksumKey:checksumKey??e.PAYOS_CHECKSUM_KEY,partnerCode:null,logger:null,logLevel:'off',timeout:8000,maxRetries:0,
    baseURL:'https://api-merchant.payos.vn'});
}
export const sameChannel=(row,cfg)=>row.provider===cfg?.provider &&
  (!row.recipient_tag || row.recipient_tag===cfg.tag) &&
  (row.purpose!=='deposit' || row.account===cfg.account && row.snapshot?.accountNumber===cfg.accountNumber &&
    (!row.claimed_at || row.provider!=='payos' || !!row.recipient_tag));

export function depositConfig(ctx,policy) {
  if(!policy?.configured)return null;
  const cfg=config(ctx);
  if(policy.mode==='local') {
    // Không dùng máy thử, máy phục hồi, hay tài khoản chuyển tay làm kênh dự phòng.
    if(ctx.db.target!=='live' || ctx.practice!==false || ctx.acceptance ||
      (ctx.env??process.env).PAYOS_ENABLED==='1' || !/^\d{6}$/.test(policy.bank) ||
      !/^\d{6,19}$/.test(policy.accountNumber) || !policy.account?.trim())return null;
    return {provider:'local',account:policy.account,accountNumber:policy.accountNumber,
      tag:digest([ctx.channel,policy.bank,policy.accountNumber,policy.account]),issue:policy.enabled};
  }
  if(!cfg || cfg.provider!==policy.mode || cfg.account!==policy.account ||
      cfg.accountNumber!==policy.accountNumber)return null;
  return {...cfg,issue:cfg.issue && policy.enabled};
}

export const checkoutUrl=url=>typeof url==='string' && /^https:\/\/pay\.payos\.vn\/[a-zA-Z0-9/_-]+$/.test(url);

// SDK kiểm tra chữ ký phản hồi. Chỉ dùng các trường đã xác minh.
export async function createLink(ctx,cfg,request) {
  const callback=cfg.url+'/payos/return/'+request.returnId;
  const expiredAt=Math.floor(Date.parse(request.expiresAt)/1000);
  try {
    const out=await client(ctx).paymentRequests.create({orderCode:request.orderCode,amount:request.amount,
      description:request.description??'DH'+String(request.orderCode).slice(-7),returnUrl:callback,cancelUrl:callback,expiredAt});
    if(out.orderCode!==request.orderCode || out.amount!==request.amount || out.currency!=='VND' ||
      out.status!=='PENDING' || out.accountNumber!==cfg.accountNumber || typeof out.paymentLinkId!=='string' ||
      !out.paymentLinkId || typeof out.qrCode!=='string' || !out.qrCode.length || out.qrCode.length>1600 ||
      !checkoutUrl(out.checkoutUrl))return null;
    if(request.description && (out.checkoutUrl.split('/').at(-1)!==out.paymentLinkId ||
      out.expiredAt!=null && out.expiredAt!==expiredAt ||
      typeof out.description!=='string' || !out.description.includes(request.description) ||
      out.description.length>100 || !/^\d{6}$/.test(out.bin)))return null;
    return out;
  } catch {
    // Không lưu lỗi thô, khóa, tiêu đề hoặc dữ liệu người trả.
    return null;
  }
}
