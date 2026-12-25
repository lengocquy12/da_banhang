import { randomUUID } from 'node:crypto';
import { normalizeChannel } from '../../public/channel.js';
import { preciseId } from '../chat.js';
import { scopeOf, OrderError } from './store.js';
import { managerSocket } from './manager-socket.js';

const failure = (code, message) => ({ ok: false, code, message });
const denied = failure('SESSION', 'Chưa xác minh được phiên bán hàng hoặc phiên đã thay đổi.');
function safeError(error) {
  if (error instanceof OrderError) return failure(error.code, error.message);
  if (error?.code === '23505') return failure('CONFLICT', 'Mã hoặc biến thể đã tồn tại. Kiểm tra lại danh mục.');
  return failure('DB', 'Không thể truy cập cơ sở dữ liệu. Kiểm tra kết nối và migration rồi thử lại.');
}

export function orderGateway(io, { store, shop, ownerId, practice }) {
  const rooms = new Map();
  const seller = normalizeChannel(shop);
  const closing = new Set();
  const sweeping=new Set();
  async function sweep(channel) {
    if (!channel || !store?.stockSweep || sweeping.has(channel)) return;
    sweeping.add(channel);
    try {
      const changed=await store.stockSweep(channel);
      if(changed.length) await publish(channel,changed);
    } catch { /* Yêu cầu tường minh tiếp theo sẽ báo nếu mất DB. */ }
    finally {sweeping.delete(channel);}
  }
  async function publish(channel,skus,refresh=false,orderId=null) {
    if(!store?.stockAvailability)return;
    const group='inventory:'+channel;
    const updates=skus.length?await store.stockAvailability(channel,skus):[];
    io.to(group).emit('stock:change',{updates,refresh,orderId});
    if(refresh) for(const id of io.sockets.adapter.rooms.get(group)??[]) io.sockets.sockets.get(id)?.data.syncOrders?.();
  }
  const scheduled=()=>{
    if (practice) for (const channel of practice.channels?.()??['shop_tap']) sweep(channel);
    else sweep(seller);
  };
  scheduled();
  const ticker=setInterval(scheduled,30000);
  ticker.unref();
  function connect(socket,practiceRoom) {
    const archiveChannel = practice ? (practice.channelFor?.(practiceRoom)??'shop_tap') : seller;
    const changed=(skus,refresh,orderId)=>publish(archiveChannel,skus,refresh,orderId);
    let bound;
    const manager=managerSocket(socket,{io,store,channel:archiveChannel,practice,denied,safeError,changed,binding:()=>bound});
    socket.data.syncOrders=()=>sync();
    let archiveAllowed = !!(archiveChannel && store);
    let archiveEpoch = 0;
    function allowArchive(allowed) {
      archiveEpoch++;
      archiveAllowed = !!(archiveChannel && store && (practice || allowed));
      socket.emit('order:archive-ready',archiveAllowed);
      if (!practice) manager.grant(archiveAllowed);
    }
    // Chỉ mở quản trị tại màn hình cục bộ khi chưa xem kênh. Server tự chọn kênh theo môi trường.
    socket.on('order:archive', async (request,ack) => {
      if (typeof ack !== 'function') return;
      if (!archiveAllowed || !request || Object.keys(request).some(k=>k!=='roomId')) return ack(denied);
      const epoch = archiveEpoch;
      const { roomId } = request;
      if (roomId !== undefined && (typeof roomId !== 'string' || !preciseId(roomId))) return ack(denied);
      try {
        const result = roomId
          ? { room:await store.readRoom({channel:archiveChannel,roomId}) }
          : { rooms:await store.listRooms(archiveChannel) };
        if (epoch !== archiveEpoch || !archiveAllowed) return ack(denied);
        if (roomId && !result.room) return ack(failure('ROOM','Không tìm thấy phiên đã lưu.'));
        ack({ ok:true,channel:archiveChannel,...result });
      } catch (e) { ack(safeError(e)); }
    });
    function leave() {
      if (!bound) return;
      const { scope, room } = bound;
      bound = undefined;
      socket.leave(scope);
      if (--room.tabs === 0) {
        room.expire = setTimeout(() => rooms.delete(scope), 5 * 60000);
        room.expire.unref();
      }
    }
    function endRoom(binding,persist) {
      const {room,scope,context} = binding;
      if (room.closed) return;
      room.closed = true;
      for (const id of [...(io.sockets.adapter.rooms.get(scope) || [])]) {
        io.sockets.sockets.get(id)?.data.archiveEnd?.(scope);
      }
      if (!persist) return;
      const operation = store.finish(context).catch(() => {
        socket.emit('order:error',failure('DB','Phiên đã dừng. Không ghi được mốc kết thúc vào PostgreSQL.'));
      }).finally(()=>closing.delete(operation));
      closing.add(operation);
    }
    socket.data.archiveEnd = scope => {
      if (bound?.scope !== scope) return;
      socket.emit('order:ended',{scope});
      allowArchive(true);
      leave();
    };
    function transition(phase) {
      if (phase === 'connecting') allowArchive(false);
      if (phase === 'ended' && bound) endRoom(bound,true);
      if (phase !== 'connected') leave();
    }
    async function refresh(binding, broadcast = false) {
      const { scope, room, context } = binding;
      const state = await store.open(context);
      if (state.ended) {
        endRoom(binding,false);
        return;
      }
      if (room.closed) return;
      if (room.revision > state.revision) return;
      room.revision = state.revision;
      for (const order of state.orders) {
        room.numbers.set(order.customer, order.number);
        room.next = Math.max(room.next, order.number + 1);
      }
      // CHAT có thể tới trong lúc phục hồi đơn. Mã đã lưu luôn được ưu tiên.
      const reserved = new Map(state.orders.map(order => [order.number, order.customer]));
      for (const [customer, number] of room.numbers) {
        if (reserved.has(number) && reserved.get(number) !== customer) {
          room.renumber[number] = room.next;
          room.numbers.set(customer,room.next++);
        }
      }
      state.renumber = room.renumber;
      for (const source of room.sources.values()) source.number = room.numbers.get(customerOf(source));
      if (broadcast) io.to(scope).emit('order:state', { ...state, scope });
      else if (binding === bound) socket.emit('order:state', { ...state, scope });
    }
    function sync() {
      const current = bound;
      if (current) refresh(current).catch(e => {
        if (current === bound) socket.emit('order:error', safeError(e));
      });
    }
    function authorize({ channel, mode }, roomId, state) {
      if (!practice && mode !== 'sale') return {};
      if (!store) return {refused:true};
      const data = state.roomInfo?.data;
      const owner = data?.owner;
      const actual = preciseId(owner?.id_str) ?? preciseId(owner?.id);
      const host = owner?.display_id || owner?.displayId || owner?.unique_id;
      const infoRoom = preciseId(data?.id_str) ?? preciseId(data?.id);
      if (!roomId || (infoRoom && infoRoom !== roomId) ||
          (!practice && store.operations && !ownerId && !host) ||
          (!practice && (seller !== channel || (ownerId && actual !== ownerId) ||
            (host && normalizeChannel(host) !== channel)))) {
        return { refused: true };
      }
      if(practice) channel=archiveChannel;
      const context = { channel, roomId };
      const scope = scopeOf(context);
      const room = rooms.get(scope) || { sources: new Map(), numbers: new Map(), renumber: {}, next: 1, tabs: 0, revision: -1 };
      rooms.set(scope, room);
      clearTimeout(room.expire);
      room.tabs++;
      socket.join(scope);
      bound = { scope, context, token: randomUUID(), room };
      if (!practice) manager.grant(true);
      if (room.closed) queueMicrotask(()=>socket.data.archiveEnd(scope));
      else queueMicrotask(sync);
      return { token: bound.token, scope };
    }
    function customerOf(chat) { return chat.userId ? 'u:' + chat.userId : 't:' + chat.key; }
    function register(chat) {
      if (!bound || bound.context.roomId !== chat.roomId) return;
      const { room } = bound;
      const customer = customerOf(chat);
      if (!room.numbers.has(customer)) room.numbers.set(customer, room.next++);
      chat.number = room.numbers.get(customer);
      // Tin phát lại không được thay đổi định danh đã ghi nhận lúc đầu.
      const old = room.sources.get(chat.key);
      if (old) Object.assign(chat, old, { ref:chat.ref });
      room.sources.delete(chat.key);
      room.sources.set(chat.key, chat);
      if (room.sources.size > 500) room.sources.delete(room.sources.keys().next().value);
    }
    socket.on('order:sync', sync);
    socket.on('order:pin', payload => {
      if (!bound || payload?.token !== bound.token) return;
      bound.pinned = bound.room.sources.get(payload.key);
    });
    socket.on('order:write', async (request, ack) => {
      if (typeof ack !== 'function') return;
      const current = bound;
      if (!current || current.token !== request?.token) return ack(denied);
      const { room, context, pinned } = current;
      const key = request.data?.key;
      const chat = room.sources.get(key) ?? (pinned?.key === key ? pinned : undefined);
      if (request.op === 'save' && !chat) return ack(failure('SOURCE', 'Nguồn tin không thuộc phiên hoặc đã hết hạn.'));
      try {
        const result = await store.write(context,request,chat,() => bound === current && socket.connected && !room.closed);
        if(request.op==='catalog') changed([],true).catch(()=>{});
        if (result.customer) manager.notify(context.roomId,result.customer);
        await refresh(current, true);
        if (bound !== current) return ack(denied);
        ack({ ok: true, ...result });
      } catch (error) {
        ack(safeError(error));
      }
    });
    socket.emit('app:config', { practice: !!practice, seller: !!seller && !practice, archive:archiveAllowed });
    manager.grant(archiveAllowed);
    return { leave, register, authorize, transition, stop() {
      if (bound) allowArchive(true);
      leave();
    } };
  }
  return { connect, async close() {
    clearInterval(ticker);
    for (const room of rooms.values()) clearTimeout(room.expire);
    rooms.clear();
    await Promise.allSettled(closing);
  } };
}
