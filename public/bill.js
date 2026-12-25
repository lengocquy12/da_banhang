import {node,button,option,customerNo,$} from './ui.js';
import {money} from './rules.js';
import {localDate} from './managed-view.js';

const papers=new Map([['80','80 mm'],['58','58 mm'],['A5','A5'],['A4','A4']]);
const memory=new Map();
function preference(practice) {
  const key='shop.bill.v1.'+(practice?'practice':'shop');
  if(!memory.has(key)) {
    let data;
    try {data=JSON.parse(localStorage.getItem(key));} catch {}
    memory.set(key,{size:papers.has(data?.size)?data.size:'80'});
  }
  const value=memory.get(key);
  return {value,save(){
    try {localStorage.setItem(key,JSON.stringify(value));} catch {}
  }};
}

function paperPicker(pref,onChange) {
  const picker=node('select');
  picker.id='bill-size';
  picker.setAttribute('aria-label','Khổ giấy bill');
  for (const [value,label] of papers) option(picker,label,value);
  picker.value=pref.value.size;
  picker.onchange=()=>{
    pref.value.size=picker.value;
    pref.save();
    onChange?.();
  };
  return picker;
}

function pair(left,right,kind='') {
  const row=node('div','','bill-row '+kind);
  row.append(node('span',left),node('b',right));
  return row;
}

// Chỉ dùng các trường công khai từ bản chụp đã lưu, luôn tạo text node.
export function receipt(s,practice,size) {
  const paper=node('article','','bill-paper');
  paper.dataset.size=size;
  if(practice) paper.append(node('div','THỰC HÀNH · DỮ LIỆU GIẢ','bill-training'));
  const source=s.source==='web'?'Website':s.source==='zalo'?'Zalo':'TikTok LIVE';
  paper.append(node('div','@'+s.channel+' · '+source,'bill-shop'),node('div','PHIẾU BÁN HÀNG','bill-title'),
    node('div',s.slipCode,'bill-code'),pair('Khách',customerNo(s.number)),
    pair('Ngày',localDate(s.at)));
  if(s.delivery)paper.append(node('strong','Giao cho '+s.delivery.recipient),
    node('div','Điện thoại '+s.delivery.phone),node('div','Địa chỉ '+s.delivery.address));
  for(const l of s.lines) {
    const item=node('section','','bill-item');
    item.append(node('strong',l.name.replace(/size (\S+)/gi,'size\u00a0$1')),node('div','SKU '+l.sku,'bill-sku'),
      pair(l.quantity+' × '+money(l.price),money(l.price*l.quantity)));
    paper.append(item);
  }
  const total=node('section','','bill-total');
  total.append(pair('Tổng '+s.lines.reduce((n,l)=>n+l.quantity,0)+' món',money(s.total)),
    pair('Đã nhận ròng',money(s.net)),
    pair(s.refund?'Cần hoàn':'Còn thu',money(s.refund||s.due),'bill-due'),
    node('div','Cảm ơn bạn đã mua hàng!','bill-thanks'),
    node('div','Phiếu bán hàng · Không phải hóa đơn','bill-note'));
  paper.append(total);
  return paper;
}

// Hiện đúng các dòng máy chủ đã gửi bộ mô phỏng, kể cả khi đơn đã đổi.
export function simulation(job) {
  const box=node('div','','bill-preview bill-simulation');
  const paper=node('article','','bill-paper');
  paper.dataset.size=String(job.paper);
  for(const {kind,text,right} of job.rows) {
    if(kind==='pair' || kind==='total') paper.append(pair(text,right,kind==='total'?'bill-due':''));
    else paper.append(node('div',text,'bill-sim-'+kind));
  }
  box.append(paper);
  return box;
}

function prepare(paper) {
  const size=paper.dataset.size;
  const copy=paper.cloneNode(true);
  const target=$('#print-sheet');
  target.replaceChildren(copy);
  target.dataset.bill=size;
  document.body.classList.add('printing-order');
  if(size!=='58' && size!=='80')return;
  // Đo đúng bề rộng khi in. Nếu trình duyệt không cho thay khổ cuộn, dùng khổ CSS.
  const probe=paper.cloneNode(true);
  probe.classList.add('bill-measure');
  document.body.append(probe);
  const mm=Math.ceil(probe.getBoundingClientRect().height*25.4/96)+10;
  probe.remove();
  try {
    const css=document.querySelector('link[href="/print.css"]').sheet;
    const rule=[...css.cssRules].find(r=>r.selectorText==='bill'+size);
    rule?.style.setProperty('size',size+'mm '+Math.max(60,Math.min(900,mm))+'mm');
  } catch {}
}

export function showBill(api,o,practice) {
  const box=node('div','','bill-preview'),pref=preference(practice);
  const bar=node('div','','bill-controls');
  const print=button('In bill',()=>api.printBill(o),'small accent');
  print.disabled=true;
  bar.append(node('strong','Bill cho khách'),paperPicker(pref,load));
  api.body.append(bar,node('p','In bill mở hộp thoại trình duyệt để chọn máy hoặc lưu PDF. Kiểm tra giấy và hàng đợi trước khi in thêm.','manage-muted'),box);
  api.foot.append(print);
  let turn=0;
  async function load() {
    const request=++turn;
    print.disabled=true;
    box.replaceChildren();
    const s=await current(api,o);
    if(!s || request!==turn || !box.isConnected)return;
    box.append(receipt(s,practice,pref.value.size));
    print.disabled=false;
  }
  load();
}

async function current(api,o) {
  const {roomId,customer,version,code}=o;
  const response=await api.request({op:'bill',roomId,customer,version});
  if(!response)return;
  if(!response.ok) {
    api.warn(response.message||'Không đọc được bill.',()=>api.detail(roomId,customer));
    return;
  }
  const s=response.result;
  if(s.code!==code || s.version!==version || s.currentVersion!==version ||
    s.roomId!==roomId || s.number!==o.number || s.channel!==o.channel) {
    api.warn('Đơn đã thay đổi. Kiểm tra lại trước khi in.',()=>api.detail(roomId,customer));
    return;
  }
  return s;
}

export async function printCurrent(api,o,practice) {
  const s=await current(api,o);
  if(!s)return false;
  try {
    prepare(receipt(s,practice,preference(practice).value.size));
    window.print();
    return true;
  } finally {
    api.clearPaper();
  }
}
