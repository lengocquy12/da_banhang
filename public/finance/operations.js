import {amount,signed,labels,types,channels,orderCode,when,local,el,box,row,grid,stack,card,title,text,notice,strong,muted,
  heading,field,stats,pair,detail,button,input,moneyField,select,cashControls,entriesList,funds} from './ui.js';

const primary=(s,fn)=>button(s,fn,'fn-primary');
const accounts={cash:'Tiền mặt',bank:'Ngân hàng'};
const categories={shipping:'Giao hàng',returns:'Hoàn hàng',packaging:'Bao bì',advertising:'Quảng cáo',payment:'Phí thanh toán',tax:'Thuế',other:'Chi phí khác'};
const entries=['expense','income','transfer','contribute','withdraw','paySupplier','collect','payOther'];
const openOrder=(api,id)=>/^\d+$/.test(id)?button('Mở '+orderCode(id),()=>api.go('order',{id:Number(id)}),'fn-sub'):null;
const only=(map,keys)=>Object.fromEntries(keys.map(k=>[k,map[k]]));
const atTime=()=>{
  const at=input('at',local(),'datetime-local');
  at.step=1;
  return at;
};

function entryForm({model,save,guard,show},params={}) {
  const reversal=params.reverse,external=params.external;
  const type=select('type',only(types,entries),params.type??'expense');
  const value=moneyField('amount','','VND');
  const account=select('account',accounts);
  const bank=input('accountName','','text','Tên quỹ ngân hàng');
  const party=input('party','','text','Người nhận hoặc người trả');
  const at=atTime();
  const reference=input('reference','','text','Mã duy nhất');
  const note=input('note');note.maxLength=240;
  const fee=moneyField('fee','0');
  const category=select('category',categories);
  const payments=Object.fromEntries(Object.entries(model.outstanding.supplierDebt).map(([k,v])=>[k,k+' · '+amount(v)]));
  const purchase=select('purchase',payments,params.purchase);
  const extra=stack(),method=grid();
  function update() {
    const v=type.value;
    const controls=[field('Từ quỹ',account)];
    if(v==='transfer')controls.push(field('Đến quỹ',strong(account.value==='cash'?'Ngân hàng':'Tiền mặt')));
    else controls[0]=field(['income','contribute','collect'].includes(v)?'Quỹ nhận':'Quỹ chi',account);
    if(v==='transfer'||account.value==='bank')controls.push(field('Tên tài khoản',bank));
    method.replaceChildren(...controls);
    extra.replaceChildren();
    if(external==='cod')extra.append(field('Phí khấu trừ (đ)',fee));
    if(v==='expense')extra.append(field('Nhóm chi phí',category),text('Chỉ nhập phí chưa được phân bổ vào giá nhập hoặc khấu trừ trong COD.'));
    if(v==='income'&&!external)extra.append(text('Thu khác bù trừ chi phí. Tiền khách chuyển và COD phải ghi tại đơn hoặc đợt đối soát.'));
    if(v==='paySupplier')extra.append(Object.keys(payments).length?field('Phiếu còn nợ',purchase):notice('Không có phiếu còn nợ.'));
    if(v==='collect')extra.append(text('Chỉ thu hồi phải thu khác đầu kỳ. Khoản khách mua hàng cần thu trên đơn gốc.'));
    if(v==='withdraw'&&!external)extra.append(text('Chỉ ghi số đã rút. Hạn mức dự kiến '+amount(model.plan.limits?.withdraw)+'.'));
  }
  if(external) {
    type.value=external==='advances'?'withdraw':'income';
    party.value=params.refersTo;
    if(external==='cod')account.value='bank';
  }
  if(model.accounts && Object.keys(model.accounts).length===1)bank.value=Object.keys(model.accounts)[0];
  type.onchange=update;account.onchange=update;update();
  if(reversal)party.value=reversal.party??'';
  const verify=input('verified','','checkbox');
  const submit=guard(async()=>{
    if(!verify.checked)throw new Error('Xác nhận đã thu hoặc chi thực tế trước khi ghi sổ.');
    if(!at.value)throw new Error('Chọn ngày giờ Việt Nam.');
    const record={party:party.value,reference:reference.value,note:note.value,at:at.value+'+07:00'};
    if(reversal)Object.assign(record,{type:'adjust',original:reversal.key,reason:note.value});
    else {
      Object.assign(record,{type:type.value,account:account.value,amount:value.value});
      if(account.value==='bank'||type.value==='transfer')record.accountName=bank.value;
      if(type.value==='expense')record.category=category.value;
      if(type.value==='transfer')record.to=account.value==='cash'?'bank':'cash';
      if(type.value==='paySupplier')record.purchase=purchase.value;
      if(external)Object.assign(record,{type:'external',external,refersTo:params.refersTo,fee:fee.value});
    }
    if(!record.party.trim()||!record.reference.trim())throw new Error('Nhập đối tượng và mã chứng từ.');
    await save('entry',record,'ledger','Đã ghi sổ. Xem chứng từ để kiểm tra.');
  });
  return card(heading(reversal?'Đảo chứng từ '+reversal.document:'Ghi thu chi',button('Đóng',()=>show('ledger'),'fn-sub')),
    reversal?notice('Ghi bút toán ngược '+amount(reversal.amount)+' và giữ chứng từ gốc. Sau đó ghi lại phiếu đúng.'):
      stack(grid(external?text('Khoản đầu kỳ · '+params.refersTo):field('Loại giao dịch',type),
        field(external==='cod'?'Tiền gốc thu hộ (đ)':'Số tiền (đ)',value)),method,extra),
    grid(field('Ngày giờ Việt Nam',at),field('Đối tượng',party),field('Mã chứng từ',reference),
      field(reversal?'Lý do điều chỉnh':'Ghi chú',note)),
    el('label','fn-check',verify,'Đã kiểm tra tiền thực tế và chứng từ.'),row(primary(reversal?'Xác nhận đảo phiếu':'Ghi sổ',submit)));
}

function transaction(ui,item) {
  const {api,model:m,show}=ui;
  if(!item)return notice('Không thấy chứng từ trong kỳ hiện tại.');
  const {source:s,changes:d}=item;
  const original=m.journal.find(i=>i.source.key===s.original);
  const reversed=m.journal.find(i=>i.source.original===s.key);
  const rows=[
    ['Mã nguồn',s.key],['Ngày phát sinh',when(s.at)],['Ngày ghi nhận',when(s.recordedAt)],['Người ghi',s.actor],
    ['Nguồn',channels[s.source]??'Chung'],['Phiên LIVE',s.roomId],['Đơn hàng',s.order&&orderCode(s.order)],
    ['Phiên bản đơn',s.orderVersion],['Dòng xuất',s.position],['SKU',s.sku],['Số lượng',s.quantity],
    ['Giá trị',s.amount!=null&&amount(s.amount)],['Giá vốn',s.cost!=null&&amount(s.cost)],['Phải trả',s.payable!=null&&amount(s.payable)],
    ['Đã trả',s.paid!=null&&amount(s.paid)],['Phí trả riêng',s.inboundPaid!=null&&amount(s.inboundPaid)],
    ['Tiền gốc',s.gross!=null&&amount(s.gross)],['Phí',s.fee!=null&&amount(s.fee)],['Thực nhận',s.net!=null&&amount(s.net)],
    ['Đối tượng',s.party],['Mã tham chiếu',s.reference],['Quỹ',accounts[s.account]],['Quỹ đến',accounts[s.to]],
    ['Tài khoản',s.accountName],['Nhóm chi',categories[s.category]],['Phiếu nhập',s.purchase],['Chứng từ gốc',s.original],
    ['Khoản đầu kỳ',s.refersTo],['Lý do',s.reason],['Ghi chú',s.note],['Đã đối chiếu',s.resolved?.reason]
  ];
  return card(heading(types[s.type]+' · '+s.document,button('Đóng',()=>show('ledger'),'fn-sub')),
    box('fn-two',box('fn-subcard',title('Chứng từ'),...rows.filter(([,v])=>v!=null&&v!==false&&v!=='').map(([k,v])=>pair(k,String(v)))),
      box('fn-subcard',title('Biến động'),...Object.keys(labels).filter(k=>Object.hasOwn(d,k)&&d[k]!=='0')
        .map(k=>pair(labels[k],signed(d[k]))),
        ...((s.lines??[]).map(l=>pair(l.sku,amount(l.value)))))),
    row(openOrder(api,s.order),s.stockNo&&button('Mở kho',()=>api.go('stock'),'fn-sub'),
      s.type==='settlement'&&button('Xem đối soát',()=>api.go('pay'),'fn-sub'),
      s.type==='opening'&&button('Xem kiểm kê',()=>show('opening'),'fn-sub'),
      original&&button('Xem chứng từ gốc',()=>show('ledger',{key:s.original}),'fn-sub'),
      reversed&&button('Xem dòng đã liên kết',()=>show('ledger',{key:reversed.source.key}),'fn-sub'),
      s.key.startsWith('FIN:')&&s.type!=='adjust'&&!reversed&&button('Điều chỉnh',()=>show('ledger',{reverse:s}))));
}

export function ledger(ui,params={}) {
  const {model:m,show,refresh}=ui;
  const source=select('source',{'':'Tất cả nguồn',...channels});
  const kind=select('type',{'':'Tất cả loại',...types});
  const from=input('from','','date'),to=input('to','','date');
  const search=input('search','','search','Mã đơn, đối tượng, phiếu…');
  const list=stack();
  function filter() {
    const query=search.value.trim().toLocaleLowerCase('vi');
    const rows=m.journal.filter(({source:s})=>{
      const date=local(s.at).slice(0,10);
      return (!from.value||date>=from.value)&&(!to.value||date<=to.value)&&(!kind.value||kind.value===s.type)
        && (!source.value||source.value===(s.source??'other'))&&(!query||
          [s.key,s.document,s.party,s.reference,s.order&&orderCode(s.order),s.sku,s.note,s.roomId].join(' ').toLocaleLowerCase('vi').includes(query));
    }).reverse();
    list.replaceChildren(text(rows.length+' chứng từ · Lọc ngày phát sinh theo giờ Việt Nam'),
      entriesList(rows,key=>{show('ledger',{key});}));
  }
  for(const control of [source,kind,from,to,search])control.oninput=filter;
  filter();
  return stack(params.new||params.reverse?entryForm(ui,params):null,
    params.key&&transaction(ui,m.journal.find(r=>r.source.key===params.key)),
    card(heading('Sổ thu chi',row(button('Làm mới',refresh,'fn-sub'),primary('+ Ghi thu chi',()=>show('ledger',{new:true})))),
      grid(field('Từ ngày',from),field('Đến ngày',to),field('Nguồn',source),field('Loại',kind),field('Tìm chứng từ',search)),list));
}

function reviewItem(item,{api,save,guard}) {
  const e=item.source;
  const head=stack(strong(e?.document??item.key),text(item.message),openOrder(api,item.order));
  if(!item.canResolve)return box('fn-subcard',head);
  const decision=select('decision',item.canExclude?{count:'Ghi riêng vào sổ',included:'Đã có trong đầu kỳ'}:{count:'Ghi riêng vào sổ'});
  const note=input('reason','','text','Ghi căn cứ đối chiếu');
  const isPurchase=e.type==='purchase';
  const pay=cashControls(e,{payable:'Phải trả',paid:'Đã trả',inboundPaid:'Phí trả riêng'});
  const method=select('account',{'':'Chọn quỹ',...accounts},e.account);
  const bank=input('accountName',e.accountName);
  if(isPurchase) {
    for(const [k,i] of Object.entries(pay.controls))i.disabled=e[k]!=null;
    method.disabled=!!e.account;
  }
  const submit=guard(async()=>{
    const result={decision:decision.value,reason:note.value,key:item.key};
    if(isPurchase&&decision.value==='count')result.payment={...pay.read(),account:method.value,accountName:bank.value};
    await save('resolve',result,'debts','Đã lưu quyết định đối chiếu.');
  });
  return box('fn-subcard',head,text(when(e.at)+' · '+e.reference+' · '+amount(e.amount??e.gross)),
    isPurchase&&grid(...pay.elements,field('Quỹ',method),field('Tên tài khoản',bank)),
    grid(field('Cách xử lý',decision),field('Lý do',note)),row(button('Lưu đối chiếu',submit)));
}

export function debts(ui) {
  const {api,model:m,show,refresh}=ui;
  const groups={cod:'COD đang chờ',customerDebt:'Khách còn nợ',advances:'Tiền khách ứng trước',refunds:'Chờ hoàn khách',supplierDebt:'Nợ nhà cung cấp'};
  return stack(card(heading('Cần đối chiếu',button('Làm mới',refresh,'fn-sub')),
      !m.review.length&&!m.missing.length?text('Chưa có khoản cần xử lý.'):null,...m.missing.map(notice),
      ...m.review.map(i=>reviewItem(i,ui)),
      m.decisions?.length?detail('Đã đối chiếu '+m.decisions.length+' khoản',...m.decisions.map(d=>
        pair(d.key+' · '+(d.decision==='count'?'Ghi riêng':'Đã kiểm kê'),d.reason+' · '+d.actor))):null),
    box('fn-two',...Object.entries(groups).map(([k,label])=>{
      const items=Object.entries(m[k]??m.outstanding[k]);
      return card(title(label),!items.length&&text('Không có số dư.'),
        ...items.map(([key,n])=>box('fn-pair',strong(amount(n)),k==='supplierDebt'?
          button('Trả '+key,()=>show('ledger',{new:true,type:'paySupplier',purchase:key}),'fn-sub'):
          openOrder(api,key)??button((k==='advances'||k==='refunds'?'Hoàn ':'Thu ')+key,()=>show('ledger',
            {new:true,external:k==='refunds'?'advances':k,refersTo:key}),'fn-sub'))),
        k==='cod'&&items.length>0&&button('Đối soát COD',()=>api.go('pay'),'fn-sub'));
    }),card(title('Khoản khác'),...['otherReceivables','otherPayables'].map(k=>pair(labels[k],amount(m.totals[k]))),
      row(button('Thu hồi',()=>show('ledger',{new:true,type:'collect'}),'fn-sub'),
        button('Trả nợ',()=>show('ledger',{new:true,type:'payOther'}),'fn-sub')))));
}

export function fundPanel({model:m,save,read,guard}) {
  const cfg=m.config??{},table=box('fn-funds'),rows={};
  const rateTotal=strong(''),result=stack();
  const min=moneyField('minimumReserve',cfg.minimumReserve),upcoming=moneyField('upcoming',cfg.upcoming);
  table.append(...['Quỹ','Tỷ lệ %','Ngân sách đầu kỳ (đ)'].map(label=>muted(label)));
  for(const [k,name] of Object.entries(funds)) {
    const rate=moneyField('rate-'+k,cfg.rates?.[k],'0–100'),initial=moneyField('fund-'+k,cfg.funds?.[k]);
    initial.min='-9007199254740991';rate.max='100';
    rate.setAttribute('aria-label','Tỷ lệ '+name);initial.setAttribute('aria-label','Ngân sách '+name);
    rows[k]={rate,initial};table.append(strong(name),rate,initial);
  }
  const readValues=key=>Object.fromEntries(Object.entries(rows).map(([k,v])=>[k,v[key].value]));
  const data=()=>({minimumReserve:min.value,upcoming:upcoming.value,rates:readValues('rate'),funds:readValues('initial')});
  function update() {
    const ratio=Object.values(readValues('rate')).reduce((n,v)=>n+Number(v),0);
    rateTotal.textContent='Tổng tỷ lệ '+ratio+'%';
    rateTotal.className=ratio===100?'fn-positive':'fn-loss';
  }
  table.oninput=update;update();
  function preview(plan) {
    const limits=stack();
    if(plan.limits) {
      const buy=moneyField('purchase',plan.limits.purchase),draw=moneyField('withdraw',plan.limits.withdraw);
      const summary=box('');
      const explain=p=>summary.replaceChildren(text('Hai khoản dùng chung '+amount(p.pool)+' sau khi giữ ngân sách vận hành và marketing.'));
      let turn=0;
      for(const i of [buy,draw])i.onchange=guard(async()=>{
        const current=++turn;
        const res=await read('plan',{...data(),[i.name]:i.value});
        if(current!==turn||!res.limits)return;
        buy.value=res.limits.purchase;draw.value=res.limits.withdraw;explain(res);
      });
      explain(plan);
      limits.append(title('Cân đối nhập và rút'),summary,
        grid(field('Dự kiến nhập (đ)',buy),field('Dự kiến rút (đ)',draw)),text('Đổi một số rồi rời ô để tính lại khoản còn lại. Đây là dự toán, không tự chuyển tiền.'));
    } else limits.append(notice('Chưa đủ thông tin để đề xuất số nhập và rút. Kiểm tra số dư, công nợ và cấu hình quỹ.'));
    result.replaceChildren(card(title('Kế hoạch phân bổ'),
      stats(plan,['available','shortfall']),pair('Lợi nhuận có thể phân bổ',amount(plan.distributable)),
      pair('Dự phòng giữ lại',amount(plan.reserve)),
      ...Object.entries(funds).map(([k,label])=>box('fn-pair',strong(label),box('fn-value',
        strong(amount(plan.remaining?.[k])),muted('Phân bổ '+amount(plan.allocation?.[k]))))),limits));
  }
  preview(m.plan);
  return box('fn-two',card(title('Cấu hình năm quỹ'),text('Nhập đủ năm mức, kể cả 0. Chỉ phân bổ lợi nhuận đã thu. Khoản chờ COD và khách còn nợ chưa được chia.'),
    table,rateTotal,grid(field('Dự phòng tối thiểu (đ)',min),field('Khoản sắp chi khác (đ)',upcoming)),
    text('Loại trừ khoản nợ hoặc tiền phải hoàn đã ghi trong sổ. Dự phòng lấy mức cao hơn giữa quỹ và số tối thiểu.'),
    row(button('Xem trước',guard(async()=>preview(await read('plan',data())))),
      primary('Lưu cấu hình',guard(()=>save('policy',data(),'funds','Đã lưu cấu hình quỹ. Không có chuyển tiền.'))))),result);
}
