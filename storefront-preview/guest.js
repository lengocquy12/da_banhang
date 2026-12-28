// Keep only this tab's draft while the tab is open. Remove contact details once acknowledged.
export function session(home) {
  const get=k=>'shop:'+home+':'+k;
  return {
    load(key) {
      try { return JSON.parse(sessionStorage.getItem(get(key))); } catch { return null; }
    },
    set(key,value) {
      try {
        if (value) sessionStorage.setItem(get(key),JSON.stringify(value));
        else sessionStorage.removeItem(get(key));
      } catch { /* This tab still retains an in-memory retry if storage is blocked. */ }
    }
  };
}
const $=selector=>document.querySelector(selector);
const validLink=value=>typeof value==='string' && /^(?:pay=)?[a-zA-Z0-9_-]{43}$/.test(value);

// Read the fragment locally before loading the catalog. Keep reloads in this tab working
// without putting the capability into a request, Referer or copied address bar URL.
export function privateLink(memory) {
  const value=location.hash.slice(1);
  if (!value) return history.state?.privateLookup?memory.load('lookup'):null;
  const token=validLink(value)?value:null;
  memory.set('lookup',token);
  history.replaceState(token?{privateLookup:true}:null,'',location.pathname+location.search);
  return token;
}

function paymentBox(container,payment,refresh) {
  container.replaceChildren();
  if (!payment) return;
  const {state,simulation,image,amount,expiresAt,checkout}=payment;
  const add=(tag,value)=>{
    const el=document.createElement(tag);
    el.textContent=value;
    container.append(el);
    return el;
  };
  if (state==='paid') return add('b','Shop đã nhận tiền. Cảm ơn bạn!');
  if (state==='review') return add('b','Shop đang đối chiếu khoản thanh toán. Không chuyển thêm tiền.');
  if (state!=='pending' || !(Date.parse(expiresAt)>Date.now())) {
    return add('b','Yêu cầu thanh toán hết hiệu lực. Nếu đã chuyển tiền, đừng chuyển lại. Bấm “Xem trạng thái” hoặc liên hệ shop.');
  }
  add('span','Số tiền còn phải trả');
  add('strong',Number(amount).toLocaleString('vi-VN')+'đ');
  const time=new Date(expiresAt).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'});
  add('small','Dùng đến '+time+' (giờ Việt Nam)');
  if (simulation) add('b','QR mô phỏng · Không chuyển tiền thật');
  if (image?.startsWith('data:image/png;base64,')) {
    const img=add('img','');
    img.alt=simulation?'Mã QR mô phỏng':'Mã QR thanh toán';
    img.src=image;
  }
  if (!simulation && /^https:\/\/pay\.payos\.vn\//.test(checkout)) {
    const open=add('button','Mở payOS trên điện thoại');
    open.className='primary';
    open.type='button';
    // Recheck after any change to the deposit, stock hold, amount or order.
    open.onclick=()=>refresh(payment);
  }
  add('small','Nếu đã chuyển, hãy xem lại trạng thái trước khi làm tiếp.');
}

export function bindGuest(shop,openSheet,memory) {
  const button=$('#track');
  button.hidden=false;
  button.onclick=()=>lookup(memory.load('receipt') || '');
  const link=token=>shop.home+'#'+token;
  const dialog=$('dialog');
  let timer;
  const forget=()=>{
    clearTimeout(timer);
    if (history.state?.privateLookup) {
      memory.set('lookup',null);
      history.replaceState(null,'',location.pathname+location.search);
    }
  };
  dialog.addEventListener('close',forget);
  function lookup(token='') {
    const direct=token.startsWith('pay=');
    openSheet(direct?'Thanh toán đơn hàng':'Tra cứu đơn của bạn',`
      <div class="body">
        <div ${direct?'hidden':''}>
          <p>Dán liên kết hoặc mã tra cứu riêng nhận sau khi gửi đơn.</p>
          <label>Mã tra cứu<input id="order-token" type="password" spellcheck="false" maxlength="420" autocomplete="off"></label>
        </div>
        <div id="order-result" role="status" aria-live="polite"></div>
        <div class="payment-box" aria-live="polite"></div>
        <p>Chỉ chia sẻ liên kết này với người nhận hàng.</p>
      </div>
      <div class="bottom"><button id="lookup" class="primary">Xem trạng thái</button></div>`);
    const input=$('#order-token'),result=$('#order-result'),check=$('#lookup');
    const box=$('.payment-box');
    input.value=token;
    input.oninput=()=>{
      clearTimeout(timer);
      result.textContent='';
      box.replaceChildren();
    };
    const active=()=>dialog.open && check.isConnected;
    const refresh=async prior=>{
      if (check.disabled || !active()) return;
      clearTimeout(timer);
      check.disabled=true;
      input.disabled=true;
      result.className='';
      result.textContent='Đang kiểm tra…';
      box.replaceChildren();
      try {
        const text=input.value.trim();
        const value=text.startsWith(shop.home+'#')?text.split('#')[1]:text;
        if (!validLink(value)) throw new Error('Vui lòng kiểm tra lại mã hoặc liên kết của cửa hàng.');
        const paymentOnly=value.startsWith('pay=');
        const response=paymentOnly?{payment:await shop.payment(value.slice(4))}:await shop.status(value);
        if (!active()) return;
        const {payment}=response;
        if (prior && payment?.state==='pending' && !payment.simulation && prior.checkout===payment.checkout &&
            prior.amount===payment.amount && Date.parse(payment.expiresAt)>Date.now()) {
          location.assign(payment.checkout);
          return;
        }
        result.textContent=paymentOnly?'':response.code+' · '+response.state;
        if (!paymentOnly) result.className='success-line';
        paymentBox(box,payment,refresh);
        // Nhập tay có thể khóa QR trước khi webhook đến. Tiếp tục đọc trạng thái
        // đến hạn gốc, kể cả khi mã đã ẩn. Chỉ thao tác của khách mới mở payOS.
        const remaining=Date.parse(payment?.expiresAt)-Date.now();
        if (remaining>0 && ['pending','review','invalid'].includes(payment?.state)) {
          const delay=Math.min(15000,Math.max(1000,remaining));
          timer=setTimeout(()=>refresh(),delay);
        }
      } catch (error) {
        result.textContent=error.retry || error instanceof TypeError?'Chưa thể tra cứu. Vui lòng thử lại.':error.message;
        result.className='alert';
      } finally { input.disabled=check.disabled=false; }
    };
    check.onclick=()=>refresh();
    if (token) check.click();
  }
  function launch(token) {
    if (!validLink(token)) return false;
    lookup(token);
    return true;
  }
  window.addEventListener('hashchange',()=>{
    const token=privateLink(memory);
    if (!dialog.open || !$('.close')?.disabled) launch(token);
  });
  window.addEventListener('pageshow',event=>{ if (event.persisted && dialog.open) $('#lookup')?.click(); });
  document.addEventListener('visibilitychange',()=>{if (!document.hidden && dialog.open && $('.payment-box')?.childElementCount) $('#lookup')?.click();});
  return {
    launch,
    confirmation(token) {
      memory.set('receipt',token);
      const input=$('#receipt-link');
      input.value=link(token);
      $('#copy-status').onclick=async event=>{
        input.select();
        const button=event.currentTarget;
        try { await navigator.clipboard.writeText(input.value); button.textContent='Đã sao chép'; }
        catch { button.textContent='Nhấn Ctrl+C để sao chép'; }
      };
      $('#current-status').onclick=()=>lookup(token);
    }
  };
}
