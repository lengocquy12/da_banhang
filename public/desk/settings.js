import {esc,icon,send} from './ui.js';

const tools=[
  ['policy','Cọc và thanh toán','Mức cọc mỗi đơn và tài khoản nhận','pay'],
  ['web','Cửa hàng','Tên shop, sản phẩm đăng bán và chính sách'],
  ['printer','Máy in bill','Khổ giấy, in thử và lệnh in'],
  ['stock','Hạn giữ hàng','Thời gian dành hàng cho khách','stock',{tab:'settings'}],
  ['accounts','Tài khoản','Đổi mật khẩu và quản lý phiên'],
  ['operations','Vận hành','Chẩn đoán kết nối, sao lưu và phục hồi']
];
const trialTools=[
  ['pay','Mô phỏng thanh toán','Thử giao dịch và kiểm tra webhook bằng dữ liệu giả','demo',{tab:'qr'}],
  ['demo','Thực hành','Thử chốt đơn và kiểm kê đầu kỳ']
];
const drafts=new Map();

function index(root,api) {
  const entries=tools.filter(([k])=>!api.practice||!['accounts','operations'].includes(k));
  if(api.acceptance||api.practice)entries.push(...trialTools.slice(0,api.practice?2:1));
  root.innerHTML=`<section class="ds-settings">${entries.map(([key,title,description,pic],i)=>
    `<button type="button" data-target="${key}" aria-label="${title}" class="ds-card">
      ${icon(pic||key)}<span><b>${title}</b><small>${description}</small></span>${icon('arrow')}</button>`).join('')}</section>`;
  for(const [i,button] of [...root.querySelectorAll('button')].entries()){
    button.onclick=()=>api.go(entries[i][0],entries[i][4]);
  }
}

async function policy(root,api,saved=false){
  const p=await api.call('orders','policy');
  const trial=api.practice||api.acceptance;
  const key=JSON.stringify([api.shop,api.room,api.actor]),draft=drafts.get(key);
  const v=draft?.revision===p.revision?draft:p;
  const modes=trial?[['practice','Mô phỏng · Không chuyển tiền thật']]:
    [['local','Chuyển khoản tại shop'],['payos','payOS · Tự đối chiếu']];
  root.innerHTML=`<div class="ds-settings">
    <section class="ds-card">
      <h2>${p.configured?'Mức cọc mỗi đơn':'Thiết lập mức cọc'}</h2>
      <p>Áp dụng cho các đơn giữ hàng sau khi lưu. Đơn đã chốt giữ nguyên mức cọc cũ.</p>
      <form class="ds-form ds-policy" autocomplete="off">
        <label>Mức cọc cố định (đ)<input type="number" name="amount" min="1" max="100000000" step="1" inputmode="numeric" required
          value="${esc(v.amount||'')}"></label>
        <label>Kênh nhận cọc<select name="mode">${modes.map(([mode,label])=>
          `<option value="${mode}" ${v.mode===mode?'selected':''}>${label}</option>`).join('')}</select></label>
        <div class="ds-policy-local ds-stack">
          <label>Mã ngân hàng (BIN)<input name="bank" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required value="${esc(v.bank)}"></label>
          <label>Số tài khoản<input name="accountNumber" inputmode="numeric" pattern="[0-9]{6,19}" maxlength="19" required value="${esc(v.accountNumber)}"></label>
          <label>Tên tài khoản nhận<input name="account" maxlength="80" required value="${esc(v.account)}"></label>
          <small>So báo có với mã giao dịch và thời điểm thực nhận tại đơn. Mã đã lưu trên điện thoại khách có thể vẫn chuyển được tiền.</small>
        </div>
        <p data-payos>Kiểm tra kết nối payOS trong phần Vận hành. Chỉ cấu hình khóa tại máy chủ.</p>
        ${trial?'':'<label class="ds-check"><input type="checkbox" name="verified" required>Đã kiểm tra đúng ngân hàng và tài khoản nhận của shop</label>'}
        <label class="ds-check"><input type="checkbox" name="enabled" ${v.enabled?'checked':''}>Tự động tạo yêu cầu cọc cho đơn mới</label>
        <small>Tắt để dừng cấp mã mới. Yêu cầu đã cấp vẫn cần đối chiếu.</small>
        <p role="status" class="ds-notice" ${saved||draft?'':'hidden'}>${saved?'Đã lưu chính sách.':draft===v?'Đã giữ nháp trong tab này.':'Cấu hình đã đổi. Kiểm tra bản mới trước khi chỉnh sửa.'}</p>
        <div class="ds-row ds-dock"><button class="ds-btn ds-primary">Lưu chính sách</button>
          <button type="button" class="ds-btn" data-close>Về cài đặt</button></div>
      </form>
    </section>
    <aside class="ds-card">
      <h2>Đang áp dụng</h2>
      <p><strong>${p.configured?api.money(p.amount):'Chưa thiết lập'}</strong>
        · ${p.ready?'Sẵn sàng':p.enabled?'Cần kiểm tra':'Đang tắt'}</p>
      <p>${esc([p.bank,p.account,p.accountNumber].filter(Boolean).join(' · '))}</p>
      <p class="ds-muted">${esc(p.reason)}</p>
      <h3>Xem trước</h3>
      <label class="ds-form">Tiền hàng mẫu (đ)<input type="number" min="1" step="1" value="240000" inputmode="numeric"></label>
      <div class="ds-totals" aria-live="polite"></div>
      <p class="ds-muted">Mỗi đơn cọc một lần, tối đa bằng tiền hàng. Hãng thu phần còn lại khi giao.</p>
    </aside>
  </div>`;
  const form=root.querySelector('form'),f=form.elements,example=root.querySelector('aside input');
  function preview() {
    const amount=f.amount.valueAsNumber,total=example.valueAsNumber;
    const valid=[amount,total].every(n=>Number.isSafeInteger(n)&&n>0);
    root.querySelector('.ds-totals').innerHTML=!valid?'Nhập số tiền nguyên dương để xem trước.':
      `<span>Cọc<b>${api.money(Math.min(total,amount))}</b></span><span>COD dự kiến<b>${api.money(Math.max(0,total-amount))}</b></span>`;
    root.querySelector('[data-payos]').hidden=f.mode.value!=='payos';
    const local=root.querySelector('.ds-policy-local');
    local.hidden=f.mode.value!=='local';
    local.querySelectorAll('input').forEach(el=>el.disabled=local.hidden);
  }
  const values=()=>({revision:p.revision,amount:f.amount.valueAsNumber,enabled:f.enabled.checked,mode:f.mode.value,
    ...(f.mode.value==='local'?{account:f.account.value.trim(),accountNumber:f.accountNumber.value.trim(),bank:f.bank.value.trim()}:{} )});
  preview();
  example.oninput=preview;
  form.oninput=e=>{
    if(f.verified&&['account','accountNumber','bank','mode'].includes(e.target.name))f.verified.checked=false;
    preview();
    drafts.set(key,values());
    root.querySelector('[role=status]').hidden=true;
  };
  form.querySelector('[data-close]').onclick=()=>api.go('settings');
  form.onsubmit=async event=>{
    event.preventDefault();
    if(form.inert)return;
    form.inert=true;
    try {
      await send(api,'orders','savePolicy',{...values(),verified:!!f.verified?.checked});
      drafts.delete(key);
      if(root.isConnected)await policy(root,api,true);
    } catch(error) {
      const note=form.querySelector('[role=status]');
      note.hidden=false;
      note.className='ds-error';
      note.textContent=error.message;
      if(error.code==='STALE')note.append(' · ','Mở lại Cọc và thanh toán để xem phiên bản mới.');
    } finally {form.inert=false;}
  };
}
export const render=(root,api)=>api.view==='policy'?policy(root,api):index(root,api);
