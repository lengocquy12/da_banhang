import { RecentIds } from './channel.js';

const clock = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh', hourCycle: 'h23',
  hour: '2-digit', minute: '2-digit', second: '2-digit'
});
const number = new Intl.NumberFormat('vi-VN');
const list = document.querySelector('#chat-list');
const jump = document.querySelector('#new-comments');
const empty = document.querySelector('#empty');
const LIMIT = 500;
let seen, total, missing, unread, frame, batchSize;
const pending = [];

export function timeOf(value) {
  return value ? clock.format(new Date(value)) : '—';
}

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function row(chat) {
  const li = element('li');
  const name = chat.nickname || chat.username || 'Người xem';
  const avatar = element('span', Array.from(name)[0].toLocaleUpperCase('vi'), 'avatar');
  avatar.setAttribute('aria-hidden', 'true');
  if (chat.avatarUrl?.startsWith('https://')) {
    const img = new Image(38, 38);
    img.alt = '';
    img.referrerPolicy = 'no-referrer';
    img.addEventListener('error', () => img.remove(), { once: true });
    img.src = chat.avatarUrl;
    avatar.append(img);
  }
  const body = element('div', '', 'message');
  const meta = element('div', '', 'meta');
  if (chat.nickname || !chat.username) meta.append(element('strong', name));
  if (chat.username) meta.append(element(chat.nickname ? 'span' : 'strong', '@' + chat.username));
  const time = element('time', timeOf(chat.receivedAt));
  time.dateTime = chat.receivedAt;
  meta.append(time);
  const comment = element('p', chat.comment, 'comment');
  comment.dir = 'auto';
  body.append(meta, comment);
  li.append(avatar, body);
  return li;
}

function showTotals(last) {
  const count = number.format(total);
  const timestamp = last ? timeOf(last.receivedAt) : '--:--:--';
  document.querySelector('#count').textContent = count;
  document.querySelector('#last-time').textContent = timestamp;
  document.querySelector('#diagnostic-count').textContent = count;
  document.querySelector('#diagnostic-time').textContent = timestamp;
  document.querySelector('#missing-ids').textContent = number.format(missing);
}

function atEnd() {
  return list.scrollHeight - list.scrollTop - list.clientHeight < 16;
}

function clearUnread() {
  unread = 0;
  jump.hidden = true;
}

function goToEnd() {
  list.scrollTop = list.scrollHeight;
  clearUnread();
}

function flush() {
  const follow = atEnd();
  const top = list.scrollTop;
  const remove = Math.max(0, list.childElementCount + pending.length - LIMIT);
  // Đo một lần trước khi thay DOM để giữ vị trí khi bỏ những dòng có chiều cao khác nhau.
  const droppedHeight = remove && !follow
    ? (list.children[remove]?.offsetTop ?? list.scrollHeight) : 0;
  for (let i = 0; i < remove; i++) list.firstElementChild.remove();
  const lines = document.createDocumentFragment();
  for (const chat of pending) lines.append(row(chat));
  list.append(lines);
  empty.hidden = true;
  showTotals(pending.at(-1));
  if (follow) {
    goToEnd();
  } else {
    list.scrollTop = Math.max(0, top - droppedHeight);
    unread += batchSize;
    jump.querySelector('span').textContent = 'Có ' + number.format(unread) + ' bình luận mới';
    jump.hidden = false;
  }
  pending.length = batchSize = frame = 0;
}

export function receive(chat) {
  if (!seen.accept(chat)) return;
  if (!chat.messageId || !chat.roomId) missing++;
  total++;
  batchSize++;
  if (pending.length === LIMIT) pending.shift();
  pending.push(chat);
  // Gom cập nhật DOM trong cùng một khung hình, không chờ bộ đếm thời gian.
  if (!frame) frame = requestAnimationFrame(flush);
}

export function resetFeed() {
  cancelAnimationFrame(frame);
  seen = new RecentIds();
  total = missing = batchSize = frame = pending.length = 0;
  list.replaceChildren();
  empty.hidden = false;
  clearUnread();
  showTotals();
}

list.addEventListener('scroll', () => { if (atEnd()) clearUnread(); });
jump.addEventListener('click', goToEnd);
resetFeed();
