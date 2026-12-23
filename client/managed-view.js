import {orderPanel,locked,availability,watchStock} from './stock.js';
import {button,field,input,node} from './ui.js';
import {money} from './rules.js';
import {analyze} from './groups.js';
import {groupEditor} from './group-editor.js';
import {detailView as detail, editForm as edit, header, overview as list, paymentForm as payment} from './managed-base.js';
export * from './managed-base.js';

export function overview(api,rooms,state) {
  list(api,rooms,state);
  const pending=rooms.flatMap(r=>r.orders.filter(o=>o.unheldPayment).map(o=>({...o,roomId:r.roomId})));
  const top=api.body.firstElementChild;
  if(pending.length) {
    const box=node('section','','stock-warning');
    box.append(node('strong','Cần xử lý · Đã nhận tiền nhưng chưa giữ hàng'));
    for(const o of pending)box.append(button(o.code+' · '+money(o.net)+' · Xử lý',
      ()=>api.detail(o.roomId,o.customer),'small stock-unheld'));
    api.body.prepend(box);
  }
  // Giữ lại không đổi version của đơn, chỉ phát bản tin kho.
  if(top)watchStock(top,(_updates,refresh,id)=>{
    if(refresh || pending.some(o=>o.id===id))api.list(state.roomId);
  });
}

export function paymentForm(api,o,refund) {
  payment(api,o,refund);
  if(refund || !o.inventory)return;
  const alert=node('p','','stock-warning');
  alert.setAttribute('role','alert');
  api.body.querySelector('.order-intro').after(alert);
  function display(latest) {
    const s=latest.stock;
    alert.hidden=!(s?.state==='released' || s?.state==='held' && s.overdue && !latest.net);
    alert.textContent='Hết hạn giữ · Ghi nhận tiền không tự giữ lại hàng. Chỉ lưu khoản đã thực nhận và đối chiếu hàng trước khi giao.';
  }
  display(o);
  watchStock(alert,async()=>{
    const res=await api.request({op:'detail',roomId:o.roomId,customer:o.customer});
    if(alert.isConnected && res?.ok)display(res.result);
  });
}

function allowed(o,chat) {
  return chat?.isCurrent() && !locked(o) && o.canAdd && !o.stale && o.status==='confirmed' &&
    o.roomId===chat.roomId && o.customer==='u:'+chat.userId && !o.sourceKeys.includes(chat.key);
}
const inactive='Không thể thêm món từ tin này. Kiểm tra lại phiên bán và nguồn bình luận.';

export function detailView(api,o,chat) {
  const source=allowed(o,chat)?chat:null;
  detail(api,o,source);
  if(locked(o)) {
    const stage=api.body.querySelector('.order-intro .manage-tags > :last-child');
    if(stage) {
      const s=o.stock;
      stage.textContent=s.state==='released'?'Cần giữ lại':s.state==='closed'?'Đã đối chiếu':
        s.parcels.some(l=>l.returning)?'Đang hoàn':s.parcels.some(l=>l.pending)?'Chờ kiểm hoàn':
        s.parcels.some(l=>l.transit)?'Đang giao':s.parcels.every(l=>l.delivered===l.quantity)?'Đã giao':'Đã xử lý hoàn';
    }
    for(const b of api.body.querySelectorAll('button')) {
      if(['Sửa hàng','Bắt đầu soạn','Sẵn sàng giao'].includes(b.textContent) ||
          (b.textContent==='Hủy đơn' && o.stock.state!=='released'))b.remove();
    }
  }
  api.body.querySelector('.order-intro').after(orderPanel(api,o));
  if (source) api.body.querySelector('.manage-panel.warning button')?.classList.add('source-action');
}

export function editForm(api,o,chat) {
  if (!chat) {
    edit(api,o,null);
    for(const select of api.body.querySelectorAll('.manage-sku')) for(const option of select.options) {
      const v=o.catalog.find(v=>v.sku===option.value);
      if(v?.inventory)option.textContent+=' · '+availability(v);
    }
    return;
  }
  if (!allowed(o,chat)) return api.warn(inactive);
  const initial=analyze(chat.comment,o,true);
  if (!initial.group) {
    edit(api,o,chat);
    api.foot.querySelector('button').classList.add('source-action');
    return;
  }
  const why=input('text','','');
  why.id='edit-reason';
  why.maxLength=240;
  why.placeholder='Ghi lý do trước khi lưu';
  const lines=node('div','','added-lines');
  const addButton=button('Thêm dòng',()=>{});
  const balance=node('strong','','footer-balance');
  const submit=button('Lưu món mới',save,'small accent source-action');
  api.body.append(header(o),node('h3','Thêm từ tin “'+chat.comment+'”'));
  if (initial.reviewOnly) api.body.append(node('p',initial.intent+' · Xác minh ý khách trước khi thêm món.','group-total pending'));
  api.body.append(lines,addButton,field('Lý do điều chỉnh',why));
  api.foot.append(balance,submit);
  const group=groupEditor({lines,addButton,submit,customer:()=>o,initial,state:o,onTotals(amount,ready) {
    const total=o.total+amount,delta=total-o.net;
    balance.textContent=ready?'Tổng mới '+money(total)+' · '+(delta<0?'Cần hoàn ':'Còn thu ')+money(Math.abs(delta)):
      'Kiểm tra các món trước khi lưu';
  }});
  function save() {
    if (!allowed(o,chat)) return api.warn(inactive);
    if (!why.value.trim()) {
      why.focus();
      return api.warn('Hãy ghi lý do điều chỉnh trước khi lưu.');
    }
    const selected=[...lines.children].map(row=>row.read());
    if (!confirm('Thêm '+selected.length+' dòng vào đơn '+o.code+'? '+balance.textContent)) return;
    api.save('add',{key:chat.key,lines:selected,omitted:group.omitted,verified:true,
      manual:initial.reviewOnly,reason:why.value.trim()});
  }
}
