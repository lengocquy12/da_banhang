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

// Phân loại ý định trước khi gợi ý hàng. Một câu chứa mã sản phẩm vẫn có thể là câu hỏi.
function intentOf(text, original) {
  const words = text.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  if (/\bhuy\b/.test(words)) return 'Hủy';
  // Sau khi bỏ dấu, “bỏ” dễ bị đọc thành đơn vị “bộ”. Xét cả chữ gốc.
  const tokens = original.normalize('NFC').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  if (tokens.includes('bỏ')) return 'Từ chối';
  if (tokens.some((word,i) => word === 'bo' && (!/^\d+$/.test(tokens[i-1]) || /^(size|sz)$/.test(tokens[i-2])) &&
      (!tokens[i+1] || /^(giup|dum|nha|nhe|di|cho|ra|luon)$/.test(fold(tokens[i+1]))))) return 'Từ chối';
  if (/\b(?:khong|ko|k|kh|chua|thoi|khoi|dung|bo)\s+(?:muon\s+)?(?:lay|mua|chot|dat|gui|nhan|giu)\b|\b(?:bo qua|thoi khong|khong can|ko can|khong nua|thoi nha)\b/.test(words)) return 'Từ chối';
  if (/\bdoi\b/.test(words)) return 'Đổi';
  if (/\b(?:hoac|hay|hay la)\b/.test(words)) return 'Lựa chọn';
  if (/[?？]/.test(original) ||
      /\bgia\b(?!\s*\d)/.test(words) ||
      /\b(?:bao nhieu|bao tien|gia (?:nhieu|sao|nao|may)|nhieu (?:tien|vay)|bn|bnhiu|xin gia|hoi gia|tu van|con hang|het hang|cho hoi|co ban)\b/.test(words) ||
      /\b(?:khong|ko|k|kh)(?:\s+(?:a|vay|nhi|shop|chi|em|nha|ban|ha|ah))*$/.test(words) ||
      /\b(?:con|duoc|vua|co|hop)\b.*\b(?:ko|k|khong|kh)\b/.test(words)) return 'Hỏi';
  return '';
}

function clearPurchase(text, variant) {
  if (!variant) return false;
  // Tránh suy ý mua từ mỗi SKU nếu còn lời nhắn không nhận diện được.
  let rest = ' ' + text + ' ';
  for (const value of [variant.sku,variant.code,variant.name,...variant.aliases,variant.color,variant.size]) {
    if (value) rest = rest.replaceAll(' ' + fold(value) + ' ',' ');
  }
  rest = rest.replace(/\b(?:sz|size)\s*[a-z0-9]+\b|\bx\s*\d+\b|\b\d+(?:\.\d{3})*(?:\s*[kd])?\b/g,' ')
    .replace(/\b(?:size|sz|bo|cai|chiec|san pham|mau|gia|lay|mua|chot|dat|cho|minh|xin|chi|em|toi|me|be|shop|nhe|nha|a|voi|giup|dum|di)\b/g,' ')
    .replace(/[\s.:]+/g,'');
  return !rest;
}

const colorNames = ['xanh','do','tim','vang','cam','den','trang','hong','nau','xam','beige'];
function variantHits(text, all) {
  const colorSet = new Set([...colorNames, ...all.map(v => fold(v.color)).filter(Boolean)]);
  const sizeSet = new Set(all.map(v=>fold(v.size)).filter(Boolean));
  const colors = [], sizes = [];
  const colorTerms = [...colorSet].sort((a,b)=>b.length-a.length);
  let skip = 0;
  for (const match of text.matchAll(/\b(?:size|sz)\s*([a-z0-9]+)\b|\b[a-z0-9]+\b/g)) {
    const index = match.index;
    if (index < skip) continue;
    if (match[1]) {
      sizes.push({index,value:match[1],explicit:true});
      continue;
    }
    const word = match[0];
    const color = colorTerms.find(value => (text.slice(index)+' ').startsWith(value+' '));
    if (color) {
      colors.push({index,value:color});
      skip = index + color.length;
    } else if (sizeSet.has(word) && !/^\s*(?:k|d)\b/.test(text.slice(index+word.length))) {
      sizes.push({index,value:word});
    }
  }
  return {colors,sizes};
}

// Ghép theo thứ tự khách viết. Không lấy tích tất cả màu với tất cả size.
function variantLines(all, hits, quantities, text, parts) {
  const {colors,sizes} = hits;
  const count = Math.max(colors.length,sizes.length);
  const each = /\bmoi (?:loai|mau|size|sz|thu)\b/.test(text);
  const anchors = sizes.length === count ? sizes : colors;
  // Mốc vị trí tính trên cùng chuỗi đã chuẩn hóa như khi tìm size và số lượng.
  const groups = [];
  for (const part of parts) {
    const group = { firstItem: Infinity, firstQty: Infinity };
    for (let i = 0; i <= part.length; i++) groups.push(group);
  }
  for (const {index} of anchors) groups[index].firstItem = Math.min(groups[index].firstItem,index);
  for (const {index} of quantities) groups[index].firstQty = Math.min(groups[index].firstQty,index);
  const counts = Array(count).fill(1);
  const assigned = new Set();
  let before = -1;
  for (const q of quantities) {
    const value = Number(q[1] ?? q[2] ?? q[3]);
    if (each && quantities.length === 1) counts.fill(value);
    else {
      const group = groups[q.index];
      while (before + 1 < count && anchors[before+1].index < q.index) before++;
      const after = before + 1;
      const localBefore = before >= 0 && groups[anchors[before].index] === group;
      const localAfter = after < count && groups[anchors[after].index] === group;
      const prefix = q[2] && group.firstQty < group.firstItem;
      const index = localAfter && (!localBefore || prefix) ? after : Math.max(0,before);
      // Nếu một size có hai chỉ dẫn khác nhau, để trống và yêu cầu nhập lại.
      counts[index] = assigned.has(index) ? null : value;
      assigned.add(index);
    }
  }
  return Array.from({length:count},(_,i)=>{
    const size = sizes[sizes.length === 1 ? 0 : i]?.value;
    const color = colors[colors.length === 1 ? 0 : i]?.value;
    const matches = all.filter(v => (!size || fold(v.size) === size) && (!color || fold(v.color) === color));
    const choice = matches.length === 1 ? matches[0] : null;
    const qty = counts[i];
    return {choice,quantity:qty && qty <= 999 ? qty : ''};
  });
}

export function analyze(original, { catalog = [], thousands = true } = {}) {
  const parts = fold(original.replace(/\bhông\b/giu,'không')).split(/[,;+/]+/)
    .map(s => s.replace(/[!?():]|[.](?!\d)/g,' ').replace(/\s+/g,' ').trim()).filter(Boolean);
  const text = parts.join(' ');
  const intent = intentOf(text,original);
  const active = catalog.filter(v => v.active);
  const byCode = active.filter(v => phrase(text, v.code) || phrase(text, v.sku));
  const named = active.filter(v => v.aliases.some(a => phrase(text, a)) ||
    (!/^(bo|ao|quan|non|mu|vay|dam)$/.test(fold(v.name)) && phrase(text, v.name)));
  const namedParts = text.split(/\s+va\s+/).filter(part => named.some(v =>
    v.aliases.some(a => phrase(part,a)) || phrase(part,v.name)));
  const multi = new Set(byCode.map(v => v.code)).size > 1 || /[+;]/.test(original) || namedParts.length > 1
    || (byCode.length && named.some(v => !byCode.some(c => c.code === v.code)));
  const result = { intent: intent || (multi ? 'Nhiều món' : 'Mua'), matches: byCode.length ? byCode : named,
    choice: null, quantity: 1, price: null, conflict: false, ambiguous: false, quick: false, note: '',
    reviewOnly: Boolean(intent), lines: [] };
  const all = result.matches;
  if (!all.length || intent) {
    result.note = intent === 'Lựa chọn' ? 'Hỏi lại lựa chọn' :
      intent || (/\d+\s*kg/.test(text) ? 'Cần tư vấn size' : 'Chọn hàng thủ công');
    return result;
  }
  const quantityPattern = /\bx\s*(\d+)\b|\b(\d+)\s*(?:bo|cai|chiec|san pham)\b|\bmoi (?:loai|mau|size|sz|thu)\s+(\d+)\b(?:\s*(?:bo|cai|chiec))?/g;
  const quantities = [...text.matchAll(quantityPattern)];
  const qty = quantities[0];
  const quantity = qty ? Number(qty[1] ?? qty[2] ?? qty[3]) : 1;
  const badQty = quantity < 1 || quantity > 999 || quantities.length > 1;
  result.quantity = badQty ? '' : quantity;
  const blank = part => ' '.repeat(part.length);
  const remaining = text.replace(quantityPattern,blank).replace(/\d+\s*kg\b/g, blank);
  const hits = variantHits(remaining,all);
  if (hits.sizes.length > 1 || hits.colors.length > 1) {
    result.intent = 'Nhiều món';
    result.lines = variantLines(all,hits,quantities,text,parts);
    result.note = 'Kiểm tra ' + result.lines.length + ' biến thể';
    return result;
  }
  const color = all.find(v => fold(v.color) === hits.colors[0]?.value)?.color;
  const explicitSize = hits.sizes.find(h=>h.explicit)?.value;
  const numbers = [...remaining.replace(/\b(?:size|sz)\s*[a-z0-9]+\b/g, '')
    .matchAll(/\b(\d+(?:\.\d{3})*)(?:\s*(k|d))?\b/g)];
  const sizeToken = !explicitSize && numbers.find(m => !m[2] && all.some(v => v.size === m[1]));
  const numeric = numbers.find(m => m !== sizeToken) || numbers[0];
  const n = numeric && Number(numeric[1].replaceAll('.', ''));
  const bare = numeric && !numeric[2] && n < 1000;
  const size = explicitSize || sizeToken?.[1] || hits.sizes[0]?.value;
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
  if (!result.note && !clearPurchase(text,result.choice)) result.note = 'Kiểm tra ý mua';
  result.quick = Boolean(result.choice && !result.note);
  return result;
}
