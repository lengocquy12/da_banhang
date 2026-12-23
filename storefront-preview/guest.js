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
export function bindGuest(shop,openSheet,memory) {
  const button=$('#track');
  button.hidden=false;
  button.onclick=()=>lookup(memory.load('receipt') || '');
  const historyToken=()=>location.hash.slice(1);
  const link=token=>shop.home+'#'+token;
  function lookup(token='') {
    openSheet('Tra cứu đơn của bạn',`
      <div class="body">
        <p>Dán liên kết hoặc mã tra cứu riêng nhận sau khi gửi đơn.</p>
        <label>Mã tra cứu<input id="order-token" spellcheck="false" maxlength="240" autocomplete="off"></label>
        <div id="order-result" role="status" aria-live="polite"></div>
        <p>Chỉ chia sẻ mã này với người nhận hàng.</p>
      </div>
      <div class="bottom"><button id="lookup" class="primary">Xem trạng thái</button></div>`);
    const input=$('#order-token'),result=$('#order-result'),check=$('#lookup');
    input.value=token;
    check.onclick=async()=>{
      check.disabled=true;
      result.textContent='Đang kiểm tra…';
      try {
        const value=input.value.trim();
        const response=await shop.status(value.startsWith(shop.home+'#')?value.split('#')[1]:value);
        result.textContent=response.code+' · '+response.state;
        result.className='success-line';
      } catch (error) {
        result.textContent=error.retry || error instanceof TypeError?'Chưa thể tra cứu. Vui lòng thử lại.':error.message;
        result.className='alert';
      } finally { check.disabled=false; }
    };
    if (token) check.click();
  }
  function launch() {
    const token=historyToken();
    if (!/^[a-zA-Z0-9_-]{43}$/.test(token)) return false;
    lookup(token);
    return true;
  }
  window.addEventListener('hashchange',()=>{
    if (!$('dialog').open) launch();
  });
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
