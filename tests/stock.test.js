import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore,postgresDatabase} from '../lib/orders/database.js';
import {verifyVariants} from '../lib/stock/identity.js';
import {testDatabase} from './engine.js';
const pg=process.env.ORDER_PG_TEST==='1';
let db,second,store,peer;
before(async()=>{
  db=pg?postgresDatabase('test'):await testDatabase();
  second=pg?postgresDatabase('test'):db;
  if(pg) for(const conn of [db,second]) {
    const meta=await conn.check();
    assert.equal(meta.schema,'shop_tests');
    assert.equal(meta.migration,'009');
  }
  store=createStore(db);
  peer=createStore(second);
});
after(async()=>{if(pg)await second.close();await db.close();});
const products=['90','100','N'].map(s=>({sku:s==='N'?'N01':'A'+s,code:s==='N'?'N01':'A01',name:s==='N'?'Nón mây':'Bộ Gấu',
  color:s==='N'?'':'Hồng',size:s==='N'?'':s,active:true,aliases:[],price:s==='N'?35000:65000}));
const cmd=(op,data)=>({op,data,id:randomUUID()});
const now=()=>new Date().toISOString();
const contact={recipient:'Khách thử',address:'Địa chỉ giả',phone:'0900000011'};
const item=(sku,quantity=1)=>({sku,quantity,price:sku==='N01'?35000:65000});
const buy=(sku,received,price,extra={})=>({sku,ordered:null,received,good:received,bad:0,pending:0,price,discount:0,...extra});
const supplier={code:'NCC1',name:'Xưởng thử',contact:'',active:true,version:0};
const payment=(amount=50000)=>({amount,method:'bank',account:'Quỹ A',reference:randomUUID(),verified:true,occurredAt:now()});
function invoice(lines,extra={}) {
  return {id:randomUUID(),version:0,supplier:'NCC1',occurredAt:now(),fee:0,discount:0,basis:'value',note:'',external:'',lines,paid:null,payable:null,...extra};
}
async function shop(initial,extra={}) {
  const channel='k'+randomUUID().slice(0,8);
  const context={channel,roomId:'101'};
  const read=()=>store.stockView(channel);
  const write=(op,data)=>store.stockWrite(channel,cmd(op,data));
  const balance=async(sku='A90')=>(await read()).catalog.find(v=>v.sku===sku);
  const clean=async()=>assert.deepEqual(await store.stockCheck(channel),[]);
  const receive=(...args)=>write('receipt',invoice(...args));
  for (const v of products) await store.write(context,cmd('catalog',v));
  await write('supplier',supplier);
  let serial=20;
  async function order(lines=[item('A90')],roomId='101',client=store) {
    const id=String(++serial),customer='u:'+id,room={channel,roomId};
    const chat={key:'m:'+id,messageId:id,userId:id,roomId,comment:'Chị chốt mẫu này',receivedAt:now()};
    await store.write(room,cmd('save',{key:chat.key,lines,more:true,reviewed:true}),chat);
    const detail=()=>client.managedDetail(room,customer);
    async function command(op,data={verified:true}){
      const {version,draftVersion}=await detail();
      return {...cmd(op,data),customer,version,draftVersion};
    }
    const send=(r,source)=>client.manage(room,r,source);
    const act=async(op,data,source)=>send(await command(op,data),source);
    const confirm=()=>act('confirm');
    const ready=async()=>{await act('stage',{stage:'packing'});await act('stage',{stage:'ready'});};
    const move=async(action,extra={})=>{
      const o=await detail();
      return client.stockWrite(channel,cmd('delivery',{orderId:o.id,orderVersion:o.version,version:o.stock.version,action,source:randomUUID(),...extra}));
    };
    await act('contact',contact);
    return {detail,command,act,confirm,send,move,ready,customer,room,chat};
  }
  async function plan(qty,overrides={}) {
    const {version,stamp}=await read();
    return {version,stamp,startedAt:new Date(Date.now()-3600000).toISOString(),minutes:null,orders:[],external:[],debts:[],
      lines:products.map(({sku},i)=>({sku,good:qty[i]??null,pending:0,bad:0,cost:qty[i]==null?null:60000})),...overrides};
  }
  if(initial) await write('open',await plan(initial,extra));
  return {channel,context,read,write,balance,clean,receive,order,plan};
}
test('STOCK 01–03 • không tự bật, đầu kỳ giữ, ngoài kho, số 0, thiếu vốn, chống chốt lại',async()=>{
  const a=await shop();
  assert.equal((await a.read()).enabled,false);
  const old=await a.order([item('A90',3)]);
  const confirm=await old.command('confirm');
  const before=await a.plan([10,0,null]);
  const reply=await old.send(confirm);
  await assert.rejects(a.write('open',before),{code:'STALE'});
  const o=await old.detail();
  const input=await a.plan([10,0,null],{orders:[{id:o.id,version:o.version,state:'held'}],
    external:[{sku:'A90',quantity:4,state:'transit',cost:50000,source:'VH1'}],
    debts:[{supplier:'NCC1',source:'Đầu kỳ',payable:120000,paid:null}]});
  Object.assign(input.lines[0],{pending:1,bad:2,cost:null});
  await a.write('openingDraft',input);
  assert.equal((await a.read()).opening.lines[0].bad,2);
  input.version++;
  await assert.rejects(a.write('open',{...input,lines:input.lines.map(l=>({...l,good:1}))}),/A90.*DH/);
  const request=cmd('open',input);
  const res=await store.stockWrite(a.channel,request);
  assert.deepEqual(await peer.stockWrite(a.channel,request),res);
  await assert.rejects(a.write('open',input));
  assert.deepEqual(await old.send(confirm),reply);
  const b=await a.balance();
  assert.deepEqual([b.good,b.held,b.available,b.good+b.pending+b.bad,b.transit,b.goodValue],[10,3,7,13,4,null]);
  assert.equal((await a.balance('N01')).good,null);
  assert.equal((await a.balance('A100')).good,0);
  const n=await a.order([item('N01')]);
  await assert.rejects(n.confirm(),{code:'UNCHECKED'});
  assert.equal((await a.read()).debts[0].paid,null);
  await a.write('adjust',{sku:'A90',version:b.version,kind:'cost',bucket:'good',cost:0,reason:'Nguồn tặng xác nhận'});
  assert.equal((await a.balance()).goodValue,0);
  await old.ready();
  await old.move('ship');
  const next=await a.balance();
  assert.deepEqual([next.good,next.held,next.available,next.transit],[7,0,7,7]);
  await a.clean();
});
test('STOCK 04,13,15 • bình quân, giao một lần, nhận lại theo giá vốn gốc',async()=>{
  const a=await shop([0,0,0]);
  for(const price of [60000,80000]) await a.receive([buy('A90',10,price)]);
  assert.equal((await a.balance()).goodValue,1400000);
  const b=await a.order([item('A90',2)]);
  await b.confirm();
  await b.ready();
  assert.equal((await a.balance()).good,20);
  await b.move('ship');
  await assert.rejects(b.move('ship'));
  await assert.rejects(b.act('cancel',{verified:true,reason:'Quá muộn'}));
  const [p]=(await b.detail()).stock.parcels;
  assert.equal(p.cost,140000);
  await a.receive([buy('A90',2,100000)]);
  const r=await a.balance();
  assert.deepEqual([r.good,r.goodValue,r.goodValue/r.good],[20,1460000,73000]);
  await b.move('deliver');
  assert.equal((await a.balance()).transit,0);
  const part={id:p.id,quantity:1};
  await b.move('return',part);
  await b.move('receive',part);
  assert.equal((await a.balance()).pendingValue,70000);
  await b.move('inspect',{...part,good:1,bad:0});
  const x=await a.balance();
  assert.deepEqual([x.good,x.goodValue],[21,1530000]);
  assert.equal((await b.detail()).stock.parcels[0].cost,140000);
  await a.clean();
});

test('STOCK 05–06 • phí theo phần dư, lô cuối, nháp, trùng chứng từ, giảm giá, nợ, giao lặp',async()=>{
  const a=await shop([0,0,0]);
  await a.write('supplier',{...supplier,code:'NCC2'});
  const data=invoice([buy('A90',10,60000),buy('N01',4,100000)],{fee:100001,external:' NH 01',payable:1000000,paid:500000});
  await a.write('receiptDraft',data);
  assert.equal((await a.balance()).good,0);
  data.version++;
  const request=cmd('receipt',data);
  const r=await store.stockWrite(a.channel,request);
  assert.equal(r.result.total,1100001);
  assert.deepEqual(r.result.lines.map(l=>l.fee),[60001,40000]);
  assert.deepEqual(await peer.stockWrite(a.channel,request),r);
  await assert.rejects(a.write('receipt',data),{code:'POSTED'});
  const copy={...data,external:'nh01',id:randomUUID(),version:0};
  await assert.rejects(a.write('receipt',copy),{code:'DUPLICATE'});
  await assert.rejects(store.stockWrite(a.channel,{...request,data:copy}),{code:'KEY_CONFLICT'});
  const b=await a.order([item('A90',2),item('N01',4),item('A90',8)]);
  await b.confirm();await b.ready();await b.move('ship');
  const {parcels}= (await b.detail()).stock;
  assert.equal(parcels.reduce((n,p)=>n+p.cost,0),1100001);
  assert.deepEqual([(await a.balance()).goodValue,(await a.balance('N01')).goodValue],[0,0]);
  await a.write('receipt',{...copy,supplier:'NCC2'});
  await a.receive([buy('A90',10,60000)]);
  const old=invoice([buy('N01',1,1000)],{occurredAt:'2020-01-01T00:00:00Z'});
  await assert.rejects(a.write('receipt',old),{code:'CUTOFF'});
  const gift=[buy('N01',2,0,{good:0,bad:1,pending:1})];
  await assert.rejects(a.receive(gift,{fee:3}),{code:'BASIS'});
  const split=await a.receive(gift,{fee:3,basis:'quantity'});
  assert.deepEqual([split.result.lines[0].pendingValue,split.result.lines[0].badValue],[2,1]);
  const net=await a.receive([buy('N01',2,1000,{discount:50})],{discount:100,fee:15});
  assert.equal(net.result.total,1865);
  await assert.rejects(a.receive([buy('N01',1,1000,{bad:1})]),{code:'QUANTITY'});
  await a.clean();
});
test('STOCK 07–08,17 • hai kết nối tranh món cuối, thứ tự ngược, không giữ dở nhóm hoặc trùng SKU',async()=>{
  const a=await shop([1,0,2]);
  const bad=await a.order([item('N01'),item('A90'),item('A90'),item('A100')]);
  await assert.rejects(bad.confirm(),/A100|cần 2, còn 1/);
  assert.equal((await a.balance('N01')).held,0);
  const x=await a.order([item('A90'),item('N01')],'202'),y=await a.order([item('N01'),item('A90')],'303',peer);
  const race=await Promise.allSettled([x.confirm(),y.confirm()]);
  assert.equal(race.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(race.find(r=>r.status==='rejected').reason.code,'SHORT');
  const [winner,loser]=race[0].status==='fulfilled'?[x,y]:[y,x];
  assert.equal((await loser.detail()).status,'draft');
  assert.equal((await a.balance()).available,0);
  const cancel=await winner.command('cancel',{reason:'Đổi ý',verified:true});
  assert.deepEqual(await winner.send(cancel),await winner.send(cancel));
  await assert.rejects(winner.act('cancel',cancel.data));
  assert.equal((await a.balance()).available,1);
  await loser.confirm();
  await a.clean();
});
const edit=(lines)=>({lines:lines.map((l,i)=>({...l,position:i+1})),reason:'Đổi theo yêu cầu'});
test('STOCK 09,11 • đổi size sau nhập, thay lượng, bỏ dòng, cọc, hoàn và phiếu không nhân giữ',async()=>{
  const a=await shop([3,0,2]);
  const x=await a.order([item('A90'),item('N01')]);
  await x.confirm();
  const before=await x.detail();
  const change=edit([item('A100'),item('N01')]);
  await assert.rejects(x.act('edit',change),{code:'SHORT'});
  assert.deepEqual(await x.detail(),before);
  await a.receive([buy('A100',3,100000)]);
  await x.act('edit',change);
  assert.deepEqual([(await a.balance()).held,(await a.balance('A100')).held],[0,1]);
  await x.act('edit',edit([item('A100',2),{remove:true}]));
  const b=await a.balance('A100');
  assert.deepEqual([b.held,(await a.balance('N01')).held],[2,0]);
  await x.act('receive',payment());
  await x.act('receive',payment(10000));
  await store.slip(x.room,x.customer);
  await store.slip(x.room,x.customer,before.version);
  assert.deepEqual(await a.balance('A100'),b);
  await x.act('cancel',{verified:true,reason:'Khách hủy'});
  const o=await x.detail();
  assert.equal(o.refund,60000);
  assert.equal((await a.balance('A100')).held,0);
  const n=(await a.balance('A100')).version;
  await x.act('refund',{...payment(),receiptId:o.payments[0].id,reason:'Trả cọc'});
  assert.equal((await a.balance('A100')).version,n);
  await a.clean();
});
test('STOCK 10,17 • nhóm FIX-04 với cọc, lỗi sau bút toán kho thứ hai, gửi lại sau commit',async()=>{
  const a=await shop([1,2,0]),x=await a.order([item('A100')]);
  await x.confirm();await x.act('receive',payment());
  const old=await x.detail();
  const chat={...x.chat,key:'m:555',messageId:'555',comment:'A01 hồng 90 + N01'};
  const add=await x.command('add',{key:chat.key,verified:true,reason:'Thêm hai món',lines:[
    {...item('A90'),slot:'0-11-0',action:'keep'},{...item('N01'),slot:'14-17-0',action:'keep'}]});
  await assert.rejects(x.send(add,chat),{code:'SHORT'});
  assert.deepEqual(await x.detail(),old);
  assert.deepEqual([old.total,old.due,old.stock.holds[0].quantity],[65000,15000,1]);
  await a.receive([buy('N01',1,21000)]);
  const before=await x.detail();
  const faulty=createStore({transaction:fn=>db.transaction(tx=>fn({query:async(sql,args)=>{
    const r=await tx.query(sql,args);
    if (sql.includes('INSERT INTO stock_movements') && args[2]===2) throw Error('Ngắt sau bút toán');
    return r;
  }}))});
  await assert.rejects(faulty.manage(x.room,add,chat),/Ngắt sau bút toán/);
  assert.deepEqual(await x.detail(),before);
  assert.equal((await a.balance()).held,0);
  const ok=await x.send(add,chat);
  assert.deepEqual(await peer.manage(x.room,add,chat),ok);
  const result=await x.detail();
  assert.deepEqual([result.total,result.due,result.stock.holds.length],[165000,115000,3]);
  await a.clean();
});
test('STOCK 12 • hết hạn, đơn cọc và không hạn, hai tác vụ sau khởi động, giữ lại',async()=>{
  const a=await shop([4,0,0]);
  const unlimited=await a.order();
  await unlimited.confirm();
  await a.write('policy',{minutes:10,version:1});
  const x=await a.order(),y=await a.order();
  await x.confirm();await y.confirm();
  await x.ready();await y.act('receive',payment());
  // Mốc giả chỉ trên kênh thử, đồng hồ vẫn do PostgreSQL quyết định.
  await db.transaction(tx=>tx.query("UPDATE stock_orders SET expires_at=clock_timestamp()-interval '2 minutes' WHERE channel=$1 AND expires_at IS NOT NULL",[a.channel]));
  const restart=createStore(second);
  const due=await Promise.all([restart.stockSweep(a.channel),store.stockSweep(a.channel)]);
  assert.equal(due.flat().length,1);
  assert.equal((await x.detail()).stock.state,'released');
  assert.equal((await y.detail()).stock.state,'held');
  assert.equal((await unlimited.detail()).stock.expiresAt,null);
  await assert.rejects(x.move('ship'));
  await x.move('rehold');
  await x.move('ship');
  await a.clean();
});
test('STOCK 14 • hoàn một phần, nhận theo dòng, kiểm đạt và lỗi, chặn trùng hoặc vượt',async()=>{
  const a=await shop([2,0,0]);
  const x=await a.order([item('A90',2)]);
  await x.confirm();await x.ready();await x.move('ship');await x.move('fail');
  const [p]=(await x.detail()).stock.parcels;
  const part={id:p.id,quantity:1,source:'HA01'};
  await x.move('receive',part);
  await assert.rejects(x.move('receive',part),{code:'DUPLICATE'});
  await x.move('receive',{...part,source:'HA02'});
  const b=await a.balance();
  assert.deepEqual([b.pending,b.available,b.returning],[2,0,0]);
  await assert.rejects(a.write('adjust',{sku:b.sku,version:b.version,kind:'pass',quantity:1,reason:'Không có quyền bỏ qua'}));
  await x.move('inspect',{id:p.id,quantity:2,good:1,bad:1});
  await assert.rejects(x.move('receive',{id:p.id,quantity:1}),{code:'LIMIT'});
  const end=await a.balance();
  assert.deepEqual([end.available,end.bad,end.badValue,end.goodValue],[1,1,60000,60000]);
  await a.clean();
});
test('STOCK 16,18 • chặn sửa số cũ, giảm dưới giữ, tái sử dụng SKU và thay đổi chéo shop',async()=>{
  const a=await shop([3,0,0]),b=await shop([8,0,0]);
  const x=await a.order();
  const change={sku:'A90',version:1,quantity:0,kind:'count',reason:'Kiểm đếm'};
  await x.confirm();
  await assert.rejects(a.write('adjust',change),{code:'STALE'});
  await assert.rejects(a.write('adjust',{...change,version:2}),/DH/);
  await assert.rejects(store.write(a.context,cmd('catalog',{...products[0],size:'105'})),{code:'SKU_IN_USE'});
  await assert.rejects(store.write(a.context,cmd('catalog',{...products[0],oldSku:'A90',sku:'NEW'})),{code:'SKU_IN_USE'});
  await assert.rejects(b.write('delivery',{orderId:(await x.detail()).id,action:'ship',source:'123'}),{code:'ORDER'});
  for(const [kind,quantity] of [['damage',2],['recover',1],['discard',1],['count',3]]) {
    await a.write('adjust',{...change,version:(await a.balance()).version,quantity,kind,cost:50000});
  }
  assert.equal((await b.balance()).good,8);
  assert.equal((await store.stockHistory(a.channel,'A90')).length,6);
  await a.clean();await b.clean();
});

test('STOCK 02,13,16 • đơn đi trước mốc, lô hoàn ngoài, chặn trùng mã giữa hai đơn và điều chỉnh liên kết',async()=>{
  const a=await shop(),old=await a.order();
  await old.confirm();
  const o=await old.detail();
  const plan=await a.plan([2,0,0],{
    orders:[{id:o.id,version:o.version,state:'transit',source:'VD 00'}],
    external:[{sku:'N01',quantity:2,cost:15000,state:'returning',source:'Đối soát cũ'}]
  });
  await a.write('open',plan);
  assert.deepEqual([(await a.balance()).transit,(await a.balance()).available],[1,2]);
  await assert.rejects(old.act('stage',{stage:'packing'}),{code:'STATE'});
  await old.move('deliver');
  assert.equal((await a.balance()).available,2);
  const [p]=(await a.read()).parcels;
  await a.write('parcel',{action:'receive',id:p.id,version:p.version,quantity:2,source:'Về kho'});
  await a.write('parcel',{action:'inspect',id:p.id,version:p.version+1,quantity:2,good:1,bad:1,source:'Kiểm bên ngoài'});
  const n=await a.balance('N01');
  assert.deepEqual([n.available,n.goodValue,n.bad,n.badValue,n.pending,n.returning],[1,15000,1,15000,0,0]);
  for(const [bad,ok] of [['vd00','VD01'],['vd 01','VD02']]) {
    const x=await a.order();
    await x.confirm();await x.ready();
    await assert.rejects(x.move('ship',{source:bad}),{code:'DUPLICATE'});
    assert.equal((await x.detail()).stock.state,'held');
    await x.move('ship',{source:ok});
  }
  const r=await a.receive([buy('A90',3,65000)]);
  const change={sku:'A90',version:(await a.balance()).version,quantity:2,kind:'count',receiptId:r.id,reason:'Kiểm lại có một sản phẩm thiếu'};
  await assert.rejects(a.write('adjust',{...change,reason:''}));
  await a.write('adjust',change);
  const [row]=await store.stockHistory(a.channel,'A90');
  assert.deepEqual([row.receiptId,row.reason,row.delta.good,row.after.goodValue],[r.id,change.reason,-1,130000]);
  await a.clean();
});

test('S3 • khóa danh tính ngay khi có nháp, cho đổi tên, giá và ngừng bán',async()=>{
  const a=await shop();
  const chat={key:'m:111',messageId:'111',userId:'111',roomId:'101',comment:'Mẫu thử',receivedAt:now()};
  await store.write(a.context,cmd('save',{key:chat.key,lines:[item('A90')],more:true,reviewed:true}),chat);
  for (const changes of [{size:'110'},{color:'Đỏ'},{code:'K01'},{oldSku:'A90',sku:'A110'}]) {
    await assert.rejects(peer.write(a.context,cmd('catalog',{...products[0],...changes})),{code:'SKU_IN_USE'});
  }
  await peer.write(a.context,cmd('catalog',{...products[0],name:'Gấu nhỏ',price:75000,active:false}));
  await peer.write(a.context,cmd('catalog',{...products[0],sku:'A110',size:'110',name:'Gấu nhỏ',creating:true}));
  assert.equal((await a.balance()).active,false);
  assert.equal((await store.open(a.context)).orders[0].total,65000);
});
test('S3 • thiếu căn cứ ở một dòng phải chặn cả đơn, không đoán từ SKU',()=>{
  const line={sku:'A90',name:'A01 · Tên cũ · Hồng · size 90',color:'Hồng',size:'90'};
  const next={...line,sku:'A100',name:'A01 · Tên cũ · Hồng · size 100',size:'100'};
  for(const fields of [{name:'A100'},{size:null},{color:null},{name:'A01 · Tên cũ · Hồng'}]) {
    assert.throws(()=>verifyVariants(123,[line,{...next,...fields}],products),err=>
      err.code==='VARIANT_MISMATCH' && /DH000123.*A100.*thiếu căn cứ.*A01.*Hồng.*100.*đối chiếu/i.test(err.message));
  }
  assert.doesNotThrow(()=>verifyVariants(123,[line,next],products));
});
test('S3 • dữ liệu cũ lệch size trước khi mở màn hình, chặn chốt kho và giữ nháp cũ',async()=>{
  const a=await shop(),x=await a.order(),y=await a.order([item('A100')]);
  await x.confirm();
  const o=await x.detail();
  const mutate=(sku,size)=>db.transaction(tx=>tx.query('UPDATE draft_variants SET size=$3 WHERE channel=$1 AND sku=$2',[a.channel,sku,size]));
  await mutate('A90','110');
  const input=await a.plan([1,1,0],{orders:[{id:o.id,version:o.version,state:'held'}]});
  const mismatch=/DH\d+.*A90.*90.*110.*đối chiếu/i;
  await assert.rejects(a.write('open',input),mismatch);
  assert.equal((await a.read()).enabled,false);
  assert.match((await a.read()).orders[0].issues[0],mismatch);
  await mutate('A90','90');
  await mutate('A100','120');
  await a.write('open',await a.plan([1,1,0],{orders:input.orders}));
  await assert.rejects(y.confirm(),/DH\d+.*A100.*100.*120.*đối chiếu/i);
  assert.equal((await y.detail()).status,'draft');
  assert.equal((await a.balance('A100')).held,0);
  await a.clean();
});
test('S1 • cùng mã nguồn đầu kỳ, nháp, hàng về sau, hai tab và hai shop',async()=>{
  const debt={supplier:'NCC1',source:'PN-001',payable:600000,paid:0};
  const a=await shop([0,0,0],{debts:[debt]}),b=await shop([0,0,0]);
  const lines=[buy('A90',10,60000)],external=' pn- 001 ';
  const draft=invoice(lines,{external});
  await a.write('receiptDraft',draft);draft.version++;
  await assert.rejects(a.write('receipt',draft),{code:'OPENING_SOURCE'});
  const review={kind:'late',source:debt.source,confirmed:true,reason:'Đã ứng trước, kiểm lại biên bản nhận mới'};
  await assert.rejects(a.write('receipt',{...draft,review,payable:600000}),{code:'DEBT'});
  await assert.rejects(a.write('receipt',{...draft,review:{...review,kind:'separate'}}),{code:'OPENING_SOURCE'});
  const input={...draft,paid:0,payable:0,review};
  const first=cmd('receipt',input),second=cmd('receipt',{...input,id:randomUUID(),version:0,external:'Pn-001'});
  const result=await Promise.allSettled([store.stockWrite(a.channel,first),peer.stockWrite(a.channel,second)]);
  assert.equal(result.filter(r=>r.status==='fulfilled').length,1);
  const i=result.findIndex(r=>r.status==='fulfilled');
  assert.deepEqual(await peer.stockWrite(a.channel,[first,second][i]),result[i].value);
  assert.equal((await a.balance()).good,10);
  const v=await a.read();
  assert.equal(v.debts.concat(v.receipts.filter(r=>r.posted).map(r=>r.data)).reduce((n,r)=>n+r.payable-r.paid,0),600000);
  await b.receive(lines,{external,payable:600000});
  assert.equal((await b.balance()).good,10);
  await a.clean();await b.clean();
});
test('S1 • nguồn cũ là ghi chú, phải đối chiếu, chứng từ mới cùng số tiền vẫn được ghi',async()=>{
  const a=await shop([10,0,0],{debts:[{supplier:'NCC1',source:'Nợ xưởng tháng trước',payable:600000,paid:0}]});
  const data={external:'PN-02',payable:600000,paid:0};
  const lines=[buy('A90',10,60000)];
  await assert.rejects(a.receive(lines,data),{code:'OPENING_SOURCE'});
  const review={kind:'separate',confirmed:true,reason:'Đã kiểm chứng từ mua lô mới'};
  await a.receive(lines,{...data,review});
  assert.equal((await a.balance()).good,20);
  await a.clean();
});
test('S1 • cùng ghi chú đầu kỳ chỉ nhận hàng về sau một lần dù đổi số phiếu',async()=>{
  const debt={supplier:'NCC1',source:'T12',sourceKind:'note',payable:60000,paid:0};
  const a=await shop([0,0,0],{debts:[debt]});
  const lines=[buy('A90',1,60000)],data={external:'P01',paid:0,payable:0};
  const review={kind:'late',source:debt.source,reason:'Biên bản nhận muộn',confirmed:true};
  await assert.rejects(a.receive(lines,data),{code:'OPENING_SOURCE'});
  await assert.rejects(a.receive(lines,{...data,review:{...review,reason:' '}}),{code:'REASON'});
  await a.receive(lines,{...data,review});
  await assert.rejects(a.receive(lines,{...data,external:'P02',review}),{code:'DUPLICATE'});
  assert.equal((await a.balance()).good,1);
  assert.equal((await a.read()).receipts.length,1);
  await a.clean();
});
test('S2 • hai lô hoàn, vốn chờ thường từ phiếu nhập, lấy phần chưa rõ ra trước',async()=>{
  const a=await shop([0,0,0],{external:[null,30000].map((cost,i)=>({
    sku:'A90',quantity:1,state:'returning',source:'HT'+i,cost
  }))});
  const act=async(source,action,split={})=>{
    const p=(await a.read()).parcels.find(x=>x.source===source);
    await a.write('parcel',{id:p.id,version:p.version,action,quantity:1,source:randomUUID(),...split});
  };
  await act('HT0','receive');
  assert.equal((await a.balance()).returningValue,30000);
  await act('HT1','receive');
  await a.receive([buy('A90',2,60000,{pending:2,good:0})],{fee:1});
  let b=await a.balance();
  assert.deepEqual(b.pendingSplit,{qty:2,value:120001,returnValue:null});
  await a.write('adjust',{sku:'A90',version:b.version,kind:'fail',quantity:1,reason:'Kiểm lô nhập'});
  b=await a.balance();
  assert.deepEqual([b.badValue,b.pendingValue,b.pendingSplit.value],[60001,null,60000]);
  await act('HT0','inspect',{good:0,bad:1});
  assert.equal((await a.balance()).pendingValue,90000);
  await act('HT1','inspect',{good:1,bad:0});
  b=await a.balance();
  assert.deepEqual([b.goodValue,b.pendingValue,b.pending,b.badValue],[30000,60000,1,null]);
  await a.clean();
});
test('S2 • kiểm đảo thứ tự, vốn thường và hoàn độc lập, tách lỗi và kiểm từng phần',async()=>{
  for(const [regular,returned,first] of [[60000,null,true],[60000,null,false],[null,25000,true],[60000,25000,false],[0,null,true]]) {
    const a=await shop();
    const data=await a.plan([1,0,0],{external:[{sku:'A90',quantity:2,state:'returning',cost:returned,source:'V01'}]});
    Object.assign(data.lines[0],{pending:2,cost:regular});
    await a.write('open',data);
    const parcel=async(action,quantity,split={})=>{
      const [p]=(await a.read()).parcels;
      await a.write('parcel',{id:p.id,version:p.version,action,quantity,source:randomUUID(),...split});
    };
    const ordinary=async()=>a.write('adjust',{sku:'A90',version:(await a.balance()).version,kind:'pass',quantity:1,reason:'Kiểm phần thường'});
    const inspect=()=>parcel('inspect',1,{good:0,bad:1});
    await parcel('receive',2);
    for(const act of first?[ordinary,inspect]:[inspect,ordinary])await act();
    const middle=await a.balance();
    assert.deepEqual([middle.good,middle.goodValue,middle.pending,middle.returnPending,middle.bad,middle.badValue,middle.pendingValue],
      [2,regular===null?null:2*regular,2,1,1,returned,returned===null||regular===null?null:regular+returned]);
    if(first)await ordinary();else await inspect();
    assert.equal((await a.balance()).pendingValue,first?returned:regular);
    if(first)await inspect();else await ordinary();
    const done=await a.balance();
    assert.deepEqual([done.goodValue,done.pendingValue,done.badValue],[regular===null?null:3*regular,0,returned===null?null:2*returned]);
    await a.clean();
  }
});
test('Hết hạn • thu muộn sau khi khách khác giữ món cuối, không được giao và phải nằm trong danh sách cần xử lý',async()=>{
  const a=await shop([1,0,0],{minutes:1});
  const x=await a.order(),y=await a.order([item('A90')],'202',peer);
  await x.confirm();await x.ready();
  await db.transaction(tx=>tx.query("UPDATE stock_orders SET expires_at=clock_timestamp()-interval '1 second' WHERE channel=$1",[a.channel]));
  await y.confirm();
  const receive=await x.command('receive',payment(65000));
  assert.deepEqual(await x.send(receive),await peer.manage(x.room,receive));
  const old=await x.detail(),winner=await y.detail();
  assert.deepEqual([old.stock.state,old.net,old.stock.holds.length,winner.stock.holds[0].quantity],['released',65000,0,1]);
  const room=(await peer.managedRooms(a.channel)).find(r=>r.roomId==='101');
  assert.equal(room.totals.pending,1);
  assert.equal(room.orders[0].unheldPayment,true);
  await assert.rejects(x.move('ship'),{code:'STATE'});
  await assert.rejects(x.move('rehold'),{code:'SHORT'});
  assert.equal((await a.balance()).available,0);
  await a.clean();
});
