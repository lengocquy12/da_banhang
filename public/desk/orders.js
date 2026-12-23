import {date,esc,icon,notice,send} from './ui.js';

const channels={web:'Website',tiktok_live:'TikTok LIVE',zalo:'Zalo'};
const states={draft:'Chờ xác nhận',confirmed:'Đã chốt',moving:'Đang giao',review:'Cần đối chiếu',cancelled:'Đã hủy'};
const fields=(label,name,values,v)=>`<label>${label}<select name="${name}"><option value="">Tất cả</option>
  ${Object.entries(values).map(([id,label])=>`<option value="${esc(id)}" ${id===v?'selected':''}>${esc(label)}</option>`).join('')}</select></label>`;
const review=row=>row.review||row.refund>0||row.unheldPayment;
const status=r=>r.status==='cancelled'?'cancelled':review(r)?'review':r.moving?'moving':r.status;
const idOf=o=>o.id?{id:o.id}:{roomId:o.roomId,customer:o.customer};
const tag=r=>`<span class="ds-tag ds-${status(r)}">${states[status(r)]}</span>`;

async function list(root,api) {
  const rows=await api.call('orders','list');
  rows.sort((a,b)=>new Date(b.updated||b.createdAt)-new Date(a.updated||a.createdAt));
  const rooms=Object.fromEntries(rows.filter(o=>o.source==='tiktok_live').map(o=>[o.roomId,o.roomId]));
  const p=api.params;
  root.innerHTML=`<div class="ds-stack">
    <section class="ds-card">
      <div class="ds-row ds-between"><h2>Đơn từ các kênh</h2>
        <div class="ds-row"><button class="ds-btn" id="ds-reload">${icon('refresh')} Làm mới</button>
        <button class="ds-btn ds-primary" id="ds-zalo">${icon('add')} Tạo đơn Zalo</button></div>
      </div>
      <form class="ds-filters">
        <label>Tìm đơn<input type="search" name="text" placeholder="Mã đơn hoặc tên khách"></label>
        ${fields('Kênh bán','source',channels,p.source)}
        ${fields('Trạng thái','status',states,p.status)}
        ${fields('Phiên LIVE','roomId',rooms,p.roomId)}
      </form><div id="ds-tally" class="ds-muted"></div>
      <div class="ds-scroll"><table class="ds-table ds-order-table">
        <thead><tr><th>Đơn hàng</th><th>Nguồn</th><th>Khách</th><th>Trạng thái</th><th>Tiền hàng</th><th>Thanh toán</th><th></th></tr></thead>
        <tbody></tbody></table></div><p id="ds-empty" class="ds-muted"></p>
    </section></div>`;
  const form=root.querySelector('form');
  const render=()=>{
    const {text,source,status:state,roomId}=Object.fromEntries(new FormData(form));
    const filtered=rows.filter(o=>(!source||o.source===source)&&(!roomId||o.roomId===roomId)&&
      (!text||[o.nickname,o.username,o.code].join(' ').toLowerCase().includes(text.trim().toLowerCase()))&&
      (!state||(state==='review'?review(o):state==='moving'?o.moving:o.status===state)));
    root.querySelector('#ds-tally').textContent=filtered.length+' đơn · '+filtered.filter(o=>o.status==='draft').length+' chờ xác nhận';
    root.querySelector('tbody').innerHTML=filtered.map((o,i)=>`<tr data-i="${i}">
      <td><b>${esc(o.code||'Nháp #'+o.number)}</b><small>${date(o.updated||o.createdAt)}</small></td>
      <td>${channels[o.source]}${o.source==='tiktok_live'?'<small>'+esc(o.roomId)+'</small>':''}</td>
      <td>${esc(o.nickname||o.username||'Khách tạm')}<small>${esc(o.phone)}</small></td>
      <td>${tag(o)}</td><td>${api.money(o.total)}<small>${o.items} món</small></td>
      <td>${o.status==='draft'?'Chưa chốt':o.refund?'Cần hoàn '+api.money(o.refund):o.due?'Còn thu '+api.money(o.due):o.status==='cancelled'?'Đã hủy':'Đã thu đủ'}</td>
      <td><button class="ds-btn ds-open" aria-label="Mở ${esc(o.code||'nháp '+o.number)}">Mở ${icon('arrow')}</button></td>
      </tr>`).join('');
    root.querySelector('#ds-empty').textContent=filtered.length?'':'Chưa có đơn phù hợp. Thử tạo một đơn trên cửa hàng hoặc nhập tin nhắn Zalo.';
    root.querySelector('tbody').onclick=e=>{
      const tr=e.target.closest('tr');
      if(tr)api.go('order',idOf(filtered[tr.dataset.i]));
    };
  };
  form.onsubmit=e=>e.preventDefault();
  form.oninput=e=>{
    if(e.target.name==='source'&&e.target.value!=='tiktok_live')form.elements.roomId.value='';
    if(e.target.name==='roomId'&&e.target.value)form.elements.source.value='tiktok_live';
    render();
  };
  root.querySelector('#ds-zalo').onclick=()=>api.go('web',{tab:'zalo'});
  root.querySelector('#ds-reload').onclick=api.refresh;
  render();
}

async function detail(root,api) {
  const o=await api.call('orders','detail',api.params);
  const owner=api.role==='owner',draft=o.status==='draft';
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
      ${o.lines.map(l=>`<div class="ds-line"><span>${esc(l.name)} <small>${esc(l.sku||'Hàng tạm')}</small></span>
        <span>${l.quantity} × ${money(l.price)}</span><strong>${money(l.quantity*l.price)}</strong></div>`).join('')}
      <div class="ds-totals">
        <span>Tiền hàng<b>${money(o.total)}</b></span>
        ${!draft&&owner?`<span>Đã nhận ròng<b>${money(o.net)}</b></span><span>Đã duyệt trả<b>${money(o.returned)}</b></span>`:''}
        ${!draft?`<span>${o.refund?'Cần hoàn':'Còn thu'}<b>${money(o.refund||o.due)}</b></span>`:''}
      </div>
      ${!owner?`<form class="ds-staff ds-form">
        ${draft?`<label>Tên người nhận<input name="recipient" required value="${esc(o.contact.recipient)}"></label>
          <label>Điện thoại<input name="phone" required value="${esc(o.contact.phone)}"></label>
          <label>Địa chỉ<input name="address" required value="${esc(o.contact.address)}"></label>
          <button class="ds-btn" type="submit">Lưu liên hệ</button>
          <button class="ds-btn ds-primary" type="button" data-confirm>Xác nhận đơn</button>`:
        o.status==='confirmed'&&o.stage!=='ready'?`<button class="ds-btn ds-primary" type="button" data-stage>${o.stage==='waiting'?'Bắt đầu soạn':'Sẵn sàng giao'}</button>`:''}
      </form>`:''}
    </section>
    ${owner?`<section class="ds-card">
      <div class="ds-row ds-between"><h2>Thanh toán và vận chuyển</h2>
        ${o.status==='confirmed'?'<button class="ds-btn" data-pay>Vận đơn, QR và COD</button>':''}</div>
      ${o.shipment?`<p>${esc(o.shipment.carrier)} · ${esc(o.shipment.tracking)} · Thu hộ ${money(o.shipment.amount)}</p>`:''}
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
  el('[data-back]').onclick=()=>api.go('orders');
  let busy=false;
  async function write(op,data) {
    if(busy)return;
    busy=true;
    try {
      await send(api,'orders',op,{...idOf(o),version:o.version,draftVersion:o.draftVersion,...data});
      await api.refresh();
    } catch(e) {notice(root,e.message);}
    finally {busy=false;}
  }
  if(!owner) {
    const form=el('.ds-staff');
    form.onsubmit=e=>{e.preventDefault();write('staff',{op:'contact',action:Object.fromEntries(new FormData(form))});};
    if(el('[data-confirm]'))el('[data-confirm]').onclick=()=>{
      if([...new FormData(form)].some(([k,v])=>o.contact[k]!==v))return notice(root,'Lưu liên hệ trước khi xác nhận.');
      if(confirm('Chốt đơn và giữ hàng?'))write('staff',{op:'confirm',action:{verified:true}});
    };
    if(el('[data-stage]'))el('[data-stage]').onclick=()=>write('staff',{op:'stage',action:{stage:o.stage==='waiting'?'packing':'ready'}});
    return;
  }
  el('[data-live]').onclick=()=>api.live('orders',{scope:o.roomId,customer:o.customer});
  if(el('[data-pay]'))el('[data-pay]').onclick=()=>api.go('pay',{orderId:o.id});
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
