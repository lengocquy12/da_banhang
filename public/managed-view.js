import {node,button,input,option,field,customerNo} from './ui.js';
import {money,fold,shopPrice,describe} from './rules.js';
import {depositLabel,paymentPanel,packable} from './desk/deposit.js';

export const localDate=value=>new Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',
  hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}).format(new Date(value));
export const block=(style,...children)=>{
  const el=node('div','',style);
  el.append(...children);
  return el;
};
const title=(o)=>[customerNo(o.number),o.nickname||o.username||'Khách tạm'].join(' · ');
const status={draft:'Chờ xác nhận',confirmed:'Đã xác nhận',cancelled:'Đã hủy'};
const stages={waiting:'Chưa chuẩn bị',packing:'Đang soạn',ready:'Sẵn sàng giao',stopped:'Dừng soạn'};
const payment={unpaid:'Chưa thu',partial:'Đã cọc',paid:'Đã thu đủ',refund:'Cần hoàn',returned:'Đã hoàn'};
const origin=id=>id==='web'?'Website':id==='zalo'?'Zalo':id==='manual'?'Nhập tay':'Phiên '+id;
const actions={intake:'Chờ shop xác nhận',approve:'Duyệt trả hàng',codRefund:'Hoàn tiền COD',settle:'Đối soát COD',
  contact:'Thông tin giao nhận',sync:'Cập nhật từ nháp',confirm:'Xác nhận đơn',cancel:'Hủy đơn',
  receive:'Nhận tiền',refund:'Hoàn tiền',stage:'Soạn hàng',edit:'Sửa hàng',add:'Thêm từ LIVE'};
const contactNames={recipient:'Tên người nhận',phone:'Điện thoại',address:'Địa chỉ',note:'Ghi chú giao'};
const muted=s=>node('small',s,'manage-muted');
const metric=(label,value)=>block('metric',muted(label),node('strong',money(value)));
const chip=(label,style='')=>node('span',label,'manage-chip '+style);
const balance=o=>o.status==='draft'?'Ước tính '+money(o.total):o.refund?'Cần hoàn '+money(o.refund):'Còn thu '+money(o.due);
const amountLabel=o=>node('b',balance(o),'manage-due'+(o.refund?' return':''));
const lineView=l=>block('manage-line',block('',node('strong',l.name),
  muted([l.sku||'Chưa gắn SKU',l.quantity+' × '+money(l.price)].join(' · '))),node('b',money(l.quantity*l.price)));
const filters={
  all:['Tất cả',()=>true],missing:['Thiếu thông tin',o=>o.status==='draft'&&!o.complete],
  draft:['Chờ xác nhận',o=>o.status==='draft'],confirmed:['Đã xác nhận',o=>o.status==='confirmed'],
  partial:['Đã cọc',o=>o.payment==='partial'],paid:['Đã thu đủ',o=>o.payment==='paid'],
  refund:['Cần hoàn',o=>o.refund>0],cancelled:['Đã hủy',o=>o.status==='cancelled']
};

export function overview(api,rooms,state) {
  const {body}=api;
  if (!rooms.length) {
    body.append(block('manage-empty',node('h3','Chưa có đơn'),muted('Chốt đơn nháp trước khi quản lý.')));
    return;
  }
  const room=rooms.find(r=>r.roomId===state.roomId)??rooms[0];
  state.roomId=room.roomId;
  const picker=node('select');
  picker.ariaLabel='Chọn phiên';
  for (const r of rooms) option(picker,origin(r.roomId)+' · '+localDate(r.createdAt)+' · '+r.totals.pending+' cần xử lý',r.roomId);
  picker.value=room.roomId;
  picker.onchange=()=>api.list(picker.value);
  const t=room.totals;
  const reload=button('Làm mới',()=>api.list(room.roomId));
  body.append(block('manage-row',field('Phiên LIVE · Giờ Việt Nam',picker),reload),
    block('manage-metrics',metric('Nháp ước tính',t.draft),metric('Đã xác nhận',t.confirmed),
      metric('Đã nhận ròng',t.net),metric('Còn thu',t.due),metric('Cần hoàn',t.refund)));
  const search=input('search',state.search||'','');
  search.placeholder='Tìm mã đơn, mã khách hoặc tên';
  search.ariaLabel=search.placeholder;
  const filter=node('select');
  filter.ariaLabel='Lọc đơn';
  for (const [k,[label]] of Object.entries(filters)) option(filter,label,k);
  filter.value=state.filter||'all';
  const count=node('h3');
  const cards=block('manage-cards');
  function render() {
    cards.replaceChildren();
    state.search=search.value;
    state.filter=filter.value;
    const matching=room.orders.filter(o=> filters[state.filter][1](o) &&
      fold([title(o),o.username,o.code].join(' ')).includes(fold(state.search)));
    count.textContent=matching.length+' đơn · '+t.pending+' cần xử lý trong phiên';
    if (!matching.length) cards.append(muted('Không có đơn phù hợp.'));
    for (const o of matching) {
      const row=button('',()=>api.detail(room.roomId,o.customer),'manage-order');
      const info=block('manage-who',node('strong',title(o)),muted([o.code||'Nháp',o.phone,o.items+' món'].filter(Boolean).join(' · ')));
      const badges=block('manage-tags',chip(status[o.status],o.status));
      if (o.status==='draft'&&!o.complete) badges.append(chip('Thiếu thông tin','warn'));
      if (o.stale) badges.append(chip('Nháp đã đổi','warn'));
      if (o.status!=='draft') badges.append(chip(o.deposit?depositLabel(o):payment[o.payment],o.refund?'warn':''));
      row.append(info,badges,block('manage-summary',muted('Tiền hàng '+money(o.total)),muted('Đã nhận ròng '+money(o.net))),
        block('manage-balance',amountLabel(o),muted(o.refund?'Còn thu 0đ':'Cần hoàn 0đ')),node('span','›','manage-next'));
      cards.append(row);
    }
  }
  filter.onchange=search.oninput=render;
  body.append(block('manage-filters',search,filter),count,cards);
  render();
}

export function header(o) {
  const state=o.history[0]?.answer.paymentState;
  const tags=block('manage-tags',chip(status[o.status],o.status));
  if (state && o.status!=='draft') tags.append(chip(o.deposit?depositLabel(o):payment[state],o.refund?'warn':''),chip(stages[o.stage]));
  return block('order-intro',block('',muted((o.code||'Đơn nháp')+' · '+origin(o.roomId)),node('h3',title(o)),tags),
    block('manage-balance',muted('Tiền hàng '+money(o.total)+' · Đã nhận ròng '+money(o.net)),amountLabel(o)));
}

function entry(id,type='text',value='') {
  const el=input(type,value,'');
  el.id=id;
  el.autocomplete='off';
  return el;
}
function contactCard(api,o) {
  const panel=block('manage-panel',node('h3','Giao tận nơi'),muted('Chỉ nhập thông tin khách gửi riêng. Có thể lưu dở trước khi xác nhận.'));
  const fields=block('manage-grid');
  const controls={};
  for (const [k,label] of Object.entries(contactNames)) {
    const el=controls[k]=entry(k,k==='phone'?'tel':'text',o.contact[k]);
    el.maxLength=({recipient:100,phone:22,address:400,note:300})[k];
    fields.append(field(label,el));
  }
  panel.append(fields);
  if (o.status==='cancelled'||o.stale) {
    for(const el of Object.values(controls)) el.disabled=true;
    return panel;
  }
  if (o.status==='confirmed') {
    controls.reason=entry('contact-reason');
    panel.append(field('Lý do đổi thông tin',controls.reason));
  }
  panel.append(button('Lưu thông tin',()=>api.save('contact',Object.fromEntries(
    Object.entries(controls).map(([k,v])=>[k,v.value.trim()])),'Đã lưu thông tin'),'small'));
  return panel;
}

function timeline(o) {
  const panel=block('manage-panel',node('h3','Lịch sử đơn'));
  for(const h of o.history) {
    const fields=h.fields.map(k=>contactNames[k]).join(', ');
    const row=block('manage-event',node('strong','V'+h.version+' · '+actions[h.op]),
      muted(localDate(h.at)+' · '+money(h.answer.total)+' tiền hàng · '+money(h.answer.net)+' đã nhận ròng'));
    if(fields) row.append(muted(fields));
    if(h.reason) row.append(node('p',h.reason));
    panel.append(row);
  }
  if (!o.history.length) panel.append(muted('Chưa chuyển sang quản lý.'));
  return panel;
}

export function detailView(api,o,source) {
  const {body,foot}=api;
  const draft=o.status==='draft',active=o.status==='confirmed';
  body.append(header(o));
  if(o.deposit)body.insertAdjacentHTML('beforeend',paymentPanel(o,true));
  const items=block('manage-panel',block('manage-row',node('h3','Hàng đã chọn · '+o.items+' món')));
  if(o.status!=='cancelled' && !o.stale) items.firstChild.append(button('Sửa hàng',()=>api.page('edit')));
  for (const line of o.lines) {
    items.append(lineView(line));
    if(line.comment)items.append(muted('“'+line.comment+'”'));
  }
  if(o.returned)items.append(muted('Đã duyệt trả '+money(o.returned)));
  if (!o.lines.length) items.append(muted('Đã bỏ toàn bộ dòng ở nháp.'));
  if (o.packingNote) items.append(node('p','Soạn hàng · '+o.packingNote));
  const receipts=block('manage-panel',node('h3','Thu và hoàn tiền'));
  if(o.settled)receipts.append(muted('Gốc COD sau hoàn '+money(o.settled)));
  if(!o.payments.length&&!o.settled) receipts.append(muted('Chưa có giao dịch.'));
  for(const p of o.payments) {
    receipts.append(block('manage-event',node('strong',(p.direction==='in'?'Đã nhận ':'Đã hoàn ')+money(p.amount)),
      muted(localDate(p.occurredAt)+' · '+(p.method==='bank'?'Chuyển khoản':'Tiền mặt')+' · '+p.account),
      muted(p.reference+' · Ghi sổ '+localDate(p.recordedAt)),p.reason?node('p',p.reason):''));
  }
  const left=block('manage-stack',items,receipts);
  const right=block('manage-stack',contactCard(api,o));
  if(o.deposit&&packable(o)&&o.stage!=='ready')right.append(button('Đã soạn đủ',()=>api.save('stage',{stage:'ready'}),'small accent'));
  if (active && !o.deposit && o.stage!=='ready') right.append(button(o.stage==='waiting'?'Bắt đầu soạn':'Sẵn sàng giao',()=>
    api.save('stage',{stage:o.stage==='waiting'?'packing':'ready'})));
  if (o.stale) {
    const diff=block('manage-panel warning',node('h3','Nháp đã thay đổi'),muted('So sánh các dòng mới dưới đây với bản đang quản lý trước khi thay thế.'));
    for (const line of o.draftLines) diff.append(lineView(line));
    body.append(diff);
    foot.append(button('Cập nhật từ nháp',()=>confirm('Thay các dòng đang quản lý bằng toàn bộ dòng nháp mới?')&&
      api.save('sync',{verified:true}),'small accent'));
  } else if (draft) {
    foot.append(button('Xác nhận đơn',async submit=>{
      if(api.dirty()&&!o.policyRevision) return api.warn('Hãy lưu thông tin vừa nhập trước khi xác nhận.');
      const direct=await api.autoPrint?.();
      if (!submit.isConnected || api.dirty()&&!o.policyRevision) return;
      if(!direct)return api.warn('Chưa đọc được chế độ in. Hãy kiểm tra kết nối và bấm lại.');
      if(o.policyRevision){
        const contact=Object.fromEntries(Object.keys(contactNames).map(k=>[k,body.querySelector('#'+k).value.trim()]));
        return api.save('confirm',{verified:true,contact,policyRevision:o.policyRevision,printerRevision:direct.revision});
      }
      if(direct.enabled || confirm('Xác nhận '+title(o)+' · '+o.items+' món · '+money(o.total)+'?'))
        api.save('confirm',{verified:true,printerRevision:direct.revision});
    },'small accent'));
  }
  if (active && source && !o.lines.some(l=>l.key===source.key)) {
    const callout=block('manage-panel warning',node('strong','Tin mới · “'+source.comment+'”'),
      button('Thêm món từ bình luận',()=>api.page('add'),'small accent'));
    body.append(callout);
  }
  if (active) foot.append(button('Xem trước',()=>api.page('preview')));
  const carrier=o.stock?.state==='shipped' && o.shipment?.amount>0;
  if (o.due && !carrier && !o.deposit) foot.append(button('Ghi nhận tiền đã nhận',()=>api.page('receive'),'small accent'));
  if (o.refund && o.payments.some(p=>p.direction==='in' && p.remaining>0))
    foot.append(button('Ghi nhận hoàn tiền',()=>api.page('refund'),'small accent'));
  if((api.go || location.pathname==='/live') && o.id) {
    const room=new URL(document.querySelector('.desk-return')?.href||location.href).searchParams.get('phien');
    const go=(view,tab='')=>{
      if(api.go)return api.go(view,{id:o.id,orderId:o.id,...(tab?{tab}:{})});
      if(!api.dirty()||confirm('Bỏ phần liên hệ chưa lưu?'))
        location.href='/'+(room?'?phien='+encodeURIComponent(room):'')+'#'+view+'?id='+o.id+'&orderId='+o.id+(tab?'&tab='+tab:'');
    };
    if (o.due && carrier) foot.append(button('Đối soát COD',()=>go('pay','cod'),'small accent'));
    if (o.refund && o.settled) foot.append(button('Hoàn từ COD',()=>go('order'),'small accent'));
    receipts.append(button('Trả hàng và chứng từ',()=>go('order')));
    if(active)receipts.append(button('Vận đơn và thanh toán',()=>go(o.deposit?'order':'pay')));
  }
  right.append(timeline(o));
  if(o.status!=='cancelled' && !o.stale) right.append(button('Hủy đơn',()=>api.page('cancel'),'small danger'));
  body.append(block('manage-columns',left,right));
}

export function cancelView(api,o) {
  const why=entry('cancel-reason');
  api.body.append(header(o),block('manage-panel warning',node('h3','Hủy đơn và dừng soạn hàng'),
    node('p','Sau khi hủy, còn thu 0đ. Cần hoàn '+money(o.net)+'. Chưa ghi nhận hoàn tiền.'),
    field('Lý do hủy',why)));
  api.foot.append(button('Xác nhận hủy',()=>confirm('Hủy '+(o.code||title(o))+'? Không thể mở lại đơn này.')&&
    api.save('cancel',{reason:why.value,verified:true}),'small danger'));
}
export function paymentForm(api,o,refund) {
  const amount=entry('amount','number'),account=entry('account'),ref=entry('reference'),verified=entry('verified','checkbox');
  const method=node('select');
  method.id='method';
  option(method,'Tiền mặt','cash');
  option(method,'Chuyển khoản','bank');
  const max=refund?o.refund:o.due;
  amount.max=max;
  const local=new Date(Date.now()+7*3600000).toISOString().slice(0,19);
  const date=entry('occurred','datetime-local',local);
  date.step=1;
  const original=node('select');
  const reason=entry('refund-reason');
  const refLabel=field('Mã giao dịch chuyển khoản',ref);
  const hint=muted('Tiền mặt sẽ có mã biên nhận nội bộ.');
  method.onchange=()=>{refLabel.hidden=method.value==='cash'; hint.hidden=!refLabel.hidden;};
  method.onchange();
  const fields=block('manage-grid',field('Số tiền (đ)',amount),field('Thời điểm thực tế · Giờ Việt Nam',date),
    field('Phương thức',method),field(refund?'Quỹ hoặc tài khoản chi':'Quỹ hoặc tài khoản nhận',account),refLabel,hint);
  if(refund) {
    for(const p of o.payments.filter(p=>p.remaining>0)) option(original,p.reference+' · còn '+money(p.remaining),p.id);
    fields.append(field('Khoản thu gốc',original),field('Lý do hoàn',reason));
  }
  const verify=node('label','','check');
  verify.append(verified,refund?'Tôi đã thực hoàn tiền cho khách':'Tôi đã thực nhận khoản tiền này');
  api.body.append(header(o),block('manage-panel',node('h3',refund?'Ghi nhận hoàn tiền':'Ghi nhận tiền đã nhận'),
    muted('Tối đa '+money(max)+'. Thao tác này chỉ ghi sổ, không chuyển tiền.'),fields,verify));
  api.foot.append(button(refund?'Lưu khoản hoàn':'Lưu khoản thu',()=>{
    if (!Number.isSafeInteger(+amount.value)||+amount.value<1||+amount.value>max) return api.warn('Kiểm tra số tiền nguyên dương trong hạn mức.');
    if(!verified.checked || !account.value.trim() || !date.value || (method.value==='bank'&&!ref.value.trim())) return api.warn('Điền đủ thông tin và xác nhận giao dịch đã thực hiện.');
    api.save(refund?'refund':'receive',{amount:+amount.value,account:account.value,method:method.value,
      reference:method.value==='bank'?ref.value:'',occurredAt:date.value+'+07:00',verified:true,
      ...(refund?{receiptId:+original.value,reason:reason.value}:{})});
  },'small accent'));
}

export function editForm(api,o,chat) {
  const why=entry('edit-reason'),packing=entry('packing-note','text',o.packingNote);
  const summary=node('strong','','manage-due');
  api.body.append(header(o),node('h3',chat?'Thêm từ tin “'+chat.comment+'”':'Kiểm tra từng dòng hàng'));
  const rows=[];
  for(const l of chat?[{quantity:1,price:0}]:o.lines) {
    const sku=node('select','','manage-sku');
    option(sku,'Chọn SKU','');
    for(const v of o.catalog.filter(v=>v.active||v.sku===l.sku)) option(sku,v.sku+' · '+describe(v)+' · '+money(shopPrice(v)),v.sku);
    sku.value=l.sku||'';
    const qty=input('number',l.quantity,'manage-qty'),price=input('number',l.price||'','manage-price');
    const remove=input('checkbox','','');
    const skip=node('label','','check');
    skip.append(remove,'Bỏ dòng');
    const detail=muted('');
    const panel=block('manage-panel',node('strong',l.name||'Món mới'),
      field('Mẫu, màu và size',sku),block('manage-grid',field('Số lượng',qty),field('Đơn giá (đ)',price)),detail);
    if(!chat) panel.append(skip);
    api.body.append(panel);
    sku.onchange=()=>{
      price.value=sku.value===l.sku?l.price:shopPrice(o.catalog.find(v=>v.sku===sku.value)??{})??'';
      update();
    };
    rows.push(()=>{
      const chosen=o.catalog.find(v=>v.sku===sku.value);
      detail.textContent=(chat?'':'Giá cũ '+money(l.price)+' · ')+(chosen?'Giá shop '+money(shopPrice(chosen))+' · ':'')+'Giá mới '+money(+price.value);
      qty.disabled=price.disabled=sku.disabled=remove.checked;
      return {position:l.position,sku:sku.value||null,quantity:+qty.value,price:+price.value,remove:remove.checked};
    });
    qty.oninput=price.oninput=remove.onchange=update;
  }
  function update() {
    const lines=rows.map(fn=>fn());
    const total=lines.reduce((n,l)=>n+(l.remove?0:l.quantity*l.price),chat?o.total:0);
    const delta=total-o.total;
    summary.textContent='Chênh lệch '+(delta<0?'−':delta>0?'+':'')+money(Math.abs(delta));
    info.textContent='Tổng mới '+money(total)+(o.status==='confirmed'?' · Còn thu '+money(Math.max(total-o.net,0))+' · Cần hoàn '+money(Math.max(o.net-total,0)):'');
    return lines;
  }
  const info=node('p');
  update();
  if(!chat) api.body.append(field('Ghi chú soạn hàng',packing));
  api.body.append(field('Lý do điều chỉnh hoặc đổi giá',why),info);
  api.foot.append(summary,button(chat?'Lưu món mới':'Lưu điều chỉnh',()=>{
    const lines=update();
    if (!confirm(summary.textContent+' · '+info.textContent+'. Lưu thay đổi?')) return;
    const reason=why.value;
    if(chat) api.save('add',{...lines[0],key:chat.key,reason});
    else api.save('edit',{lines,reason,packingNote:packing.value});
  },'small accent'));
}
