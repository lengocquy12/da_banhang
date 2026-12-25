import { check, text, reason, OrderError } from '../orders/validation.js';
import { digest, instant, stale, uuid } from '../stock/ledger.js';
import { names } from './planning.js';
import { sources, integer, plus, purchaseInfo } from './sources.js';
import { prepare, fields, calculatePlan } from './projection.js';
import { changes } from './index.js';
import { dayReport } from './day.js';

const json = obj => JSON.parse(JSON.stringify(obj,(_,v)=>typeof v==='bigint'?String(v):v));
const record = obj => obj && typeof obj==='object' && !Array.isArray(obj);
const pick = (keys,fn) => Object.fromEntries(keys.map(key=>[key,fn(key)]));
const required = value => text(value,100,true);
function vnd(value,{optional=false,positive=false,signed=false}={}) {
  if(optional && (value==null||value===''))return null;
  check(typeof value==='bigint'||Number.isSafeInteger(value)||typeof value==='string' && /^-?\d{1,16}$/.test(value),'AMOUNT','Nhập số tiền nguyên VND.');
  const n=BigInt(value);
  check(n>=(signed?-9007199254740991n:positive?1n:0n) && n<=9007199254740991n,
    'AMOUNT','Số tiền không hợp lệ hoặc vượt giới hạn.');
  return n;
}
const account=value=>{
  check(['cash','bank'].includes(value),'ACCOUNT','Chọn tiền mặt hoặc ngân hàng.');
  return value;
};
function balances(values={},orders=false) {
  check(record(values)&&Object.keys(values).length<=5000);
  const items=new Map();
  for(const [name,value] of Object.entries(values)) {
    const raw=required(name);
    const key=orders && /^(?:DH)?\d+$/i.test(raw)?String(BigInt(raw.replace(/^DH/i,''))):raw;
    const normalized=key.normalize('NFKC').toUpperCase().replace(/\s/g,'');
    check(!Object.hasOwn(Object.prototype,key)&&!items.has(normalized),'DUPLICATE','Trùng mã khoản kiểm kê '+key);
    items.set(normalized,[key,vnd(value,{positive:orders})]);
  }
  return Object.fromEntries(items.values());
}

function opening(data,input,report,actor,at,draft) {
  const initial=pick(fields,k=>vnd(data[k],{optional:true}));
  initial.accounts=balances(data.accounts);
  if(Object.keys(initial.accounts).length) initial.bank=plus(...Object.values(initial.accounts));
  const keys=['advances','refunds','customerDebt','cod','supplierDebt'];
  const suggested=report.suggested;
  for(const k of keys) {
    const values=balances(data[k]??suggested[k],k!=='supplierDebt');
    if(k!=='supplierDebt')for(const id of Object.keys(values)) {
      if(!/^\d+$/.test(id) || input.orders.has(id))continue;
      check(!Object.hasOwn(values,'Ngoài · '+id),'DUPLICATE','Trùng đơn cũ ngoài hệ thống.');
      values['Ngoài · '+id]=values[id];
      delete values[id];
    }
    initial[k]=values;
  }
  for(const [k,n] of Object.entries(initial.supplierDebt))if(!n)delete initial.supplierDebt[k];
  for(const order of Object.keys({...initial.advances,...initial.refunds})) {
    check(!initial.cod[order]&&!initial.customerDebt[order]&&!(initial.advances[order]&&initial.refunds[order]),
      'OPENING','Kiểm tra khoản phải thu và ứng trước trùng đơn '+order+'.');
  }
  const changed=keys.some(k=>Object.entries(suggested[k]).some(([key,n])=>initial[k][key]!==n));
  const note=text(data.note??'',500);
  if(!draft) {
    check(initial.initialCapital!==null || data.historyUnknown===true,'OPENING',
      'Xác nhận vốn gốc lịch sử hoặc đánh dấu chưa rõ. Khoản này không cộng vào tiền thực.');
    check(initial.cash!==null && initial.bank!==null,'OPENING','Cần kiểm đếm cả tiền mặt và ngân hàng. Ghi 0 nếu không có.');
    check(!changed || note,'OPENING','Số dư đầu kỳ khác chứng từ gốc. Ghi lý do đã đối chiếu.');
    check(!suggested.review.length||note,'OPENING','Kiểm tra khoản chờ đối chiếu và ghi chú trước khi mở sổ.');
  }
  const {value:inventory,transit,lines}=input.current;
  const totals=changes({...pick(fields,k=>initial[k]),inventory,transit,
    ...pick(['cod','customerDebt','supplierDebt'],k=>plus(...Object.values(initial[k]))),
    advances:plus(...Object.values(initial.advances),...Object.values(initial.refunds))});
  const {stamp,verified,...content}=data;
  return {initial:{...initial,note,inventory,transit,lines,refs:input.refs,actor,asOf:at},totals,
    changed,missing:[...input.current.missing],stamp:digest([input.stamp,json(content)])};
}
function policy(data) {
  check(record(data.rates)&&record(data.funds),'POLICY','Cần nhập tỷ lệ và ngân sách cho cả năm quỹ.');
  const rates=pick(names,k=>vnd(data.rates[k]));
  check(plus(...Object.values(rates))===100n,'POLICY','Tổng tỷ lệ phân bổ phải bằng 100%.');
  const funds=pick(names,k=>vnd(data.funds[k],{signed:true}));
  return {minimumReserve:vnd(data.minimumReserve),upcoming:vnd(data.upcoming),funds,rates};
}
function movement(data,report,orders,at) {
  const {type}=data;
  const base={reference:required(data.reference),party:required(data.party),note:text(data.note??'',500)};
  if(type==='adjust') {
    const original=required(data.original);
    const row=report.journal.find(r=>r.source.key===original && r.source.key.startsWith('FIN:'));
    check(row && row.source.type!=='adjust' && !report.journal.some(r=>r.source.original===original),
      'REFERENCE','Chỉ đảo một lần chứng từ sổ tay còn hiệu lực.');
    const {account,accountName,category,amount,external,refersTo}=row.source;
    check(Math.floor(Date.parse(at)/1000)>=Math.floor(Date.parse(row.source.at)/1000),
      'TIME','Thời điểm điều chỉnh phải sau chứng từ gốc.');
    for(const key of ['cash','bank','otherPayables','otherReceivables']) {
      check(row.changes[key]<=0n || report.totals[key]>=row.changes[key],'BALANCE','Số dư không đủ để đảo phiếu.');
    }
    if(row.changes.bank>0n)check(report.accounts[accountName||'Ngân hàng']>=row.changes.bank,
      'BALANCE','Tài khoản nhận tiền không còn đủ số dư để đảo phiếu.');
    return {...base,type,account,accountName,amount,original,category,external,refersTo,
      reverses:row.source.type,reason:reason(data)};
  }
  check(['expense','income','contribute','withdraw','transfer','paySupplier','collect','payOther','external'].includes(type),'OP','Loại thu chi không hợp lệ.');
  const e={...base,type,amount:vnd(data.amount,{positive:true}),account:account(data.account),accountName:text(data.accountName??'',80)};
  if(type==='external') {
    const key=required(data.refersTo),kind=data.external;
    check(['cod','customerDebt','advances'].includes(kind) && !orders.has(key) && !/^\d+$/.test(key),
      'ORDER','Ghi thu hoặc hoàn của đơn hệ thống tại đơn gốc.');
    check(Object.hasOwn(report.outstanding[kind],key) && report.outstanding[kind][key]>=e.amount,
      'LIMIT','Khoản thực nhận hoặc thực hoàn vượt số còn treo.');
    Object.assign(e,{external:kind,refersTo:key,type:{cod:'settlement',customerDebt:'deposit',advances:'refund'}[kind]});
    if(kind==='cod') {
      e.fee=vnd(data.fee);
      e.gross=e.amount;
      check(e.fee<=e.gross,'AMOUNT','Phí không được vượt số thu hộ.');
      e.net=e.gross-e.fee;
    }
  }
  if(['expense','withdraw','transfer','paySupplier','payOther','refund'].includes(e.type)) {
    check(report.totals[e.account]>=e.amount,'BALANCE','Số dư quỹ không đủ để ghi chi.');
    if(e.account==='bank') {
      const banks=Object.keys(report.accounts);
      if(!e.accountName && banks.length===1)e.accountName=banks[0];
      check(Object.hasOwn(report.accounts,e.accountName) && report.accounts[e.accountName]>=e.amount,
        'ACCOUNT','Chọn đúng tên tài khoản đang có đủ số dư.');
    }
  }
  if(type==='expense') e.category=required(data.category);
  if(type==='transfer') {
    e.to=account(data.to);
    check(e.to!==e.account,'ACCOUNT','Chọn hai quỹ khác nhau.');
  }
  if(type==='paySupplier') {
    e.purchase=required(data.purchase);
    check(report.outstanding.supplierDebt[e.purchase]>=e.amount,'LIMIT','Số tiền vượt nợ nhà cung cấp của phiếu đã chọn.');
  }
  if(type==='collect'||type==='payOther') {
    check(report.totals[type==='collect'?'otherReceivables':'otherPayables']>=e.amount,
      'LIMIT','Số tiền vượt khoản công nợ khác còn lại.');
  }
  return e;
}
function resolution(data,report) {
  const {key,decision}=data;
  const issue=report.review.find(r=>r.key===key && r.canResolve);
  check(issue && (decision==='count'||decision==='included'&&issue.canExclude),'RESOLVE','Chọn đúng chứng từ chờ đối chiếu.');
  const result={key,decision,reason:reason(data)};
  if(issue.source.type==='purchase' && decision==='count') {
    const p=data.payment??issue.source;
    const payment={accountName:text(p.accountName??'',80),payable:vnd(p.payable),paid:vnd(p.paid),inboundPaid:vnd(p.inboundPaid)};
    if(p.account || payment.paid+payment.inboundPaid>0n) payment.account=account(p.account);
    check(!purchaseInfo({...issue.source,...payment}),'PURCHASE','Kiểm tra tiền nhập hàng, số phải trả và khoản đã trả.');
    for(const key of ['payable','paid','inboundPaid','account']) {
      const prior=issue.source[key];
      check(prior==null||prior===''||prior===payment[key],'PURCHASE','Không thay số đã ghi trên phiếu gốc khi bổ sung.');
    }
    result.payment=payment;
  }
  return result;
}

export async function finance(ctx,op,data={}) {
  check(ctx?.role==='owner','FORBIDDEN','Chỉ chủ shop được xem hoặc ghi sổ tài chính.');
  const {db,channel,actor,requestId}=ctx;
  check(record(data) && typeof channel==='string' && channel && !['channel','role','actor'].some(k=>Object.hasOwn(data,k)));
  const write=['open','draft','entry','policy','resolve','count'].includes(op);
  check(write||['snapshot','preview','plan','day'].includes(op),'OP','Lệnh tài chính không hợp lệ.');
  if(write) check(uuid(requestId)&&typeof actor==='string'&&actor.trim());
  try {
    return await db.transaction(async tx=>{
      const q=async(sql,params)=>(await tx.query(sql,params)).rows;
      const fingerprint=digest([actor,op,data]);
      if(write) {
        await q('INSERT INTO draft_shops(channel) VALUES($1) ON CONFLICT DO NOTHING',[channel]);
        await q('SELECT channel FROM draft_shops WHERE channel=$1 FOR UPDATE',[channel]);
        const [old]=await q(`SELECT fingerprint,answer FROM finance_entries WHERE channel=$1 AND request_id=$2
          UNION ALL SELECT fingerprint,jsonb_build_object('revision',revision,'day',business_day)
          FROM finance_day_counts WHERE channel=$1 AND request_id=$2`,[channel,requestId]);
        if(old) {
          check(old.fingerprint===fingerprint,'KEY_CONFLICT','Mã yêu cầu đã dùng với nội dung khác.');
          return old.answer;
        }
      }
      const rows=await q('SELECT version,op,actor,occurred_at,recorded_at,data FROM finance_entries WHERE channel=$1 ORDER BY version',[channel]);
      const input=await sources(q,channel);
      const current=prepare(input,rows);
      if(op==='snapshot')return json(current);
      const [{now}]=await q('SELECT clock_timestamp() AS now');
      if(op==='day'||op==='count')return dayReport(ctx,q,current,op,data,now,fingerprint,vnd);
      if(write||op==='preview')stale(data.version===current.version);
      let at=new Date(now).toISOString(),reference=null,payload;
      if(['draft','open','preview'].includes(op)) {
        check(!current.opened,'OPEN','Đã chốt sổ đầu kỳ. Dùng chứng từ điều chỉnh.');
        if(data.asOf) {
          at=instant(data.asOf);
          check(!input.events.some(e=>Math.floor(Date.parse(e.at)/1000)>Math.floor(Date.parse(at)/1000)),
            'CUTOFF','Có chứng từ mới hơn giờ đã chọn. Kiểm tra tồn và chọn lại mốc kiểm kê hiện tại.');
        }
        const preview=opening(data,input,current,actor,at,op==='draft');
        if(op==='preview')return json(preview);
        if(op==='open') {
          const strict=['live','acceptance'].includes(db.target);
          if(strict || data.stamp)stale(data.stamp===preview.stamp);
          check(!strict || data.verified===true,'VERIFY','Cần xác nhận đã đối chiếu kiểm kê trước khi mở sổ.');
        }
        payload={...preview.initial,recordedAt:new Date(now).toISOString()};
      } else {
        check(current.opened,'CLOSED','Cần chốt kiểm kê tài chính trước.');
        if(op==='entry') {
          if(data.at||data.occurredAt) at=instant(data.at??data.occurredAt);
          check(Math.floor(Date.parse(at)/1000)>=Math.floor(Date.parse(current.opening.asOf)/1000),
            'CUTOFF','Chứng từ trước mốc cần đối chiếu với sổ đầu kỳ. Ghi điều chỉnh ở thời điểm hiện tại.');
          payload=movement(data,current,input.orders,at);
          const [normalized]=await q('SELECT managed_transfer_key($1) AS key',[payload.reference]);
          reference=normalized.key;
          const [dup]=await q(`SELECT 1 FROM finance_entries WHERE channel=$1 AND reference_key=$2
            UNION ALL SELECT 1 FROM managed_payments WHERE channel=$1 AND reference_key=$2
            UNION ALL SELECT 1 FROM pay_settlements WHERE channel=$1 AND reference_key=$2
            UNION ALL SELECT 1 FROM shop_cod_refunds WHERE channel=$1 AND reference_key=$2
            UNION ALL SELECT 1 FROM stock_receipts WHERE channel=$1 AND posted AND managed_transfer_key(data->>'external')=$2 LIMIT 1`,
            [channel,reference]);
          check(!dup,'DUPLICATE','Mã chứng từ đã có. Kiểm tra sổ gốc, không ghi tiền lần nữa.');
        } else if(op==='resolve') payload=resolution(data,current);
        else {
          payload=policy(data);
          if(op==='plan') {
            const proposal={};
            for(const name of ['purchase','withdraw']) if(data[name]!=null)proposal[name]=vnd(data[name]);
            return json(calculatePlan(current,payload,proposal));
          }
        }
      }
      const version=current.version+1,answer={version,key:'FIN:'+version};
      await q(`INSERT INTO finance_entries(channel,version,request_id,op,fingerprint,actor,reference_key,occurred_at,data,answer)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [channel,version,requestId,op,fingerprint,actor,reference,at,JSON.stringify(json(payload)),JSON.stringify(answer)]);
      return answer;
    },!write);
  } catch(error) {
    if(error.code==='23505')throw new OrderError('DUPLICATE','Chứng từ đã ghi sổ. Mở lại để đối chiếu.');
    throw error;
  }
}
