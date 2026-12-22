import test from 'node:test';
import assert from 'node:assert/strict';
import { createShop, readLink, makeLink, matchesSize } from './api.js';
import { createPreview } from './server.js';

const root = 'http://127.0.0.1:3011/';
const a = { sku: 'A01-H-90', qty: 1, price: 65000 };
const n = { sku: 'N01', qty: 2, price: 35000 };
const order = {
  key: 'thu-01', source: 'zalo', lines: [a, n],
  recipient: { name: 'Khách mẫu', phone: '0900000000', address: 'Nhà thử 01' }
};

test('Chỉ mở tài nguyên web cục bộ, không đọc thư mục cha hoặc mã thử', async t => {
  const server = createPreview();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const origin = 'http://127.0.0.1:' + server.address().port;
  for (const path of ['/README.md','/.env','/..%2f.env','/api.test.js','/server.js','/public/app.js']) {
    assert.equal((await fetch(origin + path)).status, 404);
  }
  assert.equal((await fetch(origin, { method: 'POST' })).status, 405);
});

test('Một bộ và hai nón ra 135.000đ, bản sao danh mục không ghi đè giá gốc', async () => {
  const shop = createShop();
  const products = await shop.readCatalog();
  const bySku = sku => products.flatMap(p => p.variants).find(v => v.sku === sku);
  assert.equal(bySku(a.sku).stock, 1);
  assert.equal(bySku('A01-H-100').stock, 2);
  assert.equal(bySku(n.sku).stock, 3);
  bySku(a.sku).price = 1;
  assert.deepEqual(await shop.checkCart(order.lines), { issues: [], total: 135000 });
  assert.equal((await shop.sendOrder(order)).total, 135000);
});

test('Size và cân nặng phải cùng khớp một biến thể còn hàng của mẫu', async () => {
  const catalog = await createShop().readCatalog();
  const suit = catalog.find(p => p.code === 'A01');
  const hat = catalog.find(p => p.code === 'N01');
  assert.equal(matchesSize(suit, '90', 11), true);
  assert.equal(matchesSize(suit, '100', 11), false);
  assert.equal(matchesSize(suit, '90', 18), false);
  assert.equal(matchesSize(suit, '110', null), false);
  assert.equal(matchesSize(hat, '', null), true);
  assert.equal(matchesSize(hat, '90', null), false);
});

test('Thiếu SKU, đã hết, chưa kiểm, trùng hoặc sai số lượng đều không thể tạo đơn', async () => {
  const shop = createShop();
  const variants = (await shop.readCatalog()).flatMap(p => p.variants);
  for (const stock of [0, null]) {
    const v = variants.find(v => v.stock === stock);
    const result = await shop.sendOrder({ ...order, lines: [{ sku: v.sku, price: v.price, qty: 1 }] });
    assert.equal(result.issues[0].type, stock === null ? 'unknown' : 'stock');
    assert.equal(result.id, undefined);
  }
  for (const lines of [[], [a,a], [{ ...a, sku: 'A01' }], ...[0, -1, 2, 1.5, '1', NaN].map(qty => [{ ...a, qty }])]) {
    const result = await shop.sendOrder({ ...order, lines });
    assert.ok(result.issues.length);
    assert.equal(result.id, undefined);
  }
});

test('Liên kết chỉ mang SKU và lượng, mở lại không cộng dồn và không nhận dữ liệu chèn', async () => {
  const catalog = await createShop().readCatalog();
  const url = makeLink(root, [{ ...a, ...order.recipient }, n]);
  assert.equal(url, root + '?zalo=A01-H-90:1,N01:2');
  for (let i = 0; i < 2; i++) assert.deepEqual(readLink(url, catalog), order.lines);
  for (const query of ['N01:0', 'N01:1,N01:3','N01:4','A01:1','A01-H-110:1','N01:2.3','N01:1&price=2','x:1','']) {
    assert.throws(() => readLink(root + '?zalo=' + query, catalog));
  }
});

test('Giá mới phải duyệt lại, khách khác giữ bộ cuối làm hỏng toàn bộ yêu cầu', async () => {
  const shop = createShop();
  const changed = await shop.sendOrder(order, 'price');
  assert.equal(changed.issues[0].type, 'price');
  assert.equal(changed.issues[0].sku, a.sku);
  assert.equal(changed.total, 140000);
  assert.equal((await shop.sendOrder(order)).id, undefined);
  const accepted = { ...order, lines: [{ ...a, price: 70000 }, n] };
  assert.equal((await shop.sendOrder(accepted, 'held')).issues[0].type, 'stock');
  assert.equal((await shop.sendOrder(accepted)).id, undefined);
  assert.equal((await shop.checkCart([n])).total, 70000);
});

test('Bấm nhanh hai lần, gửi lại sau mất phản hồi và xung đột nội dung cùng khóa', async () => {
  const shop = createShop();
  const results = await Promise.all([shop.sendOrder(order), shop.sendOrder(structuredClone(order))]);
  assert.ok(results[0].id);
  assert.deepEqual(results[0], results[1]);
  await assert.rejects(shop.sendOrder({ ...order, lines: [n] }), /khóa/);
  await assert.rejects(shop.sendOrder({ ...order, recipient: { ...order.recipient, name: 'Mẫu 2' } }), /khóa/);
  const second = { ...order, key: 'thu-02' };
  await assert.rejects(shop.sendOrder(second, 'lost'), /phản hồi/);
  const replay = await shop.sendOrder(second);
  assert.equal(replay.id, 'THU-0002');
  assert.deepEqual(await shop.sendOrder(second), replay);
  assert.equal((await shop.sendOrder({ ...order, key: 'thu-03' })).id, 'THU-0003');
});
