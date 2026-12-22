import { $, button, node } from './ui.js';
import { money, describe, searchCatalog } from './rules.js';

export function catalogPanel(write, getState) {
  const dialog = $('#catalog-dialog');
  const form = $('#product-form');
  const message = $('#catalog-message');
  const control = name => form.elements.namedItem(name);
  let original;
  function edit(v = null) {
    original = v;
    form.reset();
    for (const key of ['name', 'code','sku','color','size','price','livePrice']) control(key).value = v?.[key] ?? '';
    control('aliases').value = v?.aliases.join(', ') || '';
    control('active').checked = v?.active ?? true;
    message.textContent = '';
  }
  function refresh() {
    const state = getState();
    if (!state) return;
    $('#thousands').checked = state.thousands;
    const products = $('#products');
    products.replaceChildren();
    for (const v of searchCatalog(state.catalog, $('#find-product').value)) {
      const card = button('', () => edit(v),'product-entry');
      card.append(node('strong',describe(v)),node('span',[v.sku,money(v.price),
        v.livePrice && 'LIVE ' + money(v.livePrice), !v.active && 'Ngừng bán'].filter(Boolean).join(' · ')));
      products.append(card);
    }
    if (!products.childElementCount) products.append(node('p','Chưa có biến thể phù hợp.'));
  }
  $('#catalog').onclick = () => {
    if (!getState()) return;
    edit();
    refresh();
    dialog.showModal();
  };
  $('#catalog-close').onclick = () => dialog.close();
  $('#find-product').oninput = refresh;
  $('#new-product').onclick = () => { edit(); control('code').focus(); };
  $('#thousands').onchange = async event => {
    const result = await write('settings', { thousands: event.target.checked });
    if (!result.ok) { message.textContent = result.message; refresh(); }
  };
  form.onsubmit = async event => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    data.price = Number(data.price);
    data.livePrice = data.livePrice ? Number(data.livePrice) : null;
    data.active = control('active').checked;
    data.aliases = data.aliases.split(',').map(s => s.trim()).filter(Boolean);
    data.oldSku = original?.sku;
    data.creating = !original;
    if (!original && getState().catalog.some(v => v.sku === data.sku.trim().toUpperCase())) {
      message.textContent = 'SKU đã có. Chọn biến thể trong danh sách để sửa.';
      return;
    }
    const submit = form.querySelector('button');
    submit.disabled = true;
    const result = await write('catalog', data);
    submit.disabled = false;
    if (result.ok) {
      edit(getState()?.catalog.find(v => v.sku === data.sku.trim().toUpperCase()));
      refresh();
    }
    message.textContent = result.ok ? 'Đã lưu biến thể và giá.' : result.message;
  };
  return { refresh, close: () => dialog.close() };
}
