import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateFinance } from '../../lib/finance/index.js';
import { opening, cycle, event } from './fixtures.js';

test('Sau nhiều vòng bán, bỏ qua phiếu mua, góp và cọc đã chốt, kể cả đúng mốc kiểm kê', () => {
  const snapshot = {
    ...opening, asOf: '2026-01-02T03:00:00Z', cash: 500_000, bank: 3_000_000, inventory: 7_000_000,
    advances: { D1: 50_000 }, cod: { D2: 300_000 }, supplierDebt: { PN0: 200_000 },
    otherAssets: 100_000, otherReceivables: 20_000, otherPayables: 10_000,
    contributed: 800_000, withdrawn: 300_000, inTransit: { D1: { key: 'PX1', cost: 120_000 } }
  };
  const events = [
    event(1, 'GV1', 'contribute', { amount: 800_000, account: 'bank' }),
    cycle[0], event(2, 'C1', 'deposit', { order: 'D1', amount: 50_000, account: 'cash' }),
    cycle[1], cycle[2], event(4, 'DS2', 'settlement', {
      order: 'D2', gross: 300_000, fee: 10_000, net: 290_000, account: 'bank'
    })
  ];
  const { journal, totals: t, excluded } = calculateFinance({ opening: snapshot, events });
  assert.deepEqual(excluded, ['GV1', 'PN1', 'C1', 'PX1']);
  assert.deepEqual(journal.map(row => row.source.key), ['opening', 'GH1', 'DS2']);
  assert.equal(t.money, 3_790_000n);
  assert.equal(t.inventory, 6_880_000n);
  assert.equal(t.advances, 0n);
  assert.equal(t.cod, 190_000n);
  assert.equal(t.supplierDebt, 200_000n);
  assert.equal(t.netAssets, 10_770_000n);
  assert.equal(t.profit, 110_000n);
  assert.equal(t.accumulatedProfit, 270_000n);
});

test('Thiếu lịch sử góp hoặc rút chỉ chặn lãi tích lũy, vẫn tính được lãi từ ngày kiểm kê', () => {
  for (const field of ['contributed', 'withdrawn', 'initialCapital']) {
    const { totals, missing } = calculateFinance({ opening: { ...opening, [field]: null }, events: cycle });
    assert.ok(missing.includes(`opening.${field}`));
    assert.equal(totals.netAssets, 10_080_000n);
    assert.equal(totals.accumulatedProfit, null);
    assert.equal(totals.profit, 100_000n);
  }
});

test('Thiếu giá vốn đầu kỳ chặn giá trị hàng và tài sản ròng, không che lãi của dòng giao đã rõ vốn', () => {
  const { totals, missing } = calculateFinance({ opening: { ...opening, inventory: null }, events: cycle });
  assert.ok(missing.includes('opening.inventory'));
  assert.equal(totals.inventory, null);
  assert.equal(totals.netAssets, null);
  assert.equal(totals.accumulatedProfit, null);
  assert.equal(totals.profit, 100_000n);
});

test('Thiếu vốn xuất không thay bằng giá bán hay số 0, vẫn biết doanh thu và COD', () => {
  const unknown = { ...cycle[1], cost: null };
  const { totals: t, missing } = calculateFinance({ opening, events: [cycle[0], unknown, cycle[2]] });
  assert.ok(missing.includes('PX1.cost'));
  assert.deepEqual([t.money, t.revenue, t.cod], [4_000_000n, 240_000n, 240_000n]);
  for (const field of ['inventory','netAssets','profit','cogs','accumulatedProfit']) {
    assert.equal(t[field], null, field);
  }
  const free = calculateFinance({ opening, events: [{ ...unknown, cost: 0 }, cycle[2]] });
  assert.equal(free.totals.profit, 240_000n);
  assert.equal(free.totals.cogs, 0n);
  assert.equal(free.totals.netAssets, 10_240_000n);
});

test('Tổng hợp VND chính xác ngoài miền số nguyên an toàn của Number', () => {
  const snapshot = { ...opening, bank: 9_007_199_254_740_993n, cash: 2 };
  const { totals } = calculateFinance({ opening: snapshot, events: [cycle[0]] });
  assert.equal(totals.money, 9_007_199_248_740_995n);
  assert.equal(totals.netAssets, 9_007_199_254_740_995n);
  for (const invalid of [1.01, -1, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, true, '']) {
    assert.throws(() => calculateFinance({ opening: { ...opening, bank: invalid } }), /opening.bank/);
  }
});

test('Chặn thời điểm thiếu múi giờ, ngày sai, khóa trống và nghiệp vụ không hỗ trợ', () => {
  for (const changes of [
    { at: '2026-01-10T10:00:00' }, { at: '2026-02-30T10:00:00+07:00' },
    { key: '   ' }, { key: 'opening' }, { type: 'not-supported' }
  ]) {
    assert.throws(() => calculateFinance({ opening, events: [{ ...cycle[0], ...changes }] }));
  }
});

test('Xử lý theo thời điểm, không sửa mảng đầu vào hay dùng chung đối tượng với nhật ký', () => {
  const events = structuredClone(cycle).reverse();
  const result = calculateFinance({ opening, events });
  assert.equal(result.totals.profit, 100_000n);
  assert.deepEqual(events, [...cycle].reverse());
  events[0].amount = 3;
  assert.equal(result.journal.at(-1).source.amount, 20_000);
});

test('Không dùng lại khóa phiếu kho đầu kỳ cho giao dịch sau mốc hoặc cho hai đơn khác nhau', () => {
  const snapshot = {
    ...opening, inventory: 700_000, supplierDebt: { PN1: 600_000 }, inTransit: { D1: { key: 'PX1', cost: 100_000 } }
  };
  const paid = event(1, 'TT1', 'paySupplier', { account: 'bank', purchase: 'PN1', amount: 600_000 });
  assert.throws(() => calculateFinance({ opening: snapshot, events: [paid, cycle[0]] }), /PN1/);
  assert.throws(() => calculateFinance({ opening: snapshot, events: [{ ...cycle[1], order: 'D2' }] }), /PX1/);
  const duplicate = { ...snapshot, inTransit: { ...snapshot.inTransit, D2: { key: 'PX1', cost: 99_000 } } };
  assert.throws(() => calculateFinance({ opening: duplicate }), /PX1/);
});
