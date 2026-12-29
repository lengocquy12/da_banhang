import {finance} from '../finance/service.js';
import {expiredChecks} from '../pay/deposit.js';
import {check} from '../orders/validation.js';
import {query} from '../orders/managed-read.js';

const zone='Asia/Ho_Chi_Minh';
const localDay=new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'});
export const dayInShop=value=>localDay.format(new Date(value));
const addDays=(day,offset)=>new Date(Date.parse(day)+offset*86400000).toISOString().slice(0,10);
const validDay=day=>typeof day==='string' && /^20\d\d-\d{2}-\d{2}$/.test(day) &&
  Number.isFinite(Date.parse(day)) && addDays(day,0)===day;
const channels=['tiktok_live','web','zalo','manual','common'];
const metrics=['confirmed','revenue','cogs','expenses','received','profit'];
const money=n=>n==null?null:String(n);
const plus=(a,b)=>a==null||b==null?null:String(BigInt(a)+BigInt(b));

export function filters(input,now=new Date()) {
  const today=dayInShop(now);
  const period=input.period??'month',day=input.day??today;
  check(validDay(day),'DAY','Chọn ngày hợp lệ.');
  let from=day,to=day;
  if(period==='week') {
    from=addDays(day,-((new Date(day).getUTCDay()+6)%7));to=addDays(from,6);
  } else if(period==='month') {
    from=day.slice(0,8)+'01';to=addDays(addDays(from,32).slice(0,8)+'01',-1);
  } else if(period==='custom') {
    from=input.from;to=input.to;
    check(validDay(from)&&validDay(to)&&from<=to,'DATE_RANGE','Kiểm tra ngày bắt đầu và kết thúc.');
  } else check(period==='day','PERIOD','Chọn ngày, tuần, tháng hoặc khoảng tùy chọn.');
  const source=input.source??'all',roomId=input.roomId||null;
  check(source==='all'||channels.includes(source),'SOURCE','Chọn đúng nguồn bán hàng.');
  check(roomId===null || typeof roomId==='string' && /^\d{1,30}$/.test(roomId) &&
    ['all','tiktok_live'].includes(source),'ROOM','Chỉ lọc phiên khi xem TikTok LIVE.');
  return {period,day,from,to,source:roomId?'tiktok_live':source,roomId,today};
}

function metricRow(known) {
  return Object.fromEntries(metrics.map(key=>[key,known||key==='confirmed'?'0':null]));
}
function contribution(line) {
  const {source:s,changes:c}=line;
  const delta={confirmed:'0',received:['deposit','refund','settlement'].includes(s.reverses??s.type)?money(c.money):'0'};
  for(const key of ['revenue','cogs','expenses','profit'])delta[key]=money(c[key]);
  return delta;
}
function accumulate(row,values) {
  for(const key of metrics)row[key]=plus(row[key],values[key]);
}
const inPeriod=(f,day)=>day>=f.from&&day<=f.to;
const match=(f,s)=> (f.source==='all'||f.source===(s.source??'common')) && (!f.roomId||f.roomId===s.roomId);

// Số dư luôn là hiện tại. Kết quả trong kỳ lấy đúng biến động do sổ FIN tính.
export function summarize(fin,confirmations,f) {
  const opening=fin.opened?dayInShop(fin.opening.asOf):null;
  const known=fin.opened && f.to>=opening;
  const availableFrom=known&&f.from<opening?opening:f.from;
  const performance=metricRow(known),series=new Map(),groups=new Map(),documents=[];
  const groupByMonth=Date.parse(f.to)-Date.parse(f.from)>60*86400000;
  for(const source of channels)groups.set(source,{source,...metricRow(known)});
  function add(s,changes,delta) {
    const day=dayInShop(s.at);
    if(!inPeriod(f,day))return;
    const source=s.source??'common';
    if(!f.roomId || f.roomId===s.roomId)accumulate(groups.get(source),delta);
    if(!match(f,s))return;
    const key=groupByMonth?day.slice(0,7):day;
    if(!series.has(key))series.set(key,{date:key,...metricRow(known)});
    accumulate(performance,delta);accumulate(series.get(key),delta);
    if(metrics.some(k=>delta[k]!=='0'))documents.push({source:s,changes,delta});
  }
  const balances=[];
  for(const line of fin.journal) {
    const {source:s,changes}=line;
    balances.push({source:s,changes});
    if(s.type!=='opening')add(s,changes,contribution(line));
  }
  for(const row of confirmations) {
    add({key:'CONFIRM:'+row.id,order:String(row.id),type:'confirm',at:row.at,source:row.source,
      roomId:row.source==='tiktok_live'?row.roomId:null,document:'Chốt đơn DH'+String(row.id).padStart(6,'0')},
      {},{...metricRow(true),confirmed:money(row.amount)});
  }
  const newest=(a,b)=>Date.parse(b.source.at)-Date.parse(a.source.at);
  const common=groups.get('common');
  const sales=[...groups.values()].filter(g=>f.source==='all'||g.source===f.source);
  return {performance,documents:documents.sort(newest),balances:balances.sort(newest),
    series:[...series.values()].sort((a,b)=>a.date.localeCompare(b.date)),groupByMonth,
    sales,unallocated:common.expenses,opening,known,availableFrom};
}

function composition(totals) {
  const parts=['money','inventory','cod','customerDebt','otherReceivables','otherAssets'];
  if(parts.some(part=>totals[part]==null||BigInt(totals[part])<0n))return null;
  const all=parts.reduce((n,k)=>n+BigInt(totals[k]),0n);
  if(!all)return null;
  const values=[['money',BigInt(totals.money)],['inventory',BigInt(totals.inventory)],['cod',BigInt(totals.cod)],
    ['other',BigInt(totals.customerDebt)+BigInt(totals.otherReceivables)+BigInt(totals.otherAssets)]];
  let total=0n;
  return values.map(([key,n])=>{
    const start=total;total+=n;
    return {key,amount:String(n),start:Number(start*10000n/all)/100,end:Number(total*10000n/all)/100};
  });
}

async function inventory(q,channel,fin) {
  const rows=await q(`WITH shipped AS (
      SELECT mv.sku,sum((mv.detail->>'quantity')::integer) AS qty,max(d.occurred_at) AS last_sale
        FROM stock_movements mv JOIN stock_documents d USING(channel,number)
        WHERE mv.channel=$1 AND d.op='deliver' AND mv.detail->>'to'='delivered'
          AND d.occurred_at >= (date_trunc('day',now() AT TIME ZONE 'Asia/Ho_Chi_Minh')-interval '29 days') AT TIME ZONE 'Asia/Ho_Chi_Minh'
          AND d.occurred_at<=now() GROUP BY mv.sku
    ) SELECT v.sku,v.color,v.size,p.name,b.good-b.held AS available,s.qty,s.last_sale AS "lastSale"
      FROM draft_variants v JOIN draft_products p USING(channel,code)
      LEFT JOIN stock_balances b USING(channel,sku) LEFT JOIN shipped s ON s.sku=v.sku
      WHERE v.channel=$1 AND v.active ORDER BY v.sku`,[channel]);
  const values=new Map(fin.stock.lines.map(l=>[l.sku,l.value]));
  const ready=rows.filter(row=>row.available!=null).map(r=>({...r,
    sold:Number(r.qty??0),value:values.get(r.sku)??null}));
  return {low:ready.filter(r=>r.available<=3).sort((a,b)=>a.available-b.available),
    slow:ready.filter(r=>r.available>0 && r.sold<=2).sort((a,b)=>a.sold-b.sold || b.available-a.available),
    unknown:rows.filter(r=>r.available==null).map(r=>r.sku)};
}

export async function report(ctx,op,input={}) {
  check(ctx.role==='owner' && ctx.channel,'DENIED','Chỉ chủ shop được xem báo cáo.');
  check(op==='snapshot' && input && typeof input==='object' && !Array.isArray(input),'OP','Lệnh báo cáo không hợp lệ.');
  check(!['channel','role','actor'].some(k=>Object.hasOwn(input,k)),'DENIED','Shop do máy chủ xác định.');
  const filter=filters(input);
  return ctx.db.transaction(async tx=>{
    const q=query(tx),args=[ctx.channel];
    const rooms=await q(`SELECT r.room_id AS "roomId",r.created_at AS "createdAt"
      FROM draft_rooms r WHERE r.channel=$1 AND r.room_id~'^[0-9]+$' ORDER BY r.created_at DESC`,args);
    if(filter.roomId)check(rooms.some(r=>r.roomId===filter.roomId),'ROOM','Phiên LIVE không thuộc shop này.');
    const fin=await finance({...ctx,db:{transaction:fn=>fn(tx)}},'snapshot',{});
    // Mốc giữ tạm web có thể ở ngày trước ngày xác nhận thật. Đơn cũ dùng nhật ký 012.
    const confirmed=await q(`SELECT m.id,m.source,r.room_id AS "roomId",coalesce(d.confirmed_at,j.recorded_at) AS at,
      (SELECT sum(price::bigint * quantity) FROM managed_lines WHERE order_id=m.id AND version=m.version) AS amount
      FROM managed_orders m JOIN draft_rooms r USING(channel,scope)
      LEFT JOIN order_deposits d ON d.channel=m.channel AND d.order_id=m.id
      LEFT JOIN managed_journal j ON j.channel=m.channel AND j.order_id=m.id AND j.op='confirm' AND d.order_id IS NULL
      WHERE m.channel=$1 AND m.status='confirmed' AND d.temporary IS NOT TRUE
        AND coalesce(d.confirmed_at,j.recorded_at) IS NOT NULL`,args);
    const pending=await q(`SELECT request_id AS id,source,order_id AS "orderId",reason AS message,reference
      FROM pay_events WHERE channel=$1 AND state='review' ORDER BY recorded_at DESC`,args);
    const holds=await expiredChecks(q,ctx.channel,pending);
    const review=[...holds.map(r=>({...r,message:r.reason})),...pending.map(r=>({...r,view:'pay'})),...fin.review.map(r=>({
      view:'finance',message:r.message,key:r.key,orderId:r.order?Number(r.order):null}))];
    return {filter,rooms,opened:fin.opened,total:fin.totals,plan:fin.plan,configured:!!fin.config,missing:fin.missing,review,
      composition:composition(fin.totals),
      inventory:await inventory(q,ctx.channel,fin),stock:fin.stock.lines,
      ...summarize(fin,confirmed,filter)};
  },true);
}
