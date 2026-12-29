import {esc,btn,date,icon} from './ui.js';

const field=(label,name,{type='text',complete='off',min=1,max=60}={})=>`<label>${label}
  <input required autocomplete="${complete}" type="${type}" name="${name}" minlength="${min}" maxlength="${max}"></label>`;
const password=(label,name,signup=false)=>field(label,name,{type:'password',complete:signup?'new-password':'current-password',max:256,min:signup?12:1});
const role=kind=>kind==='owner'?'Chủ shop':'Nhân viên';
const roles=kind=>`<label>Quyền<select name="kind"><option value="staff">Nhân viên</option>
  <option value="owner" ${kind==='owner'?'selected':''}>Chủ shop</option></select></label>`;
const user=field('Tên đăng nhập','username',{complete:'username',min:3,max:40});
const secret=password('Mật khẩu hiện tại của bạn','current');
const next=password('Mật khẩu mới · Ít nhất 12 ký tự','password',true);
function form(body,submit,run) {
  const f=document.createElement('form');
  f.className='ac-form';
  f.innerHTML=body+'<p role="alert" hidden></p><button class="ds-btn ds-primary">'+submit+'</button>';
  f.onsubmit=async event=>{
    event.preventDefault();
    if(f.querySelector('button').disabled)return;
    const error=f.querySelector('[role=alert]');
    error.hidden=true;
    const data=Object.fromEntries(new FormData(f));
    f.querySelector('button').disabled=true;
    try{await run(data);}
    catch(e){error.hidden=false;error.textContent=e.message;}
    finally{f.querySelector('button').disabled=false;}
  };
  return f;
}
export function login(root,session,post,brand) {
  document.title='Đăng nhập · '+brand;
  root.classList.add('ac-login');
  root.innerHTML=`<div class="ac-brand"><img src="/desk/logo.svg" width="42" height="42" alt="">${esc(brand)}</div>
    <span class="ds-tag">${session.acceptance?'Nghiệm thu · Dữ liệu giả':'Bán hàng'}</span>
    <h1>Đăng nhập quản lý</h1>
    <p>${session.acceptance?'Dùng tài khoản thử trên máy này. Đơn, tiền và máy in đều được mô phỏng.':'Dùng tài khoản do chủ shop cấp cho bạn.'}</p>`;
  root.append(form(user+password('Mật khẩu','password'),'Đăng nhập',async data=>{
    await post('login',data);location.reload();
  }));
  root.querySelector('input').focus();
}

function card(root,title,lead='') {
  const section=document.createElement('section');
  section.className='ds-card ac-card';
  section.innerHTML='<h2>'+title+'</h2>'+(lead?'<p>'+lead+'</p>':'');
  root.append(section);
  return section;
}
function fold(root,title,content) {
  const block=document.createElement('details');
  block.innerHTML='<summary>'+title+'</summary>';
  block.append(content);
  root.append(block);
}
export async function accounts(root,api){
  const {current,people,sessions,history}=await api.account('list');
  root.replaceChildren();
  const owner=api.role==='owner';
  const run=op=>async data=>{
    if(op==='access')data.locked=data.locked==='on';
    const result=await api.account(op,data);
    if(result.logout)location.replace('/');
    else await api.refresh();
  };
  const identity=card(root,'Tài khoản của bạn',esc(api.displayName)+' · '+esc(api.actor)+' · '+role(api.role));
  fold(identity,'Đổi mật khẩu và đăng xuất mọi phiên',form(secret+next,'Đổi mật khẩu',run('password')));
  if(owner) {
    const team=card(root,'Người dùng trong shop','Khi đổi quyền, đặt lại mật khẩu hoặc khóa, mọi phiên của người đó sẽ đóng.');
    for(const person of people){
      const title=esc(person.name)+' · '+esc(person.username)+' · '+role(person.role)+(person.locked?' · Đã khóa':'');
      if(person.username===api.actor)continue;
      const group=document.createElement('div');
      group.append(form(roles(person.role)+`<label class="ac-tick"><input type="checkbox" name="locked" ${person.locked?'checked':''}>Khóa tài khoản</label>`+secret,
        'Cập nhật quyền',data=>run('access')({...data,username:person.username})));
      if(person.role==='staff')fold(group,'Đặt lại mật khẩu nhân viên',
        form(secret+next,'Đặt lại mật khẩu',data=>run('reset')({...data,username:person.username})));
      fold(team,title,group);
    }
    fold(team,'Thêm người dùng',form(field('Tên hiển thị','name')+user+roles('staff')+secret+next,'Tạo tài khoản',run('add')));
  }
  const devices=card(root,'Phiên đang mở','Quá 60 phút không thao tác hoặc sau 12 giờ, bạn cần đăng nhập lại.');
  for(const row of sessions){
    const item=document.createElement('div');item.className='ac-row';
    item.innerHTML='<div><b>'+esc(row.username)+(current===row.id?' · Máy này':'')+'</b><small>Đăng nhập '+date(row.started)+' · Hoạt động '+date(row.seen)+'</small></div>';
    item.append(btn(current===row.id?'Đăng xuất':'Thu hồi',async()=>{
      try{await run('revoke')({id:row.id});}catch(e){item.append(e.message);}
    }));
    devices.append(item);
  }
  if(owner) {
    const log=card(root,'Nhật ký gần đây');
    const labels={'login':'Đăng nhập','account.logout':'Đăng xuất','account.revoke':'Thu hồi phiên','owner.create':'Tạo chủ shop',
      'owner.reset':'Phục hồi chủ shop','account.access':'Cập nhật quyền','account.password':'Đổi mật khẩu','account.reset':'Đặt lại mật khẩu',
      'account.add':'Thêm người dùng','orders.write':'Cập nhật đơn','orders.staff':'Nhân viên xử lý đơn','web.zalo':'Đơn Zalo','web.save':'Cập nhật cửa hàng',
      'pay.settle':'Nhận COD','pay.manual':'Chuyển khoản','pay.shipment':'Vận đơn','pay.qr':'Cấp QR','pay.reconcile':'Tra cứu thanh toán',
      'pay.additional':'Chuyển thêm','pay.reviewReceipt':'Xác minh khoản chuyển','pay.continueOrder':'Tiếp tục đơn','pay.resolve':'Kiểm tra giao dịch',
      'finance.open':'Kiểm kê vốn','finance.count':'Chốt ngày','finance.entry':'Ghi sổ','manager.confirm':'Xác nhận đơn','live.save':'Chốt nháp'};
    log.insertAdjacentHTML('beforeend',history.map(h=>`<div class="ac-row"><div>${esc(labels[h.action]??h.action)} · ${esc(h.actor)}<small>${date(h.at)} · ${esc(h.object)}</small></div>
      <span>${h.outcome==='ok'?'Đã ghi':'Từ chối'}</span></div>`).join(''));
  }
}
export async function diagnose(root,api){
  const {shop,items}=await api.call('operations','status');
  root.replaceChildren();
  const panel=card(root,'Tình trạng vận hành','@'+esc(shop)+' · '+(api.acceptance?'Nghiệm thu trên máy':'Bán hàng'));
  for(const item of items){
    panel.insertAdjacentHTML('beforeend',`<div class="ac-row"><div><b>${esc(item.title)}</b>
      <small>${esc(item.note)}</small></div><span class="ac-state ${item.ok?'ok':''}">${item.ok?icon('check')+' Sẵn sàng':'Kiểm tra'}</span></div>`);
  }
  panel.append(btn('Kiểm tra lại',api.refresh));
  const issue=card(root,'Sau khi mất mạng','Khi máy ngủ, tắt hoặc mất mạng, khách có thể không đặt được và ngân hàng có thể báo tiền trễ. Mở lại ứng dụng, xem đơn gần nhất, kiểm tra hàng đợi in và đối chiếu giao dịch trước khi thao tác lại.');
  issue.append(btn('Xem đơn hàng',()=>api.go('orders')),btn('Kiểm tra máy in',()=>api.go('printer')),btn('Đối chiếu tiền',()=>api.go('pay')));
}
