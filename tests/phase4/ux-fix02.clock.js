// Chạy riêng để không cộng một phút chờ vào mỗi lượt hồi quy.
// node --test tests/phase4/ux-fix02.clock.js
import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {fixture,act} from './ux-fixture.js';
import {pay} from '../../lib/pay/service.js';

test('UX-01 FIX-02 • qua hạn kho một phút bằng đồng hồ thật', {timeout:120000},async t=>{
  const a=await fixture(t);
  const {version}=await a.store.stockView(a.channel);
  await a.store.stockWrite(a.channel,act('policy',{minutes:1,version}));
  const {orderId:chat}=await a.chat(),{orderId:web}=await a.place();
  const {orderId:saved}=await a.chat({source:'manual'});
  const original=new Date((await a.detail(saved)).stock.expiresAt).getTime();
  const chatEnd=new Date((await a.detail(chat)).stock.expiresAt).getTime();
  const webEnd=new Date((await a.detail(web)).stock.expiresAt).getTime();
  await a.run();
  const record=async(id,op,amount,reference,extra={})=>{
    const o=await a.detail(id);
    return pay(a.ctx(),op,{orderId:id,version:o.version,stockVersion:o.stock.version,verified:true,
      amount,account:o.deposit.account,reference,occurredAt:new Date().toISOString(),...extra});
  };
  await record(chat,'manual',50000,'C1');
  await record(saved,'manual',50000,'D1');
  const events=[];
  for(const ref of ['W1','W2']){
    const ev=await a.send(web,'amount',ref);
    assert.equal(ev.state,'review');
    events.push({eventId:ev.eventId,reference:ref,occurredAt:new Date().toISOString()});
  }
  assert(Date.now()<Math.min(webEnd,chatEnd));
  await delay(Math.max(webEnd,chatEnd,original)-Date.now()+250);
  await a.store.stockSweep(a.channel);
  await a.run();
  assert(Date.now()>Math.max(webEnd,chatEnd));
  assert.equal((await a.detail(web)).stock.overdue,true);
  await t.test('Zalo nhận thêm sau mốc cũ',async()=>{
    await record(chat,'additional',190000,'C2');
    const o=await a.detail(chat);
    assert.deepEqual([o.net,o.deposit.cod,o.payments.length,o.stock.state],[240000,0,2,'held']);
  });
  await t.test('Web xử lý W2 rồi W1 theo giờ tiền về trước hạn',async()=>{
    for(const ev of events.reverse()){
      const o=await a.detail(web);
      const r=await record(web,o.deposit.expiredHold?'continueOrder':'reviewReceipt',50001,ev.reference,
        {...ev,reason:'Đã so giờ tiền về và kiểm kho'});
      assert.equal(r.timing,'onTime');
      if(ev.reference==='W2')assert.equal((await a.jobs()).filter(j=>j.order_id===web).length,0);
    }
    const o=await a.detail(web);
    assert.deepEqual([o.net,o.deposit.cod,o.payments.length,o.deposit.review,o.deposit.temporary],[100002,139998,2,false,false]);
  });
  await t.test('Báo có đến sau khi mốc giữ đã được gỡ, vẫn so với giờ cũ trên QR',async()=>{
    const ev=await a.send(saved,'amount','D2');
    const o=await a.detail(saved);
    assert.equal(o.stock.expiresAt,null);
    assert.equal(o.deposit.expiredHold,true);
    assert.equal(new Date(o.deposit.holdEnd).getTime(),original);
    const r=await record(saved,'continueOrder',50001,'D2',{eventId:ev.eventId,
      occurredAt:o.signals[0].occurredAt,reason:'Báo có tới muộn nhưng tiền về trước hạn'});
    assert.equal(r.timing,'onTime');
    assert.equal((await a.detail(saved)).due,139999);
  });
  assert.equal((await a.jobs()).length,3);
});
