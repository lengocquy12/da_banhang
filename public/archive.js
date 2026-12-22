import { $, button, node, customerNo } from './ui.js';
import { money } from './rules.js';

const date = new Intl.DateTimeFormat('vi-VN',{ timeZone:'Asia/Ho_Chi_Minh',hourCycle:'h23',
  year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit' });
function summary(room) {
  const {customers,items} = room.totals;
  return [date.format(new Date(room.createdAt)),customers+' khách',items+' món',room.ended && 'Đã kết thúc'].filter(Boolean).join(' · ');
}

export function archivePanel(socket,manage) {
  const open = $('#archive-open');
  const dialog = $('#archive-dialog');
  const body = $('#archive-body');
  let serial = 0;
  function enable(allowed) {
    open.hidden = !allowed;
    if (!allowed) {
      serial++;
      dialog.close();
      body.replaceChildren();
    }
  }

  function list({rooms,channel}) {
    body.append(node('p','@'+channel+' · Giờ Việt Nam','archive-note'));
    if (!rooms.length) body.append(node('p','Chưa có phiên nào có đơn nháp.','placeholder'));
    for (const room of rooms) {
      const row = button('',()=>load(room.roomId),'archive-room');
      const label = node('div');
      label.append(node('strong','Phiên '+room.roomId),node('small',summary(room)));
      row.append(label,node('b',money(room.totals.value)));
      body.append(row);
    }
  }

  function detail({room,channel}) {
    body.append(button('‹ Tất cả phiên',()=>load(),'inline-action'));
    const head = node('div','','archive-total');
    head.append(node('h3','Phiên '+room.roomId),node('b',money(room.totals.value)));
    body.append(head,node('p','@'+channel+' · '+summary(room)+' · Giờ Việt Nam','archive-note'));
    if (!$('#manage-open').hidden) body.append(button('Quản lý đơn phiên này',()=>{
      dialog.close();
      manage(room.roomId);
    },'small accent'));
    for (const order of room.orders) {
      const card = node('article','','archive-card');
      const header = node('div','','archive-total');
      const label = [customerNo(order.number),order.nickname || 'Khách tạm',order.username && '@'+order.username];
      header.append(node('strong',label.filter(Boolean).join(' · ')),node('b',money(order.total)));
      card.append(header);
      for (const l of order.lines) {
        const row = node('div','','archive-line' + (l.active ? '' : ' removed'));
        const item = node('div');
        item.append(node('strong',l.name),node('small',(l.sku || 'Chưa gắn SKU') + ' · ' + l.quantity + ' × ' + money(l.price)));
        row.append(item,node('span',l.active ? money(l.quantity*l.price) : 'Đã bỏ'));
        card.append(row);
      }
      body.append(card);
    }
  }

  async function load(roomId) {
    const n = ++serial;
    body.replaceChildren(node('p','Đang tải phiên…','archive-note'));
    dialog.scrollTop = 0;
    let result;
    try { result = await socket.timeout(10000).emitWithAck('order:archive',roomId ? {roomId} : {}); }
    catch { result = {message:'Chưa nhận được phản hồi. Kiểm tra kết nối rồi thử lại.'}; }
    if (n !== serial || !dialog.open) return;
    body.replaceChildren();
    if (!result?.ok) {
      body.append(node('p',result?.message || 'Không mở được phiên.','archive-note'),button('Thử lại',()=>load(roomId)));
      return;
    }
    if (roomId) detail(result);
    else list(result);
  }
  open.onclick = () => { dialog.showModal(); load(); };
  $('#archive-close').onclick = () => dialog.close();
  socket.on('disconnect',()=>enable(false));
  socket.on('order:archive-ready',enable);
  return {enable};
}
