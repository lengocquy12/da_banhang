import {date,esc,icon,notice,send} from './ui.js';
const titles=['Kiểm kê đầu kỳ','Nhập 100 bộ','Bán và giao 2 bộ','Đối soát COD','Nhận lại cùng đợt','Chủ shop rút tiền'];
const hints=['Xác nhận có 10 triệu tiền mặt và kho trống.','Trả ngay 6 triệu từ quỹ tiền mặt.',
  'Đặt trên web, xác nhận, giữ kho, in thử tự động rồi giao. Hãng giữ 240.000đ.',
  'Hãng trừ phí 20.000đ. Ngân hàng nhận 220.000đ.','Gửi lại mã DS-01. Tiền chỉ được ghi một lần.',
  'Rút 20.000đ tiền mặt. Lợi nhuận giữ nguyên.'];
const labels={capital:'Vòng vốn 10 triệu',showcase:'Shop mẫu đa kênh',empty:'Shop trống'};
const columns=['Tiền thực có','Vốn hàng','COD phải thu','Tài sản ròng','Lãi tích lũy'];
export async function render(root,api) {
  const {runs,steps,expected}=await api.call('demo','history');
  const current=runs.find(r=>r.roomId===api.room);
  const demo=current?.label==='capital',next=steps.length;
  const active=demo && next<6;
  const name=current?labels[current.label]:'Thực hành chung';
  const fmt=api.money;
  root.innerHTML=`<div class="ds-stack">
  <section class="ds-card ds-intro">
    <div><span class="ds-kicker">THỰC HÀNH · ${esc(api.room)}</span><h2>${esc(name)}</h2>
      <p>${active?hints[next]:'Thử trọn một đơn web từ lúc nhập kho đến khi nhận tiền. Mỗi lần bắt đầu tạo một shop riêng và giữ lại các lần trước.'}</p></div>
    <div class="ds-row">
      ${active?`<button class="ds-btn ds-primary" id="next-step">${next+1}/6 · ${titles[next]} ${icon('arrow')}</button>`:''}
      ${!active||next>0?`<button class="ds-btn ${active?'':'ds-primary'}" data-new="capital">${icon('demo')} Thử một vòng vốn 10 triệu</button>`:''}
    </div>
  </section>
  <section class="ds-card">
    <div class="ds-row ds-between"><h2>Đối chiếu sáu bước</h2>
      <span class="ds-tag">${demo?steps.filter(s=>s.match).length:0}/6 khớp</span></div>
    <p class="ds-muted">Số dự kiến ở dòng dưới. Hãy hoàn tất bài trước khi ghi thêm giao dịch vào cùng shop.</p>
    <div class="ds-scroll"><table class="ds-table ds-demo-table">
    <thead><tr><th>Bước</th>${columns.map(k=>'<th>'+k+'</th>').join('')}</tr></thead><tbody>
    ${expected.map((row,i)=>{
      const actual=demo&&steps[i];
      return `<tr class="${i===next && demo?'ds-next':''}"><td>${i+1}. ${titles[i]}
        <small>${actual?actual.match?'Khớp':'Cần kiểm tra':demo&&i===next?'Sắp thực hiện':'Chưa chạy'}</small></td>
        ${row.map((v,j)=>`<td data-title="${columns[j]}" class="${actual&&String(v)!==actual.actual[j]?'ds-warn':''}">
          <b>${actual?fmt(actual.actual[j]):'—'}</b><small>${fmt(v)}</small></td>`).join('')}</tr>`;
    }).join('')}</tbody></table></div>
    <div class="ds-row ds-actions"><button class="ds-btn" data-go="report">Tổng quan</button><button class="ds-btn" data-go="finance">Xem sổ</button>
      ${steps[2]?`<button class="ds-btn" data-go="order">Mở ${esc(steps[2].code)}</button>`:''}
      <button class="ds-btn" data-go="pay">Đối soát COD</button></div>
    </section>
    <section class="ds-card">
      <div class="ds-row ds-between"><h2>Các shop thực hành</h2>
        <div class="ds-row">
          <button class="ds-btn" data-new="showcase">${icon('bag')} Tạo shop mẫu đa kênh</button>
          <button class="ds-btn" data-new="empty">${icon('add')} Tạo shop trống</button>
        </div></div>
      <p class="ds-muted">Shop trống dành cho kiểm kê theo số của bạn. Chỉ dùng dữ liệu giả. Đường dẫn cửa hàng dùng được trên máy này.</p>
      <div class="ds-list">${[...runs,{label:'default',roomId:'101'}].map(r=>`<a class="ds-list-row" href="/?phien=${esc(r.roomId)}#report">
        <span><b>${labels[r.label]||'Thực hành chung'}</b><small>${esc(r.roomId)} ${r.at?' · '+date(r.at):''}</small></span>
        ${r.roomId===api.room?'<span class="ds-tag">Đang chọn</span>':icon('arrow')}</a>`).join('')}</div>
    </section></div>`;
  root.onclick=async e=>{
    const b=e.target.closest('button');
    if(!b||b.disabled)return;
    if(b.dataset.go)return api.go(b.dataset.go,b.dataset.go==='order'?{id:steps[2].orderId}:{});
    b.disabled=true;
    try {
      if(b.dataset.new) {
        const {roomId}=b.dataset.new==='showcase'?await send(api,'demo','sample',{}):await send(api,'demo','new',{kind:b.dataset.new});
        location.assign('/?phien='+roomId+(b.dataset.new==='capital'?'#demo':'#report'));
      } else if(b.id==='next-step') {
        await send(api,'demo','step',{step:next+1});
        await api.refresh();
      }
    } catch(err) {notice(root,err.message);b.disabled=false;}
  };
}
