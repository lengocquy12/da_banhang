import { check, vnd } from './input.js';

export const names = ['purchase', 'operations', 'marketing', 'reserve', 'personal'];
const positive = n => n > 0n ? n : 0n;
const min = (a, b) => a < b ? a : b;
const byFund = read => Object.fromEntries(names.map(name => [name, read(name)]));
const complete = values => values && !Object.values(values).includes(null);

function split(amount, rates) {
  const shares = byFund(name => amount * rates[name] / 100n);
  const remainder = name => Number(amount * rates[name] % 100n);
  const priority = [...names].sort((a, b) => remainder(b) - remainder(a));
  const leftover = amount - Object.values(shares).reduce((sum, share) => sum + share, 0n);
  // Phần lẻ luôn nhỏ hơn số quỹ. Giữ thứ tự names khi hai phần dư bằng nhau.
  for (let i = 0; i < leftover; i++) shares[priority[i]]++;
  return shares;
}

function spending(journal, cod) {
  const spent = byFund(() => 0n);
  const pending = new Map();
  for (const { source, changes } of journal) {
    switch (source.reverses ?? source.type) {
      case 'purchase':
      case 'paySupplier':
        spent.purchase -= changes.money;
        break;
      case 'expense':
        spent[source.category === 'advertising' ? 'marketing' : 'operations'] += changes.expenses;
        break;
      case 'withdraw':
        spent.personal += changes.withdrawn;
        break;
      case 'return':
      case 'delivered':
        // Chờ thu đủ COD mới chia lãi của đơn. Lỗ phát sinh vẫn phải tính ngay.
        if (Object.hasOwn(cod, source.order)) {
          const prior = pending.get(source.order);
          pending.set(source.order, changes.profit === null || prior === null ? null : (prior ?? 0n) + changes.profit);
        }
        break;
    }
  }
  for (const [order, profit] of pending) if (profit !== null) pending.set(order, positive(profit));
  return { spent, pendingMargins: Object.fromEntries(pending) };
}

/** Dự toán độc lập, không tạo bút toán hay sửa số dư. */
export function planFunds({ totals, journal, outstanding }, funds, policy) {
  const missing = [];
  function read(value, field, signed = false) {
    if (value != null) return vnd(value, field, { signed });
    missing.push(field);
    return null;
  }
  function readFunds(values, field, signed) {
    if (values == null) {
      missing.push(field);
      return null;
    }
    check(Object.keys(values).every(name => names.includes(name)), `${field} có quỹ không hợp lệ`);
    return byFund(name => read(values[name], `${field}.${name}`, signed));
  }

  const minimumReserve = read(policy?.minimumReserve, 'policy.minimumReserve');
  const upcoming = read(policy?.upcoming, 'policy.upcoming');
  const configured = readFunds(policy?.rates, 'policy.rates', false);
  const rates = complete(configured) ? configured : null;
  const initial = readFunds(funds, 'opening.funds', true);
  if (rates) {
    check(Object.values(rates).reduce((sum, rate) => sum + rate, 0n) === 100n,
      'Tổng policy.rates phải bằng 100%');
  }

  const { spent, pendingMargins } = spending(journal, {...outstanding.cod, ...outstanding.customerDebt});
  const distributable = totals.profit === null ? null :
    positive(Object.values(pendingMargins).reduce((profit, margin) => profit - margin, totals.profit));
  const allocation = rates && distributable !== null ? split(distributable, rates) : null;
  const remaining = complete(initial) && allocation ?
    byFund(name => initial[name] + allocation[name] - spent[name]) : null;
  // Khi trả nợ, phần cam kết chuyển thành chi thực tế trên cùng một quỹ.
  if (remaining) remaining.purchase -= totals.supplierDebt;

  // Quỹ dự phòng đã gồm mức tối thiểu. Chỉ giữ phần cao hơn, không trừ hai lần.
  const fundReserve = initial?.reserve === null ? null : (initial?.reserve ?? 0n) + (allocation?.reserve ?? 0n);
  const reserve = minimumReserve === null || fundReserve === null ? null :
    minimumReserve + positive(fundReserve - minimumReserve);
  const { money, advances, supplierDebt, otherPayables } = totals;
  const afterReserve = [money, otherPayables, upcoming, reserve].includes(null) ? null :
    money - advances - supplierDebt - otherPayables - upcoming - reserve;
  const available = afterReserve === null ? null : positive(afterReserve);
  const shortfall = afterReserve === null ? null : positive(-afterReserve);
  let limits = null;
  if (remaining && available !== null && totals.netAssets !== null) {
    const pool = positive(available - positive(remaining.operations) - positive(remaining.marketing));
    const purchase = min(positive(remaining.purchase), pool);
    limits = { purchase, withdraw: min(positive(remaining.personal), pool - purchase) };
  }
  return { minimumReserve, upcoming, rates, reserve, available, shortfall, pendingMargins,
    distributable, allocation, spent, remaining, limits, missing };
}
