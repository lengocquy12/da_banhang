import {check,text} from '../orders/validation.js';
import {digest,stale} from '../stock/ledger.js';
import {expiredChecks} from '../pay/deposit.js';

const vnDay=value=>new Date(Date.parse(value)+7*3600_000).toISOString().slice(0,10);
const json=object=>JSON.parse(JSON.stringify(object,(_,n)=>typeof n==='bigint'?String(n):n));
const categories={transfer:'transfer',refund:'refund',withdraw:'withdraw'};
function calendar(day) {
  check(typeof day==='string' && /^\d{4}-\d\d-\d\d$/.test(day) &&
    Number.isFinite(Date.parse(day)) && vnDay(day)===day,'TIME','Chọn ngày kiểm đếm hợp lệ.');
  return day;
}
function account(key,name,opening=0n) {
  return {key,name,opening,received:0n,spent:0n,transfer:0n,refund:0n,withdraw:0n,expected:opening};
}

// Đọc cùng chứng từ như sổ tài chính. Chuyển quỹ xuất hiện ở cả hai tài khoản,
// tiền rút và tiền hoàn tách khỏi chi phí. Không ghi bút toán làm tròn số dư.
function project(current,day) {
  const {opening,journal}=current;
  const cash=account('cash','Tiền mặt',BigInt(opening.cash));
  const banks=new Map();
  const bank=name=>{
    if(!banks.has(name))banks.set(name,account('bank:'+name,name));
    return banks.get(name);
  };
  for(const [name,amount] of Object.entries(opening.accounts??{})) {
    const b=bank(name);
    b.opening=b.expected=BigInt(amount);
  }
  if(!banks.size && BigInt(opening.bank)>0n) {
    const b=bank('Ngân hàng');
    b.opening=b.expected=BigInt(opening.bank);
  }
  const documents=[];
  let cod=0n,transit=0n;
  for(const {source:s,changes:d} of journal) {
    const date=vnDay(s.at);
    if(date>day)continue;
    cod+=d.cod;
    if(d.transit===null)transit=null;
    else if(transit!==null)transit+=d.transit;
    const inDay=date===day || day===vnDay(opening.asOf) && date<day;
    if(inDay)documents.push({key:s.key,at:s.at,recordedAt:s.recordedAt,type:s.type,document:s.document,
      reference:s.reference,order:s.order,amount:d.money,late:vnDay(s.recordedAt)>date});
    if(s.type==='opening')continue;
    function change(b,n) {
      b.expected+=n;
      if(!inDay)b.opening+=n;
      else if(categories[s.reverses??s.type])b[categories[s.reverses??s.type]]+=n;
      else if(n<0n)b.spent+=n;
      else b.received+=n;
    }
    if(d.cash)change(cash,d.cash);
    if(d.bank)change(bank(s.accountName||'Ngân hàng'),d.bank);
  }
  if(!banks.size)bank('Ngân hàng');
  return {day,accounts:[cash,...banks.values()],documents,cod,transit};
}

export async function dayReport(ctx,q,current,op,data,now,fingerprint,vnd) {
  const {channel,actor,requestId}=ctx;
  check(current.opened,'CLOSED','Cần chốt kiểm kê đầu kỳ trước khi chốt ngày.');
  const day=calendar(data.day??vnDay(now));
  check(day>=vnDay(current.opening.asOf) && day<=vnDay(now),'TIME','Chỉ kiểm đếm từ ngày mở sổ đến hôm nay.');
  const history=await q(`SELECT revision,actor,recorded_at AS "recordedAt",report FROM finance_day_counts
    WHERE channel=$1 AND business_day=$2 ORDER BY revision DESC`,[channel,day]);
  const outstanding=Object.keys({...current.outstanding.cod,...current.outstanding.customerDebt,...current.refunds})
    .filter(key=>/^\d+$/.test(key));
  const orders=await q(`SELECT m.id,m.status,m.stage,m.version,m.source,s.state AS stock,
      (d.temporary IS TRUE AND m.status='confirmed') AS temporary FROM managed_orders m
    LEFT JOIN stock_orders s ON s.channel=m.channel AND s.order_id=m.id
    LEFT JOIN order_deposits d ON d.channel=m.channel AND d.order_id=m.id
    WHERE m.channel=$1 AND (m.id::text=ANY($2::text[]) OR m.status='draft' OR
      m.status='confirmed' AND (s.state IS NULL OR s.state IN ('held','released') OR EXISTS (SELECT 1 FROM stock_parcels p
        WHERE p.channel=m.channel AND p.order_id=m.id AND (p.transit>0 OR p."returning">0 OR p.pending>0))))
    ORDER BY m.id`,[channel,outstanding]);
  const payments=await q(`SELECT request_id AS id,order_id AS "orderId",reason FROM pay_events
    WHERE channel=$1 AND state='review' ORDER BY request_id`,[channel]);
  payments.push(...await expiredChecks(q,channel,payments));
  const latest=history[0],revision=latest?.revision??0;
  const report=json({...project(current,day),orders,payments,review:current.review.map(r=>({key:r.key,message:r.message})),
    missing:current.missing,codNow:current.totals.cod,transitNow:current.totals.transit});
  const stamp=digest([day,revision,current.version,current.stamp,report]);
  if(op==='day') {
    const prior=new Set(latest?.report.documents.map(d=>d.key)??[]);
    const added=latest?report.documents.filter(d=>!prior.has(d.key)):[];
    const reopened=!!latest && digest([report.documents,report.accounts,report.cod,report.transit])!==
      digest([latest.report.documents,latest.report.accounts,latest.report.cod,latest.report.transit]);
    return {...report,revision,stamp,history,reopened,added};
  }
  stale(data.stamp===stamp && data.revision===revision);
  check(data.actual && typeof data.actual==='object' && !Array.isArray(data.actual) &&
    Object.keys(data.actual).length===report.accounts.length,'COUNT','Kiểm đếm từng quỹ và tài khoản một lần.');
  const note=text(data.note??'',500),counts=report.accounts.map(row=>{
    check(Object.hasOwn(data.actual,row.key),'COUNT','Thiếu kiểm đếm '+row.name+'.');
    const actual=vnd(data.actual[row.key]);
    return {key:row.key,actual:String(actual),difference:String(actual-BigInt(row.expected))};
  });
  check(note || !counts.some(c=>c.difference!=='0'),'COUNT','Cần ghi chú để đối chiếu chênh lệch.');
  const answer={day,revision:revision+1};
  await q(`INSERT INTO finance_day_counts(channel,request_id,business_day,revision,actor,fingerprint,report)
    VALUES($1,$2,$3,$4,$5,$6,$7)`,[channel,requestId,day,answer.revision,actor,fingerprint,
      JSON.stringify({...report,note,counts})]);
  return answer;
}
