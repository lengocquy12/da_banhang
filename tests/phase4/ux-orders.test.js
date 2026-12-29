import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as uid} from 'node:crypto';
import {calculateDeposit} from '../../lib/pay/deposit.js';
import {orders} from '../../lib/phase3/orders.js';
import {web,status} from '../../lib/web/service.js';
import {pay} from '../../lib/pay/service.js';
import {finance} from '../../lib/finance/service.js';
import {fixture,lines,sample,contact,act} from './ux-fixture.js';

test('UX-01 • 8 trường hợp tính cọc, đồng nguyên và trả thừa',()=>{
  for(const [total,received,missing,cod,waived=false] of [[240000,0,50000,190000],[240000,20000,30000,190000],
    [240000,50000,0,190000],[240000,80000,0,160000],[240000,240000,0,0],[35000,0,35000,0],[35000,50000,0,null],
    [240000,0,0,240000,true]]) {
    const d=calculateDeposit(total,50000,received,waived);
    assert.deepEqual([d.missing,d.cod,d.excess,d.ready],[missing,cod,Math.max(0,received-total),!missing&&cod!==null]);
  }
  for(const n of [0,1.25,-1,NaN,'50000',2**53])assert.throws(()=>calculateDeposit(240000,n));
});

test('UX-01 • web giữ, nhận cọc đúng một lần, soạn, giao và đối soát 240 → 50 + 170',async t=>{
  const a=await fixture(t);
  const balance=async()=>Number((await finance(a.ctx(),'snapshot')).totals.money);
  const before=await balance();
  const data=sample();
  const [{orderId:id,token},again]=await Promise.all([a.place(data),a.place(data)]);
  assert.equal(again.orderId,id);
  const view=()=>status(a.ctx('guest'),{token});
  assert.equal((await view()).payment.state,'creating');
  assert.equal((await a.detail(id)).deposit.temporary,true);
  assert.deepEqual(await a.jobs(),[]);
  await assert.rejects(a.write(id,'stage',{stage:'ready'}),{code:'DEPOSIT'});
  await assert.rejects(a.write(id,'confirm',{verified:true,policyRevision:1}));
  await assert.rejects(a.store.stockWrite(a.channel,act('delivery',{action:'ship',orderId:id,orderVersion:2,version:1,source:'VC01'})),{code:'DEPOSIT'});
  assert.equal((await orders(a.ctx(),'shift')).counts.deposit,1);
  await Promise.all([a.run(),a.run()]);
  const qr=(await view()).payment;
  assert.equal(qr.amount,50000);
  assert.match(qr.image,/^data:image\/png/);
  assert.equal(qr.deposit.cod,190000);
  assert.equal(qr.simulation,true);
  const results=await Promise.all([a.send(id),a.send(id)]);
  assert.equal(results.filter(r=>r.state==='applied'&&!r.replayed).length,1);
  assert.equal((await view()).payment.state,'paid');
  assert.equal((await view()).payment.image,null);
  assert.equal((await a.detail(id)).deposit.temporary,false);
  assert.equal((await a.detail(id)).due,190000);
  assert.equal((await a.detail(id)).payments.length,1);
  assert.equal(await balance()-before,50000);
  assert.equal((await a.jobs()).length,1);
  await a.store.printing.tick([a.channel]);
  assert.match(JSON.stringify(a.printer.calls.at(-1).rows),/Đã nhận cọc.*190.000đ/);
  await a.write(id,'stage',{stage:'ready'},'staff');
  const o=await a.detail(id);
  const bill={orderId:id,orderVersion:o.version,carrier:'Hãng mẫu',tracking:'VC01',amount:190000};
  await assert.rejects(pay(a.ctx(),'shipment',{...bill,amount:240000}));
  await pay(a.ctx(),'shipment',bill);
  const transport={verified:true,source:bill.tracking,version:o.stock.version,shipmentVersion:1};
  await a.write(id,'ship',transport);
  await a.write(id,'deliver',{...transport,source:'GIAO-01',version:(await a.detail(id)).stock.version});
  assert.equal(await balance()-before,50000);
  const settlement={occurredAt:new Date().toISOString(),reference:'NHAN-01',account:'Ngân hàng',
    items:[{orderId:id,amount:190000,fee:20000}],net:170000};
  await assert.rejects(pay(a.ctx(),'settle',{...settlement,net:190000}));
  const settle=a.ctx();
  await pay(settle,'settle',settlement);
  await pay(settle,'settle',settlement);
  assert.equal(await balance()-before,220000);
  assert.equal((await a.detail(id)).due,0);
  assert.equal((await a.jobs()).length,1);
  assert.equal((await a.sql('SELECT 1 FROM pay_qr WHERE channel=$1')).length,1);
  const done=(await view()).payment;
  assert.equal(done.delivered,true);
  assert.equal(done.deposit.cod,0);
  assert.equal(done.image,null);
});

test('UX-01 • nháp, nhân viên, miễn cọc, đổi mức, chốt liên hệ, mua thêm, không nhân bill',async t=>{
  const a=await fixture(t,{paper:80});
  for(const n of [0,1.3,-100,null,'1000'])await assert.rejects(a.save(n,1));
  await assert.rejects(orders(a.ctx('staff'),'savePolicy',{revision:1,amount:10,enabled:true}),{code:'DENIED'});
  const {orderId:id}=await a.chat({source:'manual',contact:{recipient:'Mẹ Bông'},confirm:false});
  assert.equal((await a.detail(id)).source,'manual');
  assert.equal((await a.detail(id)).deposit,undefined);
  await a.write(id,'confirm',{verified:true,contact,policyRevision:1},'staff');
  await a.run();
  const before=await a.detail(id);
  assert.equal(before.deposit.cod,190000);
  assert(!JSON.stringify(await a.detail(id,'staff')).includes('requestId'));
  await assert.rejects(orders(a.ctx('staff'),'waive',{id,version:before.version,reason:'Khách quen'}));
  await assert.rejects(orders(a.ctx(),'waive',{id,version:before.version,reason:''}));
  await a.save(65000,1);
  await assert.rejects(a.save(60000,1));
  await assert.rejects(a.chat(),{code:'STALE'});
  await a.write(id,'contact',{...contact,recipient:'Mẹ Su',reason:'Sửa tên'});
  assert.equal((await a.detail(id)).deposit.requestId,before.deposit.requestId);
  await a.send(id);
  const o=await a.detail(id);
  assert.equal(o.deposit.received,50000);
  const extra=[{sku:'B01',price:60000,quantity:1}];
  await a.store.manage({channel:a.channel,roomId:o.roomId},{...act('edit',{lines:o.lines,extra,reason:'Khách mua thêm'}),
    customer:o.customer,version:o.version,draftVersion:o.draftVersion});
  const more=await a.detail(id);
  assert.deepEqual([more.total,more.due,more.deposit.missing,more.deposit.cod],[300000,250000,0,250000]);
  assert.equal((await a.jobs()).length,1);
  const second=await a.chat({policyRevision:2},'staff');
  const next=await a.detail(second.orderId);
  assert.equal(next.deposit.fixed,65000);
  await orders(a.ctx(),'waive',{id:next.id,version:next.version,reason:'Chủ shop giao trực tiếp'});
  const waived=await a.detail(next.id);
  assert(waived.deposit.waived && waived.deposit.ready);
  assert.equal(waived.deposit.cod,240000);
  assert.equal(waived.deposit.waivedBy,'owner');
  assert.equal((await a.jobs()).length,2);
});

test('UX-01 • chặn giả giá, phương thức, khóa trùng, tắt nhận web và tranh món cuối',async t=>{
  const a=await fixture(t,{quantity:2,off:true});
  const data=sample();
  for(const obj of [{amount:1},{method:'cod'},{policyRevision:0},{waived:true},{source:'manual'},{confirm:false},{account:'tự nhập'}])
    await assert.rejects(a.place({...data,...obj}));
  await assert.rejects(a.place({...data,lines:[...lines,{sku:'B01',quantity:3,price:60000}]}));
  assert.equal((await a.sql('SELECT * FROM stock_holds WHERE channel=$1')).length,0);
  await a.publish(1,false);
  await assert.rejects(a.place(data),{code:'WEB_CLOSED'});
  const chatId={...a.ctx(),requestId:uid()};
  const saved=await web(chatId,'zalo',{contact,lines,confirm:false});
  assert(saved.orderId);
  await a.publish(2,true);
  await assert.rejects(a.place({...data,requestId:chatId.requestId}),{code:'WEB_CONFLICT'});
  const outcomes=await Promise.allSettled([a.place(data),a.chat()]);
  assert.equal(outcomes.filter(v=>v.status==='fulfilled').length,1);
  const answer=outcomes.find(v=>v.status==='fulfilled').value;
  if(answer.token){
    assert.deepEqual(await a.place(data),answer);
    await assert.rejects(a.place({...data,contact:{...contact,recipient:'Khác'}}),{code:'WEB_CONFLICT'});
  }
  assert.equal((await a.sql("SELECT held FROM stock_balances WHERE channel=$1 AND sku='A01-H-90'"))[0].held,2);
  assert.equal((await a.sql('SELECT 1 FROM pay_qr WHERE channel=$1')).length,1);
  assert.deepEqual(await a.jobs(),[]);
});

test('UX-01 • chốt chat chỉ in một lần, lấy đúng bản tiền khi chưa gửi, dừng khi đổi địa chỉ',async t=>{
  const a=await fixture(t,{paper:80});
  const run=()=>a.store.printing.tick([a.channel]);
  const text=()=>JSON.stringify(a.printer.calls.at(-1).rows);
  const first=await a.chat();
  await a.run(); await run();
  assert.match(text(),/Chờ cọc.*50.000đ.*COD dự kiến sau cọc.*190.000đ/);
  assert.doesNotMatch(text(),/https?:|#pay|#order/);
  await a.send(first.orderId);await run();
  assert.equal(a.printer.calls.length,2); // Một lệnh thử giấy và một bill.
  const second=await a.chat();
  await a.run();
  await a.send(second.orderId);await run();
  assert.match(text(),/Đã nhận cọc.*Còn thu hộ.*190.000đ/);
  const [one,two]=await a.jobs();
  assert.equal(one.render_version,one.version);
  assert.equal(two.render_version,two.version+1);
  assert.equal(two.state,'simulated');
  const third=await a.chat();
  await a.run();
  await a.write(third.orderId,'contact',{...contact,address:'Nơi nhận mới',reason:'Đổi nơi nhận'});
  await a.send(third.orderId);await run();
  assert.equal(a.printer.calls.length,3);
  assert.equal((await a.jobs()).length,3);
  assert.notEqual((await a.jobs())[2].state,'simulated');
});

test('UX-01 • hết giữ web nhả đúng một lần, chặn trả muộn, vẫn giữ khi có báo có chưa khớp',async t=>{
  const a=await fixture(t);
  const {orderId:id,token}=await a.place();
  const second=await a.place(sample({lines:[{sku:'N01',price:35000,quantity:1}]}));
  await a.run();
  const low=(await status(a.ctx('guest'),{token:second.token})).payment;
  assert.deepEqual([low.amount,low.deposit.cod],[35000,0]);
  await assert.rejects(a.place(sample({contact:{...contact,phone:'+84900000823'}})),{code:'WEB_LIMIT'});
  const error=await a.send(second.orderId,'amount');
  assert.equal(error.state,'review');
  assert.equal((await status(a.ctx('guest'),{token:second.token})).payment.image,null);
  await a.sql("UPDATE stock_orders SET expires_at=clock_timestamp()-interval '1 second' WHERE channel=$1");
  assert.deepEqual(await a.store.stockSweep(a.channel),['A01-H-90']);
  assert.deepEqual(await a.store.stockSweep(a.channel),[]);
  assert.equal((await a.detail(id)).stock.state,'released');
  assert.equal((await a.detail(second.orderId)).stock.state,'held');
  assert.equal((await a.detail(second.orderId)).deposit.review,true);
  assert.equal((await status(a.ctx('guest'),{token})).payment.image,null);
  assert.equal((await a.send(id)).state,'review');
  assert.equal((await a.detail(id)).payments.length,0);
  assert.equal((await a.detail(id)).stock.state,'released');
  assert.deepEqual(await a.jobs(),[]);
});

test('UX-01 • thay giá, thay chính sách, tạm dừng, tra lại và giữ ba món trong cùng đơn',async t=>{
  const a=await fixture(t,{off:true});
  await a.publish(1,true,130000);
  await assert.rejects(a.place(),{code:'WEB_REVIEW'});
  await a.publish(2,true);
  await a.save(40000,1);
  await assert.rejects(a.place(),{code:'WEB_POLICY'});
  const cart=sample({policyRevision:2,lines:[...lines,{sku:'N01',quantity:1,price:35000}]});
  const {orderId:id}=await a.place(cart);
  await assert.rejects(a.place({...cart,requestId:uid()}),{code:'WEB_CONFLICT'});
  await assert.rejects(a.place({...cart,lines}),{code:'WEB_CONFLICT'});
  const d=await a.detail(id);
  assert.equal(d.deposit.target,40000);
  assert.equal(d.deposit.cod,235000);
  assert.equal(d.stock.holds.length,2);
  await a.run();
  await assert.rejects(pay(a.ctx(),'manual',{orderId:id,version:d.version,verified:true,amount:40000,account:d.deposit.account,
    occurredAt:new Date(Date.now()-60000).toISOString(),reference:'TRUOC-DON'}),{code:'DEPOSIT'});
  await a.save(40000,2,false);
  await assert.rejects(a.place(sample({policyRevision:3})),{code:'WEB_CLOSED'});
  await assert.rejects(a.chat({policyRevision:3}),{code:'DEPOSIT'});
  const {orderId:draft}=await a.chat({confirm:false});
  assert.equal((await a.detail(draft)).status,'draft');
  assert.equal((await a.send(id)).state,'applied');
  assert.equal((await a.detail(id)).deposit.ready,true);
  assert.deepEqual(await a.jobs(),[]);
});

test('UX-01 • lỗi cấp mã không giữ giỏ vô hạn, báo có sai cần quyết định và biên nhận riêng',async t=>{
  const a=await fixture(t);
  const {orderId:first}=await a.place();
  const {orderId:id}=await a.chat();
  await a.run();
  const row=await a.detail(id);
  const proof={orderId:id,verified:true,version:row.version,amount:50000,account:row.deposit.account,
    reference:'NH-THEO-SAO-KE',occurredAt:new Date().toISOString()};
  const mismatch=await a.send(id,'amount');
  assert.equal(mismatch.state,'review');
  await assert.rejects(pay(a.ctx(),'manual',proof),{code:'REVIEW'});
  await pay(a.ctx(),'resolve',{eventId:mismatch.eventId,reason:'Đã tra sao kê và kiểm tra riêng giao dịch lệch'});
  assert.equal((await a.detail(id)).payments.length,0);
  await pay(a.ctx(),'manual',proof);
  assert.equal((await a.detail(id)).payments.length,1);
  assert.equal((await a.detail(id)).deposit.ready,true);
  await a.sql("UPDATE pay_qr SET state='review' WHERE channel=$1 AND order_id=$2",[first]);
  await a.sql(`INSERT INTO pay_events(channel,request_id,order_id,source,reference,amount,reason,state,detail,fingerprint)
    SELECT channel,gen_random_uuid(),order_id,provider,order_code::text,amount,'Chưa rõ cấp mã','review',
      jsonb_build_object('orderCode',order_code,'issuance',true),'TEST-QA'
      FROM pay_qr WHERE channel=$1 AND order_id=$2`,[first]);
  await a.sql("UPDATE stock_orders SET expires_at=clock_timestamp()-interval '1 second' WHERE channel=$1 AND order_id=$2",[first]);
  await a.store.stockSweep(a.channel);
  assert.equal((await a.detail(first)).stock.state,'released');
});
