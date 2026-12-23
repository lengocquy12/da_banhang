import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateFinance } from '../../lib/finance/index.js';
import { event, opening } from './fixtures.js';

const start = {
  ...opening, bank: 9_880_000, inventory: 120_000,
  inTransit: { D0: { key: 'PX0', cost: 60_000 } }
};
const sent = event(1, 'PX1', 'handover', { order: 'D1', cost: 60_000 });
const delivered = event(2, 'GH0', 'delivered', { order: 'D0', amount: 100_000 });
const next = event(4, 'PX2', 'handover', { order: 'D2', cost: 60_000 });

test('F1 • Kiểm tra ngay tại mốc đầu kỳ, kể cả chưa có nghiệp vụ mới', () => {
  const inTransit = { ...start.inTransit, D1: { key: 'PX1', cost: 60_001 } };
  assert.throws(() => calculateFinance({ opening: { ...start, inTransit } }), /PX1.*120001.*120000/);
});

test('F1 • Cộng dồn với đầu kỳ, cho phép vừa đủ và gửi lại, không lấy phiếu nhập sau bù thiếu', () => {
  const { totals, journal } = calculateFinance({ opening: start, events: [sent, sent] });
  assert.equal(journal.length, 2);
  assert.deepEqual([totals.inventory, totals.netAssets, totals.profit], [120_000n, 10_000_000n, 0n]);
  const purchase = event(5, 'PN2', 'purchase', { amount: 60_000, paid: 0 });
  assert.throws(() => calculateFinance({ opening: start, events: [sent, next, purchase] }),
    /PX2.*180000.*120000/);
  const later = { ...next, at: '2026-01-06T10:00:00+07:00' };
  assert.equal(calculateFinance({ opening: start, events: [sent, later, purchase] }).totals.inventory, 180_000n);
});

test('F1 • Giao thành công và hủy kết thúc đúng phiếu, giữ các đơn khác đang giao', () => {
  const events = [sent, delivered];
  assert.throws(() => calculateFinance({ opening: start, events: [...events, { ...next, cost: 1 }] }),
    /PX2.*60001.*60000/);
  const cancel = event(3, 'H1', 'cancel', { order: 'D1' });
  const { totals } = calculateFinance({ opening: start, events: [...events, cancel, cancel, next] });
  assert.deepEqual([totals.inventory, totals.cod, totals.profit], [60_000n, 100_000n, 40_000n]);
});

test('F1 • Trả toàn đơn đã giao không được giải phóng vốn đang giao lần hai', () => {
  const returned = event(3, 'TL0', 'return', { order: 'D0', delivery: 'GH0' });
  const events = [sent, delivered, returned, { ...next, cost: 60_001 }];
  assert.throws(() => calculateFinance({ opening: start, events }), /PX2.*120001.*120000/);
});

test('F1 • Thiếu vốn ghi đúng phiếu, phân biệt số 0 và vẫn chặn phần đã biết vượt tổng', () => {
  const snapshot = { ...start, inTransit: { D0: { key: 'PX0', cost: null } } };
  const gift = event(2, 'TANG', 'handover', { order: 'D3', cost: 0 });
  const unknown = event(2, 'PX4', 'handover', { order: 'D4' });
  const events = [sent, gift, unknown, unknown, next];
  const { totals, missing } = calculateFinance({ opening: snapshot, events });
  assert.deepEqual(missing, ['PX0.cost', 'PX4.cost']);
  assert.deepEqual([totals.inventory, totals.profit], [120_000n, 0n]);
  const extra = event(5, 'PX5', 'handover', { order: 'D5', cost: 1 });
  assert.throws(() => calculateFinance({ opening: snapshot, events: [...events, extra] }),
    /PX5.*120001.*120000/);
  const incomplete = calculateFinance({ opening: { ...start, inventory: null }, events: [sent, next] });
  assert.ok(incomplete.missing.includes('opening.inventory'));
  assert.equal(incomplete.totals.inventory, null);
  assert.equal(incomplete.totals.netAssets, null);
});

test('F1 • Vượt đúng một đồng ngoài miền số nguyên an toàn vẫn bị chặn', () => {
  const snapshot = { ...start, inventory: 9_007_199_254_740_992n };
  const events = [{ ...sent, cost: 9_007_199_254_680_993n }];
  assert.throws(() => calculateFinance({ opening: snapshot, events }), /PX1.*9007199254740993.*9007199254740992/);
});

const full = event(3, 'TL0', 'return', { order: 'D0', delivery: 'GH0' });
const tryReturn = input => calculateFinance({ opening: start, events: [delivered, input] });

test('F2 • Không truyền tiền hoặc vốn vào lệnh trả toàn đơn kể cả bằng 0, rỗng hay khớp số gốc', () => {
  for (const [field, value] of [
    ['amount', 35_000], ['cost', 20_000], ['amount', 100_000], ['cost', 60_000],
    ['amount', 0], ['cost', null], ['refundAmount', 30_000]
  ]) {
    assert.throws(() => tryReturn({ ...full, [field]: value }),
      new RegExp(`TL0.*toàn đơn.*${field}`), `${field} = ${value}`);
  }
});

test('F2 • Chặn từng trường lẻ và cấu trúc lồng kể cả khi có định danh dòng', () => {
  for (const [field, value] of [
    ['lineId', 'L1'], ['quantity', 1], ['sku', 'N01'], ['partial', true],
    ['items', [{ lineId: 'L1', quantity: 1 }]], ['data', { scope: 'partial' }],
    ['futureField', false]
  ]) {
    assert.throws(() => tryReturn({ ...full, [field]: value }), new RegExp(`TL0.*toàn đơn.*${field}`));
  }
});

test('F2 • Phải chỉ rõ mã đơn và khóa giao thành công, khớp đúng hai định danh', () => {
  for (const field of ['order', 'delivery']) {
    for (const value of [undefined, null, ' ', 1]) {
      assert.throws(() => tryReturn({ ...full, [field]: value }), new RegExp(`TL0.*${field}`));
    }
  }
  assert.throws(() => tryReturn({ ...full, order: 'D1' }), /TL0.*giao/);
  assert.throws(() => tryReturn({ ...full, delivery: 'GH1' }), /TL0.*giao/);
});

test('F2 • Không bỏ qua chỉ dẫn trả từng phần ngoài các trường liệt kê được', () => {
  const hidden = Object.defineProperty({ ...full }, 'quantity', { value: 1 });
  const inherited = Object.assign(Object.create({ partial: true }), full);
  for (const input of [hidden, inherited]) {
    assert.throws(() => tryReturn(input), /TL0.*toàn đơn/);
  }
});
