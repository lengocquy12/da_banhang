import { createShop, readLink, makeLink, matchesSize } from './api.js';
import { picture } from './art.js';

const icons = {
  close: 'M6 6l12 12M18 6 6 18',
  search: 'M17 17l4 4M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
  heart: 'M12 21C9 18 2 14 2 8a5.5 5.5 0 0 1 10-3 5.5 5.5 0 0 1 10 3c0 6-7 10-10 13Z',
  bag: 'M4.5 7h15l1.2 12a2 2 0 0 1-2 2H5.3a2 2 0 0 1-2-2ZM8 10V6a4 4 0 0 1 8 0v4',
  next: 'M4 12h16m-6-6 6 6-6 6',
  back: 'M20 12H4m6-6-6 6 6 6',
  down: 'M6 9l6 6 6-6',
  size: 'm2 15 13-13 7 7L9 22ZM6 11l3 3m0-6 2 2m1-5 3 3',
  weight: 'M6 3h12q3 0 3 3v12q0 3-3 3H6q-3 0-3-3V6q0-3 3-3ZM7 8q5-4 10 0l-2 4H9Zm5 4 1-3',
  sort: 'M8 4v16m-4-4 4 4 4-4M16 20V4m-4 4 4-4 4 4',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  trash: 'M3 6h18M6 6l1 15h10l1-15M9 6V3h6v3M10 10v7m4-7v7',
  link: 'M10 13q2.5 3 6-1l4-4a4 4 0 0 0-6-6l-3 3M14 11q-2.5-3-6 1l-4 4a4 4 0 0 0 6 6l3-3',
  check: 'M4 13l5 5L20 6'
};
const icon = name => `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="${icons[name]}"/></svg>`;
const $ = s => document.querySelector(s);
const money = amount => amount.toLocaleString('vi-VN') + 'đ';
const unique = list => [...new Set(list)];
const units = lines => lines.reduce((sum, line) => sum + line.qty, 0);
const disabled = condition => condition ? ' disabled' : '';
const clean = value => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').replaceAll('đ', 'd').toLowerCase().trim();
const priceOf = product => Math.min(...product.variants.map(v => v.price));
const priceLabel = p => (p.variants.some(v => v.price !== p.variants[0].price) ? 'Từ ' : '') + money(priceOf(p));
const status = stock => stock === null ? 'Chưa kiểm kho' : stock === 0 ? 'Hết hàng' : 'Còn ' + stock;
const sizesOf = product => unique(product.variants.map(v => v.size).filter(Boolean));
const dialog = $('dialog');
const shop = createShop();
let products = await shop.readCatalog();
const productBySKU = sku => products.find(p => p.variants.some(v => v.sku === sku));
const variantBySKU = sku => productBySKU(sku)?.variants.find(v => v.sku === sku);
const liked = new Set();
let favorites = false;
let group = '';
let cart = [];
let issues = [];
let source = 'web';
let recipient = { name: '', phone: '', address: '' };
let pending = null;
let busy = false;

const query = $('#searchbar input');
const filters = [...document.querySelectorAll('.filters select')];
const [size, weight, sort] = filters;
const variants = products.flatMap(p => p.variants);
const sizes = unique(variants.map(v => v.size).filter(Boolean)).sort((a, b) => a - b);
for (const value of sizes) size.add(new Option('Size ' + value, value));
const min = Math.min(...variants.filter(v => v.min).map(v => v.min));
const max = Math.max(...variants.filter(v => v.max).map(v => v.max));
for (let kg = min; kg <= max; kg++) weight.add(new Option(kg + ' kg', kg));
for (const select of filters) {
  select.parentElement.insertAdjacentHTML('afterbegin', icon(select.id));
  select.before(document.createRange().createContextualFragment(icon('down')));
  select.onchange = render;
}

function card(product) {
  const { code, name, tone } = product;
  const sizes = sizesOf(product);
  return `<article data-product="${code}">
    <button class="view" aria-label="Xem ${name}">
      <div class="photo ${tone}">${picture(code)}</div>
      <div class="meta">${code} · ${sizes.length ? 'Size ' + sizes.join(', ') : 'Một cỡ'}</div>
      <h3>${name}</h3><strong>${priceLabel(product)}</strong>
      <span class="add">${icon('plus')}</span>
    </button>
    <button class="like round" aria-pressed="${liked.has(code)}" aria-label="Yêu thích ${name}">${icon('heart')}</button>
  </article>`;
}

function render() {
  const search = clean(query.value);
  const visible = products.filter(p => (!group || p.group === group) && (!favorites || liked.has(p.code))
    && clean(p.name + ' ' + p.code).includes(search) && matchesSize(p, size.value, Number(weight.value)));
  if (sort.value) visible.sort((a, b) => (priceOf(a) - priceOf(b)) * (sort.value === 'up' ? 1 : -1));
  for (const select of filters) {
    const label = select.parentElement;
    label.classList.toggle('selected', !!select.value);
    label.querySelector('span').textContent = select.value ? select.selectedOptions[0].text
      : { sort: 'Sắp xếp', weight: 'Cân nặng', size: 'Size' }[select.id];
  }
  for (const button of document.querySelectorAll('[data-group]')) {
    button.setAttribute('aria-pressed', !favorites && group === button.dataset.group);
  }
  $('#heading').textContent = favorites ? 'Đã thích' : group || 'Đồ xinh cho bé';
  $('.active').hidden = !(favorites || group || search || filters.some(s => s.value));
  $('#found').textContent = visible.length + ' sản phẩm';
  $('#likes').setAttribute('aria-pressed', favorites);
  $('#likes').classList.toggle('marked', liked.size > 0);
  $('.grid').innerHTML = visible.map(card).join('') || `<div class="empty">
    <img src="/cloud.svg" width="86" alt="">
    <h3>${favorites && !liked.size ? 'Chưa có món nào được thích' : 'Chưa có mẫu phù hợp'}</h3>
    <p>${favorites && !liked.size ? 'Bấm trái tim trên món bé thích để lưu lại.' : 'Thử đổi size hoặc xóa bộ lọc nhé.'}</p></div>`;
}

function scrollToList() {
  $('#list').scrollIntoView({ block: 'start' });
}
function setSearch(open) {
  $('#searchbar').hidden = !open;
  $('#search').setAttribute('aria-expanded', open);
  if (open) {
    scrollToList();
    query.focus({ preventScroll: true });
  } else {
    query.value = '';
    render();
  }
}
function reset() {
  for (const select of filters) select.value = '';
  group = '';
  favorites = false;
  setSearch(false);
}

$('#search').innerHTML = icon('search');
$('#likes').innerHTML = icon('heart');
$('#cart').insertAdjacentHTML('afterbegin', icon('bag'));
$('#explore').insertAdjacentHTML('beforeend', icon('next'));
$('#searchbar button').innerHTML = icon('close');
$('#searchbar button').onclick = () => setSearch(false);
$('#search').onclick = () => setSearch($('#searchbar').hidden);
query.oninput = render;
$('#explore').onclick = () => { reset(); scrollToList(); };
$('#reset').onclick = reset;
$('nav').onclick = event => {
  const button = event.target.closest('button');
  if (!button) return;
  group = button.dataset.group;
  favorites = false;
  setSearch(false);
  scrollToList();
};
$('#likes').onclick = () => {
  favorites = !favorites;
  group = '';
  for (const select of filters) select.value = '';
  setSearch(false);
  scrollToList();
};
$('.grid').onclick = event => {
  const article = event.target.closest('article');
  if (!article) return;
  const code = article.dataset.product;
  if (event.target.closest('.like')) {
    if (liked.has(code)) liked.delete(code);
    else liked.add(code);
    render();
    document.querySelector(`[data-product="${code}"] .like`)?.focus({ preventScroll: true });
    return;
  }
  detail(products.find(p => p.code === code));
};

function openSheet(title, html, back) {
  dialog.innerHTML = `<div class="bar">
    ${back ? `<button class="round back" aria-label="Quay lại">${icon('back')}</button>` : ''}
    <h2 id="title">${title}</h2>
    <button class="round close" aria-label="Đóng">${icon('close')}</button>
  </div>${html}`;
  $('.close').onclick = () => dialog.close();
  if (back) $('.back').onclick = back;
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  $('.close').focus({ preventScroll: true });
}

dialog.oncancel = event => { if (busy || pending) event.preventDefault(); };
dialog.onclick = e => {
  if (busy || pending || e.target !== dialog) return;
  const bounds = dialog.getBoundingClientRect();
  if (e.clientX < bounds.left || e.clientX > bounds.right || e.clientY < bounds.top || e.clientY > bounds.bottom) {
    dialog.close();
  }
};

function stepper(id, qty, limit) {
  return `<div class="stepper">
    <button class="less" aria-label="Giảm ${id}"${disabled(qty <= 1)}>${icon('minus')}</button>
    <b>${qty}</b>
    <button class="more" aria-label="Tăng ${id}"${disabled(qty >= limit)}>${icon('plus')}</button>
  </div>`;
}

function detail(product, editing) {
  const { name, code, tone, variants } = product;
  const colors = unique(variants.map(v => v.color));
  const sizes = sizesOf(product);
  const selected = variantBySKU(editing?.sku);
  let color = selected?.color ?? (colors.length === 1 ? colors[0] : null);
  let size = selected?.size ?? (sizes.length ? null : '');
  let qty = editing?.qty ?? 1;
  const rows = sizes.map(s => variants.find(v => v.size === s));
  openSheet(editing ? 'Sửa lựa chọn' : 'Chi tiết sản phẩm', `
    <div class="body">
      <div class="feature ${tone}"></div>
      <div class="line"><h3>${name}</h3><strong id="price"></strong></div>
      <p>${code} · ${product.detail}</p>
      <div id="choices"></div>
      ${sizes.length ? `<button id="chart" aria-expanded="false">${icon('size')} Bảng size</button>
        <table hidden><caption>${name} · Cân nặng tham khảo</caption>
          <thead><tr><th>Size</th><th>Cân nặng</th></tr></thead>
          <tbody>${rows.map(v => `<tr><td>${v.size}</td><td>${v.min}–${v.max} kg</td></tr>`).join('')}</tbody>
        </table>` : '<p>Một cỡ · Không cần chọn size</p>'}
      <div id="amount"></div>
    </div>
    <div class="bottom"><button class="primary" id="add">${icon('bag')} ${editing ? 'Lưu thay đổi' : 'Thêm vào giỏ'}</button></div>
  `, editing ? showCart : null);
  if (sizes.length) $('#chart').onclick = () => {
    $('table').hidden = !$('table').hidden;
    $('#chart').setAttribute('aria-expanded', !$('table').hidden);
    if (!$('table').hidden) $('table').scrollIntoView({ block: 'nearest' });
  };
  function update() {
    const choice = variants.find(v => v.color === color && v.size === size);
    const existing = cart.find(l => l.sku === choice?.sku && l !== editing);
    const limit = (choice?.stock || 0) - (existing?.qty || 0);
    qty = Math.min(qty, Math.max(1, limit));
    const message = !choice ? (color === null ? 'Chọn màu và size cho bé' : 'Chọn size cho bé')
      : limit <= 0 && existing ? 'Đã thêm hết số lượng còn lại' : status(choice.stock);
    $('.feature').innerHTML = picture(code, color);
    $('#price').textContent = choice ? money(choice.price) : priceLabel(product);
    $('#choices').innerHTML = `${colors.length > 1 ? `<b>Màu sắc</b><div class="options">
      ${colors.map(c => `<button data-color="${c}" aria-pressed="${color === c}">${c}</button>`).join('')}</div>` : ''}
      ${sizes.length ? `<b>Size ${colors.length === 1 ? '· ' + color : ''}</b><div class="options">
      ${sizes.map(s => {
        const v = variants.find(v => v.size === s && v.color === color);
        return `<button data-size="${s}" aria-label="Size ${s}" aria-pressed="${s === size}"${disabled(!v?.stock)}>
          ${s}${v ? `<small>${status(v.stock)}</small>` : ''}</button>`;
      }).join('')}</div>` : ''}`;
    $('#amount').innerHTML = `<div class="line"><span>${message}</span>${stepper('số lượng', qty, limit)}</div>`;
    $('#choices').onclick = e => {
      const button = e.target.closest('button');
      if (!button) return;
      if (button.dataset.color) {
        color = button.dataset.color;
        size = null;
      } else size = button.dataset.size;
      qty = 1;
      update();
    };
    $('.less').onclick = () => { qty--; update(); };
    $('.more').onclick = () => { qty++; update(); };
    $('#add').disabled = !choice || qty > limit;
    $('#add').onclick = () => {
      if (!choice || qty > limit) return;
      if (existing) {
        existing.qty += qty;
        cart = cart.filter(l => l !== editing);
      } else {
        // Đổi số lượng của cùng SKU không đồng nghĩa với duyệt giá vừa tăng.
        const price = editing?.sku === choice.sku ? editing.price : choice.price;
        const line = { sku: choice.sku, qty, price };
        if (editing) cart[cart.indexOf(editing)] = line;
        else cart.push(line);
      }
      refreshCart();
    };
  }
  update();
}

const summary = amount => `<div class="line total">Tổng tiền<strong data-total>${money(amount)}</strong></div>`;
const cartSum = () => cart.reduce((sum, l) => sum + l.qty * l.price, 0);
function cartItem(line, compact = false) {
  const { sku, qty, price } = line;
  const v = variantBySKU(sku);
  const p = productBySKU(sku);
  const issue = issues.find(item => item.sku === sku);
  let warning = '';
  if (issue?.type === 'price') warning = `${sku} đổi giá từ ${money(price)} lên ${money(issue.price)} mỗi món.`;
  else if (issue) warning = `${sku} ${v.stock === 0 ? 'vừa hết hàng do khách khác giữ món cuối' : status(v.stock)}. Sửa hoặc xóa món này.`;
  return `<div class="item" data-sku="${sku}">
    <div class="mini ${p.tone}">${picture(p.code, v.color)}</div>
    <div class="desc">
      <div class="line"><b>${p.name}${compact ? ' × ' + qty : ''}</b><strong>${money(price * qty)}</strong></div>
      <small>${sku} · ${v.size ? v.color + ' · Size ' + v.size : 'Một cỡ'}</small>
      ${compact ? '' : `<div class="edits">${stepper(sku, qty, v.stock)}
        <button class="edit" aria-label="Sửa ${sku}">Sửa</button>
        <button class="round remove" aria-label="Xóa ${sku}">${icon('trash')}</button>
      </div>`}
    </div>
    ${warning ? `<div class="alert" role="alert">${warning}</div>` : ''}
  </div>`;
}

async function refreshCart() {
  issues = cart.length ? (await shop.checkCart(cart)).issues : [];
  $('#qty').textContent = units(cart);
  showCart();
}

function showCart() {
  if (!cart.length) {
    source = 'web';
    openSheet('Giỏ hàng', `<div class="empty body"><img src="/cloud.svg" width="90" alt="">
      <h3>Giỏ hàng đang trống</h3><button id="shop" class="primary">Chọn đồ cho bé</button>
      <a href="/?zalo=A01-H-90:1,N01:2">Thử giỏ từ Zalo</a></div>`);
    $('#shop').onclick = () => { dialog.close(); scrollToList(); };
    return;
  }
  const priceChange = issues.some(i => i.type === 'price');
  openSheet('Giỏ hàng (' + units(cart) + ')', `
    <div class="body">
      ${source === 'zalo' ? '<p>Giỏ từ liên kết Zalo · Dữ liệu minh họa</p>' : ''}
      ${cart.map(l => cartItem(l)).join('')}
      ${priceChange ? '<button id="approve">Xác nhận giá mới</button>' : ''}
      <div class="line">
        <button id="continue">${icon('plus')}Mua thêm</button>
        ${!issues.length ? `<button id="share">${icon('link')}Liên kết Zalo</button>` : ''}
      </div>
      <div id="url" hidden>
        <p>Chỉ mở trên máy này. Liên kết chứa mã hàng và số lượng.</p>
        <input readonly aria-label="Liên kết giỏ hàng">
        <a id="visit" target="_blank" rel="noopener">Mở giỏ trong tab mới</a>
      </div>
    </div>
    <div class="bottom">${summary(cartSum())}
      <button class="primary" id="proceed"${disabled(issues.length)}>Tiếp tục đặt hàng ${icon('next')}</button>
    </div>`);
  $('#continue').onclick = () => dialog.close();
  if ($('#share')) $('#share').onclick = () => {
    const input = $('#url input');
    input.value = makeLink(location.href, cart);
    $('#visit').href = input.value;
    $('#url').hidden = !$('#url').hidden;
    if (!$('#url').hidden) input.select();
  };
  if (priceChange) $('#approve').onclick = () => {
    for (const issue of issues.filter(i => i.type === 'price')) cart.find(l => l.sku === issue.sku).price = issue.price;
    refreshCart();
  };
  for (const row of dialog.querySelectorAll('.item')) {
    const line = cart.find(l => l.sku === row.dataset.sku);
    row.querySelector('.more').onclick = () => { line.qty++; refreshCart(); };
    row.querySelector('.less').onclick = () => { line.qty--; refreshCart(); };
    row.querySelector('.edit').onclick = () => detail(productBySKU(line.sku), line);
    row.querySelector('.remove').onclick = () => {
      cart = cart.filter(l => l !== line);
      refreshCart();
    };
  }
  $('#proceed').onclick = async () => {
    const result = await shop.checkCart(cart);
    if (result.issues.length) {
      products = await shop.readCatalog();
      issues = result.issues;
      render();
      showCart();
    } else checkout();
  };
}
$('#cart').onclick = refreshCart;

function checkout() {
  openSheet('Thông tin nhận hàng', `
    <form autocomplete="off">
      <div class="body">
        <div class="example"><b>Chỉ dùng dữ liệu giả</b><button id="fill" type="button">Điền thông tin mẫu</button></div>
        <label>Người nhận<input name="name" required pattern=".*\\S.*" maxlength="60" placeholder="Tên người nhận giả"></label>
        <label>Điện thoại<input name="phone" type="tel" inputmode="numeric" required pattern="0[0-9]{9}" maxlength="10" placeholder="10 số mẫu bắt đầu bằng 0"></label>
        <label>Địa chỉ<input name="address" required pattern=".*\\S.*" maxlength="150" placeholder="Địa chỉ minh họa"></label>
        <h3>Đơn thử · ${units(cart)} món</h3>
        ${cart.map(l => cartItem(l, true)).join('')}
        <label class="scenario">Tình huống thử<select id="scenario">
          <option value="">Bình thường</option>
          <option value="held">Khách khác vừa giữ ${cart[0].sku}</option>
          <option value="price">${cart[0].sku} tăng 5.000đ</option>
          <option value="offline">Mất mạng trước khi gửi</option>
          <option value="lost">Mất phản hồi sau khi gửi</option>
        </select></label>
      </div>
      <div class="bottom">
        <div role="alert" class="alert" hidden></div>
        ${summary(cartSum())}
        <button class="primary" id="submit">Đặt đơn thử</button>
      </div>
    </form>`, showCart);
  const fields = [...dialog.querySelectorAll('form input')];
  const fill = () => fields.forEach(input => { input.value = recipient[input.name]; });
  fill();
  for (const field of fields) field.oninput = () => { recipient[field.name] = field.value; };
  $('#fill').onclick = () => {
    recipient = { name: 'Khách mẫu Mây', phone: '0900000000', address: 'Nhà số 1, phố Minh Họa, phường Mây' };
    fill();
  };
  $('form').onsubmit = async event => {
    event.preventDefault();
    if (busy) return;
    busy = true;
    const scenario = $('#scenario').value;
    const alert = $('form .alert');
    const submit = $('#submit');
    const lock = locked => {
      for (const item of [...fields, $('#fill'), $('.close'), $('.back'), $('#scenario')]) item.disabled = locked;
    };
    lock(true);
    alert.hidden = true;
    submit.disabled = true;
    submit.textContent = 'Đang kiểm tra…';
    pending ??= structuredClone({ key: crypto.randomUUID(), source, recipient, lines: cart });
    try {
      await new Promise(resolve => setTimeout(resolve, 350));
      const result = await shop.sendOrder(pending, scenario);
      pending = null;
      if (result.issues.length) {
        issues = result.issues;
        products = await shop.readCatalog();
        render();
        showCart();
      } else confirmation(result);
    } catch (error) {
      $('#scenario').value = '';
      if (scenario === 'offline') {
        pending = null;
        lock(false);
      }
      alert.textContent = error.message;
      alert.hidden = false;
      submit.disabled = false;
      submit.textContent = pending ? 'Gửi lại cùng yêu cầu' : 'Đặt đơn thử';
    } finally {
      busy = false;
    }
  };
}

function confirmation(result) {
  openSheet('Xác nhận đơn thử', `
    <div class="body">
      <div class="receipt">
        <span>${icon('check')}</span>
        <h3>Đã tạo đơn thử</h3><strong>${result.id}</strong>
        <p>${source === 'zalo' ? 'Liên kết Zalo' : 'Cửa hàng web'} · Dữ liệu minh họa</p>
      </div>
      ${cart.map(l => cartItem(l, true)).join('')}
      ${summary(result.total)}
      <p>Đơn chỉ hiển thị trên trang này. Không giữ hàng, thu tiền hay giao hàng.</p>
    </div>
    <div class="bottom"><button class="primary" id="home">Về cửa hàng</button></div>`);
  cart = [];
  issues = [];
  recipient = { name: '', phone: '', address: '' };
  source = 'web';
  $('#qty').textContent = 0;
  history.replaceState(null, '', '/');
  $('#home').onclick = () => { dialog.close(); reset(); window.scrollTo(0, 0); };
}

render();
if (location.search) {
  try {
    cart = readLink(location.href, products);
    source = 'zalo';
    await refreshCart();
  } catch (error) {
    openSheet('Giỏ từ liên kết Zalo', '<div class="body"><p role="alert"></p></div>');
    $('dialog p').textContent = error.message;
  }
}
