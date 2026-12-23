import { check, id, period, vnd } from './input.js';
import { planFunds } from './planning.js';

const openingFields = [
  'cash', 'bank', 'inventory', 'otherReceivables', 'otherAssets', 'otherPayables',
  'initialCapital', 'contributed', 'withdrawn'
];

// Chỉ tiêu thiếu căn cứ được giữ là null qua mọi lần cộng tiếp theo.
function add(...amounts) {
  return amounts.includes(null) ? null : amounts.reduce((sum, amount) => sum + amount, 0n);
}

function minus(amount) {
  return amount === null ? null : -amount;
}

export function changes(delta) {
  const d = {
    cash: 0n, bank: 0n, inventory: 0n, cod: 0n, advances: 0n, supplierDebt: 0n,
    transit: 0n, customerDebt: 0n,
    otherReceivables: 0n, otherAssets: 0n, otherPayables: 0n,
    initialCapital: 0n, contributed: 0n, withdrawn: 0n, revenue: 0n, cogs: 0n, expenses: 0n,
    ...delta
  };
  d.money = add(d.cash, d.bank);
  d.netAssets = add(d.money, d.inventory, d.cod, d.customerDebt, d.otherReceivables, d.otherAssets,
    minus(d.advances), minus(d.supplierDebt), minus(d.otherPayables));
  d.profit = add(d.revenue, minus(d.cogs), minus(d.expenses));
  d.accumulatedProfit = add(d.netAssets, minus(d.initialCapital), minus(d.contributed), d.withdrawn);
  return d;
}

function openingItems(items, field) {
  check(items && Object.getPrototypeOf(items) === Object.prototype, `Cần đối chiếu opening.${field}`);
  const balances = new Map();
  for (const [key, amount] of Object.entries(items)) {
    balances.set(id(key, field), vnd(amount, `opening.${field}.${key}`, { positive: true }));
  }
  return balances;
}

function accountOf(event) {
  check(['cash', 'bank'].includes(event.account), `${event.key} cần quỹ tiền mặt hoặc ngân hàng`);
  return event.account;
}

function reduceBalance(items, reference, amount, message) {
  const due = items.get(reference) ?? 0n;
  check(amount <= due, message);
  if (amount === due) items.delete(reference);
  else items.set(reference, due - amount);
}

/** Tính lại độc lập từ một lần kiểm kê và nghiệp vụ của cùng một shop. */
export function calculateFinance({ opening, events = [], policy }) {
  const { entries, excluded } = period(opening.asOf, events);
  const missing = [];
  const journal = [];
  const totals = changes({});
  const cod = openingItems(opening.cod, 'cod');
  const advances = openingItems(opening.advances, 'advances');
  const supplierDebt = openingItems(opening.supplierDebt, 'supplierDebt');
  const openingKeys = new Set(supplierDebt.keys());
  const shipments = new Map();
  let knownInTransit = 0n;
  const cancelled = new Set(opening.cancelledOrders ?? []);
  const closed = new Set([...cod.keys(), ...cancelled]);
  for (const order of cod.keys()) {
    check(!advances.has(order) && !cancelled.has(order), `Đơn ${order} mâu thuẫn với COD đầu kỳ`);
  }

  function measured(value, field) {
    if (value != null) return vnd(value, field);
    missing.push(field);
    return null;
  }

  function handover(order, key, value, inventory) {
    const cost = measured(value, `${key}.cost`);
    // Phần đã biết là cận dưới ngay cả khi một phiếu khác chưa có giá vốn.
    if (cost !== null) knownInTransit += cost;
    check(inventory === null || knownInTransit <= inventory,
      `Phiếu ${key} của đơn ${order} đưa tổng vốn đang giao đã biết lên ${knownInTransit}đ, vượt vốn hàng thuộc shop ${inventory}đ`);
    shipments.set(order, { key, cost });
  }

  function closeOrder(order) {
    const cost = shipments.get(order)?.cost;
    if (cost != null) knownInTransit -= cost;
    closed.add(order);
  }

  function post(source, delta, links = {}) {
    const row = changes(delta);
    for (const field of Object.keys(totals)) totals[field] = add(totals[field], row[field]);
    for (const field of ['cash', 'bank', 'inventory']) {
      check(totals[field] === null || totals[field] >= 0n, `${source.key} vượt số dư ${field}`);
    }
    journal.push({ source: structuredClone(source), changes: row, ...links });
  }

  const initial = {};
  for (const field of openingFields) initial[field] = measured(opening[field], `opening.${field}`);
  for (const [order, shipment] of Object.entries(opening.inTransit ?? {})) {
    const key = id(shipment.key, `opening.inTransit.${order}.key`);
    check(!openingKeys.has(key), `Trùng khóa phiếu đầu kỳ ${key}`);
    openingKeys.add(key);
    check(!closed.has(order), `Đơn ${order} đã kết thúc trước kiểm kê`);
    handover(id(order, 'order'), key, shipment.cost, initial.inventory);
  }
  post({ ...opening, key: 'opening', type: 'opening', at: opening.asOf }, {
    ...initial, cod: add(...cod.values()), advances: add(...advances.values()),
    supplierDebt: add(...supplierDebt.values())
  });

  for (const e of entries) {
    const { key, order } = e;
    check(!openingKeys.has(key), `Khóa ${key} đã thuộc phiếu đầu kỳ`);
    const amount = () => vnd(e.amount, `${key}.amount`, { positive: true });
    if (['deposit', 'cancel', 'handover', 'delivered'].includes(e.type)) {
      id(order, `${key}.order`);
      check(!closed.has(order), `${key} không hợp lệ vì đơn ${order} đã kết thúc`);
    }
    switch (e.type) {
      case 'purchase': {
        const value = amount();
        const paid = vnd(e.paid, `${key}.paid`);
        const inbound = vnd(e.inboundPaid === undefined ? 0 : e.inboundPaid, `${key}.inboundPaid`);
        check(paid <= value, `${key} cần kiểm tra phiếu nhập`);
        if (value > paid) supplierDebt.set(key, value - paid);
        const payment = paid + inbound;
        const delta = { inventory: value + inbound, supplierDebt: value - paid };
        if (payment > 0n) delta[accountOf(e)] = -payment;
        post(e, delta);
        break;
      }
      case 'paySupplier': {
        const value = amount();
        reduceBalance(supplierDebt, e.purchase, value, `${key} vượt nợ trên phiếu ${e.purchase}`);
        post(e, { [accountOf(e)]: -value, supplierDebt: -value });
        break;
      }
      case 'deposit': {
        const value = amount();
        advances.set(order, (advances.get(order) ?? 0n) + value);
        post(e, { [accountOf(e)]: value, advances: value });
        break;
      }
      case 'cancel': {
        cancelled.add(order);
        closeOrder(order);
        post(e, {});
        break;
      }
      case 'refund': {
        const value = amount();
        check(cancelled.has(order), `${key} cần lệnh hủy hoặc nhận trả đơn ${order}`);
        reduceBalance(advances, order, value, `${key} vượt số phải hoàn đơn ${order}`);
        post(e, { [accountOf(e)]: -value, advances: -value });
        break;
      }
      case 'handover': {
        check(!shipments.has(order), `${key} trùng đơn đã giao hãng`);
        handover(order, key, e.cost, totals.inventory);
        post(e, {});
        break;
      }
      case 'delivered': {
        const shipment = shipments.get(order);
        check(shipment, `${key} cần phiếu bàn giao trước khi ghi doanh thu`);
        const value = amount();
        const deposit = advances.get(order) ?? 0n;
        check(value >= deposit, `${key} cần xử lý cọc thừa trước khi giao`);
        advances.delete(order);
        if (value > deposit) cod.set(order, value - deposit);
        shipment.delivery = key;
        shipment.revenue = value;
        closeOrder(order);
        post(e, { inventory: minus(shipment.cost), cogs: shipment.cost,
          revenue: value, advances: -deposit, cod: value - deposit }, { handoverKey: shipment.key });
        break;
      }
      case 'settlement': {
        const gross = vnd(e.gross, `${key}.gross`, { positive: true });
        const fee = vnd(e.fee, `${key}.fee`);
        const net = vnd(e.net, `${key}.net`);
        check(gross === net + fee, `${key} sai đối soát COD`);
        reduceBalance(cod, order, gross, `${key} vượt COD của đơn ${order}`);
        post(e, { [accountOf(e)]: net, cod: -gross, expenses: fee });
        break;
      }
      case 'return': {
        const shipment = shipments.get(order);
        check(shipment?.delivery && shipment.delivery === e.delivery && !cancelled.has(order),
          `${key} cần tham chiếu đúng lần giao chưa nhận trả`);
        const pending = cod.get(order) ?? 0n;
        const refund = shipment.revenue - pending;
        cod.delete(order);
        if (refund > 0n) advances.set(order, refund);
        cancelled.add(order);
        post(e, { inventory: shipment.cost, cogs: minus(shipment.cost),
          revenue: -shipment.revenue, cod: -pending, advances: refund }, { handoverKey: shipment.key });
        break;
      }
      case 'contribute': {
        const value = amount();
        post(e, { [accountOf(e)]: value, contributed: value });
        break;
      }
      case 'withdraw': {
        const value = amount();
        post(e, { [accountOf(e)]: -value, withdrawn: value });
        break;
      }
      case 'transfer': {
        const value = amount();
        check(['cash', 'bank'].includes(e.to) && e.to !== e.account, `${key} cần hai quỹ khác nhau`);
        post(e, { [accountOf(e)]: -value, [e.to]: value });
        break;
      }
      case 'expense': {
        const value = amount();
        id(e.category, `${key}.category`);
        post(e, { [accountOf(e)]: -value, expenses: value });
        break;
      }
      default:
        throw new RangeError(`${key} có loại nghiệp vụ chưa hỗ trợ`);
    }
  }
  const outstanding = {
    cod: Object.fromEntries(cod),
    advances: Object.fromEntries(advances),
    supplierDebt: Object.fromEntries(supplierDebt)
  };
  const report = { totals, journal, outstanding, missing, excluded };
  return { ...report, plan: planFunds(report, opening.funds, policy) };
}
