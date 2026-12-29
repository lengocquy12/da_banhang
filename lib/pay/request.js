import {checkoutUrl,config,depositConfig,practice,sameChannel} from './provider.js';

export function eligible(order) {
  return order?.deposit && order.held && order.fullyHeld && !order.overdue && !order.hasRefund &&
    !order.gross && !order.approved && !order.refunded && !order.deposit.waived;
}

// Khi nối biên nhận tay, so với tiền TRƯỚC lần thu duy nhất, không so với COD còn lại.
export function matchesDeposit(row,order,received=0) {
  const snap=row.snapshot,d=order?.deposit,p=order?.depositPolicy;
  return !!snap && eligible(order) && p?.mode===row.provider && p.account===row.account &&
    p.accountNumber===snap.accountNumber && (row.provider!=='local' || p.bank===snap.bank) &&
    Number(row.amount)===d.missing+received && snap.received===d.received-received &&
    snap.received===order.direct-received && snap.fixed===d.fixed && snap.target===d.target &&
    snap.revision===d.revision && snap.total===order.total && snap.due===order.due+received &&
    snap.source===order.source && snap.draftVersion===order.draftVersion &&
    (received && !order.holdEnd || new Date(snap.holdEnd).getTime()===new Date(order.holdEnd).getTime()) &&
    row.stock_version===order.stockVersion && row.version<=order.version &&
    (received?order.version===row.version+1:order.moneyVersion<=row.version) &&
    Date.parse(row.expires_at)>Date.now();
}

export function valid(row,order) {
  if(row.purpose==='deposit')return matchesDeposit(row,order);
  return order?.held && row.version===order.version && row.stock_version===order.stockVersion &&
    order.due===Number(row.amount) && Date.parse(row.expires_at)>Date.now();
}

export function qrInfo(row,order,ctx) {
  const deposit=row.purpose==='deposit';
  const cfg=ctx && (deposit?depositConfig(ctx,order?.depositPolicy):config(ctx));
  let state=row.state;
  if(['pending','creating','review'].includes(state)) {
    if(!valid(row,order) || ctx && !sameChannel(row,cfg))state='invalid';
    else if(deposit && order.deposit.review)state='review';
    else if(deposit && !order.depositPolicy.enabled)state='invalid';
  }
  if(deposit && state==='invalid' && order?.deposit?.review)state='review';
  const pending=state==='pending',simulation=row.provider==='practice';
  const info={requestId:row.request_id,orderId:row.order_id,state,provider:row.provider,
    amount:Number(row.amount),orderCode:Number(row.order_code),expiresAt:row.expires_at,
    purpose:row.purpose??'balance',simulation,checkout:pending && checkoutUrl(row.checkout)?row.checkout:null};
  if(deposit && pending) {
    const {bank,accountNumber,description,accountName}=row.snapshot;
    const notice=simulation?'Dữ liệu thử. Không chuyển tiền thật.':row.provider!=='local'?null:
      row.qr?'Chỉ chuyển một lần. Shop sẽ đối chiếu báo có từ ngân hàng.':
        'Số tiền vượt giới hạn ảnh VietQR. Vui lòng chuyển đúng số tiền và nội dung bên dưới.';
    Object.assign(info,{bank:bank??null,accountNumber,description,notice,
      account:accountName??(row.provider==='payos'?null:row.account)});
  }
  return info;
}

export function shareUrl(ctx,row) {
  if(!ctx.shopUrl || !row.guest_token)return null;
  if(!practice(ctx)) {
    let url;
    try {url=new URL(ctx.shopUrl);}catch {return null;}
    if(url.protocol!=='https:' || url.username || url.password ||
      /^(?:localhost|127\.|0\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|\[)/i.test(url.hostname))return null;
  }
  return ctx.shopUrl+'#pay='+row.guest_token;
}
