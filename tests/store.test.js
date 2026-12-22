import test, { before, after } from 'node:test';
import { strict as assert } from 'node:assert';
import { randomUUID } from 'node:crypto';
import { createStore, postgresDatabase } from '../lib/orders/database.js';
import { testDatabase } from './engine.js';

let store, db;
const channel = 'test_' + randomUUID().slice(0,8);
let roomId = 100;
const cmd = (op, data) => ({ id: randomUUID(), op, data });
const source = (key, customer = '11') => ({ key, userId: customer, messageId: key, comment: 'N01 35k',
  nickname: 'Khách thử', username: 'user_' + customer, receivedAt: new Date().toISOString() });
const hat = { sku: 'N', price: 35000, quantity: 1 };
const suit = { sku: 'A90', price: 65000, quantity: 2 };
const save = (chat, lines, more = false) => cmd('save', { key: chat.key, reviewed: true, lines, more });
const products = [
  { code: 'N01', name: 'Mũ', aliases: ['Nón mây'], sku: 'N', price: 35000, color: '', size: '', active: true },
  ...['90','100'].map(size => ({ code: 'A01', name: 'Bộ', aliases: ['Gấu'], sku: 'A' + size,
    price: 65000, color: 'Hồng', size, active: true }))
];
before(async () => {
  if (process.env.ORDER_PG_TEST === '1') {
    db = postgresDatabase('test');
    const info = await db.check();
    assert.equal(info.schema, 'shop_tests');
    assert.equal(info.migration,'001');
  } else db = await testDatabase();
  store = createStore(db);
});
after(async () => db?.close());
async function fixture() {
  const room = { channel: channel + (++roomId), roomId: String(roomId) };
  await store.open(room);
  for (const p of products) await store.write(room, cmd('catalog', p));
  return room;
}

test('DB • 165.000đ → 100.000đ, giá cũ, khách trùng tên, phiên mới, xung đột phiên bản', async () => {
  const room = await fixture();
  const a = source('10'), b = source('11');
  a.comment = 'A01 hồng 90 x2';
  await store.write(room, save(a, [suit]), a);
  await store.write(room, save(b, [hat]), b);
  let snapshot = await store.open(room);
  const [order] = snapshot.orders;
  assert.deepEqual(snapshot.totals, { customers: 1, orders: 1, items: 3, value: 165000 });
  assert.equal(order.lines.length, 2);
  const edit = cmd('edit', { lineId: order.lines[0].id, version: order.version, quantity: 1, price: 65000 });
  await store.write(room, edit);
  await assert.rejects(store.write(room, { ...edit, id: randomUUID() }), { code: 'STALE' });
  await store.write(room, cmd('catalog', { ...products[0], price: 49000 }));
  snapshot = await createStore(db).open(room);
  assert.equal(snapshot.totals.value, 100000);
  assert.equal(snapshot.orders[0].number, order.number);
  assert.equal(snapshot.orders[0].lines[1].price, 35000);
  assert.ok(snapshot.history.some(item => item.op === 'edit'));
  const stranger = source('12', '22');
  await store.write(room, save(stranger, [{ ...hat, price: 49000 }]), stranger);
  const both = await store.open(room);
  assert.equal(both.orders.length, 2);
  assert.notEqual(both.orders[0].number, both.orders[1].number);
  const other = { ...room, roomId: '9090' };
  assert.equal((await store.open(other)).orders.length, 0);
  await store.write(other, save(a, [suit]), a);
  assert.equal((await store.open(other)).totals.value, 130000);
});

test('DB • hai khóa khác nhau, mất ACK và tái dùng khóa sai nội dung', async () => {
  const room = await fixture();
  const a = source('7300000000000000001');
  const request = save(a, [hat, suit]);
  const responses = await Promise.all([store.write(room, request, a), store.write(room, save(a, [hat, suit]), a)]);
  assert.equal(responses.filter(r => r.duplicate).length, 1);
  assert.deepEqual(await store.write(room, request, a), responses[0]);
  await assert.rejects(store.write(room, { ...request, data: { ...request.data, lines: [hat] } }, a), { code: 'KEY_CONFLICT' });
  const state = await store.open(room);
  assert.equal(state.orders[0].lines.length, 2);
  assert.equal(state.totals.value, 165000);
});

test('DB • thêm đồng thời hai nguồn khác nhau, chống chốt trùng cùng mặt hàng', async () => {
  const room = await fixture();
  const a = source('1'), b = source('2'), c = source('3');
  b.comment = 'A01 hồng 90 x2';
  await Promise.all([store.write(room, save(a, [hat]), a), store.write(room, save(b, [suit]), b)]);
  const state = await store.open(room);
  assert.equal(state.orders.length, 1);
  assert.equal(new Set(state.orders[0].lines.map(line => line.key)).size, 2);
  await assert.rejects(store.write(room, save(c, [hat]), c), { code: 'REPEAT' });
  await store.write(room, save(c, [hat], true), c);
  assert.equal((await store.open(room)).totals.value, 200000);
});

test('DB • rollback lỗi giữa nhóm, bỏ dòng cuối, khôi phục đúng dòng', async () => {
  const room = await fixture();
  const a = source('123');
  const request = save(a, [hat, suit]);
  let checked = 0;
  await assert.rejects(store.write(room, request, a, () => ++checked < 2), { code: 'SESSION' });
  assert.deepEqual((await store.open(room)).orders, []);
  await store.write(room, request, a);
  const [order] = (await store.open(room)).orders;
  let version = order.version;
  for (const line of order.lines) {
    await store.write(room, cmd('remove', { lineId: line.id, version: version++, confirmed: true }));
  }
  assert.equal((await store.open(room)).totals.orders, 0);
  await assert.rejects(store.write(room,save(a,[hat]),a),{code:'SOURCE_CONFLICT'});
  const replay = await store.write(room, save(a, [hat,suit]), a);
  assert.ok(replay.duplicate);
  await store.write(room, cmd('restore', { lineId: order.lines[0].id, version, confirmed: true }));
  const state = await store.open(room);
  assert.equal(state.totals.value, 35000);
  assert.equal(state.orders[0].lines.length, 2);
});

test('DB • giá LIVE, bắt buộc xác nhận, kiểm tra tay, dòng tạm và gắn SKU giữ tiền', async () => {
  const room = await fixture();
  const a = source('100');
  await store.write(room, cmd('price', { sku: 'N', price: 40000 }));
  await assert.rejects(store.write(room, save(a, [hat]), a), { code: 'PRICE' });
  await store.write(room, save(a, [{ ...hat, confirmPrice: true, reason: 'Giảm giá' }]), a);
  const weak = { ...source('weak-1', null), messageId: null, comment: 'Lấy bộ bên trái' };
  const temp = { name: 'Bộ tạm', quantity: 1, price: 50000 };
  await assert.rejects(store.write(room, save(weak, [temp]), weak), { code: 'CUSTOMER' });
  const payload = { key: weak.key, lines: [temp], guest: 'new' };
  await assert.rejects(store.write(room, cmd('save', payload), weak), { code: 'REVIEW' });
  await store.write(room, cmd('save', { ...payload, reviewed: true }), weak);
  const [one, two] = (await store.open(room)).orders;
  assert.equal(one.lines[0].basePrice, 40000);
  assert.equal(one.lines[0].reason, 'Giảm giá');
  await store.write(room, cmd('attach', { lineId: two.lines[0].id, sku: 'A90', version: two.version, confirmed: true }));
  const state = await store.open(room);
  assert.equal(state.orders[1].lines[0].price, 50000);
  assert.equal(state.orders[1].lines[0].sku, 'A90');
  assert.equal(state.totals.value, 85000);
});

test('DB • không ghi giá sai, số lượng sai hoặc bỏ qua biến thể bắt buộc', async () => {
  const room = await fixture();
  const a = { ...source('45'), comment: 'A01 90' };
  await assert.rejects(store.write(room, save(a, [suit]), a), { code: 'AMBIGUOUS' });
  for (const line of [{ name: 'Bộ', price: 1, quantity: 1 }, { ...hat, price: -1 },
    { ...hat, quantity: 0 }, { ...hat, quantity: 1.2 }, { ...hat, quantity: 1000 }]) {
    await assert.rejects(store.write(room, cmd('save', { key: a.key, interpretation: 'size', reviewed: true, lines: [line] }), a));
  }
  assert.equal((await store.open(room)).totals.orders, 0);
});

test('DB • kiểm tra mã mẫu gốc và biến thể ngay cả khi web tự khai đã xem lại', async () => {
  const room = await fixture();
  const a = { ...source('188'), comment:'A01 65' };
  await assert.rejects(store.write(room,save(a,[hat]),a),{code:'SKU'});
  await store.write(room,save(a,[suit]),a);
  assert.equal((await store.open(room)).totals.value,130000);
});

test('FIX • nguồn so theo lựa chọn ban đầu, kể cả khi đổi thứ tự JSON, sửa dòng hoặc gửi lại sau mất ACK', async () => {
  const room = await fixture();
  const a = { ...source('2201'), comment:'A01 hồng size 90 và size 100' };
  const small = { ...suit,quantity:1 };
  const big = { ...small,sku:'A100' };
  const command = save(a,[small,big]);
  const ack = await store.write(room,command,a);
  const retry = { ...command, data:{more:false,lines:[{quantity:1,sku:'A90',price:65000},big],key:a.key,reviewed:true} };
  assert.deepEqual(await store.write(room,retry,a),ack);
  const initial = await store.open(room);
  assert.equal(initial.events.length,1);
  assert.equal(initial.orders[0].lines.length,2);
  assert.equal(initial.totals.value,130000);
  assert.ok((await store.write(room,save(a,[big,small]),a)).duplicate);
  const order = initial.orders[0];
  await store.write(room,cmd('edit',{version:order.version,lineId:order.lines[0].id,quantity:2,price:65000}));
  assert.ok((await store.write(room,save(a,[small,big]),a)).duplicate);
  for (const lines of [[big],[small,{...big,quantity:2}],[small,{...big,price:66000}]]) {
    await assert.rejects(store.write(room,save(a,lines),a),{code:'SOURCE_CONFLICT'});
  }
  await assert.rejects(store.write(room,save(a,[small,big]),{...a,userId:'22'}),{code:'SOURCE_CONFLICT'});
  assert.equal((await store.open(room)).totals.value,195000);
});

test('FIX • SKU đã dùng ở phòng khác, kể cả đã bỏ, không được đổi để vượt cảnh báo mua thêm', async () => {
  const room = await fixture();
  const a = source('901'), b = source('902');
  await store.write(room,save(a,[hat]),a);
  const other = {...room,roomId:'777'};
  const rename = cmd('catalog',{...products[0],oldSku:'N',sku:'N-MOI'});
  await assert.rejects(store.write(other,rename),{code:'SKU_IN_USE'});
  await assert.rejects(store.write(room,save(b,[hat]),b),{code:'REPEAT'});
  assert.equal((await store.open(room)).totals.value,35000);
  await store.write(room,save(b,[hat],true),b);
  const [order] = (await store.open(room)).orders;
  assert.equal(order.total,70000);
  let version = order.version;
  for (const line of order.lines) await store.write(room,cmd('remove',{lineId:line.id,version:version++,confirmed:true}));
  await assert.rejects(store.write(room,rename),{code:'SKU_IN_USE'});
  await store.write(room,cmd('catalog',{...products[0],oldSku:'N',name:'Nón mới',price:55000}));
  const later = await store.open(room);
  assert.equal(later.catalog.find(v=>v.sku==='N').price,55000);
  assert.equal(later.orders[0].lines[0].price,35000);
  assert.ok(later.orders[0].lines[0].name.includes('Mũ'));
  const fresh = await fixture();
  await store.write(fresh,rename);
  await assert.rejects(store.write(fresh,cmd('catalog',{...products[0],oldSku:'N',sku:'N-KHAC'})),{code:'STALE'});
  await assert.rejects(store.write(fresh,cmd('catalog',{...products[1],oldSku:'A90',sku:'N-MOI'})),{code:'SKU'});
});

test('FIX • lịch sử không tự tạo phòng, lọc đúng kênh, đóng phiên không cho ghi thêm', async () => {
  const room = await fixture(), unrelated = await fixture();
  const a = source('800');
  await store.write(room,save(a,[hat]),a);
  await store.finish(room);
  await store.finish(room);
  const restored = createStore(db);
  assert.equal((await restored.listRooms(room.channel)).length,1);
  assert.equal((await restored.listRooms(unrelated.channel)).length,0);
  assert.equal(await restored.readRoom({...room,channel:unrelated.channel}),null);
  const detail = await restored.readRoom(room);
  assert.equal(detail.totals.value,35000);
  assert.ok(detail.ended);
  await assert.rejects(store.write(room,cmd('settings',{thousands:false})),{code:'ENDED'});
  const next = {...room,roomId:'8888'};
  assert.equal((await restored.open(next)).totals.value,0);
  assert.equal((await restored.listRooms(room.channel)).length,1);
});

test('FIX • cấm chốt nhanh câu hỏi và hủy, chốt tay phải có ý định rõ ràng',async ()=>{
  const room = await fixture();
  for (const [index,comment] of ['N01 giá nhiêu','N01 k chốt nha','N01 còn ko','hủy N01','đổi N01'].entries()) {
    const a = {...source(String(501 + index)),comment};
    for (const reviewed of [false,true]) {
      const request = cmd('save',{key:a.key,reviewed,lines:[hat]});
      await assert.rejects(store.write(room,request,a),{code:'REVIEW'});
    }
  }
  assert.equal((await store.open(room)).events.length,0);
  const a = {...source('501'),comment:'N01 giá nhiêu'};
  await store.write(room,cmd('save',{key:a.key,manual:true,reviewed:true,lines:[hat]}),a);
  assert.equal((await store.open(room)).totals.value,35000);
});

test('FIX • hai nhân viên đồng thời đổi sang cùng SKU, chỉ một người thành công',async ()=>{
  const room = await fixture();
  const edits = products.slice(1).map(v=>cmd('catalog',{...v,oldSku:v.sku,sku:'GAU-MOI'}));
  const results = await Promise.allSettled(edits.map(request=>store.write(room,request)));
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(results.find(r=>r.status==='rejected').reason.code,'SKU');
  const {catalog} = await store.open(room);
  assert.equal(catalog.length,3);
  assert.equal(catalog.filter(v=>v.sku==='GAU-MOI').length,1);
});
