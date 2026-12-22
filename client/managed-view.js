import {button,field,input,node} from './ui.js';
import {money} from './rules.js';
import {analyze} from './groups.js';
import {groupEditor} from './group-editor.js';
import {detailView as detail, editForm as edit, header} from './managed-base.js';
export * from './managed-base.js';

function allowed(o,chat) {
  return chat?.isCurrent() && o.canAdd && !o.stale && o.status==='confirmed' &&
    o.roomId===chat.roomId && o.customer==='u:'+chat.userId && !o.sourceKeys.includes(chat.key);
}
const inactive='Không thể thêm món từ tin này. Kiểm tra lại phiên bán và nguồn bình luận.';

export function detailView(api,o,chat) {
  const source=allowed(o,chat)?chat:null;
  detail(api,o,source);
  if (source) api.body.querySelector('.manage-panel.warning button')?.classList.add('source-action');
}

export function editForm(api,o,chat) {
  if (!chat) return edit(api,o,null);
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
