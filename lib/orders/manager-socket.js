import {printerOps} from '../print/service.js';
import { randomUUID } from 'node:crypto';
import { preciseId } from '../chat.js';
const validScope=id=>['web','zalo','manual'].includes(id)||preciseId(id);

export function managerSocket(socket,{io,store,channel,practice,denied,safeError,changed,binding}) {
  let token;
  const group='manager:'+channel;
  const canAdd=(current,roomId)=>!!current && current.context.channel===channel &&
    current.context.roomId===roomId && !current.room.closed;
  const inventory='inventory:'+channel;
  function grant(allowed) {
    socket.leave(inventory);
    socket.leave(group);
    token=allowed && channel && store?.managedRooms ? randomUUID():null;
    if(token && store.stockWrite) socket.join(inventory);
    const deskHome=practice && channel==='shop_tap' && socket.handshake?.auth?.device;
    socket.emit('manager:access',{token,practice:!!practice,inventory:!!token && !!store?.stockWrite,
      ...(deskHome?{deskRoom:'101'}:{})});
  }
  function notify(roomId,customer,version) {
    io.to(group).emit('manager:change',{roomId,customer,version});
  }
  socket.on('stock:request',async(r,ack)=>{
    if(typeof ack!=='function')return;
    if(!token || !store?.stockWrite || r?.token!==token || Object.keys(r).some(k=>!['op','token','action','sku','data'].includes(k)))return ack(denied);
    const valid=()=>socket.connected && token===r.token;
    try {
      let result;
      if(r.op==='trial' && practice) result=await practice.stockScenario();
      else if(r.op==='preview') result=await store.stockPreview(channel,r.data);
      else if(r.op==='history') result=await store.stockHistory(channel,r.sku);
      else if(r.op==='check') result=await store.stockCheck(channel);
      else if(r.op==='read'||r.op==='write') {
        const due=await store.stockSweep(channel);
        if(due.length)await changed(due);
        if(!valid())return ack(denied);
        if(r.op==='read')result=await store.stockView(channel);
        else {
          const a=r.action;
          if(!a || Object.keys(a).some(k=>!['id','op','data'].includes(k)) || a.data?.channel!==undefined)return ack(denied);
          result=await store.stockWrite(channel,a,valid);
          await changed([...result.skus,...result.expired??[]],['open','sku'].includes(a.op),a.data.orderId);
        }
      } else return ack(denied);
      ack(valid()?{ok:true,result}:denied);
    } catch(e) {ack(valid()?safeError(e):denied);}
  });
  socket.on('manager:request',async (r,ack)=>{
    if (typeof ack!=='function') return;
    if (!token || !r || typeof r.op!=='string' ||
        Object.keys(r).some(k=>!['op','token','roomId','customer','version','shipping','action'].includes(k))) return ack(denied);
    const {op,roomId,customer}=r;
    if (op==='access') return ack({ok:true,token});
    if (r.token!==token) return ack(denied);
    const valid=()=>socket.connected && token===r.token;
    const context={channel,roomId};
    socket.join(group);
    try {
      let result;
      if (op==='rooms' && Object.keys(r).length===2) result=await store.managedRooms(channel);
      else if (printerOps.has(op) && store.printing) {
        if((op==='reprint'||op==='prints') && (typeof roomId!=='string'||!validScope(roomId)))return ack(denied);
        result=await store.printing.request(context,r,valid);
        // Sau commit, chỉ báo thay đổi trong cùng shop. Mỗi tab đọc lại theo token hiện tại.
        if(op==='printerSave'||op==='printerPause') socket.to(group).emit('manager:printer');
      }
      else if (op==='scenario' && practice && Object.keys(r).length===2) result=await practice.scenario();
      else {
        if (typeof roomId!=='string' || !validScope(roomId) || typeof customer!=='string' || !customer) return ack(denied);
        if (op==='detail') {
          result=await store.managedDetail(context,customer);
          result.canAdd=canAdd(binding(),roomId);
        }
        else if (op==='bill' && Object.keys(r).length===5 && Number.isInteger(r.version))
          result=await store.slip(context,customer,r.version,false,true);
        else if (op==='slip') result=await store.slip(context,customer,r.version,r.shipping===true);
        else if (op==='write' && r.action && !Object.keys(r.action).some(k=>
          !['id','op','data','version','draftVersion'].includes(k))) {
          const current=binding();
          const extra=r.action.op==='add';
          const sourceKey=r.action.data?.key;
          if (extra && !canAdd(current,roomId)) return ack(denied);
          const chat=extra && (current.room.sources.get(sourceKey) ??
            (current.pinned?.key===sourceKey ? current.pinned:undefined));
          const released=new Set();
          result=await store.manage(context,{...r.action,customer},chat,()=>valid() &&
            (!extra || (binding()===current && !current.room.closed)),released);
          notify(roomId,customer,result.version);
          if(store.stockChanges && (released.size || ['add','edit','cancel','confirm'].includes(r.action.op))) {
            const skus=await store.stockChanges(channel,r.action.id);
            if(skus.length || released.size) await changed([...new Set([...skus,...released])]);
            else socket.to(inventory).emit('stock:change',{updates:[]});
          }
          if (['confirm','cancel'].includes(r.action.op)) {
            for (const id of io.sockets.adapter.rooms.get(channel+':'+roomId)??[]) {
              io.sockets.sockets.get(id)?.data.syncOrders?.();
            }
          }
        } else return ack(denied);
      }
      ack(valid()?{ok:true,result}:denied);
    } catch(e) { ack(valid()?safeError(e):denied); }
  });
  return {grant,notify};
}
