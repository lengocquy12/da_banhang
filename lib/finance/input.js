import { isDeepStrictEqual } from 'node:util';

export function check(ok, message) {
  if (!ok) throw new RangeError(message);
}

export function id(value, field) {
  check(typeof value === 'string' && value.length > 0 && value.trim() === value,
    `${field} cần mã nguồn hợp lệ`);
  return value;
}

export function vnd(value, field, { signed = false, positive = false } = {}) {
  check(typeof value === 'bigint' || Number.isSafeInteger(value), `${field} cần VND nguyên chính xác`);
  const amount = BigInt(value);
  check(signed || amount >= 0n, `${field} không được âm`);
  check(!positive || amount > 0n, `${field} phải lớn hơn 0`);
  return amount;
}

function timestamp(value, field) {
  const iso = /^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/;
  check(typeof value === 'string' && iso.test(value) && Number.isFinite(Date.parse(value)) &&
    new Date(value.slice(0, 10)).toISOString().slice(0, 10) === value.slice(0, 10),
    `${field} cần thời điểm ISO có múi giờ`);
  return Date.parse(value);
}

const returnFields = new Set(['key', 'type', 'at', 'order', 'delivery']);

function checkFullReturn(event) {
  const prototype = Object.getPrototypeOf(event);
  const reason = `${event.key} chỉ hỗ trợ trả toàn đơn`;
  check(prototype === Object.prototype || prototype === null, `${reason}, cần dữ liệu thuần`);
  for (const field of Reflect.ownKeys(event)) {
    check(returnFields.has(field), `${reason}, không hỗ trợ trường ${String(field)}`);
  }
  id(event.order, `${event.key}.order khi trả toàn đơn`);
  id(event.delivery, `${event.key}.delivery khi trả toàn đơn`);
}

export function period(asOf, events) {
  const cutoff = timestamp(asOf, 'opening.asOf');
  check(Array.isArray(events), 'events cần danh sách nghiệp vụ');
  const seen = new Map();
  const included = [];
  const excluded = [];
  for (const event of events) {
    const key = id(event.key, 'key');
    check(key !== 'opening', 'Khóa opening dành cho số dư đầu kỳ');
    const time = timestamp(event.at, `${key}.at`);
    if (time > cutoff && event.type === 'return') checkFullReturn(event);
    if (seen.has(key)) {
      check(isDeepStrictEqual(seen.get(key), event), `Xung đột khóa ${key}`);
      continue;
    }
    seen.set(key, event);
    if (time <= cutoff) excluded.push(key);
    else included.push({ time, event });
  }
  included.sort((a, b) => a.time - b.time);
  return { entries: included.map(item => item.event), excluded };
}
