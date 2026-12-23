import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { io } from 'socket.io-client';
import { createLiveServer } from '../lib/server.js';
import { testSource } from './fixture.js';

async function setup(t, store) {
  const { createConnection, connections } = testSource();
  const server = createLiveServer({ createConnection, shop: 'shop', ownerId: '11', store });
  const url = await server.listen(0);
  const socket = io(url, { transports: ['websocket'], extraHeaders: { Origin: url } });
  t.after(async () => { socket.close(); await server.close(); });
  await once(socket, 'connect');
  let id = 0;
  async function start(mode = 'sale', name = 'shop', owner = '11', room = '101') {
    const opening = once(socket, 'live:state');
    socket.emit('live:start', { id: ++id, username: name, mode });
    await opening;
    const confirmed = once(socket, 'live:state');
    connections.at(-1).ready(room, { data: { owner: { id_str: owner, display_id: name } } });
    return (await confirmed)[0];
  }
  const command = (token, key) => socket.timeout(1500).emitWithAck('order:write', {
    token, id: randomUUID(), op: 'save', data: { key, userId: '77', total: 1 }
  });
  return { start, command, socket, connections };
}

test('13 • thu hồi quản lý khi xem kênh khác, chặn token cũ và cả phản hồi về muộn',async t=>{
  const waiting=Promise.withResolvers(), triggered=Promise.withResolvers();
  const {start,socket}=await setup(t,{
    async managedRooms(channel) { assert.equal(channel,'shop'); return []; },
    async managedDetail(context) { triggered.resolve(); return waiting.promise; },
    async open(){ return {orders:[],revision:0}; }
  });
  const ask=data=>socket.timeout(2000).emitWithAck('manager:request',data);
  const {token}=await ask({op:'access'});
  assert.ok(token);
  assert.equal((await ask({op:'rooms',token})).ok,true);
  for(const bad of [{channel:'other'},{practice:true},{op:'scenario'},{token:'old'}]){
    assert.equal((await ask({op:'rooms',token,...bad})).ok,false);
  }
  const pending=ask({op:'detail',roomId:'101',customer:'u:1',token});
  await triggered.promise;
  await start('view','other');
  waiting.resolve({contact:'private'});
  const late=await pending;
  assert.equal(late.ok,false);
  assert.ok(!JSON.stringify(late).includes('private'));
  assert.equal((await ask({op:'access'})).ok,false);
  const sale=await start();
  assert.equal((await ask({op:'rooms',token})).ok,false);
  assert.equal((await ask({op:'rooms',token:sale.token})).ok,false);
  const newAccess=await ask({op:'access'});
  assert.ok(newAccess.token);
  assert.notEqual(newAccess.token,token);
});

test('Bán • xác thực chế độ, chủ kênh và phòng, cấm tin thừa và token cũ', { timeout: 10000 }, async t => {
  const writes = [];
  const { start, command, socket, connections } = await setup(t, {
    async open() { return { orders: [], revision: 0 }; },
    async write(context, request, chat) { writes.push(chat); return {}; }
  });
  for (const args of [['view'], ['sale','khac'], ['sale','shop','99'], ['sale','shop','11','']]) {
    const state = await start(...args);
    assert.ok(!state.token);
    assert.equal((await command('fake','123')).code, 'SESSION');
  }
  const state = await start();
  assert.ok(state.token);
  const message = once(socket,'live:chat');
  connections.at(-1).chat('999','khác phòng',{ id:'7' }, '202');
  connections.at(-1).chat('123','đúng phòng',{ id:'8' });
  const [{chat}] = await message;
  assert.equal(chat.comment, 'đúng phòng');
  assert.equal((await command(state.token,'m:999')).code, 'SOURCE');
  assert.equal((await command(state.token,chat.key)).ok, true);
  assert.equal(writes[0].userId, '8');
  await start('sale','shop','11','222');
  assert.equal((await command(state.token,chat.key)).code, 'SESSION');
  assert.equal(writes.length, 1);
});

test('Mất DB • luồng xem tiếp tục, không báo lưu thành công, không lộ chuỗi kết nối', {timeout:10000}, async t => {
  const { start, socket, connections, command } = await setup(t, {
    async open() { throw new Error('secret'); }, async write() { throw new Error('secret'); }
  });
  const state = await start();
  assert.ok(state.token);
  const incoming = once(socket,'live:chat');
  connections[0].chat('87');
  const [{chat}] = await incoming;
  const response = await command(state.token, chat.key);
  assert.equal(response.code, 'DB');
  assert.equal(response.ok, false);
  assert.doesNotMatch(JSON.stringify(response), /secret/);
});

test('FIX • quản trị cục bộ giới hạn đúng shop, không cho kênh xem thử đọc hoặc chỉ định shop khác', { timeout:10000 },async t=>{
  const calls = [];
  const {socket,start} = await setup(t,{
    async listRooms(channel) { calls.push(channel); return [{roomId:'101'}]; },
    async readRoom(room) { calls.push(room.channel); return {roomId:room.roomId}; }
  });
  const read = data=>socket.timeout(1500).emitWithAck('order:archive',data);
  assert.deepEqual((await read({})).rooms,[{roomId:'101'}]);
  assert.equal((await read({roomId:'101'})).room.roomId,'101');
  assert.equal((await read({channel:'other',roomId:'101'})).ok,false);
  assert.equal((await read({roomId:'shop:101'})).ok,false);
  await start('view','khac');
  assert.equal((await read({})).ok,false);
  assert.equal((await read({roomId:'101'})).ok,false);
  assert.deepEqual(calls,['shop','shop']);
});

test('STOCK 18 • chặn giả shop, token cũ, xem công khai và phản hồi dữ liệu kho về muộn',async t=>{
  let calls=0;
  const waiting=Promise.withResolvers(),triggered=Promise.withResolvers();
  const {socket,start}=await setup(t,{
    async managedRooms(){return [];},
    async stockSweep(){return [];},
    async stockView(channel){assert.equal(channel,'shop');calls++;return {enabled:true};},
    async stockHistory(){triggered.resolve();return waiting.promise;},
    async stockWrite(){calls++;throw Error('Không được gọi');}
  });
  const {token}=await socket.timeout(3000).emitWithAck('manager:request',{op:'access'});
  assert.ok(token);
  const ask=data=>socket.timeout(3000).emitWithAck('stock:request',{op:'read',token,...data});
  assert.deepEqual((await ask({})).result,{enabled:true});
  for(const bad of [{channel:'other'},{token:'wrong'},{op:'trial'},{op:'write',action:{op:'open',id:randomUUID(),data:{channel:'other'}}}]){
    assert.equal((await ask(bad)).ok,false);
  }
  const pending=ask({op:'history',sku:'A90'});
  await triggered.promise;
  await start('view','other');
  waiting.resolve({cost:50000});
  for(const result of [await pending,await ask({}),await ask({op:'write',action:{}})]){
    assert.equal(result.ok,false);
    assert.equal(result.result,undefined);
  }
  assert.equal(calls,1);
});

test('PRINT • chỉ nhận lệnh từ quản lý đúng shop, thu hồi token và phản hồi muộn',async t=>{
  let calls=0;
  const gate=Promise.withResolvers(),read=Promise.withResolvers();
  const {socket,start}=await setup(t,{
    async managedRooms(){return [];},
    async slip(ctx,customer,v,shipping,bill){
      calls++;
      assert.equal(ctx.channel,'shop');
      assert.equal(shipping,false);
      assert.equal(bill,true);
      return {version:v};
    },
    printing:{
      start(){},stop(){},
      async request(ctx,r,valid){
        calls++;
        assert.equal(ctx.channel,'shop');
        assert.equal(r.op,'printers');
        read.resolve();
        await gate.promise;
        assert.equal(valid(),false);
        return {devices:['không trả về']};
      }
    }
  });
  const ask=r=>socket.timeout(6000).emitWithAck('manager:request',r);
  const {token}=await ask({op:'access'});
  const bill={op:'bill',roomId:'101',customer:'u:1',version:1,token};
  assert.deepEqual((await ask(bill)).result,{version:1});
  for(const r of [{...bill,shipping:true},{...bill,channel:'other'},{...bill,action:{}},{...bill,token:'old'},
    {op:'printer',token,channel:'other'},{op:'reprint',token,roomId:'shop:101',customer:'u:11'},
    {op:'printerTest',token:'stale'},{op:'printerSave',token,raw:'data'}]){
    assert.equal((await ask(r)).ok,false);
  }
  const pending=ask({op:'printers',token});
  await read.promise;
  await start('view','other');
  gate.resolve();
  for(const reply of [await pending,await ask({op:'printerTest',token}),await ask(bill)]){
    assert.equal(reply.ok,false);
    assert.equal(reply.result,undefined);
  }
  assert.equal(calls,2);
});
