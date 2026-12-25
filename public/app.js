import { io } from '/socket-client.js';
import { normalizeChannel } from './channel.js';
import { receive, resetFeed, timeOf } from './feed.js';
import { trace, track } from './trace.js';
import { orderPanel } from './orders.js';
import { archivePanel } from './archive.js';
import { management } from './management.js';

const $ = selector => document.querySelector(selector);
const input = $('#username');
const submit = $('#submit');
const diagnostics = $('#diagnostics');
const room = new URLSearchParams(location.search).get('phien') || '101';
const desk=location.pathname==='/live';
const socket = io({ transports: ['websocket'], autoConnect: false, auth: {room} });
let acceptance=false;
const manager = management(socket,()=>!wantLive || training || activeMode==='sale');
const orders = orderPanel(socket,manager.open);
const archive = archivePanel(socket,manager.open);
if(desk) {
  const options=new URLSearchParams(location.search);
  const back=document.createElement('a');
  back.className='small desk-return';
  back.href='/#orders';
  back.textContent='← Quản lý shop';
  $('.brand h1').replaceWith(back);
  socket.once('manager:access',data=>{
    if(!data.token)return;
    if(data.deskRoom)back.href='/?phien='+encodeURIComponent(data.deskRoom)+'#orders';
    if(options.get('show')==='stock')$('#stock-open')?.click();
    if(options.get('show')==='orders')manager.open(options.get('scope'),options.get('customer'));
    if(options.get('show')==='printer')manager.printer();
  });
  socket.on('connect_error',e=>{
    if(!socket.active || e.message==='Cần quyền chủ shop.')location.replace('/');
  });
  socket.on('disconnect',reason=>{
    if(reason==='io server disconnect'){manager.clear();orders.clear();location.replace('/');}
  });
}
track(socket);
let training = false;
let activeMode = 'view';
let refused = false;
const gapWarning = 'Có thể thiếu bình luận trong lúc gián đoạn.';
const errors = {
  INVALID_ID: 'TikTok ID không hợp lệ', NOT_FOUND: 'Không tìm thấy kênh', OFFLINE: 'Kênh chưa LIVE',
  RATE_LIMIT: 'Đã đạt giới hạn', ACCESS_DENIED: 'Truy cập bị từ chối', SIGN_ACCESS: 'Dịch vụ ký từ chối',
  SIGN_SERVICE: 'Lỗi dịch vụ ký', NETWORK: 'Mất kết nối LIVE', TIMEOUT: 'Kết nối quá hạn',
  UNKNOWN: 'Không xác định được trạng thái LIVE'
};
const phases = {
  idle: 'Chưa kết nối LIVE', connecting: 'Đang kết nối LIVE', connected: 'Đã kết nối LIVE',
  lost: 'Mất kết nối web', stopped: 'Đã ngắt LIVE', retrying: 'Chờ kết nối lại', ended: 'LIVE đã kết thúc'
};

// Chỉ 'channel' là kênh đã xác nhận. Nội dung ô nhập có thể khác trong lúc xem.
let channel = null;
let id = 0;
let wantLive = false;
let phase = 'idle';
let web = 'Đang kết nối';
let gap = false;
let issue;
let retryIn;
let roomId;
let connectedAt;
let retries = 0;
let resumedRetries = 0;

function inputError(text = '') {
  $('#input-error').hidden = !text;
  $('#input-error').textContent = text;
  input.setAttribute('aria-invalid', String(Boolean(text)));
}

function controls() {
  const candidate = normalizeChannel(input.value);
  const switching = channel && candidate !== channel && input.value.trim();
  const requested = $('#sale').checked ? 'sale' : 'view';
  const busy = wantLive && requested === activeMode && (candidate === channel || (!candidate && phase === 'connecting'));
  const again = phase === 'error' || phase === 'ended';
  const label = switching ? 'Chuyển kênh' : wantLive && requested !== activeMode ? 'Đổi chế độ' : again ? 'Thử lại' :
    phase === 'connecting' ? 'Đang kết nối' : 'Kết nối';
  $('#submit span').textContent = label;
  $('#submit path').setAttribute('d', switching
    ? 'M3 7h18l-4-4m4 14H3l4 4'
    : again ? 'M3 4v6h6M3 10a9 9 0 1 1 2 8'
    : 'M7 3v6m10-6v6M5 9h14v3a7 7 0 0 1-14 0zM12 19v3');
  submit.disabled = !socket.connected || Boolean(busy);
  $('#disconnect').disabled = !wantLive;
  $('#clear').hidden = acceptance || !input.value;
}

function render() {
  const label = training && phase === 'connected' ? 'Đang thực hành' : phase === 'error' ? errors[issue.code] : phases[phase];
  $('#live-status').textContent = label;
  $('#live-badge').dataset.phase = phase;
  $('#diagnostic-live').textContent = label;
  $('#channel').textContent = channel ? '@' + channel : '';
  $('#diagnostic-channel').textContent = channel ? '@' + channel : '—';
  $('#room-id').textContent = roomId || '—';
  $('#connected-at').textContent = timeOf(connectedAt);
  $('#retry-count').textContent = retries;
  $('#last-error').textContent = issue ? '[' + issue.code + '] ' + issue.message : '—';
  $('#web-status').textContent = web;
  $('#web-label').textContent = web + ' web';
  $('#web-indicator').dataset.up = String(socket.connected);

  const hints = [];
  if (refused) hints.push('Chỉ xem thử. Kênh, chủ kênh hoặc Room ID chưa khớp cấu hình bán hàng.');
  if (!socket.connected && web === 'Mất kết nối') hints.push('Mất kết nối web. Đang nối lại với máy chủ trên máy này.');
  if (phase === 'retrying') hints.push(issue.message + ' Tự thử lại sau ' + retryIn + ' giây.');
  if (phase === 'error') hints.push(issue.message + ' [' + issue.code + ']');
  if (gap && phase !== 'stopped') hints.push(gapWarning);
  $('#notice').hidden = !hints.length;
  $('#notice').dataset.error = String(phase === 'error');
  $('#notice').textContent = hints.join(' ');
  $('#practice-room').textContent = phase === 'connected' ? 'Phòng ' + roomId : label;
  for (const button of document.querySelectorAll('#practice-bar button:not(#fresh,#try-manage)')) button.disabled = !waitingForPractice();

  const waiting = phase === 'connected';
  $('#empty-title').textContent = waiting ? 'Đang chờ bình luận mới' : 'Chưa có bình luận';
  if (channel) {
    $('#empty-hint').textContent = waiting ? 'Bình luận của @' + channel + ' sẽ xuất hiện tại đây.' :
      phase === 'connecting' ? 'Đang kết nối với @' + channel + '…' :
      phase === 'retrying' || phase === 'lost' ? 'Đang chờ kết nối lại với @' + channel + '.' :
      'Kết nối lại hoặc nhập TikTok ID khác để xem bình luận.';
  }
  if (training) {
    $('#empty-title').textContent = 'Sẵn sàng thực hành';
    $('#empty-hint').textContent = 'Phát 7 tin để kiểm tra trùng hoặc phát mẫu A–D để thử chốt đơn.';
  }
  controls();
}

function waitingForPractice() { return training && phase === 'connected'; }

function start() {
  if (!training && activeMode!=='sale') manager.clear();
  if (!training) archive.enable(false);
  orders.pause();
  refused = false;
  id++;
  wantLive = true;
  phase = 'connecting';
  render();
  socket.emit('live:start', { id, username: channel, mode: activeMode });
}

$('#connect-form').addEventListener('submit', event => {
  event.preventDefault();
  if (submit.disabled || !socket.connected) return;
  const candidate = normalizeChannel(input.value);
  if (!candidate) {
    inputError(input.value.trim() ? 'TikTok ID không hợp lệ. Chỉ nhập tên sau dấu @, ví dụ ten_shop.' : 'Vui lòng nhập TikTok ID.');
    input.focus();
    return;
  }
  inputError();
  const mode = $('#sale').checked ? 'sale' : 'view';
  if (candidate !== channel || activeMode !== mode) {
    manager.clear();
    channel = candidate;
    activeMode = mode;
    resetFeed(channel);
    orders.clear();
    roomId = connectedAt = issue = undefined;
    gap = false;
  } else {
    gap = Boolean(connectedAt);
  }
  retries = resumedRetries = 0;
  input.value = candidate;
  start();
});

input.addEventListener('input', () => { inputError(); controls(); });
$('#sale').addEventListener('change', controls);
input.addEventListener('keydown', event => {
  if (event.key === 'Enter' && event.repeat) event.preventDefault();
});
$('#clear').addEventListener('click', () => {
  input.value = '';
  inputError();
  controls();
  input.focus();
});
$('#disconnect').addEventListener('click', () => {
  orders.pause();
  wantLive = false;
  phase = 'stopped';
  id++;
  if (socket.connected) socket.emit('live:stop');
  render();
});

socket.on('app:config', config => {
  $('#sale-switch').hidden = acceptance || !config.seller || config.practice;
  archive.enable(config.archive && (config.practice || !wantLive));
  if (!config.practice || training) return;
  training = true;
  channel = 'shop_tap';
  activeMode = 'practice';
  document.body.classList.add('training');
  $('.connection').hidden = true;
  $('#practice-bar').hidden = false;
  $('#mode-badge').textContent = 'THỰC HÀNH · Dữ liệu giả';
  for (const [selector,type] of [['#play-seven','replay'],['#play-unique','unique'],['#play-examples','examples'],['#play-review','review']]) {
    $(selector).onclick = () => socket.emit('practice:play', type);
  }
  $('#fresh').onclick = () => { location.search = '?phien=' + Date.now(); };
  $('#end-practice').onclick = () => {
    if (confirm('Kết thúc phiên thực hành ở tất cả các tab? Đơn đã lưu sẽ chuyển sang chế độ chỉ đọc.')) {
      socket.emit('practice:play','end');
    }
  };
  start();
});
socket.on('order:ended', ({scope}) => {
  if (!orders.finish(scope)) return;
  phase = 'ended';
  wantLive = false;
  socket.emit('live:stop');
  render();
});
socket.on('practice:reset', () => {
  if (training && wantLive) { resetFeed(channel); orders.resetSelection(); }
});
socket.on('live:trace', packet => { if (packet.id === id) trace(packet); });
socket.on('connect', () => {
  web = 'Đã kết nối';
  if (wantLive) {
    resumedRetries = retries + 1;
    retries = resumedRetries;
    start();
  } else render();
});

function webLost() {
  orders.pause();
  web = 'Mất kết nối';
  if (wantLive) {
    gap = true;
    phase = 'lost';
    issue = { code: 'WEB_DISCONNECTED', message: 'Trình duyệt mất kết nối với máy chủ cục bộ.' };
  }
  render();
}
socket.on('disconnect', webLost);
socket.on('connect_error', webLost);

socket.on('live:state', state => {
  if (!wantLive || state.id !== id) return;
  phase = state.phase;
  retries = resumedRetries + (state.retryCount || 0);
  if (state.issue) issue = state.issue;
  if (phase === 'connected') {
    if (roomId && state.roomId && roomId !== state.roomId) {
      resetFeed(channel);
      gap = false;
    }
    roomId = state.roomId;
    connectedAt = state.connectedAt;
    refused = state.refused;
    if (!training && !acceptance) $('#mode-badge').textContent = state.token ? 'Bán hàng' : 'Xem thử';
    if (state.token) orders.activate(state);
    else orders.clear();
  } else orders.pause();
  if (phase === 'retrying') {
    gap = true;
    retryIn = state.retryIn;
  }
  if (phase === 'ended' || phase === 'error') wantLive = false;
  render();
});
socket.on('live:chat', packet => {
  if (!wantLive || phase !== 'connected' || packet.id !== id) return;
  if (roomId && packet.chat.roomId && packet.chat.roomId !== roomId) return receive(packet.chat, true);
  if (!roomId && packet.chat.roomId) {
    roomId = packet.chat.roomId;
    $('#room-id').textContent = roomId;
  }
  receive(packet.chat);
});

document.addEventListener('click', event => {
  if (!diagnostics.contains(event.target)) diagnostics.open = false;
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && diagnostics.open) {
    diagnostics.open = false;
    $('summary').focus();
  }
});
async function enter() {
  if(!desk)return socket.connect();
  const device=localStorage.getItem('shop.device');
  try {
    const response=await fetch('/desk-api/session',{method:'POST',cache:'no-store',
      headers:{'content-type':'application/json',...(device?{'x-shop-device':device}:{})},body:JSON.stringify({room})});
    if(!response.ok || response.redirected)return location.replace('/');
    const session=await response.json();
    if(session.role!=='owner')return location.replace('/');
    socket.auth=session.practice?{room,device}:{room,csrf:session.csrf};
    if(session.practice)document.querySelector('.desk-return').href='/?phien='+encodeURIComponent(room)+'#orders';
    acceptance=session.acceptance===true;
    if(!session.practice && session.shop)input.value=session.shop;
    if(acceptance) {
      document.body.classList.add('acceptance');
      $('#mode-badge').textContent='Nghiệm thu · Dữ liệu giả';
      input.readOnly=true;
      $('#sale').checked=true;
      $('#username').title='Bấm Kết nối để nhận bình luận mẫu trong shop nghiệm thu.';
      $('#empty-hint').textContent='Bấm Kết nối để nhận bình luận mẫu.';
    }
    socket.connect();
  } catch {inputError('Không đọc được phiên đăng nhập. Kiểm tra kết nối và tải lại trang.');}
}
window.addEventListener('pagehide', () => socket.disconnect());
window.addEventListener('pageshow', event => { if (event.persisted) enter(); });
enter();
