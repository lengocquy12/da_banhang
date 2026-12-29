export const labels={
  money:'Tiền hiện có',cash:'Tiền mặt',bank:'Ngân hàng',inventory:'Hàng thuộc shop',transit:'Trong đó đang giao',
  cod:'COD chờ về',customerDebt:'Khách còn nợ',supplierDebt:'Nợ nhà cung cấp',advances:'Ứng trước và chờ hoàn',
  otherReceivables:'Phải thu khác',otherAssets:'Tài sản khác',otherPayables:'Phải trả khác',initialCapital:'Vốn gốc lịch sử',
  contributed:'Đã góp thêm',withdrawn:'Đã rút',revenue:'Doanh thu thuần',cogs:'Giá vốn đã bán',expenses:'Chi phí kỳ',
  profit:'Lãi kỳ này',accumulatedProfit:'Lãi tích lũy',netAssets:'Tài sản ròng',available:'Tiền khả dụng',shortfall:'Còn thiếu'
};
export const types={
  opening:'Kiểm kê đầu kỳ',purchase:'Nhập hàng',stock:'Phiếu kho',handover:'Bàn giao',delivered:'Giao thành công',
  return:'Duyệt trả hàng',deposit:'Nhận tiền đơn',refund:'Hoàn khách',settlement:'Đối soát COD',
  income:'Thu khác',expense:'Chi phí',transfer:'Chuyển quỹ',contribute:'Góp vốn',withdraw:'Rút vốn',
  paySupplier:'Trả nhà cung cấp',collect:'Thu hồi phải thu khác',payOther:'Thanh toán nợ khác',adjust:'Đảo chứng từ'
};
export const channels={tiktok_live:'TikTok LIVE',web:'Website',zalo:'Zalo',manual:'Nhập tay',other:'Chung'};
export const funds={purchase:'Nhập hàng',operations:'Vận hành',marketing:'Marketing',reserve:'Dự phòng',personal:'Cá nhân'};
export const amount=value=>value==null?'Chưa rõ':BigInt(value).toLocaleString('vi-VN')+'đ';
export const signed=value=>value!=null&&BigInt(value)>0n?'+'+amount(value):amount(value);
export const orderCode=id=>/^\d+$/.test(id)?'DH'+String(id).padStart(6,'0'):id;
export const when=date=>new Date(date).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',dateStyle:'short',timeStyle:'medium'});
export const local=(date=Date.now())=>new Date(+new Date(date)+7*3600000).toISOString().slice(0,19);
export function el(tag,cls,...items) {
  const node=document.createElement(tag);
  if(cls)node.className=cls;
  node.append(...items.filter(x=>x!=null && x!==false));
  return node;
}
export const box=(cls,...items)=>el('div',cls,...items);
export const row=(...items)=>box('fn-row',...items);
export const grid=(...items)=>box('fn-grid',...items);
export const stack=(...items)=>box('fn-stack',...items);
export const card=(...items)=>el('section','fn-card',...items);
export const title=s=>el('h3','',s);
export const text=s=>el('p','fn-note',s);
export const notice=s=>box('fn-notice',s);
export const strong=s=>el('strong','',s);
export const muted=s=>el('span','fn-note',s);
export const heading=(s,...tools)=>box('fn-heading',title(s),...tools);
export const field=(s,control)=>el('label','fn-field',el('span','',s),control);
export const metric=(name,n,cls='')=>box('fn-stat '+cls,muted(name),el('strong',n!=null&&BigInt(n)<0n?'fn-loss':'',amount(n)));
export const stats=(values,keys)=>box('fn-stats',...keys.map(key=>metric(labels[key],values[key])));
export const pair=(label,value)=>box('fn-pair',el('span','',label),strong(value));
export const detail=(label,...children)=>el('details','fn-more',el('summary','',label),...children);
export function button(label,onclick,cls='') {
  const b=el('button','fn-btn '+cls,label);
  b.type='button';
  b.onclick=onclick;
  return b;
}
export function input(name,value='',type='text',placeholder='') {
  const i=el('input');
  Object.assign(i,{type,name,value:value??'',placeholder,autocomplete:'off',maxLength:100});
  if(type==='number')Object.assign(i,{min:0,max:'9007199254740991',step:1,inputMode:'numeric'});
  return i;
}
export const moneyField=(name,value,placeholder='Chưa rõ')=>input(name,value,'number',placeholder);
export function select(name,choices,value) {
  const i=el('select');i.name=name;
  for(const [k,label] of Object.entries(choices))i.add(new Option(label,k));
  if(value!==undefined)i.value=value;
  return i;
}
export function cashControls(values,names) {
  const controls={},elements=[];
  for(const [key,label] of Object.entries(names)) {
    const i=controls[key]=moneyField(key,values[key]);
    elements.push(field(label,i));
  }
  return {controls,elements,read:()=>Object.fromEntries(Object.entries(controls).map(([k,i])=>[k,i.value]))};
}
export function expandable(label,add,values={},placeholder='Mã đơn') {
  const list=stack(),all=new Set();
  function addLine(key='',amount='') {
    const ref=input('ref',key,'text',placeholder);
    const n=moneyField('amount',amount,'Số tiền');
    const line=box('fn-line',field(placeholder,ref),field('Số tiền (đ)',n),
      button('Bỏ',()=>{all.delete(item);line.remove();list.dispatchEvent(new Event('input',{bubbles:true}));},'fn-sub'));
    const item={ref,n};
    all.add(item);list.append(line);
    list.dispatchEvent(new Event('input',{bubbles:true}));
  }
  for(const [k,v] of Object.entries(values))addLine(k,v);
  return {block:box('fn-subcard',heading(label,button('+ '+add,()=>addLine(),'fn-sub')),list),
    read:()=>{
      const result=new Map();
      for(const {ref,n} of all) {
        if(!ref.value && !n.value)continue;
        if(!ref.value.trim() || !n.value)throw new Error('Nhập đủ mã và số tiền trong mục '+label+'.');
        if(result.has(ref.value.trim()))throw new Error('Mã đã có trong mục '+label+'.');
        result.set(ref.value.trim(),n.value);
      }
      return Object.fromEntries(result);
    }};
}
export function showStock(stock,api) {
  const partNames={good:'Tốt',pending:'Chờ kiểm',bad:'Lỗi',transit:'Đang giao',returning:'Đang hoàn'};
  const rows=stock.lines.map(l=>{
    const breakdown=Object.keys(partNames).filter(k=>l[k].quantity).map(k=>pair(
      partNames[k]+' × '+l[k].quantity,amount(l[k].value)));
    return detail(l.sku+' · '+(l.quantity??'chưa đếm')+' · '+amount(l.value),
      ...breakdown,l.held>0&&text('Đã giữ '+l.held+' trong hàng tốt.'),
      l.notApproved&&text('Loại '+l.notApproved+' món chờ duyệt trả.'),
      button('Xem nhật ký '+l.sku,()=>api.go('stock',{sku:l.sku}),'fn-sub'));
  });
  return card(heading('Giá vốn hàng của shop',button('Mở kho',()=>api.go('stock'),'fn-sub')),
    grid(metric('Tổng giá vốn',stock.value),metric('Trong đó đang giao',stock.transit)),
    text('Tồn đã gồm hàng giữ, đang giao, đang hoàn, chờ kiểm và hàng lỗi thuộc shop.'),
    ...stock.missing.map(notice),rows.length?detail('Xem '+rows.length+' SKU',...rows):text('Chưa có SKU.'));
}
export function entriesList(entries,onSelect) {
  if(!entries.length)return text('Chưa có chứng từ phù hợp.');
  return box('fn-list',...entries.map(({source:s,changes:d})=>{
    const where=[s.order?orderCode(s.order):s.party,s.reference||s.document].filter(Boolean).join(' · ');
    const right=d.money!=='0'?signed(d.money):d.profit!=='0'?signed(d.profit):s.type==='transfer'?amount(s.amount):'—';
    const note=d.money!=='0'?'Tiền thực':d.profit!=='0'?'Lãi':s.type==='transfer'?'Nội bộ':'Không thu chi';
    const b=button('',()=>onSelect(s.key),'fn-record');
    b.append(box('',row(strong(types[s.type]),el('span','fn-tag',channels[s.source]??'Chung')),
      text([when(s.at),where].filter(Boolean).join(' · '))),
      box('fn-value',strong(right),muted(note)),muted('›'));
    return b;
  }));
}
