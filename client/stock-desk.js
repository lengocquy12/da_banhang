import { button, field, node } from './ui.js';
import { describe, fold } from './rules.js';
import {
  action, adjustmentForm, amount, box, card, chip, counted, dateText, debtSummary, findVariant,
  heading, hint, holdsText, metrics, minutesField, onSite, openingForm, openingSummary, parcelForm,
  parcelSummary, pick, policyNote, readInt, receiptForm, receiptSummary, row, signed, skuForm,
  supplierForm, textField, title
} from './stock-forms.js';

const pages = new Map([
  ['inventory','Tồn kho'],['receipts','Nhập hàng'],['suppliers','Nhà cung cấp'],
  ['parcels','Lô ngoài'],['opening','Đầu kỳ'],['settings','Thiết lập']
]);
const relatedPage = {
  matrix:'inventory',detail:'inventory',sku:'inventory',adjust:'inventory',receipt:'receipts',
  supplier:'suppliers',parcel:'parcels'
};
const columns = new Map([
  ['available','Khả dụng'],['good','Tốt'],['held','Đang giữ'],['pending','Chờ kiểm'],
  ['bad','Lỗi'],['physical','Tại shop'],['transit','Đang giao'],['returning','Đang hoàn']
]);
const costKeys = ['good','pending','bad','transit','returning'];
const lacksCost = v => costKeys.some(key => v[key] > 0 && v[key+'Value'] == null);
const qty = (v,key) => key === 'physical' ? onSite(v) : v[key];
const low = v => v.available != null && v.available <= 3;
const stockTone = v => v.available===0?'negative':v.available==null||low(v)?'warning':'positive';
const link = (text,run) => button(text,run,'st-link');
const empty = text => box('st-empty',text);
const codeOf = id => 'DH'+String(id).padStart(6,'0');
// Chỉ giữ bộ lọc của tab hiện tại, tách theo người dùng và shop.
const browsing=new Map();

// Làm tròn để hiển thị. Giá vốn dùng để ghi kho do máy chủ tính trực tiếp từ tổng giá trị.
function average(v) {
  if (v.good == null || v.goodValue == null) return 'Chưa rõ';
  if (!v.good) return '—';
  const n = BigInt(v.good);
  const cents = (BigInt(v.goodValue)*200n+n)/(2n*n);
  const fraction = cents % 100n;
  return (cents/100n).toLocaleString('vi-VN')+(fraction ? ','+String(fraction).padStart(2,'0') : '')+'đ';
}

function filterBar(api,label,options,show) {
  const {view} = api;
  const search = textField('search',view.query,120,label);
  search.id = 'stock-search';
  search.type = 'search';
  search.setAttribute('aria-label',label);
  const filter = pick('filter',options,options.some(([key])=>key===view.filter)?view.filter:'');
  filter.id = 'stock-filter';
  filter.setAttribute('aria-label','Lọc danh sách');
  search.oninput = filter.onchange = () => {
    view.query = search.value;
    view.filter = filter.value;
    show(view.query,view.filter);
  };
  show(search.value,filter.value);
  return box('st-filters',search,filter);
}

function inventory(api) {
  const {data,body} = api;
  const {catalog} = data;
  if (data.enabled) {
    const checked = catalog.filter(v => v.good != null);
    const total = key => checked.reduce((n,v) => n+(key==='available'&&!v.active?0:qty(v,key)),0);
    const main = [['available','Khả dụng'],['held','Đang giữ'],['physical','Tại shop'],
      ['pending','Chờ kiểm'],['bad','Lỗi']];
    body.append(box('st-stack',
      metrics(main.map(([key,label]) => [label,checked.length ? counted(total(key)) : '—',key === 'available' ? 'focus' : ''])),
      hint('Đã kiểm '+checked.length+' / '+catalog.length+' SKU. Khả dụng để bán gồm hàng tốt chưa giữ của SKU đang bán.')));
  } else {
    body.append(box('st-notice',hint('Kiểm kê đầu kỳ trước khi quản lý số dư và giữ hàng theo SKU.'),
      link('Mở kiểm kê đầu kỳ',() => api.go('opening'))));
  }
  const table = box('st-stock-list');
  const filters = [
    ['','Tất cả SKU',() => true],['available','Còn bán',v=>v.active&&v.available>0],
    ['low','Sắp hết (0–3)',v=>v.active&&low(v)],['out','Hết hàng',v => v.active&&v.available === 0],
    ['pending','Chờ kiểm',v => v.pending > 0],['bad','Hàng lỗi',v => v.bad > 0],
    ['unknown','Chưa kiểm kê',v => v.good == null],['cost','Thiếu giá vốn',lacksCost],
    ['held','Đang giữ',v => v.held > 0],['transit','Đang giao',v => v.transit > 0],
    ['returning','Đang hoàn',v => v.returning > 0]
  ];
  const counter = chip('');
  const bar = filterBar(api,'Tìm mã, tên, bí danh, màu hoặc size',filters,(query,key) => {
    const chosen = filters.find(([id]) => id === key)[2];
    const entries = catalog.filter(v => chosen(v) && findVariant(v,query));
    counter.textContent = entries.length+' SKU';
    table.replaceChildren();
    if (!entries.length) {
      table.append(empty(catalog.length ? 'Không tìm thấy SKU phù hợp.' : 'Chưa có SKU. Thêm biến thể đầu tiên để bắt đầu.'));
      return;
    }
    table.append(box('st-stock-row st-stock-head',node('span','Sản phẩm / SKU'),
      ...[...columns.values()].map(label => node('span',label)),node('span','Vốn bình quân'),node('span','Thao tác')));
    for (const v of entries) {
      const sku = link(v.sku,() => api.go('detail',{sku:v.sku}));
      sku.classList.add('st-sku');
      const tools = box('st-stock-tools',link('Màu × size',() => api.go('matrix',{code:v.code})),
        data.enabled && link('Xử lý',() => api.go('adjust',{sku:v.sku})));
      const el = box('st-stock-row',
        box('st-name',sku,hint(describe(v)),hint('Danh mục · '+amount(v.price)),
          lacksCost(v) && chip('Thiếu giá vốn','warning')),
        ...[...columns].map(([key,label]) =>
          box('st-qty',node('span',label),key === 'available' ?
            v.active?chip(counted(v.available),stockTone(v)):chip('Ngừng bán') : node('strong',qty(v,key) ?? '—'))),
        box('st-qty st-average',node('span','Vốn bình quân'),node('strong',average(v))),tools);
      el.dataset.sku = v.sku;
      table.append(el);
    }
  });
  const plus = action('+ Thêm SKU',() => api.go('sku'));
  plus.id = 'stock-new-sku';
  if(api.desk){
    plus.classList.remove('accent');
    plus.textContent='Thêm SKU thủ công';
  }
  body.append(card(heading('Tồn theo biến thể',counter,plus),bar,table));
}

function matrix(api,code) {
  const group = api.data.catalog.filter(v => v.code === code);
  if (!group.length) return api.body.append(empty('Mẫu này đã thay đổi.'));
  const sizes = [...new Set(group.map(v => v.size))].sort((a,b) => String(a).localeCompare(String(b),'vi',{numeric:true}));
  const table = node('table','','st-matrix');
  const top = table.createTHead().insertRow();
  top.append(node('th','Màu / Size'),...sizes.map(size => node('th',size || 'Không size')));
  const tbody = table.createTBody();
  for (const color of new Set(group.map(v => v.color))) {
    const tr = tbody.insertRow();
    tr.append(node('th',color || 'Không màu'));
    for (const size of sizes) {
      const td = tr.insertCell();
      const matches = group.filter(v => v.size === size && v.color === color);
      if (!matches.length) td.textContent = '—';
      for (const v of matches) {
        const open = button('',() => api.go('detail',{sku:v.sku}),'st-matrix-cell');
        open.dataset.sku = v.sku;
        open.append(chip(counted(v.available),stockTone(v)),node('span',v.sku),...(!v.active ? [chip('Ngừng bán')] : []));
        td.append(open);
      }
    }
  }
  api.body.append(card(heading(code+' · '+group[0].name,action('+ Thêm màu × size',()=>api.go('sku',{code}))),
    api.desk && link('Đăng web',()=>api.desk.go('web',{code})),
    hint('Số trong mỗi ô là số còn bán được. Chọn một SKU để xem nhật ký.'),box('st-table',table)));
}

const movementLabels = {
  open:'Kiểm kê đầu kỳ',receipt:'Nhập hàng',adjust:'Điều chỉnh',delivery:'Giao nhận',parcel:'Lô ngoài',
  count:'Kiểm đếm',damage:'Cách ly hàng lỗi',pass:'Kiểm đạt',fail:'Kiểm lỗi',recover:'Khôi phục',
  discard:'Hủy hàng lỗi',cost:'Bổ sung vốn',hold:'Giữ hàng',reserve:'Giữ hàng',release:'Nhả hàng',
  cancel:'Hủy đơn',expire:'Hết hạn giữ',ship:'Bàn giao hãng',deliver:'Giao thành công',
  return:'Chuyển hoàn',receive:'Nhận hoàn',inspect:'Kiểm hàng hoàn',confirm:'Xác nhận đơn',
  rehold:'Giữ lại',revise:'Điều chỉnh phần giữ'
};

function movement(api,m) {
  const detail = m.detail ?? {};
  const kind = detail.action ?? detail.kind ?? m.op;
  let label = movementLabels[kind] ?? movementLabels[m.op] ?? m.op;
  if (kind === 'fail' && m.op !== 'adjust') label = 'Giao thất bại';
  if (kind === 'ship') label = detail.parcel ? 'Ghi nhận đang giao' : 'Xuất bàn giao hãng';
  const receipt = api.data.receipts.find(r => r.id === (m.receiptId ?? detail.receiptId));
  const orderId = m.orderId ?? detail.orderId;
  const ref = [...new Set([orderId && codeOf(orderId),m.orderVersion && 'Phiên bản '+m.orderVersion,
    detail.position != null && 'Dòng '+detail.position,m.source,detail.source,
    detail.origin && 'Lô gốc '+detail.origin,m.reason].filter(Boolean))].join(' · ');
  const table = node('table','','st-ledger');
  const tr = table.createTHead().insertRow();
  for (const label of ['Nhóm','Thay đổi','Số dư','Đổi vốn','Vốn sau']) tr.append(node('th',label));
  const tbody = table.createTBody();
  for (const key of ['good','held','pending','bad','transit','returning']) {
    const line = tbody.insertRow();
    const cost = key+'Value';
    line.append(node('th',columns.get(key)));
    for (const text of [m.delta[key] == null ? '—' : signed(m.delta[key]),counted(m.after[key]),
      key === 'held' ? '—' : amount(m.delta[cost]),key === 'held' ? '—' : amount(m.after[cost])]) {
      line.insertCell().textContent = text;
    }
  }
  const moved = [];
  for (const [key,name] of columns) {
    if (m.delta[key]) moved.push(name+' '+signed(m.delta[key]));
  }
  const available = m.after.good == null ? null : m.after.good-m.after.held;
  const el = node('details','','st-movement');
  const summary = node('summary');
  const unit = detail.unit && average({goodValue:detail.unit.value,good:detail.unit.quantity});
  const priceLabel = ['open','adjust'].includes(m.op) && !detail.parcel ? 'Giá vốn / món' :
    m.op === 'ship' && !detail.parcel ? 'Tổng vốn xuất' : 'Giá trị lô liên quan';
  summary.append(box('',node('strong','#'+m.number+' · '+label),hint(dateText(m.recordedAt)),
    hint(moved.join(' · ') || 'Cập nhật số dư')),chip('Còn bán '+counted(available)));
  el.append(summary,box('st-stack',
    hint('Thực tế · '+dateText(m.occurredAt)+' · Ghi sổ · '+dateText(m.recordedAt)),ref && node('strong',ref),
    Object.hasOwn(detail,'cost') && hint(priceLabel+' · '+amount(detail.cost)+(unit ? ' · Bình quân khi xuất '+unit : '')),
    ...(detail.lines ?? []).map(l => hint('Dòng '+l.position+' × '+l.quantity+' · Vốn xuất '+amount(l.cost))),
    receipt && link('Mở phiếu nhập #'+receipt.number,() => api.go('receipt',{id:receipt.id})),box('st-table',table)));
  return el;
}

function detail(api,v) {
  const history = box('st-stack',hint('Đang tải phát sinh…'));
  const affected = costKeys.filter(k => v[k] > 0 && v[k+'Value'] == null);
  const links=api.data.catalog.filter(item=>item.code===v.code).map(item=>{
    const open=link(item.sku,()=>api.selectVariant(item.sku));
    if(item.sku===v.sku)open.setAttribute('aria-current','true');
    return box('st-line',open,hint([item.color,item.size&&'Size '+item.size].filter(Boolean).join(' · ')),
      chip(item.active?'Còn bán '+counted(item.available):'Ngừng bán',item.active?stockTone(item):''));
  });
  const variants=box('st-card st-siblings',title('Biến thể · '+v.code),...links);
  const content=box('st-stack',
    card(heading(v.sku,link('Màu × size',() => api.go('matrix',{code:v.code})),
      api.desk && link('Đăng web',()=>api.desk.go('web',{code:v.code}))),
      hint(describe(v)+' · Giá danh mục '+amount(v.price)+(v.active?'':' · Ngừng bán')),
      metrics([...columns].map(([key,label]) => [label,counted(qty(v,key)),key === 'available' ? 'focus' : ''])),
      v.held && hint('Đang giữ · '+holdsText(v))),
    card(title('Giá vốn theo nhóm'),
      metrics([['Bình quân tốt',average(v),'focus'],...costKeys.map(key => [columns.get(key),amount(v[key+'Value'])])]),
      v.pendingSplit && hint('Chờ thường '+v.pendingSplit.qty+' · Vốn '+amount(v.pendingSplit.value)+
        ' · Hoàn chờ kiểm '+v.returnPending+' · Vốn '+amount(v.pendingSplit.returnValue)),
      affected.length && box('st-notice','Thiếu vốn · '+affected.map(key => columns.get(key)+' × '+v[key]).join(' · '))),
    card(title('Nhật ký kho'),hint('Mở từng chứng từ để đối chiếu số dư và giá vốn sau giao dịch.'),history)
  );
  api.body.append(links.length>1?box('st-split',variants,content):content);
  if (api.data.enabled) api.actions.append(action('Kiểm kê và xử lý',() => api.go('adjust',{sku:v.sku})));
  api.history(v.sku).then(rows => {
    if (history.isConnected) history.replaceChildren(...(rows.length ?
      rows.map(m => movement(api,m)) : [empty('Chưa có phát sinh của SKU này.')]));
  }).catch(err => {
    if (history.isConnected) history.replaceChildren(hint(err.message),link('Thử lại',api.refresh));
  });
}

function suppliers(api) {
  const {suppliers,debts} = api.data;
  const list = box('st-stack');
  const bar = filterBar(api,'Tìm nhà cung cấp',[['','Tất cả trạng thái'],['active','Đang dùng'],['inactive','Ngừng dùng']],
    (query,status) => {
      const matches = suppliers.filter(s => (!status || s.active === (status === 'active')) &&
        fold([s.code,s.name,s.contact].join(' ')).includes(fold(query)));
      list.replaceChildren(...matches.map(s => box('st-line',row(
        box('st-grow',node('strong',s.code+' · '+s.name),s.contact && hint(s.contact)),
        s.active ? chip('Đang dùng','positive') : chip('Ngừng dùng'),
        button('Sửa',() => api.go('supplier',{code:s.code}))))));
      if (!matches.length) list.append(empty('Chưa có nhà cung cấp phù hợp.'));
    });
  const plus = action('+ Thêm',() => api.go('supplier'));
  plus.id = 'stock-new-supplier';
  api.body.append(card(heading('Nhà cung cấp',plus),bar,list));
  if (debts.length) api.body.append(card(title(api.data.enabled ? 'Đối chiếu công nợ đầu kỳ' : 'Nháp công nợ đầu kỳ'),
    ...debts.map(d => box('st-line',node('strong',d.supplier+' · '+d.source),debtSummary(d)))));
}

function receipts(api) {
  const {data} = api;
  const list = box('st-stack');
  const bar = filterBar(api,'Tìm số phiếu, nhà cung cấp, mã ngoài, SKU',
    [['','Tất cả phiếu'],['draft','Nháp'],['posted','Đã ghi kho']],(query,status) => {
      const matches = data.receipts.filter(({number,posted,data:d}) => {
        const name = data.suppliers.find(s => s.code === d.supplier)?.name;
        return (!status || posted === (status === 'posted')) &&
          fold([number,d.supplier,name,d.external,...d.lines.map(l => l.sku)].join(' ')).includes(fold(query));
      });
      list.replaceChildren(...matches.map(r => {
        const d = r.data;
        const open = button('',() => api.go('receipt',{id:r.id}),'st-receipt');
        open.append(box('st-grow',node('strong',['#'+r.number,d.supplier,d.external].filter(Boolean).join(' · ')),
          hint(dateText(d.occurredAt)+' · '+d.lines.length+' dòng')),
        r.posted ? chip('Đã ghi kho','positive') : chip('Nháp','warning'),
        node('strong',r.posted ? amount(r.result.total) : 'Mở nháp'),node('span','›','st-chevron'));
        return open;
      }));
      if (!matches.length) list.append(empty('Chưa có phiếu nhập phù hợp.'));
    });
  const plus = action('+ Tạo phiếu',() => api.go('receipt'));
  plus.id = 'stock-new-receipt';
  const setup = !data.enabled ? ['Chốt kiểm kê đầu kỳ trước khi nhận hàng.','opening'] :
    !data.catalog.length ? ['Thêm SKU vào danh mục trước khi lập phiếu.','inventory'] : null;
  plus.disabled = !!setup;
  api.body.append(card(heading('Phiếu nhập',plus),setup &&
    box('st-notice',setup[0],link('Mở '+pages.get(setup[1]),() => api.go(setup[1]))),bar,list));
}

function parcels(api) {
  const {parcels} = api.data;
  api.body.append(card(title('Lô ngoài hệ thống'),
    hint('Xử lý từng SKU đã gửi trước mốc đầu kỳ. Hàng gửi theo đơn trong hệ thống được xử lý ở Quản lý đơn.'),
    ...parcels.map(p => box('st-line',
      row(box('st-grow',node('strong',p.source+' · '+p.sku+' × '+p.quantity),hint('Vốn khi gửi · '+amount(p.cost))),
        p.transit || p.delivered || p.returning || p.pending ?
          button('Xử lý',() => api.go('parcel',{id:p.id})) : chip('Đã kiểm hết','positive')),
      parcelSummary(p))),
    !parcels.length && empty('Không có lô ngoài đầu kỳ.')));
}

function settings(api) {
  const {data} = api;
  if (!data.enabled) {
    api.body.append(card(title('Thời hạn giữ hàng'),hint(policyNote),
      button('Đặt hạn khi kiểm kê',() => api.go('opening'))));
    return;
  }
  const minutes = minutesField(data.minutes);
  const report = box('st-stack');
  const reconcile = api.command('Đối chiếu số dư',async () => {
    const issues = await api.check();
    if (report.isConnected) report.replaceChildren(...(issues.length ?
      issues.map(issue => box('st-notice',issue)) : [chip('Số dư khớp với nhật ký và các đơn','positive')]));
  },'stock-check',false);
  api.body.append(
    card(title('Thời hạn giữ hàng'),field('Số phút cho mỗi lượt giữ mới',minutes),hint(policyNote),
      link('Xem kiểm kê đầu kỳ đã chốt',()=>api.go('opening'))),
    card(heading('Đối chiếu kho',reconcile),
      hint('Kiểm tra nhật ký, số dư, phần giữ và hàng đang đi. Chênh lệch cần được kiểm tra thủ công.'),report));
  api.watch(latest => latest.version !== data.version ? 'Thiết lập kho đã thay đổi.' : '');
  api.actions.append(api.command('Lưu thời hạn',() =>
    api.save('policy',{version:data.version,minutes:readInt(minutes,true)},'settings')));
}

function renderPage(api) {
  const {data,view,body} = api;
  const v = view.sku && data.catalog.find(it => it.sku === view.sku);
  if (view.sku && !v) return body.append(empty('SKU không còn trong danh mục.'));
  switch (view.name) {
    case 'opening':
      if (!data.enabled) return openingForm(api);
      return body.append(data.opening ? openingSummary(data,data.opening) :
        card(title('Đã chốt đầu kỳ'),hint(dateText(data.startedAt))));
    case 'inventory': return inventory(api);
    case 'matrix': return matrix(api,view.code);
    case 'detail': return detail(api,v);
    case 'adjust': return adjustmentForm(api,v,view.receiptId);
    case 'sku': return skuForm(api);
    case 'receipts': return receipts(api);
    case 'receipt': {
      const r = data.receipts.find(item => item.id === view.id);
      if (view.id && !r) return body.append(empty('Không tìm thấy phiếu nhập.'));
      if (r?.posted) return body.append(receiptSummary(api,r.data,r.result,r));
      return receiptForm(api,r);
    }
    case 'suppliers': return suppliers(api);
    case 'supplier': return supplierForm(api,data.suppliers.find(s => s.code === view.code));
    case 'parcels': return parcels(api);
    case 'parcel': {
      const p = data.parcels.find(item => item.id === view.id);
      if (!p || !(p.transit || p.returning || p.delivered || p.pending)) return body.append(empty('Lô này không còn hàng cần xử lý.'));
      return parcelForm(api,p);
    }
    case 'settings': return settings(api);
  }
}

export function stockDesk({read,write,history,check,preview},host,desk) {
  const browserKey=desk&&JSON.stringify([desk.shop,desk.room,desk.actor]);
  if (!document.querySelector('link[href="/stock-desk.css"]')) {
    const style = document.createElement('link');
    Object.assign(style,{rel:'stylesheet',href:'/stock-desk.css'});
    document.head.append(style);
  }
  const dialog = node(host?'section':'dialog');
  dialog.id = 'stock-desk';
  dialog.setAttribute('aria-labelledby',host?'page-title':'stock-heading');
  const heading = node('h2','Kho hàng');
  heading.id = 'stock-heading';
  const status = chip('');
  status.id = 'stock-status';
  const back = link('‹ Trở về',previous);
  back.id = 'stock-back';
  const reload = link('Làm mới',changed);
  const close = button('×',async () => { if (await leave()) clear(); },'st-close');
  close.id = 'stock-close';
  close.setAttribute('aria-label','Đóng kho hàng');
  const top = box('st-head',back,heading,status,reload,close);
  if(host){heading.remove();close.remove();}
  const addProduct=desk && action('Thêm sản phẩm',()=>desk.go('product'));
  if(addProduct)addProduct.id='stock-add-product';
  const nav = node('nav','','st-nav');
  nav.setAttribute('aria-label','Quản lý kho');
  for (const [key,label] of pages) {
    const tab = button(label,() => go(key),'st-tab');
    tab.dataset.page = key;
    nav.append(tab);
  }
  const alert = box('st-message');
  alert.id = 'stock-alert';
  alert.setAttribute('role','status');
  const conflict = box('st-message');
  conflict.setAttribute('role','alert');
  const body = box('st-stack');
  body.id = 'stock-body';
  body.tabIndex = -1;
  body.autofocus = true;
  const actions = box('st-row');
  actions.id = 'stock-actions';
  dialog.append(top,nav,alert,conflict,body,actions);
  (host||document.body).append(dialog);

  let data,watch,resume,saveDraft,busy=false,loading=false,queued=false,dirty=false,session=0,readId=0;
  let trail = [],draftSaved=false;
  function tell(message='',success=false) {
    alert.classList.toggle('st-success',success);
    alert.replaceChildren(...(message ? [node('span',message)] : []));
  }
  function rememberPosition() {
    const view=trail.at(-1);
    if(view)view.scroll=body.scrollTop;
    if(browserKey) {
      const list=trail.find(page=>page.name==='inventory');
      if(list)browsing.set(browserKey,{...list});
    }
  }
  async function leave() {
    if(busy)return false;
    draftSaved=false;
    rememberPosition();
    if(!dirty)return true;
    if(!saveDraft || !desk)return confirm('Bỏ các thay đổi chưa lưu trên phiếu này?');
    if(saveDraft.op==='openingDraft'&&!confirm('Lưu nháp số đếm trước khi rời kiểm kê? Hủy để tiếp tục nhập.'))return false;
    const owner=session;
    try {
      const payload=saveDraft.fields();
      busy=true;
      body.inert=actions.inert=true;
      await write(saveDraft.op,payload);
      if(owner!==session)return false;
      dirty=false;
      draftSaved=true;
      watch=resume=saveDraft=null;
      const updated=await read();
      if(owner!==session)return false;
      data=updated;
      return true;
    } catch(error) {
      if(owner!==session)return false;
      tell(error.message);
      if(!dirty)return true;
      return confirm(error.message+' Chưa lưu được nháp. Bỏ thay đổi và rời phiếu?');
    } finally {
      if(owner===session) {
        body.inert=actions.inert=busy=false;
        runQueued();
      }
    }
  }
  function clear() {
    // Vô hiệu hóa cả phản hồi đọc/ghi cũ có thể đến sau khi đổi quyền hoặc đổi shop.
    session++;
    readId++;
    if (!host && dialog.open) dialog.close();
    data = watch = resume = saveDraft = null;
    trail = [];
    busy = loading = queued = dirty = false;
    dialog.removeAttribute('aria-busy');
    body.inert = actions.inert = false;
    for (const el of [status,body,actions,conflict,alert]) el.replaceChildren();
    back.hidden = nav.hidden = true;
  }
  dialog.oncancel = async event => {
    event.preventDefault();
    if (resume && !busy) previous();
    else if (await leave()) clear();
  };
  body.oninput = e => {
    if (watch && e.target.type !== 'search') {
      dirty = true;
      tell();
    }
  };
  function displayNav() {
    const view = trail.at(-1);
    back.hidden = !resume && trail.length < 2;
    back.textContent = resume ? '‹ Sửa' : '‹ Trở về';
    nav.hidden = !!resume || !view || !pages.has(view.name);
    if(addProduct)addProduct.hidden=nav.hidden;
    for (const el of nav.children) {
      el.hidden=el.dataset.page==='opening' && data?.enabled && view?.name!=='opening';
      if (view?.name === el.dataset.page) el.setAttribute('aria-current','page');
      else el.removeAttribute('aria-current');
    }
  }
  async function go(name,args={}) {
    if (trail.at(-1)?.name === name && pages.has(name)) return;
    if (!await leave()) return;
    if (pages.has(name)) trail = [];
    trail.push({name,...(name==='inventory'?browsing.get(browserKey):{}),...args});
    draw();
    if(draftSaved)tell('Đã lưu nháp · Chưa ghi kho',true);
  }
  async function previous() {
    if (busy) return;
    if (resume) {
      resume();
      resume = null;
      displayNav();
      tell();
    } else if (trail.length > 1 && await leave()) {
      trail.pop();
      draw();
      if(draftSaved)tell('Đã lưu nháp · Chưa ghi kho',true);
    }
  }
  function review(summary,label,post) {
    const fields = [...body.children],buttons = [...actions.children],scroll = body.scrollTop;
    resume = () => {
      body.replaceChildren(...fields);
      actions.replaceChildren(...buttons);
      body.scrollTop = scroll;
    };
    displayNav();
    body.replaceChildren(summary);
    body.scrollTop = 0;
    actions.replaceChildren(button('Sửa phiếu',previous),command(label,post));
  }
  function draw(keep=false,draft) {
    const scroll = keep ? body.scrollTop : trail.at(-1)?.scroll??0;
    const focused = keep && body.contains(document.activeElement) ? document.activeElement : null;
    const view = trail.at(-1);
    watch = resume = saveDraft = null;
    dirty = !!draft;
    conflict.replaceChildren();
    if (!keep) tell();
    body.replaceChildren();
    actions.replaceChildren();
    status.textContent = data.enabled ? 'Đang quản lý' : 'Chưa khởi tạo kho';
    status.className = 'st-chip '+(data.enabled ? 'positive' : 'warning');
    displayNav();
    const owner = session;
    if(addProduct){
      const first=view.name==='opening' && !data.enabled && !data.version && !data.opening &&
        !data.orders.length && !data.catalog.length && !view.manual && !desk.params.tab && !draft;
      if(first){
        const logo=node('img');
        logo.src='/desk/logo.svg';
        logo.alt='';
        body.append(box('st-card ds-first-product',logo,title('Thêm sản phẩm đầu tiên'),
          hint('Chọn ảnh, nhập giá và số lượng từng màu, size. Mã hàng được tạo tự động.'),
          addProduct,link('Mở kiểm kê đầu kỳ',()=>{view.manual=true;draw();})));
        return;
      }
      top.append(addProduct);
    }
    renderPage({
      body,actions,view,data,draft,desk,go,history,check,save,command,review,alert:tell,refresh:changed,
      selectVariant(sku) {
        if(view.name!=='detail'||view.sku===sku||busy)return;
        const list=body.querySelector('.st-siblings');
        const scroll=list.scrollTop;
        view.sku=sku;
        draw();
        const next=body.querySelector('.st-siblings');
        next.scrollTop=scroll;
        next.querySelector('[aria-current]')?.focus({preventScroll:true});
      },
      onLeaveDraft:(op,fields)=>{saveDraft={op,fields};},
      async addSupplier(payload) {
        await write('supplier',payload);
        return owner===session;
      },
      watch:compare => {watch = compare;},dirty:() => {dirty = true;},
      async preview(d) {
        const result = await preview(d);
        if (owner === session) return result;
      }
    });
    if (focused?.id) {
      const el = document.getElementById(focused.id);
      el?.focus({preventScroll:true});
      if (el?.type === 'search') el.setSelectionRange(focused.selectionStart,focused.selectionEnd);
    }
    body.scrollTop = scroll;
  }

  function runQueued() {
    if (queued && !busy && !loading) changed();
  }
  async function fetchData(message='') {
    const id = ++readId;
    loading = true;
    queued = false;
    try {
      const latest = await read();
      if (id !== readId) return;
      data = latest;
      if (watch) {
        // Giữ nguyên dữ liệu đang nhập và phiên bản gốc của phiếu, kể cả ở bước đối chiếu.
        const warning = watch(latest);
        conflict.replaceChildren();
        if (warning) {
          if (warning.draft) {
            const reconcile = command('Đối chiếu lại',() => {
              const original = warning.draft();
              draw(false,original);
              tell('Đã giữ số đếm. Hãy kiểm tra lại các đơn và SKU mới trước khi lưu.');
            },'stock-reconcile',false);
            conflict.append(node('span',warning.message),reconcile);
          } else {
            const reset = button('Xem bản mới',() => {
              if(!busy&&(!dirty||confirm('Bỏ thay đổi chưa lưu và đọc lại bản mới?')))draw();
            });
            conflict.append(node('span',warning+' Nội dung đang nhập được giữ lại.'),reset);
          }
        }
      } else {
        if (!trail.length) {
          const params=desk?.params??{};
          const name=pages.has(params.tab)?params.tab:data.enabled||params.sku?'inventory':'opening';
          const list=name==='inventory'?browsing.get(browserKey):null;
          trail=[{name,...list,...(params.filter?{filter:params.filter,query:'',scroll:0}:{})}];
          if(name==='inventory'&&params.sku)trail.push({name:'detail',sku:params.sku});
          if(name==='receipts'&&params.key)trail.push({name:'receipt',id:params.key});
        }
        draw(!message&&body.querySelector('.st-card')!==null);
        if (message) tell(message,true);
      }
    } catch (err) {
      if (id !== readId) return;
      if (!data) body.replaceChildren();
      tell([message,err.message].filter(Boolean).join(' '));
      alert.append(button('Đọc lại',changed));
    } finally {
      if (id === readId) {
        loading = false;
        runQueued();
      }
    }
  }
  function changed() {
    if (host?!dialog.isConnected:!dialog.open) return;
    if (busy || loading) queued = true;
    else return fetchData();
  }
  async function save(op,payload,name,args={}) {
    const owner = session;
    const result = await write(op,payload);
    if (owner !== session) return;
    const message = ['openingDraft','receiptDraft'].includes(op) ? 'Đã lưu nháp' :
      op === 'open' ? 'Đã chốt đầu kỳ' : op === 'receipt' ? 'Đã nhận hàng · Đã ghi kho' :
      op === 'sku' ? 'Đã tạo '+result.created.length+' SKU' : 'Đã lưu thay đổi';
    dirty = false;
    watch = resume = saveDraft = data = null;
    trail = pages.has(name) ? [] : [{name:relatedPage[name]}];
    trail.push({name,...args});
    body.replaceChildren(hint('Đang đọc lại số dư…'));
    actions.replaceChildren();
    conflict.replaceChildren();
    nav.hidden = back.hidden = true;
    await fetchData([message,result?.receiptNumber && 'Phiếu nhập #'+result.receiptNumber,
      result?.number && 'Chứng từ #'+result.number].filter(Boolean).join(' · '));
  }
  function command(label,run,id='stock-post',primary=true) {
    const el = button(label,async () => {
      if (busy) return;
      const owner = session;
      busy = true;
      if (loading) {
        readId++;
        loading = false;
        queued = true;
      }
      tell();
      try {
        const result = run();
        if (result) {
          dialog.setAttribute('aria-busy','true');
          body.inert = actions.inert = true;
          await result;
        }
      } catch (err) {
        if (owner === session) tell(err.message);
      } finally {
        if (owner === session) {
          body.inert = actions.inert = busy = false;
          dialog.removeAttribute('aria-busy');
          runQueued();
        }
      }
    },primary ? 'small accent' : 'small');
    el.id = id;
    return el;
  }
  function open() {
    if (dialog.open || (host && data)) return changed();
    clear();
    body.append(hint('Đang tải kho hàng…'));
    if(!host)dialog.showModal();
    return changed();
  }
  return {open,clear,changed,leave,unsaved:()=>busy||dirty};
}
