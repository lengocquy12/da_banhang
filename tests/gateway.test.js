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
