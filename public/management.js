import { $,node,button } from './ui.js';
import { money } from './rules.js';
import { overview,detailView,editForm,cancelView,paymentForm } from './managed-view.js';
import { preview } from './packing.js';
import { showBill,printCurrent } from './bill.js';
import { printerLink,orderPrints,printerSettings,reprintForm } from './printer.js';
import {liveDesk} from './desk/live.js';
import {loadQR} from './desk/deposit.js';

export function management(socket,eligible,desk) {
  const dialog=$('#management'),openButton=$('#manage-open'),scenario=$('#try-manage');
  const body=$('#manage-body'),foot=$('#manage-actions'),alertBox=$('#manage-alert'),back=$('#manage-back');
  let token,practice,order,source,view,dirty=false,busy=false,serial=0;
  let printTimer,printPanel;
  const pendingPrints=new Map();
  let state={},pending=new Map();
  function warn(message='',retry,success=false) {
    alertBox.hidden=!message;
    alertBox.classList.toggle('success',success);
    alertBox.replaceChildren(node('span',message));
    if(retry) alertBox.append(button('Thử lại',retry));
  }
  function clearPaper() {
    $('#print-sheet').replaceChildren();
    delete $('#print-sheet').dataset.bill;
    document.body.classList.remove('printing-order','print-a4');
  }
  function poll(callback,delay) {
    const epoch=serial;
    clearTimeout(printTimer);
    printTimer=setTimeout(()=>{
      if(epoch===serial && dialog.open && token) callback();
    },delay);
  }
  function reset() {
    serial++;
    clearTimeout(printTimer);
    order=source=view=printPanel=null;
    state={};pending.clear();
    dirty=busy=false;
    body.replaceChildren();foot.replaceChildren();
    dialog.removeAttribute('aria-busy');
    warn();clearPaper();
  }
  function clear() {
    token=null;
    pendingPrints.clear();
    if(!desk)openButton.hidden=scenario.hidden=true;
    if (dialog.open) dialog.close();
    reset();
  }
  function render(next,details) {
    serial++;
    clearTimeout(printTimer);
    printPanel=null;
    view=next;
    dirty=false;
    warn();clearPaper();
    back.hidden=view==='list';
    back.textContent=view==='detail'||!order?'‹ Danh sách':'Về đơn';
    body.replaceChildren();foot.replaceChildren();
    body.scrollTop=0;
    if (next==='detail') {
      detailView(api,order,source);
      printPanel=orderPrints(api,order);
      if(order.deposit&&body.querySelector('[data-qr]')){
        loadQR(body,order,desk?.call||liveDesk(socket).call,()=>sync());
      }
    }
    if (next==='printer') printerSettings(api);
    if (next==='reprint') reprintForm(api,order,details);
    if (next==='bill') showBill(api,order,practice);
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
  function page(next,details) {
    if(desk && next==='printer')return desk.go('printer');
    if (!leave()) return;
    render(next,details);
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
    printPanel=printerLink(api);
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
    if(busy) return;
    serial++;
    if (!order || message) {
      body.replaceChildren(node('p','Đang tải đơn…'));
      foot.replaceChildren();
      foot.hidden=true;
      if(message) warn(message,null,true);
    }
    const response=await request({op:'detail',roomId,customer});
    if (!response) return;
    if (!response.ok) return warn([message,response.message].filter(Boolean).join(' · '),()=>detail(roomId,customer,message));
    order=response.result;
    state.roomId=roomId;
    render('detail');
    if (message) warn(message,null,true);
  }
  async function sync() {
    if(!dialog.open||busy) return;
    if(view==='list') return list(state.roomId);
    if(view==='printer') return render('printer');
    if(!order) return;
    const {roomId,customer,version,draftVersion}=order;
    const res=await request({op:'detail',roomId,customer});
    if(!res) return;
    if(!res.ok) return warn(res.message,sync);
    if (res.result.version!==version || res.result.draftVersion!==draftVersion) {
      clearPaper();
      if(view==='bill') {
        body.replaceChildren();
        foot.replaceChildren();
      }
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
  async function exclusive(run) {
    if(busy || !dialog.open) return;
    const epoch=serial;
    busy=true;
    dialog.setAttribute('aria-busy','true');
    try { return await run(); }
    finally {
      if(epoch===serial) {
        busy=false;
        dialog.removeAttribute('aria-busy');
      }
    }
  }
  function printBill(target) {
    return exclusive(async()=>{
      try {
        if(await printCurrent(api,target,practice)) warn('Đã mở hộp thoại in. Kiểm tra giấy trước khi in thêm.',null,true);
      } catch {
        warn('Không mở được hộp thoại in. Đơn đã được lưu. Chọn In bill để thử lại.');
      }
    });
  }
  function observed(job) {
    for(const [signature,id] of pendingPrints) if(job?.requestId===id) pendingPrints.delete(signature);
  }
  // Thử lại cùng mã khi mất phản hồi, kể cả sau khi mở lại cửa sổ quản lý.
  function printAction(data) {
    return exclusive(async()=>{
      const {op,roomId,customer}=data;
      if(!['printerTest','reprint'].includes(op)) return request(data);
      const signature=JSON.stringify(data);
      const id=pendingPrints.get(signature)??crypto.randomUUID();
      pendingPrints.set(signature,id);
      const reply=await request({...data,action:{...data.action,id}});
      if(!reply) return;
      if(['DB','OFFLINE'].includes(reply.code)) {
        const check=await request(op==='printerTest'?{op:'printer'}:{op:'prints',roomId,customer});
        if(!check) return;
        const jobs=check.result?.jobs??[check.result?.test];
        const found=jobs.find(j=>j?.requestId===id);
        if(!found) return reply;
        observed(found);
        return {ok:true,result:found};
      }
      pendingPrints.delete(signature);
      return reply;
    });
  }
  async function save(op,data,message) {
    if (busy||!order) return;
    const {roomId,customer,version,draftVersion}=order;
    const signature=JSON.stringify([roomId,customer,op,data,version,draftVersion]);
    const id=pending.get(signature)??crypto.randomUUID();
    pending.set(signature,id);
    const action={id,op,data,version,draftVersion};
    warn('Đang lưu…');
    const reply=await exclusive(async()=>{
      const answer=await request({op:'write',roomId,customer,action});
      if(op==='confirm' && ['DB','OFFLINE'].includes(answer?.code)) {
        const latest=await request({op:'detail',roomId,customer});
        if(!latest) return;
        if(latest.ok && latest.result.status==='confirmed') {
          return latest.result.history.some(row=>row.confirmationId===id)?latest:{code:'STALE'};
        }
      }
      return answer;
    });
    if(!reply) return;
    if(reply.code!=='DB' && reply.code!=='OFFLINE') pending.delete(signature);
    if(reply.ok) {
      if (op==='add') source=null;
      dirty=false;
      if (op==='confirm') message='Đã xác nhận '+reply.result.code;
      return detail(roomId,customer,message||'Đã lưu thay đổi');
    }
    if (reply.code==='CASH_REPEAT') {
      if (confirm(reply.message)) return save(op,{...data,allowRepeat:true});
      return warn('Chưa ghi khoản tiền mặt. Kiểm tra lại các lần đã ghi.');
    }
    if (['DRAFT_CHANGED','STALE','KEY_CONFLICT'].includes(reply.code)) return sync();
    warn(reply.message,['DB','OFFLINE'].includes(reply.code)?()=>save(op,data,message):null);
  }
  const api={body,foot,request,page,list,detail,save,warn,dirty:()=>dirty,clearPaper,go:desk?.go,
    autoPrint:()=>printPanel?.direct?.(),printBill,printAction,poll,observed};
  body.addEventListener('input',()=>{if(!['list','preview','bill','printer'].includes(view)) dirty=true;});
  back.onclick=()=>{
    if(!leave()) return;
    if(view==='detail' || !order) list(state.roomId);
    else if(['printer','bill','reprint'].includes(view)) detail(order.roomId,order.customer);
    else render('detail');
  };
  $('#manage-close').onclick=()=>{
    if(desk)return desk.go('order',desk.params);
    if(leave())dialog.close();
  };
  dialog.oncancel=e=>{if (!leave()) e.preventDefault();};
  dialog.onclose=()=>{if(!dialog.open) reset();};
  function show() {
    if(!dialog.open)desk?dialog.show():dialog.showModal();
  }
  function open(roomId,customer,chat) {
    if(!token) return;
    pending.clear();
    show();
    source=chat;
    if(customer) detail(roomId,customer);
    else list(roomId);
  }
  if(!desk)openButton.onclick=()=>open();
  if(!desk)scenario.onclick=async()=>{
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
    if(!desk){
      scenario.hidden=!practice;
      openButton.hidden=false;
      openButton.disabled=scenario.disabled=false;
    }
    const acceptance=desk?.acceptance||document.body.classList.contains('acceptance');
    $('#manage-mode').textContent=practice?'THỰC HÀNH':acceptance?'NGHIỆM THU':'Tại shop';
    dialog.removeAttribute('data-offline');
    if(dialog.open) sync();
  });
  socket.on('manager:printer',()=>{
    if(!token || !dialog.open) return;
    // Không dựng lại đơn vì người bán có thể đang nhập liên hệ.
    if(view==='list' || view==='detail') printPanel?.refresh();
    else if(view==='printer') warn('Cài đặt máy in đã đổi ở tab khác. Bấm Làm mới để kiểm tra.');
    else if(view==='reprint') warn('Cài đặt máy in đã đổi ở tab khác. Chọn Về đơn để kiểm tra trước khi in lại.');
  });
  socket.on('manager:change',packet=>{
    if (!token || !dialog.open || busy || view==='printer') return;
    if (view==='list'||(order && (!packet.customer || (order.customer===packet.customer && order.roomId===packet.roomId)))) sync();
  });
  socket.on('disconnect',()=>{
    clearTimeout(printTimer);
    serial++;token=null;busy=false;
    if(!desk)openButton.disabled=scenario.disabled=true;
    clearPaper();
    dialog.setAttribute('data-offline','');
    dialog.removeAttribute('aria-busy');
    if(dialog.open) warn('Mất kết nối. Đang giữ nội dung chưa lưu và chờ nối lại.');
  });
  if(!desk)window.addEventListener('pagehide',clear);
  return {open,clear,leave,unsaved:()=>busy||dirty,printer(){
    if(!token)return;
    show();
    render('printer');
  }};
}
