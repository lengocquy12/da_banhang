import {amount,labels,when,local,el,box,row,grid,stack,card,title,text,notice,strong,muted,
  heading,field,metric,stats,pair,detail,button,input,cashControls,expandable,showStock,entriesList} from './ui.js';
import { ledger, debts, fundPanel } from './operations.js';
import { daily } from './day.js';

const tabs={overview:'Tổng quan',opening:'Kiểm kê đầu kỳ',ledger:'Sổ thu chi',debts:'Công nợ',funds:'Quỹ',day:'Chốt ngày'};
const primary=(s,fn)=>button(s,fn,'fn-primary');
const mapAmounts=values=>Object.entries(values??{}).map(([k,n])=>pair(k,amount(n)));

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
  let current,writing=false,action;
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
      model=await api.call('finance','snapshot');
      action=null;
      show(navigate);
      message(success);
    } finally {writing=false;section.inert=false;}
  }
  const read=(op,data)=>api.call('finance',op,{...data,version:model.version});
  const refresh=guard(async()=>{model=await api.call('finance','snapshot');show(current);message('Đã cập nhật sổ.');});
  function show(name,params={}) {
    current=Object.hasOwn(tabs,name)?name:'overview';
    message('');
    nav.replaceChildren(...Object.entries(tabs).map(([key,label])=>{
      const b=button(label,()=>show(key));
      if(current===key)b.setAttribute('aria-current','page');
      return b;
    }));
    const ui={model,api,show,save,read,refresh,guard,message};
    const pages={overview,opening,ledger,debts,funds:fundPanel,day:daily};
    content.replaceChildren(!model.opened && !['opening','overview'].includes(current)?start(ui):pages[current](ui,params));
  }
  const pending=api.params?.key && model.review.some(r=>r.key===api.params.key);
  show(pending?'debts':api.params?.tab,api.params);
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
  const summary=box('fn-summary',box('fn-total',muted('Tài sản ròng'),strong(amount(t.netAssets)),
    text('Vốn gốc '+amount(t.initialCapital)+' · Từ '+when(m.opening.asOf))),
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
  return stack(box('fn-heading',title('Dòng tiền và vốn'),row(button('Làm mới',refresh,'fn-sub'),primary('+ Ghi thu chi',()=>show('ledger',{new:true})))),
    summary,warning.length?box('fn-warning',row(strong(warning.length+' mục cần kiểm tra'),button('Xem chi tiết',()=>show('debts'),'fn-sub')),text(warning[0])):null,
    box('fn-two',formula,results),limits,
    card(heading('Chứng từ gần nhất',button('Xem tất cả',()=>show('ledger'),'fn-sub')),
      entriesList(m.journal.slice(-5).reverse(),key=>show('ledger',{key}))),
    showStock(m.stock,api));
}

function opening({model:m,show,read,save,guard,api}) {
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
  return body;
}
