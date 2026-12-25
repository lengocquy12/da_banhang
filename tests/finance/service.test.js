import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { finance } from '../../lib/finance/service.js';
import { testDatabase } from '../engine.js';
import { createStore, postgresDatabase } from '../../lib/orders/database.js';
import { latest } from '../../lib/orders/migrations.js';

let db,store;
before(async()=>{
  if(process.env.ORDER_PG_TEST==='1') {
    db=postgresDatabase('test');
    const meta=await db.check();
    assert.equal(meta.schema,'shop_tests');
    assert.equal(meta.migration,latest);
  } else db=await testDatabase();
  store=createStore(db);
});
after(async()=>db?.close());

const cmd=(op,data)=>({id:randomUUID(),op,data});
const now=()=>new Date().toISOString();
const start={cash:10000000,bank:0,initialCapital:10000000,contributed:0,withdrawn:0,
  otherAssets:0,otherPayables:0,otherReceivables:0};
const action=(type,amount,extra={})=>({type,amount,account:'cash',reference:randomUUID(),party:'Chủ shop thử',...extra});

async function shop(initial=[0,0],options={}) {
  const channel='f'+randomUUID().slice(0,8),room={channel,roomId:'101'};
  const ctx={db,channel,actor:'Chủ shop thử',practice:true,role:'owner'};
  const call=(op,data={},requestId=randomUUID())=>finance({...ctx,requestId},op,data);
  const snapshot=()=>call('snapshot');
  const post=async(op,data)=>call(op,{version:(await snapshot()).version,...data});
  const stock=(op,data)=>store.stockWrite(channel,cmd(op,data));
  const sql=(statement,args)=>db.transaction(tx=>tx.query(statement,[channel,...args]));
  const variants=[['B01',65000,60000],['N01',35000,20000]];
  for(const [sku,price] of variants)await store.write(room,cmd('catalog',{
    code:sku,sku,color:'',size:'',price,active:true,name:sku,aliases:[]}));
  await stock('supplier',{code:'NCC1',name:'Xưởng thử',contact:'',active:true,version:0});
  const {stamp,version}=await store.stockView(channel);
  await stock('open',{stamp,version,startedAt:new Date(Date.now()-3600000).toISOString(),orders:[],external:[],debts:[],
    lines:variants.map(([sku,,cost],i)=>({sku,cost,good:initial[i],pending:0,bad:0})),...options});
  const receipt=(n,extra={})=>stock('receipt',{id:randomUUID(),version:0,supplier:'NCC1',occurredAt:now(),fee:0,
    account:'cash',discount:0,basis:'value',note:'',external:randomUUID(),payable:n*60000,paid:n*60000,
    lines:[{sku:'B01',ordered:null,received:n,good:n,bad:0,pending:0,price:60000,discount:0}],...extra});
  const open=(extra={})=>post('open',{...start,...extra});
  let seq=100;
  async function order(quantity=1,hat=false) {
    const userId=String(++seq),customer='u:'+userId;
    const chat={key:'m:'+userId,messageId:userId,userId,roomId:'101',comment:'Chốt',receivedAt:now()};
    const lines=[{sku:'B01',quantity,price:65000}];
    if(hat)lines.push({sku:'N01',quantity:1,price:35000});
    await store.write(room,cmd('save',{key:chat.key,lines,more:true,reviewed:true}),chat);
    const detail=()=>store.managedDetail(room,customer);
    async function act(op,data={verified:true}) {
      const {version,draftVersion}=await detail();
      return store.manage(room,{...cmd(op,data),version,draftVersion,customer});
    }
    await act('contact',{recipient:'Khách thử',address:'Địa chỉ thử',phone:'0900000011'});
    await act('confirm');
    const {id}=await detail();
    async function move(action,extra={}) {
      const {version,stock:s}=await detail();
      return stock('delivery',{orderId:id,version:s.version,orderVersion:version,action,source:randomUUID(),...extra});
    }
    async function ship() {await act('stage',{stage:'packing'});await act('stage',{stage:'ready'});await move('ship');}
    const payment=(amount,extra={})=>act(extra.receiptId?'refund':'receive',{amount,method:'cash',account:'Quỹ A',verified:true,occurredAt:now(),...extra});
    return {ship,act,move,payment,id,detail};
  }
  return {ctx,call,post,snapshot,stock,receipt,open,order,sql};
}

test('FIN DB • mở sổ một lần, lưu nháp, giữ đúng 10 triệu, cô lập quyền và phiên bản',async()=>{
  const a=await shop([100,0]);
  await assert.rejects(finance({...a.ctx,role:'staff'},'snapshot'),{code:'FORBIDDEN'});
  await assert.rejects(a.call('snapshot',{channel:'khac'}));
  const values={...start,cash:4000000};
  await a.post('draft',values);
  assert.equal((await a.snapshot()).draft.cash,'4000000');
  const data={...values,version:1};
  const preview=await a.call('preview',data);
  assert.equal(preview.totals.netAssets,'10000000');
  await assert.rejects(a.call('open',{...data,stamp:'stale'}),{code:'STALE'});
  const id=randomUUID();
  data.stamp=preview.stamp;
  const first=await a.call('open',data,id);
  assert.deepEqual(await a.call('open',data,id),first);
  await assert.rejects(a.call('open',{...data,cash:1},id),{code:'KEY_CONFLICT'});
  await assert.rejects(a.open(),{code:'OPEN'});
  const other=await shop();
  assert.equal((await other.snapshot()).opened,false);
  const report=await a.snapshot();
  assert.equal(report.totals.money,'4000000');
  assert.equal(report.totals.inventory,'6000000');
  assert.equal(report.totals.accumulatedProfit,'0');
  assert.equal(report.journal.length,1);
});

test('FIN DB • cọc trước kiểm kê không tăng tiền lần hai, cùng giây vẫn nhận, ngày cũ chờ đối chiếu',async()=>{
  const a=await shop([2,0]);
  const x=await a.order();
  await x.payment(50000);
  const suggested=(await a.snapshot()).suggested;
  assert.equal(suggested.advances[x.id],'50000');
  await a.open({cash:50000,contributed:null});
  const r=await a.snapshot();
  assert.equal(r.totals.advances,'50000');
  assert.equal(r.totals.cash,'50000');
  assert.equal(r.totals.accumulatedProfit,null);
  const same=r.opening.asOf.slice(0,19)+'Z';
  await x.payment(5000,{occurredAt:same});
  assert.equal((await a.snapshot()).totals.cash,'55000');
  await x.payment(10000,{occurredAt:'2025-01-01T00:00:00+07:00'});
  const report=await a.snapshot();
  assert.equal(report.totals.cash,'55000');
  const {key}=report.review.find(r=>r.canResolve);
  await a.post('resolve',{key,decision:'count',reason:'Đã đối chiếu với tiền đầu kỳ'});
  const final=await a.snapshot();
  assert.equal(final.totals.cash,'65000');
  assert.equal(final.totals.revenue,'0');
  assert.equal(final.review.length,0);
});

test('FIN DB • mua chịu, phí phân bổ, trả hai chứng từ và chặn trùng',async()=>{
  const a=await shop();
  await a.open();
  const {receiptNumber}=await a.receipt(10,{fee:30000,paid:100000,inboundPaid:30000});
  const purchase='PN'+receiptNumber;
  const report=await a.snapshot();
  assert.equal(report.totals.inventory,'630000');
  assert.equal(report.totals.money,'9870000');
  assert.equal(report.outstanding.supplierDebt[purchase],'500000');
  const id=randomUUID(),data={...action('paySupplier',200000,{purchase,reference:'TRẢ 01'}),version:1};
  const saved=await a.call('entry',data,id);
  assert.deepEqual(await a.call('entry',data,id),saved);
  await assert.rejects(a.post('entry',{...data,version:2,reference:'trả01'}),{code:'DUPLICATE'});
  await assert.rejects(a.post('entry',action('paySupplier',300001,{purchase})),{code:'LIMIT'});
  await a.post('entry',action('paySupplier',300000,{purchase}));
  const t=(await a.snapshot()).totals;
  assert.equal(t.supplierDebt,'0');
  assert.equal(t.money,'9370000');
  assert.equal(t.expenses,'0');
  assert.equal(t.netAssets,'10000000');
});

test('FIN DB • chuyển quỹ hai vế, điều chỉnh đảo một lần, hạn mức chung và kiểm số tiền',async()=>{
  const a=await shop();
  await a.open({cash:120000});
  await a.post('entry',action('transfer',30000,{to:'bank',accountName:'Tài khoản A'}));
  const record=await a.post('entry',action('expense',2000,{category:'advertising'}));
  assert.equal((await a.snapshot()).totals.profit,'-2000');
  const reversal=action('adjust',2000,{original:record.key,reason:'Ghi nhầm phiếu'});
  await a.post('entry',reversal);
  await assert.rejects(a.post('entry',reversal),{code:'REFERENCE'});
  for(const invalid of [-1,0.1,Number.MAX_SAFE_INTEGER+1,'1.5','']) {
    await assert.rejects(a.post('entry',action('income',invalid)),{code:'AMOUNT'});
  }
  const funds={purchase:90000,operations:0,marketing:0,reserve:0,personal:50000};
  const rates={purchase:50,operations:0,marketing:0,reserve:25,personal:25};
  const config={funds,rates,minimumReserve:0,upcoming:0};
  await assert.rejects(a.post('policy',{...config,rates:{...rates,purchase:51}}),{code:'POLICY'});
  await a.post('policy',config);
  const {totals:t,plan}=await a.snapshot();
  assert.deepEqual([t.money,t.cash,t.bank,t.expenses],['120000','90000','30000','0']);
  assert.deepEqual(plan.limits,{purchase:'90000',withdraw:'30000'});
  const edited=await a.call('plan',{...config,withdraw:45000});
  assert.deepEqual(edited.limits,{purchase:'75000',withdraw:'45000'});
});

test('FIN DB • hoàn cọc dư sau sửa, giữ nguyên trạng thái xác nhận',async()=>{
  const a=await shop([1,1]);
  await a.open();
  const x=await a.order(1,true);
  const paid=await x.payment(90000);
  await x.act('edit',{lines:[{position:1,sku:'B01',price:65000,quantity:1},{position:2,remove:true}],reason:'Bỏ nón'});
  assert.equal((await a.snapshot()).refunds[x.id],'25000');
  await x.payment(25000,{receiptId:paid.paymentId,reason:'Hoàn phần dư'});
  const report=await a.snapshot();
  assert.equal(report.totals.cash,'10065000');
  assert.equal(report.totals.advances,'65000');
  assert.equal(report.totals.profit,'0');
  assert.equal((await x.detail()).status,'confirmed');
});

test('FIN DB • đã giao hai dòng, trả một dòng, duyệt giá trị riêng rồi hoàn từ COD',async()=>{
  const a=await shop([1,1]);
  await a.open({cash:9920000});
  const x=await a.order(1,true);
  await a.sql(`INSERT INTO pay_shipments(channel,order_id,carrier,tracking,amount,advance,version,occurred_at)
    VALUES($1,$2,'Hãng thử','VD01',100000,0,1,clock_timestamp())`,[x.id]);
  await x.ship();
  const lots=(await x.detail()).stock.parcels;
  const hat={id:lots[1].id,quantity:1};
  await x.move('deliver',{id:lots[0].id,quantity:1});
  assert.equal((await a.snapshot()).totals.cod,'65000');
  await x.move('deliver',hat);
  const settlement=randomUUID();
  await a.sql(`INSERT INTO pay_settlements(channel,request_id,reference,account,occurred_at,actor,fingerprint,net)
      VALUES($1,$2,'DS1','Quỹ A',clock_timestamp(),'Chủ','x',100000)`,[settlement]);
  await a.sql('INSERT INTO pay_allocations VALUES($1,$2,$3,100000,0)',[settlement,x.id]);
  const back=await x.move('return',hat);
  const unapproved=await a.snapshot();
  assert.equal(unapproved.totals.revenue,'100000');
  assert.equal(unapproved.totals.inventory,'0');
  assert.equal(unapproved.review.length,1);
  await a.sql(`INSERT INTO shop_returns(channel,order_id,parcel_id,document_no,quantity,amount,cost,request_id,reason,actor,fingerprint)
    VALUES($1,$2,$3,$4,1,35000,20000,$5,'Khách trả nón','Chủ','x')`,[x.id,hat.id,back.number,randomUUID()]);
  await x.move('receive',hat);
  await x.move('inspect',{...hat,good:1,bad:0});
  assert.equal((await a.snapshot()).refunds[x.id],'35000');
  await a.sql(`INSERT INTO shop_cod_refunds(channel,order_id,request_id,settlement_id,amount,account,reference,reason,occurred_at,actor,fingerprint)
    VALUES($1,$2,$3,$4,35000,'Quỹ A','OUT1','Hoàn nón',clock_timestamp(),'Chủ','x')`,[x.id,randomUUID(),settlement]);
  const {totals:t,review}=await a.snapshot();
  assert.deepEqual([t.revenue,t.cogs,t.profit,t.inventory,t.advances,t.bank],['65000','60000','5000','20000','0','65000']);
  assert.equal(t.netAssets,'10005000');
  assert.deepEqual(review,[]);
});

test('FIN DB • hàng đang giao, giao thất bại và kiểm lỗi không tạo doanh thu',async()=>{
  const a=await shop([1,0]);await a.open();
  const x=await a.order();await x.ship();
  const p={id:(await x.detail()).stock.parcels[0].id,quantity:1};
  assert.equal((await a.snapshot()).totals.transit,'60000');
  await x.move('fail');
  await x.move('receive',p);
  await x.move('inspect',{...p,good:0,bad:1});
  const {totals:t,stock}=await a.snapshot();
  assert.equal(t.revenue,'0');
  assert.equal(t.inventory,'60000');
  assert.equal(stock.lines.find(l=>l.sku==='B01').bad.quantity,1);
});

test('FIN DB • phiếu nhận trễ không tăng nợ cũ, giá vốn chưa biết để trống',async()=>{
  const debts=[{supplier:'NCC1',source:'PN-0',sourceKind:'document',payable:60000,paid:0}];
  const a=await shop([0,0],{debts,lines:[{sku:'B01',good:0,cost:0},{sku:'N01',good:1,cost:null}]});
  await a.open();
  assert.equal((await a.snapshot()).totals.inventory,null);
  await a.receipt(1,{external:'PN-0',paid:0,payable:0,review:{confirmed:true,source:'PN-0',kind:'late',reason:'Hàng đến sau'}});
  const {totals:t,missing}=await a.snapshot();
  assert.equal(t.supplierDebt,'60000');
  assert.equal(t.accumulatedProfit,null);
  assert.ok(missing.some(i=>i.includes('N01')));
});

test('FIN DB • giao thất bại hai dòng cùng phiếu, chỉ giảm nghĩa vụ sau duyệt, không đảo doanh thu',async()=>{
  const a=await shop([1,1]);await a.open();
  const x=await a.order(1,true);
  await x.payment(90000);
  await x.ship();
  const lots=(await x.detail()).stock.parcels;
  const {number}=await x.move('fail');
  const first=await a.snapshot();
  assert.equal(first.review.length,2);
  assert.equal(first.refunds[x.id],undefined);
  for(const [i,p] of lots.entries()) {
    await a.sql(`INSERT INTO shop_returns(channel,order_id,parcel_id,document_no,quantity,amount,cost,request_id,reason,actor,fingerprint)
      VALUES($1,$2,$3,$4,1,$5,$6,$7,'Giao thất bại','Chủ','x')`,
      [x.id,p.id,number,i?35000:65000,p.cost,randomUUID()]);
    assert.equal((await a.snapshot()).refunds[x.id],i?'90000':'55000');
  }
  const {totals:t,review}=await a.snapshot();
  assert.equal(t.revenue,'0');
  assert.equal(t.cogs,'0');
  assert.equal(t.inventory,'80000');
  assert.equal(t.transit,'0');
  assert.deepEqual(review,[]);
});

test('FIN DB • đối chiếu khoản cũ không có đơn trong hệ thống, điều chỉnh và giới hạn dư nợ',async()=>{
  const a=await shop();
  await a.open({customerDebt:{KH1:50000},cod:{VD1:75000},refunds:{DH0012:15000}});
  const collect=action('external',50000,{external:'customerDebt',refersTo:'KH1'});
  await a.post('entry',collect);
  await assert.rejects(a.post('entry',collect),{code:'LIMIT'});
  const {key}=await a.post('entry',action('external',75000,{external:'cod',refersTo:'VD1',fee:20000}));
  await a.post('entry',action('external',15000,{external:'advances',refersTo:'Ngoài · 12'}));
  const {totals:t}=await a.snapshot();
  assert.deepEqual([t.money,t.revenue,t.profit,t.cod,t.customerDebt,t.advances],
    ['10090000','0','-20000','0','0','0']);
  await a.post('entry',action('adjust',75000,{original:key,reason:'Sai phí'}));
  const result=await a.snapshot();
  assert.equal(result.outstanding.cod.VD1,'75000');
  assert.equal(result.totals.money,'10035000');
  assert.equal(result.totals.profit,'0');
});

test('FIN DB • lô trả ngay trước kiểm kê không làm hụt quỹ, phiếu thiếu quỹ chờ xác nhận',async()=>{
  const a=await shop();
  await a.receipt(100);
  await a.open({cash:4000000});
  assert.equal((await a.snapshot()).totals.netAssets,'10000000');
  await a.receipt(1,{account:null});
  const report=await a.snapshot();
  assert.equal(report.review.length,1);
  assert.equal(report.totals.accumulatedProfit,null);
  assert.equal(report.plan.available,null);
  await assert.rejects(a.post('resolve',{key:report.review[0].key,decision:'count',reason:'Thiếu quỹ'}),{code:'ACCOUNT'});
  const data={key:report.review[0].key,decision:'count',reason:'Đối chiếu nguồn trả',payment:{
    account:'cash',inboundPaid:0,payable:60000,paid:60000}};
  await assert.rejects(a.post('resolve',{...data,payment:{...data.payment,paid:50000}}),{code:'PURCHASE'});
  await a.post('resolve',data);
  await assert.rejects(a.post('resolve',data),{code:'RESOLVE'});
  const {totals:t}=await a.snapshot();
  assert.equal(t.money,'3940000');
  assert.equal(t.inventory,'6060000');
  assert.equal(t.netAssets,'10000000');
});


test('GD4 FIN • chốt ngày theo từng tài khoản, hoàn tiền, chuyển quỹ và giữ chênh lệch ngoài sổ',async()=>{
  const a=await shop([2,0]);
  await a.open({cash:100000,accounts:{A:250000,B:350000}});
  const order=await a.order();
  const receipt=await order.payment(10000,{method:'bank',account:'A',reference:randomUUID()});
  await order.act('cancel',{verified:true,reason:'Thử hoàn cọc'});
  await order.payment(10000,{receiptId:receipt.paymentId,method:'bank',account:'A',reference:randomUUID(),reason:'Hoàn khách'});
  await a.post('entry',action('transfer',25000,{to:'bank',accountName:'B'}));
  await a.post('entry',action('withdraw',1000,{account:'bank',accountName:'B'}));
  await a.post('entry',action('expense',5000,{category:'packaging'}));
  const today=await a.call('day');
  const [cash,bankA,bankB]=today.accounts;
  assert.deepEqual([cash.opening,cash.transfer,cash.spent,cash.expected],['100000','-25000','-5000','70000']);
  assert.deepEqual([bankA.received,bankA.refund,bankA.expected],['10000','-10000','250000']);
  assert.deepEqual([bankB.transfer,bankB.withdraw,bankB.expected],['25000','-1000','374000']);
  const actual={cash:'69999','bank:A':'250000','bank:B':'374000'};
  const fields={day:today.day,stamp:today.stamp,revision:today.revision,actual};
  await assert.rejects(a.call('count',fields),{code:'COUNT'});
  const data={...fields,note:'Chênh 1đ chờ kiểm tra.'},id=randomUUID(),before=await a.snapshot();
  const result=await a.call('count',data,id);
  assert.equal(result.revision,1);
  assert.deepEqual(await a.call('count',data,id),result);
  await assert.rejects(a.call('count',{...data,note:'Thay đổi'},id),{code:'KEY_CONFLICT'});
  await assert.rejects(a.call('count',data),{code:'STALE'});
  const day=await a.call('day',{day:today.day});
  assert.equal(day.history[0].report.counts[0].difference,'-1');
  assert.equal(day.reopened,false);
  assert.deepEqual((await a.snapshot()).totals,before.totals);
  assert.equal(before.totals.profit,'-5000');
  await a.post('entry',action('income',1,{at:before.opening.asOf}));
  const next=await a.call('day',{day:today.day});
  assert.equal(next.reopened,true);
  assert.equal(next.added.length,1);
  assert.equal(next.accounts[0].expected,'70001');
  await a.call('count',{...data,revision:next.revision,stamp:next.stamp});
  assert.equal((await a.call('day')).history.length,2);
  await assert.rejects(a.call('day',{day:'2099-01-01'}),{code:'TIME'});
  await assert.rejects(finance({...a.ctx,role:'staff'},'count',data),{code:'FORBIDDEN'});
});

test('GD4 FIN • ngày Việt Nam, lịch sử chưa rõ, không cho chốt sau khi sửa bản xem trước',async()=>{
  const a=await shop([1,0]);
  const asOf=now();
  const data={...start,version:0,asOf,initialCapital:null,historyUnknown:true,cash:3000000};
  const preview=await a.call('preview',data);
  await assert.rejects(a.call('open',{...data,stamp:preview.stamp,cash:3500000}),{code:'STALE'});
  await a.call('open',{...data,stamp:preview.stamp});
  const current=await a.snapshot();
  assert.equal(current.opening.asOf,asOf);
  assert.equal(current.totals.money,'3000000');
  assert.equal(current.totals.accumulatedProfit,null);
  const day=new Date(Date.parse(asOf)+7*3600_000).toISOString().slice(0,10);
  assert.equal((await a.call('day')).day,day);
  assert.ok(/vốn gốc/.test(current.missing.join(' ')));
});
