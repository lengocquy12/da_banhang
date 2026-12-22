import { $,node,button } from './ui.js';
import { money } from './rules.js';
import { overview,detailView,editForm,cancelView,paymentForm } from './managed-view.js';
import { preview } from './packing.js';

export function management(socket,eligible) {
  const dialog=$('#management'),openButton=$('#manage-open'),scenario=$('#try-manage');
  const body=$('#manage-body'),foot=$('#manage-actions'),alertBox=$('#manage-alert'),back=$('#manage-back');
  let token,practice,order,source,view,dirty=false,busy=false,serial=0;
  let state={},pending=new Map();
  function warn(message='',retry,success=false) {
    alertBox.hidden=!message;
    alertBox.classList.toggle('success',success);
    alertBox.replaceChildren(node('span',message));
    if(retry) alertBox.append(button('Thử lại',retry));
  }
  function clearPaper() {
    $('#print-sheet').replaceChildren();
    document.body.classList.remove('printing-order','print-a4');
  }
  function reset() {
    serial++;
    order=source=view=null;
    state={};pending.clear();
    dirty=busy=false;
    body.replaceChildren();foot.replaceChildren();
    dialog.removeAttribute('aria-busy');
    warn();clearPaper();
  }
  function clear() {
    token=null;
    openButton.hidden=scenario.hidden=true;
    if (dialog.open) dialog.close();
    reset();
  }
  function render(next) {
    serial++;
    view=next;
    dirty=false;
    warn();clearPaper();
    back.hidden=view==='list';
    back.textContent=view==='detail'?'‹ Danh sách':'Về đơn';
    body.replaceChildren();foot.replaceChildren();
    body.scrollTop=0;
    if (next==='detail') detailView(api,order,source);
    if (next==='edit'||next==='add') editForm(api,order,next==='add'?source:null);
    if (next==='receive'||next==='refund') paymentForm(api,order,next==='refund');
    if (next==='cancel') cancelView(api,order);
    if (next==='preview') preview(api,order,practice);
    if(order && ['detail','receive','refund','cancel'].includes(next)) {
      const summary=order.status==='draft'?'Ước tính '+money(order.total):
        (order.refund?'Cần hoàn '+money(order.refund):'Còn thu '+money(order.due));
      foot.prepend(node('strong',summary,'footer-balance'));
    }
    foot.hidden=!foot.childElementCount;
  }
  function leave() {
    return !busy && (!dirty || confirm('Rời phiếu và bỏ các thay đổi chưa lưu?'));
  }
  function page(next) {
    if (!leave()) return;
    render(next);
  }
  async function request(data) {
    const epoch=serial,permission=token;
    if (!token||!socket.connected) return {code:'OFFLINE',message:'Mất kết nối. Hãy thử lại khi web kết nối.'};
    try {
      const result=await socket.timeout(12000).emitWithAck('manager:request',{token,...data});
      if (permission!==token || epoch!==serial || !dialog.open) return;
      return result;
    } catch {
      if (epoch===serial) return {code:'OFFLINE',message:'Chưa nhận phản hồi. Thử lại cùng thao tác để đối chiếu.'};
    }
  }
  async function list(roomId) {
    order=source=null;
    render('list');
    if(roomId) state.roomId=roomId;
    body.append(node('p','Đang tải danh sách…'));
    const reply=await request({op:'rooms'});
    if (!reply) return;
    body.replaceChildren();
    if (!reply.ok) return warn(reply.message,()=>list(roomId));
    overview(api,reply.result,state);
  }
  function compare(latest) {
    warn('Đơn đã thay đổi ở tab khác. Nội dung đang nhập được giữ lại.');
    if (latest) alertBox.append(node('span','Bản mới · '+latest.items+' món · '+money(latest.total)+
      ' · Còn thu '+money(latest.due)+' · Cần hoàn '+money(latest.refund)));
    const show=button('Đối chiếu',()=>{
      const box=node('div','','comparison');
      for (const l of latest.lines) box.append(node('p',l.name+' × '+l.quantity+' · '+money(l.price)));
      if (latest.stale) for(const l of latest.draftLines) box.append(node('p','Nháp mới · '+l.name+' × '+l.quantity));
      if (view==='detail') for(const value of Object.values(latest.contact)) box.append(node('p',value));
      alertBox.append(box);show.remove();
    });
    if (latest) alertBox.append(show);
    alertBox.append(button('Tải lại đơn',()=>{if(leave()) detail(order.roomId,order.customer);}));
  }
  async function detail(roomId,customer,message) {
    serial++;
    if (!order) body.replaceChildren(node('p','Đang tải đơn…'));
    const response=await request({op:'detail',roomId,customer});
    if (!response) return;
    if (!response.ok) return warn(response.message,()=>detail(roomId,customer,message));
    order=response.result;
    state.roomId=roomId;
    render('detail');
    if (message) warn(message,null,true);
  }
  async function sync() {
    if(!dialog.open||busy) return;
    if(view==='list') return list(state.roomId);
    if(!order) return;
    const {roomId,customer,version,draftVersion}=order;
    const res=await request({op:'detail',roomId,customer});
    if(!res) return;
    if(!res.ok) return warn(res.message,sync);
    if (res.result.version!==version || res.result.draftVersion!==draftVersion) {
      clearPaper();
      if(!dirty && view==='detail') {
        order=res.result;
        render('detail');
        warn('Đơn đã thay đổi ở tab khác. Đã cập nhật từ máy chủ.',null,true);
      } else compare(res.result);
    } else if (!dirty && view==='detail') {
      order=res.result;
      render('detail');
    } else warn('Đã kết nối lại. Kiểm tra phiếu trước khi tiếp tục.',null,true);
  }
  async function save(op,data,message) {
    if (busy||!order) return;
    const {roomId,customer,version,draftVersion}=order;
    const signature=JSON.stringify([roomId,customer,op,data,version,draftVersion]);
    const id=pending.get(signature)??crypto.randomUUID();
    pending.set(signature,id);
    const action={id,op,data,version,draftVersion};
    busy=true;
    dialog.setAttribute('aria-busy','true');
    warn('Đang lưu…');
    const reply=await request({op:'write',roomId,customer,action});
    busy=false;
    dialog.removeAttribute('aria-busy');
    if(!reply) return;
    if(reply.code!=='DB' && reply.code!=='OFFLINE') pending.delete(signature);
    if(reply.ok) {
      if (op==='add') source=null;
      dirty=false;
      return detail(roomId,customer,message||'Đã lưu thay đổi');
    }
    if (reply.code==='CASH_REPEAT') {
      if (confirm(reply.message)) return save(op,{...data,allowRepeat:true});
      return warn('Chưa ghi khoản tiền mặt. Kiểm tra lại các lần đã ghi.');
    }
    if (['DRAFT_CHANGED','STALE','KEY_CONFLICT'].includes(reply.code)) return sync();
    warn(reply.message,['DB','OFFLINE'].includes(reply.code)?()=>save(op,data,message):null);
  }
  const api={body,foot,request,page,list,detail,save,warn,dirty:()=>dirty,clearPaper};
  body.addEventListener('input',()=>{if(!['list','preview'].includes(view)) dirty=true;});
  back.onclick=()=>{
    if(!leave()) return;
    if(view==='detail') list(order.roomId);
    else render('detail');
  };
  $('#manage-close').onclick=()=>{if(leave()) dialog.close();};
  dialog.oncancel=e=>{if (!leave()) e.preventDefault();};
  dialog.onclose=()=>{if(!dialog.open) reset();};
  function open(roomId,customer,chat) {
    if(!token) return;
    pending.clear();
    if(!dialog.open) dialog.showModal();
    source=chat;
    if(customer) detail(roomId,customer);
    else list(roomId);
  }
  openButton.onclick=()=>open();
  scenario.onclick=async()=>{
    if (!practice || !token || scenario.disabled) return;
    scenario.disabled=true;
    try {
      const res=await socket.timeout(12000).emitWithAck('manager:request',{op:'scenario',token});
      if(res.ok) location.search='?phien='+res.result.roomId;
      else window.alert(res.message);
    } catch {window.alert('Chưa nhận phản hồi. Kiểm tra Phiên đã lưu trước khi tạo lại.');}
    finally {scenario.disabled=false;}
  };
  socket.on('manager:access',data=>{
    if(!data.token || !eligible()) return clear();
    token=data.token;
    practice=data.practice;
    scenario.hidden=!practice;
    openButton.hidden=false;
    openButton.disabled=scenario.disabled=false;
    $('#manage-mode').textContent=practice?'THỰC HÀNH':'Tại shop';
    dialog.removeAttribute('data-offline');
    if(dialog.open) sync();
  });
  socket.on('manager:change',packet=>{
    if (!token || !dialog.open || busy) return;
    if (view==='list'||(order?.customer===packet.customer && order.roomId===packet.roomId)) sync();
  });
  socket.on('disconnect',()=>{
    serial++;token=null;busy=false;
    openButton.disabled=scenario.disabled=true;
    clearPaper();
    dialog.setAttribute('data-offline','');
    dialog.removeAttribute('aria-busy');
    if(dialog.open) warn('Mất kết nối. Đang giữ nội dung chưa lưu và chờ nối lại.');
  });
  window.addEventListener('pagehide',clear);
  return {open,clear};
}
