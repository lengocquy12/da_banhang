import { check } from '../orders/validation.js';
import { changes } from './index.js';
import { planFunds } from './planning.js';
import { integer, plus, purchaseInfo } from './sources.js';

export const fields=['cash','bank','initialCapital','contributed','withdrawn','otherAssets','otherPayables','otherReceivables'];
const labels={cash:'tiền mặt',bank:'tài khoản',initialCapital:'vốn gốc',contributed:'vốn góp thêm',withdrawn:'vốn đã rút',
  otherAssets:'tài sản khác',otherPayables:'nghĩa vụ khác',otherReceivables:'phải thu khác'};
const mapValues=(obj,fn)=>Object.fromEntries(Object.entries(obj??{}).map(([k,v])=>[k,fn(v)]));
const sumMap=map=>plus(...map.values());
const mapOf=obj=>new Map(Object.entries(mapValues(obj,integer)));
const val=(map,key)=>map.get(key)??0n;
const set=(map,key,n)=>n===0n?map.delete(key):map.set(key,n);
const smaller=(a,b)=>a<b?a:b;
const positive=n=>n>0n?n:0n;
const negate=n=>n===null?null:-n;
const kinds=['cod','customerDebt','advances','supplierDebt'];
function orderAmounts(outstanding,key) {
  return {advances:val(outstanding.advances,key),cod:val(outstanding.cod,key),customerDebt:val(outstanding.customerDebt,key)};
}

// Cọc chưa phân bổ vẫn là nghĩa vụ. Bán một phần chỉ tiêu cọc cho phần đã giao.
// Duyệt trả giảm khoản thu hộ còn chờ trước, phần thừa mới phải hoàn.
function allocation(outstanding,order,amount,capacity,priority) {
  const before=orderAmounts(outstanding,order);
  let {advances,cod,customerDebt}=before;
  if(amount>0n) {
    const credit=smaller(advances,amount);
    const send=smaller(positive(capacity-cod),amount-credit);
    advances-=credit;
    cod+=send;
    customerDebt+=amount-credit-send;
  } else {
    let left=-amount;
    if(priority==='customer') {
      const toCustomer=smaller(customerDebt,left);
      customerDebt-=toCustomer;
      left-=toCustomer;
    }
    const toCod=smaller(cod,left);
    cod-=toCod;
    left-=toCod;
    const toCustomer=smaller(customerDebt,left);
    customerDebt-=toCustomer;
    advances+=left-toCustomer;
  }
  const delta={};
  for(const [key,after] of Object.entries({advances,cod,customerDebt})) {
    delta[key]=after-before[key];
    set(outstanding[key],order,after);
  }
  return delta;
}

function cashChange(source,byKey,dues) {
  const {type,account,to,amount,purchase,original}=source;
  if(source.external && type!=='adjust') {
    const {external:k,refersTo:key}=source;
    set(dues[k],key,val(dues[k],key)-amount);
    if(k==='advances')return {[account]:-amount,advances:-amount};
    if(k==='cod')return {[account]:integer(source.net),cod:-amount,expenses:integer(source.fee)};
    return {[account]:amount,customerDebt:-amount};
  }
  switch(type) {
    case 'expense': return {[account]:-amount,expenses:amount};
    case 'income': return {[account]:amount,expenses:-amount};
    case 'contribute': return {[account]:amount,contributed:amount};
    case 'withdraw': return {[account]:-amount,withdrawn:amount};
    case 'transfer': return {[account]:-amount,[to]:amount};
    case 'paySupplier':
      set(dues.supplierDebt,purchase,val(dues.supplierDebt,purchase)-amount);
      return {[account]:-amount,supplierDebt:-amount};
    case 'collect': return {[account]:amount,otherReceivables:-amount};
    case 'payOther': return {[account]:-amount,otherPayables:-amount};
    case 'adjust': {
      const row=byKey.get(original);
      check(row,'REFERENCE','Cần chứng từ thu chi gốc.');
      if(row.source.type==='paySupplier') {
        const key=row.source.purchase;
        set(dues.supplierDebt,key,val(dues.supplierDebt,key)+amount);
      }
      if(row.source.external) {
        const {external:k,refersTo:key}=row.source;
        set(dues[k],key,val(dues[k],key)+amount);
      }
      return mapValues(row.changes,negate);
    }
    default: throw new Error('Chứng từ thu chi không hợp lệ.');
  }
}
function ledger(input,events) {
  const {orders,current}=input;
  const journal=[],byKey=new Map(),totals=changes({}),banks=new Map();
  const missing=new Set(current.missing),review=input.review.filter(r=>!(input.opening && r.openingDebt));
  const settled=new Map(),opening=input.opening??{};
  const dues=Object.fromEntries(kinds.map(k=>[k,mapOf(opening[k])]));
  for(const [order,n] of mapOf(opening.refunds)) set(dues.advances,order,val(dues.advances,order)+n);
  for(const [name,balance] of mapOf(opening.accounts)) banks.set(name,balance);
  if(integer(opening.bank)>0n && !banks.size) banks.set('Ngân hàng',integer(opening.bank));
  function post(source,delta) {
    const row=changes(delta);
    for(const k of Object.keys(totals)) totals[k]=plus(totals[k],row[k]);
    if(source.type!=='opening' && row.bank) {
      const name=source.accountName||'Ngân hàng';
      banks.set(name,val(banks,name)+row.bank);
    }
    const line={source,changes:row};
    journal.push(line);byKey.set(source.key,line);
  }
  if(input.opening) {
    const initial={};
    for(const key of fields) {
      initial[key]=integer(opening[key]);
      if(initial[key]===null) missing.add('Chưa kiểm kê '+labels[key]);
    }
    post({key:'opening',type:'opening',at:opening.asOf,recordedAt:opening.recordedAt??opening.asOf,
      actor:opening.actor,document:'Kiểm kê đầu kỳ',note:opening.note,source:null,order:null,roomId:null},
      {...initial,inventory:integer(opening.inventory),transit:integer(opening.transit),
        ...Object.fromEntries(kinds.map(k=>[k,sumMap(dues[k])]))});
  } else {
    dues.supplierDebt=mapOf(input.debts);
  }
  for(const e of events) {
    const {key,order,type,amount,cost,account}=e;
    const o=orders.get(order);
    const warn=message=>review.push({key,order,message});
    const capacity=()=>positive((o?.cod??0n)-val(settled,order));
    if(e.external) {
      post(e,cashChange(e,byKey,dues));
    } else if(type==='purchase') {
      const problem=purchaseInfo(e);
      if(problem) { warn(problem+' · '+e.document);continue; }
      const payment=e.paid+e.inboundPaid;
      const debt=e.payable-e.paid;
      if(debt>0n) {
        const name=dues.supplierDebt.has(e.document)?e.document+' · Kho '+e.stockNo:e.document;
        dues.supplierDebt.set(name,debt);
      }
      if(!e.late && e.payable+e.inboundPaid!==e.amount && !e.resolved)
        warn(e.document+' · Giá vốn khác số phải trả và phí mua riêng. Đối chiếu hóa đơn.');
      post(e,{inventory:e.amount,supplierDebt:debt,...(payment?{[account]:-payment}:{})});
    } else if(type==='handover'||type==='stock') {
      const expense=e.operation==='adjust'&&e.inventoryDelta<0n?-e.inventoryDelta:0n;
      post(e,{inventory:e.inventoryDelta,transit:e.transitDelta,expenses:expense});
    } else if(type==='deposit') {
      post(e,{[account]:amount,...allocation(dues,order,-amount,capacity(),'customer')});
    } else if(type==='refund') {
      const applicable=smaller(val(dues.advances,order),amount);
      if(applicable<amount) warn(e.document+' · Kiểm tra nghĩa vụ hoàn đầu kỳ.');
      if(e.key.startsWith('COD-OUT:'))settled.set(order,val(settled,order)-amount);
      post(e,{[account]:-amount,...allocation(dues,order,applicable,capacity())});
    } else if(type==='delivered'||type==='return') {
      const sale=type==='delivered';
      const revenue=sale?amount:-amount;
      const cogs=sale?cost:negate(cost);
      if(cost===null) missing.add(e.document+' · '+e.sku+' chưa biết vốn xuất');
      post(e,{revenue,cogs,inventory:negate(cogs),transit:sale?negate(cost):0n,
        ...allocation(dues,order,revenue,capacity())});
    } else if(type==='settlement') {
      if(e.gross>val(dues.cod,order)) warn(e.document+' · Vượt số COD đang chờ, kiểm tra lại mốc kiểm kê.');
      settled.set(order,val(settled,order)+e.gross);
      post(e,{[account]:e.net,expenses:e.fee,...allocation(dues,order,-e.gross,capacity())});
    } else post(e,cashChange(e,byKey,dues));
  }
  const refunds={};
  const advances={};
  for(const [key,n] of dues.advances) {
    const o=orders.get(key);
    let due=integer(opening.refunds?.[key])??0n;
    if(o) due=positive((o.collected??0n)-o.total);
    due=smaller(due,n);
    if(due) refunds[key]=due;
    if(n>due) advances[key]=n-due;
  }
  const outstanding=mapValues(dues,map=>Object.fromEntries(map));
  // Lãi kỳ lấy từ giao dịch. Vốn hàng hiện còn thuộc shop do tồn vật lý đã
  // đối chiếu quyết định, kể cả khi đã bổ sung một giá vốn còn thiếu trước đó.
  const final=changes({...totals,inventory:current.value,transit:current.transit});
  if(input.opening && (final.cash<0n || final.bank<0n || [...banks.values()].some(n=>n<0n)))
    review.push({key:'balance',message:'Có quỹ hoặc tài khoản âm. Kiểm tra số đầu kỳ và chứng từ chi.'});
  if(Object.values(outstanding.supplierDebt).some(n=>n<0n))
    review.push({key:'supplier',message:'Số đã trả vượt nợ nhà cung cấp.'});
  if(final.netAssets===null||final.profit===null||missing.size) final.accumulatedProfit=null;
  return {totals:final,outstanding,accounts:Object.fromEntries(banks),refunds,advances,
    journal,missing:[...missing],review};
}

export function openingSuggestions(input) {
  const history=ledger(input,input.events);
  return {...history.outstanding,advances:history.advances,refunds:history.refunds,review:history.review};
}
export function calculatePlan(report,config={},proposal={}) {
  const policy={minimumReserve:integer(config.minimumReserve),upcoming:integer(config.upcoming),
    rates:config.rates?mapValues(config.rates,integer):null};
  const plan=planFunds(report,config.funds?mapValues(config.funds,integer):null,policy);
  if(report.review.some(r=>r.canResolve)) {
    plan.available=plan.shortfall=plan.distributable=plan.allocation=plan.remaining=null;
  }
  if(report.review.length || report.missing.length) {
    plan.limits=null;
    plan.missing.push('Cần hoàn tất đối chiếu và bổ sung số liệu trước khi đề xuất hạn mức');
  }
  if(plan.limits) {
    const {remaining:r,available}=plan;
    const pool=positive(available-positive(r.operations)-positive(r.marketing));
    const maxBuy=smaller(pool,positive(r.purchase)),maxDraw=smaller(pool,positive(r.personal));
    plan.pool=pool;
    plan.maximum={purchase:maxBuy,withdraw:maxDraw};
    if(proposal.withdraw!=null) {
      const draw=smaller(maxDraw,integer(proposal.withdraw));
      plan.limits={withdraw:draw,purchase:smaller(maxBuy,pool-draw)};
    } else if(proposal.purchase!=null) {
      const buy=smaller(maxBuy,integer(proposal.purchase));
      plan.limits={purchase:buy,withdraw:smaller(maxDraw,pool-buy)};
    }
  }
  return plan;
}

export function prepare(input,rows) {
  // Mốc dựa trên tập khóa đã kiểm kê, không so sánh timestamp để loại trừ.
  // Cùng một giây với mốc vẫn là nghiệp vụ mới nếu khóa chưa được ghi nhận.
  input.events.sort((a,b)=>Date.parse(a.recordedAt)-Date.parse(b.recordedAt));
  for(const e of input.events) {
    const o=input.orders.get(e.order);
    if(!o) continue;
    if(e.type==='return'||e.operation==='approveFail') o.total-=e.amount;
    if(e.type==='deposit'||e.type==='refund'||e.type==='settlement')
      o.collected=(o.collected??0n)+(e.type==='refund'?-e.amount:e.gross??e.amount);
  }
  const opening=rows.find(r=>r.op==='open')?.data;
  const version=rows.at(-1)?.version??0;
  const base={version,opened:!!opening,stock:input.current,stamp:input.stamp};
  if(!opening) {
    const totals=mapValues(changes({}),()=>null);
    return {...base,totals:{...totals,inventory:input.current.value,transit:input.current.transit},
      plan:{available:null,limits:null,shortfall:null,missing:[]},journal:[],review:input.review,
      outstanding:{advances:{},cod:{},supplierDebt:{},customerDebt:{}},
      missing:['Chưa chốt kiểm kê tài chính',...input.current.missing],suggested:openingSuggestions(input),
      draft:rows.findLast(r=>r.op==='draft')?.data};
  }
  const included=new Set(opening.refs);
  const decisions=new Map(rows.filter(r=>r.op==='resolve').map(r=>[r.data.key,r]));
  const events=[];
  const pending=[];
  for(const e of input.events) {
    if(included.has(e.key))continue;
    const choice=decisions.get(e.key);
    if(choice?.data.decision==='included') continue;
    const late=Math.floor(Date.parse(e.at)/1000)<Math.floor(Date.parse(opening.asOf)/1000);
    if(choice) {
      const d=choice.data;
      e.resolved={reason:d.reason,actor:choice.actor,recordedAt:new Date(choice.recorded_at).toISOString()};
      if(d.payment) Object.assign(e,{account:d.payment.account,accountName:d.payment.accountName,
        payable:integer(d.payment.payable),paid:integer(d.payment.paid),inboundPaid:integer(d.payment.inboundPaid)});
    } else {
      const problem=e.type==='purchase'&&purchaseInfo(e);
      const mismatch=e.type==='purchase' && !problem && !e.late && e.payable+e.inboundPaid!==e.amount;
      if(late || problem || mismatch) {
        pending.push({key:e.key,order:e.order,source:e,canResolve:true,canExclude:late,
          message:late?'Chứng từ ghi muộn trước ngày kiểm kê. Xác minh số dư đầu kỳ.':
            problem||'Vốn nhập khác số phải trả và phí mua riêng. Kiểm tra chứng từ.'});
        continue;
      }
    }
    events.push(e);
  }
  for(const r of rows) {
    if(r.op!=='entry')continue;
    const data=r.data;
    events.push({...data,amount:integer(data.amount),key:'FIN:'+r.version,document:'TC'+r.version,
      actor:r.actor,order:null,source:null,roomId:null,recordedAt:new Date(r.recorded_at).toISOString(),at:new Date(r.occurred_at).toISOString()});
  }
  events.sort((a,b)=>Date.parse(a.recordedAt)-Date.parse(b.recordedAt));
  const report=ledger({...input,opening},events);
  report.review.push(...pending);
  if(pending.length) {
    report.totals.accumulatedProfit=null;
    report.missing.push('Chỉ hiển thị các khoản đã đối chiếu. Kiểm tra chứng từ đang chờ trước khi chốt kết quả.');
  }
  const config=rows.findLast(r=>r.op==='policy')?.data;
  const plan=calculatePlan(report,config);
  return {...base,...report,opening,config,plan,decisions:[...decisions.values()].map(r=>({...r.data,actor:r.actor}))};
}
