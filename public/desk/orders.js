import {date,esc,icon,notice,send} from './ui.js';
import {connection,monitor} from './shift.js';

const channels={web:'Website',tiktok_live:'TikTok LIVE',zalo:'Zalo'};
const states={draft:'Chờ xác nhận',confirmed:'Đã chốt',packing:'Chờ soạn',ready:'Sẵn sàng giao',moving:'Đang giao',
  shipped:'Đã giao',released:'Đã nhả hàng',review:'Cần đối chiếu',cancelled:'Đã hủy'};
const fields=(label,name,values,v)=>`<label>${label}<select name="${name}"><option value="">Tất cả</option>
  ${Object.entries(values).map(([id,label])=>`<option value="${esc(id)}" ${id===v?'selected':''}>${esc(label)}</option>`).join('')}</select></label>`;
const review=row=>row.review||row.refund>0||row.unheldPayment;
function status(r) {
  const state=r.state||r.stock?.state||r.stock;
  if(r.status==='cancelled')return 'cancelled';
  if(review(r))return 'review';
  if(r.moving||r.stock?.parcels?.some(p=>p.transit))return 'moving';
  if(state==='held')return r.stage==='ready'?'ready':'packing';
  if(state==='shipped'||state==='released')return state;
  return r.status;
}
const idOf=o=>o.id?{id:o.id}:{roomId:o.roomId,customer:o.customer};
const tag=r=>`<span class="ds-tag ds-${status(r)}">${states[status(r)]}</span>`;
const keyOf=o=>JSON.stringify(idOf(o));
const match=(row,state)=>!state||row.status===state||(state==='review'?review(row):state==='packing'||state==='ready'?
  row.status==='confirmed' && row.state==='held' && (state==='ready')===(row.stage==='ready'):status(row)===state);
const fold=value=>value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replaceAll('đ','d').trim();
// Không ghi nội dung tìm kiếm hay liên hệ chưa lưu vào URL hoặc bộ nhớ lâu dài.
const drafts=new Map();
let previous,flash;

async function list(root,api) {
  let rows=[],fresh=new Set(),first=true;
  const p=previous?.hash===location.hash?previous.values:api.params;
  root.innerHTML=`<div class="ds-stack">
    <section class="ds-card">
      <div class="ds-row ds-between"><h2>Đơn từ các kênh</h2>
        <button class="ds-btn ds-primary" id="ds-zalo">${icon('add')} Tạo đơn Zalo</button>
      </div>
      <form class="ds-filters">
        <label>Tìm đơn<input type="search" name="text" value="${esc(p.text)}" placeholder="Mã đơn, tên, SKU…"></label>
        ${fields('Kênh bán','source',channels,p.source)}
        ${fields('Trạng thái','status',states,p.status)}
        ${fields('Phiên LIVE','roomId',{},p.roomId)}
      </form><div class="ds-row ds-between"><div id="ds-tally" class="ds-muted"></div>${connection}</div>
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
      (!term||fold([o.nickname,o.username,o.code,o.recipient,channels[o.source],states[status(o)],
        ...(o.goods||[]).flatMap(g=>[g.sku,g.name])].join(' ')).includes(term))&&match(o,state));
    root.querySelector('#ds-tally').textContent=filtered.length+' đơn · '+filtered.filter(o=>o.status==='draft').length+' chờ xác nhận';
    body.innerHTML=filtered.map((o,i)=>`<tr data-i="${i}" data-key="${esc(keyOf(o))}"${fresh.has(keyOf(o))?' data-new':''}>
      <td><b>${esc(o.code||'Nháp #'+o.number)}</b><small>${date(o.updated||o.createdAt)}</small></td>
      <td>${channels[o.source]}${o.source==='tiktok_live'?'<small>'+esc(o.roomId)+'</small>':''}</td>
      <td>${esc(o.recipient||o.nickname||o.username||'Khách tạm')}<small>${esc(o.phone)}</small></td>
      <td>${tag(o)}</td><td>${api.money(o.total)}<small class="ds-products">${o.items} món · ${(o.goods||[]).map(g=>esc(g.sku||g.name)+' × '+g.quantity).join(', ')}</small></td>
      <td>${o.status==='draft'?'Chưa chốt':o.refund?'Cần hoàn '+api.money(o.refund):o.due?'Còn thu '+api.money(o.due):o.status==='cancelled'?'Đã hủy':'Đã thu đủ'}</td>
      <td><button class="ds-btn ds-open" aria-label="Mở ${esc(o.code||'nháp '+o.number)}">Mở ${icon('arrow')}</button></td>
      </tr>`).join('');
    root.querySelector('#ds-empty').textContent=filtered.length?'':'Chưa có đơn phù hợp. Thử tạo một đơn trên cửa hàng hoặc nhập tin nhắn Zalo.';
    if(anchor) {
      const replacement=[...body.rows].find(r=>r.dataset.key===anchor.dataset.key);
      if(replacement)window.scrollBy(0,replacement.getBoundingClientRect().top-position);
    }
    if(focus)[...body.rows].find(r=>r.dataset.key===focus)?.querySelector('button').focus({preventScroll:true});
    body.onclick=e=>{
      const tr=e.target.closest('tr');
      if(tr) {
        previous={hash:location.hash,params:api.params,values:Object.fromEntries(new FormData(form)),top:window.scrollY};
        api.go('order',idOf(filtered[tr.dataset.i]));
      }
    };
  };
  form.onsubmit=e=>e.preventDefault();
  form.oninput=e=>{
    if(e.target.name==='source'&&e.target.value!=='tiktok_live')form.elements.roomId.value='';
    if(e.target.name==='roomId'&&e.target.value)form.elements.source.value='tiktok_live';
    render();
  };
  root.querySelector('#ds-zalo').onclick=()=>api.go('web',{tab:'zalo'});
  return monitor(root,async manual=>{
    const result=await api.call('orders','list');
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
    if(first && previous?.hash===location.hash)window.scrollTo(0,previous.top);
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

function transportForm(o) {
  if(!o.shipment || o.status!=='confirmed')return '';
  const ship=o.stock?.state==='held' && o.stage==='ready';
  const deliver=o.stock?.state==='shipped' && o.stock.parcels.some(p=>p.transit>0);
  if(!ship && !deliver)return '';
  return `<form class="ds-form ds-transport" data-op="${ship?'ship':'deliver'}">
    <label>${ship?'Mã bàn giao':'Mã chứng từ giao thành công'}
      <input name="source" required maxlength="100" autocomplete="off" value="${ship?esc(o.shipment.tracking):''}"></label>
    <label><input type="checkbox" name="verified" required>${ship?'Đã giao hàng cho hãng':'Khách đã nhận toàn bộ phần đang giao'}</label>
    <button type="submit" class="ds-btn ds-primary">${ship?'Ghi bàn giao':'Ghi giao thành công'}</button></form>
    ${deliver?'<p class="ds-muted">Nếu giao một phần, chọn Xử lý đơn, giao và in để kiểm tra từng dòng.</p>':''}`;
}

async function detail(root,api) {
  const o=await api.call('orders','detail',api.params);
  const owner=api.role==='owner',draft=o.status==='draft';
  const scope=JSON.stringify([api.shop,api.room,api.actor,o.roomId,o.customer]);
  const canPack=o.status==='confirmed' && o.stage!=='ready' && (owner?o.stock?.state:o.stock)==='held';
  const editable=draft || (o.status==='confirmed' && (owner?o.stock?.state:o.stock)==='held');
  const {money}=api;
  const rows=(o.returns||[]).map((r,i)=>`<div class="ds-line">
      <span><b>${r.op==='fail'?'Giao thất bại':'Khách trả'} · ${esc(r.sku)} × ${r.quantity}</b>
      <small>Kho #${r.number} · ${esc(r.source)} · ${date(r.occurredAt)}</small></span>
      <b>${money(r.price*r.quantity)}</b>
      ${r.approved?'<span class="ds-tag">Đã duyệt</span>':`<button class="ds-btn" data-approve="${i}">Duyệt giá trị trả</button>`}</div>`).join('');
  const canRefund=owner && o.refund>0 && o.allocations.some(a=>Number(a.remaining)>0);
  root.innerHTML=`<div class="ds-stack">
    <section class="ds-card">
      <div class="ds-row ds-between"><div><span class="ds-kicker">${channels[o.source]} ${o.source==='tiktok_live'?'· '+esc(o.roomId):''}</span>
        <h2>${esc(o.code||'Nháp #'+o.number)} ${tag(o)}</h2></div>
        <div class="ds-row"><button class="ds-btn" data-back>Danh sách</button>
          ${owner?`<button class="ds-btn ds-primary" data-live>${draft?'Kiểm tra và xác nhận':'Xử lý đơn, giao và in'} ${icon('arrow')}</button>`:''}
        </div></div>
      <p>${esc(o.contact.recipient||o.nickname||'Chưa nhập liên hệ')} · ${esc(o.contact.phone)} · ${esc(o.contact.address)}</p>
      ${o.contact.note?`<p class="ds-muted">${esc(o.contact.note)}</p>`:''}
      ${o.lines.map(l=>`<div class="ds-line"><span>${esc(l.name)} <small>${esc(l.sku||'Hàng tạm')}</small></span>
        <span>${l.quantity} × ${money(l.price)}</span><strong>${money(l.quantity*l.price)}</strong></div>`).join('')}
      <div class="ds-totals">
        <span>Tiền hàng<b>${money(o.total)}</b></span>
        ${!draft&&owner?`<span>Đã nhận ròng<b>${money(o.net)}</b></span><span>Đã duyệt trả<b>${money(o.returned)}</b></span>`:''}
        ${!draft?`<span>${o.refund?'Cần hoàn':'Còn thu'}<b>${money(o.refund||o.due)}</b></span>`:''}
      </div>
      <p class="ds-order-print" role="status">${esc(printStatus(o.printer,draft))}</p>
      ${o.stale?'<p class="ds-error">Nháp vừa thay đổi. Chủ shop cần đối chiếu với đơn đang quản lý trước khi xác nhận.</p>':''}
      ${editable&&!o.stale?`<details class="ds-edit-contact"${draft&&!o.contact.phone?' open':''}>
        <summary>${draft&&!o.contact.phone?'Bổ sung liên hệ':'Cập nhật liên hệ'}</summary>
        <form class="ds-staff ds-form" autocomplete="off">
          <label>Tên người nhận<input name="recipient" required maxlength="100" value="${esc(o.contact.recipient)}"></label>
          <label>Điện thoại<input name="phone" type="tel" required maxlength="22" value="${esc(o.contact.phone)}"></label>
          <label>Địa chỉ<input name="address" required maxlength="400" value="${esc(o.contact.address)}"></label>
          <label>Ghi chú<input name="note" maxlength="300" value="${esc(o.contact.note)}"></label>
          ${draft?'':'<label>Lý do thay đổi<input name="reason" maxlength="240" required></label>'}
          <button class="ds-btn" type="submit">Lưu liên hệ</button>
        </form>
      </details>`:''}
      <div class="ds-row ds-actions">
        ${draft&&!o.stale?'<button class="ds-btn ds-primary" type="button" data-confirm>Xác nhận đơn</button>':''}
        ${canPack?`<button class="ds-btn ds-primary" type="button" data-stage>${o.stage==='waiting'?'Bắt đầu soạn':'Sẵn sàng giao'}</button>`:''}
        ${owner&&o.stock?.state==='shipped'&&o.due>0&&o.stock.parcels.some(p=>p.delivered>0)?'<button class="ds-btn" data-cod>Đối soát COD</button>':''}
        ${connection}
      </div>
    </section>
    ${owner?`<section class="ds-card">
      <div class="ds-row ds-between"><h2>Thanh toán và vận chuyển</h2>
        ${o.status==='confirmed'?'<button class="ds-btn" data-pay>Vận đơn, QR và COD</button>':''}</div>
      ${o.shipment?`<p>${esc(o.shipment.carrier)} · ${esc(o.shipment.tracking)} · Thu hộ ${money(o.shipment.amount)}</p>`:''}
      ${transportForm(o)}
      ${o.payments.map(p=>`<div class="ds-line"><span>${p.direction==='in'?'Đã nhận':'Đã hoàn'} · ${esc(p.reference)}<small>${date(p.occurredAt)}</small></span><b>${money(p.amount)}</b></div>`).join('')}
      ${o.allocations.map(a=>`<div class="ds-line"><span>Đợt COD · ${esc(a.reference)}<small>${date(a.occurredAt)} · Phí ${money(a.fee)}</small></span><b>${money(a.amount)}</b></div>`).join('')}
      ${o.refunds.map(a=>`<div class="ds-line"><span>Hoàn COD · ${esc(a.reference)}<small>${esc(a.reason)}</small></span><b>${money(a.amount)}</b></div>`).join('')}
      ${o.stock?.parcels.map(p=>`<div class="ds-line"><b>${esc(p.sku)}</b><span>Đang giao ${p.transit} · Đã giao ${p.delivered} · Đang hoàn ${p.returning} · Chờ kiểm ${p.pending} · Đạt ${p.passed} · Lỗi ${p.bad}</span></div>`).join('')||''}
      ${!o.payments.length&&!o.allocations.length?'<p class="ds-muted">Chưa nhận tiền. Chỉ ghi nhận khi có chứng từ thực nhận.</p>':''}
    </section>
    ${rows?`<section class="ds-card">
      <h2>Trả hàng và hoàn tiền</h2>
      <p class="ds-muted">Duyệt từng dòng để giảm tiền hàng. Kiểm hàng hoàn ở kho trước khi bán lại. Tiền hoàn chỉ ghi sau khi đã trả cho khách.</p>
      ${rows}
      <form class="ds-form" id="ds-accept" hidden>
        <label>Lý do duyệt<input name="reason" maxlength="240" required></label><button class="ds-btn ds-primary">Xác nhận duyệt</button>
      </form>
      ${canRefund?`<h3>Ghi khoản đã hoàn từ COD</h3>
        <form class="ds-form" id="ds-refund">
        <label>Đợt nhận gốc<select name="settlementId">${o.allocations.filter(a=>Number(a.remaining)>0).map(a=>`<option value="${a.id}">${esc(a.reference)} · ${money(a.remaining)}</option>`).join('')}</select></label>
        <label>Tiền đã hoàn<input type="number" name="amount" required min="1" max="${o.refund}" value="${o.refund}"></label>
        <label>Tài khoản chi<input name="account" required></label>
        <label>Mã chuyển khoản<input name="reference" required></label>
        <label>Lý do hoàn<input name="reason" required></label>
        <label>Đã chuyển tiền cho khách<input name="verified" type="checkbox" required></label>
        <button class="ds-btn ds-primary">Ghi hoàn COD</button></form>`:''}
    </section>`:''}
    <section class="ds-card"><h2>Lịch sử đơn</h2>
      ${o.history.map(h=>`<div class="ds-line"><span>V${h.version} · ${esc(({contact:'Lưu liên hệ',intake:'Tiếp nhận',confirm:'Xác nhận',cancel:'Hủy đơn',stage:'Soạn hàng',approve:'Duyệt trả',settle:'Đối soát',codRefund:'Hoàn COD',receive:'Nhận tiền',refund:'Hoàn tiền',edit:'Sửa đơn',add:'Thêm hàng',sync:'Cập nhật nháp'})[h.op]||h.op)}<small>${esc(h.reason)}</small></span>${date(h.at)}</div>`).join('')}
    </section>`:''}</div>`;
  const el=s=>root.querySelector(s);
  if(flash?.scope===scope) {
    const message=document.createElement('p');
    message.className='ds-notice';message.role='status';message.textContent=flash.note;
    root.prepend(message);
    flash=null;
  }
  el('[data-back]').onclick=()=>api.go('orders',previous?.params);
  let busy=false;
  const form=el('.ds-staff');
  const delivery=el('.ds-transport');
  const update=owner?'write':'staff';
  const dirty=()=>form&&[...new FormData(form)].some(([k,v])=>(o.contact[k]??'')!==v);
  const protocol=JSON.stringify([o.version,o.draftVersion,o.stock?.version,o.shipment?.version]);
  function remember() {
    const patch=dirty()?Object.fromEntries(new FormData(form)):null;
    const source=delivery?.elements.source.value;
    if(patch||source)drafts.set(scope,{protocol,patch,source});
    else drafts.delete(scope);
  }
  const saved=drafts.get(scope);
  if(saved) {
    if(saved.protocol===protocol) {
      if(form && saved.patch){
        for(const [k,v] of Object.entries(saved.patch))form.elements[k].value=v;
        el('.ds-edit-contact').open=true;
      }
      if(delivery && saved.source)delivery.elements.source.value=saved.source;
    } else {
      notice(root,'Phiên bản đã đổi. Hãy kiểm tra thông tin vừa nhập trước khi sử dụng lại.');
      const old=document.createElement('p');
      old.textContent='Bản chưa lưu · '+[...Object.values(saved.patch||{}),saved.source].filter(Boolean).join(' · ');
      el('.ds-error').after(old);drafts.delete(scope);
    }
  }
  form?.addEventListener('input',remember);
  delivery?.addEventListener('input',remember);
  const retry=()=>api.refresh();
  async function write(op,data) {
    if(busy)return;
    if(data.op!=='contact' && dirty())return notice(root,'Lưu liên hệ trước khi chuyển bước.');
    busy=true;
    const controls=[...root.querySelectorAll('button:not([disabled])')];
    for(const control of controls)control.disabled=true;
    try {
      await send(api,'orders',op,{...idOf(o),version:o.version,draftVersion:o.draftVersion,...data});
      drafts.delete(scope);
      flash={scope,note:({confirm:'Đã xác nhận đơn và giữ hàng.',stage:'Đã cập nhật bước soạn hàng.',contact:'Đã lưu liên hệ.',
        ship:'Đã ghi bàn giao.',deliver:'Đã ghi giao thành công.'})[data.op]||'Đã ghi thao tác.'};
      if(root.isConnected)await api.refresh();
    } catch(e) {
      notice(root,e.message);
      if(['STALE','PRINTER_CHANGED','DRAFT_CHANGED'].includes(e.code))el('#ds-reload').onclick=retry;
    } finally {busy=false;for(const control of controls)control.disabled=false;}
  }
  if(form)form.onsubmit=e=>{e.preventDefault();write(update,{op:'contact',action:Object.fromEntries(new FormData(form))});};
  if(el('[data-confirm]'))el('[data-confirm]').onclick=()=>write(update,{op:'confirm',action:{verified:true,printerRevision:o.printer.revision}});
  if(el('[data-stage]'))el('[data-stage]').onclick=()=>write(update,{op:'stage',action:{stage:o.stage==='waiting'?'packing':'ready'}});
  if(delivery)delivery.onsubmit=e=>{
    e.preventDefault();
    write('write',{op:delivery.dataset.op,action:{source:delivery.elements.source.value,version:o.stock.version,
      shipmentVersion:o.shipment.version,verified:delivery.elements.verified.checked}});
  };
  monitor(root,async()=>{
    if(busy)return;
    const check=await api.call('orders','detail',{...idOf(o),probe:true});
    if(!root.isConnected||busy)return;
    o.printer=check.printer;
    el('.ds-order-print').textContent=printStatus(o.printer,draft);
    if(check.version!==o.version || check.draftVersion!==o.draftVersion ||
      (owner && (check.stockVersion!==o.stock?.version || check.shipmentVersion!==o.shipment?.version))) {
      el('#ds-reload').onclick=retry;
      return 'Đơn đã thay đổi. Bấm Làm mới trước khi ghi';
    }
  },3500);
  if(!owner)return;
  el('[data-live]').onclick=()=>api.live('orders',{scope:o.roomId,customer:o.customer});
  if(el('[data-pay]'))el('[data-pay]').onclick=()=>api.go('pay',{orderId:o.id});
  if(el('[data-cod]'))el('[data-cod]').onclick=()=>api.go('pay',{tab:'cod',orderId:o.id});
  for(const b of root.querySelectorAll('[data-approve]'))b.onclick=()=>{
    const r=o.returns[+b.dataset.approve],form=el('#ds-accept');
    b.closest('.ds-line').after(form);
    form.hidden=false;form.elements.reason.focus();
    form.onsubmit=e=>{e.preventDefault();write('approve',{number:r.number,parcelId:r.parcelId,reason:form.elements.reason.value,verified:true});};
  };
  if(canRefund) {
    const at=new Date().toISOString();
    el('#ds-refund').onsubmit=e=>{
      e.preventDefault();
      const data=Object.fromEntries(new FormData(e.target));
      write('codRefund',{...data,amount:Number(data.amount),occurredAt:at,verified:true});
    };
  }
}
export const render=(root,api)=>api.view==='orders'?list(root,api):detail(root,api);
