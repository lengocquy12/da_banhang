const labels={
  netAssets:'Tài sản ròng',profit:'Lãi trong kỳ',available:'Tiền có thể dùng',
  purchase:'Hạn mức nhập',withdraw:'Hạn mức rút',cash:'Tiền mặt',bank:'Ngân hàng',inventory:'Vốn trong hàng',
  transit:'Đang giao',cod:'COD chờ về',supplierDebt:'Nợ nhà cung cấp',advances:'Khách ứng trước',
  customerDebt:'Khách còn nợ',otherPayables:'Phải trả khác',otherReceivables:'Phải thu khác',otherAssets:'Tài sản khác',
  confirmed:'Doanh số đã chốt',revenue:'Doanh thu đã giao',received:'Thực thu bán hàng',
  expenses:'Chi phí',cogs:'Giá vốn đã bán',money:'Tiền thực có',other:'Tài sản còn lại'
};
const sources={all:'Tất cả kênh',tiktok_live:'TikTok LIVE',web:'Website',zalo:'Zalo',manual:'Nhập tay',common:'Chưa phân bổ'};
const names={opening:'Đầu kỳ',purchase:'Nhập hàng',handover:'Bàn giao',delivered:'Đã giao',return:'Duyệt trả',
  deposit:'Thu khách',refund:'Hoàn tiền',settlement:'Đối soát',expense:'Chi',income:'Thu khác',transfer:'Chuyển quỹ',
  contribute:'Góp vốn',withdraw:'Rút vốn',paySupplier:'Trả nhà cung cấp',collect:'Thu nợ',payOther:'Trả khác',
  adjust:'Điều chỉnh',stock:'Kho',confirm:'Xác nhận'};
const help={
  confirmed:'Giá trị hiện tại của đơn đã chốt trong kỳ, chưa trừ hàng trả. Loại đơn đã hủy và đơn web đang giữ tạm chờ cọc.',
  revenue:'Giá trị giao thành công trừ phần trả đã duyệt. Cọc và đối soát không làm tăng doanh thu.',
  received:'Thu trực tiếp và tiền hãng chuyển sau phí, trừ khoản đã hoàn. Không gồm vốn góp hay tiền chuyển quỹ.',
  profit:'Doanh thu thuần trừ vốn đã bán và chi phí. Khi lọc kênh, xem riêng các khoản chưa phân bổ.',
  netAssets:'Tiền, hàng thuộc shop, phải thu và tài sản khác trừ nợ, khoản ứng trước và nghĩa vụ phải hoàn.',
  inventory:'Giá vốn hiện có theo SKU gồm hàng tốt, chờ kiểm, lỗi, đang giao và đang hoàn thuộc shop. Hàng giữ đã tính trong hàng tốt.',
  cod:'Giá trị đã giao do hãng thu hộ, đã trừ cọc, các đợt đối soát và khoản trả được chấp thuận.',
  transit:'Phần vốn đang giao đã được tính trong vốn hàng thuộc shop.',
  advances:'Cọc chưa phân bổ và nghĩa vụ hoàn tiền cho khách. Khi giao hàng, tiền cọc được trừ vào giá trị đã giao.'
};
const tone={money:'#0f8272',inventory:'#f7af48',cod:'#7794e5',other:'#caa7df'};
const icons={
  arrow:'M5 12h14m-6-6 6 6-6 6',up:'M6 18 18 6M7 6h11v11',down:'m6 6 12 12M7 18h11V7',
  wallet:'M4 7h14a2 2 0 0 1 2 2v10H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h12v3m3 5h-5v3h5',
  box:'m3 7 9-5 9 5v10l-9 5-9-5zm0 0 9 5 9-5m-9 5v10M8 4l9 5',
  order:'M6 5h12l2 16H4zm3 3V5a3 3 0 0 1 6 0v3',
  chart:'M4 20h16M6 16v-4m6 4V5m6 11V8',trend:'m3 17 6-6 4 4 8-10m-7 0h7v7',
  play:'m10 8 6 4-6 4zM22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
  calendar:'M3 5h18v16H3zM3 10h18M8 3v4m8-4v4',close:'m6 6 12 12M18 6 6 18',
  alert:'M12 8v5m0 3v.1M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0'
};
const icon=key=>`<svg class="rp-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[key]}"/></svg>`;
const e=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const date=day=>day.split('-').reverse().join('/');
const stamp=value=>new Date(value).toLocaleString('vi-VN',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Ho_Chi_Minh'});
const select=(label,name,choices,current)=>`<select aria-label="${label}" name="${name}">${Object.entries(choices).map(([v,l])=>
  `<option value="${e(v)}" ${v===current?'selected':''}>${e(l)}</option>`).join('')}</select>`;
const dateInput=(name,value,label)=>`<input required type="date" name="${name}" aria-label="${label}" value="${value}">`;
const show=(api,value)=>value==null?'<span class="rp-unknown">Chưa đủ dữ liệu</span>':e(api.money(value));
const orderCode=id=>'DH'+String(id).padStart(6,'0');
const selections=new Map();

function filters(r) {
  const f=r.filter;
  return `<form class="rp-filters">
    <div class="rp-pills">${Object.entries({day:'Ngày',week:'Tuần',month:'Tháng',custom:'Tùy chọn'}).map(([key,title])=>
      `<button type="button" data-period="${key}" aria-pressed="${key===f.period}">${title}</button>`).join('')}</div>
    ${f.period==='custom'?dateInput('from',f.from,'Từ ngày')+'<span>–</span>'+dateInput('to',f.to,'Đến ngày'):dateInput('day',f.day,'Ngày trong kỳ')}
    ${select('Nguồn bán','source',sources,f.source)}
    ${['all','tiktok_live'].includes(f.source)&&r.rooms.length?select('Phiên LIVE','roomId',{'':'Tất cả phiên LIVE',
      ...Object.fromEntries(r.rooms.map(room=>[room.roomId,'LIVE '+room.roomId]))},f.roomId??''):''}
    <button type="submit" class="rp-apply">Xem</button></form>`;
}

function moneyTile(api,key,value,iconKey,kind='',unknown) {
  return `<button type="button" data-metric="${key}" class="rp-metric ${kind} ${value!=null && String(value).startsWith('-')?'rp-negative':''}">
    <span>${iconKey?icon(iconKey):''}${labels[key]}${icon('up')}</span><strong>${value==null&&unknown?`<span class="rp-unknown">${e(unknown)}</span>`:show(api,value)}</strong></button>`;
}

function hero(r,api) {
  const t=r.total,p=r.plan;
  const limit=(key,value)=>moneyTile(api,key,value,null,'',r.configured?'Cần đối chiếu':'Chưa lập quỹ');
  const composition=r.composition;
  const colors=composition?.map(row=>`${tone[row.key]} ${row.start}% ${row.end}%`).join(',');
  return `<section class="rp-hero">
    <div class="rp-feature">
      <div class="rp-topline"><small>VỐN HIỆN TẠI</small>${api.practice?
        `<button type="button" class="rp-demo" data-go="demo">${icon('play')}Thử một vòng vốn 10 triệu</button>`:''}</div>
      ${moneyTile(api,'netAssets',t.netAssets,null,'rp-total')}
      ${!r.opened?`<div class="rp-intro"><p>Kiểm kê số dư và hàng hiện có để biết vốn đang ở đâu.</p><button class="rp-start" data-fin="opening">Mở sổ đầu kỳ ${icon('arrow')}</button></div>`:
      `<div class="rp-limits">${limit('available',p.available)}${limit('purchase',p.limits?.purchase)}${limit('withdraw',p.limits?.withdraw)}</div>
      ${p.shortfall!=null&&BigInt(p.shortfall)>0n?`<strong>Thiếu ${show(api,p.shortfall)} sau các khoản cần trả</strong>`:''}
      ${!p.limits?'<button class="rp-why" data-fin="funds">Kiểm tra dự phòng và thiết lập quỹ →</button>':''}`}
    </div>
    <div class="rp-card rp-breakdown"><h2>Cơ cấu tài sản</h2>
      <div class="rp-distribution">
        <div class="rp-donut" aria-hidden="true" ${colors?`style="background:conic-gradient(${colors})"`:''}><i>${icon('wallet')}</i></div>
        <div class="rp-list">${['money','inventory','cod','other'].map(k=>`<button type="button" data-metric="${k}"><i style="background:${tone[k]}"></i>
          <span>${labels[k]}</span><strong>${show(api,composition?.find(l=>l.key===k)?.amount??t[k])}</strong></button>`).join('')}</div>
      </div>
      <p>Giá trị trước khi trừ nợ và nghĩa vụ với khách.</p>
    </div>
  </section>`;
}

function activity(r,api) {
  const f=r.filter,m=r.performance;
  const showNote=m.profit!=null && BigInt(m.profit)>0n && r.total.cod!=null && BigInt(r.total.cod)>0n;
  return `<section class="rp-activity">
    <div class="rp-heading"><h2>Kết quả kinh doanh</h2><small>${date(f.from)} – ${date(f.to)} · Giờ Việt Nam</small></div>
    ${filters(r)}
    ${r.opening&&f.from<r.opening?`<p>Sổ tài chính bắt đầu ngày ${date(r.opening)}. Chỉ tính thu, chi và lãi từ mốc kiểm kê.</p>`:''}
    <div class="rp-kpis">${moneyTile(api,'confirmed',m.confirmed,'order','rp-blue')}${moneyTile(api,'revenue',m.revenue,'box','rp-purple')}
      ${moneyTile(api,'received',m.received,'wallet','rp-yellow')}${moneyTile(api,'profit',m.profit,'trend','rp-green')}</div>
    ${showNote?`<div class="rp-note">${icon('alert')}<span>Lãi đã ghi nhận khi giao. Shop còn ${show(api,r.total.cod)} COD chờ về, chưa thể dùng để chi.</span>
      <button type="button" data-go="pay" data-tab="cod">Đối soát ${icon('arrow')}</button></div>`:''}
    ${f.source!=='all'?`<p>Chỉ số kết quả đã lọc theo ${sources[f.source]}${f.roomId?' · '+e(f.roomId):''}. Số dư và tồn kho giữ theo toàn shop hiện tại.</p>`:''}
  </section>`;
}
function sales(r,api) {
  return `<article class="rp-card rp-sales"><div class="rp-heading"><h2>Hiệu quả từng kênh</h2>${icon('chart')}</div>
    <div class="rp-scroll"><table><thead><tr><th>Kênh</th>${['Doanh thu','Thực thu','Giá vốn','Chi phí','Lợi nhuận'].map(h=>`<th>${h}</th>`).join('')}</tr></thead>
      <tbody>${r.sales.map(s=>`<tr><th><button type="button" data-source="${s.source}">${sources[s.source]}</button></th>
        ${['revenue','received','cogs','expenses','profit'].map(k=>`<td data-label="${labels[k]}"><button data-metric="${k}" data-filter="${s.source}">${show(api,s[k])}</button></td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <p>Chi phí chung ${show(api,r.unallocated)}. Hàng “Chưa phân bổ” tách các khoản chưa có nguồn bán.</p>
    </article>`;
}
function issues(r) {
  return `<article class="rp-card rp-check"><div class="rp-heading"><h2>Cần đối chiếu</h2><small>${r.review.length} giao dịch</small></div>
    ${r.review.map((row,i)=>`<button type="button" data-review="${i}">${icon('alert')}<span>${e(row.reference||row.key)} · ${e(row.message)}</span>${icon('arrow')}</button>`).join('')}
    ${r.missing.map(v=>`<button type="button" data-fin="overview">${icon('alert')}<span>${e(v)}</span>${icon('arrow')}</button>`).join('')}
    ${!r.missing.length&&!r.review.length?'<p>Không có khoản chờ kiểm tra.</p>':''}</article>`;
}
function inventory(r,api,key) {
  const low=key==='low',rows=r.inventory[key];
  return `<article class="rp-card rp-stock"><div class="rp-heading"><h2>${low?'Sắp hết hàng':'Bán chậm'}</h2><button data-go="stock" ${low?'data-filter="low"':''}>Kho hàng ${icon('arrow')}</button></div>
    <p>${low?'Còn tối đa 3 sản phẩm có thể bán.':'Còn hàng và giao tối đa 2 món trong 30 ngày, gồm cả mẫu mới.'}</p>
    ${rows.length?`<div class="rp-scroll"><table><thead><tr><th>SKU</th><th>Còn bán</th><th>Đã giao</th><th>Vốn hàng</th></tr></thead>
      <tbody>${rows.map(l=>`<tr><th><button type="button" data-go="stock" data-sku="${e(l.sku)}">${e(l.sku)}</button><small>${e([l.name,l.color,l.size].filter(Boolean).join(' · '))}</small></th>
        <td>${l.available}</td><td>${l.sold}</td><td>${show(api,l.value)}</td></tr>`).join('')}</tbody></table></div>`:
      '<p class="rp-empty">Chưa có SKU thuộc nhóm này.</p>'}
    ${low&&r.inventory.unknown.length?`<p>Chưa kiểm đếm ${r.inventory.unknown.length} SKU.</p>`:''}</article>`;
}
function details(root,r,api,key,filter) {
  const dialog=document.createElement('dialog');dialog.className='rp-dialog';
  const plan=['available','purchase','withdraw'].includes(key);
  const balance=!(key in r.performance);
  const rows=(balance?r.balances:r.documents).filter(row=>!filter || filter===(row.source.source??'common'))
    .filter(row=>String((balance?row.changes:row.delta)[key])!=='0');
  const value=plan?r.plan.limits?.[key]??r.plan[key]:balance?r.total[key]:
    filter?r.sales.find(l=>l.source===filter)[key]:r.performance[key];
  const aux=['customerDebt','otherAssets','otherReceivables'];
  dialog.innerHTML=`<div class="rp-heading"><h2>${labels[key]}</h2><button type="button" aria-label="Đóng" data-close>${icon('close')}</button></div>
    ${filter?`<p>${sources[filter]}</p>`:''}
    ${key!=='other'?`<strong class="rp-sum">${show(api,value)}</strong>`:''}
    <p>${e(help[key]??(balance?'Số dư hiện tại của toàn shop.':'Các chứng từ phát sinh trong kỳ.'))}</p>
    ${plan?`<p>Hạn mức nhập và rút cùng dùng tiền khả dụng. Xem tỷ lệ, chi bắt buộc và dự phòng trong kế hoạch quỹ.</p>
      <button type="button" class="rp-start" data-fin="funds">Mở kế hoạch quỹ →</button>`:key==='other'?
      aux.map(k=>moneyTile(api,k,r.total[k])).join(''):key==='inventory'||key==='transit'?
      `<button class="rp-start" data-go="stock">Mở kho hàng →</button>${r.stock.filter(l=>key==='inventory'||l.transit.quantity).map(l=>`<div class="rp-line"><span><button data-go="stock" data-sku="${e(l.sku)}">${e(l.sku)}</button> · ${e((key==='inventory'?l.quantity:l.transit.quantity)??'Chưa kiểm')} món</span>
        <b>${show(api,key==='inventory'?l.value:l.transit.value)}</b></div>`).join('')}`:
    rows.length?rows.map(({source:s,changes,delta})=>`<div class="rp-line">
      <div><span>${e(s.document??s.key)} · ${e(names[s.type])}</span><small>${stamp(s.at)} · ${e(sources[s.source]??'Chung')}</small>
      <div>${s.type!=='confirm'?`<button data-key="${e(s.key)}">Xem chứng từ</button>`:''}
      ${s.order?`<button data-order="${e(s.order)}">${e(orderCode(s.order))}</button>`:''}</div></div>
      <b>${show(api,(balance?changes:delta)[key])}</b></div>`).join(''):'<p>Chưa có chứng từ phù hợp.</p>'}`;
  dialog.onclick=event=>{
    const button=event.target.closest('button');if(!button)return;
    const data=button.dataset;dialog.close();
    if(data.key)api.go('finance',{tab:'ledger',key:data.key});
    else if(data.order)api.go('order',{id:Number(data.order)});
    else if(data.go)api.go(data.go,data.sku?{sku:data.sku}:{});
    else if(data.fin)api.go('finance',{tab:data.fin});
    else if(data.metric)details(root,r,api,data.metric);
  };
  dialog.onclose=()=>dialog.remove();
  root.append(dialog);dialog.showModal();
}

export async function render(root,api) {
  const host=document.createElement('div'); host.className='rp-report';
  root.replaceChildren(host);
  const viewKey=JSON.stringify([api.shop,api.room,api.actor]);
  const prior=selections.get(viewKey);
  const resume=prior&&!Object.keys(api.params??{}).length;
  let revision=0;
  async function display(params={}) {
    const turn=++revision;
    host.setAttribute('aria-busy','true');
    let r;
    try {r=await api.call('report','snapshot',params);}
    catch(error) {
      if(revision!==turn)return;
      let notice=host.querySelector('[role="alert"]');
      if(!notice) {notice=document.createElement('p');notice.role='alert';host.prepend(notice);}
      notice.textContent=error.message;return;
    } finally {if(revision===turn)host.removeAttribute('aria-busy');}
    if(turn!==revision||!root.isConnected)return;
    const state={params:r.filter,scroll:0};
    selections.set(viewKey,state);
    host.innerHTML=`${hero(r,api)}${activity(r,api)}
      <div class="rp-grid">${sales(r,api)}${issues(r)}</div>
      <section class="rp-card"><div class="rp-heading"><h2>Quỹ và nghĩa vụ hiện tại</h2><button data-fin="overview">Tài chính ${icon('arrow')}</button></div>
        <div class="rp-funds">${['cash','bank','transit','supplierDebt','advances','otherPayables'].map(k=>moneyTile(api,k,r.total[k])).join('')}</div></section>
      <section class="rp-grid rp-goods">${inventory(r,api,'low')}${inventory(r,api,'slow')}</section>`;
    const form=host.querySelector('form');
    function apply(period=r.filter.period) {
      const next={...r.filter,...Object.fromEntries(new FormData(form)),period};
      if(!['all','tiktok_live'].includes(next.source))next.roomId=null;
      if(next.source==='all' && r.filter.source!=='all' && next.roomId===r.filter.roomId)next.roomId=null;
      display(next);
    }
    form.onsubmit=event=>{event.preventDefault();apply();};
    form.onchange=event=>{if(event.target.tagName==='SELECT')apply();};
    host.onclick=event=>{
      state.scroll=window.scrollY;
      if(event.target.closest('dialog'))return;
      const d=event.target.closest('button')?.dataset;if(!d)return;
      if(d.metric)details(host,r,api,d.metric,d.filter);
      if(d.go)api.go(d.go,d.sku?{sku:d.sku}:d.tab?{tab:d.tab}:d.filter?{filter:d.filter}:{});
      if(d.fin)api.go('finance',{tab:d.fin});
      if(d.period)apply(d.period);
      if(d.source)display({...r.filter,source:d.source,roomId:null});
      if(d.review!=null) {
        const item=r.review[Number(d.review)];
        if(item.view==='order')return api.go('order',{id:item.orderId});
        api.go(item.view,item.view==='pay'?{tab:'review',orderId:item.orderId}:{tab:'ledger',key:item.key});
      }
    };
  }
  await display(resume?prior.params:api.params??{});
  if(resume&&root.isConnected)window.scrollTo(0,prior.scroll);
}
