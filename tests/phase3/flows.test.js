import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {testDatabase} from '../engine.js';
import {createStore,postgresDatabase} from '../../lib/orders/database.js';
import {context} from '../../lib/phase3/context.js';
import {opening,orderAction,dispatch,prepareSimulator} from '../../lib/phase3/demo.js';
import {orders} from '../../lib/phase3/orders.js';
import {web,checkout} from '../../lib/web/service.js';
import {finance} from '../../lib/finance/service.js';
import {pay} from '../../lib/pay/service.js';
import {report} from '../../lib/report/service.js';

const pg=process.env.ORDER_PG_TEST==='1';
let db,second;
before(async()=>{
  db=pg?postgresDatabase('test'):await testDatabase();
  second=pg?postgresDatabase('test'):db;
  if(pg)for(const connection of [db,second])assert.equal((await connection.check()).schema,'shop_tests');
  else db.target='test';
});
after(async()=>{if(pg)await second.close();await db.close();});
const now=()=>new Date().toISOString();
const cmd=(op,data)=>({id:randomUUID(),op,data});
const contact={recipient:'Mẹ thử',phone:'0900000011',address:'Địa chỉ thử'};
const lines=[{sku:'B01',price:65000,quantity:1},{sku:'N01',price:35000,quantity:1}];

async function setup() {
  const channel='t'+randomUUID().slice(0,8),room={channel,roomId:'12345'};
  const store=createStore(db),peer=createStore(second);
  const owner=(other=false)=>context(other?second:db,channel,{store:other?peer:store,role:'owner',actor:'Chủ thử'});
  for(const {sku,price} of lines)await store.write(room,cmd('catalog',{code:sku,sku,name:sku,price,active:true,color:'',size:'',aliases:[]}));
  const {stamp,version}=await store.stockView(channel);
  await store.stockWrite(channel,cmd('open',{stamp,version,startedAt:new Date(Date.now()-60000).toISOString(),
    minutes:10,orders:[],external:[],debts:[],lines:lines.map(({sku},i)=>({sku,good:1,cost:i?20000:60000}))}));
  await finance(owner(),'open',{...opening,cash:9920000});
  await web(owner(),'save',{name:'Shop thử',enabled:true,version:0,products:lines.map(({sku})=>({code:sku,variants:[{sku,enabled:true}]}))});
  const order=id=>orders(owner(),'detail',{id});
  const balance=async sku=>(await store.stockView(channel)).catalog.find(v=>v.sku===sku);
  const jobs=async()=>db.transaction(async tx=>(await tx.query("SELECT count(*)::int n FROM print_jobs WHERE channel=$1 AND origin='auto'",[channel])).rows[0].n,true);
  return {owner,order,store,peer,channel,room,balance,jobs};
}

test('GĐ3 • web và LIVE tranh món cuối, Zalo sau hủy, mất phản hồi, hết giữ và cọc muộn',async()=>{
  const {owner,store,peer,channel,room,order,balance,jobs}=await setup();
  await prepareSimulator(owner());
  const data={requestId:randomUUID(),lines:[lines[0]],contact};
  const w=await checkout(owner(),'web',data);
  assert.deepEqual(await checkout(owner(true),'web',data),w);
  await assert.rejects(checkout(owner(),'web',{...data,lines}),{code:'WEB_CONFLICT'});
  const z=await checkout(owner(),'zalo',{...data,requestId:randomUUID()});
  const chat={userId:'11',messageId:'1',key:'m:1',comment:'Chốt',receivedAt:now(),roomId:room.roomId};
  await store.write(room,cmd('save',{key:chat.key,lines:data.lines,reviewed:true}),chat);
  const initial=await store.managedDetail(room,'u:11');
  await store.manage(room,{...cmd('contact',contact),customer:'u:11',version:initial.version,draftVersion:initial.draftVersion});
  const live=await store.managedDetail(room,'u:11');
  assert.equal(await jobs(),0);
  const ids=[w.orderId,live.id];
  const race=await Promise.allSettled(ids.map((id,i)=>orderAction(owner(i===1),id,'confirm',{verified:true})));
  assert.equal(race.filter(r=>r.status==='fulfilled').length,1);
  const loser=race.findIndex(r=>r.status==='rejected');
  assert.equal(race[loser].reason.code,'SHORT');
  assert.equal((await order(ids[loser])).contact.phone,contact.phone);
  assert.equal((await balance('B01')).held,1);
  assert.equal(await jobs(),1);
  await assert.rejects(orderAction(owner(),z.orderId,'confirm',{verified:true}),{code:'SHORT'});
  await orderAction(owner(),ids[1-loser],'cancel',{verified:true,reason:'Khách đổi ý'});
  const o=await order(z.orderId);
  const request={...cmd('confirm',{verified:true}),customer:o.customer,version:o.version,draftVersion:o.draftVersion};
  const confirm=client=>client.manage({channel,roomId:'zalo'},request);
  assert.deepEqual(await confirm(store),await confirm(peer));
  assert.equal(await jobs(),2);
  await db.transaction(tx=>tx.query("UPDATE stock_orders SET expires_at=clock_timestamp()-interval '1 minute' WHERE channel=$1 AND order_id=$2",[channel,z.orderId]));
  await store.stockSweep(channel);
  assert.equal((await order(z.orderId)).stock.state,'released');
  await orderAction(owner(),z.orderId,'receive',{method:'bank',amount:50000,account:'Ngân hàng',reference:'COC-TRE',verified:true,occurredAt:now()});
  assert.equal((await order(z.orderId)).stock.state,'released');
  assert.equal((await balance('B01')).available,1);
  assert.equal(await jobs(),2);
  assert.equal((await finance(owner(),'snapshot')).totals.advances,'50000');
  assert.equal((await report(owner(),'snapshot',{source:'zalo'})).performance.received,'50000');
  assert.equal((await report(owner(),'snapshot',{roomId:room.roomId})).performance.received,'0');
  assert.deepEqual(await store.stockCheck(channel),[]);
});

async function ship() {
  const opts=await setup(),{owner}=opts;
  const {orderId:id}=await checkout(owner(),'web',{requestId:randomUUID(),lines,contact});
  await orderAction(owner(),id,'confirm',{verified:true});
  for(const stage of ['packing','ready'])await orderAction(owner(),id,'stage',{stage});
  await pay(owner(),'shipment',{orderId:id,carrier:'Hãng thử',tracking:'VC-01',amount:100000});
  const move=(action,data={})=>dispatch(owner(),id,{action,source:randomUUID(),...data});
  await move('ship');
  return {...opts,id,move};
}

test('GĐ3 • thu đủ qua COD, kiểm đạt và hoàn 35.000đ của một dòng, còn lãi 5.000đ',async()=>{
  const {owner,order,id,move,balance}=await ship();
  await move('deliver');
  await pay(owner(),'settle',{reference:'DS-01',account:'Ngân hàng',occurredAt:now(),net:100000,items:[{orderId:id,amount:100000,fee:0}]});
  const parcel=(await order(id)).stock.parcels.find(p=>p.sku==='N01');
  const item={id:parcel.id,quantity:1};
  await move('return',item);
  const pending=await order(id),r=pending.returns[0];
  const approval={id,number:r.number,parcelId:r.parcelId,version:pending.version,reason:'Duyệt trả nón',verified:true};
  const ctx=owner();
  assert.deepEqual(await orders(ctx,'approve',approval),await orders(ctx,'approve',approval));
  assert.equal((await order(id)).refund,35000);
  await move('receive',item);
  assert.equal((await balance('N01')).available,0);
  await move('inspect',{...item,good:1,bad:0});
  assert.equal((await balance('N01')).available,1);
  const o=await order(id);
  const data={id,version:o.version,settlementId:o.allocations[0].id,amount:35000,account:'Ngân hàng',reference:'HOAN-01',
    occurredAt:now(),reason:'Hoàn tiền nón',verified:true};
  const sender=owner();
  assert.deepEqual(await orders(sender,'codRefund',data),await orders(sender,'codRefund',data));
  await assert.rejects(orders(sender,'codRefund',{...data,amount:34000}),{code:'KEY_CONFLICT'});
  const left=await order(id);
  assert.deepEqual([left.status,left.net,left.due,left.refund,left.refunds.length],['confirmed',65000,0,0,1]);
  const {totals}=await finance(owner(),'snapshot');
  assert.deepEqual([totals.revenue,totals.cogs,totals.profit,totals.inventory],['65000','60000','5000','20000']);
  const {performance}=await report(owner(),'snapshot',{source:'web'});
  assert.deepEqual([performance.revenue,performance.profit,performance.received],['65000','5000','65000']);
});

test('GĐ3 • một chứng từ giao thất bại có hai dòng, duyệt từng món, hàng lỗi chưa bán lại',async()=>{
  const {owner,order,id,move,balance}=await ship();
  await move('fail');
  const rows=(await order(id)).returns;
  assert.equal(rows.length,2);
  assert.equal(rows[0].number,rows[1].number);
  for(const r of rows) {
    await orders(owner(),'approve',{id,number:r.number,parcelId:r.parcelId,version:(await order(id)).version,reason:'Không nhận hàng',verified:true});
    const item={id:r.parcelId,quantity:1};
    await move('receive',item);
    const bad=Number(r.sku==='N01');
    await move('inspect',{...item,good:1-bad,bad});
  }
  assert.equal((await balance('N01')).available,0);
  assert.equal((await balance('B01')).available,1);
  const o=await order(id);
  assert.equal(o.due,0);
  const {totals}=await finance(owner(),'snapshot');
  assert.deepEqual([totals.revenue,totals.cogs,totals.cod],['0','0','0']);
});
