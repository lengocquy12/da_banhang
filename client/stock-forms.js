import {openingMatch,sourceKey,variantKey} from './stock-sources.js';
import { button, field, input, node, option } from './ui.js';
import { describe, fold, money } from './rules.js';

const maxMoney = 9_000_000_000_000;
const maxQuantity = 1_000_000;
const viTime = new Intl.DateTimeFormat('vi-VN', {
  timeZone:'Asia/Ho_Chi_Minh', day:'2-digit', month:'2-digit', year:'numeric',
  hour:'2-digit', minute:'2-digit', second:'2-digit', hourCycle:'h23'
});

export const dateText = iso => iso ? viTime.format(new Date(iso)) : 'Chưa rõ';
export const amount = n => n == null ? 'Chưa rõ' : money(n);
export const counted = n => n == null ? 'Chưa kiểm' : n.toLocaleString('vi-VN');
export const signed = n => (n > 0 ? '+' : '') + counted(n);
export const variant = v => v.sku + ' · ' + describe(v);
export const onSite = v => v.good == null ? null : v.good + v.pending + v.bad;
export const hint = text => node('p',text,'st-hint');
export const title = text => node('h3',text);
export const chip = (text,tone='') => node('span',text,'st-chip '+tone);
export const action = (text,run) => button(text,run,'small accent');

export function box(cls,...children) {
  const el = node('div','',cls);
  el.append(...children.filter(Boolean));
  return el;
}
export const row = (...children) => box('st-row',...children);
export const card = (...children) => box('st-card',...children);
const grid = (...children) => box('st-grid',...children);
export const heading = (text,...tools) => box('st-heading',title(text),...tools);

export function metrics(entries) {
  return box('st-metrics',...entries.map(([label,value,tone='']) =>
    box('st-stat '+tone,node('span',label),node('strong',value))));
}

export function pick(name,choices,value) {
  const el = node('select');
  el.name = name;
  for (const [key,label] of choices) option(el,label,key);
  if (value != null) el.value = value;
  return el;
}

export function textField(name,value='',limit=100,placeholder='') {
  const el = input('text',value ?? '','');
  Object.assign(el,{name,maxLength:limit,placeholder,autocomplete:'off'});
  return el;
}

export function intField(name,value,placeholder='',max=maxQuantity) {
  const el = input('number',value ?? '','');
  Object.assign(el,{name,min:0,max,placeholder});
  return el;
}
const cash = (name,value,placeholder='') => intField(name,value,placeholder,maxMoney);

// datetime-local không có múi giờ. Nhập và hiển thị theo giờ Việt Nam cả khi máy dùng múi giờ khác.
function dateField(name,iso) {
  const local = new Date((iso ? Date.parse(iso) : Date.now()) + 7*3600_000).toISOString().slice(0,19);
  const el = input('datetime-local',local,'');
  Object.assign(el,{name,step:1});
  return el;
}
function readTime(el) {
  const local = required(el);
  return (local.length === 16 ? local + ':00' : local) + '+07:00';
}

function invalid(el,message) {
  el.focus();
  throw new Error(message);
}
export function required(el) {
  const name = el.labels?.[0]?.firstChild?.textContent || el.name;
  return el.value.trim() || invalid(el,'Hãy nhập hoặc chọn “'+name+'”.');
}
export function readInt(el,optional=false) {
  if (optional && el.value === '' && !el.validity.badInput) return null;
  if (!/^\d+$/.test(el.value) || !el.validity.valid) {
    const label = el.labels?.[0]?.firstChild?.textContent || el.name;
    invalid(el,'“'+label+'” cần là số nguyên từ '+el.min+' đến '+counted(Number(el.max))+'.');
  }
  return Number(el.value);
}

function supplierChoice(suppliers,code) {
  const choices = suppliers.filter(s => s.active || s.code === code)
    .map(s => [s.code,s.code+' · '+s.name+(s.active ? '' : ' · Ngừng dùng')]);
  return pick('supplier',[['','Chọn nhà cung cấp'],...choices],code);
}
function skuChoice(catalog,sku) {
  return pick('sku',[['','Chọn SKU'],...catalog.map(v => [v.sku,variant(v)])],sku);
}
export function findVariant(v,query) {
  const all = fold([variant(v),...(v.aliases ?? [])].join(' '));
  return fold(query).split(' ').every(word => all.includes(word));
}
function debtFields(data={}) {
  const payable = cash('payable',data.payable,'Chưa rõ');
  const paid = cash('paid',data.paid,'Chưa rõ');
  return {
    payable,paid,
    controls:[field('Phải trả nhà cung cấp (đ)',payable),field('Đã trả (đ)',paid)],
    read:() => ({payable:readInt(payable,true),paid:readInt(paid,true)})
  };
}
export function debtSummary(d) {
  return metrics([
    ['Phải trả',amount(d.payable)],['Đã trả',amount(d.paid)],
    ['Còn nợ',amount(d.paid == null || d.payable == null ? null : d.payable - d.paid)]
  ]);
}

export function minutesField(value) {
  const el = intField('minutes',value,'Không giới hạn',525600);
  el.min = 1;
  return el;
}
export const policyNote = 'Để trống nếu giữ vô hạn. Hết hạn, đơn chưa giao và chưa cọc sẽ nhả hàng. Cần giữ lại trước khi giao. Đơn có cọc xử lý thủ công.';

const orderStates = new Map([
  ['held','Ở shop · Giữ cho khách'],['transit','Đã giao hãng · Đang giao'],
  ['returning','Đang hoàn'],['returned','Đã hoàn · Đã tính vào số đếm'],
  ['closed','Đã xử lý trước mốc']
]);
const outside = [...orderStates].filter(([key]) => ['transit','returning'].includes(key));

function openingExtras(api,draft) {
  const {suppliers,catalog} = api.data;
  const orders = api.data.orders.map(o => {
    const saved = draft.orders?.find(item => item.id === o.id);
    const old = saved?.version === o.version ? saved : null;
    const state = pick('state',[['','Chọn trạng thái'],...orderStates],old?.state);
    const source = textField('source',old?.source,100,'Mã vận đơn nếu đang đi');
    const items = o.lines.map(l => (l.sku || 'Chưa gắn SKU')+' × '+l.quantity).join(' · ');
    return {
      el:box('st-grid st-order',box('',node('strong',o.code),hint(items),
        ...(o.issues??[]).map(issue=>box('st-notice',issue)),
        draft.stamp && !old && chip(saved ? 'Đơn đã thay đổi' : 'Đơn mới','warning')),
        field('Đối chiếu đơn',state),field('Nguồn đối chiếu',source)),
      read:final => ({
        id:o.id, version:o.version, state:final ? required(state) : state.value,
        source:final && outside.some(([key]) => state.value === key) ? required(source) : source.value.trim()
      })
    };
  });
  function repeat(label,explanation,addLabel,initial,make) {
    const list = box('st-stack');
    const rows = new Set();
    function add(data={}) {
      const item = make(data);
      const remove = button('Bỏ dòng',() => {
        entries.remove();
        rows.delete(item);
        api.dirty();
      },'st-link st-danger');
      const entries = box('st-extra',grid(...item.controls),remove);
      rows.add(item);
      list.append(entries);
      return entries;
    }
    for (const item of initial ?? []) add(item);
    const plus = button(addLabel,() => {
      api.dirty();
      add().querySelector('select').focus();
    });
    return {
      el:card(heading(label,plus),hint(explanation),list),
      read:final => [...rows].map(item => item.read(final))
    };
  }
  const external = repeat('Hàng gửi ngoài hệ thống',
    'Chỉ thêm hàng đã gửi trước mốc và chưa có trong các đơn ở trên. Mỗi mã chứng từ và SKU ghi một lần.',
    '+ Thêm lô ngoài',draft.external,d => {
      const sku = skuChoice(catalog,d.sku);
      const state = pick('state',outside,d.state);
      const source = textField('source',d.source);
      const quantity = intField('quantity',d.quantity);
      quantity.min = 1;
      const cost = cash('cost',d.cost,'Chưa rõ');
      return {
        controls:[field('SKU đã gửi',sku),field('Trạng thái',state),field('Số lượng',quantity),
          field('Giá vốn / món (đ)',cost),field('Mã chứng từ',source)],
        read:final => ({sku:final ? required(sku) : sku.value,state:state.value,quantity:readInt(quantity,!final),
          source:final ? required(source) : source.value.trim(),cost:readInt(cost,true)})
      };
    });
  const debts = repeat('Công nợ đầu kỳ',
    'Nếu chưa có nhà cung cấp, hãy lưu nháp rồi mở mục Nhà cung cấp. Để trống nếu chưa rõ số tiền, nhập 0 nếu đã xác nhận bằng 0.',
    '+ Thêm công nợ',draft.debts,d => {
      const supplier = supplierChoice(suppliers,d.supplier);
      const source = textField('source',d.source);
      const kind=pick('sourceKind',[['','Nhận dạng theo mã'],['document','Số chứng từ'],['note','Ghi chú cần đối chiếu']],d.sourceKind);
      const debt = debtFields(d);
      return {
        controls:[field('Nhà cung cấp',supplier),field('Nguồn đối chiếu',source),field('Loại nguồn',kind),...debt.controls],
        read:final => ({supplier:final ? required(supplier) : supplier.value,
          source:final ? required(source) : source.value.trim(),...(kind.value?{sourceKind:kind.value}:{}),...debt.read()})
      };
    });
  return {
    controls:[
      card(title('Đơn đã xác nhận · '+orders.length),
        hint('Đối chiếu từng đơn với hiện trạng thực tế. Hàng đã giao hãng và hàng đang hoàn cần mã vận đơn.'),
        ...orders.map(o => o.el)),external.el,debts.el
    ],
    read:final => ({orders:orders.map(o => o.read(final)),external:external.read(final),debts:debts.read(final)})
  };
}

export function openingForm(api) {
  const {data,body,actions} = api;
  const draft = api.draft ?? data.opening ?? {};
  const startedAt = dateField('startedAt',draft.startedAt);
  const minutes = minutesField(draft.minutes ?? data.minutes);
  const previous = new Map(draft.lines?.map(l => [l.sku,l]));
  const search = textField('search','',100,'Tìm mã, tên, màu hoặc size');
  search.type = 'search';
  search.setAttribute('aria-label','Tìm SKU để kiểm kê');
  const progress = chip('');
  function updateProgress() {
    progress.textContent = counted(lines.filter(l => l.good.value !== '').length)+' / '+lines.length+' SKU đã đếm';
  }
  const lines = data.catalog.map(v => {
    const old = previous.get(v.sku);
    const good = intField('good',old?.good,'Chưa kiểm');
    const pending = intField('pending',old?.pending ?? 0);
    const bad = intField('bad',old?.bad ?? 0);
    const cost = cash('cost',old?.cost,'Chưa rõ');
    const total = hint('');
    function update() {
      const known = [good,pending,bad].every(el => el.value !== '' && el.validity.valid);
      total.textContent = known ? 'Tại shop · '+counted(+good.value + +pending.value + +bad.value) : 'Chưa đủ số đếm';
    }
    const line = box('st-opening-line',box('st-name',node('strong',v.sku),hint(describe(v)),total),
      field('Đếm hàng tốt',good),field('Chờ kiểm',pending),field('Lỗi',bad),field('Giá vốn / món (đ)',cost));
    line.dataset.sku = v.sku;
    line.oninput = update;
    good.oninput = updateProgress;
    update();
    return {el:line,good,v,read(final) {
      const l = {sku:v.sku,good:readInt(good,true),pending:readInt(pending),bad:readInt(bad),cost:readInt(cost,true)};
      if (final && l.good == null && (l.pending || l.bad || l.cost != null)) {
        invalid(good,v.sku+' chưa đếm hàng tốt. Nhập 0 nếu không có. SKU chưa kiểm cần để trống giá vốn và ghi 0 chờ kiểm, 0 lỗi.');
      }
      return l;
    }};
  });
  const empty = hint('Không có SKU phù hợp. Có thể thêm SKU ở mục Tồn kho.');
  function filter() {
    for (const l of lines) l.el.hidden = !findVariant(l.v,search.value);
    empty.hidden = lines.some(l => !l.el.hidden);
  }
  search.oninput = filter;
  filter();
  updateProgress();
  const extras = openingExtras(api,draft);
  body.append(
    card(heading('Kiểm kê đầu kỳ',!api.draft && draft.startedAt && chip('Đã lưu nháp','positive')),
      hint('Shop vẫn bán như cũ đến khi chốt kho. Chỉ nhập hàng mới chưa tính vào số đếm.'),
      grid(field('Bắt đầu quản lý (giờ Việt Nam)',startedAt),field('Thời hạn giữ (phút)',minutes)),hint(policyNote)),
    card(heading('Hàng tại shop',progress),
      hint('Hàng tốt gồm cả phần đã soạn chưa giao hãng. Đếm riêng hàng chờ kiểm và lỗi. Ghi hàng đã gửi ở phần dưới.'),
      hint('Để trống nếu chưa đếm hoặc chưa biết vốn. Nhập 0 khi đã kiểm và hết hàng hoặc hàng tặng có vốn 0.'),
      search,...lines.map(l => l.el),empty),...extras.controls
  );
  function read(final) {
    search.value = '';
    filter();
    return {
      version:data.version,stamp:data.stamp,startedAt:readTime(startedAt),minutes:readInt(minutes,true),
      lines:lines.map(l => l.read(final)),...extras.read(final)
    };
  }
  api.watch(latest => {
    if (latest.enabled) return 'Kho đã được chốt ở tab khác. Hãy đối chiếu phiếu đã chốt.';
    if (latest.version !== data.version) return 'Nháp đầu kỳ đã được sửa ở tab khác.';
    if (latest.stamp === data.stamp) return '';
    const bySku = new Map(latest.catalog.map(v => [v.sku,v]));
    for (const v of data.catalog) {
      const updated = bySku.get(v.sku);
      if (!updated || ['code','size','color'].some(key => updated[key] !== v[key])) {
        return 'Danh mục vừa đổi ở SKU '+v.sku+'. Hãy kiểm tra lại số đếm.';
      }
    }
    return {
      message:'Đơn hoặc SKU vừa thay đổi. Đối chiếu lại để giữ số đã đếm và kiểm tra đơn mới.',
      draft:() => read(false)
    };
  });
  const draftFields=()=>read(false);
  api.onLeaveDraft('openingDraft',draftFields);
  actions.append(
    api.command('Lưu nháp',() => api.save('openingDraft',draftFields(),'opening'),'stock-save-draft',false),
    api.command('Xem đối chiếu',() => {
      const d = read(true);
      api.review(openingSummary(data,d,true),'Chốt đầu kỳ',() => api.save('open',d,'inventory'));
    },'stock-review')
  );
}

export function openingSummary(data,d,review=false) {
  const held = new Map();
  const orders = d.orders.map(order => {
    const info = data.orders.find(o => o.id === order.id);
    if(review && info?.issues?.length) throw new Error(info.issues.join('\n'));
    const code = info?.code ?? order.code ?? 'DH'+String(order.id).padStart(6,'0');
    const lines = info?.lines ?? order.lines ?? [];
    if (review && order.state === 'held') {
      for (const l of lines) {
        if (!l.sku) throw new Error(code+' còn dòng chưa gắn SKU. Kiểm tra lại đơn trước khi chốt.');
        const hold = held.get(l.sku) ?? {quantity:0,codes:new Set()};
        hold.quantity += l.quantity;
        hold.codes.add(code);
        held.set(l.sku,hold);
      }
    }
    return box('st-line',node('strong',code+' · '+orderStates.get(order.state)),
      hint([...lines.map(l => (l.sku || 'Chưa gắn SKU')+' × '+l.quantity),order.source].filter(Boolean).join(' · ')));
  });
  const lines = d.lines.map(l => {
    const hold = held.get(l.sku);
    if (hold && (l.good == null || hold.quantity > l.good)) {
      throw new Error(l.sku+' · '+[...hold.codes].join(', ')+' cần giữ '+hold.quantity+
        ', hàng tốt '+counted(l.good)+'. Kiểm tra lại số đếm và đơn.');
    }
    const reserved = hold?.quantity ?? 0;
    return box('st-line',row(node('strong',l.sku),l.good == null && chip('Chưa kiểm','warning'),
      onSite(l) > 0 && l.cost == null && chip('Thiếu giá vốn','warning')),
      metrics([['Tốt',counted(l.good)],['Chờ kiểm',l.pending],['Lỗi',l.bad],['Tại shop',counted(onSite(l))],
        ...(review ? [['Giữ',reserved],['Khả dụng',counted(l.good == null ? null : l.good-reserved),'focus']] : []),
        ['Vốn / món',amount(l.cost)]]));
  });
  const summary = box('st-stack',
    card(title(review ? 'Đối chiếu trước khi chốt' : 'Kiểm kê đã chốt'),
      hint('Mốc bắt đầu · '+dateText(d.startedAt)+' (Việt Nam) · '+(d.minutes ? 'Giữ '+d.minutes+' phút' : 'Giữ không giới hạn')),
      review && box('st-notice','Chỉ chốt một lần. Sau đó, mọi điều chỉnh cần lý do. SKU chưa kiểm sẽ bị chặn giữ hàng.')),
    card(title('Số đếm tại shop'),...lines),
    orders.length && card(title('Đơn đã đối chiếu'),...orders),
    d.external?.length && card(title('Hàng ngoài hệ thống'),...d.external.map(l =>
      box('st-line',node('strong',l.source+' · '+l.sku+' × '+l.quantity),hint(orderStates.get(l.state)+' · Vốn / món '+amount(l.cost))))),
    d.debts?.length && card(title('Công nợ đầu kỳ'),...d.debts.map(l =>
      box('st-line',node('strong',l.supplier+' · '+l.source),debtSummary(l))))
  );
  return summary;
}

function orderedDelta(ordered,received) {
  return ordered == null || received == null ? 'Chưa rõ' : signed(received-ordered);
}
const bases = new Map([['value','Theo trị giá sau giảm từng dòng'],['quantity','Theo số lượng thực nhận']]);

function receiptLine(v,line,remove) {
  const ordered = intField('ordered',line.ordered,'Chưa rõ');
  const received = intField('received',line.received);
  received.min = 1;
  const good = intField('good',line.good);
  const pending = intField('pending',line.pending ?? 0);
  const bad = intField('bad',line.bad ?? 0);
  const price = cash('price',line.price);
  const discount = cash('discount',line.discount ?? 0);
  const note = hint('');
  const el = box('st-line st-receipt-line',
    row(node('strong',variant(v)),button('Bỏ dòng',remove,'st-link st-danger')),
    v.good == null && chip('Cần kiểm kê hàng tốt trước khi nhập thêm','warning'),
    grid(field('Đã đặt',ordered),field('Thực nhận',received),field('Tốt',good),
      field('Chờ kiểm',pending),field('Lỗi',bad),field('Giá mua / món (đ)',price),
      field('Giảm cả dòng (đ)',discount)),note);
  el.dataset.sku = v.sku;
  function has(...fields) {
    return fields.every(f => /^\d+$/.test(f.value) && f.validity.valid);
  }
  // Chỉ gợi ý phần tốt cho đến khi người bán tự sửa ô này.
  let suggest = line.good == null;
  good.oninput = () => { suggest = false; };
  function update(event) {
    if (suggest && [received,pending,bad].includes(event?.target)) {
      const n = Number(received.value) - Number(pending.value) - Number(bad.value);
      good.value = has(received,pending,bad) && n >= 0 ? n : '';
    }
    const complete = has(received,good,pending,bad);
    const match = complete && Number(received.value) === Number(good.value)+Number(pending.value)+Number(bad.value);
    const cost = has(received,price,discount) ? BigInt(received.value)*BigInt(price.value)-BigInt(discount.value) : null;
    const difference = has(received,ordered) ? signed(Number(received.value)-Number(ordered.value)) : 'Chưa rõ';
    note.classList.toggle('st-error',complete && !match || cost < 0);
    note.textContent = 'Chênh với số đặt '+difference+' · Sau giảm dòng '+amount(cost)+
      (complete && !match ? ' · Tổng phân loại chưa khớp số nhận' : '')+
      (cost < 0 ? ' · Giảm nhiều hơn giá trị hàng' : '');
  }
  update();
  el.oninput = update;
  return {el,fillEmpty(qty,unit) {
    for(const [control,value] of [[received,qty],[price,unit]]) {
      if(control.value==='' && value!=null) {
        control.value=value;
        update({target:control});
      }
    }
  },base() {
    if(!has(received,price,discount))return null;
    const n=BigInt(received.value)*BigInt(price.value)-BigInt(discount.value);
    return n>=0n&&n<=BigInt(maxMoney)?Number(n):null;
  },read(final) {
    const l = {
      sku:v.sku,ordered:readInt(ordered,true),received:readInt(received,!final),good:readInt(good,!final),
      pending:readInt(pending,!final),bad:readInt(bad,!final),price:readInt(price,!final),discount:readInt(discount,!final)
    };
    if (final && l.good+l.pending+l.bad !== l.received) {
      invalid(good,v.sku+' · Tổng số tốt, chờ kiểm và lỗi phải bằng số thực nhận.');
    }
    return l;
  }};
}

function sourceReview(data,d,supplier,external) {
  const panel=card();
  let choice,why,confirmed,options;
  function render(saved) {
    const match=openingMatch(data.debts,supplier.value,external.value.trim());
    options=match.rows;
    panel.hidden=!options.length;
    panel.replaceChildren();
    if(panel.hidden)return;
    const choices=[['','Chọn sau khi đối chiếu']];
    if(!match.exact)choices.push(['separate','Lô khác, chưa tính hàng hoặc nợ']);
    for(const [i,o] of options.entries())choices.push([String(i),'Hàng về sau · Nợ '+o.source]);
    const selected=saved?.kind==='late'?String(options.findIndex(o=>o.source===saved.source)):saved?.kind;
    choice=pick('openingReview',choices,selected);
    why=textField('reviewReason',saved?.reason,240,'Chứng từ hoặc biên bản xác minh');
    confirmed=input('checkbox','','');
    confirmed.name='reviewedOpening';
    confirmed.checked=!!saved?.confirmed;
    const note=hint('');
    function explain() {
      note.textContent=choice.value && choice.value!=='separate'?
        'Chỉ nhận nếu hàng thực sự về sau mốc. Nhập 0 cho cả phải trả và đã trả trên phiếu này để giữ nguyên nợ cũ.':
        'Nếu đã đếm lô hàng này, dừng nhập. Chỉ điều chỉnh từ phiếu gốc khi có bằng chứng.';
    }
    choice.onchange=()=>{confirmed.checked=false;explain();};
    explain();
    panel.append(title('Đối chiếu công nợ đầu kỳ'),
      box('st-notice',(match.exact?'Trùng chứng từ đầu kỳ · ':'Cần làm rõ nguồn đầu kỳ · ')+options.map(o=>o.source).join(', ')),
      grid(field('Kết quả đối chiếu',choice),field('Căn cứ',why)),note,
      field('Đã kiểm tra hàng chưa tính đầu kỳ và nợ không bị ghi lại',confirmed));
  }
  supplier.addEventListener('change',()=>render());
  external.addEventListener('input',()=>render());
  render(d.review);
  return {panel,read() {
    if(panel.hidden || !choice.value)return {};
    const selected=choice.value==='separate'?{kind:'separate'}:{kind:'late',source:options[Number(choice.value)].source};
    return {review:{...selected,confirmed:confirmed.checked,reason:why.value.trim()}};
  }};
}

function addVendor(api,supplier) {
  const panel=node('details','','st-extra-supplier');
  const code=textField('supplierCode','',40),name=textField('supplierName','',100),contact=textField('supplierContact','',200,'Nếu có');
  const add=api.command('Lưu và chọn',async()=>{
    const vendor={code:required(code),name:required(name),contact:contact.value.trim(),active:true,version:0};
    if(!await api.addSupplier(vendor))return;
    option(supplier,vendor.code+' · '+vendor.name,vendor.code);
    supplier.value=vendor.code;
    code.value=name.value=contact.value='';
    panel.open=false;
    supplier.dispatchEvent(new Event('change',{bubbles:true}));
    api.dirty();
    api.alert('Đã lưu nhà cung cấp '+vendor.code+' · Phiếu chưa ghi kho',true);
  },'stock-add-supplier',false);
  panel.append(node('summary','+ Thêm nhà cung cấp ngay trên phiếu','st-link'),
    grid(field('Mã nhà cung cấp',code),field('Tên nhà cung cấp',name),field('Liên hệ',contact),add));
  panel.open=supplier.options.length===1;
  return panel;
}

export function receiptForm(api,receipt) {
  const {body,actions,data} = api;
  const d = receipt?.data ?? {};
  const id = receipt?.id ?? crypto.randomUUID();
  const version = receipt?.version ?? 0;
  const supplier = supplierChoice(data.suppliers,d.supplier);
  const newVendor=addVendor(api,supplier);
  const external = textField('external',d.external,100,'Nếu có');
  const review=sourceReview(data,d,supplier,external);
  const occurredAt = dateField('occurredAt',d.occurredAt);
  const note = textField('note',d.note,500);
  const fee = cash('fee',d.fee ?? 0);
  const discount = cash('discount',d.discount ?? 0);
  const basis = pick('basis',bases,d.basis);
  const account=pick('account',[['','Chưa xác định'],['cash','Tiền mặt'],['bank','Ngân hàng']],d.account);
  const accountName=textField('accountName',d.accountName,80,'Tên quỹ hoặc tài khoản');
  const inboundPaid=cash('inboundPaid',d.inboundPaid??0);
  const debt = debtFields(d);
  let automatic=d.autoPayable??(d.payable==null);
  const duplicate=box('st-notice');
  const estimate=box('st-stack');
  const reset=button('Dùng số tự tính',()=>{automatic=true;api.dirty();totals();},'st-link');
  const feePaid=button('Đã trả riêng toàn bộ phí',()=>{
    inboundPaid.value=fee.value;
    api.dirty();
    totals();
  },'st-link');
  debt.payable.oninput=()=>{automatic=false;};
  const batchQuantity=intField('batchQuantity',null,'Thực nhận mỗi SKU');
  batchQuantity.min=1;
  const batchPrice=cash('batchPrice',null,'Giá mỗi món');
  const batch=node('details');
  batch.append(node('summary','Điền cùng số lượng hoặc giá cho nhiều SKU','st-link'),
    grid(field('Thực nhận mỗi SKU',batchQuantity),field('Giá mỗi món (đ)',batchPrice),
      api.command('Điền các ô trống',()=>{
        const n=readInt(batchQuantity,true),unit=readInt(batchPrice,true);
        if(n==null && unit==null)invalid(batchQuantity,'Nhập số lượng hoặc giá muốn điền.');
        for(const line of selected.values())line.fillEmpty(n,unit);
        api.dirty();
        totals();
      },'stock-fill-lines',false)));
  const sku = skuChoice(data.catalog);
  const search=textField('search','',120,'Mã, tên, bí danh, màu, size');
  search.type='search';
  search.oninput=()=>{
    const matches=data.catalog.filter(v=>findVariant(v,search.value));
    sku.replaceChildren(...skuChoice(matches).options);
    if(matches.length===1)sku.value=matches[0].sku;
  };
  const list = box('st-stack');
  const count = chip('');
  const selected = new Map();
  const items = new Map(data.catalog.map(v => [v.sku,v]));
  function totals() {
    const key=sourceKey(external.value);
    const existing=key&&data.receipts.find(r=>r.id!==id && r.data.supplier===supplier.value &&
      sourceKey(r.data.external??'')===key);
    duplicate.hidden=!existing;
    duplicate.textContent=existing?'Trùng mã chứng từ với '+(existing.posted?'phiếu đã ghi kho':'nháp')+
      ' #'+existing.number+'. Kiểm tra trước khi nhận hàng.':'';
    const bases=[...selected.values()].map(line=>line.base());
    const complete=bases.length && !bases.includes(null) &&
      [discount,fee,inboundPaid].every(v=>/^\d+$/.test(v.value)&&v.validity.valid);
    let total=complete?bases.reduce((n,v)=>n+v,0)-Number(discount.value)+Number(fee.value):null;
    const separate=Number(inboundPaid.value);
    if(total<Number(fee.value)||total>maxMoney||separate>Number(fee.value))total=null;
    const late=review.read().review?.kind==='late';
    const payable=late?0:total==null?null:total-separate;
    if(automatic)debt.payable.value=payable??'';
    const actual=debt.payable.value!==''&&debt.payable.validity.valid?Number(debt.payable.value):null;
    const paid=debt.paid.value!==''&&debt.paid.validity.valid?Number(debt.paid.value):null;
    reset.hidden=automatic;
    feePaid.hidden=!Number(fee.value)||Number(fee.value)===separate;
    estimate.replaceChildren(metrics([['Vốn nhập',amount(total)],['Phải trả theo phiếu',amount(payable)],
      ['Còn nợ',amount(actual==null||paid==null?null:actual-paid),'focus'],
      ['Tiền đã chi',amount(paid==null||inboundPaid.value===''?null:paid+separate)]]));
    if(actual!=null&&paid!=null&&paid>actual)estimate.append(box('st-notice','Số đã trả vượt tiền phải trả.'));
    else if((paid||separate)&&!account.value)estimate.append(box('st-notice','Chọn quỹ đã chi để sổ tài chính tự ghi nhận.'));
    else if(actual!==payable || paid==null)estimate.append(hint('Đối chiếu số phải trả và đã trả. Sổ tài chính sẽ chờ nếu thiếu căn cứ.'));
  }
  function updateCount() {
    count.textContent = selected.size+' dòng';
    batch.hidden=selected.size<2;
    totals();
  }
  function add(line) {
    const v = items.get(line.sku) ?? {sku:line.sku,name:'Không còn trong danh mục'};
    const entry = receiptLine(v,line,() => {
      selected.delete(v.sku);
      entry.el.remove();
      updateCount();
      api.dirty();
    });
    selected.set(v.sku,entry);
    list.append(entry.el);
    return entry;
  }
  for (const l of d.lines ?? []) add(l);
  updateCount();
  function addSelected(all) {
    const v = items.get(sku.value);
    if (!v) {
      sku.focus();
      return api.alert('Hãy chọn một SKU của mẫu muốn nhập.');
    }
    const targets = all ? data.catalog.filter(it => it.code === v.code) : [v];
    const fresh = targets.filter(it => !selected.has(it.sku));
    if(selected.size+fresh.length>200)return api.alert('Mỗi phiếu tối đa 200 SKU. Chọn ít dòng hơn.');
    if (!fresh.length) return api.alert('SKU đã có trên phiếu. Hãy sửa số lượng trên dòng đã nhập.');
    api.alert();
    api.dirty();
    const entries = fresh.map(it => add({sku:it.sku}));
    updateCount();
    entries[0].el.querySelector('[name="received"]').focus();
  }
  body.append(
    card(heading(receipt ? 'Sửa nháp #'+receipt.number : 'Phiếu nhập mới',chip('Chưa tăng tồn','warning')),
      grid(field('Nhà cung cấp',supplier),field('Mã chứng từ bên ngoài',external),
        field('Thực nhận (giờ Việt Nam)',occurredAt),field('Ghi chú',note)),
      duplicate,newVendor,
      hint('Chỉ nhập hàng thực nhận sau '+dateText(data.startedAt)+'. Đợt hàng đã kiểm kê cần điều chỉnh bằng chứng từ có lý do.')),
    card(heading('Hàng thực nhận',count),
      hint('Chọn một SKU để thêm dòng hoặc thêm mọi màu và size của mẫu đó. Ô Tốt ban đầu tính theo số nhận trừ chờ kiểm và lỗi.'),
      field('Tìm SKU',search),
      box('st-picker',field('Biến thể',sku),button('+ Thêm dòng',() => addSelected(false)),
        button('Thêm cả mẫu',() => addSelected(true))),batch,list),
    card(title('Giảm giá và chi phí mua'),
      grid(field('Giảm chung (đ)',discount),field('Phí mua chung (đ)',fee),field('Phân bổ',basis)),
      hint('Phân bổ giảm giá chung trước phí mua. Chọn số lượng nếu tổng trị giá bằng 0. Phí giao cho khách ghi riêng.')),
    review.panel,
    card(title('Đối chiếu với nhà cung cấp'),
      grid(field('Phí mua đã trả riêng (đ)',inboundPaid),...debt.controls),row(feePaid,reset),
      grid(field('Quỹ đã chi',account),field('Tên quỹ hoặc tài khoản',accountName)),estimate,
      hint('Phí trả riêng nằm trong phí mua chung, không tính vào nợ nhà cung cấp. Khi ghi kho, sổ trừ tiền đã trả và phí trả riêng. Khoản chưa rõ sẽ cần đối chiếu.'))
  );
  for(const panel of body.children) {
    panel.addEventListener('input',totals);
    panel.addEventListener('change',totals);
  }
  api.watch(latest => {
    const other = latest.receipts.find(r => r.id === id);
    if ((other?.version ?? 0) !== version || other?.posted) return 'Phiếu nhập đã thay đổi. Hãy đối chiếu bản mới trước khi tiếp tục.';
    return '';
  });
  function read(final) {
    if (final && !selected.size) invalid(sku,'Cần thêm ít nhất một SKU thực nhận.');
    if(newVendor.open && [...newVendor.querySelectorAll('input')].some(el=>el.value))
      invalid(newVendor.querySelector('input'),'Hãy lưu nhà cung cấp đang nhập trước khi lưu phiếu.');
    totals();
    return {
      id,version,supplier:required(supplier),external:external.value.trim(),occurredAt:readTime(occurredAt),
      note:note.value.trim(),fee:readInt(fee,!final),discount:readInt(discount,!final),basis:basis.value,
      account:account.value||null,accountName:accountName.value.trim(),inboundPaid:readInt(inboundPaid,!final),
      autoPayable:automatic,...debt.read(),...review.read(),lines:[...selected.values()].map(item => item.read(final))
    };
  }
  api.onLeaveDraft('receiptDraft',()=>read(false));
  actions.append(
    api.command('Lưu nháp',() => api.save('receiptDraft',read(false),'receipts'),'stock-save-draft',false),
    api.command('Xem phân bổ',async () => {
      const input = read(true);
      const result = await api.preview(input);
      if (result) api.review(receiptSummary(api,input,result),'Xác nhận thực nhận',
        () => api.save('receipt',input,'receipts'));
    },'stock-review')
  );
}

export function receiptSummary(api,d,result,receipt) {
  const supplier = api.data.suppliers.find(s => s.code === d.supplier);
  const lines = d.lines.map((l,i) => {
    const share = result.lines[i];
    const v = api.data.catalog.find(it => it.sku === l.sku);
    const adjust = receipt && button('Điều chỉnh',() => api.go('adjust',{sku:l.sku,receiptId:receipt.id}));
    return box('st-line',row(node('strong',v ? variant(v) : l.sku),chip(amount(share.value),'positive'),adjust),
      hint('Đặt '+(l.ordered ?? 'chưa rõ')+' · Nhận '+l.received+' · Chênh '+orderedDelta(l.ordered,l.received)+
        ' · Giá mua '+amount(l.price)+' · Giảm dòng '+amount(l.discount)),
      metrics([['Sau giảm dòng',amount(share.base)],['Giảm chung',amount(share.discount)],['Phí mua',amount(share.fee)],
        ['Tốt × '+l.good,amount(share.goodValue)],['Chờ kiểm × '+l.pending,amount(share.pendingValue)],
        ['Lỗi × '+l.bad,amount(share.badValue)]]));
  });
  return box('st-stack',
    card(heading(receipt ? 'Phiếu nhập #'+receipt.number : 'Đối chiếu phiếu nhập',
      receipt && chip('Đã ghi kho','positive')),
      node('strong',[d.supplier,supplier?.name,d.external].filter(Boolean).join(' · ')),
      hint('Thực nhận · '+dateText(d.occurredAt)+' (Việt Nam) · '+bases.get(d.basis)),
      d.note && hint(d.note),
      metrics([['Giảm chung',amount(d.discount)],['Phí mua',amount(d.fee)],['Giá trị nhập kho',amount(result.total),'focus']])),
    card(title('Phân bổ theo SKU'),...lines),
    card(title('Đối chiếu nhà cung cấp'),debtSummary(d),
      hint((d.account==='bank'?'Ngân hàng':d.account==='cash'?'Tiền mặt':'Chưa chọn quỹ')+
        ' '+(d.accountName||'')+' · Phí trả riêng '+amount(d.inboundPaid??0)),
      result.opening && hint((result.opening.kind==='late'?'Nợ đã ghi đầu kỳ · '+result.opening.source:'Đã xác minh lô khác')+
        ' · '+result.opening.reason))
  );
}

const changes = new Map([
  ['count','Kiểm đếm hàng tốt'],['damage','Tốt → Lỗi'],['pass','Chờ kiểm → Tốt'],['fail','Chờ kiểm → Lỗi'],
  ['recover','Lỗi → Tốt'],['discard','Hủy hàng lỗi'],['cost','Bổ sung giá vốn chưa biết']
]);
const buckets = new Map([['good','Hàng tốt'],['pending','Chờ kiểm'],['bad','Hàng lỗi']]);

export function holdsText(v) {
  return v.holds?.map(o => o.code+' × '+o.quantity).join(' · ') || 'Đang giữ '+v.held;
}

export function adjustmentForm(api,v,receiptId) {
  const receipt = api.data.receipts.find(r => r.id === receiptId);
  const kind = pick('kind',changes);
  const reason = textField('reason','',240,'Ghi lý do và nguồn đối chiếu');
  const quantity = intField('quantity',null);
  const label = field('Số lượng',quantity);
  const cost = cash('cost',null,'Chưa rõ');
  const price = field('Giá vốn / món (đ)',cost);
  const bucket = pick('bucket',[...buckets].filter(([key]) => v[key] > 0 && v[key+'Value'] == null &&
    !(key === 'pending' && v.returnPending)));
  const group = field('Nhóm hàng thiếu giá vốn',bucket);
  const forecast = box('st-stack');
  const usual = v.pending - (v.returnPending ?? 0);
  const explain = hint('');
  const panel = card(heading(v.sku,receipt && chip('Liên kết phiếu nhập #'+receipt.number)),
    hint(describe(v)),field('Xử lý',kind),grid(label,group,price),explain,forecast,field('Lý do và nguồn',reason));
  api.body.append(panel);
  const steps = {damage:['good','bad'],pass:['pending','good'],fail:['pending','bad'],
    recover:['bad','good'],discard:['bad',null]};
  function update() {
    const counting = kind.value === 'count';
    const pricing = kind.value === 'cost';
    label.hidden = pricing;
    group.hidden = !pricing;
    label.firstChild.textContent = counting ? 'Số tốt thực đếm' : 'Số lượng';
    quantity.min = counting ? 0 : 1;
    const n = quantity.value !== '' && quantity.validity.valid ? Number(quantity.value) : null;
    price.hidden = !pricing && !(counting && n > (v.good ?? 0));
    if (pricing) {
      const key = bucket.value;
      explain.textContent = key ? 'Bổ sung vốn cho cả nhóm '+counted(v[key])+' món. Ghi rõ nguồn giá, nhập 0 nếu là hàng tặng. Các lần xuất trước vẫn giữ nguyên giá vốn.' :
        'Không có nhóm đủ điều kiện. Hãy kiểm xong hàng hoàn trước khi bổ sung vốn cho nhóm chờ kiểm.';
      forecast.replaceChildren();
      return;
    }
    explain.textContent = counting ? 'Đếm cả phần hàng tốt đã giữ. Hàng dư chưa biết vốn có thể để trống giá.' :
      ['pass','fail'].includes(kind.value) ? 'Chờ kiểm thông thường còn '+usual+'. Hàng hoàn cần kiểm theo từng dòng trong đơn hoặc lô ngoài.' :
      'Điều chỉnh có chứng từ. Phiếu nhập và giá vốn đã xuất vẫn được giữ nguyên.';
    const after = {...v};
    if (n != null && counting) after.good = n;
    if (n != null && !counting) {
      const [from,to] = steps[kind.value];
      if (after[from] != null) after[from] -= n;
      if (to && after[to] != null) after[to] += n;
    }
    const blocked = after.good != null && after.good < v.held;
    const invalidQty = after.bad < 0 || after.pending < (v.returnPending ?? 0);
    forecast.replaceChildren(
      metrics([['Tốt hiện tại',counted(v.good)],['Đang giữ',v.held],['Chờ kiểm',v.pending],['Lỗi',v.bad]]),
      metrics([
        ['Chênh tốt',n == null || v.good == null ? '—' : signed(after.good-v.good)],
        ['Tốt dự kiến',counted(after.good)],['Chờ kiểm mới',after.pending],['Lỗi mới',after.bad],
        ['Khả dụng mới',after.good == null ? 'Chưa kiểm' : counted(after.good-v.held),'focus']
      ])
    );
    if (v.held) forecast.append(hint('Đang giữ · '+holdsText(v)));
    if (blocked || invalidQty) forecast.append(box('st-notice',blocked ?
      'Số tốt mới thấp hơn số đang giữ. Hãy đối chiếu đơn trước.' : 'Số lượng lớn hơn phần có thể xử lý.'));
  }
  kind.onchange = () => { quantity.value = ''; cost.value = ''; update(); };
  quantity.oninput = bucket.onchange = update;
  update();
  api.watch(latest => {
    const other = latest.catalog.find(it => it.sku === v.sku);
    if (other?.version === v.version) return '';
    return v.sku+' vừa thay đổi. Hãy đếm lại.'+(other ? ' Số tốt mới '+counted(other.good)+', đang giữ '+other.held+
      ', chờ kiểm '+other.pending+', lỗi '+other.bad+'.' : '');
  });
  api.actions.append(api.command('Ghi điều chỉnh',() => {
    const d = {sku:v.sku,version:v.version,kind:kind.value,reason:required(reason)};
    if (receiptId) d.receiptId = receiptId;
    if (kind.value === 'cost') {
      d.bucket = required(bucket);
      d.cost = readInt(cost);
    } else {
      d.quantity = readInt(quantity);
      if (!price.hidden) d.cost = readInt(cost,true);
    }
    if (kind.value === 'discard' && !confirm('Xác nhận hủy '+d.quantity+' món lỗi của '+v.sku+'?')) return;
    return api.save('adjust',d,'detail',{sku:v.sku});
  }));
}

export function supplierForm(api,s) {
  const code = textField('code',s?.code,40);
  code.readOnly = !!s;
  const name = textField('name',s?.name,100);
  const contact = textField('contact',s?.contact,200,'Nếu có');
  const active = pick('active',[['yes','Đang dùng'],['no','Ngừng dùng']],s?.active === false ? 'no' : 'yes');
  api.body.append(card(title(s ? 'Sửa nhà cung cấp' : 'Thêm nhà cung cấp'),
    grid(field('Mã nhà cung cấp',code),field('Tên',name),field('Liên hệ',contact),field('Trạng thái',active))));
  api.watch(latest => s && latest.suppliers.find(it => it.code === s.code)?.version !== s.version
    ? 'Nhà cung cấp này vừa được cập nhật.' : '');
  api.actions.append(api.command('Lưu nhà cung cấp',() => api.save('supplier',{
    code:required(code),name:required(name),contact:contact.value.trim(),active:active.value === 'yes',version:s?.version ?? 0
  },'suppliers')));
}

export function skuForm(api) {
  const code = textField('code',api.view.code,40);
  const name = textField('name','',100);
  const sku = textField('sku','',40);
  const aliases = textField('aliases','',1220,'Cách nhau bằng dấu phẩy');
  const size = textField('size','',500,'90, 100, 110');
  const color = textField('color','',500,'Hồng, Xanh');
  const price = intField('price',null,'',100_000_000);
  price.min = 1;
  const active = pick('active',[['yes','Đang bán'],['no','Ngừng bán']]);
  const countedEmpty=input('checkbox','','');
  countedEmpty.name='countedEmpty';
  const preview=box('st-stack');
  const single=field('SKU',sku);
  const submit=api.command('Tạo SKU',save);
  const rows=new Map();
  const choices=value=>value.split(/[,;\n]/u).map(s=>s.trim()).filter(Boolean);
  const suffix=s=>fold(s).replace(/[^\p{L}\d]+/gu,'-').replace(/^-|-$/g,'').toUpperCase();
  const modelCode=()=>code.value.trim().toUpperCase();
  let matrix=false;
  function refresh() {
    const colors=choices(color.value),sizes=choices(size.value);
    if(!colors.length)colors.push('');
    if(!sizes.length)sizes.push('');
    const count=colors.length*sizes.length;
    matrix=count>1;
    single.hidden=matrix;
    const prior=new Map(rows);
    rows.clear();
    preview.replaceChildren();
    submit.disabled=false;
    if(!matrix) {
      submit.textContent='Tạo SKU';
      return;
    }
    if(count>200) {
      submit.disabled=true;
      preview.append(box('st-notice','Chia ma trận thành các đợt tối đa 200 SKU.'));
      return;
    }
    const code=modelCode();
    const used=new Map(api.data.catalog.filter(v=>v.code===code).map(v=>[variantKey(v),v.sku]));
    const table=node('table','','st-matrix st-create-matrix');
    const head=table.createTHead().insertRow();
    head.append(node('th','Màu / Size'),...sizes.map(s=>node('th',s||'Không size')));
    const body=table.createTBody();
    for(const color of colors) {
      const line=body.insertRow();
      line.append(node('th',color||'Không màu'));
      for(const size of sizes) {
        const cell=line.insertCell(),key=variantKey({color,size});
        cell.dataset.size=size?'Size '+size:'Không size';
        if(used.has(key)||rows.has(key)) {
          cell.append(chip(used.has(key)?'Đã có · '+used.get(key):'Trùng ô'));
          continue;
        }
        const generated=[code,suffix(color),suffix(size)].filter(Boolean).join('-');
        const old=prior.get(key);
        const control=textField('variantSku',old && old.control.value!==old.generated?old.control.value:generated,40);
        control.setAttribute('aria-label',['SKU',color,size].filter(Boolean).join(' '));
        rows.set(key,{control,generated,color,size});
        cell.append(control);
      }
    }
    preview.append(hint('Sửa mã ngay trong ô. Xóa mã để bỏ qua một ô. Biến thể đã có được giữ nguyên.'),box('st-table',table));
    updateCount();
  }
  function updateCount() {
    const n=[...rows.values()].filter(r=>r.control.value.trim()).length;
    submit.textContent='Tạo '+n+' SKU';
    submit.disabled=!n;
  }
  preview.oninput=updateCount;
  function existing() {
    return api.data.catalog.find(v => v.code === code.value.trim().toUpperCase());
  }
  code.onchange = () => {
    const v = existing();
    if (v || name.readOnly) {
      name.value = v?.name ?? '';
      aliases.value = v?.aliases.join(', ') ?? '';
    }
    name.readOnly = aliases.readOnly = !!v;
    refresh();
  };
  color.oninput=size.oninput=refresh;
  code.onchange();
  api.body.append(card(title('Thêm SKU theo màu × size'),
    hint('Nhập nhiều màu hoặc size cách nhau bằng dấu phẩy để tạo ma trận. Bỏ trống màu hoặc size nếu là phụ kiện.'),
    grid(field('Mã mẫu',code),field('Tên mẫu',name),field('Bí danh',aliases),
      field('Màu',color),field('Size',size),single,field('Giá danh mục (đ)',price),field('Trạng thái',active)),
    preview,hint('Giá LIVE đặt theo phiên. SKU mới chưa đăng web.'),
    api.data.enabled && field('Đã kiểm đếm và xác nhận tất cả SKU mới đều có tồn ban đầu bằng 0',countedEmpty),
    api.data.enabled && hint('Để trống nếu chưa kiểm. Sau đó chọn Xử lý để ghi số đếm trước khi nhập hoặc bán.')));
  api.watch(latest=>latest.catalog.length!==api.data.catalog.length?'Danh mục vừa thay đổi. Kiểm tra lại mã SKU.':'');
  api.actions.append(submit);
  function save() {
    const old = existing();
    const variants=matrix?[...rows.values()].map(({control,color,size})=>({sku:control.value.trim(),color,size})).filter(v=>v.sku):
      [{sku:required(sku),color:choices(color.value)[0]??'',size:choices(size.value)[0]??''}];
    const codes=new Set(api.data.catalog.map(v=>v.sku));
    for(const v of variants) {
      const value=v.sku.toUpperCase();
      if(value.length>40 || codes.has(value))
        invalid(matrix?rows.get(variantKey(v)).control:sku,'SKU '+value+' bị trùng hoặc dài quá 40 ký tự.');
      codes.add(value);
    }
    return api.save('sku',{
      code:required(code),name:old?.name ?? required(name),aliases:old?.aliases??choices(aliases.value),
      variants,price:readInt(price),active:active.value==='yes',countedEmpty:countedEmpty.checked
    },'inventory');
  }
}

export function parcelSummary(p) {
  return metrics([['Đang giao',p.transit],['Đã giao',p.delivered],['Đang hoàn',p.returning],
    ['Chờ kiểm',p.pending],['Kiểm đạt',p.passed],['Kiểm lỗi',p.bad]]);
}

export function parcelForm(api,p) {
  const options = [
    ['deliver','Giao thành công',p.transit],['fail','Giao thất bại → Đang hoàn',p.transit],
    ['return','Trả sau giao → Đang hoàn',p.delivered],['receive','Nhận hoàn → Chờ kiểm',p.returning],
    ['inspect','Kiểm hàng hoàn',p.pending]
  ].filter(([, ,n]) => n > 0);
  const move = pick('action',options);
  const quantity = intField('quantity');
  quantity.min = 1;
  const qty = field('Số lượng',quantity);
  const good = intField('good',0);
  const bad = intField('bad',0);
  const result = grid(field('Kiểm đạt',good),field('Kiểm lỗi',bad));
  const source = textField('source','',100,'Mã riêng cho lần xử lý này');
  const reason = textField('reason','',240,'Nếu có');
  function update() {
    const n = options.find(([key]) => key === move.value)[2];
    qty.hidden = move.value === 'inspect';
    result.hidden = !qty.hidden;
    quantity.value = '';
    quantity.max = n;
    quantity.placeholder = 'Tối đa '+n;
    good.max = bad.max = n;
  }
  move.onchange = update;
  update();
  api.body.append(card(title(p.source+' · '+p.sku+' × '+p.quantity),parcelSummary(p),
    field('Thao tác',move),qty,result,field('Mã giao dịch',source),field('Lý do',reason),
    hint('Chỉ hàng đã kiểm đạt mới có thể bán. Ghi mã riêng cho từng lần, kể cả khi nhận hoặc kiểm từng phần.')));
  api.watch(latest => latest.parcels.find(it => it.id === p.id)?.version !== p.version
    ? 'Lô này vừa có thay đổi. Hãy kiểm tra phần còn lại.' : '');
  api.actions.append(api.command('Xác nhận xử lý',() => {
    const d = {id:p.id,version:p.version,action:move.value,source:required(source),reason:reason.value.trim()};
    if (d.action === 'inspect') {
      d.good = readInt(good);
      d.bad = readInt(bad);
      d.quantity = d.good+d.bad;
      if (!d.quantity || d.quantity > p.pending) invalid(good,'Tổng số kiểm phải từ 1 đến '+p.pending+'.');
    } else d.quantity = readInt(quantity);
    return api.save('parcel',d,'parcels');
  }));
}
