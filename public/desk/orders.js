import {date,esc,icon,notice,send} from './ui.js';
import {connection,monitor} from './shift.js';

import {depositLabel,paymentPanel,loadQR,packable,held,needsReview} from './deposit.js';
import {logistics,receiving,other,bindHandling,editLines} from './handling.js';

const channels={web:'Website',tiktok_live:'TikTok LIVE',zalo:'Zalo',manual:'Nhập tay'};
const states={draft:'Chờ xác nhận',confirmed:'Đã chốt',deposit:'Chờ cọc',packing:'Chờ soạn',ready:'Sẵn sàng giao',moving:'Đang giao',
  shipped:'Đã giao',released:'Đã nhả hàng',review:'Cần đối chiếu',cancelled:'Đã hủy'};
const fields=(label,name,values,v)=>`<label>${label}<select name="${name}"><option value="">Tất cả</option>
  ${Object.entries(values).map(([id,label])=>`<option value="${esc(id)}" ${id===v?'selected':''}>${esc(label)}</option>`).join('')}</select></label>`;
const review=needsReview;
function status(r) {
  const state=r.state||r.stock?.state||r.stock;
  if(r.status==='cancelled')return 'cancelled';
  if(review(r))return 'review';
  if(r.moving||r.stock?.parcels?.some(p=>p.transit))return 'moving';
  if(held(r)&&r.deposit&&!r.deposit.ready)return 'deposit';
  if(state==='held')return r.stage==='ready'?'ready':'packing';
  if(state==='shipped'||state==='released')return state;
  return r.status;
}
const idOf=o=>o.id?{id:o.id}:{roomId:o.roomId,customer:o.customer};
const tag=r=>`<span class="ds-tag ds-${status(r)}">${states[status(r)]}</span>`;
const keyOf=o=>JSON.stringify(idOf(o));
const match=(row,state)=>!state||row.status===state||(state==='review'?review(row):state==='packing'||state==='ready'?
  packable(row) && (state==='ready')===(row.stage==='ready'):status(row)===state);
const fold=value=>value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replaceAll('đ','d').trim();
// Không ghi nội dung tìm kiếm hay liên hệ chưa lưu vào URL hoặc bộ nhớ lâu dài.
const drafts=new Map();
let previous,flash;

async function list(root,api,open,side) {
  let rows=[],fresh=new Set(),first=true;
  const hash=side?previous?.hash||'#orders':location.hash;
  const p=previous?.hash===hash?previous.values:side?{}:api.params;
  root.classList.add('ds-master');
  let activeSearch='';
  root.innerHTML=`<div class="ds-stack">
    <section class="ds-card">
      <div class="ds-row ds-between"><h2>Đơn từ các kênh</h2>
        <button class="ds-btn ds-primary" id="ds-zalo">${icon('add')} Tạo đơn nhanh</button>
      </div>
      <form class="ds-filters">
        <label>Tìm đơn<input type="search" name="text" value="${esc(p.text)}" maxlength="160" autocomplete="off" placeholder="Mã, tên, SĐT, SKU, vận đơn…"></label>
        ${fields('Kênh bán','source',channels,p.source)}
        ${fields('Trạng thái','status',states,p.status)}
        ${fields('Phiên LIVE','roomId',{},p.roomId)}
      </form><div class="ds-row ds-between"><div id="ds-tally" class="ds-muted"></div>${connection.replace('ds-reload','ds-refresh-list')}</div>
      <div class="ds-scroll"><table class="ds-table ds-order-table">
        <thead><tr><th>Đơn hàng</th><th>Nguồn</th><th>Khách</th><th>Trạng thái</th><th>Tiền hàng</th><th>Thanh toán</th><th></th></tr></thead>
        <tbody></tbody></table></div><p id="ds-empty" class="ds-muted"></p>
    </section></div>`;
  const form=root.querySelector('form');
  const render=(keep=false)=>{
    const body=root.querySelector('tbody');
    const anchor=keep&&window.scrollY>0&&[...body.rows].find(r=>r.getBoundingClientRect().top>=0);
    const position=anchor&&anchor.getBoundingClientRect().top;
    const focus=body.contains(document.activeElement)?document.activeElement.closest('tr')?.dataset.key:null;
    const {text,source,status:state,roomId}=Object.fromEntries(new FormData(form));
    const term=fold(text);
    const filtered=rows.filter(o=>(!source||o.source===source)&&(!roomId||o.roomId===roomId)&&
      (!term||activeSearch===term||fold([o.tracking,o.phone,o.nickname,o.username,o.code,o.recipient,channels[o.source],states[status(o)],
        ...(o.goods||[]).flatMap(g=>[g.sku,g.name])].join(' ')).includes(term))&&match(o,state));
    root.querySelector('#ds-tally').textContent=filtered.length+' đơn · '+filtered.filter(o=>o.status==='draft').length+' chờ xác nhận';
    body.innerHTML=filtered.map((o,i)=>`<tr data-i="${i}" data-key="${esc(keyOf(o))}"${fresh.has(keyOf(o))?' data-new':''}>
      <td><b>${esc(o.code||'Nháp #'+o.number)}</b><small>${date(o.updated||o.createdAt)}</small></td>
      <td>${channels[o.source]}${o.source==='tiktok_live'?'<small>'+esc(o.roomId)+'</small>':''}</td>
      <td>${esc(o.recipient||o.nickname||o.username||'Khách tạm')}<small>${esc(o.phone)}</small></td>
      <td>${tag(o)}</td><td>${api.money(o.total)}<small class="ds-products">${o.items} món · ${(o.goods||[]).map(g=>esc(g.sku||g.name)+' × '+g.quantity).join(', ')}</small></td>
      <td>${depositLabel(o)}${o.tracking?'<small>'+esc(o.tracking)+'</small>':''}</td>
      <td><button class="ds-btn ds-open" aria-label="Mở ${esc(o.code||'nháp '+o.number)}">Mở ${icon('arrow')}</button></td>
      </tr>`).join('');
    root.querySelector('#ds-empty').textContent=filtered.length?'':'Chưa có đơn phù hợp. Thử tạo một đơn trên cửa hàng hoặc nhập tin nhắn Zalo.';
    if(anchor) {
      const replacement=[...body.rows].find(r=>r.dataset.key===anchor.dataset.key);
      if(replacement)window.scrollBy(0,replacement.getBoundingClientRect().top-position);
    }
    if(focus)[...body.rows].find(r=>r.dataset.key===focus)?.querySelector('button').focus({preventScroll:true});
    const selected=side?filtered.find(o=>o.id?o.id===api.params.id:o.customer===api.params.customer&&o.roomId===api.params.roomId):
      filtered.find(o=>keyOf(o)===previous?.selected)||filtered[0];
    if(selected)body.rows[filtered.indexOf(selected)].setAttribute('aria-current','true');
    if(!side)open(selected);
    body.onclick=e=>{
      const tr=e.target.closest('tr');
      if(tr) {
        previous={hash,params:side?previous?.params:api.params,values:Object.fromEntries(new FormData(form)),selected:tr.dataset.key,
          top:window.scrollY,scroll:root.querySelector('.ds-scroll').scrollTop};
        api.go('order',idOf(filtered[tr.dataset.i]));
      }
    };
  };
  form.onsubmit=e=>e.preventDefault();
  let timer;
  form.oninput=e=>{
    if(e.target.name==='source'&&e.target.value!=='tiktok_live')form.elements.roomId.value='';
    if(e.target.name==='roomId'&&e.target.value)form.elements.source.value='tiktok_live';
    previous={hash,params:side?previous?.params:api.params,values:Object.fromEntries(new FormData(form)),top:window.scrollY};
    render();
    clearTimeout(timer);
    timer=setTimeout(()=>root.dispatchEvent(new Event('refresh')),240);
  };
  root.querySelector('#ds-zalo').onclick=()=>api.go('web',{tab:'zalo'});
  return monitor(root,async manual=>{
    const term=fold(form.elements.text.value);
    const search=/^[+0-9 .()-]{3,}$/.test(term)?term:'';
    const result=await api.call('orders','list',{search});
    if(term!==fold(form.elements.text.value))return;
    activeSearch=search;
    if(!root.isConnected)return;
    result.sort((a,b)=>new Date(b.updated||b.createdAt)-new Date(a.updated||a.createdAt));
    if(!first && !manual && JSON.stringify(result)===JSON.stringify(rows))return;
    const old=new Set(rows.map(keyOf));
    fresh=new Set(first?[]:result.map(keyOf).filter(k=>!old.has(k)));
    rows=result;
    const picker=form.elements.roomId;
    const selected=first?p.roomId:picker.value;
    const rooms=[...new Set(rows.filter(o=>o.source==='tiktok_live').map(o=>o.roomId))];
    if(rooms.join()!==[...picker.options].slice(1).map(o=>o.value).join())
      picker.replaceChildren(new Option('Tất cả',''),...rooms.map(id=>new Option(id,id)));
    picker.value=selected||'';
    render(!first);
    if(first && previous?.hash===hash){
      if(!side)window.scrollTo(0,previous.top);
      root.querySelector('.ds-scroll').scrollTop=previous.scroll||0;
    }
    first=false;
    return fresh.size?'Thêm '+fresh.size+' đơn':'';
  });
}

function printStatus(p,draft) {
  if(!p)return 'Chưa đọc được chế độ in.';
  if(draft)return p.enabled?'Tự in một bill khi xác nhận'+(p.simulated?' · Mô phỏng':''):'Tự in đang tắt.';
  if(!p.job)return 'Đơn chưa có lệnh in.';
  const {state,error,origin,version}=p.job;
  return [origin==='auto'?'Bill khi chốt':'Bản in lại','V'+version,
    ({waiting:'Đang chờ in',sending:'Đang gửi',simulated:'Đã mô phỏng, chưa in ra giấy',
      sent:'Windows đã nhận, kiểm tra giấy',review:'Cần kiểm tra trước khi in lại',
      unknown:'Chưa rõ kết quả, kiểm tra giấy và hàng đợi'})[state],
    error&&'Xem lịch sử in trước khi gửi thêm'].filter(Boolean).join(' · ');
}


const fieldsOf=f=>[...f.querySelectorAll('input,textarea,select')];
const formKey=f=>f.dataset.command||f.className;
const savedInputs=f=>fieldsOf(f).map(el=>el.type==='checkbox'?el.name==='verified'?false:el.checked:el.value);
function restore(f,values){
  if(f.classList.contains('ds-edit-lines')){
    const plus=f.querySelector('[data-add-line]');
    while(fieldsOf(f).length<values.length)plus.click();
  }
  fieldsOf(f).forEach((el,i)=>{
    if(values[i]===undefined)return;
    if(el.type==='checkbox')el.checked=values[i];else el.value=values[i];
  });
  for(let parent=f.closest('details');parent;parent=parent.parentNode.closest('details'))parent.open=true;
  f.oninput?.();
  if(f.querySelector('[data-transfer-preview]'))f.elements.amount.oninput();
}

async function detail(root,api,key){
  const o=await api.call('orders','detail',key);
  if(!root.isConnected)return;
  const owner=api.role==='owner',draft=o.status==='draft',d=o.deposit;
  const policy=draft?await api.call('orders','policy'):null;
  const scope=JSON.stringify([api.shop,api.room,api.actor,o.roomId,o.customer]);
  const canPack=packable(o)&&o.stage!=='ready';
  const editable=(draft||held(o))&&!o.stale;
  const {money}=api;
  const block=draft&&policy.required&&!policy.ready;
  const incomplete=draft&&(!o.contact.phone||!o.contact.address||!o.contact.recipient);
  const lines=o.lines.map(l=>`<div class="ds-line"><span>${esc(l.name)}<small>${esc(l.sku||'Hàng tạm')}</small></span>
    <span>${l.quantity} × ${money(l.price)}</span><strong>${money(l.quantity*l.price)}</strong></div>`).join('');
  const inputs=`<details class="ds-edit-contact" ${incomplete?'open':''}>
    <summary>${incomplete?'Bổ sung liên hệ':'Cập nhật liên hệ'}</summary>
    <form class="ds-staff ds-form" autocomplete="off">
      <label>Tên người nhận<input name="recipient" maxlength="100" value="${esc(o.contact.recipient)}"></label>
      <label>Điện thoại<input name="phone" type="tel" maxlength="22" value="${esc(o.contact.phone)}"></label>
      <label class="ds-full">Địa chỉ<input name="address" maxlength="400" value="${esc(o.contact.address)}"></label>
      <label>Ghi chú<input name="note" maxlength="300" value="${esc(o.contact.note)}"></label>
      ${draft?'':'<label>Lý do thay đổi<input name="reason" maxlength="240" required></label>'}
      <button class="ds-btn">Lưu liên hệ</button>
    </form></details>`;
  root.innerHTML=`<div class="ds-stack">
    <section class="ds-card">
      <div class="ds-row ds-between"><div><span class="ds-kicker">${channels[o.source]} ${o.source==='tiktok_live'?'· '+esc(o.roomId):''}</span>
        <h2>${esc(o.code||'Nháp #'+o.number)} ${tag(o)}</h2></div>
        <button class="ds-btn" data-back>Danh sách</button></div>
      <p>${esc([o.contact.recipient||o.nickname||'Chưa nhập liên hệ',o.contact.phone,o.contact.address].filter(Boolean).join(' · '))}</p>
      ${o.contact.note?`<p class="ds-muted">${esc(o.contact.note)}</p>`:''}
      ${editable?inputs:''}
      ${lines}
      ${owner&&editable&&!d?.expiredHold&&!d?.review?`<details class="ds-more"><summary>Sửa hàng hoặc mua thêm</summary>
        <form class="ds-edit-lines ds-form" autocomplete="off"><div class="ds-full" data-rows></div>
          <button type="button" class="ds-btn" data-add-line>Thêm món</button>
          <label>Lý do điều chỉnh<input name="reason" maxlength="240" required></label>
          <output class="ds-full"></output><button class="ds-btn">Lưu điều chỉnh</button>
        </form></details>`:''}
      <div class="ds-totals"><span>Tiền hàng<b>${money(o.total)}</b></span>
        ${draft&&policy.ready?`<span>Cọc<b>${money(Math.min(policy.amount,o.total))}</b></span>
          <span>COD dự kiến<b>${money(Math.max(0,o.total-policy.amount))}</b></span>`:''}
        ${!draft&&owner?`<span>Đã nhận ròng<b>${money(o.net)}</b></span>${o.returned?`<span>Đã duyệt trả<b>${money(o.returned)}</b></span>`:''}`:''}
        ${!draft?`<span>${o.refund?'Cần hoàn':'Còn thu'}<b>${money(o.refund||o.due)}</b></span>`:''}
      </div>
      ${paymentPanel(o,owner)}
      ${owner?receiving(o):''}
      <p class="ds-order-print" role="status">${esc(printStatus(o.printer,draft))}</p>
      <p class="ds-warn" data-bill-change ${o.printer?.job?.moneyChanged&&held(o)?'':'hidden'}>Tiền đã đổi sau khi gửi bill. Đối chiếu lại số thu hộ trước khi giao. Hệ thống không in thêm.</p>
      ${draft&&o.id?'<small>Đã lưu nháp. Chưa giữ hàng, chưa ghi sổ.</small>':''}
      ${o.stale?'<p class="ds-error">Nháp đã thay đổi. Chủ shop cần đối chiếu trước khi xác nhận.</p>':''}
      ${block?`<p class="ds-warn">${esc(policy.reason)} ${owner?'<a href="#policy">Thiết lập mức cọc</a>':'Liên hệ chủ shop.'}</p>`:''}
      <div class="ds-row ds-actions ds-dock">
        ${draft&&!o.stale&&!block?'<button class="ds-btn ds-primary" data-confirm>Xác nhận đơn</button>':''}
        ${canPack?`<button class="ds-btn ds-primary" data-stage>${d?'Đã soạn đủ':o.stage==='waiting'?'Bắt đầu soạn':'Sẵn sàng giao'}</button>`:''}
        ${owner?`<button class="ds-btn" data-live>${draft&&!policy.required?'Kiểm tra và xác nhận':o.stale?'Đối chiếu nháp':'In và công cụ khác'}</button>`:''}
      </div>
      ${owner?other(o,api):''}
      ${connection}
    </section>
    ${owner?logistics(o,api):''}</div>`;
  const el=s=>root.querySelector(s);
  if(flash?.scope===scope){
    const message=document.createElement('p');
    message.className='ds-notice';message.role='status';message.textContent=flash.note;
    root.prepend(message);flash=null;
  }
  el('[data-back]').onclick=()=>api.go('orders',previous?.params);
  let busy=false;
  const form=el('.ds-staff'),update=owner?'write':'staff';
  const protocol=JSON.stringify([o.version,o.draftVersion,o.stock?.version,o.shipment?.version]);
  const changed=new Map();
  function remember(e){
    const f=e.target.form;
    if(!f||busy)return;
    changed.set(formKey(f),savedInputs(f));
    drafts.set(scope,{protocol,changed});
  }
  async function save(f,fn,note){
    if(busy)return;
    if(f!==form&&form&&changed.has(formKey(form)))return notice(root,'Lưu liên hệ trước khi thực hiện thao tác khác.');
    busy=true;
    root.setAttribute('aria-busy','true');
    const controls=[...root.querySelectorAll('button:not([disabled])')];
    for(const control of controls)control.disabled=true;
    try {
      const result=await fn();
      changed.delete(f?formKey(f):'');
      if(!changed.size)drafts.delete(scope);
      flash={scope,note:result?.state==='review'&&result.reason?result.reason:note};
      if(root.isConnected)await api.refresh();
    }catch(error){
      notice(root,error.message);
      if(['STALE','PRINTER_CHANGED','DRAFT_CHANGED','PRICE','DEPOSIT'].includes(error.code))
        el('#ds-reload').onclick=()=>api.refresh();
    }finally{
      busy=false;root.removeAttribute('aria-busy');
      for(const control of controls)control.disabled=false;
    }
  }
  const write=(f,op,action,note)=>save(f,()=>send(api,'orders',update,{...idOf(o),version:o.version,draftVersion:o.draftVersion,op,action}),note);
  if(form)form.onsubmit=e=>{e.preventDefault();write(form,'contact',Object.fromEntries(new FormData(form)),'Đã lưu liên hệ.');};
  if(el('[data-confirm]'))el('[data-confirm]').onclick=()=>{
    const contact=Object.fromEntries(new FormData(form));
    for(const name of ['recipient','phone','address']){
      if(!contact[name].trim()||name==='phone'&&!/^(0|\+84)[35789]\d{8}$/.test(contact[name].replace(/[ .()-]/g,''))){
        el('.ds-edit-contact').open=true;
        form.elements[name].focus();
        return notice(root,'Kiểm tra tên, số di động và địa chỉ nhận hàng.');
      }
    }
    write(form,'confirm',{verified:true,contact,printerRevision:o.printer.revision,policyRevision:policy.revision},'Đã xác nhận đơn và giữ hàng.');
  };
  if(canPack)el('[data-stage]').onclick=()=>write(null,'stage',{stage:d||o.stage!=='waiting'?'ready':'packing'},'Đã cập nhật bước soạn hàng.');
  if(owner){
    el('[data-live]').onclick=()=>api.go('manage',idOf(o));
    if(el('[data-pay]'))el('[data-pay]').onclick=()=>api.go('pay',{orderId:o.id,tab:d?'review':'shipments'});
    if(el('[data-cod]'))el('[data-cod]').onclick=()=>api.go('pay',{tab:'cod',orderId:o.id});
    if(el('[data-test-pay]'))el('[data-test-pay]').onclick=()=>api.go('pay',{tab:'qr',orderId:o.id});
    bindHandling(root,api,o,save);
    editLines(root,api,o,save);
    loadQR(root,o,api.call,()=>root.dispatchEvent(new Event('refresh')));
  }
  const saved=drafts.get(scope);
  if(saved){
    for(const f of root.querySelectorAll('form')){
      const name=formKey(f),values=saved.changed.get(name);
      if(!values)continue;
      if(saved.protocol===protocol){
        restore(f,values);changed.set(name,values);
      }else{
        const old=document.createElement('p');
        old.className='ds-notice';
        old.textContent='Đơn đã đổi. Nháp chưa ghi · '+values.filter(v=>v&&typeof v==='string').join(' · ');
        root.prepend(old);
      }
    }
    if(saved.protocol!==protocol)drafts.delete(scope);
  }
  root.addEventListener('input',remember);
  const checkDeposit=()=>JSON.stringify(o.deposit??null);
  monitor(root,async manual=>{
    if(busy)return;
    const check=await api.call('orders','detail',{...idOf(o),probe:true});
    if(!root.isConnected||busy)return;
    o.printer=check.printer;
    el('.ds-order-print').textContent=printStatus(o.printer,draft);
    el('[data-bill-change]').hidden=!o.printer?.job?.moneyChanged||!held(o);
    const modified=check.version!==o.version||check.draftVersion!==o.draftVersion||
      JSON.stringify(check.deposit??null)!==checkDeposit()||
      owner&&(check.stockVersion!==o.stock?.version||check.shipmentVersion!==o.shipment?.version);
    if(modified){
      if(!changed.size)return api.refresh();
      const box=el('[data-deposit]');
      if(box){
        box.innerHTML=paymentPanel({...o,deposit:check.deposit},owner);
        box.querySelector('[data-qr]')?.remove();
      }
      el('#ds-reload').onclick=()=>api.refresh();
      return 'Đơn đã đổi. Nháp vẫn giữ trong tab này. Làm mới để đối chiếu';
    }
    if(manual&&el('[data-qr]')&&!el('.ds-qr'))await loadQR(root,o,api.call);
  },d&&!d.ready?2000:4500);
}

export async function render(root,api){
  const wide=matchMedia('(min-width: 1050px)');
  const side=api.view==='order';
  root.innerHTML='<div class="ds-split"><div></div><div class="ds-current"></div></div>';
  const [master,current]=root.firstElementChild.children;
  const phone=side?master:current;
  phone.classList.add('ds-optional');
  let selected;
  const open=o=>{
    if(!wide.matches&&!side)return;
    const key=o?keyOf(o):'';
    if(key===selected)return;
    selected=key;
    const node=document.createElement('div');
    current.replaceChildren(node);
    if(o)detail(node,api,idOf(o)).catch(e=>notice(node,e.message));
    else node.innerHTML='<p class="ds-muted">Chọn một đơn để xem chi tiết.</p>';
  };
  if(side)await detail(current,api,api.params);
  if(!side||wide.matches)await list(master,api,open,side);
  const resize=()=>{
    if(!root.isConnected)return wide.removeEventListener('change',resize);
    api.refresh();
  };
  wide.addEventListener('change',resize,{once:true});
}
