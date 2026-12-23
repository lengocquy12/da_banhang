import {render as renderDemo} from './demo.js';
import {render as renderOrders} from './orders.js';
import {esc,icon,btn,notice} from './ui.js';

const $=s=>document.querySelector(s);
const page=new URL(location.href);
const room=page.searchParams.get('phien')||'101';
const labels={report:'Tổng quan',orders:'Đơn hàng',order:'Chi tiết đơn',stock:'Kho hàng',finance:'Tài chính',
  pay:'Thanh toán',live:'TikTok LIVE',web:'Cửa hàng',zalo:'Tạo đơn Zalo',printer:'Máy in bill',demo:'Thực hành'};
let token=localStorage.getItem('shop.device');
if(!/^[a-f0-9]{64}$/.test(token||'')) {
  token=Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('');
  localStorage.setItem('shop.device',token);
}
let session;
const money=n=>n==null?'Chưa đủ dữ liệu':new Intl.NumberFormat('vi-VN').format(BigInt(n))+'đ';
async function post(path,body) {
  let response,value;
  try {
    response=await fetch('/desk-api/'+path,{method:'POST',headers:{'content-type':'application/json','x-shop-device':token},body:JSON.stringify(body)});
    value=await response.json();
  } catch {throw Error('Chưa nhận được phản hồi. Giữ nguyên nội dung để thử lại.');}
  if(response.status===401)location.reload();
  if(!response.ok)throw Object.assign(Error(value.error||'Chưa xử lý được thao tác này.'),{code:value.code});
  return value;
}
async function call(group,op,data={},requestId=crypto.randomUUID()) {
  return (await post('call',{group,op,data,requestId,room})).result;
}
function address(view,params={}) {
  const args=new URLSearchParams(Object.entries(params).filter(([,v])=>v!=null));
  return '#'+view+(args.size?'?'+args:'');
}
function live(show='',params={}) {
  const query=new URLSearchParams({phien:room,show,...params});
  location.assign('/live?'+query);
}
function go(view,params={}) {
  if(view==='stock'||view==='printer'||view==='live')return live(view);
  if(view==='zalo')return go('web',{tab:'zalo'});
  const next=address(view,params);
  if(location.hash===next)display();
  else location.hash=next;
}
function menu() {
  const staff=session.role==='staff';
  const groups=staff?[['Bán hàng',['orders','zalo']]]:[
    ['Điều hành',['report','orders','stock','finance','pay']],
    ['Kênh bán',['live','web','zalo']],['Công cụ',['printer',...(session.practice?['demo']:[])]]
  ];
  $('#menu').innerHTML=groups.map(([label,items])=>`<div class="ds-group">${label}</div>${items.map(view=>
    `<button type="button" data-view="${view}">${icon(view)}${labels[view]}</button>`).join('')}`).join('');
  $('#menu').onclick=e=>{
    const view=e.target.closest('button')?.dataset.view;
    if(view){toggle(false);go(view);}
  };
  $('.ds-brand').href='/?phien='+room;
  $('#identity').innerHTML=`<div class="ds-who">${icon('person')}<div>${staff?'Nhân viên':'Chủ shop'}<small>Máy ${esc(session.actor.split(' · ').at(-1))}</small></div></div>
    <button id="leave-device">${icon('exit')} Ngắt thiết bị</button>`;
  $('#leave-device').onclick=async()=>{
    if(confirm('Ngắt quyền quản lý trên trình duyệt này? Bạn cần cấp lại quyền để đăng nhập.')) {
      await post('session',{disconnect:true});
      localStorage.removeItem('shop.device');
      location.reload();
    }
  };
  $('#open-store').href=session.shopUrl;
  $('#open-store').innerHTML=icon('bag')+'<span>Xem cửa hàng</span>'+icon('external');
  $('#open-store').setAttribute('aria-label','Xem cửa hàng');
  $('#practice-label').hidden=!session.practice;
  $('#hamburger').innerHTML=icon('menu');
  $('#hamburger').onclick=()=>toggle(true);
  $('#veil').onclick=()=>toggle(false);
  document.addEventListener('keydown',e=>{if(e.key==='Escape')toggle(false);});
}
function toggle(show) {
  $('#workspace').classList.toggle('ds-menu-open',show);
  $('#hamburger').setAttribute('aria-expanded',String(show));
}
async function display() {
  const [key,args]=location.hash.slice(1).split('?');
  const params=Object.fromEntries(new URLSearchParams(args));
  for(const k of ['id','orderId','number','step'])if(params[k])params[k]=Number(params[k]);
  const choices=session.role==='staff'?['orders','order','web']:['report','orders','order','finance','pay','web','demo'];
  const view=choices.includes(key)?key:choices[0];
  const selected=view==='order'?'orders':view==='web'&&(params.tab==='zalo'||session.role==='staff')?'zalo':view;
  document.querySelectorAll('#menu button').forEach(el=>el.classList.toggle('active',el.dataset.view===selected));
  $('#page-title').textContent=labels[selected==='zalo'?'zalo':view];
  document.title=$('#page-title').textContent+' · Góc Shop';
  const root=document.createElement('div');
  root.className='ds-page';
  root.innerHTML='<p class="ds-muted">Đang đọc dữ liệu…</p>';
  $('#desk-content').replaceChildren(root);
  window.scrollTo(0,0);
  const api={...session,go,money,call,live,params,view,refresh:display};
  try {
    const render=view==='demo'?renderDemo:['orders','order'].includes(view)?renderOrders:
      (await import('/'+view+'/index.js')).render;
    await render(root,api);
  } catch(e) {
    root.replaceChildren();
    notice(root,e.message);
    root.append(btn('Thử lại',display));
  }
}
async function init() {
  try {
    session=await post('session',{room});
    if(!session.role) {
      const code=esc(session.code);
      $('#pair-status').innerHTML=`<p>Mã thiết bị</p><strong id="pair-code">${code}</strong>
        <p>Trong PowerShell tại thư mục dự án, chạy lệnh tương ứng với quyền cần cấp cho máy này.</p>
        <small>Chủ shop</small><code>npm.cmd run shop:allow -- ${code} owner</code>
        <small>Nhân viên xử lý đơn</small><code>npm.cmd run shop:allow -- ${code} staff</code>
        <p>Trang tự mở sau khi được cấp quyền.</p>`;
      setTimeout(init,2400);
      return;
    }
    $('#connect').hidden=true;
    $('#workspace').hidden=false;
    menu();
    window.addEventListener('hashchange',display);
    await display();
  } catch(e) {
    $('#pair-status').textContent=e.message+' ';
    $('#pair-status').append(btn('Mở lại từ đầu',()=>location.assign('/')));
  }
}
init();
