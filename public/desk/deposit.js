import {date,esc} from './ui.js';
import {money} from '../rules.js';

export const stateOf=o=>o.state||o.stock?.state||o.stock;
export const needsReview=o=>o.review||o.refund>0||o.unheldPayment||o.deposit?.review;
export const held=o=>o.status==='confirmed'&&stateOf(o)==='held';
export const packable=o=>held(o)&&!needsReview(o)&&(!o.deposit||o.deposit.ready&&!o.deposit.temporary);

export function depositLabel(o) {
  const d=o.deposit;
  if(o.refund>0)return 'Cần hoàn '+money(o.refund);
  if(o.status==='cancelled')return 'Đã hủy';
  if(needsReview(o))return 'Cần đối chiếu';
  if(!d)return o.status==='draft'?'Chưa chốt':o.due?'Còn thu '+money(o.due):'Đã thu đủ';
  if(stateOf(o)==='released')return 'Đã nhả hàng';
  if(stateOf(o)==='shipped')return o.due?'Còn đối soát '+money(o.due):'Đã thu đủ';
  if(d.state==='invalid')return 'Mã không còn hiệu lực';
  if(d.waived)return 'Đã miễn cọc';
  if(d.ready)return !o.due?'Đã thanh toán đủ':(d.received>d.target?'Đã nhận trước ':'Đã nhận cọc ')+money(d.received);
  if(d.missing)return (d.temporary?'Web chờ cọc ':'Chờ cọc ')+money(d.missing);
  return 'Chờ xác minh';
}

// Chỉ chia sẻ liên kết khách dùng được từ bên ngoài. Mã thử luôn có cảnh báo.
function publicUrl(value) {
  try{
    const url=new URL(value);
    if(url.protocol==='https:'&&!url.username&&!url.password&&
      !/^(localhost$|127\.|0\.|10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.|\[)/i.test(url.hostname))return url.href;
  }catch{}
  return '';
}
const valid=(q,o)=>q?.state==='pending'&&q.requestId===o.deposit.requestId&&q.orderId===o.id&&
  q.amount===o.deposit.missing&&q.amount>0&&new Date(q.expiresAt)>new Date();

function depositMessage(q,o) {
  const url=publicUrl(q.shareUrl);
  const simulated=q.simulation||q.provider==='practice';
  const intro=simulated?'MÔ PHỎNG · Không chuyển tiền thật. ':'';
  const transfer=url?'theo liên kết riêng':simulated?'trên máy thử':
    q.provider==='local'&&q.accountNumber&&q.bank&&q.description?
      `vào ${q.accountNumber} · ${q.account} · ngân hàng ${q.bank}. Nội dung ${q.description}`:'';
  if(!transfer)return '';
  const cod=o.deposit.cod;
  return intro+`Đơn ${o.code} tổng ${money(o.total)}. Mình ${o.deposit.received?'cọc thêm':'cọc'} ${money(q.amount)} ${transfer} trước ${date(q.expiresAt)} giúp shop nhé. `+
    (cod?`Khi nhận hàng mình trả ${money(cod)}.`:'Khi nhận hàng không trả thêm.')+(url?' '+url:'');
}

export function paymentPanel(o,owner){
  const d=o.deposit;
  if(!d||!held(o))return '';
  const review=needsReview(o);
  return `<div class="ds-deposit ${review?'ds-problem':''}" data-deposit>
    <div class="ds-row ds-between"><strong>${esc(depositLabel(o))}</strong>
      ${!review?`<span>${d.ready?'Hãng thu hộ':'COD dự kiến'} <b>${money(d.cod)}</b></span>`:''}</div>
    <small>${d.waived?'Miễn cọc · '+esc([d.waivedBy,d.waiverReason].filter(Boolean).join(' · ')):
      d.received>d.target?`Cọc ${money(d.target)} · Trả trước thêm ${money(d.received-d.target)}`:
      `Mức cọc ${money(d.target)} · Đã nhận ${money(d.received)} · Còn thiếu ${money(d.missing)}`}</small>
    ${d.expiredHold&&review?`<p>Hết hạn ${date(d.holdEnd)} · Vẫn giữ ${o.items} sản phẩm</p>`:''}
    ${review?'<p>Đối chiếu chứng từ trước khi xử lý. Không yêu cầu khách chuyển thêm.</p>':
      d.ready?'':!owner?'<p>Chủ shop kiểm tra và chia sẻ thông tin chuyển khoản riêng.</p>':
      '<div data-qr role="status">Đang kiểm tra yêu cầu cọc…</div>'}
  </div>`;
}

export async function loadQR(root,o,call,onChanged){
  const box=root.querySelector('[data-qr]');
  if(!box||!box.isConnected)return;
  const d=o.deposit;
  if(!d.requestId){
    box.textContent=d.reason||'Đang chuẩn bị mã cọc. Mã sẽ tự hiện tại đây.';
    return;
  }
  const read=()=>call('pay','qrView',{requestId:d.requestId});
  let qr;
  try {qr=await read();}
  catch(error){
    box.textContent=error.message;
    return;
  }
  if(!box.isConnected)return;
  if(!valid(qr,o)){
    box.textContent=qr.state==='creating'?'Đang chuẩn bị mã cọc.':qr.state==='paid'?'Đang cập nhật biên nhận.':
      'Mã không còn khả dụng. Kiểm tra trước khi thu thêm.';
    return;
  }
  const simulation=qr.simulation||qr.provider==='practice';
  const canCopy=!!depositMessage(qr,o)&&o.source!=='web';
  const image=qr.image?.startsWith('data:image/png;base64,')?qr.image:null;
  box.innerHTML=`<div class="ds-qr">
    ${image?`<img alt="${simulation?'QR mô phỏng, không chuyển tiền thật':'QR cọc'}" width="142" height="142" src="${esc(image)}">`:''}
    <div><b>${simulation?'Mô phỏng · Không chuyển tiền thật':qr.provider==='local'?'Chuyển khoản tại shop':'payOS'}</b>
    <p>Hạn ${date(qr.expiresAt)} · ${esc([qr.bank,qr.accountNumber,qr.account].filter(Boolean).join(' · '))}</p>
    ${qr.description?`<p>Nội dung chuyển khoản · ${esc(qr.description)}</p>`:''}
    ${qr.notice?`<small>${esc(qr.notice)}</small>`:''}
    <div class="ds-row">
      ${canCopy?'<button type="button" class="small accent ds-btn ds-primary" data-copy-deposit>Sao chép tin cọc</button>':''}
      ${image&&qr.provider==='local'?'<button type="button" class="small ds-btn" data-save-qr>Lưu ảnh QR</button>':''}
    </div>
    <small data-copy-note>${canCopy?'Chỉ gửi riêng cho đúng khách.':''}</small></div></div>`;
  const hide=()=>{
    box.textContent='Mã đã thay đổi hoặc hết hạn. Không yêu cầu khách chuyển thêm.';
    onChanged?.();
  };
  const timer=setTimeout(()=>{if(box.isConnected)hide();},Math.min(2147483647,Math.max(0,Date.parse(qr.expiresAt)-Date.now())));
  const expiry=new MutationObserver(()=>{
    if(!box.isConnected){clearTimeout(timer);expiry.disconnect();}
  });
  expiry.observe(document.body,{childList:true,subtree:true});
  for(const b of box.querySelectorAll('button'))b.onclick=async()=>{
    if(b.disabled)return;
    b.disabled=true;
    const note=box.querySelector('[data-copy-note]');
    try {
      const latest=await read();
      if(!box.isConnected||!b.isConnected)return;
      if(!valid(latest,o))return hide();
      if(b.hasAttribute('data-save-qr')){
        if(latest.image!==image)return hide();
        const a=document.createElement('a');
        a.href=image;a.download='coc-'+o.code+'.png';a.click();
        note.textContent='Đã yêu cầu lưu ảnh. Hãy kiểm tra hạn và đúng người nhận.';
        return;
      }
      const message=depositMessage(latest,o);
      if(!message)return hide();
      try {
        await navigator.clipboard.writeText(message);
        note.textContent='Đã sao chép. Chỉ gửi riêng cho đúng khách.';
      }catch{
        const input=document.createElement('textarea');
        input.readOnly=true;input.value=message;
        note.replaceChildren('Chọn sao chép trên máy này.',input);
        input.select();
      }
    }catch(error){note.textContent=error.message;}
    finally{b.disabled=false;}
  };
}
