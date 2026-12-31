import {amount,labels,when,local,el,box,row,grid,stack,card,title,text,notice,strong,muted,
  heading,field,metric,stats,pair,detail,button,input,cashControls,expandable,showStock,entriesList} from './ui.js';
import { ledger, debts, fundPanel } from './operations.js';
import { daily } from './day.js';

const tabs={overview:'Tổng quan',opening:'Kiểm kê đầu kỳ',ledger:'Sổ thu chi',debts:'Công nợ',funds:'Quỹ',day:'Chốt ngày'};
const payments={cod:'Đối soát COD',review:'Cần đối chiếu'};
const paymentTabs=[...Object.keys(payments),'shipments','qr','history'];
const primary=(s,fn)=>button(s,fn,'fn-primary');
const mapAmounts=values=>Object.entries(values??{}).map(([k,n])=>pair(k,amount(n)));
// Phiếu chưa xác nhận chỉ nằm trong bộ nhớ của tab này.
const caches=new Map();

export async function render(root,api) {
  if(api.role!=='owner') {
    root.replaceChildren(notice('Chỉ chủ shop có quyền mở sổ tài chính.'));
    return;
  }
  const section=el('section','fin'),nav=el('nav','fn-nav'),content=box('fn-stack'),status=box('fn-message');
  nav.setAttribute('aria-label','Tài chính');
  status.setAttribute('role','status');status.hidden=true;
  section.append(nav,status,content);
  root.replaceChildren(section);
  let model=await api.call('finance','snapshot');
  const scope=JSON.stringify([api.shop,api.room,api.actor]);
  if(!caches.has(scope))caches.set(scope,{drafts:new Map(),ledger:{}});
  const cache=caches.get(scope);
  let current,writing=false,action,draft,dirty=false,params={},sequence=0;
  const isPayment=key=>!!api.go&&paymentTabs.includes(key);
  const paymentBusy=()=>!!content.querySelector('.py-pay[aria-busy=true]');
  for(const [key,label] of Object.entries(api.go?{...tabs,...payments}:tabs)){
    const item=button(label,()=>{if(key!==current)return show(key);});
    item.dataset.tab=key;
    nav.append(item);
  }
  function selectTab(key){
    const parent={shipments:'cod',history:'cod',qr:'review'}[key]??key;
    for(const b of nav.children){
      if(b.dataset.tab===parent)b.setAttribute('aria-current','page');
      else b.removeAttribute('aria-current');
    }
  }
  content.addEventListener('input',event=>{
    if(!draft || event.target.name==='verified' || !draft.panel.contains(event.target))return;
    dirty=true;
    // Luôn xác minh lại sau khi sửa số tiền hoặc chứng từ.
    for(const box of draft.panel.querySelectorAll('[name=verified]'))box.checked=false;
  });
  function message(value,error=false) {
    status.hidden=!value;
    status.classList.toggle('fn-error',error);
    status.textContent=value;
    if(value)status.scrollIntoView({block:'nearest'});
  }
  function guard(fn) {
    return async()=>{
      message('');
      try{await fn();}catch(error){message(error.message||'Chưa lưu được. Vui lòng kiểm tra lại.',true);}
    };
  }
  // Giữ khóa khi mất phản hồi. Chỉ tạo khóa mới sau khi thay đổi nội dung.
  async function save(op,fields,navigate,success) {
    if(writing)return;
    const data={...fields,version:model.version};
    const body=JSON.stringify([op,data]);
    if(action?.body!==body)action={body,id:crypto.randomUUID()};
    writing=true;
    section.inert=true;
    try {
      await api.call('finance',op,data,action.id);
      discardDraft();
      model=await api.call('finance','snapshot');
      action=null;
      paint(navigate);
      message(success);
    } finally {writing=false;section.inert=false;}
  }
  function discardDraft() {
    if(draft)cache.drafts.delete(draft.key);
    draft=null;
    dirty=false;
  }
  function track(key,panel,fields) {
    draft={key,panel,fields};
  }
  async function leave() {
    if(writing||paymentBusy())return false;
    if(!dirty||!draft)return true;
    try {
      if(draft.key==='opening') {
        await save('draft',draft.fields(),'opening','Đã lưu nháp.');
      } else {
        cache.drafts.set(draft.key,{fields:draft.fields(),version:model.version});
        dirty=false;
      }
      return true;
    } catch(error) {
      message(error.message,true);
      if(!confirm(error.message+' Không thể lưu nháp. Bỏ thay đổi chưa lưu?'))return false;
      discardDraft();
      return true;
    }
  }
  const read=(op,data)=>api.call('finance',op,{...data,version:model.version});
  const refresh=guard(async()=>{
    if(!await leave())return;
    model=await api.call('finance','snapshot');
    paint(current,params);
    message('Đã cập nhật sổ.');
  });
  async function show(name,options={}) {
    const saving=draft?.key;
    const changed=dirty;
    if(!await leave())return;
    // Một đợt đối soát có thể đã thay đổi số dư và công nợ.
    if(isPayment(current)&&!isPayment(name)){
      writing=true;
      section.inert=true;
      try {model=await api.call('finance','snapshot');}
      catch(error){message(error.message,true);return;}
      finally {writing=false;section.inert=false;}
    }
    paint(name,options);
    if(changed && (saving==='opening'||cache.drafts.has(saving)))
      message(saving==='opening'?'Đã lưu nháp kiểm kê.':'Đã giữ nháp trong tab này. Chưa ghi sổ.');
  }
  const go=(page,options={})=>page==='pay'
    ?show(options.tab??'shipments',options)
    :api.go(page,options);
  async function showPayments(turn,tab,options){
    const panel=box('',text('Đang đọc giao dịch…'));
    content.replaceChildren(panel);
    try {
      const {render:renderPayments}=await import('../pay/index.js');
      if(turn!==sequence||!panel.isConnected)return;
      await renderPayments(panel,{...api,params:{...options,tab}},(active,label,orderId)=>{
        if(turn!==sequence||!panel.isConnected)return;
        current=active;
        selectTab(active);
        api.syncTab?.(active,{orderId:Number.isSafeInteger(orderId)?orderId:undefined});
      });
    } catch(error) {
      if(turn===sequence)panel.replaceChildren(notice(error.message),button('Thử lại',()=>show(tab,options)));
    }
  }
  function paint(name,options={}) {
    sequence++;
    params=options;
    dirty=false;
    draft=null;
    const previous=current;
    current=Object.hasOwn(tabs,name)||isPayment(name)?name:'overview';
    if(previous && previous!==current)api.syncTab?.(current);
    message('');
    selectTab(current);
    const turn=sequence;
    if(isPayment(current))return showPayments(turn,current,options);
    const ui={model,api:api.go?{...api,go}:api,show,save,read,refresh,guard,message,cache,discardDraft,
      track:(...args)=>{if(turn===sequence)track(...args);}};
    const pages={overview,opening,ledger,debts,funds:fundPanel,day:daily};
    content.replaceChildren(!model.opened && !['opening','overview'].includes(current)?beforeOpening(ui,current):pages[current](ui,params));
  }
  const pending=api.params?.key && model.review.some(r=>r.key===api.params.key);
  paint(pending?'debts':api.params?.tab,api.params);
  // Không thay biểu mẫu, bộ lọc đang dùng hoặc thứ tự focus khi cập nhật nền.
  const tick=async()=>{
    if(!root.isConnected||document.hidden||writing||dirty||current!=='overview'||section.contains(document.activeElement))return;
    const turn=sequence;
    try {
      const next=await api.call('finance','snapshot');
      if(turn!==sequence || !root.isConnected||dirty||writing||section.contains(document.activeElement)||
        (next.version===model.version&&next.stamp===model.stamp))return;
      const expanded=[...content.querySelectorAll('details[open]')].map(d=>d.querySelector('summary').textContent);
      const y=window.scrollY;
      model=next;paint(current,params);
      for(const d of content.querySelectorAll('details'))d.open=expanded.includes(d.querySelector('summary').textContent);
      window.scrollTo(0,y);
    } catch {
      if(turn===sequence){
        status.hidden=false;
        status.classList.add('fn-error');
        status.textContent='Chưa cập nhật được số dư. Kiểm tra kết nối trước khi ghi sổ.';
      }
    }
  };
  const guardExit=event=>{if(dirty||writing||paymentBusy()){event.preventDefault();event.returnValue='';}};
  const timer=api.go&&setInterval(tick,10000);
  window.addEventListener('beforeunload',guardExit);
  return {leave,dispose(){sequence++;clearInterval(timer);window.removeEventListener('beforeunload',guardExit);}};
}

// Before the opening is posted, display only the count draft or source documents.
// Unknown balances must not be interpreted as zero or available to spend.
function beforeOpening({model:m,show,api},key) {
  const draft=m.draft, balances=draft??m.suggested;
  const intro={
    ledger:'Sau khi chốt số dư đầu kỳ, bạn có thể ghi thu, chi, chuyển quỹ và tra từng chứng từ.',
    debts:'Đối chiếu các khoản còn phải thu và phải trả tại thời điểm mở sổ. Mỗi khoản chỉ ghi một lần.',
    funds:'Sau khi mở sổ, bạn có thể đặt mức dự phòng và chia phần lãi đã thu cho năm quỹ.',
    day:'Cần có số dư đầu kỳ để so tiền cuối ngày với số tiền trên sổ. Bạn có thể kiểm tra hàng và đơn trước.'
  };
  const top=card(heading(tabs[key],el('span','fn-tag','Chưa mở sổ')),text(intro[key]),
    row(primary(draft?'Tiếp tục kiểm kê đầu kỳ':'Bắt đầu kiểm kê',()=>show('opening'))));
  if(key==='ledger')return stack(top,card(title(draft?'Số dư trong nháp kiểm kê':'Số dư cần kiểm kê'),
    grid(metric('Tiền mặt',draft?.cash),metric('Ngân hàng',draft?.bank)),
    text('Chưa ghi sổ. Đếm tiền thực có và xem số dư ngân hàng. Không nhập lại các khoản đã ghi ở đơn hàng.')));
  if(key==='debts'){
    const types={cod:'Hãng chưa chuyển COD',customerDebt:'Khách còn nợ',advances:'Khách đã cọc',
      refunds:'Cần hoàn cho khách',supplierDebt:'Nợ nhà cung cấp'};
    const groups=Object.entries(types).flatMap(([key,label])=>{
      const rows=mapAmounts(balances[key]);
      return rows.length?[box('fn-subcard',strong(label),...rows)]:[];
    });
    return stack(top,card(title(draft?'Các khoản trong nháp kiểm kê':'Gợi ý từ chứng từ đã lưu'),
      ...groups,!groups.length&&text('Chưa có khoản nào trong danh sách. Bổ sung nợ cũ ở phần 2 của kiểm kê đầu kỳ.'),
      ...m.suggested.review.map(r=>notice(r.message))));
  }
  if(key==='funds')return stack(top,card(title('Năm quỹ của shop'),
    text('Nhập hàng · Vận hành · Marketing · Dự phòng · Cá nhân'),
    text('Tiền hãng chưa chuyển và tiền khách còn nợ chưa được chia quỹ.')));
  return stack(top,card(title('Chuẩn bị chốt ngày'),
    text('Kiểm tra đơn đã giao, đợt COD và phí. Đếm tiền mặt rồi đối chiếu riêng từng tài khoản ngân hàng.'),
    ...m.stock.missing.map(notice),
    api.go&&row(button('Xem đơn hàng',()=>api.go('orders')),button('Kiểm tra kho',()=>api.go('stock')))));
}

function start({model:m,show,api}) {
  return stack(card(box('fn-intro',box('',el('span','fn-kicker','BẮT ĐẦU GHI SỔ'),title('Vốn đang ở đâu?'),
      text('Kiểm đếm tiền đang có, đối chiếu hàng trong kho và các khoản còn nợ. Có thể bắt đầu từ hôm nay dù chưa đủ lịch sử.')),
      primary(m.draft?'Tiếp tục bản nháp':'Bắt đầu kiểm kê',()=>show('opening'))),
    grid(metric('Mốc lịch sử cần xác nhận',m.draft?.initialCapital??10000000),
      metric('Giá vốn hàng hiện có',m.stock.value)),
    text('Vốn gốc chỉ dùng để đối chiếu. Số dư tiền mặt và ngân hàng lấy theo số kiểm kê riêng.')),
    showStock(m.stock,api));
}

function overview(ui) {
  const {model:m,show,refresh,api}=ui;
  if(!m.opened)return start(ui);
  const t=m.totals,p=m.plan;
  const metrics=[['Tiền thực',t.money,'fn-cash'],['Trong hàng',t.inventory,'fn-stock'],
    ['Chờ thu',t.cod==null||t.customerDebt==null?null:String(BigInt(t.cod)+BigInt(t.customerDebt)),'fn-cod']];
  const total=metrics.every(([,v])=>v!=null&&BigInt(v)>=0n)?metrics.reduce((n,[,v])=>n+BigInt(v),0n):0n;
  const bar=box('fn-bar');
  for(const [label,v,cls] of metrics)if(total && BigInt(v)>0n){
    const s=el('span',cls);
    s.style.flexBasis=Number(BigInt(v)*10000n/total)/100+'%';
    s.title=label+' · '+amount(v);bar.append(s);
  }
  const summary=box('fn-summary',box('fn-total',muted('Tiền thực có'),strong(amount(t.money)),
    text('Tài sản ròng '+amount(t.netAssets)),text('Vốn gốc lịch sử '+amount(t.initialCapital)+' · Từ '+when(m.opening.asOf))),
    box('fn-share',total?bar:null,grid(...metrics.map(([label,v,cls])=>box('fn-key',
      row(el('i',cls),muted(label)),strong(amount(v)))))));
  const warning=[...m.missing,...m.review.map(r=>r.message)];
  const formula=card(heading('Đối chiếu tài sản',button('Xem công nợ',()=>show('debts'),'fn-sub')),
    stats(t,['cash','bank','cod','customerDebt','advances','supplierDebt']),
    detail('Công thức và khoản khác',...['otherAssets','otherReceivables','otherPayables','contributed','withdrawn'].map(k=>pair(labels[k],amount(t[k]))),
      text('Tài sản ròng bằng tiền, hàng, phải thu và tài sản khác trừ nợ cùng khoản phải hoàn hoặc khách đã ứng.')),
    detail('Theo tài khoản',...mapAmounts(m.accounts)));
  const results=card(heading('Kết quả từ đầu kỳ',button('Xem sổ',()=>show('ledger'),'fn-sub')),
    ...['revenue','cogs','expenses','profit','accumulatedProfit'].map(k=>pair(labels[k],amount(t[k]))),
    t.accumulatedProfit==null?notice('Chưa đủ dữ liệu để xác định lãi tích lũy'):
      text('Lãi tích lũy bằng tài sản ròng trừ vốn gốc và góp thêm, cộng phần đã rút.'),
    text('Chỉ tính chi phí và thuế đã cập nhật. Thu khác bù trừ vào chi phí kỳ.'));
  const limits=card(heading('Kế hoạch tiền',button('Thiết lập quỹ',()=>show('funds'),'fn-sub')),
    box('fn-stats',metric('Tiền khả dụng',p.available),metric('Có thể nhập',p.limits?.purchase),metric('Có thể rút',p.limits?.withdraw)),
    p.shortfall&&BigInt(p.shortfall)>0n?notice('Còn thiếu '+amount(p.shortfall)+' sau dự phòng và các khoản phải trả.'):null,
    !p.limits&&text(m.config?'Cần đủ số liệu và hoàn tất đối chiếu để đề xuất hạn mức.':'Đặt tỷ lệ quỹ, dự phòng và các khoản sắp chi để xem hạn mức.'));
  const pending=(name,n,group)=>button(name+' · '+amount(n),()=>show('debts',{group}),'fn-sub');
  const deposits=Object.values(m.advances).reduce((n,v)=>n+BigInt(v),0n);
  const refunds=Object.values(m.refunds).reduce((n,v)=>n+BigInt(v),0n);
  return stack(box('fn-heading',title('Dòng tiền và vốn'),row(button('Làm mới',refresh,'fn-sub'),primary('+ Ghi thu chi',()=>show('ledger',{new:true})))),
    row(button('COD chờ về · '+amount(t.cod),()=>api.go('pay',{tab:'cod'}),'fn-sub'),
      pending('Cọc chưa phân bổ',deposits,'advances'),pending('Chờ hoàn',refunds,'refunds'),
      button('Có thể chi · '+amount(p.available),()=>show('funds'),'fn-sub')),
    text('Sổ tự lấy cọc, hoàn, COD ròng sau phí và tiền nhập từ chứng từ nguồn. Chỉ ghi thu chi ngoài hệ thống tại đây.'),
    summary,warning.length?box('fn-warning',row(strong(warning.length+' mục cần kiểm tra'),button('Xem chi tiết',()=>show('debts'),'fn-sub')),text(warning[0])):null,
    box('fn-two',formula,results),limits,
    card(heading('Chứng từ gần nhất',button('Xem tất cả',()=>show('ledger'),'fn-sub')),
      entriesList(m.journal.slice(-5).reverse(),key=>show('ledger',{key}))),
    showStock(m.stock,api));
}

function opening({model:m,show,read,save,guard,api,track}) {
  const sections={accounts:'Tài khoản ngân hàng',cod:'COD phải thu',customerDebt:'Khách còn nợ',advances:'Khách đã cọc',
    refunds:'Khoản phải hoàn',supplierDebt:'Nợ nhà cung cấp'};
  if(m.opened) {
    const o=m.opening;
    return stack(card(heading('Đã chốt đầu kỳ',button('Về tổng quan',()=>show('overview'),'fn-sub')),
      text(when(o.asOf)+' · '+o.actor),stats(o,['initialCapital','cash','bank','inventory','contributed','withdrawn','otherAssets','otherReceivables','otherPayables']),
      ...Object.entries(sections).filter(([k])=>Object.keys(o[k]??{}).length).map(([k,label])=>detail(label,...mapAmounts(o[k]))),
      o.note&&text(o.note),detail('Đã bao gồm '+o.refs.length+' chứng từ nguồn',...o.refs.map(k=>text(k))),
      text('Sổ đầu kỳ chỉ chốt một lần. Các nghiệp vụ sau mốc được truy từ chứng từ gốc.')),
      showStock({lines:o.lines,value:o.inventory,transit:o.transit,missing:[]},api));
  }
  const original=m.draft??{...m.suggested,initialCapital:'10000000'};
  const asOf=input('asOf',local(original.asOf),'datetime-local');
  asOf.step=1;
  const values=cashControls(original,{initialCapital:'Vốn gốc lịch sử (đ)',cash:'Tiền mặt kiểm đếm (đ)',bank:'Ngân hàng nếu chưa tách (đ)',
    contributed:'Đã góp thêm (đ)',withdrawn:'Đã rút (đ)',otherAssets:'Tài sản khác (đ)',otherReceivables:'Phải thu khác (đ)',otherPayables:'Phải trả khác (đ)'});
  const lists=Object.fromEntries(Object.entries(sections).map(([k,label])=>[k,expandable(label,
    k==='accounts'?'Tài khoản':'Khoản',original[k],k==='accounts'?'Tên tài khoản':k==='supplierDebt'?'Mã chứng từ':'Mã đơn')]));
  const note=input('note',original.note,'text','Lý do chênh lệch hoặc thông tin cần bổ sung');
  note.maxLength=500;
  const data=()=>{
    if(!asOf.value)throw new Error('Chọn mốc kiểm kê theo giờ Việt Nam.');
    return {...values.read(),asOf:asOf.value+'+07:00',historyUnknown:!values.controls.initialCapital.value,
      ...Object.fromEntries(Object.entries(lists).map(([k,list])=>[k,list.read()])),note:note.value.trim()};
  };
  const confirmation=stack();
  const preview=guard(async()=>{
    const fields=data(),r=await read('preview',fields);
    if(JSON.stringify(data())!==JSON.stringify(fields))return;
    const accepted=input('verified','','checkbox');
    const commit=primary('Chốt kiểm kê một lần',guard(async()=>{
      if(!accepted.checked)throw new Error('Hãy kiểm tra số dư và xác nhận trước khi chốt.');
      if(JSON.stringify(data())!==JSON.stringify(fields))throw new Error('Số liệu đã thay đổi. Xem trước lại.');
      await save('open',{...fields,stamp:r.stamp,verified:true},'overview','Đã mở sổ theo số dư thực tế.');
    }));
    confirmation.replaceChildren(card(title('Đối chiếu trước khi chốt'),stats(r.totals,['money','inventory','netAssets','initialCapital','accumulatedProfit']),
      r.changed?notice('Chênh lệch với chứng từ nguồn. Kiểm tra ghi chú giải thích.'):null,
      r.totals.accumulatedProfit==null&&notice('Chưa đủ dữ liệu để xác định lãi tích lũy.'),
      text(when(r.initial.asOf)+' · Không cộng lại các chứng từ đã nằm trong số kiểm kê.'),
      detail('Đã bao gồm '+r.initial.refs.length+' chứng từ',...r.initial.refs.map(key=>text(key))),
      ...r.missing.map(notice),
      el('label','fn-check',accepted,'Tôi đã kiểm tra số dư, vốn lịch sử và công nợ.'),commit));
    confirmation.scrollIntoView({block:'nearest'});
  });
  const body=stack(card(title('1. Kiểm tra số dư thực tế'),text('Vốn gốc dùng để đối chiếu. Ghi 0 cho khoản đã kiểm bằng 0. Để trống lịch sử chưa biết.'),
      field('Bắt đầu theo dõi từ lúc (giờ Việt Nam)',asOf),
      grid(...values.elements),lists.accounts.block,
      text('Khi tách tài khoản, tổng ngân hàng lấy từ các dòng chi tiết.')),
    showStock(m.stock,api),
    card(title('2. Đối chiếu công nợ'),text('Số liệu gợi ý dựa trên chứng từ đã lưu. Chỉ giữ phần còn nợ tại thời điểm kiểm kê. Mỗi khoản điền một lần.'),
      ...m.suggested.review.map(i=>notice(i.message)),
      ...Object.entries(lists).filter(([k])=>k!=='accounts').map(([,l])=>l.block),
      field('Ghi chú kiểm kê',note),
      row(button('Lưu nháp',guard(()=>save('draft',data(),'opening','Đã lưu nháp.'))),primary('Xem trước',preview))),confirmation);
  body.addEventListener('input',event=>{
    if(confirmation.contains(event.target))return;
    confirmation.replaceChildren();
    values.controls.bank.disabled=!!lists.accounts.block.querySelector('[name=ref]');
  });
  values.controls.bank.disabled=!!Object.keys(original.accounts??{}).length;
  track('opening',body,data);
  return body;
}
