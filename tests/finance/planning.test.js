import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateFinance } from '../../lib/finance/index.js';
import { opening, cycle, event } from './fixtures.js';

const funds = { purchase: 6_000_000, operations: 0, marketing: 0, reserve: 0, personal: 0 };
const policy = {
  minimumReserve: 500_000, upcoming: 0,
  rates: { purchase: 50, operations: 0, marketing: 10, reserve: 20, personal: 20 }
};

test('Chỉ phân bổ lãi đã thu, phí hãng đã trừ không trừ lần hai, rút tiền giảm đúng quỹ', () => {
  const snapshot = { ...opening, funds };
  const at = count => calculateFinance({ opening: snapshot, events: cycle.slice(0, count), policy });
  const pending = at(3);
  assert.equal(pending.totals.profit, 120_000n);
  assert.equal(pending.plan.available, 3_500_000n);
  assert.equal(pending.plan.distributable, 0n);
  assert.deepEqual(pending.plan.limits, { purchase: 0n, withdraw: 0n });

  const received = at(4);
  assert.equal(received.plan.distributable, 100_000n);
  assert.deepEqual(received.plan.allocation,
    { purchase: 50_000n, operations: 0n, marketing: 10_000n, reserve: 20_000n, personal: 20_000n });
  assert.deepEqual(received.plan.limits, { purchase: 50_000n, withdraw: 20_000n });
  assert.equal(received.plan.available, 3_720_000n);
  assert.equal(received.totals.money, 4_220_000n);
  assert.equal(received.totals.profit, 100_000n);
  const withdrawn = at(5);
  assert.equal(withdrawn.plan.remaining.personal, 0n);
  assert.equal(withdrawn.plan.remaining.purchase, 50_000n);
  assert.equal(withdrawn.plan.limits.withdraw, 0n);
  assert.equal(withdrawn.totals.profit, 100_000n);
});

test('Còn COD dù chỉ một phần thì chưa chia lãi của chính đơn đó', () => {
  const events = [...cycle.slice(0, 4),
    event(5, 'PX2', 'handover', { order: 'D2', cost: 60_000 }),
    event(6, 'GH2', 'delivered', { order: 'D2', amount: 120_000 }),
    event(7, 'DS2', 'settlement', { order: 'D2', gross: 110_000, net: 110_000, fee: 0, account: 'bank' })
  ];
  const { totals, plan } = calculateFinance({ opening: { ...opening, funds }, events, policy });
  assert.equal(totals.profit, 160_000n);
  assert.equal(totals.cod, 10_000n);
  assert.deepEqual(plan.pendingMargins, { D2: 60_000n });
  assert.equal(plan.distributable, 100_000n);
  assert.equal(plan.limits.withdraw, 20_000n);
});

test('Bảo lưu toàn bộ cọc, nợ và khoản sắp trả, hiển thị số thiếu sau dự phòng', () => {
  const snapshot = {
    ...opening, funds: { ...funds, personal: 100_000 }, bank: 850_000,
    otherPayables: 50_000, advances: { D1: 80_000 }, supplierDebt: { PN1: 250_000 },
    cod: { D2: 500_000 }, inventory: 1_000_000
  };
  const config = { ...policy, upcoming: 100_000 };
  const { plan } = calculateFinance({ opening: snapshot, policy: config });
  assert.equal(plan.available, 0n);
  assert.equal(plan.shortfall, 130_000n);
  assert.deepEqual(plan.limits, { purchase: 0n, withdraw: 0n });
  const paid = calculateFinance({ opening: snapshot, policy: config, events: [
    event(2, 'TT1', 'paySupplier', { purchase: 'PN1', amount: 250_000, account: 'bank' })
  ] });
  assert.equal(paid.plan.shortfall, 130_000n);
  assert.equal(paid.plan.remaining.purchase, 5_750_000n);
});

test('Giữ quỹ vận hành và marketing, không dùng cùng tiền cho cả nhập và rút', () => {
  const budgets = { purchase: 120_000, operations: 50_000, marketing: 30_000, reserve: 550_000, personal: 70_000 };
  const snapshot = { ...opening, funds: budgets, bank: 790_000 };
  const { plan } = calculateFinance({ opening: snapshot, policy });
  assert.equal(plan.reserve, 550_000n);
  assert.equal(plan.available, 240_000n);
  assert.deepEqual(plan.limits, { purchase: 120_000n, withdraw: 40_000n });
  const events = [event(1, 'QC', 'expense', { account: 'bank', category: 'advertising', amount: 25_000 })];
  const spent = calculateFinance({ opening: snapshot, policy, events });
  assert.equal(spent.plan.remaining.marketing, 5_000n);
  assert.deepEqual(spent.plan.limits, { purchase: 120_000n, withdraw: 40_000n });
});

test('Ngân sách cá nhân âm vẫn hiện số âm, không đề xuất rút', () => {
  const snapshot = { ...opening, funds: { ...funds, personal: -10_000 } };
  const { plan } = calculateFinance({ opening: snapshot, policy });
  assert.equal(plan.remaining.personal, -10_000n);
  assert.equal(plan.limits.withdraw, 0n);
  assert.equal(plan.limits.purchase, 6_000_000n);
});

test('Mua chịu chiếm ngân sách ngay, trả nợ sau đó không giảm hạn mức lần thứ hai', () => {
  const snapshot = { ...opening, funds: { ...funds, purchase: 1_000_000 } };
  const events = [
    event(1, 'PN1', 'purchase', { account: 'bank', amount: 600_000, paid: 100_000 }),
    event(2, 'TT1', 'paySupplier', { account: 'bank', purchase: 'PN1', amount: 200_000 }),
    event(3, 'TT2', 'paySupplier', { account: 'bank', purchase: 'PN1', amount: 300_000 })
  ];
  for (const count of [1, 2, 3]) {
    const { plan } = calculateFinance({ opening: snapshot, policy, events: events.slice(0, count) });
    assert.equal(plan.available, 8_900_000n);
    assert.equal(plan.remaining.purchase, 400_000n);
    assert.equal(plan.limits.purchase, 400_000n);
  }
});

test('Thiếu một quỹ không làm mất khoản dự phòng đã biết hoặc tự coi dự phòng trống bằng 0', () => {
  const partial = { ...funds, personal: null, reserve: 750_000 };
  const { plan } = calculateFinance({ opening: { ...opening, funds: partial }, policy });
  assert.equal(plan.limits, null);
  assert.equal(plan.available, 9_250_000n);
  const incomplete = { ...funds, reserve: null };
  assert.equal(calculateFinance({ opening: { ...opening, funds: incomplete }, policy }).plan.available, null);
});

test('Thiếu cấu hình hay số dư quỹ phải nêu khoản thiếu, không tự đề xuất', () => {
  const snapshot = { ...opening, funds };
  for (const [initial, config, reason] of [
    [snapshot, undefined, 'policy.minimumReserve'],
    [snapshot, { ...policy, upcoming: null }, 'policy.upcoming'],
    [snapshot, { ...policy, rates: null }, 'policy.rates'],
    [opening, policy, 'opening.funds'],
    [{ ...snapshot, funds: { ...funds, personal: null } }, policy, 'opening.funds.personal']
  ]) {
    const { plan } = calculateFinance({ opening: initial, policy: config });
    assert.equal(plan.limits, null, reason);
    assert.ok(plan.missing.includes(reason));
  }
  const simple = calculateFinance({ opening, policy: { minimumReserve: 1_000_000, upcoming: 0 } });
  assert.equal(simple.plan.available, 9_000_000n);
  assert.equal(simple.plan.allocation, null);
  assert.equal(calculateFinance({ opening }).plan.available, null);
});

test('Thiếu số dư tiền hoặc giá vốn đã bán chặn hạn mức, không làm mất những chỉ tiêu độc lập', () => {
  const snapshot = { ...opening, funds };
  const unknownCash = calculateFinance({ opening: { ...snapshot, cash: null }, policy });
  assert.equal(unknownCash.plan.limits, null);
  assert.equal(unknownCash.plan.available, null);
  assert.equal(unknownCash.totals.profit, 0n);
  const events = [cycle[0], { ...cycle[1], cost: null }, cycle[2], cycle[3]];
  const unknownCost = calculateFinance({ opening: snapshot, policy, events });
  assert.equal(unknownCost.plan.limits, null);
  assert.equal(unknownCost.plan.allocation, null);
  assert.equal(unknownCost.plan.distributable, null);
  assert.equal(unknownCost.totals.money, 4_220_000n);
});

test('Chia đúng cả đồng lẻ theo phần dư lớn nhất và thứ tự cố định, từ chối sai tỷ lệ', () => {
  const snapshot = { ...opening, funds };
  const events = [cycle[0], cycle[1], { ...cycle[2], amount: 120_003 },
    { ...cycle[3], gross: 120_003, fee: 0, net: 120_003 }];
  const { plan } = calculateFinance({ opening: snapshot, events, policy });
  assert.deepEqual(plan.allocation, { purchase: 1n, operations: 0n, marketing: 0n, reserve: 1n, personal: 1n });
  const tie = { ...policy, rates: { purchase: 50, operations: 0, marketing: 0, reserve: 0, personal: 50 } };
  assert.equal(calculateFinance({ opening: snapshot, events, policy: tie }).plan.allocation.purchase, 2n);
  for (const rates of [
    { ...policy.rates, purchase: 51 }, { ...policy.rates, marketing: -1, purchase: 61 },
    { ...policy.rates, reserve: 20.5 }, { ...policy.rates, other: 1 }
  ]) {
    assert.throws(() => calculateFinance({ opening: snapshot, policy: { ...policy, rates } }), /rates/);
  }
});
