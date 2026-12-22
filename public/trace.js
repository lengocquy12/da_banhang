const toggle = document.querySelector('#trace-enabled');
const logs = document.querySelector('#trace-log');
export function counts(fields) {
  for (const [key, n] of Object.entries(fields)) {
    const out = document.getElementById('trace-' + key);
    if (out) out.textContent = String(n);
  }
}
export function clearTrace() {
  for (const el of document.querySelectorAll('#trace dd')) el.textContent = '0';
  logs.replaceChildren();
}
export function trace(record, result = record.result) {
  if (record.stats) counts(record.stats);
  if (!toggle.checked || !record.receivedAt) return;
  const when = new Date(Date.parse(record.receivedAt) + 7 * 3600000).toISOString().slice(11,23);
  const line = document.createElement('p');
  line.textContent = [when, record.ref, 'P…' + (record.room || record.roomId?.slice(-5) || '—'),
    (record.weak ?? !record.messageId) ? 'ID yếu' : 'Có ID', result].join(' · ');
  logs.prepend(line);
  if (logs.childElementCount > 16) logs.lastChild.remove();
}
export function track(socket) {
  toggle.onchange = () => {
    logs.replaceChildren();
    document.querySelector('#trace').hidden = !toggle.checked;
    document.body.classList.toggle('tracking', toggle.checked);
    socket.emit('live:tracking', toggle.checked);
  };
  socket.on('connect', () => { if (toggle.checked) socket.emit('live:tracking', true); });
}
