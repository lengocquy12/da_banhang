import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateFinance } from '../../lib/finance/index.js';
import { opening, cycle, event } from './fixtures.js';

test('Vốn 10 triệu • kiểm tra riêng từng mốc nhập 100 bộ, bán 2 bộ, thu COD và rút vốn', () => {
  const expected = [
    // Tiền, hàng thuộc shop, COD, tài sản ròng, doanh thu, giá vốn đã bán, phí, lãi
    [10_000_000n,         0n,       0n, 10_000_000n,       0n,       0n,      0n,       0n],
    [ 4_000_000n, 6_000_000n,       0n, 10_000_000n,       0n,       0n,      0n,       0n],
    [ 4_000_000n, 6_000_000n,       0n, 10_000_000n,       0n,       0n,      0n,       0n],
    [ 4_000_000n, 5_880_000n, 240_000n, 10_120_000n, 240_000n, 120_000n,      0n, 120_000n],
    [ 4_220_000n, 5_880_000n,       0n, 10_100_000n, 240_000n, 120_000n, 20_000n, 100_000n],
    [ 4_200_000n, 5_880_000n,       0n, 10_080_000n, 240_000n, 120_000n, 20_000n, 100_000n]
  ];
  for (const [step, values] of expected.entries()) {
    const { totals: t } = calculateFinance({ opening, events: cycle.slice(0, step) });
    assert.deepEqual([t.money, t.inventory, t.cod, t.netAssets, t.revenue, t.cogs, t.expenses, t.profit],
      values, `Bước ${step}`);
    assert.equal(t.accumulatedProfit, values[7]);
  }
});

test('Truy ngược chênh lệch tài sản và lãi về đơn, lần giao, phiếu xuất, đối soát, rút vốn', () => {
  const { journal } = calculateFinance({ opening, events: cycle });
  const trace = field => journal.filter(row => row.changes[field] !== 0n)
    .map(row => [row.source.key, row.changes[field]]);
  assert.deepEqual(trace('profit'), [['GH1', 120_000n], ['DS1', -20_000n]]);
  assert.deepEqual(trace('netAssets'), [
    ['opening', 10_000_000n], ['GH1', 120_000n], ['DS1', -20_000n], ['R1', -20_000n]
  ]);
  assert.equal(journal[2].source.cost, 120_000);
  assert.equal(journal[3].handoverKey, 'PX1');
  assert.equal(journal[3].source.order, 'D1');
  assert.equal(journal[4].source.gross, 240_000);
  assert.equal(journal[4].changes.money, 220_000n);
  assert.equal(journal[4].changes.cod, -240_000n);
});

test('Cùng khóa và nội dung dù đảo thứ tự trường chỉ tính một lần, khác tiền thì từ chối', () => {
  const replay = { net: 220_000, ...cycle[3] };
  const result = calculateFinance({ opening, events: cycle });
  assert.deepEqual(calculateFinance({ opening, events: [...cycle, replay] }), result);
  assert.throws(() => calculateFinance({ opening, events: [...cycle, { ...replay, fee: 1, net: 239_999 }] }),
    /Xung đột.*DS1/);
});

test('Hai phiếu mua có cùng giá trị nhưng khác khóa đều được ghi', () => {
  const buy = { ...cycle[0], amount: 100_000, paid: 100_000 };
  const { totals } = calculateFinance({ opening, events: [buy, { ...buy, key: 'PN2' }] });
  assert.equal(totals.inventory, 200_000n);
  assert.equal(totals.money, 9_800_000n);
});

test('Giá vốn tại bàn giao giữ nguyên dù nhập thêm trước khi giao thành công', () => {
  const events = [cycle[0], cycle[1],
    event(2, 'PN2', 'purchase', { amount: 200_000, paid: 200_000, account: 'bank' }), cycle[2]];
  const { totals } = calculateFinance({ opening, events });
  assert.equal(totals.inventory, 6_080_000n);
  assert.equal(totals.cogs, 120_000n);
});

test('Chặn sai số đối soát, sai đơn, thu lố và giao lại dù dùng một khóa khác', () => {
  const prefix = cycle.slice(0, 3);
  for (const bad of [
    { ...cycle[3], net: 240_000 }, { ...cycle[3], order: 'D2' },
    { ...cycle[3], gross: 241_000, net: 221_000 }, { ...cycle[2], key: 'GH2' }
  ]) {
    assert.throws(() => calculateFinance({ opening, events: [...prefix, bad] }), /DS1|GH2/);
  }
  assert.throws(() => calculateFinance({ opening, events: [cycle[2]] }), /GH1/);
});
