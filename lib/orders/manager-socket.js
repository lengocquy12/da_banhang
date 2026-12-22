import { randomUUID } from 'node:crypto';
import { preciseId } from '../chat.js';

export function managerSocket(socket,{io,store,channel,practice,denied,safeError,binding}) {
  let token;
  const group='manager:'+channel;
  const canAdd=(current,roomId)=>!!current && current.context.channel===channel &&
    current.context.roomId===roomId && !current.room.closed;
  function grant(allowed) {
    socket.leave(group);
    token=allowed && channel && store?.managedRooms ? randomUUID():null;
    socket.emit('manager:access',{token,practice:!!practice});
  }
  function notify(roomId,customer,version) {
    io.to(group).emit('manager:change',{roomId,customer,version});
  }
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
      else if (op==='scenario' && practice && Object.keys(r).length===2) result=await practice.scenario();
      else {
        if (typeof roomId!=='string' || !preciseId(roomId) || typeof customer!=='string' || !customer) return ack(denied);
        if (op==='detail') {
          result=await store.managedDetail(context,customer);
          result.canAdd=canAdd(binding(),roomId);
        }
        else if (op==='slip') result=await store.slip(context,customer,r.version,r.shipping===true);
        else if (op==='write' && r.action && !Object.keys(r.action).some(k=>
          !['id','op','data','version','draftVersion'].includes(k))) {
          const current=binding();
          const extra=r.action.op==='add';
          const sourceKey=r.action.data?.key;
          if (extra && !canAdd(current,roomId)) return ack(denied);
          const chat=extra && (current.room.sources.get(sourceKey) ??
            (current.pinned?.key===sourceKey ? current.pinned:undefined));
          result=await store.manage(context,{...r.action,customer},chat,()=>valid() &&
            (!extra || (binding()===current && !current.room.closed)));
          notify(roomId,customer,result.version);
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
