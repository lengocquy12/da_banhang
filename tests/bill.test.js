import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore,postgresDatabase} from '../lib/orders/database.js';
import {testDatabase} from './engine.js';

const cmd=(op,data)=>({id:randomUUID(),op,data});

test('BILL • Khách chỉ nhận bản đã xác nhận, đúng phiên bản, không lộ ghi chú, chặn đơn hủy',async t=>{
  const pg=process.env.ORDER_PG_TEST==='1';
  const db=pg?postgresDatabase('test'):await testDatabase();
  t.after(()=>db.close());
  if(pg)assert.equal((await db.check()).schema,'shop_tests');
  const s=createStore(db),r={channel:'t'+randomUUID().slice(0,8),roomId:'200'},customer='u:101';
  const item={sku:'TEST90',quantity:1,price:65000};
  await s.write(r,cmd('catalog',{sku:item.sku,code:'A',size:'90',name:'Bộ Gấu',color:'Hồng',aliases:[],active:true,price:item.price}));
  await s.write(r,cmd('save',{key:'msg',lines:[item],reviewed:true}),{userId:'101',key:'msg',receivedAt:new Date().toISOString(),comment:'Tin riêng'});
  const get=()=>s.managedDetail(r,customer);
  async function act(op,data) {
    const {version,draftVersion}=await get();
    return s.manage(r,{...cmd(op,data),customer,version,draftVersion});
  }
  // Kể cả khi cờ giao hàng của phiếu nội bộ bị bật, bill khách vẫn chỉ lấy trường công khai.
  const read=v=>s.slip(r,customer,v,true,true);
  const draft=await act('contact',{recipient:'Khách mẫu',phone:'0900000011',address:'Địa chỉ thử',note:'Riêng tư'});
  await assert.rejects(read(draft.version),{code:'STATUS'});
  await act('edit',{lines:[{...item,position:1}],packingNote:'Đóng gói riêng'});
  const ok=await act('confirm',{verified:true});
  const before=await get(),bill=await read(ok.version);
  assert.equal(bill.slipCode,ok.code+'-V'+ok.version);
  assert.equal(bill.due,65000);
  assert.equal(bill.contact,undefined);
  assert.equal(bill.packingNote,undefined);
  assert.doesNotMatch(JSON.stringify(bill),/0900000011|Địa chỉ thử|Khách mẫu|Riêng tư|Tin riêng|Đóng gói riêng/);
  assert.deepEqual(await read(ok.version),bill);
  assert.deepEqual(await get(),before);
  const reference=randomUUID();
  const next=await act('receive',{amount:50000,method:'bank',account:'Quỹ thử',verified:true,occurredAt:new Date().toISOString(),reference});
  await assert.rejects(read(ok.version),{code:'STALE'});
  const paid=await read(next.version);
  assert.equal(paid.due,15000);
  assert.doesNotMatch(JSON.stringify(paid),/Quỹ thử|reference|account/);
  assert.ok(!JSON.stringify(paid).includes(reference));
  const edit=await act('edit',{lines:[{...item,price:40000,position:1}],reason:'Giảm giá'});
  const refund=await read(edit.version);
  assert.equal(refund.due,0);
  assert.equal(refund.refund,10000);
  const internal=await s.slip(r,customer,ok.version,true);
  assert.equal(internal.packingNote,'Đóng gói riêng');
  assert.equal(internal.contact.phone,'0900000011');
  assert.equal(internal.currentVersion,edit.version);
  await act('cancel',{reason:'Đổi ý',verified:true});
  await assert.rejects(read(edit.version),{code:'CANCELLED'});
});
