import {$,button,node,input,field} from './ui.js';
import {money} from './rules.js';
import {stockDesk} from './stock-desk.js';

let activeOrder,write;
// Cùng giao thức và mã chống lặp cho kho ở quản lý và trong phiên LIVE.
export function stockChannel(socket) {
  let token;
  const pending=new Map();
  async function send(op,fields={}) {
    const session=token;
    if(!token||!socket.connected)throw Error('Đang mất kết nối. Chờ nối lại để kiểm tra.');
    let reply;
    try {reply=await socket.timeout(12000).emitWithAck('stock:request',{token,op,...fields});}
    catch {throw Error('Chưa nhận phản hồi. Giữ nguyên phiếu và thử lại để đối chiếu.');}
    if(!session||session!==token)throw Error('Quyền quản lý kho đã thay đổi.');
    if(!reply?.ok) throw Object.assign(Error(reply?.message||'Không thể đọc kho.'),{code:reply?.code});
    return reply.result;
  }
  async function save(op,data) {
    const signature=JSON.stringify([op,data]);
    const id=pending.get(signature)??crypto.randomUUID();
    pending.set(signature,id);
    try {
      const result=await send('write',{action:{id,op,data}});
      pending.delete(signature);
      return result;
    } catch(e) {
      if(e.code && !['DB','OFFLINE'].includes(e.code)) pending.delete(signature);
      throw e;
    }
  }
  socket.on('manager:access',data=>{
    token=data.inventory?data.token:null;
    if(token)write=save;
  });
  socket.on('disconnect',()=>{token=null;});
  socket.on('stock:change',({updates,refresh,orderId})=>{
    if(token && activeOrder?.element.isConnected)activeOrder.refresh(updates,refresh,orderId);
  });
  return {send,read:()=>send('read'),write:save,check:()=>send('check'),history:sku=>send('history',{sku}),
    preview:data=>send('preview',{data}),enabled:()=>!!token,
    clear(){
      if(write===save)write=null;
      token=activeOrder=null;
      pending.clear();
    }};
}
export function attachStock(socket,update) {
  const channel=stockChannel(socket);
  const desk=stockDesk(channel);
  const open=button('Kho hàng',()=>desk.open(),'small');
  open.id='stock-open';
  open.setAttribute('aria-haspopup','dialog');
  $('#manage-open').before(open);
  const trial=button('Thử quản lý kho',async()=>{
    trial.disabled=true;
    try {location.search='?phien='+(await channel.send('trial')).roomId;}
    catch(e){alert(e.message);trial.disabled=false;}
  });
  trial.id='try-stock';
  $('#try-manage').before(trial);
  function clear() {
    open.hidden=trial.hidden=true;
    channel.clear();
    desk.clear();
  }
  clear();
  socket.on('manager:access',data=>{
    if(!channel.enabled())return clear();
    open.hidden=false;
    trial.hidden=!data.practice;
  });
  socket.on('stock:change',({updates})=>{
    if(!channel.enabled()) return;
    desk.changed();
    if(updates.length)update(updates);
  });
  socket.on('disconnect',clear);
  window.addEventListener('pagehide',clear);
  $('#connect-form').addEventListener('submit',()=>{if(!$('#sale').checked)clear();});
}

export function watchStock(element,refresh) {
  activeOrder={element,refresh};
}
const labels={ship:'Bàn giao hãng',deliver:'Giao thành công',fail:'Giao thất bại',return:'Khách trả hàng',
  receive:'Nhận hàng hoàn',inspect:'Kiểm hàng hoàn',rehold:'Giữ lại hàng'};
const desc={held:'Đang giữ hàng',released:'Hết hạn · Cần giữ lại',shipped:'Đã bàn giao',closed:'Đã đối chiếu trước mốc kho',cancelled:'Đã nhả hàng'};
export const locked=o=>['shipped','released','closed'].includes(o.stock?.state);
export const availability=v=>!v?.inventory?'':v.available==null?'Chưa kiểm':v.available?'Còn '+v.available:'Hết hàng';

export function orderPanel(api,o) {
  const panel=node('section','','manage-panel stock-order');
  const s=o.stock;
  const title=node('h3',!o.inventory?'Chưa khởi tạo kho':s?desc[s.state]:'Khả dụng khi xác nhận');
  panel.append(title);
  if(o.unheldPayment) {
    const alert=node('p','Đã nhận '+money(o.net)+' nhưng chưa giữ hàng. Kiểm tra tồn và giữ lại trước khi giao. Nếu hết hàng, liên hệ khách để xử lý.','stock-warning');
    alert.setAttribute('role','alert');
    panel.append(alert);
  }
  for(const issue of o.variantIssues??[])panel.append(node('p',issue,'stock-low'));
  const info=node('div','','stock-needed');
  function totals() {
    const counts=new Map();
    for(const l of o.lines) if(l.sku)counts.set(l.sku,(counts.get(l.sku)??0)+l.quantity);
    info.replaceChildren();
    for (const [sku,n] of counts) {
      const v=o.catalog.find(v=>v.sku===sku);
      const held=s?.holds.find(h=>h.sku===sku)?.quantity??0;
      const free=v?.available;
      const short=free==null?null:Math.max(0,n-held-free);
      const line=node('div','','stock-need');
      line.append(node('strong',sku),node('span','Cần '+n+(held?' · Đã giữ '+held:'')),
        node('b',free==null?'Chưa kiểm':(short?'Thiếu '+short+' · ':'')+'Khả dụng '+free,free==null||short?'stock-low':'stock-ok'));
      info.append(line);
    }
  }
  const updateOrder=()=>api.detail(o.roomId,o.customer);
  const reload=button('Cập nhật kho',()=>{if(!api.dirty()||confirm('Tải lại sẽ bỏ nội dung chưa lưu. Tiếp tục?'))updateOrder();});
  reload.hidden=true;
  panel.append(reload);
  activeOrder={element:panel,refresh(updates,refresh,id) {
    if(!api.dirty() && (refresh || id===o.id || s?.state==='held' && s.expiresAt))return updateOrder();
    if(refresh || id===o.id || s?.expiresAt) reload.hidden=false;
    for(const u of updates) {
      const v=o.catalog.find(v=>v.sku===u.sku);
      if(v && u.stockVersion>=v.stockVersion)Object.assign(v,u);
    }
    totals();
  }};
  if(!o.inventory)return panel;
  if(!s || ['held','released'].includes(s.state)) {totals();panel.append(info);}
  if(!s) return panel;
  if(s.expiresAt) panel.append(node('p','Hạn giữ · '+new Date(s.expiresAt).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})+
    (s.overdue && o.net?' · Đã cọc, cần người bán xử lý':'')));
  const editor=node('div','','ship-editor');
  editor.hidden=true;
  function begin(action,p=null,max=0) {
    const source=input('text','', 'ship-source');
    source.maxLength=100;
    if(action==='ship' && o.shipment)source.value=o.shipment.tracking;
    source.placeholder=action==='ship'?'Mã bàn giao hoặc vận đơn':'Mã sự kiện hoặc biên bản';
    const why=input('text','','ship-reason');
    why.maxLength=240;
    const qty=input('number',max,'ship-quantity');
    qty.max=max;
    const good=input('number',0,'ship-good'),bad=input('number',0,'ship-bad');
    good.min=bad.min=0;
    good.max=bad.max=max;
    const fields=node('div','','manage-grid');
    if(action!=='rehold')fields.append(field('Mã chứng từ duy nhất',source),field('Ghi chú',why));
    if(action==='inspect')fields.append(field('Đạt',good),field('Lỗi',bad));
    else if(p)fields.append(field('Số lượng · Tối đa '+max,qty));
    const submit=button('Xác nhận '+labels[action].toLowerCase(),async()=>{
      const data={action,orderId:o.id,orderVersion:o.version,version:s.version,source:source.value.trim(),reason:why.value.trim()};
      if(p) {
        data.id=p.id;
        data.quantity=+qty.value;
        if(action==='inspect')Object.assign(data,{good:+good.value,bad:+bad.value,quantity:+good.value+ +bad.value});
        if(data.quantity<1||data.quantity>max)return api.warn('Kiểm tra số lượng còn được xử lý.');
      }
      if(!data.source && action!=='rehold'){source.focus();return api.warn('Nhập mã chứng từ để tránh ghi trùng.');}
      if(!confirm(labels[action]+' · '+o.code+(p?' · '+p.sku+' × '+data.quantity:'')+'?'))return;
      submit.disabled=true;
      try {
        await write('delivery',data);
        if(panel.isConnected)await api.detail(o.roomId,o.customer,'Đã cập nhật kho · '+labels[action]);
      } catch(e) {
        if(panel.isConnected){api.warn(e.message);reload.hidden=false;submit.disabled=false;}
      }
    },'small accent stock-execute');
    editor.hidden=false;
    editor.replaceChildren(node('strong',labels[action]+' · '+(p?p.sku+' · dòng '+p.position:o.code)),fields,
      node('small',action==='ship'?'Bàn giao toàn đơn sẽ xuất kho và khóa dòng hàng.':'Chỉ ghi chuyển động hàng, không ghi thanh toán.'),
      submit,button('Đóng',()=>{editor.hidden=true;}));
    editor.scrollIntoView({block:'nearest'});
    if(action!=='rehold')source.focus({preventScroll:true});
  }
  const task=(action,p,max)=>button(labels[action],()=>begin(action,p,max),'small ship-'+action);
  if(o.shipment)panel.append(node('p',o.shipment.carrier+' · '+o.shipment.tracking+' · Thu hộ '+money(Number(o.shipment.amount))));
  if(s.state==='released')panel.append(task('rehold'));
  if(s.state==='held' && o.stage==='ready')panel.append(task('ship'));
  if(s.state==='shipped') {
    panel.append(node('p','Chứng từ · '+s.dispatch));
    if(s.parcels.some(p=>p.transit))panel.append(task('deliver'),task('fail'));
    for(const p of s.parcels) {
      const line=node('div','','shipment-line');
      line.append(node('strong',p.sku+' · Dòng '+p.position+' × '+p.quantity),
        node('span','Vốn xuất '+(p.cost===null?'chưa rõ':money(p.cost))),
        node('p','Đang giao '+p.transit+' · Đã giao '+p.delivered+' · Đang hoàn '+p.returning+' · Chờ kiểm '+p.pending+' · Đạt '+p.passed+' · Lỗi '+p.bad));
      if(p.transit)line.append(button('Hoàn một phần',()=>begin('fail',p,p.transit)));
      if(p.delivered)line.append(task('return',p,p.delivered));
      if(p.returning)line.append(task('receive',p,p.returning));
      if(p.pending)line.append(task('inspect',p,p.pending));
      panel.append(line);
    }
  }
  panel.append(editor);
  return panel;
}
