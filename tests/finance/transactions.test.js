import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateFinance } from '../../lib/finance/index.js';
import { opening, cycle, event } from './fixtures.js';

const deposit = event(1, 'C1', 'deposit', { order: 'D1', amount: 50_000, account: 'cash' });
const delivery = { ...cycle[2], amount: 165_000 };
const sale = [cycle[0], deposit, cycle[1], delivery];
const cancel = event(2, 'H1', 'cancel', { order: 'D1' });
const refund = event(3, 'HC1', 'refund', { order: 'D1', amount: 20_000, account: 'cash' });
const credit = event(1, 'PN2', 'purchase', { amount: 600_000, paid: 0 });
const repay = event(2, 'TT2', 'paySupplier', { purchase: 'PN2', amount: 400_000, account: 'bank' });

test('Đơn 165.000đ cọc 50.000đ • cọc là nghĩa vụ, giao mới ghi doanh thu và còn thu 115.000đ', () => {
  const { totals: before } = calculateFinance({ opening, events: [deposit, deposit] });
  assert.equal(before.money, 10_050_000n);
  assert.equal(before.advances, 50_000n);
  assert.equal(before.netAssets, 10_000_000n);
  assert.deepEqual([before.revenue, before.profit, before.cod], [0n, 0n, 0n]);
  const { totals, outstanding } = calculateFinance({ opening, events: sale });
  assert.equal(totals.money, 4_050_000n);
  assert.equal(totals.advances, 0n);
  assert.equal(totals.revenue, 165_000n);
  assert.equal(totals.profit, 45_000n);
  assert.equal(totals.cod, 115_000n);
  assert.deepEqual(outstanding.cod, { D1: 115_000n });
  assert.deepEqual(outstanding.advances, {});
});

test('Hủy chưa hoàn không tự trừ tiền, hoàn 20.000đ rồi 30.000đ, không đụng cọc đơn khác', () => {
  const other = { ...deposit, key: 'C2', order: 'D2' };
  const events = [deposit, other, cancel];
  const cancelled = calculateFinance({ opening, events });
  assert.equal(cancelled.totals.money, 10_100_000n);
  assert.deepEqual(cancelled.outstanding.advances, { D1: 50_000n, D2: 50_000n });
  events.push(refund, refund);
  const partial = calculateFinance({ opening, events });
  assert.deepEqual(partial.outstanding.advances, { D1: 30_000n, D2: 50_000n });
  events.push({ ...refund, key: 'HC2', amount: 30_000 });
  const { totals, outstanding } = calculateFinance({ opening, events });
  assert.equal(totals.money, 10_050_000n);
  assert.equal(totals.netAssets, 10_000_000n);
  assert.equal(totals.profit, 0n);
  assert.deepEqual(outstanding.advances, { D2: 50_000n });
  for (const extra of [{ ...refund, key: 'HC3' }, { ...deposit, key: 'C3' }, cycle[1]]) {
    const afterRefund = { ...extra, at: '2026-01-04T10:00:00+07:00' };
    assert.throws(() => calculateFinance({ opening, events: [...events, afterRefund] }), /D1/);
  }
  assert.throws(() => calculateFinance({ opening, events: [deposit, refund] }), /D1/);
});

test('Xử lý khoản hoàn còn treo sau khi hủy trước mốc kiểm kê', () => {
  const snapshot = { ...opening, cash: 50_000, advances: { D1: 50_000 }, cancelledOrders: ['D1'] };
  const { totals } = calculateFinance({ opening: snapshot, events: [refund] });
  assert.equal(totals.advances, 30_000n);
  assert.equal(totals.cash, 30_000n);
  assert.equal(totals.netAssets, 10_000_000n);
});

test('Nhận trả cả đơn sau khi thu một phần COD • đảo đúng giao dịch, treo tiền khách đã trả', () => {
  const events = [...sale, event(4, 'DS2', 'settlement', {
    order: 'D1', gross: 40_000, fee: 5_000, net: 35_000, account: 'bank'
  })];
  const returned = event(5, 'TH1', 'return', { order: 'D1', delivery: 'GH1' });
  assert.throws(() => calculateFinance({ opening, events: [...events, { ...returned, delivery: 'GH2' }] }), /TH1/);
  events.push(returned);
  const { totals: t } = calculateFinance({ opening, events });
  assert.deepEqual([t.inventory, t.revenue, t.cogs, t.cod, t.advances], [6_000_000n, 0n, 0n, 0n, 90_000n]);
  assert.equal(t.profit, -5_000n);
  assert.equal(t.netAssets, 9_995_000n);
  assert.throws(() => calculateFinance({ opening, events: [...events, { ...returned, key: 'TH2' }] }), /TH2/);
  events.push(event(6, 'HC2', 'refund', { order: 'D1', amount: 90_000, account: 'bank' }));
  const { totals } = calculateFinance({ opening, events });
  assert.equal(totals.advances, 0n);
  assert.equal(totals.money, 3_995_000n);
  assert.equal(totals.profit, -5_000n);
});

test('Mua chịu rồi trả nhiều lần theo phiếu, không ghi chi phí hay tăng vốn lần nữa', () => {
  const before = calculateFinance({ opening, events: [credit] });
  assert.deepEqual(before.outstanding.supplierDebt, { PN2: 600_000n });
  assert.equal(before.totals.money, 10_000_000n);
  assert.equal(before.totals.inventory, 600_000n);
  assert.equal(before.totals.netAssets, 10_000_000n);
  const events = [credit, repay, repay];
  const after = calculateFinance({ opening, events });
  assert.equal(after.totals.supplierDebt, 200_000n);
  assert.equal(after.totals.money, 9_600_000n);
  assert.equal(after.totals.profit, 0n);
  assert.throws(() => calculateFinance({ opening, events: [...events, { ...repay, key: 'TT3' }] }), /TT3/);
  assert.throws(() => calculateFinance({ opening, events: [credit, { ...repay, purchase: 'PN1' }] }), /TT2/);
  const paid = calculateFinance({ opening, events: [...events, { ...repay, key: 'TT4', amount: 200_000 }] });
  assert.deepEqual(paid.outstanding.supplierDebt, {});
  assert.equal(paid.totals.money, 9_400_000n);
  assert.equal(paid.totals.inventory, 600_000n);
  assert.equal(paid.totals.netAssets, 10_000_000n);
});

test('Phí mua trả riêng làm tăng giá trị hàng, không cộng vào nợ nhà cung cấp', () => {
  const purchase = { ...credit, inboundPaid: 30_000, paid: 100_000, account: 'bank' };
  const { totals: t } = calculateFinance({ opening, events: [purchase] });
  assert.deepEqual([t.money, t.inventory, t.supplierDebt, t.expenses], [9_870_000n, 630_000n, 500_000n, 0n]);
  assert.equal(t.netAssets, 10_000_000n);
});

test('Góp, chuyển tiền, chi phí và rút vốn có diễn giải và tác động lãi khác nhau', () => {
  const events = [
    event(1, 'GV2', 'contribute', { amount: 800_000, account: 'bank' }),
    event(2, 'CQ1', 'transfer', { amount: 500_000, account: 'bank', to: 'cash' }),
    event(3, 'CP1', 'expense', { category: 'packaging', amount: 25_000, account: 'cash' }),
    event(4, 'CP2', 'expense', { category: 'advertising', amount: 30_000, account: 'bank' }),
    cycle[4]
  ];
  const { totals: t, journal } = calculateFinance({ opening, events });
  assert.deepEqual([t.cash, t.bank, t.money, t.contributed, t.withdrawn],
    [475_000n, 10_250_000n, 10_725_000n, 800_000n, 20_000n]);
  assert.deepEqual([t.expenses, t.profit, t.accumulatedProfit], [55_000n, -55_000n, -55_000n]);
  assert.equal(journal[2].changes.money, 0n);
  assert.equal(journal[3].source.category, 'packaging');
  assert.equal(journal[4].source.category, 'advertising');
});

test('Chặn sai quỹ, chuyển cùng quỹ, chi vượt quỹ, trả quá phiếu hoặc dùng cọc vượt tiền hàng', () => {
  for (const [reason, ...events] of [
    [/quỹ/, event(1, 'CQ', 'transfer', { account: 'bank', to: 'bank', amount: 100 })],
    [/quỹ/, event(1, 'CQ', 'transfer', { account: 'bank', to: 'other', amount: 100 })],
    [/quỹ/, event(1, 'GV', 'contribute', { account: 'debt', amount: 500 })],
    [/số dư/, event(1, 'CP', 'expense', { account: 'cash', category: 'other', amount: 1 })],
    [/phiếu nhập/, { ...credit, paid: 700_000, account: 'bank' }],
    [/cọc thừa/, cycle[0], { ...deposit, amount: 200_000 }, cycle[1], delivery]
  ]) {
    assert.throws(() => calculateFinance({ opening, events }), reason);
  }
});
