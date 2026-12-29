import {io} from '/socket-client.js';
import {stockChannel} from '/stock.js';
import {stockDesk} from '/stock-desk.js';
import {management} from '/management.js';
import {btn} from './ui.js';

// Dùng quyền của phiên quản lý hiện tại. Không khởi động hoặc tham gia phòng LIVE.
export function mount(root,api,order){
  const auth=api.practice?{room:api.room,device:localStorage.getItem('shop.device')}:{csrf:api.csrf};
  const socket=io({transports:['websocket'],autoConnect:false,forceNew:true,auth});
  const channel=stockChannel(socket);
  const note=document.createElement('p');
  note.className='ds-muted';
  note.setAttribute('role','status');
  note.textContent='Đang kết nối quản lý…';
  root.replaceChildren(note);
  const stock=api.view==='stock';
  let panel,opened=false;
  if(stock){
    panel=stockDesk(channel,root,api);
    socket.on('stock:change',()=>{if(channel.enabled())panel.changed();});
  }else{
    root.append(document.querySelector('#order-tools').content.cloneNode(true));
    if(!order)root.querySelector('.manage-head').hidden=true;
    panel=management(socket,()=>root.isConnected,api);
  }
  function offline(message){
    note.hidden=false;
    note.className='ds-error';
    note.textContent=message+' ';
    note.append(btn('Kết nối lại',()=>socket.connect()));
  }
  socket.on('manager:access',access=>{
    if(!root.isConnected)return;
    if(!access.token || (stock && !access.inventory)){
      panel.clear();
      opened=false;
      return offline('Chưa có quyền quản lý.');
    }
    note.hidden=true;
    if(stock)panel.open();
    else if(!opened){
      if(order)panel.open(order.roomId,order.customer);
      else panel.printer();
    }
    opened=true;
  });
  socket.on('connect_error',()=>offline('Không kết nối được. Kiểm tra mạng và quyền chủ shop.'));
  socket.on('disconnect',reason=>{
    if(reason==='io server disconnect'){
      panel.clear();
      location.replace('/');
    }else if(reason!=='io client disconnect')offline('Mất kết nối. Đang chờ kết nối lại.');
  });
  const guard=e=>{
    if(panel.unsaved()){e.preventDefault();e.returnValue='';}
  };
  const hide=()=>socket.disconnect();
  const show=e=>{if(e.persisted)socket.connect();};
  window.addEventListener('beforeunload',guard);
  window.addEventListener('pagehide',hide);
  window.addEventListener('pageshow',show);
  socket.connect();
  return {
    leave:panel.leave,
    dispose(){
      window.removeEventListener('beforeunload',guard);
      window.removeEventListener('pagehide',hide);
      window.removeEventListener('pageshow',show);
      socket.off();
      socket.disconnect();
      channel.clear();
      panel.clear();
    }
  };
}
