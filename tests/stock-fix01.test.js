import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore,postgresDatabase} from '../lib/orders/database.js';
import {testDatabase} from './engine.js';
// Fixture dựa trên tests/stock.test.js tại 30a1d1e. Dùng PGlite mặc định.
// Với PostgreSQL, chỉ dùng DB thử đã kiểm tra. Tạo shop giả có mã riêng từng lượt.
const pg=process.env.ORDER_PG_TEST==='1';
let db,second,store,peer;
before(async()=>{
  db=pg?postgresDatabase('test'):await testDatabase();
  second=pg?postgresDatabase('test'):db;
  if(pg) for(const conn of [db,second]) {
    const meta=await conn.check();
    assert.equal(meta.schema,'shop_tests');
    assert.ok(Number(meta.migration)>=4,'Cần schema thử từ STOCK-01 trở lên');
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
// Cùng shop, nhà cung cấp và chứng từ đã được tính vào đầu kỳ.
const openingDebt={supplier:'NCC1',source:'PN-001',payable:600000,paid:0};
const oldInvoice={external:'PN-001',payable:600000,paid:0};
test('S1 • Ngăn nhập lại hàng và nợ đã ghi nhận đầu kỳ',async()=>{
  const a=await shop([10,0,0],{debts:[openingDebt]});
  let blocked;
  try {await a.receive([buy('A90',10,60000)],oldInvoice);}
  catch(e) {blocked=e;}
  const view=await a.read(),b=await a.balance();
  const posted=view.receipts.filter(r=>r.posted);
  const debt=view.debts.concat(posted.map(r=>r.data)).reduce((sum,r)=>sum+r.payable-r.paid,0);
  assert.deepEqual({good:b.good,posted:posted.length,debt},{good:10,posted:0,debt:600000});
  assert.match(blocked?.message??'',/chứng từ|đầu kỳ|trùng|đối chiếu/i);
  await a.clean();
});
test('S1b • Mã có chữ thường và khoảng trắng vẫn trùng trong cùng nhà cung cấp',async()=>{
  const a=await shop([10,0,0],{debts:[openingDebt]});
  await assert.rejects(a.receive([buy('A90',10,60000)],{...oldInvoice,external:' pn- 001 '}),
    /chứng từ|đầu kỳ|trùng|đối chiếu/i);
  assert.equal((await a.balance()).good,10);
  await a.clean();
});
test('Đối chứng • Hai nhà cung cấp khác nhau có thể dùng cùng số chứng từ',async()=>{
  const a=await shop([10,0,0],{debts:[openingDebt]});
  await a.write('supplier',{...supplier,code:'NCC2',name:'Xưởng thứ hai'});
  await a.receive([buy('A90',10,60000)],{...oldInvoice,supplier:'NCC2'});
  assert.equal((await a.balance()).good,20);
  await a.clean();
});
test('S2 • Chuyển chờ kiểm thường vào hàng tốt không mất giá vốn khi có hàng hoàn chưa rõ vốn',async()=>{
  const a=await shop();
  const data=await a.plan([1,0,0],{external:[{sku:'A90',quantity:1,state:'returning',cost:null,source:'V01'}]});
  data.lines[0].pending=1;
  await a.write('open',data);
  const [p]=(await a.read()).parcels;
  const start=await a.balance();
  assert.deepEqual([start.goodValue,start.pendingValue],[60000,60000]);
  await a.write('parcel',{id:p.id,version:p.version,action:'receive',quantity:1,source:'Nhan1'});
  const b=await a.balance();
  assert.deepEqual([b.pending,b.returnPending],[2,1]);
  await a.write('adjust',{sku:'A90',version:b.version,kind:'pass',quantity:1,reason:'Kiểm hàng đầu kỳ, lô hoàn vẫn chờ kiểm'});
  const r=await a.balance();
  assert.deepEqual([r.good,r.goodValue,r.pending,r.returnPending,r.pendingValue],[2,120000,1,1,null]);
  await a.clean();
});
test('S3 • Đơn chốt size 90 không được giữ size 110 khi đổi thuộc tính cùng SKU',async()=>{
  const a=await shop();
  const x=await a.order();
  await x.confirm();
  const prev=await x.detail();
  assert.equal(prev.lines[0].size,'90');
  let refusal;
  try {await store.write(a.context,cmd('catalog',{...products[0],oldSku:'A90',size:'110'}));}
  catch(err) {refusal=err;}
  if(refusal) {
    assert.match(refusal.message,/SKU|đơn|biến thể|size/i);
    assert.equal((await a.balance()).size,'90');
  } else {
    const plan=await a.plan([1,0,0],{orders:[{id:prev.id,version:prev.version,state:'held'}]});
    let err;
    try {await a.write('open',plan);}catch(e){err=e;}
    const b=await a.balance();
    assert.deepEqual([b.size,b.held,(await a.read()).enabled],['110',0,false]);
    assert.match(err?.message??'',/SKU|đơn|biến thể|size/i);
  }
  assert.equal((await x.detail()).lines[0].size,'90');
  await a.clean();
});
test('Đối chứng • Có thể đổi giá mà không đổi SKU hay giá đã chốt',async()=>{
  const a=await shop();
  const x=await a.order();
  await x.confirm();
  const o=await x.detail();
  await store.write(a.context,cmd('catalog',{...products[0],oldSku:'A90',price:75000}));
  await a.write('open',await a.plan([1,0,0],{orders:[{id:o.id,version:o.version,state:'held'}]}));
  assert.deepEqual([(await a.balance()).held,(await x.detail()).total],[1,65000]);
  await a.clean();
});
