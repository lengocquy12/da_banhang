import { createShop, readLink, makeLink, matchesSize } from './api.js';
import { bindGuest, session, privateLink } from './guest.js';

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
const esc=value=>String(value ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  .replaceAll('"','&quot;').replaceAll("'",'&#39;');
const money = amount => amount.toLocaleString('vi-VN') + 'đ';
const unique = list => [...new Set(list)];
const units = lines => lines.reduce((sum, line) => sum + line.qty, 0);
const disabled = condition => condition ? ' disabled' : '';
const clean = value => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').replaceAll('đ', 'd').toLowerCase().trim();
const listedPrices=p=>{
  const options=p.variants.filter(v=>v.stock>0);
  return (options.length?options:p.variants).map(v=>v.price);
};
const priceOf = p => Math.min(...listedPrices(p));
const priceLabel = p => (unique(listedPrices(p)).length>1 ? 'Từ ' : '') + money(priceOf(p));
const status = stock => stock === null ? 'Chưa kiểm kho' : stock === 0 ? 'Hết hàng' : 'Còn ' + stock;
const sizesOf = product => unique(product.variants.map(v => v.size).filter(Boolean));
const dialog = $('dialog');
const shop = createShop();
const online=!!shop.online;
const memory=online ? session(shop.home) : null;
const privateKey=online?privateLink(memory):null;
let products=[];
let loadError=false;
try { products=await shop.readCatalog(); } catch { loadError=true; }
const { name:brand='Mây Nhỏ',practice=false,acceptance=false,enabled=true,policy={},catalogOnly=false }=shop.info ?? {};
const sample=!online || practice || acceptance;
const {picture,example}=sample?await import('./art.js'):{};
const showTips=catalogOnly && !products.length;
const guidePicture=showTips?(await import('./illustrations.js')).picture:null;
const local=location.protocol!=='https:';
const policyLabels={contact:'Liên hệ shop',delivery:'Giao hàng',returns:'Đổi trả',privacy:'Sử dụng thông tin khách'};
const conditions=Object.entries(policyLabels).filter(([key])=>policy[key]).map(([key,title])=>
  `<details><summary>${title}</summary><p>${esc(policy[key])}</p></details>`).join('');
if (conditions) $('footer').insertAdjacentHTML('beforebegin',`<section class="wrap conditions" aria-label="Thông tin cửa hàng">${conditions}</section>`);
const params=new URLSearchParams(location.search);
const home=online ? shop.home : '/';
const guest=online && !catalogOnly && !loadError ? bindGuest(shop,openSheet,memory) : null;
const art=(product,color)=>{
  if (!online) return picture(product.code,color);
  if (product?.image) return `<img class="web-photo" src="${esc(product.image)}" alt="">`;
  return sample && product?.art ? picture(product.art,color)
    : '<div class="no-photo"><img src="./cloud.svg" alt=""><small>Chưa có ảnh</small></div>';
};
$('.brand span').textContent=online && loadError?'Cửa hàng':brand;
$('.brand').href=home;
document.title=$('.brand span').textContent+' · Đồ xinh cho bé';
$('.notice span').textContent=online ? (loadError?'Chưa kết nối được cửa hàng':acceptance?'NGHIỆM THU CÔ LẬP · Dữ liệu giả':practice?'THỰC HÀNH · Dữ liệu giả':'Đặt hàng trực tiếp tại shop')
  : 'Bản thử · Không tạo đơn thật';
$('footer span').textContent=online
  ? (sample?'Hình minh họa · Không giao hàng thật':'Đặt hàng không cần tài khoản')
  : 'Mây Nhỏ · Hình vẽ và dữ liệu minh họa';
if (catalogOnly) {
  document.body.classList.add('browsing');
  $('.notice span').textContent='Bạn có thể xem và chọn đồ · Shop chưa nhận đơn trên web';
  $('footer span').textContent=brand+' · Đồ xinh cho bé';
  if (location.hostname==='tiemsuakid.com') {
    $('.brand img').src='/logo.png';
    $('link[rel=icon]').href='/logo.png';
    const follow=$('footer a');
    follow.href='https://www.tiktok.com/@tiemnhasuaday';
    follow.textContent='TikTok · @tiemnhasuaday';
    follow.hidden=false;
    follow.rel='noopener noreferrer';
    follow.target='_blank';
  }
}
if (!online) {
  $('footer a').hidden=false;
  $('footer a').href=shop.sampleCart;
  $('footer a').textContent='Thử giỏ từ Zalo';
}
for (const category of unique(products.map(p=>p.group))) {
  const button=document.createElement('button');
  button.dataset.group=category;
  button.textContent=category;
  $('nav').append(button);
}
if (showTips) {
  $('.filters').hidden=$('nav').hidden=$('#search').hidden=$('#likes').hidden=true;
  $('#explore').textContent='Xem gợi ý';
  $('.hero p').textContent='Shop đang cập nhật các mẫu mới cho bé.';
} else if (online && (!enabled && !catalogOnly || !products.length)) {
  $('.hero').hidden=true;
  $('.toolbar').hidden=true;
  $('#search').hidden=$('#likes').hidden=true;
}
const productBySKU = sku => products.find(p => p.variants.some(v => v.sku === sku));
const variantBySKU = sku => productBySKU(sku)?.variants.find(v => v.sku === sku);
const liked = new Set();
let favorites = false;
let group = '';
const draftKey=catalogOnly?'selection':'draft';
const saved=memory?.load(draftKey);
let cart=saved?.cart ?? [];
let issues = [];
let source = saved?.source==='zalo'?'zalo':'web';
let recipient=saved?.recipient ?? {name:'',phone:'',address:'',note:''};
let pending=catalogOnly || loadError ? null : saved?.pending ?? null;
const persist=()=>memory?.set(draftKey,cart.length || pending ? (catalogOnly?{cart,source}:{cart,recipient,pending,source}) : null);
let busy = false;

const query = $('#searchbar input');
const filters = [...document.querySelectorAll('.filters select')];
const [size, weight, sort] = filters;
const variants = products.flatMap(p => p.variants);
const sizes = unique(variants.map(v => v.size).filter(Boolean)).sort((a, b) => a - b);
for (const value of sizes) size.add(new Option('Size ' + value, value));
const min = Math.ceil(Math.min(...variants.filter(v => v.min).map(v => v.min)));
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
  const unavailable=!product.variants.some(v=>v.stock>0);
  return `<article data-product="${esc(code)}">
    <button class="view" aria-label="Xem ${esc(name)}">
      <div class="photo ${tone}">${art(product)}</div>
      <div class="meta">${esc(code)} · ${sizes.length ? 'Size ' + esc(sizes.join(', ')) : 'Một cỡ'}</div>
      <h3>${esc(name)}</h3><strong>${priceLabel(product)}</strong>
      ${unavailable?'<small class="stock-tag">'+(product.variants.some(v=>v.stock===null)?'Chưa kiểm kho':'Hết hàng')+'</small>':'<span class="add">'+icon('plus')+'</span>'}
    </button>
    <button class="like round" aria-pressed="${liked.has(code)}" aria-label="Yêu thích ${esc(name)}">${icon('heart')}</button>
  </article>`;
}

function render() {
  const search = clean(query.value);
  const visible = products.filter(p => (!group || p.group === group) && (!favorites || liked.has(p.code))
    && clean([p.name,p.code,...p.variants.flatMap(v=>[v.sku,v.color])].join(' ')).includes(search) && matchesSize(p, size.value, Number(weight.value)));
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
  if (showTips) {
    $('#heading').textContent='Mẹo chọn đồ cho bé';
    const tips=[
      ['A01','rose','Chọn đồ bộ','Trải phẳng chiếc áo bé đang mặc vừa. Đo ngang ngực từ nách này sang nách kia và đo dài áo từ vai đến gấu.'],
      ['V01','butter','Chọn váy','Đo từ vai xuống vị trí muốn váy chạm tới. So với chiều dài váy trong bảng size của từng mẫu.'],
      ['N01','sky','Chọn mũ','Dùng thước dây đo quanh đầu bé, ngang trán và phía trên tai. Giữ thước vừa chạm, không siết chặt.'],
      ['A03','mint','Chọn quần','Đo ngang cạp và chiều dài ngoài của chiếc quần bé mặc thoải mái. Để cạp chun tự nhiên khi đo.']
    ];
    $('.grid').innerHTML=tips.map(([id,tone,title,copy])=>
      `<button class="view guide" data-tip="${id}"><span class="photo ${tone}">${guidePicture(id)}</span>
        <span class="line">${title}${icon('next')}</span></button>`).join('');
    for (const button of document.querySelectorAll('[data-tip]')) button.onclick=()=>{
      const [id,tone,title,copy]=tips.find(([key])=>key===button.dataset.tip);
      openSheet(title,`<div class="body"><div class="feature ${tone}">${guidePicture(id)}</div><p>${copy}</p></div>`);
    };
    return;
  }
  if (online && (loadError || (!enabled && !catalogOnly) || !products.length)) {
    $('.grid').innerHTML=`<div class="empty"><img src="./cloud.svg" width="110" alt="">
      <h2>${loadError?'Chưa thể mở cửa hàng':!enabled?'Shop đang tạm nghỉ':'Sắp có đồ xinh cho bé'}</h2>
      <p>${loadError?'Kiểm tra kết nối rồi thử lại.':'Bạn quay lại sau nhé.'}</p>
      <a href="${esc(home)}">Tải lại cửa hàng</a></div>`;
    return;
  }
  $('.grid').innerHTML = visible.map(card).join('') || `<div class="empty">
    <img src="./cloud.svg" width="86" alt="">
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
    document.querySelector(`[data-product="${CSS.escape(code)}"] .like`)?.focus({ preventScroll: true });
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
    <button class="less" aria-label="Giảm ${esc(id)}"${disabled(qty <= 1)}>${icon('minus')}</button>
    <b>${qty}</b>
    <button class="more" aria-label="Tăng ${esc(id)}"${disabled(qty >= limit)}>${icon('plus')}</button>
  </div>`;
}

function detail(product, editing) {
  const { name, code, tone, variants } = product;
  const colors = unique(variants.map(v => v.color));
  const sizes = sizesOf(product);
  if (sizes.length && variants.some(v=>!v.size)) sizes.unshift('');
  const selected = variantBySKU(editing?.sku);
  let color = selected?.color ?? (colors.length === 1 ? colors[0] : null);
  let size = selected?.size ?? (sizes.length ? null : '');
  let qty = editing?.qty ?? 1;
  const rows = variants.filter(v=>v.size || v.min);
  openSheet(editing ? 'Sửa lựa chọn' : 'Chi tiết sản phẩm', `
    <div class="body">
      <div class="feature ${tone}"></div>
      <div class="line"><h3>${esc(name)}</h3><strong id="price"></strong></div>
      <p class="detail-copy">${esc(code)}${product.detail?' · '+esc(product.detail):''}</p>
      <div id="choices"></div>
      ${rows.length || product.chart ? `<button id="chart" aria-expanded="false">${icon('size')} Bảng size</button>
        <table hidden><caption>${esc(name)} · Cân nặng tham khảo</caption>
          <thead><tr><th>Size</th><th>Cân nặng</th></tr></thead>
          <tbody>${rows.map(v => `<tr><td>${esc(v.size || 'Một cỡ')}${colors.length>1?' · '+esc(v.color):''}</td><td>${v.min?esc(v.min)+'–'+esc(v.max)+' kg':'Hỏi shop'}</td></tr>`).join('')}
            ${product.chart?`<tr><td colspan="2" class="detail-copy">${esc(product.chart)}</td></tr>`:''}</tbody>
        </table>` : '<p>Một cỡ · Không cần chọn size</p>'}
      <div id="amount"></div>
    </div>
    <div class="bottom"><button class="primary" id="add">${icon('bag')} ${editing ? 'Lưu thay đổi' : 'Thêm vào giỏ'}</button></div>
  `, editing ? showCart : null);
  if ($('#chart')) $('#chart').onclick = () => {
    $('table').hidden = !$('table').hidden;
    $('#chart').setAttribute('aria-expanded', !$('table').hidden);
    if (!$('table').hidden) $('table').scrollIntoView({ block: 'nearest' });
  };
  function update() {
    const choice = variants.find(v => v.color === color && v.size === size);
    const existing = cart.find(l => l.sku === choice?.sku && l !== editing);
    const limit = Math.min(choice?.stock || 0,999) - (existing?.qty || 0);
    qty = Math.min(qty, Math.max(1, limit));
    const message = !choice ? (color === null ? 'Chọn màu và size cho bé' : 'Chọn size cho bé')
      : limit <= 0 && existing ? 'Đã thêm hết số lượng còn lại' : status(choice.stock);
    $('.feature').innerHTML = art(product, color);
    $('#price').textContent = choice ? money(choice.price) : priceLabel(product);
    $('#choices').innerHTML = `${colors.length > 1 ? `<b>Màu sắc</b><div class="options">
      ${colors.map(c => `<button data-color="${esc(c)}" aria-pressed="${color === c}">${esc(c || 'Tiêu chuẩn')}</button>`).join('')}</div>` : ''}
      ${sizes.length ? `<b>Size ${colors.length === 1 && color ? '· ' + esc(color) : ''}</b><div class="options">
      ${sizes.map(s => {
        const v = variants.find(v => v.size === s && v.color === color);
        return `<button data-size="${esc(s)}" aria-label="Size ${esc(s || 'Một cỡ')}" aria-pressed="${s === size}"${disabled(!v?.stock)}>
          ${esc(s || 'Một cỡ')}${v ? `<small>${status(v.stock)}</small>` : ''}</button>`;
      }).join('')}</div>` : ''}`;
    $('#amount').innerHTML = `<div class="line"><span>${message}</span>${stepper('số lượng', qty, limit)}</div>`;
    $('#choices').onclick = e => {
      const button = e.target.closest('button');
      if (!button) return;
      if ('color' in button.dataset) {
        color = button.dataset.color;
        size = sizes.length ? null : '';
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

let quote=null;
const summary = amount => catalogOnly?`<div class="line"><b>Tạm tính</b><strong data-total>${money(amount)}</strong></div>`:quote?`<div class="line"><b>Tổng tiền hàng</b><strong data-total>${money(amount)}</strong></div>
  ${quote.ready?`<div class="line"><span>${quote.cod?'Cọc bây giờ':'Thanh toán ngay'}</span><b>${money(quote.target)}</b></div>
  <div class="line"><span>Khi nhận hàng</span><b>${money(quote.cod)}</b></div>`:'<p class="alert">Shop đang tạm dừng nhận cọc.</p>'}`:`${online?'<div class="line"><small>Tiền hàng</small><b>'+money(amount)+'</b></div><div class="line"><small>Phí giao hàng</small><small>Chưa gồm, shop báo sau</small></div>':''}
  <div class="line total">${online?'Còn phải trả':'Tổng tiền'}<strong data-total>${money(amount)}</strong></div>`;
const cartSum = () => cart.reduce((sum, l) => sum + l.qty * l.price, 0);
function cartItem(line, compact = false) {
  const { qty, price } = line,sku=esc(line.sku);
  const v = variantBySKU(line.sku) ?? {stock:0};
  const p = productBySKU(line.sku) ?? {name:line.sku,tone:'sky'};
  const issue = issues.find(item => item.sku === line.sku);
  let warning = '';
  if (issue?.type === 'price') warning = `${sku} đổi giá từ ${money(price)} thành ${money(issue.price)} mỗi món.`;
  else if (issue?.type==='invalid') warning=`${sku} đã ngừng bán. Hãy xóa món này.`;
  else if (issue) warning = `${sku} ${v.stock === 0 ? 'vừa hết hàng do khách khác giữ món cuối' : status(v.stock)}. Sửa hoặc xóa món này.`;
  return `<div class="item" data-sku="${sku}">
    <div class="mini ${p.tone}">${art(p, v.color)}</div>
    <div class="desc">
      <div class="line"><b>${esc(p.name)}${compact ? ' × ' + qty : ''}</b><strong>${money(price * qty)}</strong></div>
      <small>${sku} · ${esc([v.color,v.size?'Size '+v.size:'Một cỡ'].filter(Boolean).join(' · '))}</small>
      ${compact ? '' : `<div class="edits">${stepper(line.sku, qty, Math.min(v.stock || 0,999))}
        <button class="edit" aria-label="Sửa ${sku}"${disabled(!p.code)}>Sửa</button>
        <button class="round remove" aria-label="Xóa ${sku}">${icon('trash')}</button>
      </div>`}
    </div>
    ${warning ? `<div class="alert" role="alert">${warning}</div>` : ''}
  </div>`;
}

let generation=0;
let cartError='';
async function refreshCart(proceed=false) {
  persist();
  const current=++generation;
  $('#qty').textContent = units(cart);
  try {
    const result=cart.length ? await shop.checkCart(cart) : {issues:[]};
    if (current!==generation) return;
    cartError='';
    issues=result.issues;
    quote=result.deposit??null;
    if (issues.length) {
      const latest=await shop.readCatalog();
      if (current!==generation) return;
      products=latest;
      render();
    }
    if (proceed===true && !issues.length && cart.length) return checkout();
  } catch (error) {
    if (current!==generation) return;
    issues=[];
    cartError=error.retry===false?error.message:'Chưa kiểm tra được giỏ. Giỏ hàng vẫn được giữ, hãy thử lại.';
  }
  showCart();
}

function showCart() {
  if (!cart.length) {
    source = 'web';
    openSheet('Giỏ hàng', `<div class="empty body"><img src="./cloud.svg" width="90" alt="">
      <h3>Giỏ hàng đang trống</h3><button id="shop" class="primary">${showTips?'Xem gợi ý':'Chọn đồ cho bé'}</button>
      ${online?'':'<a href="'+shop.sampleCart+'">Thử giỏ từ Zalo</a>'}</div>`);
    $('#shop').onclick = () => { dialog.close(); scrollToList(); };
    return;
  }
  const priceChange = issues.some(i => i.type === 'price');
  openSheet('Giỏ hàng (' + units(cart) + ')', `
    <div class="body">
      ${source === 'zalo' ? '<p>Giỏ từ liên kết Zalo'+(online?'':' · Dữ liệu minh họa')+'</p>' : ''}
      ${cartError?`<div class="alert" role="alert">${esc(cartError)}</div><button id="retry-cart">Kiểm tra lại</button>`:''}
      ${cart.map(l => cartItem(l)).join('')}
      ${priceChange ? '<button id="approve">Xác nhận giá mới</button>' : ''}
      <div class="line">
        <button id="continue">${icon('plus')}Mua thêm</button>
        ${!issues.length ? `<button id="share">${icon('link')}Liên kết Zalo</button>` : ''}
      </div>
      <div id="url" hidden>
        <p>${local?'Chỉ mở trên máy này. ':''}Liên kết chỉ chứa mã hàng và số lượng.</p>
        <input readonly aria-label="Liên kết giỏ hàng">
        <a id="visit" target="_blank" rel="noopener">Mở giỏ trong tab mới</a>
      </div>
    </div>
    <div class="bottom">${summary(cartSum())}
      ${catalogOnly?'<p>Shop chưa nhận đơn trên web. Giỏ chỉ lưu lựa chọn trong tab này và không giữ hàng.</p>':
        `<button class="primary" id="proceed"${disabled(issues.length || cartError)}>Tiếp tục đặt hàng ${icon('next')}</button>`}
    </div>`);
  if ($('#retry-cart')) $('#retry-cart').onclick=()=>refreshCart();
  $('#continue').onclick = () => dialog.close();
  if ($('#share')) $('#share').onclick = () => {
    const input = $('#url input');
    input.value = makeLink(location.href, cart);
    $('#visit').href = input.value;
    $('#url').hidden = !$('#url').hidden;
    if (!$('#url').hidden) {
      input.select();
      const hint=$('#url p');
      navigator.clipboard?.writeText(input.value).then(()=>{ hint.textContent='Đã sao chép liên kết giỏ hàng.'+(local?' Chỉ mở trên máy này.':''); }).catch(()=>{});
    }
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
  if (!catalogOnly) $('#proceed').onclick = ()=>refreshCart(true);
}
$('#cart').onclick = ()=>pending?checkout():refreshCart();

function checkout(notice='') {
  if (catalogOnly || loadError) return;
  if(pending?.quote)quote=pending.quote;
  const cta=quote?(!quote.ready?'Tạm dừng nhận đơn':(quote.cod?'Đặt hàng và cọc ':'Đặt hàng và thanh toán ')+money(quote.target)):
    online?'Gửi đơn cho shop':'Đặt đơn thử';
  openSheet('Thông tin nhận hàng', `
    <form autocomplete="off">
      <div class="body">
        ${sample?'<div class="example"><b>Chỉ dùng dữ liệu giả</b><button id="fill" type="button">Điền thông tin mẫu</button></div>':''}
        <label>Người nhận<input name="name" required pattern=".*\\S.*" maxlength="100" placeholder="Họ và tên người nhận"></label>
        <label>Điện thoại<input name="phone" type="tel" inputmode="numeric" required pattern="0[35789][0-9]{8}" maxlength="10" placeholder="Số di động 10 chữ số"></label>
        <label>Địa chỉ<input name="address" required pattern=".*\\S.*" minlength="5" maxlength="400" placeholder="Số nhà, đường, phường/xã, tỉnh/thành"></label>
        ${online?'<label>Ghi chú (nếu có)<input name="note" maxlength="300" placeholder="Lưu ý khi giao hàng"></label>':''}
        <h3>${online?'Đơn hàng':'Đơn thử'} · ${units(cart)} món</h3>
        ${cart.map(l => cartItem(l, true)).join('')}
        ${quote?'<p>Tổng chỉ gồm tiền hàng. Shop giữ hàng tối đa 15 phút sau khi đặt.</p>':
          online?'<p>Chưa giữ hàng. Shop kiểm tra lại tồn khi xác nhận đơn.</p>':shop.scenario(esc(cart[0].sku))}
        ${conditions?'<div class="conditions">'+conditions+'</div>':''}
      </div>
      <div class="bottom">
        <div role="alert" class="alert" hidden></div>
        ${summary(cartSum())}
        <button class="primary" id="submit"${disabled(quote && !quote.ready && !pending)}>${cta}</button>
      </div>
    </form>`, showCart);
  const fields = [...dialog.querySelectorAll('form input')];
  const fill = () => fields.forEach(input => { input.value = recipient[input.name] ?? ''; });
  fill();
  for (const field of fields) field.oninput = () => { recipient[field.name] = field.value; persist(); };
  if ($('#fill')) $('#fill').onclick = () => {
    recipient = { ...example };
    fill(); persist();
  };
  const alert = $('form .alert');
  if(notice){alert.hidden=false;alert.textContent=notice;}
  $('form').onkeydown=e=>{
    if(e.key==='Enter' && e.target.tagName==='INPUT' && !e.isComposing) {
      e.preventDefault();
      fields[fields.indexOf(e.target)+1]?.focus();
    }
  };
  const submit = $('#submit');
  const lock = locked => {
    for (const item of [...fields, $('#fill'), $('.close'), $('.back'), $('#scenario')]) if (item) item.disabled = locked;
  };
  if (pending) {
    lock(true);
    alert.hidden=false;
    alert.textContent='Có yêu cầu chưa nhận kết quả. Hãy gửi lại để đối chiếu.';
    submit.textContent='Gửi lại cùng yêu cầu';
  }
  $('form').onsubmit = async event => {
    event.preventDefault();
    if (busy) return;
    busy = true;
    const scenario = $('#scenario')?.value;
    lock(true);
    alert.hidden = true;
    submit.disabled = true;
    submit.textContent = 'Đang kiểm tra…';
    pending ??= structuredClone({ key: crypto.randomUUID(), source, recipient, lines: cart,quote,policyRevision:quote?.revision });
    persist();
    try {
      if (!online) await new Promise(resolve => setTimeout(resolve, 350));
      const result = await shop.sendOrder(pending, scenario);
      pending = null;
      if (result.issues.length) {
        persist();
        issues=result.issues;
        products=await shop.readCatalog();
        render();
        showCart();
      } else confirmation(result);
    } catch (error) {
      if ($('#scenario')) $('#scenario').value='';
      if (scenario==='offline' || error.retry===false || !pending) {
        pending=null;
        lock(false);
        persist();
      }
      alert.textContent=online && pending?'Chưa nhận được phản hồi. Hãy kết nối mạng và gửi lại cùng yêu cầu.':error.message;
      alert.hidden = false;
      if(error.reprice){
        const old=quote?.target;
        try {
          const result=await shop.checkCart(cart);
          quote=result.deposit;
          if(result.issues.length){issues=result.issues;return showCart();}
          return checkout((old?'Cọc trước đó '+money(old)+'. ':'')+error.message);
        }catch{ alert.textContent='Chưa cập nhật được mức cọc. Hãy quay lại giỏ để kiểm tra.'; }
      }
      submit.disabled = false;
      submit.textContent = pending ? 'Gửi lại cùng yêu cầu' : cta;
    } finally {
      busy = false;
    }
  };
}

function confirmation(result) {
  const automatic=!!quote?.ready;
  openSheet(automatic?'Đơn hàng của bạn':online?'Shop đã nhận yêu cầu':'Xác nhận đơn thử', `
    <div class="body">
      <div class="receipt${automatic?' receipt-compact':''}">
        <span>${icon('check')}</span>
        <h3>${automatic?'Đã đặt hàng':online?'Chờ shop xác nhận':'Đã tạo đơn thử'}</h3><strong>${automatic?money(result.total):esc(result.id)}</strong>
        <p>${source === 'zalo' ? 'Liên kết Zalo' : 'Cửa hàng web'}${sample?' · Dữ liệu minh họa':''}</p>
      </div>
      ${automatic?`<div id="order-result" role="status"></div><div class="payment-box" aria-live="polite">Đang chuẩn bị mã. Vui lòng không gửi lại đơn.</div>
        <details><summary>Chi tiết đơn · ${money(result.total)}</summary>${cart.map(l=>cartItem(l,true)).join('')}</details>`:
        cart.map(l => cartItem(l, true)).join('')+summary(result.total)}
      ${online?`${automatic?'':'<p>Chưa giữ hàng. Shop sẽ kiểm tra lại số lượng và liên hệ trước khi giao.</p>'}
        <label>Liên kết tra cứu riêng<input id="receipt-link" readonly></label>
        <small>${local?'Chỉ mở trên máy này. ':''}Giữ kín liên kết để theo dõi đơn.</small>
        <div class="line"><button id="copy-status">Sao chép liên kết</button><button id="current-status">Xem trạng thái</button></div>`
        :'<p>Đơn chỉ hiển thị trên trang này. Không giữ hàng, thu tiền hay giao hàng.</p>'}
    </div>
    <div class="bottom"><button class="primary" id="home">Về cửa hàng</button></div>`);
  cart = [];
  issues = [];
  recipient = { name: '', phone: '', address: '', note:'' };
  quote=null;
  guest?.confirmation(result.token,automatic);
  persist();
  source = 'web';
  $('#qty').textContent = 0;
  history.replaceState(automatic?{privateLookup:true}:null, '', home);
  $('#home').onclick = () => { dialog.close(); reset(); window.scrollTo(0, 0); };
}

render();
$('#qty').textContent=units(cart);
if (pending) checkout();
else if (guest?.launch(privateKey)) { /* Lookup a private status link without creating an order. */ }
else if (online && params.has('product')) {
  const product=products.find(p=>p.code===params.get('product'));
  if (product) detail(product);
  else openSheet('Sản phẩm','<div class="body"><p>Mẫu hàng này hiện chưa mở bán.</p></div>');
} else if (online && history.state?.openCart && cart.length) {
  await refreshCart();
} else if (params.has('zalo') || (!online && location.search)) {
  try {
    cart = readLink(location.href, products);
    source = 'zalo';
    // Reopening this tab must preserve edits and require approval of any new price.
    if (online) history.replaceState({openCart:true},'',home);
    await refreshCart();
  } catch (error) {
    openSheet('Giỏ từ liên kết Zalo', '<div class="body"><p role="alert"></p></div>');
    $('dialog p').textContent = error.message;
  }
}
