import {send,esc} from './ui.js';
import {money} from '../rules.js';

// Dùng phiên đã xác minh khi mở LIVE, không hạ quyền hay chuyển shop.
export function liveDesk(socket) {
  const {room,csrf,device}=socket.auth;
  return {room,actor:'LIVE',call:async(group,op,data={},requestId=crypto.randomUUID())=>{
    const res=await fetch('/desk-api/call',{method:'POST',cache:'no-store',
      headers:{'content-type':'application/json',...(csrf?{'x-shop-csrf':csrf}:{'x-shop-device':device}),
        ...(op==='write'?{'x-shop-active':'1'}:{})},body:JSON.stringify({room,group,op,data,requestId})});
    const value=await res.json();
    if(res.status===401||value.code==='CSRF')location.replace('/');
    if(!res.ok)throw Object.assign(Error(value.error),{code:value.code});
    return value.result;
  }};
}

const drafts=new Map();
export async function quickConfirm(socket,button,body,roomId,customer,eligible,show,warn) {
  const api=liveDesk(socket);
  const key=JSON.stringify([roomId,customer]);
  let o,policy;
  try{
    [o,policy]=await Promise.all([api.call('orders','detail',{roomId,customer}),api.call('orders','policy')]);
  }catch(e){if(button.isConnected)warn(e.message);return;}
  if(!button.isConnected||!eligible()||o.status!=='draft'||o.stale||!policy.required)return;
  const prior=drafts.get(key),contact=prior?.contact??o.contact;
  const fields={recipient:'Tên người nhận',phone:'Điện thoại',address:'Địa chỉ',note:'Ghi chú'};
  const form=document.createElement('form');
  form.className='live-contact';
  form.autocomplete='off';
  form.innerHTML=`<h4>Liên hệ riêng</h4><small>Không yêu cầu khách đăng điện thoại, địa chỉ trong bình luận.</small>
    ${Object.entries(fields).map(([name,label])=>`<label>${label}<input name="${name}" value="${esc(contact[name])}"
      ${name==='note'?'':'required'} ${name==='phone'?'type="tel"':''} maxlength="${({recipient:100,phone:22,address:400,note:300})[name]}"></label>`).join('')}
    <p>${policy.ready?`Cọc ${money(Math.min(o.total,policy.amount))} · COD dự kiến ${money(Math.max(0,o.total-policy.amount))}`:esc(policy.reason)}</p>
    <small>${o.printer.enabled?'Tự in một bill'+(o.printer.simulated?' · Mô phỏng':''):'Tự in đang tắt'}</small>`;
  form.onsubmit=event=>event.preventDefault();
  form.onkeydown=event=>{if(event.key==='Enter')event.preventDefault();};
  const values=()=>Object.fromEntries(new FormData(form));
  form.oninput=()=>drafts.set(key,{contact:values(),version:o.version});
  body.append(form);
  if(prior&&prior.version!==o.version){
    warn('Liên hệ đã đổi. Mở quản lý để đối chiếu bản mới trước khi chốt.');
    return;
  }
  button.textContent='Xác nhận đơn';
  button.disabled=!policy.ready;
  button.onclick=async()=>{
    if(!eligible()||button.disabled||!form.reportValidity())return;
    const action={verified:true,contact:values(),policyRevision:policy.revision,printerRevision:o.printer.revision};
    const data={roomId,customer,version:o.version,draftVersion:o.draftVersion,op:'confirm',action};
    form.inert=button.disabled=true;
    try{
      await send(api,'orders','write',data);
      drafts.delete(key);
      if(eligible())show();
    }catch(e){
      if(button.isConnected)warn(e.message);
    }finally{form.inert=button.disabled=false;}
  };
}
