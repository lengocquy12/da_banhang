import {node,button,option,field,customerNo,input,$} from './ui.js';
import {money} from './rules.js';
import {block,localDate} from './managed-view.js';

function sheet(s,practice) {
  const paper=node('article','','slip-paper');
  if (practice) paper.append(node('strong','THỰC HÀNH · DỮ LIỆU GIẢ'));
  if (s.version!==s.currentVersion) paper.append(node('strong','BẢN CŨ · KHÔNG DÙNG ĐỂ THU TIỀN','slip-old'));
  paper.append(node('h3','Phiếu soạn hàng'),node('b','@'+s.channel+' · '+s.slipCode),
    node('p','Đơn '+s.code+' · Khách '+customerNo(s.number)),node('p','Phiên '+s.roomId),
    node('p',localDate(s.at)+' · Giờ Việt Nam'));
  for (const l of s.lines) paper.append(block('slip-line',node('b',l.sku+' · '+l.name),
    block('slip-sum',node('span',l.quantity+' × '+money(l.price)),node('b',money(l.price*l.quantity)))));
  paper.append(block('slip-line',node('p','Tiền hàng '+money(s.total)),node('p','Đã nhận ròng '+money(s.net)),
    node('strong','Còn thu '+money(s.due)),s.refund?node('strong','Cần hoàn '+money(s.refund)):''));
  if(s.packingNote) paper.append(node('p','Soạn hàng · '+s.packingNote));
  if(s.contact) {
    paper.append(block('slip-line',node('b','Giao tận nơi')));
    for (const value of Object.values(s.contact)) if(value) paper.append(node('p',value));
  }
  paper.append(node('small','Phiếu nội bộ · Không phải hóa đơn'));
  return paper;
}

export function preview(api,o,practice) {
  const versions=node('select'),size=node('select'),shipping=input('checkbox','','');
  size.id='paper'; versions.id='slip-version';
  for(const h of o.history.filter(h=>h.printable)) option(versions,'V'+h.version+(h.version===o.version?' · Hiện hành':' · Bản cũ'),h.version);
  option(size,'80 mm','80');option(size,'A4','A4');
  const label=node('label','','check');
  label.append(shipping,'In kèm thông tin giao hàng');
  const preview=block('slip-preview');
  api.body.append(block('manage-row',field('Phiên bản',versions),field('Khổ giấy',size)),label,preview);
  const print=button('In',()=>load(true),'small accent');
  api.foot.append(print);
  let seq=0;
  async function load(printNow=false) {
    const turn=++seq;
    api.clearPaper();
    print.disabled=true;
    const result=await api.request({op:'slip',roomId:o.roomId,customer:o.customer,version:+versions.value,shipping:shipping.checked});
    if(turn!==seq || !result || !preview.isConnected) return;
    if(!result.ok) {
      preview.replaceChildren();
      return api.warn(result.message,()=>load());
    }
    const s=result.result;
    if(s.currentVersion!==o.version) {
      preview.replaceChildren();
      return api.warn('Đơn đã thay đổi. Tải lại để xem bản hiện hành.',()=>api.detail(o.roomId,o.customer));
    }
    const old=s.version!==s.currentVersion;
    api.warn(old?'Đây là bản cũ. Đối chiếu lại trước khi in.':'');
    const paper=sheet(s,practice);
    preview.replaceChildren(paper);
    document.body.classList.toggle('print-a4',size.value==='A4');
    document.body.classList.add('printing-order');
    const copy=paper.cloneNode(true);
    copy.className='printed-copy';
    $('#print-sheet').replaceChildren(copy);
    print.disabled=false;
    if(printNow && (!old || confirm('In lại bản cũ với số liệu tại thời điểm lập?'))) {
      window.print();
      print.textContent='In lại';
    }
  }
  size.onchange=()=>document.body.classList.toggle('print-a4',size.value==='A4');
  versions.onchange=shipping.onchange=()=>{print.textContent='In';preview.replaceChildren();load();};
  load();
}
