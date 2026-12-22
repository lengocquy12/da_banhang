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
  const replay = await store.write(room, save(a, [hat]), a);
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
