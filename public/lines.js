import { node, input, field, button, option } from './ui.js';
import { money, describe, shopPrice, searchCatalog } from './rules.js';

// Giá khách viết chỉ dùng để đối chiếu, luôn bắt đầu từ giá shop hoặc dòng đã lưu.
export function lineEditor(container, { catalog, item, choice, quantity = 1, removable, allowTemp, attach }) {
  const block = node('div','','line-block');
  const sku = node('select','','line-sku');
  sku.ariaLabel = 'Mẫu và biến thể';
  const search = input('search','','line-search');
  search.placeholder = 'Tìm mã, tên hoặc bí danh';
  const temporary = input('text','','temp-name');
  temporary.placeholder = 'Tên hàng, màu và size';
  temporary.maxLength = 120;
  const qty = input('number',item?.quantity ?? quantity,'line-quantity');
  const price = input('number',item?.price ?? '','line-price');
  const reason = input('text','','price-reason');
  reason.placeholder = 'Lý do điều chỉnh giá';
  const confirm = input('checkbox','','confirm-price');
  const warning = node('div','','adjustment');
  const difference = node('b');
  const note = node('small');
  const check = node('label','','check');
  check.append(confirm, 'Xác nhận đổi giá');
  warning.append(difference, reason, check);
  let base = item?.price ?? null;
  function changed() {
    const delta = Number(price.value) - base;
    warning.hidden = base === null || !delta || attach;
    difference.textContent = 'Chênh lệch ' + (delta > 0 ? '+' : '') + money(delta);
    confirm.checked = false;
  }
  function pick() {
    const v = catalog.find(v => v.sku === sku.value);
    temporary.hidden = sku.value !== '';
    base = v ? shopPrice(v) : null;
    price.value = base ?? '';
    note.textContent = v ? 'Giá ' + (v.livePrice ? 'LIVE ' : 'danh mục ') + money(base) :
      temporary.hidden ? 'Chọn đúng màu và size.' : 'Chưa gắn SKU';
    changed();
  }
  function choices(value) {
    sku.replaceChildren();
    option(sku,'Chọn mẫu, màu và size','?');
    if (allowTemp) option(sku,'Hàng tạm · Chưa gắn SKU','');
    for (const v of searchCatalog(catalog,search.value).filter(v => v.active)) {
      option(sku,describe(v) + ' · ' + money(shopPrice(v)),v.sku);
    }
    sku.value = [...sku.options].some(o => o.value === value) ? value : '?';
    pick();
  }
  if (removable) block.append(button('Bỏ món', () => block.remove(),'inline-action'));
  if (!item || attach) {
    block.append(search, sku, temporary);
    choices(choice?.sku ?? (allowTemp && !attach ? '' : '?'));
    sku.onchange = pick;
    search.oninput = () => choices(sku.value || '?');
  } else {
    block.append(node('b',item.name));
    note.textContent = 'Đơn giá đã lưu ' + money(item.price);
    changed();
  }
  if (!attach) {
    const pair = node('div','','pair');
    pair.append(field('Số lượng',qty),field('Đơn giá (đ)',price));
    block.append(pair,note,warning);
    price.oninput = changed;
  } else block.append(node('p','Giữ nguyên đơn giá ' + money(item.price)));
  block.read = () => {
    if ((!item || attach) && (sku.value === '?' || (sku.value === '' && !temporary.value.trim()))) {
      throw new Error('Chọn biến thể hoặc nhập đủ tên hàng tạm.');
    }
    if (attach) return { sku: sku.value };
    if (!warning.hidden && (!reason.value.trim() || !confirm.checked)) {
      throw new Error('Ghi lý do và xác nhận phần giá chênh lệch.');
    }
    return {
      ...(!item && (sku.value ? { sku: sku.value } : { name: temporary.value.trim() })),
      quantity: Number(qty.value), price: Number(price.value),
      reason: reason.value.trim(), confirmPrice: confirm.checked
    };
  };
  container.append(block);
  return block;
}
