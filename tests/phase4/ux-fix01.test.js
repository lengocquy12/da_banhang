import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture,sample,contact,act} from './ux-fixture.js';
import {pay,guestPayment} from '../../lib/pay/service.js';
import {orders} from '../../lib/phase3/orders.js';
import {status} from '../../lib/web/service.js';
import {finance} from '../../lib/finance/service.js';

const reason='Đã kiểm tra hàng và sao kê tại ngân hàng';
const proof=(o,amount,reference,occurredAt=new Date().toISOString())=>({
  orderId:o.id,version:o.version,verified:true,account:o.deposit.account,amount,reference,occurredAt
});
async function receive(a,id,amount,reference,op='manual',extra={}) {
  return pay(a.ctx(),op,{...proof(await a.detail(id),amount,reference),...extra});
}
async function expire(a,id,at=new Date(Date.now()-1000)) {
  for(const table of ['stock_orders','pay_qr'])
    await a.sql('UPDATE '+table+' SET expires_at=$3 WHERE channel=$1 AND order_id=$2',[id,at]);
  await a.store.stockSweep(a.channel);
  await a.run();
}
const held=async a=>(await a.sql("SELECT held FROM stock_balances WHERE channel=$1 AND sku='A01-H-90'"))[0].held;
const view=async(a,token)=>(await status(a.ctx('guest'),{token})).payment;
const qr=async(a,id)=>a.sql("SELECT * FROM pay_qr WHERE channel=$1 AND order_id=$2 ORDER BY sequence_no",[id]);

for(const amounts of [[50000],[80000],[240000],[20000,30000],[50000,190000]]) {
  test('UX-01 FIX-01 • biên nhận web '+amounts.join(' + '),async t=>{
    const a=await fixture(t);
    const {orderId:id,token}=await a.place();
    await a.run();
    for(const [i,n] of amounts.entries()){
      const op=(await a.detail(id)).deposit.ready?'additional':'manual';
      await receive(a,id,n,'UX01-'+i,op);
      await a.run();
    }
    const o=await a.detail(id),total=amounts.reduce((n,x)=>n+x);
    assert.deepEqual([o.net,o.due,o.deposit.cod,o.payments.length],[total,240000-total,240000-total,amounts.length]);
    const guest=await view(a,token);
    assert.deepEqual([guest.image,guest.deposit.received,guest.deposit.cod],[null,total,240000-total]);
    assert.equal((await a.jobs()).length,1);
    assert.deepEqual((await qr(a,id)).map(r=>Number(r.amount)),amounts[0]===20000?[50000,30000]:[50000]);
    if(total===80000){
      await a.store.printing.tick([a.channel]);
      assert.match(JSON.stringify(a.printer.calls.at(-1).rows),/Trả trước thêm 30.000đ.*160.000đ/);
    }
  });
}

test('UX-01 FIX-01 • web cọc dở, hết giữ phải chuyển sang đối chiếu và giữ SKU cuối',async t=>{
  const a=await fixture(t,{quantity:2});
  const {orderId:id,token}=await a.place();
  await a.run();
  await receive(a,id,20000,'COC-A');
  await a.run();
  await expire(a,id);
  const o=await a.detail(id);
  assert.deepEqual([o.stock.state,o.stock.overdue,await held(a),o.deposit.temporary,o.deposit.missing,o.deposit.review],
    ['held',true,2,true,30000,true]);
  assert.deepEqual([(await view(a,token)).state,(await view(a,token)).image],['review',null]);
  assert.equal((await orders(a.ctx(),'shift')).counts.review,1);
  await assert.rejects(receive(a,id,30000,'COC-B'));
  await assert.rejects(a.write(id,'stage',{stage:'ready'}));
  await assert.rejects(a.chat());
  assert.deepEqual(await a.jobs(),[]);
});

test('UX-01 FIX-01 • báo lệch một đồng, chỉ nhập lý do không mở khóa giữa lúc quét',async t=>{
  const a=await fixture(t);
  const {orderId:id,token}=await a.place();
  await a.run();
  const {eventId,state}=await a.send(id,'amount','LECH-1');
  assert.equal(state,'review');
  await expire(a,id);
  await pay(a.ctx(),'resolve',{eventId,reason});
  await a.store.stockSweep(a.channel);
  assert.equal((await a.detail(id)).stock.state,'held');
  assert.equal((await view(a,token)).state,'review');
  assert.equal((await a.detail(id)).payments.length,0);
});

async function partial(t){
  const a=await fixture(t,{quantity:2});
  const {orderId:id,token}=await a.place();
  await a.run();
  await receive(a,id,20000,'COC-A');
  await a.run();
  return {a,id,token};
}
const decision=o=>({orderId:o.id,version:o.version,stockVersion:o.stock.version,reason,verified:true});
for(const late of [false,true]){
  test('UX-01 FIX-01 • tiếp tục đơn, tiền đến '+(late?'sau':'trước')+' hạn, ghi sổ sau hạn',async t=>{
    const {a,id,token}=await partial(t);
    const before=await a.detail(id);
    // Điều khiển mốc hết hạn trong fixture và đồng hồ gửi báo có, không đổi tiền/trạng thái.
    const end=Date.now()-20;
    t.mock.timers.enable({apis:['Date'],now:end+20});
    await expire(a,id,new Date(end));
    const occurredAt=new Date(end+(late?1:-1)).toISOString();
    const req={...decision(before),...proof(before,30000,'COC-B',occurredAt)};
    await assert.rejects(pay(a.ctx(),'manual',req));
    for(const role of ['staff','guest'])await assert.rejects(pay(a.ctx(role),'continueOrder',req),{code:'DENIED'});
    await assert.rejects(pay(a.ctx(),'continueOrder',{...req,reason:''}));
    if(late)await assert.rejects(pay(a.ctx(),'continueOrder',req),{code:'LATE'});
    const ctx=a.ctx(),data={...req,acceptLate:late};
    const first=await pay(ctx,'continueOrder',data);
    assert.deepEqual(await pay(ctx,'continueOrder',data),first);
    await a.run();
    await a.store.stockSweep(a.channel);
    const o=await a.detail(id);
    assert.deepEqual([o.net,o.due,o.stock.state,o.stock.overdue,o.deposit.temporary,o.deposit.review,await held(a)],
      [50000,190000,'held',false,false,false,2]);
    assert.equal(new Date(o.payments[1].occurredAt).toISOString(),occurredAt);
    assert(new Date(o.payments[1].recordedAt).getTime()>end);
    assert.equal(first.timing,late?'late':'onTime');
    assert.equal((await view(a,token)).state,'paid');
    assert.equal((await qr(a,id)).length,2);
    assert.equal((await a.jobs()).length,1);
  });
}

test('UX-01 FIX-01 • gia hạn có chủ đích, chỉ cấp một QR thiếu 30.000đ, không đổi liên kết cũ',async t=>{
  const {a,id,token}=await partial(t);
  const old=(await qr(a,id)).at(-1);
  await expire(a,id);
  const req={...decision(await a.detail(id)),renew:true};
  const oldPayment={...proof(await a.detail(id),30000,'TAB-CU'),stockVersion:req.stockVersion};
  const results=await Promise.allSettled([pay(a.ctx(),'continueOrder',req),pay(a.ctx(),'continueOrder',req),a.store.stockSweep(a.channel)]);
  assert.equal(results.slice(0,2).filter(x=>x.status==='fulfilled').length,1);
  await Promise.all([a.run(),a.run()]);
  const o=await a.detail(id);
  assert.equal(o.deposit.review,false);
  await assert.rejects(pay(a.ctx(),'manual',oldPayment),{code:'STALE'});
  assert(new Date(o.stock.expiresAt).getTime()>Date.now()&&new Date(o.stock.expiresAt).getTime()<=Date.now()+900000);
  assert.equal((await qr(a,id)).length,3);
  assert.equal((await view(a,token)).amount,30000);
  assert.equal((await view(a,token)).state,'pending');
  assert.equal((await guestPayment(a.ctx('guest'),{token:old.guest_token})).image,null);
  assert.equal((await a.jobs()).length,0);
  assert.equal((await a.send(id)).state,'applied');
  assert.deepEqual([(await a.detail(id)).due,await held(a),(await a.jobs()).length],[190000,2,1]);
});

test('UX-01 FIX-01 • xác minh đúng giao dịch 50.001đ, liên kết một biên nhận, không tái ghi',async t=>{
  const a=await fixture(t);
  const {orderId:id,token}=await a.place();
  await a.run();
  const o=await a.detail(id);
  const {eventId}=await a.send(id,'amount','BANK 001');
  assert.equal((await view(a,token)).image,null);
  assert.equal((await a.detail(id)).net,0);
  const req={...proof(o,50001,'bank001'),eventId,reason};
  for(const data of [{reference:'khac'},{amount:50000},{reason:''},{verified:false},{account:'Khác'}])
    await assert.rejects(pay(a.ctx(),'reviewReceipt',{...req,...data}));
  await pay(a.ctx(),'reviewReceipt',req);
  await a.send(id,'amount','BANK 001');
  const done=await a.detail(id);
  assert.deepEqual([done.net,done.due,done.payments.length,done.deposit.review,done.deposit.temporary],[50001,189999,1,false,false]);
  const [review]=(await pay(a.ctx(),'snapshot')).reviews;
  assert.equal(review.state,'resolved');
  assert.equal(review.detail.receipt,done.payments[0].id);
  assert.equal((await a.jobs()).length,1);
});

test('UX-01 FIX-01 • không thuộc đơn cần kết luận rõ, không nhận tiền và không giành lại SKU đã nhả',async t=>{
  const a=await fixture(t,{quantity:2});
  const {orderId:id}=await a.place();
  await a.run();
  const {eventId}=await a.send(id,'amount','KHAC');
  await expire(a,id);
  const o=await a.detail(id);
  const req={eventId,...decision(o),decision:'unrelated'};
  await assert.rejects(pay(a.ctx(),'resolve',{...req,reason:''}));
  await pay(a.ctx(),'resolve',req);
  await a.store.stockSweep(a.channel);
  assert.equal((await a.detail(id)).stock.state,'released');
  assert.equal(await held(a),0);
  await a.chat();
  assert.equal((await a.send(id,'ok','SAU-NHA')).state,'review');
  await assert.rejects(pay(a.ctx(),'continueOrder',{...decision(o),renew:true}));
  assert.deepEqual([(await a.detail(id)).net,await held(a)],[0,2]);
});

test('UX-01 FIX-01 • đơn 35.000đ, báo có 50.000đ phải lưu riêng chênh lệch, không cắt hoặc tự hoàn',async t=>{
  const a=await fixture(t);
  const small=(phone=contact.phone)=>a.place(sample({contact:{...contact,phone},lines:[{sku:'N01',quantity:1,price:35000}]}));
  const {orderId:id,token}=await small();
  const b=await small('0900000452');
  await a.run();
  assert.equal((await view(a,token)).amount,35000);
  await receive(a,b.orderId,35000,'VUA');
  assert.equal((await a.detail(b.orderId)).deposit.cod,0);
  const r=await receive(a,id,50000,'THUA');
  assert.equal(r.state,'review');
  assert.equal((await view(a,token)).image,null);
  const o=await a.detail(id);
  assert.deepEqual([o.net,o.deposit.review,o.payments.length],[0,true,0]);
  assert.equal((await pay(a.ctx(),'snapshot')).reviews[0].detail.excess,15000);
  await assert.rejects(pay(a.ctx(),'reviewReceipt',{...proof(o,35000,'THUA'),eventId:r.eventId,reason}));
  assert.equal((await a.jobs()).length,1);
});

test('UX-01 FIX-01 • hai tab, phát lại, mã chuẩn hóa trên hai đơn và quyền ghi bổ sung',async t=>{
  const a=await fixture(t);
  const {orderId:id}=await a.place(),{orderId:id2}=await a.chat();
  await a.run();
  const o=await a.detail(id);
  const data=proof(o,80000,'BANK 123');
  const writer=a.ctx();
  for(const patch of [{amount:0},{amount:1.25},{amount:-1},{amount:'80000'},{amount:2**53},
    {account:'Quỹ sai'},{verified:false},{reference:' '},{occurredAt:new Date(Date.now()+120000).toISOString()}])
    await assert.rejects(pay(a.ctx(),'manual',{...data,...patch}));
  for(const role of ['staff','guest'])await assert.rejects(pay(a.ctx(role),'manual',data),{code:'DENIED'});
  await assert.rejects(pay({...a.ctx(),channel:'wrongshop'},'manual',data));
  const results=await Promise.allSettled([pay(writer,'manual',data),pay(a.ctx(),'manual',data)]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  const done=await a.detail(id);
  if(results[0].status==='fulfilled'){
    assert.deepEqual(await pay(writer,'manual',data),results[0].value);
    await assert.rejects(pay(writer,'manual',{...data,amount:90000}),{code:'CONFLICT'});
  }
  await assert.rejects(receive(a,id2,50000,'bank123'),{code:'DUPLICATE'});
  await assert.rejects(receive(a,id,30000,'bank123','additional'),{code:'DUPLICATE'});
  await assert.rejects(pay(a.ctx('staff'),'additional',proof(done,30000,'A')), {code:'DENIED'});
  await assert.rejects(a.store.manage({channel:a.channel,roomId:done.roomId},{...act('receive',{...data,method:'bank'}),
    customer:done.customer,version:done.version,draftVersion:done.draftVersion}),{code:'DEPOSIT'});
  assert.equal((await a.detail(id)).payments.length,1);
  assert.equal((await a.detail(id2)).net,0);
});

test('UX-01 FIX-01 • in rồi, chuyển thêm, sửa COD về 0 mới giao được, không in lại',async t=>{
  const a=await fixture(t);
  const {orderId:id}=await a.place();
  await a.run();
  await receive(a,id,50000,'A');
  await a.store.printing.tick([a.channel]);
  await a.write(id,'stage',{stage:'ready'},'staff');
  const o=await a.detail(id);
  const bill={orderId:id,carrier:'Hãng mẫu',tracking:'GIAO-0',amount:190000,orderVersion:o.version};
  await pay(a.ctx(),'shipment',bill);
  await receive(a,id,190000,'B','additional');
  const paid=await a.detail(id);
  assert.deepEqual([paid.due,paid.deposit.cod,paid.printer.job.moneyChanged],[0,0,true]);
  const action={version:paid.stock.version,source:bill.tracking,shipmentVersion:1,verified:true};
  await assert.rejects(a.write(id,'ship',action),{code:'COD'});
  await pay(a.ctx(),'shipment',{...bill,amount:0,version:1,orderVersion:paid.version});
  await assert.rejects(a.write(id,'ship',action),{code:'STALE'});
  await a.write(id,'ship',{...action,shipmentVersion:2});
  await assert.rejects(receive(a,id,1,'C','additional'));
  await a.store.printing.tick([a.channel]);
  assert.equal((await a.jobs()).length,1);
  assert.equal((await qr(a,id)).length,1);
});

test('UX-01 FIX-01 • cọc dở, hủy và hoàn theo đúng khoản gốc, không nhả hai lần',async t=>{
  const {a,id}=await partial(t);
  await expire(a,id);
  const before=await a.detail(id);
  const change=async(o,op,data)=>a.store.manage({channel:a.channel,roomId:o.roomId},
    {...act(op,data),customer:o.customer,version:o.version,draftVersion:o.draftVersion});
  await change(before,'cancel',{verified:true,reason:'Khách đã hủy'});
  const cancelled=await a.detail(id);
  assert.deepEqual([cancelled.net,cancelled.refund,await held(a)],[20000,20000,0]);
  await assert.rejects(pay(a.ctx(),'continueOrder',{...decision(before),renew:true}));
  await assert.rejects(receive(a,id,30000,'MUON'));
  assert.deepEqual(await a.store.stockSweep(a.channel),[]);
  await change(cancelled,'refund',{...proof(cancelled,20000,'HOAN'),method:'bank',reason,receiptId:before.payments[0].id});
  const done=await a.detail(id);
  assert.deepEqual([done.net,done.refund,done.payments.length,await held(a)],[0,0,2,0]);
  assert.deepEqual(await a.jobs(),[]);
});

for(const paid of [50000,80000])test('UX-01 FIX-01 • đối soát thực thu 220.000đ sau trả trước '+paid,async t=>{
  const a=await fixture(t);
  const balance=async()=>Number((await finance(a.ctx(),'snapshot')).totals.money);
  const initial=await balance(),cod=240000-paid;
  const {orderId:id}=await a.place();
  await a.run();
  await receive(a,id,paid,'CK');
  await a.write(id,'stage',{stage:'ready'});
  const o=await a.detail(id);
  await pay(a.ctx(),'shipment',{orderId:id,orderVersion:o.version,carrier:'Hãng thử',tracking:'DON-X',amount:cod});
  await a.write(id,'ship',{verified:true,version:o.stock.version,source:'DON-X',shipmentVersion:1});
  const moved=await a.detail(id);
  await assert.rejects(receive(a,id,10000,'SAU-GIAO','additional'));
  await a.write(id,'deliver',{verified:true,version:moved.stock.version,source:'GIAO-X',shipmentVersion:1});
  assert.equal(await balance()-initial,paid);
  const plan={occurredAt:new Date().toISOString(),reference:'HANG',account:'Ngân hàng',
    items:[{orderId:id,amount:cod,fee:20000}],net:cod-20000};
  await pay(a.ctx(),'settle',plan);
  await pay(a.ctx(),'settle',plan);
  assert.equal(await balance()-initial,220000);
  assert.equal((await a.detail(id)).due,0);
  assert.deepEqual(await pay(a.ctx(),'codAudit'),[]);
});

test('UX-01 FIX-01 • báo lệch trước hạn, bắt đầu kiểm, quét xen kẽ và ghi biên nhận một lần',async t=>{
  const a=await fixture(t);
  const {orderId:id}=await a.place();
  await a.run();
  const {eventId}=await a.send(id,'amount','CK-1');
  const transferAt=new Date().toISOString();
  await expire(a,id,new Date());
  const o=await a.detail(id);
  await pay(a.ctx(),'resolve',{eventId,reason});
  await a.store.stockSweep(a.channel);
  const req={...decision(o),...proof(o,50001,'CK-1',transferAt),eventId};
  await Promise.all([a.store.stockSweep(a.channel),pay(a.ctx(),'continueOrder',req)]);
  const done=await a.detail(id);
  assert.deepEqual([done.net,done.due,done.deposit.ready,done.deposit.review,await held(a)],[50001,189999,true,false,2]);
  assert.equal((await a.jobs()).length,1);
});

test('UX-01 FIX-01 • báo có muộn nối biên nhận cũ sau khi kiểm, không thu lần hai',async t=>{
  const a=await fixture(t);
  const {orderId:id}=await a.place();
  await a.run();
  await receive(a,id,50001,'CK-1');
  const {eventId}=await a.send(id,'amount','CK-1');
  const o=await a.detail(id);
  assert.equal(o.deposit.review,true);
  await assert.rejects(a.write(id,'stage',{stage:'ready'}));
  await pay(a.ctx(),'reviewReceipt',{...proof(o,50001,'CK-1'),eventId,reason});
  const done=await a.detail(id);
  assert.equal(done.deposit.review,false);
  assert.deepEqual(done.payments,o.payments);
  assert.equal((await a.jobs()).length,1);
});

test('UX-01 FIX-01 • khởi động lại sau giữ tiếp, hàng đợi còn nguyên và đối chiếu cuối ca',async t=>{
  const {a,id}=await partial(t);
  await expire(a,id);
  const {report}=await import('../../lib/report/service.js');
  const read=()=>report(a.ctx(),'snapshot',{});
  assert((await read()).review.some(r=>r.orderId===id&&r.view==='order'));
  const req={...decision(await a.detail(id)),renew:true},ctx=a.ctx();
  const created=await pay(ctx,'continueOrder',req);
  const {createStore}=await import('../../lib/orders/store.js');
  const {processQueue}=await import('../../lib/pay/service.js');
  const store=createStore(a.db,{operations:true,printer:a.printer});
  t.after(()=>store.printing.stop());
  assert.deepEqual(await pay({...ctx,store},'continueOrder',req),created);
  assert.equal((await processQueue({...a.ctx(),store})).issued,1);
  assert.equal((await processQueue({...a.ctx(),store})).issued,0);
  assert.equal((await qr(a,id)).length,3);
  assert.equal((await read()).review.some(r=>r.orderId===id),false);
  assert.equal(await held(a),2);
});

test('UX-01 FIX-01 • không đổi giá để vượt bước kiểm tra khi đã quá hạn',async t=>{
  const {a,id}=await partial(t);
  await expire(a,id);
  const o=await a.detail(id);
  const data={lines:[{position:1,sku:'A01-H-90',quantity:2,price:10000,confirmPrice:true}],reason:'Điều chỉnh giá'};
  await assert.rejects(a.store.manage({channel:a.channel,roomId:o.roomId},{...act('edit',data),
    customer:o.customer,version:o.version,draftVersion:o.draftVersion}),{code:'REVIEW'});
  assert.deepEqual([(await a.detail(id)).total,(await a.jobs()).length,await held(a)],[240000,0,2]);
});

test('UX-01 FIX-01 • từng cảnh báo gắn đúng một biên nhận, chưa kết luận hết thì không giao hay in',async t=>{
  const a=await fixture(t);
  const {orderId:id}=await a.place();
  await a.run();
  const first=await a.send(id,'amount','R1'),second=await a.send(id,'amount','R2');
  await receive(a,id,50001,'R1','reviewReceipt',{reason,eventId:first.eventId});
  assert.equal((await a.detail(id)).deposit.review,true);
  assert.deepEqual(await a.jobs(),[]);
  await assert.rejects(a.write(id,'stage',{stage:'ready'}));
  await receive(a,id,50001,'R2','reviewReceipt',{reason,eventId:second.eventId});
  const o=await a.detail(id);
  assert.deepEqual([o.deposit.review,o.net,o.due,o.payments.length,(await a.jobs()).length],[false,100002,139998,2,1]);
});
