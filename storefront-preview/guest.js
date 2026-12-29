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

const money=n=>Number(n).toLocaleString('vi-VN')+'đ';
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
  const d=payment.deposit;
  if (payment.delivered) return add('b','Đã giao hàng. Cảm ơn bạn!');
  if (payment.shipped) return add('b','Đang giao hàng. Không chuyển thêm tiền.');
  if (d?.waived && d.ready) return add('b','Shop đã miễn cọc · Trả '+money(d.cod)+' khi nhận hàng');
  if (state==='creating') return add('b','Đang chuẩn bị mã. Vui lòng không gửi lại đơn.');
  if (state==='paid') return add('b',!d?'Shop đã nhận tiền. Cảm ơn bạn!':d.cod?
    (d.received>d.target?'Đã nhận trước ':'Đã nhận cọc ')+money(d.received)+' · Trả '+money(d.cod)+' khi nhận hàng':'Đã thanh toán đủ · '+money(d.received));
  if (state==='review') return add('b','Shop đang kiểm tra khoản chuyển. Vui lòng không chuyển thêm.');
  if (state!=='pending' || !(Date.parse(expiresAt)>Date.now())) {
    return add('b','Yêu cầu thanh toán hết hiệu lực. Nếu đã chuyển tiền, đừng chuyển lại. Bấm “Xem trạng thái” hoặc liên hệ shop.');
  }
  add('span',d?.cod?'Cọc giữ hàng':'Số tiền còn phải trả');
  add('strong',Number(amount).toLocaleString('vi-VN')+'đ');
  const time=new Date(expiresAt).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'});
  add('small','Dùng đến '+time+' (giờ Việt Nam)');
  if (simulation) add('b','QR mô phỏng · Không chuyển tiền thật');
  if(d)add('b',d.cod?'Trả '+money(d.cod)+' khi nhận hàng':'Không cần trả thêm khi nhận hàng');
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
  if(d && !simulation && payment.accountNumber && payment.description){
    add('small',[payment.account,payment.bank,payment.accountNumber].filter(Boolean).join(' · '));
    add('b','Nội dung '+payment.description);
    for(const [caption,value] of [['Sao chép số tài khoản',payment.accountNumber],['Sao chép nội dung',payment.description]]) {
      const copy=add('button',caption);
      copy.type='button';
      copy.onclick=async()=>{
        try {await navigator.clipboard.writeText(value);copy.textContent='Đã sao chép';}
        catch {copy.textContent='Sao chép thủ công từ thông tin trên';}
      };
    }
    if(payment.notice)add('small',payment.notice);
  }
  add('small','Nếu đã chuyển, hãy xem lại trạng thái trước khi làm tiếp.');
}

export function bindGuest(shop,openSheet,memory) {
  const button=$('#track');
  button.hidden=false;
  button.onclick=()=>lookup(memory.load('receipt') || '');
  const link=token=>shop.home+'#'+token;
  const dialog=$('dialog');
  let timer,reopen;
  const forget=()=>{
    clearTimeout(timer);
    reopen=null;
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
    observe(token,$('#order-token'),$('#lookup'));
  }
  function observe(token,input,check) {
    clearTimeout(timer);
    const result=$('#order-result');
    const box=$('.payment-box');
    input.value=token;
    input.oninput=()=>{
      clearTimeout(timer);
      result.textContent='';
      box.replaceChildren();
    };
    const active=()=>dialog.open && check.isConnected;
    let previous='',until=Date.now()+16*60000,attempts=0;
    const refresh=async (prior,background=false)=>{
      if (check.disabled || !active()) return;
      clearTimeout(timer);
      check.disabled=true;
      input.disabled=true;
      if(!background){result.className='';result.textContent='Đang kiểm tra…';box.replaceChildren();previous='';}
      try {
        const text=input.value.trim();
        const value=text.startsWith(shop.home+'#')?text.split('#')[1]:text;
        if (!validLink(value)) throw new Error('Vui lòng kiểm tra lại mã hoặc liên kết của cửa hàng.');
        const paymentOnly=value.startsWith('pay=');
        const response=paymentOnly?{payment:await shop.payment(value.slice(4))}:await shop.status(value);
        if (!active()) return;
        const {payment}=response;
        if (prior && payment?.state==='pending' && !payment.simulation && prior.checkout===payment.checkout &&
            prior.amount===payment.amount && prior.expiresAt===payment.expiresAt && Date.parse(payment.expiresAt)>Date.now() &&
            /^https:\/\/pay\.payos\.vn\/[a-zA-Z0-9/_-]+$/.test(payment.checkout)) {
          location.assign(payment.checkout);
          return;
        }
        result.textContent=paymentOnly?'':response.code+' · '+response.state;
        if (!paymentOnly) result.className='success-line';
        const current=JSON.stringify(response);
        const remaining=Date.parse(payment?.expiresAt)-Date.now();
        const state=payment?.state,d=payment?.deposit;
        if(previous!==current || state==='pending' && remaining<=0)paymentBox(box,payment,refresh);
        // Hết hạn QR không kết thúc đối chiếu. Theo dõi tiếp khi chủ shop giữ thêm
        // hoặc ghi khoản trả trước mới. Liên kết QR chỉ tra đúng mã gốc.
        const follow=d && (state==='review' || state==='paid' && d.cod>0 || state==='pending' ||
          !paymentOnly && state==='invalid' && d.received>0 && d.missing>0);
        const waiting=state==='creating' || remaining>0 && ['pending','review','invalid'].includes(state);
        if(previous && previous!==current && follow)until=Date.now()+16*60000;
        previous=current;
        if ((waiting||follow) && !d?.waived && !payment?.shipped && Date.now()<until) {
          const delay=follow && (state!=='pending'||remaining<=0)?5000:
            Math.min(d?(attempts++<10?1500:5000):15000,Math.max(750,remaining||1000));
          timer=setTimeout(()=>refresh(null,true),delay);
        }
      } catch (error) {
        previous='';
        box.replaceChildren();
        result.textContent=error.retry || error instanceof TypeError?'Chưa thể tra cứu. Vui lòng thử lại.':error.message;
        result.className='alert';
        if(active() && error.retry!==false && Date.now()<until && validLink(input.value))timer=setTimeout(()=>refresh(null,true),8000);
      } finally { input.disabled=check.disabled=false; }
    };
    reopen=()=>{until=Date.now()+16*60000;refresh();};
    check.onclick=reopen;
    if (token) refresh();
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
  window.addEventListener('pageshow',event=>{ if (event.persisted && dialog.open) reopen?.(); });
  document.addEventListener('visibilitychange',()=>{if (!document.hidden && dialog.open && $('.payment-box')?.childElementCount) reopen?.();});
  return {
    launch,
    confirmation(token,automatic) {
      memory.set('receipt',token);
      const input=$('#receipt-link');
      input.value=link(token);
      $('#copy-status').onclick=async event=>{
        input.select();
        const button=event.currentTarget;
        try { await navigator.clipboard.writeText(input.value); button.textContent='Đã sao chép'; }
        catch { button.textContent='Nhấn Ctrl+C để sao chép'; }
      };
      if(automatic){
        memory.set('lookup',token);
        observe(token,{value:token},$('#current-status'));
      }else $('#current-status').onclick=()=>lookup(token);
    }
  };
}
