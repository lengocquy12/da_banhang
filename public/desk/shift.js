import {date,esc,icon} from './ui.js';

const channels={web:'Website',tiktok_live:'TikTok LIVE',zalo:'Zalo',manual:'Nhập tay'};
const code=id=>'DH'+String(id).padStart(6,'0');
const clock=()=>new Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',hour:'2-digit',minute:'2-digit',second:'2-digit'}).format(new Date());
export const connection='<div class="shift-sync" aria-live="polite"><span>Đang đọc dữ liệu…</span><button class="ds-btn" type="button" id="ds-reload">'+icon('refresh')+' Làm mới</button></div>';

// Chỉ một lần đọc đang chạy, dừng khi chuyển trang. Không thay DOM của biểu mẫu.
export function monitor(root,read,delay=5000) {
  const bar=root.querySelector('.shift-sync'),status=bar.querySelector('span'),button=bar.querySelector('button');
  let timer,busy=false;
  const abort=new AbortController();
  const offline=()=>{
    bar.classList.add('offline');
    status.textContent='Mất kết nối. Giữ nguyên nội dung đã nhập, chờ nối lại.';
  };
  const load=async(manual=false)=>{
    clearTimeout(timer);
    if(!root.isConnected)return abort.abort();
    if(busy)return;
    if(!document.hidden || manual) {
      button.disabled=busy=true;
      try {
        const note=await read(manual);
        bar.classList.remove('offline');
        status.textContent=(note?note+' · ':'')+'Cập nhật '+clock();
      } catch(e) {
        bar.classList.add('offline');
        status.textContent=(e.message||'Chưa cập nhật được.')+' Đang thử lại.';
      } finally {button.disabled=busy=false;}
    }
    timer=setTimeout(load,delay);
  };
  button.onclick=()=>load(true);
  root.addEventListener('refresh',()=>load(true),{signal:abort.signal});
  window.addEventListener('offline',offline,{signal:abort.signal});
  window.addEventListener('online',()=>load(true),{signal:abort.signal});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)load();},{signal:abort.signal});
  return load(true);
}

const groups={
  draft:['Chờ xác nhận','orders','Tất cả các kênh','Đã xử lý hết đơn chờ. Đơn mới sẽ hiện ở đây.'],
  deposit:['Chờ cọc','pay','Đã giữ hàng','Không có đơn đang chờ khách đặt cọc.'],
  packing:['Cần soạn','bag','Kiểm tra từng món','Không có đơn cần soạn hàng.'],
  ready:['Sẵn sàng giao','check','Đã giữ hàng','Chưa có đơn đã soạn xong để bàn giao.'],
  review:['Cần đối chiếu','operations','Xử lý sự cố','Không có đơn cần đối chiếu.']
};
const countOf=(counts,key)=>counts[key==='draft'?'waiting':key]??0;
const metric=(key,label,value,kind,note,attention=false)=>`
  <button type="button" class="shift-metric${attention&&value?' attention':''}" data-filter="${key}" aria-controls="shift-work">
    <span>${icon(kind)}${label}</span><b>${value}</b>
    <small>${note}${Object.hasOwn(groups,key)?'':icon('arrow')}</small>
  </button>`;
const line=(label,value,available)=>`<div class="shift-connection"><span>${label}</span><strong data-on="${!!available}">${esc(value)}</strong></div>`;
export async function render(root,api) {
  const owner=api.role==='owner';
  root.innerHTML=`<div class="ds-stack shift">
    <div class="ds-row ds-between"><div class="ds-row">
      <button class="ds-btn ds-primary" data-target="sales">${icon('add')} Tạo đơn nhanh</button>
      ${owner?`<button class="ds-btn" data-target="live">${icon('live')} TikTok LIVE</button>`:''}
    </div>${connection}</div>
    <div data-setup hidden></div>
    <div class="shift-grid" role="group" aria-label="Lọc đơn trên Tổng quan"><p class="ds-muted">Đang tải công việc…</p></div>
    <div class="shift-main">
      <div class="ds-stack"><section id="shift-work" class="ds-card shift-work" aria-labelledby="shift-title"></section>
        <div class="ds-card" data-expired hidden></div>
        <div class="shift-more"></div></div>
      <section class="ds-card shift-health"></section>
    </div>
    ${owner?'<section class="ds-card shift-money"></section>':''}
  </div>`;
  const find=s=>root.querySelector(s);
  const panel=find('.shift-work');
  let snapshot,lastMoney=0;
  let selected=Object.hasOwn(groups,history.state?.shiftFilter)?history.state.shiftFilter:'draft';
  function work() {
    if(!snapshot)return;
    const {pending,recent,counts,low,print,stock}=snapshot;
    const group=groups[selected];
    const title=group?group[0]:selected==='low'?'Hàng sắp hết':'Lệnh in cần kiểm tra';
    const action=group?'orders':selected==='low'?'stock':'printer';
    let body='',summary='';
    if(group){
      const rows=selected==='draft'?pending:recent[selected];
      const count=countOf(counts,selected);
      summary=count>rows.length?`<small>${rows.length} đơn mới nhất trong ${count} đơn</small>`:'';
      body=rows.map(row=>`<div class="shift-row">
        <span class="shift-channel">${icon(row.source)}</span>
        <span><b>${esc(row.recipient||'Khách tạm')}</b><small>${channels[row.source]} · ${date(row.at)}</small></span>
        <span class="shift-code"><b>${row.id?code(row.id):'Nháp #'+row.number}</b><small>${row.items} món</small></span>
      </div>`).join('')||`<p class="ds-muted">${group[3]}</p>`;
    }
    if(selected==='low')body=low.map(v=>`<div class="shift-row"><span><b>${esc(v.name)}</b>
      <small>${esc([v.sku,v.color,v.size&&'Size '+v.size].filter(Boolean).join(' · '))}</small></span>
      <strong class="ds-tag ${v.available?'ds-draft':'ds-review'}">${v.available?'Còn '+v.available:'Hết hàng'}</strong></div>`).join('')||
      `<p class="ds-muted">${stock?'Chưa có mã đang bán nào còn từ 3 món trở xuống.':'Chưa chốt kiểm kê kho.'}</p>`;
    if(selected==='print')body=(print.length?'<p>Kiểm tra giấy và hàng đợi Windows trước khi quyết định in lại.</p>':'')+
      (print.map(row=>`<button class="shift-row" data-order="${row.id}">
        <span><b>${code(row.id)}</b><small>${date(row.at)}</small></span>
        <span class="ds-tag ds-review">${['unknown','sending'].includes(row.state)?'Chưa rõ kết quả':'Cần kiểm tra'}</span>${icon('arrow')}</button>`).join('')||
        '<p class="ds-muted">Không có bill nào cần kiểm tra.</p>');
    panel.innerHTML=`<div class="ds-row ds-between"><div aria-live="polite"><h2 id="shift-title">${title}</h2>${summary}</div>
      ${owner||action==='orders'?`<button class="ds-btn" data-target="${action}">${({orders:'Xem tất cả',stock:'Mở kho',printer:'Máy in bill'})[action]}</button>`:''}</div>
      ${body}${!group?'<button class="ds-btn" data-filter="draft">Về đơn chờ</button>':''}`;
    for(const b of root.querySelectorAll('.shift-metric'))b.setAttribute('aria-pressed',String(b.dataset.filter===selected));
  }
  function draw(data) {
    const {counts,connections:c,print,low,policy}=data;
    const expired=find('[data-expired]');
    expired.hidden=!data.expired?.length;
    if(!expired.hidden)expired.innerHTML='<h2>Cần đối chiếu · Hết hạn giữ</h2>'+data.expired.slice(0,3).map(r=>
      `<button class="shift-row" data-order="${r.id}"><span><b>${code(r.id)} · Đã nhận ${api.money(r.received)} · Thiếu ${api.money(r.missing)}</b>
       <small>Hết hạn ${date(r.holdEnd)} · Vẫn giữ ${r.items} sản phẩm</small></span>${icon('arrow')}</button>`).join('');
    const setup=find('[data-setup]');
    setup.hidden=(!policy.required&&!policy.configured)||policy.ready;
    if(!setup.hidden){
      setup.className='ds-notice ds-row ds-between';
      setup.innerHTML=`<span>${esc(policy.reason||'Cần thiết lập cọc. Vẫn có thể lưu đơn nháp.')}</span>
        ${owner?'<button class="ds-btn" data-target="policy">Thiết lập mức cọc</button>':''}`;
    }
    const grid=find('.shift-grid');
    if(!grid.querySelector('button')){
      grid.innerHTML=Object.entries(groups).map(([key,[label,kind,note]])=>metric(key,label,0,kind,note)).join('');
    }
    for(const b of grid.querySelectorAll('button')){
      const key=b.dataset.filter,count=countOf(counts,key);
      b.querySelector('b').textContent=count;
      b.classList.toggle('attention',key==='review'&&count>0);
    }
    find('.shift-more').innerHTML=[
      metric('low','Hàng sắp hết',low.length,'stock','Tối đa 3 món mỗi mã',true),
      metric('print','Kiểm tra in',print.length,'printer','Xem các bill cần xử lý',true)
    ].join('');
    find('.shift-health').innerHTML=`<h2>Kết nối tại shop</h2>
      ${line('Quản lý','Đang kết nối',true)}
      ${line('Cửa hàng',c.web?'Đang nhận đơn':'Tạm dừng',c.web)}
      ${line('TikTok LIVE',api.acceptance||api.practice?'Mô phỏng':c.live?'Đã cấu hình':'Chưa cấu hình',c.live||api.acceptance||api.practice)}
      ${line('Tự in',!c.printer?'Đang tắt':c.simulated?'Mô phỏng':c.printReady?'Đã bật':'Đã bật · Kiểm tra máy',c.printer&&(c.simulated||c.printReady))}
      ${owner?line('Cọc',!policy.configured?'Chưa thiết lập':!policy.ready?'Kiểm tra cài đặt':
        api.money(policy.amount)+(api.acceptance||api.practice?' · Mô phỏng':''),policy.ready):''}
      ${owner&&!api.practice?line('Sao lưu',c.backupAt?date(c.backupAt):'Chưa có',c.backupAt):''}`;
    work();
  }
  root.addEventListener('click',e=>{
    const b=e.target.closest('button');
    if(!b)return;
    const {filter,target,order}=b.dataset;
    if(target==='stock')return api.go('stock',{filter:'low'});
    if(target==='allStock')return api.go('stock');
    if(target==='ledger')return api.go('finance',{tab:'ledger'});
    if(target==='cod')return api.go('pay',{tab:'cod'});
    if(target==='debts')return api.go('finance',{tab:'debts'});
    if(target)return api.go(target,target==='orders'?{status:selected}:{});
    if(order)return api.go('order',{id:Number(order)});
    if(filter) {
      selected=filter;
      if(Object.hasOwn(groups,selected))history.replaceState({...history.state,shiftFilter:selected},'');
      work();
      const heading=panel.querySelector('.ds-row');
      const first=heading.nextElementSibling;
      (first&&first.getBoundingClientRect().bottom>innerHeight?first:heading).scrollIntoView({block:'nearest'});
    }
  });
  return monitor(root,async manual=>{
    const data=await api.call('orders','shift');
    if(!root.isConnected)return;
    const added=snapshot?data.counts.waiting-snapshot.counts.waiting:0;
    if(JSON.stringify(snapshot)!==JSON.stringify(data)) {
      snapshot=data;
      draw(data);
    }
    if(owner && (manual||Date.now()-lastMoney>30000)) {
      const box=find('.shift-money');
      try {
        const {opened,totals}=await api.call('finance','snapshot');
        box.innerHTML=`<div class="ds-row ds-between"><h2>Vốn của shop</h2>
          <div class="ds-row"><button class="ds-btn" data-target="report">Báo cáo</button>
          <button class="ds-btn" data-target="cod">Đối soát COD</button>${opened?'<button class="ds-btn" data-target="debts">Xem công nợ</button>':''}
          <button class="ds-btn" data-target="finance">${opened?'Xem sổ quỹ':'Kiểm kê đầu kỳ'}</button></div></div>
          ${opened?`<div class="ds-totals">
            <button data-target="ledger">Tiền mặt và ngân hàng<b>${api.money(totals.money)}</b></button>
            <button data-target="allStock">Vốn trong hàng<b>${api.money(totals.inventory)}</b></button>
            <button data-target="cod">COD chưa về<b>${api.money(totals.cod)}</b></button>
            <button data-target="debts">Khách còn nợ<b>${api.money(totals.customerDebt)}</b></button>
            <button data-target="debts">Nợ nhà cung cấp<b>${api.money(totals.supplierDebt)}</b></button>
            <button data-target="finance">Tài sản ròng<b>${api.money(totals.netAssets)}</b></button>
          </div><small>Đọc lúc ${clock()} · COD chờ về chưa được cộng vào tiền có thể dùng.</small>`:
            '<p class="ds-muted">Chốt kiểm kê để theo dõi dòng tiền và công nợ.</p>'}`;
        lastMoney=Date.now();
      } catch {
        box.textContent='Chưa đọc được sổ quỹ. Chọn Làm mới để thử lại.';
      }
    }
    return added>0?'Thêm '+added+' đơn chờ':'';
  });
}
