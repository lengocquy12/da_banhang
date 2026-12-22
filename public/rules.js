// Dùng cùng quy tắc ở trình duyệt và khi kiểm tra lại thao tác trên server.
export const fold = value => String(value || '').normalize('NFD').replace(/\p{M}/gu, '')
  .toLowerCase().replaceAll('đ', 'd').trim().replace(/\s+/g, ' ');
export const shopPrice = variant => variant.livePrice ?? variant.price;
export const describe = v => [v.code, v.name, v.color, v.size && 'size ' + v.size].filter(Boolean).join(' · ');
export const money = value => new Intl.NumberFormat('vi-VN').format(value) + 'đ';

export function searchCatalog(catalog, query) {
  return catalog.filter(v => fold([v.code, v.name, ...v.aliases, v.sku, v.color, v.size].join(' ')).includes(fold(query)));
}

function phrase(text, value) {
  return Boolean(value) && (' ' + text + ' ').includes(' ' + fold(value) + ' ');
}

export function analyze(original, { catalog = [], thousands = true } = {}) {
  const text = fold(original).replace(/[,;+/!?]/g, ' ').replace(/\s+/g, ' ').trim();
  const intent = /\bhuy\b/.test(text) ? 'Hủy' : /\bdoi\b/.test(text) ? 'Đổi' :
    /\?/.test(original) || /\b(bao nhieu|bn|con (ko|khong|k)|gia sao|xin gia|tu van|duoc khong)\b/.test(text) ? 'Hỏi' : '';
  const active = catalog.filter(v => v.active);
  const byCode = active.filter(v => phrase(text, v.code) || phrase(text, v.sku));
  const named = active.filter(v => v.aliases.some(a => phrase(text, a)) ||
    (!/^(bo|ao|quan|non|mu|vay|dam)$/.test(fold(v.name)) && phrase(text, v.name)));
  const namedParts = text.split(/\s+va\s+/).filter(part => named.some(v =>
    v.aliases.some(a => phrase(part,a)) || phrase(part,v.name)));
  const multi = new Set(byCode.map(v => v.code)).size > 1 || /[+;]/.test(original) || namedParts.length > 1
    || (byCode.length && named.some(v => !byCode.some(c => c.code === v.code)));
  const result = { intent: intent || (multi ? 'Nhiều món' : 'Mua'), matches: byCode.length ? byCode : named,
    choice: null, quantity: 1, price: null, conflict: false, ambiguous: false, quick: false, note: '' };
  const all = result.matches;
  if (!all.length) {
    result.note = intent || (/\d+\s*kg/.test(text) ? 'Cần tư vấn size' : 'Chọn hàng thủ công');
    return result;
  }
  const quantities = [...text.matchAll(/\bx\s*(\d+)\b|\b(\d+)\s*(?:bo|cai|chiec|san pham)\b/g)];
  const qty = quantities[0];
  const quantity = qty ? Number(qty[1] || qty[2]) : 1;
  const badQty = quantity < 1 || quantity > 999 || quantities.length > 1;
  if (!badQty) result.quantity = quantity;
  const remaining = text.replace(qty?.[0] || '', ' ').replace(/\d+\s*kg\b/g, '');
  const color = all.find(v => phrase(remaining, v.color))?.color;
  const explicitSize = remaining.match(/\b(?:size|sz)\s*([a-z0-9]+)\b/)?.[1];
  const numbers = [...remaining.replace(/\b(?:size|sz)\s*[a-z0-9]+\b/g, '')
    .matchAll(/\b(\d+(?:\.\d{3})*)(?:\s*(k|d))?\b/g)];
  const sizeToken = !explicitSize && numbers.find(m => !m[2] && all.some(v => v.size === m[1]));
  const numeric = numbers.find(m => m !== sizeToken) || numbers[0];
  const n = numeric && Number(numeric[1].replaceAll('.', ''));
  const bare = numeric && !numeric[2] && n < 1000;
  const size = explicitSize || sizeToken?.[1]
    || all.find(v => /^[a-z]+$/i.test(v.size) && phrase(remaining, v.size))?.size;
  if (numeric && numeric !== sizeToken) {
    if (!bare || thousands) result.price = n * (numeric[2] === 'k' || bare ? 1000 : 1);
  }
  if (sizeToken && numeric === sizeToken && bare && thousands && (!color || all.some(v => shopPrice(v) === n * 1000))) {
    result.ambiguous = true;
    result.alternative = n * 1000;
    result.size = size;
  }
  const matched = all.filter(v => (!color || color === v.color) && (!size || fold(size) === fold(v.size)));
  const distinct = new Set(all.map(v => v.code)).size;
  if (matched.length && !result.ambiguous) result.matches = matched;
  if (matched.length === 1 && !result.ambiguous && distinct === 1) result.choice = matched[0];
  result.conflict = result.price !== null && !matched.some(v => shopPrice(v) === result.price);
  const unknownColor = !color && /\b(xanh|do|tim|vang|cam|den|trang|hong|nau|xam|beige)\b/.test(text);
  result.note = intent || (multi ? 'Nhiều món' : distinct > 1 ? 'Trùng bí danh' :
    result.ambiguous ? 'Size hay giá?' : result.conflict ? 'Giá khách khác giá shop' :
    badQty ? 'Kiểm tra số lượng' : numbers.length > (sizeToken ? 2 : 1) ? 'Kiểm tra các con số' :
    unknownColor || !matched.length ? 'Kiểm tra biến thể' :
    /\d+\s*kg/.test(text) ? 'Cần tư vấn size' : bare && !size && !thousands ? 'Kiểm tra con số' :
    !result.choice ? 'Chọn màu / size' : '');
  result.quick = Boolean(result.choice && !result.note);
  return result;
}
