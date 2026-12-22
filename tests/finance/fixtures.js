// Dữ liệu giả. Không suy số dư của shop từ mốc vốn lịch sử này.
export const opening = {
  asOf: '2026-01-01T00:00:00+07:00',
  cash: 0, bank: 10_000_000, inventory: 0,
  cod: {}, advances: {}, supplierDebt: {},
  otherReceivables: 0, otherAssets: 0, otherPayables: 0,
  initialCapital: 10_000_000, contributed: 0, withdrawn: 0
};

export function event(day, key, type, fields) {
  const at = `2026-01-${String(day).padStart(2, '0')}T10:00:00+07:00`;
  return { key, type, at, ...fields };
}

export const cycle = [
  event(1, 'PN1', 'purchase', { amount: 6_000_000, paid: 6_000_000, account: 'bank' }),
  event(2, 'PX1', 'handover', { order: 'D1', cost: 120_000 }),
  event(3, 'GH1', 'delivered', { order: 'D1', amount: 240_000 }),
  event(4, 'DS1', 'settlement', { order: 'D1', gross: 240_000, fee: 20_000, net: 220_000, account: 'bank' }),
  event(5, 'R1', 'withdraw', { amount: 20_000, account: 'bank' })
];
