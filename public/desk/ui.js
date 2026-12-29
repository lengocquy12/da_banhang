export const esc=s=>String(s??'').replace(/[&<>"']/g,t=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[t]);
const paths={
  sales:'M4 8h16l-1 13H5zM9 9V6a3 3 0 0 1 6 0v3M9 14h6m-3-3v6',
  manual:'M14 4l6 6m-12 9-5 1 1-5L16 3a2 2 0 0 1 3 0l2 2a2 2 0 0 1 0 3z',
  settings:'M3 6h6m4 0h8M3 12h12m4 0h2M3 18h2m4 0h12M13 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0M19 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0M9 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  shift:'M2 16h20M5 16a7 7 0 0114 0M12 3v3m-9 2 2 2m16-2-2 2M6 20h12',
  accounts:'M16 20v-1a5 5 0 00-5-5H7a5 5 0 00-5 5v1M13 7a4 4 0 11-8 0 4 4 0 018 0M17 4a4 4 0 010 7m2 4a5 5 0 013 5',
  operations:'M12 2l9 4v6c0 5-5 8-9 10-4-2-9-5-9-10V6zM8 12l3 3 5-6',
  report:'M3 3h7v8H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 15h7v6H3z',
  orders:'M6 4h12a2 2 0 012 2v13a2 2 0 01-2 2H6a2 2 0 01-2-2V6a2 2 0 012-2M9 3h6v3H9zM8 11h8m-8 5h5',
  stock:'m12 2 9 5v10l-9 5-9-5V7Zm-9 5 9 5 9-5m-9 5v10M7.5 4.5l9 5v4',
  finance:'M3 7h17v14H3zM3 7V5l14-3v5m4 5h-6v4h6z',
  pay:'M3 5h18v14H3zM3 10h18M7 15h4',
  live:'M15 5H4a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h11V5Zm0 5 6-4v12l-6-4',
  web:'M3 10l2-7h14l2 7M5 13v8h14v-8M9 10a3 3 0 11-6 0m12 0a3 3 0 11-6 0m12 0a3 3 0 11-6 0M10 21v-5h4v5',
  zalo:'M20 14a8 8 0 0 1-8 6c-1.6 0-3-.3-4.4-1L3 21l1-5a9 9 0 1 1 16-2m-12-4h8m-8 4h5',
  printer:'M6 9V3h12v6M6 17H3V9h18v8h-3M6 14h12v7H6zM17 11h1',
  demo:'m10 8 6 4-6 4zM22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
  menu:'M3 6h18M3 12h18M3 18h18',
  person:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM5 20a7 6 0 0 1 14 0',
  bag:'M4 7h16l1 14H3zM8 9V7a4 4 0 0 1 8 0v2',
  exit:'M11 4H4v16h7M10 12h11m-4-4 4 4-4 4',
  external:'M6 18 18 6M7 6h11v11',arrow:'M5 12h14m-6-6 6 6-6 6',
  add:'M5 12h14m-7-7v14',check:'m4 12 5 5L20 6',refresh:'M4 11a8 8 0 0 1 14-5l2 3M20 4v5h-5M20 13a8 8 0 0 1-14 5l-2-3M4 20v-5h5'
};
export const icon=k=>`<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="${paths[k]||paths.arrow}"/></svg>`;
export const date=v=>new Intl.DateTimeFormat('vi-VN',{month:'2-digit',day:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'Asia/Ho_Chi_Minh'}).format(new Date(v));
export function notice(el,msg) {
  const item=el.querySelector('.ds-error')||document.createElement('p');
  item.className='ds-error';item.role='alert';item.textContent=msg;
  el.prepend(item);
  item.scrollIntoView({block:'nearest'});
}
export function btn(label,fn,primary=false) {
  const b=document.createElement('button'); b.type='button';b.className='ds-btn'+(primary?' ds-primary':'');
  b.textContent=label;b.onclick=fn;
  return b;
}
// Giữ mã khi chưa có phản hồi, kể cả sau khi tải lại trang.
export async function send(api,group,op,data) {
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([api.room,api.actor,group,op,data])));
  const key='desk.write.'+Array.from(new Uint8Array(hash)).join('.');
  const requestId=sessionStorage.getItem(key)||crypto.randomUUID();
  sessionStorage.setItem(key,requestId);
  try {
    const result=await api.call(group,op,data,requestId);
    sessionStorage.removeItem(key);
    return result;
  } catch(e) {
    if(e.code && e.code!=='SERVER')sessionStorage.removeItem(key);
    throw e;
  }
}
