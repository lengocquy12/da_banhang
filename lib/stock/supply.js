import {check,text,reason} from '../orders/validation.js';
import {splitPending} from './pending.js';
import {previewReceipt} from './sources.js';
import {count,optional,money,times,debt,portion,plus} from './cost.js';
import {stale,code,key,instant,uuid,put,take} from './ledger.js';
import {openingInfo} from './read.js';
import {carry,parcel} from './orders.js';

export function duration(minutes) {
  if(minutes==null) return null;
  check(count(minutes,1)<=525600,'POLICY','Thời hạn giữ tối đa một năm.');
  return minutes;
}
export async function supplier(d,data) {
  const {q,channel}=d;
  const id=text(data.code,40,true);
  check(typeof data.active==='boolean' && id===data.code);
  const [old]=await q('SELECT version FROM stock_suppliers WHERE channel=$1 AND code=$2',[channel,id]);
  stale((old?.version??0)===data.version);
  await q(`INSERT INTO stock_suppliers VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(channel,code) DO UPDATE
     SET name=$3,contact=$4,active=$5,version=$6`,[channel,id,text(data.name,100,true),text(data.contact??'',200),data.active,data.version+1]);
  d.source=id;
}
async function vendor(d,name) {
  const [v]=await d.q('SELECT active FROM stock_suppliers WHERE channel=$1 AND code=$2',[d.channel,text(name,40,true)]);
  check(v?.active,'SUPPLIER','Chọn nhà cung cấp đang sử dụng.');
}
export async function open(d,data,cfg) {
  const {q,channel}=d;
  check(!cfg.startedAt,'OPEN','Kho đã chốt đầu kỳ. Hãy dùng phiếu điều chỉnh có lý do.');
  const {stamp,orders}=await openingInfo(q,channel);
  stale(stamp===data.stamp && data.version===cfg.version);
  const post=d.op==='open';
  if(post) {
    const issues=orders.flatMap(o=>o.issues);
    check(!issues.length,'VARIANT_MISMATCH',issues.join('\n'));
  }
  const at=post?instant(data.startedAt):null;
  const minutes=duration(data.minutes);
  await q(`INSERT INTO stock_settings VALUES($1,$2,$3,$4,$5) ON CONFLICT(channel) DO UPDATE
    SET version=$2,started_at=$3,minutes=$4,opening=$5`,[channel,cfg.version+1,at,minutes,JSON.stringify(data)]);
  if(!post)return;
  d.at=at;
  d.source='Kiểm kê đầu kỳ';
  const {lines}=data;
  check(Array.isArray(lines) && lines.length && new Set(lines.map(l=>l.sku)).size===lines.length,'SKU','Mỗi SKU chỉ kiểm một lần.');
  await d.lock([...lines.map(l=>l.sku),...orders.flatMap(o=>o.lines.map(l=>l.sku)),...(data.external??[]).map(l=>l.sku)]);
  for(const l of lines) {
    const cost=optional(l.cost);
    if(l.good==null) {
      check(!l.pending && !l.bad && cost===null,'UNCHECKED','Cần số đếm hàng tốt của '+l.sku+' hoặc để trống cả giá vốn.');
      continue;
    }
    d.move(l.sku,{cost},b=>{
      for (const k of ['good','pending','bad']) {
        b[k]=count(l[k]??0);
        b[k+'Value']=times(b[k],cost);
      }
    });
  }
  const used=new Set();
  for (const item of data.debts??[]) {
    await vendor(d,item.supplier);
    check(item.sourceKind==null || ['document','note'].includes(item.sourceKind),'OPENING_SOURCE','Cần phân loại đúng nguồn nợ.');
    const id=JSON.stringify([item.supplier,key(item.source)]);
    check(!used.has(id),'DUPLICATE','Chứng từ nợ đầu kỳ đã có.');
    used.add(id);
    debt(item);
  }
  check(orders.length===(data.orders??[]).length,'ORDER','Cần đối chiếu từng đơn xác nhận trước khi bật kho.');
  const dispatched=new Set();
  for(const order of orders) {
    const choice=data.orders.find(o=>o.id===order.id);
    stale(choice?.version===order.version);
    if(['transit','returning'].includes(choice.state)) {
      const source=key(choice.source);
      check(!dispatched.has(source),'DUPLICATE','Hai đơn cũ trùng mã bàn giao. Kiểm tra lại chứng từ.');
      dispatched.add(source);
    }
    await carry(d,order,choice,minutes);
  }
  const external=new Set();
  for(const l of data.external??[]) {
    const ref=JSON.stringify([l.sku,key(l.source)]);
    check(!external.has(ref) && !data.orders?.some(o=>o.source && key(o.source)===key(l.source)),'DUPLICATE','Đã đối chiếu nguồn ngoài '+l.source+'.');
    external.add(ref);
    check(['transit','returning'].includes(l.state));
    await parcel(d,l.sku,count(l.quantity,1),times(l.quantity,optional(l.cost)),text(l.source,100,true),l.state);
  }
}
export async function receipt(d,data,cfg) {
  const {channel,q}=d;
  const {id,version,supplier}=data;
  check(uuid(id));
  await vendor(d,supplier);
  const [old]=await q('SELECT version,posted FROM stock_receipts WHERE channel=$1 AND id=$2 FOR UPDATE',[channel,id]);
  check(!old?.posted,'POSTED','Phiếu này đã nhập kho. Dùng điều chỉnh có liên kết.');
  stale((old?.version??0)===version);
  const posted=d.op==='receipt';
  const external=text(data.external??'',100);
  const result=posted?await previewReceipt(q,channel,data):null;
  if(result?.opening?.kind==='late')d.event=JSON.stringify(['late',supplier,key(result.opening.source)]);
  if (posted) {
    d.at=instant(data.occurredAt);
    check(Date.parse(d.at)>new Date(cfg.startedAt).getTime(),'CUTOFF','Hàng trước hoặc tại mốc đầu kỳ phải đối chiếu và điều chỉnh tại thời điểm hiện tại.');
    if(external) {
      const [dup]=await q('SELECT number FROM stock_receipts WHERE channel=$1 AND supplier=$2 AND posted AND external_key=$3',[channel,supplier,key(external)]);
      check(!dup,'DUPLICATE','Đã nhập chứng từ này của nhà cung cấp tại phiếu '+dup?.number+'.');
    }
    d.reason=text(data.note??'',500);
  }
  const [saved]=await q(`INSERT INTO stock_receipts(channel,id,version,supplier,external_key,posted,data,result)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(channel,id) DO UPDATE SET version=$3,supplier=$4,external_key=$5,
    posted=$6,data=$7,result=$8 RETURNING number`,[channel,id,version+1,supplier,external?key(external):null,posted,
      JSON.stringify(data),posted?JSON.stringify(result):null]);
  d.source='PN'+saved.number+(external?' · '+external:'');
  d.receiptId=id;
  d.answer={receiptNumber:saved.number,id,version:version+1,result};
  if(!posted)return;
  await d.lock(data.lines.map(l=>l.sku));
  for(const [i,l] of data.lines.entries()) {
    d.move(l.sku,{...l,...result.lines[i],supplier,receiptId:id},b=>{
      for(const k of ['good','pending','bad'])put(b,k,l[k],result.lines[i][k+'Value']);
    });
  }
}
export async function adjust(d,data) {
  const {sku,kind,quantity:n,receiptId}=data;
  d.reason=reason(data);
  d.source='Điều chỉnh';
  if(receiptId) {
    check(uuid(receiptId));
    const [r]=await d.q('SELECT number,data FROM stock_receipts WHERE channel=$1 AND id=$2 AND posted',[d.channel,receiptId]);
    check(r?.data.lines.some(l=>l.sku===sku),'RECEIPT','Chọn đúng phiếu nhập của SKU này.');
    d.receiptId=receiptId;
    d.source='Điều chỉnh PN'+r.number;
  }
  await d.lock([sku]);
  const b=d.get(sku);
  stale(data.version===b.version);
  if(kind!=='cost') count(n,kind==='count'?0:1);
  if(kind==='count' && n<b.held || kind==='damage' && b.good-n<b.held) {
    const rows=await d.q('SELECT order_id FROM stock_holds WHERE channel=$1 AND sku=$2 AND quantity>0',[d.channel,sku]);
    check(false,'HELD',sku+' đang giữ '+b.held+' cho '+rows.map(l=>code(l.order_id)).join(', ')+'. Xử lý đơn trước khi giảm.');
  }
  const split=(kind==='pass'||kind==='fail'||kind==='cost'&&data.bucket==='pending')?
    await splitPending(d.q,d.channel,b):null;
  const detail={kind,receiptId,cost:data.cost,bucket:data.bucket,quantity:n};
  d.move(sku,detail,row=>{
    if(kind==='count') {
      check(row.good!==n,'QUANTITY','Số đếm chưa thay đổi.');
      if(row.good===null) {row.good=0;row.goodValue=0;}
      if(n>row.good) put(row,'good',n-row.good,times(n-row.good,optional(data.cost)));
      else if(n<row.good) take(row,'good',row.good-n);
    } else if(kind==='cost') {
      const k=data.bucket;
      check(['good','pending','bad'].includes(k) && row[k]>0 && row[k+'Value']===null && (k!=='pending'||!split.parts.length),
        'COST','Chỉ bổ sung vốn cho nhóm chưa biết và không còn hàng hoàn chờ kiểm.');
      row[k+'Value']=times(row[k],money(data.cost));
    } else if(kind==='damage') put(row,'bad',n,take(row,'good',n));
    else if(kind==='recover') put(row,'good',n,take(row,'bad',n));
    else if(kind==='discard') take(row,'bad',n);
    else if(kind==='pass'||kind==='fail') {
      check(n<=split.qty,'LIMIT','Hàng hoàn cần kiểm theo đúng dòng xuất gốc.');
      const cost=portion(split.value,n,split.qty);
      detail.cost=cost;
      put(row,kind==='pass'?'good':'bad',n,take(row,'pending',n,cost));
      const remaining=n===split.qty?0:cost===null?null:money(split.value-cost);
      row.pendingValue=plus(remaining,split.returnValue);
    } else check(false);
  });
}
