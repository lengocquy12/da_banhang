import {attachStock,availability} from './stock.js';
import { $, button, node, option, customerNo, field } from './ui.js';
import { analyze, quickLines, summary } from './groups.js';
import { groupEditor } from './group-editor.js';
import { fold, describe, money, shopPrice } from './rules.js';
import { connectFeed, currentChats, refreshRows, timeOf } from './feed.js';
import { lineEditor } from './lines.js';
import { catalogPanel } from './catalog.js';
import { sameSelection } from './selection.js';
import {quickConfirm} from './desk/live.js';

const customerKey = chat => chat.userId ? 'u:' + chat.userId : 't:' + chat.key;
const title = customer => [customerNo(customer.number), customer.nickname || customer.username || 'Khách tạm'].join(' · ');
const actionNames = { save: 'Chốt nháp', edit: 'Sửa dòng', remove: 'Bỏ dòng', restore: 'Khôi phục',
  append: 'Thêm món', attach: 'Gắn SKU', catalog: 'Sửa danh mục', price: 'Giá LIVE', settings: 'Quy ước giá' };

export function orderPanel(socket,manage) {
  const style=node('link');
  style.rel='stylesheet';
  style.href='/groups.css';
  document.head.append(style);
  const multi=button('Thử nhiều món',()=>socket.emit('practice:play','multi'));
  multi.id='play-multi';
  multi.disabled=true;
  const fix=button('Thử FIX-04',()=>socket.emit('practice:play','fix04'));
  fix.id='play-fix04';
  fix.disabled=true;
  $('#try-manage').before(multi,fix);
  const drawer = $('#drawer');
  const body = $('#order-body');
  const actions = $('#drawer-actions');
  const error = $('#draft-error');
  const status = $('#order-status');
  const tools = $('#order-tools');
  const catalog = catalogPanel(write, () => state);
  const pending = new Map();
  const ignored = new Set();
  let token, scope, state, selected, view = 'list', filter = 'all';
  let busy = false, edited = false;
  const noteEdit=()=>{if(view==='compose')edited=true;};
  body.addEventListener('input',noteEdit);
  body.addEventListener('change',noteEdit);
  let compareSaved, refreshGroup, ended = false;
  let suggestions=new WeakMap(), catalogStamp;
  let byEvent = new Map(), byCustomer = new Map();

  function markOptions(row) {
    const sku=row.querySelector('select.line-sku');
    if(!sku)return;
    const draw=()=>{
      const bySku=new Map(state?.catalog.map(v=>[v.sku,v]));
      for(const option of sku.options) {
        const hint=availability(bySku.get(option.value));
        if(!hint)continue;
        option.dataset.label??=option.textContent;
        option.textContent=option.dataset.label+' · '+hint;
      }
    };
    row.querySelector('.line-search')?.addEventListener('input',draw);
    row.refreshAvailable=draw;
    draw();
  }
  attachStock(socket,updates=>{
    if(!token||!state)return;
    const changes=new Map(updates.map(v=>[v.sku,v]));
    const changed=state.catalog.map(v=>{
      const fresh=changes.get(v.sku);
      return fresh && fresh.stockVersion>v.stockVersion?{...v,...fresh}:v;
    });
    if(!changed.some((v,i)=>v!==state.catalog[i]))return;
    state={...state,catalog:changed};
    catalogStamp=JSON.stringify([state.thousands,changed]);
    suggestions=new WeakMap();
    if(refreshGroup)refreshGroup(state,info(selected).suggestion);
    for(const row of body.querySelectorAll('.line-block'))row.refreshAvailable?.();
    refreshRows();
  });
  function notice(text) {
    status.hidden = !text;
    $('#order-status span').textContent = text || '';
  }
  function problem(text) {
    error.hidden = !text;
    error.textContent = text || '';
  }
  function pane(type, reveal = true) {
    compareSaved = refreshGroup = null;
    view = type;
    edited=false;
    if (reveal) drawer.classList.add('open');
    body.replaceChildren();
    body.scrollTop = 0;
    actions.replaceChildren();
    actions.hidden = true;
    problem();
  }
  function footer(...buttons) {
    actions.replaceChildren(...buttons);
    actions.hidden = false;
  }
  function unpin() {
    socket.emit('order:pin', { token, key: null });
  }
  function resetSelection() {
    selected = undefined;
    ignored.clear();
    filter = 'all';
    $('#find-chat').value = '';
    setFilter('all');
    drawer.classList.remove('open');
    if (state) listOrders(false);
  }
  function disableSource() {
    token=null;
    $('#management').setAttribute('data-no-source','');
  }
  function clear() {
    disableSource();
    ended = false;
    $('#catalog').hidden = false;
    token = scope = state = selected = null;
    suggestions=new WeakMap();
    catalogStamp=null;
    byEvent.clear();
    byCustomer.clear();
    pending.clear();
    $('#customers').textContent = $('#items').textContent = $('#order-count').textContent = '0';
    $('#value').textContent = money(0);
    catalog.close();
    drawer.hidden = tools.hidden = $('#filters').hidden = true;
    document.body.classList.remove('selling');
    notice();
    pane('list',false);
    resetSelection();
  }
  function pause() {
    disableSource();
    if (scope) notice('Đã ngắt phiên. Chỉ có thể lưu sau khi xác minh lại đúng phòng.');
  }
  function finish(key) {
    if (scope !== key) return false;
    disableSource();
    ended = true;
    catalog.close();
    $('#catalog').hidden = true;
    $('#refresh-orders').hidden = true;
    notice('Phiên đã kết thúc. Mở Phiên đã lưu để xem lại các đơn ở chế độ chỉ đọc.');
    drawer.classList.remove('open');
    if (!state) drawer.hidden = tools.hidden = $('#filters').hidden = true;
    listOrders(false);
    refreshRows();
    return true;
  }
  function activate(data) {
    if (scope !== data.scope || ended) clear();
    $('#refresh-orders').hidden = false;
    token = data.token;
    $('#management').removeAttribute('data-no-source');
    scope = data.scope;
    drawer.hidden = tools.hidden = $('#filters').hidden = false;
    document.body.classList.add('selling');
    if (!state) body.replaceChildren(node('p','Đang tải đơn nháp…','placeholder'));
    if (selected?.key) socket.emit('order:pin', { token, key: selected.key });
    notice();
  }

  // Giữ mã yêu cầu khi mất ACK. Phiếu chỉ đổi trạng thái theo kết quả từ DB.
  async function write(op, data) {
    if (!token || !socket.connected) return { ok: false, message: 'Phiên không còn kết nối.' };
    const signature = JSON.stringify([op,data]);
    const id = pending.get(signature) || crypto.randomUUID();
    pending.set(signature,id);
    const origin = scope;
    try {
      const answer = await socket.timeout(12000).emitWithAck('order:write',{ token,id,op,data });
      if (scope !== origin) return { ok: false, message: 'Đã chuyển phiên.' };
      if (answer.ok || answer.code !== 'DB') pending.delete(signature);
      if (answer.code === 'STALE' || answer.code === 'SOURCE_CONFLICT') socket.emit('order:sync');
      return answer;
    } catch {
      return { ok: false, message: 'Chưa nhận được phản hồi. Giữ nguyên phiếu và thử lại để kiểm tra kết quả.' };
    }
  }
  async function save(op,data) {
    if (busy) return;
    busy = true;
    const origin = scope;
    problem();
    drawer.setAttribute('aria-busy','true');
    const response = await write(op,data);
    busy = false;
    drawer.removeAttribute('aria-busy');
    if (origin !== scope) return;
    if (!response.ok) {
      if (response.code === 'REPEAT' && selected?.key && !refreshGroup && view==='compose') compose(selected);
      if (refreshGroup && ['REPEAT','REVIEW','PRICE','SKU'].includes(response.code)) socket.emit('order:sync');
      problem(response.message);
      return;
    }
    unpin();
    showOrder(response.customer);
  }
  function update(snapshot) {
    if (!token || snapshot.scope !== scope || (state && snapshot.revision < state.revision)) return;
    const stamp=JSON.stringify([snapshot.thousands,snapshot.catalog]);
    if (state && stamp===catalogStamp) snapshot.catalog=state.catalog;
    else suggestions=new WeakMap();
    catalogStamp=stamp;
    state = snapshot;
    byCustomer = new Map(state.orders.map(order => [order.customer,order]));
    byEvent = new Map(state.events.map(event => [event.key, event.customer]));
    const totals = state.totals;
    $('#customers').textContent = totals.customers;
    $('#items').textContent = totals.items;
    $('#order-count').textContent = totals.orders;
    $('#value').textContent = money(totals.value);
    notice();
    refreshRows();
    catalog.refresh();
    if (view === 'list') listOrders(false);
    else if (view === 'order') showOrder(selected.customer,false);
    else if (view === 'history') history(false);
    else if (view === 'compose' && selected?.key && byEvent.has(selected.key)) {
      const customer = byEvent.get(selected.key);
      if (compareSaved) compareSaved(byCustomer.get(customer));
      else showOrder(customer,false);
    } else if (refreshGroup) refreshGroup(state,info(selected).suggestion);
  }
  socket.on('order:state',update);
  socket.on('order:error',result => { if (token) notice(result.message); });
  $('#refresh-orders').onclick = () => socket.emit('order:sync');

  function info(chat) {
    if (!suggestions.has(chat)) suggestions.set(chat,analyze(chat.comment,state));
    const suggestion=suggestions.get(chat);
    const processed = byEvent.has(chat.key);
    const customer = byEvent.get(chat.key) || customerKey(chat);
    const order = byCustomer.get(customer);
    const skuList=suggestion.group?suggestion.lines.map(l=>l.choice?.sku):[suggestion.choice?.sku];
    const prior=order?.lines.find(line=>line.active && line.sku && skuList.includes(line.sku));
    const repeat = !processed && !!(chat.repeat || prior || suggestion.lines.some(l=>l.repeat));
    const review = !suggestion.quick || !chat.messageId || !chat.userId;
    return { suggestion, processed, customer, order, prior, repeat, review };
  }
  function decorate(li,chat) {
    if (!state || !scope) return;
    const { suggestion, processed, customer, order, repeat, review } = info(chat);
    const skipped = ignored.has(chat.key);
    chat.number = order?.number ?? state.renumber?.[chat.number] ?? chat.number;
    const number = customerNo(order?.number || chat.number);
    const query = fold($('#find-chat').value);
    const matches = { all: true, open: !processed && !skipped, review: review && !processed && !skipped,
      repeat, saved: processed };
    li.hidden = !matches[filter] || !fold([number,chat.nickname,'@' + chat.username,chat.comment].join(' ')).includes(query);
    const active = processed && order?.lines.some(l => l.key === chat.key && l.active);
    li.classList.toggle('saved',!!active);
    li.classList.toggle('selected',chat.key === selected?.key);
    li.querySelector('.customer-code')?.remove();
    li.querySelector('.order-action')?.remove();
    const who = button(number, () => customerView(chat), 'customer-code');
    li.querySelector('.meta').prepend(who);
    const action = node('div','','order-action');
    if (order?.managed && order.managed!=='draft' && !ended) {
      const openManaged=()=>{
        socket.emit('order:pin',{token,key:chat.key});
        const current=scope;
        const source=!processed && order.managed==='confirmed' && token ?
          {...chat,isCurrent:()=>!!token && current===scope && !ended}:null;
        manage(scope.split(':').at(-1),customer,source);
      };
      action.append(node('span',order.managed==='cancelled'?'Đã hủy':'Đã xác nhận','suggestion'),
        button('Quản lý đơn',openManaged,'small quick'));
      li.querySelector('.message').append(action);
      li.onclick=openManaged;
      return;
    }
    if (ended) {
      li.onclick = null;
      if (processed) action.append(button('Xem đơn',()=>showOrder(customer)));
      li.querySelector('.message').append(action);
      return;
    }
    const hint = node('span','','suggestion');
    const item = suggestion.choice;
    const caption = suggestion.group ? summary(suggestion.lines,!!order?.total) : item ? describe(item) + ' × ' + suggestion.quantity + ' · ' + money(shopPrice(item)) :
      suggestion.matches.length ? [...new Set(suggestion.matches.map(v => v.code))].join(' / ') : '';
    const warning = !chat.messageId ? 'Thiếu ID' : !chat.userId ? 'Thiếu mã khách' : suggestion.note;
    hint.textContent = processed ? (active ? 'Đã lưu' : 'Đã bỏ dòng') :
      skipped ? 'Đã bỏ qua' : [repeat && !warning?.startsWith('Nghi lặp') && 'Nghi lặp', warning, caption].filter(Boolean).join(' · ');
    const variants=suggestion.group?suggestion.lines.flatMap(l=>l.choice?[l.choice]:l.matches):item?[item]:suggestion.matches;
    const stock=[...new Map(variants.filter(v=>v.inventory).map(v=>[v.sku,v.sku+' '+availability(v)])).values()];
    if(!processed && stock.length)hint.textContent+=' · '+stock.join(' · ');
    hint.title=hint.textContent;
    if (!processed && (repeat || review)) hint.classList.add('attention');
    const label = processed ? (active ? 'Đã chốt nháp' : 'Xem đơn') : suggestion.reviewOnly ? 'Xem yêu cầu' :
      repeat ? 'So sánh' : review || skipped ? 'Xem phiếu' :
      order?.total ? 'Thêm vào đơn' : 'Tạo đơn nháp';
    // Trên điện thoại, đóng ngăn chỉ để xem bình luận. Mở lại đúng tin
    // phải giữ các dòng và ô đang nhập, kể cả khi tồn kho đã đổi.
    const resume=()=>view==='compose' && !processed && selected?.key===chat.key && !drawer.classList.contains('open');
    const open = () => resume()?drawer.classList.add('open'):processed ? showOrder(customer) : compose(chat);
    const control = button(label, async btn => {
      if (busy) return;
      if (processed || review || repeat || skipped || (edited && resume())) return open();
      selected = chat;
      socket.emit('order:pin',{ token, key:chat.key });
      btn.disabled = true;
      drawer.classList.add('open');
      const data = { key: chat.key, lines: quickLines(suggestion) };
      await save('save',data);
      btn.disabled = false;
      if (!error.hidden && selected === chat && !byEvent.has(chat.key)) {
        const reason = error.textContent;
        compose(chat,null,data);
        problem(reason);
      }
    }, 'small ' + (active ? 'success' : !processed && !review && !repeat && !skipped ? 'quick' : ''));
    action.append(hint);
    if (suggestion.group && !processed && !review && !repeat && !skipped) {
      action.append(button('Xem phiếu',open,'small open-group'));
    }
    action.append(control);
    li.querySelector('.message').append(action);
    li.onclick = () => { if (!busy) open(); };
  }
  connectFeed(decorate);
  function setFilter(value) {
    filter = value;
    for (const btn of document.querySelectorAll('[data-filter]')) btn.setAttribute('aria-pressed',String(btn.dataset.filter === filter));
    refreshRows();
  }
  for (const btn of document.querySelectorAll('[data-filter]')) btn.onclick = () => setFilter(btn.dataset.filter);
  $('#find-chat').oninput = refreshRows;

  function listOrders(reveal = true) {
    selected = null;
    pane('list',reveal);
    if (!state) return;
    if (!state.orders.length) {
      const empty = node('div','','empty-orders');
      empty.append(node('div','+','empty-symbol'),node('h3','Chưa có đơn nháp'),
        node('p','Chọn một bình luận để xem khách và thêm món đầu tiên.'));
      body.append(empty);
      return;
    }
    for (const order of state.orders) {
      const entry = button('',() => showOrder(order.customer),'order-entry');
      entry.append(node('b',title(order)),node('span',order.total ? money(order.total) : 'Đã bỏ hết dòng'));
      body.append(entry);
    }
  }
  function history(reveal = true) {
    pane('history',reveal);
    for (const row of state?.history || []) {
      const card = node('div','','saved-item');
      const who = byCustomer.get(row.customer);
      const detail = row.detail;
      card.append(node('b',[timeOf(row.at), actionNames[row.op], who && customerNo(who.number)].filter(Boolean).join(' · ')));
      if (detail.decisions) for (const d of detail.decisions) {
        const label={omit:'Bỏ món',edit:'Sửa món',add:'Thêm món'}[d.action];
        if (label || d.more) card.append(node('small',[label,d.sku,d.more && 'Mua thêm'].filter(Boolean).join(' · ')));
      }
      if (detail.lines) {
        for (const l of detail.lines) card.append(node('p',[l.name + ' × ' + l.quantity,money(l.price),l.reason].filter(Boolean).join(' · ')));
      } else if (detail.before) {
        const before = detail.before;
        card.append(node('p',[detail.name, before.quantity + ' × ' + money(before.price),
          detail.quantity && '→ ' + detail.quantity + ' × ' + money(detail.price),detail.sku,detail.reason].filter(Boolean).join(' ')));
      } else card.append(node('p',detail.sku || (detail.thousands ? 'Bật quy ước nghìn đồng' : 'Tắt quy ước nghìn đồng')));
      body.append(card);
    }
  }
  function customerView(chat) {
    const { customer, order } = info(chat);
    if (order) return showOrder(customer);
    selected = chat;
    pane('customer');
    body.append(node('h3',title(chat)),node('p','Chưa có món đã lưu.','muted'));
    messages(customer);
  }
  function messages(customer) {
    const messages = currentChats().filter(c => (byEvent.get(c.key) || customerKey(c)) === customer);
    body.append(node('h4','Bình luận gần đây · ' + messages.length));
    for (const chat of messages.reverse()) {
      const content = timeOf(chat.receivedAt) + '  ' + chat.comment;
      body.append(ended ? node('p',content) : button(content, () => compose(chat),'past-chat'));
    }
  }
  function showOrder(customer, reveal = true) {
    const order = byCustomer.get(customer);
    if (!order) return listOrders(reveal);
    selected = order;
    pane('order',reveal);
    const locked=order.managed && order.managed!=='draft';
    const name = node('div','','order-name');
    name.append(node('h3',title(order)),node('b',money(order.total)));
    body.append(name, node('p', order.username ? '@' + order.username : 'Khách tạm','muted'));
    for (const line of order.lines) {
      const card = node('div','','saved-item' + (line.active ? '' : ' removed'));
      const controls = node('div','','row-buttons');
      const source = state.events.find(e => e.key === line.key);
      card.append(node('strong',line.name),node('p',line.quantity + ' × ' + money(line.price) + ' = ' + money(line.price * line.quantity)),
        node('small','Từ tin “' + (source?.comment || '') + '”'));
      if (!line.sku) card.append(node('p','Chưa gắn SKU','attention'));
      const toggle = () => {
        if (confirm(line.active ? 'Bỏ dòng này khỏi tổng đơn nháp?' : 'Khôi phục dòng này vào đơn nháp?')) {
          save(line.active ? 'remove' : 'restore',{ lineId: line.id, version: order.version, confirmed: true });
        }
      };
      if (line.active) {
        controls.append(button('Sửa',() => editLine(order,line),'edit-line small'));
        if (!line.sku) controls.append(button('Gắn SKU',() => editLine(order,line,true)));
        controls.append(button('Bỏ dòng',toggle,'remove-line small'));
      } else controls.append(button('Khôi phục',toggle,'restore-line small'));
      if (!ended && !locked) card.append(controls);
      body.append(card);
    }
    messages(customer);
    const back = button('Tất cả đơn',() => listOrders());
    if (locked) footer(back,button('Quản lý đơn',()=>manage(scope.split(':').at(-1),customer),'small accent'));
    else if (ended) footer(back);
    else {
      footer(back,button('+ Thêm món',() => compose(null,order),'small accent'));
      const session=scope;
      if (order.total>0 && token) {
        const roomId=session.split(':').at(-1);
        const eligible=()=>!!token&&!busy&&session===scope&&selected?.customer===customer&&!ended;
        const show=()=>{if(eligible())manage(roomId,customer);};
        const confirm=button('Chốt và in',show,'small quick-bill');
        actions.append(confirm);
        if(location.pathname==='/live')quickConfirm(socket,confirm,body,roomId,customer,eligible,show,problem);
      }
    }
  }

  function editLine(order,line,attach = false) {
    pane('edit');
    body.append(node('h3',title(order)));
    const block = lineEditor(body, { catalog: state.catalog, item:line, attach });
    markOptions(block);
    const submit = button(attach ? 'Gắn SKU' : 'Lưu thay đổi', () => {
      try {
        const values = block.read();
        if (attach && !confirm('Gắn SKU và giữ giá cũ?')) return;
        save(attach ? 'attach' : 'edit', { lineId:line.id,version:order.version,...values,confirmed:attach });
      } catch (e) { problem(e.message); }
    }, 'small accent');
    submit.id = 'save-changes';
    footer(button('Quay lại',() => showOrder(order.customer)),submit);
  }

  function compose(chat, appendTo = null, retryData = null, manual = false) {
    if (ended) return;
    const details = chat && info(chat);
    if (details?.processed) return showOrder(details.customer);
    const order = appendTo || details.order;
    const s = details?.suggestion;
    selected = chat || appendTo;
    pane('compose');
    if (chat) socket.emit('order:pin', { token, key:chat.key });
    body.append(node('h3',title(order || chat)));
    if (chat) body.append(node('blockquote',chat.comment));
    const ignore = button('Bỏ qua',() => {
      if (chat) ignored.add(chat.key);
      unpin();
      listOrders(false);
      drawer.classList.remove('open');
      refreshRows();
    });
    if (s?.reviewOnly && !manual) {
      body.append(node('h4',s.note,'attention'));
      const guidance = s.intent === 'Hỏi' ? 'Trả lời câu hỏi của khách trước khi chốt.' :
        s.intent === 'Lựa chọn' ? 'Hỏi lại khách muốn chọn loại nào trước khi chốt.' :
        'Kiểm tra đơn hiện có trước khi sửa hoặc bỏ dòng. Chưa thay đổi đơn của khách.';
      body.append(node('p',guidance));
      if (order) {
        for (const l of order.lines.filter(l=>l.active)) {
          body.append(node('div',l.name + ' × ' + l.quantity + ' · ' + money(l.price),'saved-item'));
        }
      }
      body.append(button('Chốt tay',()=>compose(chat,null,null,true),'inline-action'));
      if (order) footer(ignore,button('Xem đơn hiện có',()=>showOrder(order.customer),'small accent'));
      else footer(ignore);
      refreshRows();
      return;
    }
    const guest = node('select');
    if (chat && !chat.userId) {
      option(guest,'Xác minh khách…','');
      option(guest,'Tạo khách tạm riêng','new');
      for (const existing of state.orders) option(guest,title(existing),existing.customer);
      body.append(field('Thiếu định danh khách',guest));
    }
    if (chat && !chat.messageId) body.append(node('p','Thiếu ID tin. Kiểm tra trước khi ghi nhận.','attention'));
    if (!s?.group && (s?.note || s?.price)) {
      body.append(node('p',[s.note,s.price && 'Giá khách gợi ý ' + money(s.price)].filter(Boolean).join(' · '),'attention'));
    }
    if (order) {
      const prev = node('div','','previous');
      prev.append(button('Đơn hiện có · ' + money(order.total),() => showOrder(order.customer),'inline-action'));
      for (const l of order.lines.filter(l => l.active)) prev.append(node('small',l.name + ' × ' + l.quantity + ' · ' + money(l.price)));
      body.append(prev);
    }
    const meaning = node('select');
    if (s?.ambiguous) {
      option(meaning,'Chọn cách hiểu…','');
      option(meaning,'Size ' + s.size,'size');
      option(meaning,'Giá ' + money(s.alternative),'price');
      body.append(field('Cần xác minh',meaning));
    }
    const lines = node('div');
    const add = (first = false, proposed = null) => {
      let choices = state.catalog;
      if (first && s?.matches.length && s.intent !== 'Nhiều món') {
        choices = state.catalog.filter(v => s.matches.some(m => m.code === v.code));
      }
      const row = lineEditor(lines,{ catalog:choices, choice:proposed ? proposed.choice : first ? s?.choice : null,
        quantity:proposed ? proposed.quantity : first ? s?.quantity : 1, removable:!first, allowTemp: !s?.matches.length });
      markOptions(row);
      if (first && s?.ambiguous) meaning.onchange = () => {
        const select = row.querySelector('select');
        const matching = choices.filter(v => v.size === s.size);
        select.value = meaning.value === 'size' && matching.length === 1 ? matching[0].sku : '?';
        select.dispatchEvent(new Event('change'));
      };
    };
    let group;
    if (!s?.group) {
      if (s?.lines.length) s.lines.forEach((line,i)=>add(i===0,line));
      else add(true);
    }
    const addButton = button('+ Thêm món', () => add(),'inline-action');
    addButton.id = 'add-line';
    body.append(lines,addButton);
    if (chat) compareSaved = saved => {
      const original = saved.lines.filter(line=>line.key === chat.key);
      const customer = chat.userId || guest.value === 'new' ? customerKey(chat) : guest.value;
      let local;
      try { local = [...lines.children].map(row=>row.read()); }
      catch { local = null; } // Giữ nguyên cả phiếu còn nhập dở.
      if (customer === saved.customer && sameSelection(local,original)) {
        unpin();
        return showOrder(saved.customer,false);
      }
      const box = node('section','','collision');
      box.id = 'source-conflict';
      box.setAttribute('role','alert');
      box.append(node('strong','Đã chốt ở tab khác'),node('p','Đơn đã lưu · ' + title(saved)));
      for (const line of original) {
        box.append(node('p',line.name + ' × ' + line.quantity + ' · ' + money(line.price) + (line.active ? '' : ' · Đã bỏ')));
      }
      box.append(node('p','Lựa chọn của bạn ở bên dưới chưa được lưu.'));
      body.querySelector('#source-conflict')?.remove();
      body.prepend(box);
      body.scrollTop = 0;
      addButton.hidden = true;
      for (const el of body.querySelectorAll('input,select,button')) el.disabled = true;
      footer(button('Tải lại đơn gốc',()=>{ unpin(); showOrder(saved.customer); },'small accent'));
    };
    const label = details?.repeat && order?.total ? 'Mua thêm' : order?.total ? 'Thêm vào đơn' : 'Tạo đơn nháp';
    const submit = button(label, () => {
      try {
        const values = [...lines.children].map(row => row.read());
        if (s?.ambiguous && !meaning.value) return problem('Hãy chọn size hoặc giá.');
        if (chat && !chat.userId && !guest.value) return problem('Hãy chọn khách hoặc tạo khách tạm.');
        if (s?.reviewOnly && !confirm('Đã xác nhận lại với khách và muốn chốt tay món mới?')) return;
        const target = order || byCustomer.get(guest.value);
        if (group) {
          if (retryData && sameSelection(values,retryData.lines) && !values.some(v=>v.more || v.action!=='keep')) {
            return save('save',retryData);
          }
          return save('save',{key:chat.key,guest:guest.value,reviewed:true,manual,lines:values,omitted:group.omitted});
        }
        const repeat = target?.lines.some(l => l.active && values.some(v => v.sku ? l.sku === v.sku : !l.sku && l.name === v.name));
        if (repeat && label !== 'Mua thêm' && !confirm('Khách đã có món này. Xác nhận mua thêm?')) return;
        const data = { lines: values, reviewed:true, more: !!repeat, manual };
        if (retryData && !repeat && sameSelection(values,retryData.lines)) {
          save('save',retryData);
        } else if (appendTo) {
          save('append',{ ...data, lineId:appendTo.lines[0].id, version:appendTo.version });
        } else save('save',{ ...data, key:chat.key, guest:guest.value, interpretation:meaning.value });
      } catch (e) { problem(e.message); }
    },'small accent');
    submit.id = 'save-draft';
    footer(ignore,submit);
    if (s?.group) {
      group=groupEditor({lines,addButton,submit,guest,initial:s,state,missingUser:!chat.userId,
        customer:()=>byCustomer.get(chat.userId?customerKey(chat):guest.value)});
      refreshGroup=group.refresh;
    }
    refreshRows();
  }

  $('#order-list').onclick = $('#all-drafts').onclick = () => listOrders();
  $('#history').onclick = () => history();
  $('#close-drawer').onclick = () => drawer.classList.remove('open');
  return { activate, pause, clear, resetSelection, finish };
}
