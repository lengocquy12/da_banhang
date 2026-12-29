import test,{before,after} from 'node:test';
import {randomUUID as uuid} from 'node:crypto';
import {PayOS} from '@payos/node';
import express from 'express';
import {mkdir} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {executablePath,testSource} from '../fixture.js';
import {localOwner,accounts} from '../../lib/operations/accounts.js';
import {createPhaseServer} from '../../lib/phase3/server.js';
import {setTimeout as delay} from 'node:timers/promises';
import {createSimulator} from '../../lib/print/simulator.js';
import {installWebhook} from '../../lib/pay/qr.js';
import {digest} from '../../lib/stock/ledger.js';
import {testDatabase} from '../engine.js';
import {createStore,postgresDatabase} from '../../lib/orders/database.js';
import {orders} from '../../lib/phase3/orders.js';
import {context as orderContext} from '../../lib/phase3/context.js';
import {web as adminWeb, checkout as webOrder, status as guestStatus} from '../../lib/web/service.js';
import {pay,processQueue,syncPayments,guestPayment,paymentForOrder} from '../../lib/pay/service.js';
import assert from 'node:assert/strict';
import jsQR from 'jsqr';
import {PNG} from 'pngjs';
import {vietQR} from '../../lib/pay/vietqr.js';

// Giải mã ảnh theo chiều ngược, không dựa vào mã tạo trường hay CRC của ứng dụng.
function unpack(s) {
  const fields={};
  while(s.length) {
    assert.match(s,/^\d{4}/);
    const id=s.slice(0,2),n=Number(s.slice(2,4));
    assert.ok(!Object.hasOwn(fields,id) && n>0 && s.length>=n+4);
    fields[id]=s.slice(4,n+4);
    s=s.slice(n+4);
  }
  return fields;
}

function decode(image) {
  const png=PNG.sync.read(Buffer.from(image.split(',')[1],'base64'));
  const raw=jsQR(new Uint8ClampedArray(png.data),png.width,png.height)?.data;
  assert.ok(raw);
  return raw;
}
function decodeVietQR(image) {
  const raw=decode(image);
  const tags=unpack(raw),provider=unpack(tags['38']),recipient=unpack(provider['01']);
  const more=unpack(tags['62']);
  assert.deepEqual([tags['00'],tags['01'],provider['00'],provider['02'],tags['53'],tags['58']],
    ['01','12','A000000727','QRIBFTTA','704','VN']);
  // CRC-16/CCITT-FALSE, kiểm tra phần dư sau khi ghép hai byte cuối.
  let sum=0xffff;
  for(const b of [...Buffer.from(raw.slice(0,-4)),...Buffer.from(tags['63'],'hex')]) {
    let n=(sum>>8)^b;
    n^=n>>4;
    sum=((sum<<8)^(n<<12)^(n<<5)^n)&65535;
  }
  assert.equal(sum,0);
  return {bank:recipient['00'],accountNumber:recipient['01'],amount:Number(tags['54']),description:more['08']};
}

test('UX-01 • VietQR đối chiếu mẫu động NAPAS 1.5.2 mục 6.3.3 và giới hạn dữ liệu',()=>{
  // https://www.kiemtrabank.com/documents/QR_Format_T%26C_v1.5.2_EN_102022.pdf#page=36
  const data={bank:'970403',accountNumber:'0011012345678',amount:180000,description:'thanh toan don hang',bill:'NPS6869'};
  assert.equal(vietQR(data),'00020101021238570010A00000072701270006970403011300110123456780208QRIBFTTA'+
    '530370454061800005802VN62340107NPS68690819thanh toan don hang63042E2E');
  for(const bad of [{bank:'DEMO'},{accountNumber:'1'},{amount:0},{amount:10000000000000},{amount:1.5},
    {description:'nội dung'},{description:'ABC'.repeat(10)}])assert.equal(vietQR({...data,...bad}),null);
});

let memory;
before(async()=>{
  memory=process.env.ORDER_PG_TEST==='1'?postgresDatabase('test'):await testDatabase();
  if(memory.target)assert.equal((await memory.check()).schema,'shop_tests');
});
after(()=>memory.close());
const cmd=(op,data)=>({id:uuid(),op,data});
const now=()=>new Date().toISOString();
const demoAccount='Ngân hàng mô phỏng';

async function shop(mode='practice',acceptance=false,printer) {
  const channel='q'+uuid().slice(0,8),room={channel,roomId:'203'};
  // Chỉ đổi nhãn của bộ điều hợp. Mọi lệnh vẫn dùng cơ sở dữ liệu thử.
  const practice=mode==='practice' && !acceptance;
  let active=0,counter=100;
  const db={target:acceptance?'acceptance':practice?'test':'live',transaction:(work,read)=>memory.transaction(async tx=>{
    active++;
    try{return await work(tx);}finally{active--;}
  },read)};
  const env=mode==='payos'?{PAYOS_ENABLED:'1',PAYOS_CHANNEL:channel,PAYOS_CLIENT_ID:uuid(),PAYOS_API_KEY:uuid(),
    PAYOS_CHECKSUM_KEY:uuid(),PAYOS_ACCOUNT:'Quỹ thử',PAYOS_ACCOUNT_NUMBER:'DEMO',PAYOS_PUBLIC_URL:'https://test.invalid'}:{};
  const shopUrl=mode==='payos'?env.PAYOS_PUBLIC_URL+'/shop/':'http://localhost:3023/shop/';
  const store=createStore(printer?{...db,target:'acceptance'}:db,{payments:{env,shopUrl},printer,operations:!!printer});
  const ctx={db,store,env,channel,shopUrl,practice,acceptance,role:'owner',actor:'Thử nghiệm'};
  const run=(op,data={},requestId=uuid())=>pay({...ctx,requestId},op,data);
  const save=(data={},requestId=uuid())=>orders({...ctx,requestId},'savePolicy',
    {mode,verified:true,enabled:true,amount:50000,revision:0,account:'SHOP THU',accountNumber:'000000123456',bank:'000000',...data});
  await store.write(room,cmd('catalog',{active:true,code:'A1',sku:'A01',price:120000,name:'Bộ gấu',
    color:'Hồng',size:'90',aliases:[]}));
  const {version,stamp}=await store.stockView(channel);
  await store.stockWrite(channel,cmd('open',{version,stamp,startedAt:new Date(Date.now()-7200000).toISOString(),
    minutes:null,orders:[],external:[],debts:[],lines:[{sku:'A01',good:100,pending:0,bad:0,cost:60000}]}));
  await save();
  const sql=(text,...args)=>db.transaction(async tx=>(await tx.query(text,[channel,...args])).rows);
  const queue=()=>processQueue(ctx);
  const checkNow=async()=>{
    await sql("UPDATE pay_qr SET next_check_at=clock_timestamp() WHERE channel=$1");
    return syncPayments(ctx);
  };
  async function order(revision=1) {
    const userId=String(++counter),customer='u:'+userId,key='msg:'+userId;
    await store.write(room,cmd('save',{key,lines:[{sku:'A01',price:120000,quantity:2}],more:true,reviewed:true}),
      {key,messageId:userId,userId,roomId:room.roomId,comment:'Đặt mua',receivedAt:now()});
    const detail=()=>store.managedDetail(room,customer);
    const act=async(op,data)=>{
      const {version,draftVersion}=await detail();
      return store.manage(room,{...cmd(op,data),version,draftVersion,customer});
    };
    await act('contact',{recipient:'Khách giả',phone:'0900000011',address:'Địa chỉ giả'});
    await act('confirm',{verified:true,policyRevision:revision});
    const {id:orderId}=await detail();
    const requests=()=>sql('SELECT * FROM pay_qr WHERE channel=$1 AND order_id=$2 ORDER BY sequence_no DESC',orderId);
    const [row]=await requests();
    const requestId=row.request_id;
    const read=()=>run('qrView',{requestId});
    const guest=()=>guestPayment({...ctx,role:'guest'},{token:row.guest_token});
    const manual=async(reference,amount=50000,account=demoAccount,occurredAt=now())=>
      run('manual',{orderId,reference,amount,account,verified:true,occurredAt,version:(await detail()).version});
    const simulate=(reference,kind='ok')=>run('simulate',{requestId,reference,kind});
    return {orderId,requestId,row,detail,read,guest,act,requests,simulate,manual};
  }
  return {ctx,run,order,sql,queue,checkNow,save,active:()=>active};
}

test('UX-01 FIX-01 • đơn từ bình luận dùng VietQR nhận 80.000đ một lần, không tạo QR thu COD',async()=>{
  const {order,queue}=await shop('local'),o=await order();
  await queue();
  await o.manual('VIET-80',80000,'SHOP THU');
  const after=await o.detail(),guest=await o.guest();
  assert.deepEqual([after.net,after.due,after.payments.length],[80000,160000,1]);
  assert.deepEqual([guest.state,guest.image,guest.deposit.cod],['paid',null,160000]);
  assert.equal((await queue()).issued,0);
  assert.equal((await o.requests()).length,1);
});

test('UX-01 • một yêu cầu từ giữ hàng, đọc không cấp mã, hai worker và hai thiết bị chỉ thu 50.000đ',async()=>{
  const {ctx,order,run,queue}=await shop(),o=await order();
  assert.deepEqual([o.row.state,o.row.purpose,Number(o.row.amount),o.row.snapshot.received],['creating','deposit',50000,0]);
  assert.equal((await o.guest()).state,'creating');
  assert.equal((await o.read()).image,null);
  assert.equal((await o.requests())[0].claimed_at,null);
  await assert.rejects(o.simulate('SOM'),{code:'QR'});
  await assert.rejects(run('qr',{orderId:o.orderId,version:o.row.version,amount:240000}),{code:'DEPOSIT'});
  await assert.rejects(pay({...ctx,role:'staff'},'qrView',{requestId:o.requestId}),{code:'DENIED'});
  assert.equal((await processQueue({...ctx,role:'guest'})).issued,0);
  const jobs=await Promise.all([queue(),queue(),queue()]);
  assert.equal(jobs.reduce((n,j)=>n+j.issued,0),1);
  const guest=await o.guest();
  assert.equal(guest.state,'pending');
  assert.equal(guest.amount,50000);
  assert.equal(guest.deposit.cod,190000);
  assert.match(decode(guest.image),/^THUC HANH \/ KHONG CHUYEN TIEN \/ 50000 VND$/);
  assert.equal(guest.checkout,null);
  for(const k of ['orderId','requestId','orderCode','token','shareUrl','account_key','actor'])assert.ok(!(k in guest));
  assert.deepEqual(guest,await ctx.db.transaction(tx=>paymentForOrder(ctx,tx,o.orderId)));
  await assert.rejects(guestPayment(ctx,{token:o.row.guest_token,amount:1}),{code:'WEB_NOT_FOUND'});
  await assert.rejects(guestPayment({...ctx,channel:'other'},{token:o.row.guest_token}),{code:'WEB_NOT_FOUND'});
  await o.act('contact',{recipient:'Khách thử',reason:'Sửa tên'});
  assert.equal((await o.guest()).state,'pending');
  const results=await Promise.all([o.simulate('TEST 001'),o.simulate('TEST 001')]);
  assert.equal(results.filter(r=>r.replayed).length,1);
  assert.equal((await o.detail()).payments.length,1);
  assert.equal((await o.detail()).due,190000);
  await assert.rejects(o.manual('TEST 002'),{code:'DEPOSIT'});
  const done=await o.guest();
  assert.deepEqual([done.state,done.image,done.checkout,done.deposit.received,done.deposit.cod],['paid',null,null,50000,190000]);
  assert.equal(done.accountNumber,undefined);
  assert.deepEqual(done,await ctx.db.transaction(tx=>paymentForOrder(ctx,tx,o.orderId)));
  assert.equal((await queue()).issued,0);
  assert.equal((await o.requests()).length,1);
});

test('UX-01 • FIX-01 nhập tay trước, mất thông báo, rồi nối một biên nhận dù còn nợ COD',async()=>{
  const {order,queue,run}=await shop();
  for(const missing of [false,true]) {
    const o=await order(),ref='CK '+uuid();
    await queue();
    if(missing)await o.simulate(ref,'missing');
    await o.manual(ref);
    const before=await o.detail();
    assert.equal(before.due,190000);
    assert.equal((await o.guest()).image,null);
    if(missing)await Promise.all([run('reconcile',{requestId:o.requestId}),run('reconcile',{requestId:o.requestId})]);
    assert.equal((await o.simulate(ref.replace(' ','').toLowerCase())).state,'duplicate');
    assert.equal((await o.read()).state,'paid');
    assert.equal((await o.guest()).state,'paid');
    assert.deepEqual((await o.detail()).payments,before.payments);
    assert.equal((await o.detail()).version,before.version);
    assert.equal((await o.requests()).length,1);
  }
  const reviews=(await run('snapshot')).reviews;
  assert.equal(reviews.length,1);
  assert.equal(reviews[0].state,'resolved');
});

test('UX-01 • nhập 20.000đ chỉ cấp phần cọc thiếu, không đổi liên kết cũ, nhận đồng thời không trùng',async()=>{
  const {order,queue,run}=await shop(),o=await order();
  await queue();
  await o.manual('MOT',20000);
  assert.equal((await o.guest()).state,'invalid');
  await queue();
  const [r,old]=await o.requests();
  assert.notEqual(r.guest_token,old.guest_token);
  assert.deepEqual([Number(r.amount),r.snapshot.received,r.state,old.state],[30000,20000,'pending','invalid']);
  const results=await Promise.allSettled([o.manual('HAI',30000),run('simulate',{requestId:r.request_id,reference:'HAI'})]);
  assert.ok(results.some(r=>r.status==='fulfilled'));
  await run('simulate',{requestId:r.request_id,reference:'HAI'});
  const after=await o.detail();
  assert.deepEqual([after.payments.length,after.net,after.due],[2,50000,190000]);
  assert.equal((await o.requests()).length,2);
});

test('UX-01 • thông báo sai chữ ký, tài khoản, liên kết, tiền, mã, hủy và quá hạn không ghi tiền',async()=>{
  const {order,queue,sql}=await shop();
  for(const kind of ['account','link','amount','order','currency','status','cancel','expired','changed']) {
    const o=await order();
    await queue();
    await assert.rejects(o.simulate(uuid(),'signature'),{code:'SIGNATURE'});
    if(kind==='cancel')await o.act('cancel',{verified:true,reason:'Khách hủy'});
    if(kind==='expired')await sql("UPDATE pay_qr SET expires_at=clock_timestamp()-interval '1 second' WHERE channel=$1 AND request_id=$2",o.requestId);
    if(kind==='changed')await o.act('edit',{lines:[{position:1,sku:'A01',price:120000,quantity:3}],reason:'Mua thêm'});
    const result=await o.simulate(uuid(),['cancel','expired','changed'].includes(kind)?'ok':kind);
    assert.equal(result.state,'review',kind);
    assert.equal((await o.guest()).image,null,kind);
    assert.equal((await o.detail()).payments.length,0,kind);
  }
});

test('UX-01 • VietQR tại máy, ảnh giải mã đúng BIN, tài khoản, đồng, nội dung duy nhất và không tự ghi tiền',async t=>{
  t.mock.method(globalThis,'fetch',async()=>{throw Error('Không được gọi mạng.');});
  const {order,ctx,queue,run}=await shop('local'),a=await order(),b=await order();
  assert.equal((await queue()).issued,2);
  const first=await a.read(),next=await b.guest();
  assert.equal(first.shareUrl,null);
  assert.equal(first.checkout,null);
  assert.equal(first.provider,'local');
  assert.notEqual(first.description,next.description);
  for(const p of [first,next])assert.deepEqual(decodeVietQR(p.image),{
    bank:'000000',accountNumber:'000000123456',amount:50000,description:p.description});
  assert.equal((await syncPayments(ctx)).checked,0);
  await assert.rejects(a.simulate('TEST'),{code:'DENIED'});
  await assert.rejects(run('reconcile',{requestId:a.requestId}),{code:'QR'});
  assert.equal((await a.detail()).net,0);
  await a.manual('TEST',50000,'SHOP THU');
  assert.equal((await a.guest()).image,null);
  assert.equal((await a.read()).state,'paid');
  await b.act('edit',{lines:[{position:1,sku:'A01',price:120000,quantity:3}],reason:'Mua thêm'});
  assert.equal((await b.guest()).state,'review');
  assert.equal((await b.guest()).image,null);
  assert.equal((await queue()).issued,0);
  assert.equal(globalThis.fetch.mock.callCount(),0);
});

// SDK thực kiểm tra chữ ký, còn toàn bộ I/O với cổng dùng phản hồi cục bộ.
async function gateway(t,printer) {
  const s=await shop('payos',false,printer),{env}=s.ctx;
  const sdk=new PayOS({clientId:env.PAYOS_CLIENT_ID,apiKey:env.PAYOS_API_KEY,checksumKey:env.PAYOS_CHECKSUM_KEY,
    fetch:async()=>{throw Error('Chỉ ký cục bộ.');},logger:null});
  const state={created:new Map(),get:[],cancel:[],status:'PENDING',duringTransaction:false};
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    state.duringTransaction||=s.active()>0;
    const path=new URL(url).pathname.split('/'),code=Number(path[3]);
    let data;
    if(!code) {
      const input=JSON.parse(options.body),id=uuid();
      const {amount,orderCode,description,expiredAt}=input;
      state.created.set(orderCode,{id,orderCode,amount,createdAt:now()});
      if(state.lost)throw Error('Mất phản hồi sau khi cấp mã.');
      if(state.onCreate)await state.onCreate();
      data={orderCode,amount,description,expiredAt,accountNumber:'DEMO',accountName:'QUY THU',bin:'000000',
        paymentLinkId:id,checkoutUrl:'https://pay.payos.vn/web/'+id,qrCode:'THUC HANH',currency:'VND',status:'PENDING'};
    } else {
      const row=state.created.get(code),cancel=path[4]==='cancel';
      (cancel?state.cancel:state.get).push(code);
      if(!row || state.offline || cancel && state.cancelLost)throw Error('Giả lập mất mạng.');
      const status=cancel?'CANCELLED':state.status;
      const paid=status==='PAID';
      const item={amount:row.amount,reference:state.ref??('GD'+code),accountNumber:'DEMO',transactionDateTime:row.createdAt};
      data={...row,status,amountPaid:paid?row.amount:0,amountRemaining:paid?0:row.amount,transactions:paid?[item]:[]};
      if(state.mutate)state.mutate(data);
    }
    const signature=state.badSignature?'invalid':await sdk.crypto.createSignatureFromObj(data,sdk.checksumKey);
    return Response.json({code:'00',desc:'ok',data,signature});
  });
  return {...s,state,sdk};
}

test('UX-01 • tra cứu có chữ ký tự nhận cọc hoặc nối biên nhận tay khi đã dừng cấp mới',async t=>{
  const {order,state,queue,checkNow,ctx,run}=await gateway(t);
  const a=await order(),b=await order();
  assert.equal((await queue()).issued,2);
  assert.equal(state.duringTransaction,false);
  assert.match((await a.guest()).checkout,/^https:\/\/pay\.payos\.vn\/web\//);
  const c=await order();
  await b.manual('GD '+b.row.order_code,50000,'Quỹ thử');
  assert.equal((await b.guest()).image,null);
  ctx.env.PAYOS_ENABLED='0';ctx.env.PAYOS_RECONCILE='1';
  assert.equal((await queue()).issued,0);
  state.status='PAID';
  const sync=await checkNow();
  assert.deepEqual(sync,{checked:2,applied:1});
  assert.equal(state.duringTransaction,false);
  assert.equal(state.created.size,2);
  assert.equal((await c.requests())[0].claimed_at,null);
  for(const o of [a,b]) {
    assert.equal((await o.detail()).payments.length,1);
    assert.equal((await o.detail()).due,190000);
    assert.equal((await o.guest()).state,'paid');
    assert.equal((await o.read()).state,'paid');
    assert.equal((await run('reconcile',{requestId:o.requestId})).state,'paid');
  }
  assert.equal((await checkNow()).checked,0);
});

test('UX-01 • khởi động lại sau mất ACK chỉ tra mã cũ, chưa xác minh hủy thì không cấp lại',async t=>{
  const {order,queue,state,checkNow,run,sql}=await gateway(t),o=await order();
  const code=Number(o.row.order_code);
  assert.equal((await checkNow()).checked,0);
  state.lost=true;
  assert.equal((await queue()).issued,0);
  assert.equal((await o.read()).state,'review');
  state.lost=false;
  state.cancelLost=true;
  assert.equal((await queue()).processed,0);
  await checkNow();
  assert.deepEqual(state.get,[code]);
  assert.deepEqual(state.cancel,[code]);
  assert.equal((await o.requests()).length,1);
  assert.equal((await queue()).processed,0);
  state.cancelLost=false;
  await checkNow();
  assert.equal((await o.requests()).length,2);
  assert.equal((await o.guest()).image,null);
  assert.equal((await queue()).issued,0);
  await sql("UPDATE pay_qr SET next_check_at=clock_timestamp() WHERE channel=$1");
  assert.equal((await queue()).issued,1);
  assert.equal(state.created.size,2);
  assert.equal(state.duringTransaction,false);
  const [fresh,old]=await o.requests();
  assert.equal(fresh.state,'pending');
  assert.equal(old.state,'invalid');
  assert.ok(old.cancelled_at);
  assert.notEqual(fresh.guest_token,old.guest_token);
  assert.equal((await run('snapshot')).reviews[0].state,'resolved');
  assert.equal((await o.detail()).payments.length,0);
});

test('UX-01 • mất mạng kéo dài, không tạo lại mù và giới hạn số lần tra lẫn cảnh báo',async t=>{
  const {queue,order,state,run,checkNow}=await gateway(t),o=await order();
  state.lost=true;
  state.offline=true;
  await queue();
  for(let n=0;n<9;n++)await checkNow();
  assert.equal(state.created.size,1);
  assert.equal(state.get.length,7);
  assert.equal(state.cancel.length,0);
  assert.equal((await run('snapshot')).reviews.length,1);
  assert.equal((await o.requests()).length,1);
  assert.equal((await o.guest()).image,null);
});

test('UX-01 • tra lại không tự nhận theo nhãn PAID khi có nhiều dòng, lệch tài khoản, 1đ, sai mã hoặc chữ ký',async t=>{
  const {order,queue,state,run}=await gateway(t);
  state.status='PAID';
  for(const mutate of [
    d=>d.transactions.push({...d.transactions[0],reference:uuid()}),
    d=>d.transactions[0].accountNumber='KHAC',d=>d.transactions[0].amount++,
    d=>d.transactions[0].transactionDateTime='2000-01-01 00:00:00',
    d=>d.id=uuid(),d=>d.amountPaid--,d=>d.transactions=[],d=>d.currency='USD',null
  ]) {
    const o=await order();
    assert.equal((await queue()).issued,1);
    state.mutate=mutate;
    state.badSignature=!mutate;
    assert.equal((await run('reconcile',{requestId:o.requestId})).state,'review');
    assert.equal((await o.guest()).image,null);
    assert.equal((await o.detail()).net,0);
  }
});

test('UX-01 • hủy trong lúc cổng đang tạo mã khiến phản hồi không thể công bố mã hoặc tự khôi phục hàng',async t=>{
  const {order,queue,state,checkNow}=await gateway(t),o=await order();
  state.onCreate=()=>o.act('cancel',{verified:true,reason:'Đổi ý'});
  assert.equal((await queue()).issued,0);
  assert.equal((await o.guest()).image,null);
  assert.equal((await o.read()).state,'invalid');
  state.status='PAID';
  await checkNow();
  const d=await o.detail();
  assert.equal(d.payments.length,0);
  assert.equal(d.stock.state,'cancelled');
  assert.equal((await o.requests()).length,1);
});

test('UX-01 • đích nghiệm thu có cấu hình giả lập vẫn chỉ cấp dữ liệu mô phỏng, không gọi mạng',async t=>{
  t.mock.method(globalThis,'fetch',async()=>{throw Error('Không được gọi mạng.');});
  const {ctx,order,queue,save}=await shop('practice',true);
  Object.assign(ctx.env,{PAYOS_ENABLED:'1',PAYOS_CHANNEL:ctx.channel,PAYOS_ACCOUNT_NUMBER:'000000123456'});
  await assert.rejects(save({mode:'local',revision:1}),{code:'DENIED'});
  const o=await order();
  await queue();
  assert.match(decode((await o.read()).image),/^THUC HANH/);
  assert.equal((await syncPayments(ctx)).checked,0);
  assert.equal(globalThis.fetch.mock.callCount(),0);
});

test('UX-01 • dừng sau khi nhận việc nội bộ, phục hồi cùng yêu cầu và không cấp lại ảnh local hết hạn',async()=>{
  for(const mode of ['practice','local']) {
    const {order,queue,sql,run}=await shop(mode),o=await order();
    await sql("UPDATE pay_qr SET claimed_at=clock_timestamp()-interval '1 minute' WHERE channel=$1");
    const jobs=await Promise.all([queue(),queue()]);
    assert.equal(jobs.reduce((n,j)=>n+j.issued,0),1);
    assert.equal((await o.read()).state,'pending');
    assert.equal((await o.requests()).length,1);
    const expire=async()=>{
      await sql("UPDATE pay_qr SET expires_at=clock_timestamp()-interval '1 second' WHERE channel=$1 AND state='pending'");
      await queue();
    };
    await expire();
    assert.equal((await o.guest()).image,null);
    if(mode==='local') {
      assert.equal((await o.requests()).length,1);
      assert.equal((await o.guest()).state,'review');
      const [event]=(await run('snapshot')).reviews;
      await run('resolve',{eventId:event.id,reason:'Đã kiểm tra báo có trước khi ghi biên nhận.'});
      assert.equal((await o.guest()).state,'invalid');
      assert.equal((await queue()).issued,0);
      await o.manual('LOCAL',50000,'SHOP THU');
      assert.equal((await o.guest()).state,'paid');
    } else {
      for(let attempt=2;attempt<=3;attempt++) {
        assert.equal((await queue()).issued,0);
        await sql("UPDATE pay_qr SET next_check_at=clock_timestamp() WHERE channel=$1");
        assert.equal((await queue()).issued,1);
        assert.equal((await o.requests()).length,attempt);
        assert.equal((await o.guest()).image,null);
        await expire();
      }
      assert.equal((await o.requests()).length,3);
      assert.equal((await run('snapshot')).reviews.length,1);
    }
  }
});

test('UX-01 • hết lượt giữ không gia hạn, khóa việc phục hồi và không công bố ảnh sai người nhận',async()=>{
  const {order,queue,sql,save}=await shop('local');
  const o=await order(),restored=await order(),expired=await order();
  await sql("UPDATE pay_qr SET checks=100 WHERE channel=$1 AND request_id=$2",restored.requestId);
  await sql("UPDATE stock_orders SET expires_at=clock_timestamp()-interval '1 second' WHERE channel=$1 AND order_id=$2",expired.orderId);
  assert.equal((await queue()).issued,1);
  assert.equal((await restored.read()).image,null);
  assert.equal((await expired.read()).image,null);
  assert.equal((await expired.requests()).length,1);
  await save({revision:1,accountNumber:'000000123457'});
  assert.equal((await o.read()).state,'invalid');
  assert.equal((await o.guest()).image,null);
  assert.equal((await o.guest()).accountNumber,undefined);
});

test('UX-01 • có tín hiệu lệch hoặc biên nhận tay ngoài mốc thì không tự ghép hay thu thêm',async t=>{
  const {order,queue,state,run,sql}=await gateway(t);
  const a=await order(),b=await order(),c=await order();
  await queue();
  state.status='PAID';
  const reconcile=o=>run('reconcile',{requestId:o.requestId});
  await a.manual('GD'+a.row.order_code,50000,'Quỹ thử');
  await sql(`UPDATE pay_qr SET recorded_at=clock_timestamp()-interval '2 minutes',
    claimed_at=clock_timestamp()-interval '2 minutes' WHERE channel=$1 AND request_id=$2`,a.requestId);
  state.mutate=d=>d.transactions[0].transactionDateTime=new Date(Date.now()-90000).toISOString();
  assert.equal((await reconcile(a)).state,'review');
  assert.equal((await a.detail()).payments.length,1);
  state.mutate=d=>d.transactions[0].amount++;
  assert.equal((await reconcile(b)).state,'review');
  state.mutate=null;
  assert.equal((await reconcile(b)).state,'review');
  assert.equal((await b.detail()).payments.length,0);
  assert.equal((await b.guest()).image,null);
  await c.manual('GD'+c.row.order_code,50000,'Quỹ thử');
  await c.act('contact',{recipient:'Đã sửa thêm',reason:'Thêm thay đổi sau biên nhận'});
  assert.equal((await reconcile(c)).state,'review');
  assert.equal((await c.detail()).payments.length,1);
});

test('UX-01 • dấu nhận việc payOS trước khi mất điện luôn tra mã cũ, không tạo lần thứ hai',async t=>{
  const {queue,order,sql,state,checkNow}=await gateway(t),o=await order();
  const other=await order();
  await sql("UPDATE pay_qr SET next_check_at=clock_timestamp()+interval '2 minutes' WHERE channel=$1 AND request_id=$2",o.requestId);
  await queue();
  await sql(`UPDATE pay_qr SET claimed_at=clock_timestamp()-interval '1 minute',
    recipient_tag=(SELECT recipient_tag FROM pay_qr WHERE channel=$1 AND request_id=$3)
    WHERE channel=$1 AND request_id=$2`,o.requestId,other.requestId);
  await checkNow();
  assert.ok(state.get.includes(Number(o.row.order_code)));
  assert.equal(state.created.size,1);
  assert.equal((await queue()).issued,0);
  assert.equal((await o.requests()).length,1);
  assert.equal((await o.detail()).payments.length,0);
});

test('UX-01 • liên kết khách ngừng nhắc COD khi giao xong kể cả khi hãng chưa chuyển tiền',async()=>{
  const {ctx,order,queue,run}=await shop(),o=await order(),{orderId}=o;
  await queue();
  await o.simulate('DA COC');
  await o.act('stage',{stage:'ready'});
  const shipment=await run('shipment',{orderId,carrier:'Hãng thử',tracking:'VC-001',amount:190000,
    orderVersion:(await o.detail()).version});
  const move=async action=>{
    const d=await o.detail();
    await ctx.store.stockWrite(ctx.channel,cmd('delivery',{action,orderId,version:d.stock.version,
      orderVersion:d.version,shipmentVersion:shipment.version,source:uuid()}));
    return o.guest();
  };
  const sent=await move('ship');
  assert.deepEqual([sent.shipped,sent.delivered,sent.deposit.cod,sent.image],[true,false,190000,null]);
  const delivered=await move('deliver');
  assert.deepEqual([delivered.shipped,delivered.delivered,delivered.deposit.cod,delivered.image],[true,true,0,null]);
  assert.equal((await run('snapshot')).orders[0].cod,190000);
  assert.equal((await o.detail()).payments.length,1);
});

test('UX-01 FIX-01 • tra lại payOS lệch 1đ giữ số thực tế đến khi chủ shop xác minh',async t=>{
  const {order,state,queue,run}=await gateway(t),o=await order();
  await queue();
  state.status='PAID';
  state.ref='LECH-GET';
  state.mutate=data=>{data.transactions[0].amount++;data.amountPaid++;};
  const check=()=>run('reconcile',{requestId:o.requestId});
  const r=await check();
  assert.equal(r.state,'review');
  assert.equal((await o.detail()).net,0);
  const [v]=(await run('snapshot')).reviews;
  assert.deepEqual([v.reference,Number(v.amount)],['LECH-GET',50001]);
  const data={orderId:o.orderId,version:(await o.detail()).version,reference:'lech-get',account:'Quỹ thử',
    occurredAt:now(),verified:true,eventId:v.id,reason:'Đã so với báo có ngân hàng',amount:50001};
  await run('reviewReceipt',data);
  await check();
  const d=await o.detail();
  assert.deepEqual([d.net,d.due,d.payments.length,d.deposit.review],[50001,189999,1,false]);
  assert.equal((await o.guest()).image,null);
});

test('UX-01 FIX-01 • mất kết nối khi còn mã payOS, không gia hạn hay ghi nốt trước khi tra',async t=>{
  const {order,queue,state,run,sql}=await gateway(t),o=await order();
  await queue();
  await o.manual('NH1',20000,'Quỹ thử');
  await sql("UPDATE stock_orders SET expires_at=clock_timestamp()-interval '1 second' WHERE channel=$1");
  const d=await o.detail(),base={orderId:d.id,version:d.version,stockVersion:d.stock.version,verified:true,reason:'Đã đếm hàng'};
  assert.equal(d.deposit.review,true);
  await assert.rejects(run('continueOrder',{...base,renew:true}),{code:'REVIEW'});
  await assert.rejects(run('continueOrder',{...base,reference:'NH2',amount:30000,account:'Quỹ thử',
    occurredAt:now(),acceptLate:true}),{code:'REVIEW'});
  state.offline=true;
  const check=()=>run('reconcile',{requestId:o.requestId});
  await check();
  const [v]=(await run('snapshot')).reviews;
  await assert.rejects(run('resolve',{eventId:v.id,reason:base.reason}));
  assert.equal((await o.detail()).net,20000);
  state.offline=false;
  await check();
  await run('continueOrder',{...base,renew:true});
  assert.equal((await queue()).issued,1);
  assert.deepEqual((await o.requests()).map(r=>Number(r.amount)),[30000,50000]);
  assert.equal((await o.guest()).image,null);
});

test('UX-01 FIX-01 • VietQR tại shop ghi theo giao dịch, không phát ảnh khác cho cùng lượt giữ',async()=>{
  const {order,queue,run}=await shop('local');
  for(const values of [[50000],[240000],[50000,190000],[20000,30000]]){
    const o=await order();
    await queue();
    for(const n of values){
      const detail=await o.detail();
      if(detail.deposit.review){
        const issue=(await run('snapshot')).reviews.find(r=>r.orderId===o.orderId&&r.state==='review');
        assert.equal(issue.detail.issuance,true);
        await run('resolve',{eventId:issue.id,reason:'Đã so ảnh cũ với sao kê, không nhắc chuyển lại'});
      }
      await run(detail.deposit.missing?'manual':'additional',{orderId:o.orderId,version:detail.version,
        reference:uuid(),verified:true,amount:n,account:'SHOP THU',occurredAt:now()});
    }
    const d=await o.detail(),sum=values.reduce((a,b)=>a+b);
    assert.deepEqual([d.net,d.due,d.payments.length,d.deposit.review],[sum,240000-sum,values.length,false]);
    assert.equal((await o.guest()).image,null);
    assert.equal((await o.requests()).length,1);
  }
});

test('UX-01 FIX-02 • VietQR local đơn bình luận', async()=>{
 const s=await shop('local');
 await s.ctx.store.stockWrite(s.ctx.channel,cmd('policy',{minutes:15,version:(await s.ctx.store.stockView(s.ctx.channel)).version}));
 const o=await s.order(); await s.queue(); await o.manual('C1',50000,'SHOP THU');
 const d=await o.detail();
 if(d.stock.expiresAt)await s.sql("UPDATE stock_orders SET expires_at=clock_timestamp()-interval '1 second' WHERE channel=$1 AND order_id=$2",d.id);
 await s.ctx.store.stockSweep(s.ctx.channel);
 await s.run('additional',{orderId:d.id,version:d.version,stockVersion:d.stock.version,account:'SHOP THU',reference:'C2',amount:190000,verified:true,occurredAt:now()});
 assert.equal((await o.detail()).due,0)
});

test('Một lần tra có hai giao dịch, cần giữ đủ hai dòng trước khi xác minh', async t => {
  const {ctx,run,state,queue}=await gateway(t)
  const guest=orderContext(ctx.db,ctx.channel,{...ctx,role:'guest'})
  const policy={contact:'Liên hệ mẫu',privacy:'Dữ liệu giả',delivery:'Hàng thử',returns:'Hàng thử'}
  await adminWeb({...ctx,requestId:uuid()},'save',{
    name:'Shop thử',version:0,enabled:true,policy,
    products:[{code:'A1',variants:[{sku:'A01',enabled:true,price:null}]}]
  })
  const {orderId:id}=await webOrder(guest,'web',{
    requestId:uuid(),lines:[{sku:'A01',quantity:2,price:120000}],
    contact:{recipient:'Khách mẫu',phone:'0900000011',address:'Địa chỉ thử',note:''},
    policyRevision:1
  })
  const detail=()=>orders({...ctx,requestId:uuid()},'detail',{id})
  await queue()
  const requestId=(await detail()).deposit.requestId
  state.status='PAID'
  state.mutate=d=>{
    const base=d.transactions[0]
    d.transactions=[{...base,reference:'GD-A',amount:20000},
                    {...base,reference:'GD-B',amount:30000}]
  }
  await run('reconcile',{requestId})
  await run('reconcile',{requestId})
  const o=await detail()
  assert.equal(o.net,0)
  assert.equal(o.deposit.review,true)
  assert.deepEqual(o.signals.map(x=>[x.reference,Number(x.amount)]).sort(),
    [['GD-A',20000],['GD-B',30000]])
})

// Dùng SDK ký cục bộ. Chỉ mở HTTP trên loopback cho webhook thử.
async function splitLookup(t){
  const loopback=globalThis.fetch,printer=createSimulator();
  const s=await gateway(t,printer),{ctx,state,run,queue,sql,sdk}=s;
  const {channel,store}=ctx;
  t.after(()=>store.printing.stop());
  const {version}=await store.stockView(channel);
  await store.stockWrite(channel,cmd('policy',{minutes:1,version}));
  const target={deviceId:'simulator',paper:58};
  const testPrint=await store.printing.request({channel},{op:'printerTest',action:{...target,id:uuid()}});
  await store.printing.tick([channel]);
  await store.printing.request({channel},{op:'printerSave',action:{...target,testId:testPrint.id,enabled:true,verified:true,revision:0}});
  const guest=orderContext(ctx.db,channel,{...ctx,role:'guest'});
  await adminWeb({...ctx,requestId:uuid()},'save',{name:'Shop thử',enabled:true,version:0,
    policy:{contact:'Liên hệ mẫu',privacy:'Dữ liệu giả',delivery:'Hàng thử',returns:'Hàng thử'},
    products:[{code:'A1',variants:[{sku:'A01',enabled:true,price:null}]}]});
  const {orderId:id,token}=await webOrder(guest,'web',{requestId:uuid(),lines:[{sku:'A01',quantity:2,price:120000}],
    contact:{recipient:'Khách mẫu',phone:'0900000011',address:'Địa chỉ thử',note:''},policyRevision:1});
  const detail=(role='owner')=>orders({...ctx,role,requestId:uuid()},'detail',{id});
  const jobs=()=>sql("SELECT state FROM print_jobs WHERE channel=$1 AND order_id=$2 AND origin='auto'",id);
  const status=async()=>(await guestStatus(guest,{token})).payment;
  await queue();
  const requestId=(await detail()).deposit.requestId;
  const [link]=state.created.values();
  const at=link.createdAt;
  const items=[{reference:'GD-A',amount:20000},{reference:'GD-B',amount:30000}].map(x=>({...x,transactionDateTime:at,accountNumber:'DEMO'}));
  state.status='PAID';
  const response=(mutate=()=>{})=>{state.mutate=d=>{d.transactions=structuredClone(items);mutate(d);};};
  response();
  const lookup=()=>run('reconcile',{requestId});
  const until=async when=>{
    await sql('UPDATE stock_orders SET expires_at=$3 WHERE channel=$1 AND order_id=$2',id,when);
    await store.stockSweep(channel);
  };
  const evidence=async(ref,extra={})=>{
    const o=await detail();
    const signal=o.signals.find(x=>x.reference.toUpperCase().replaceAll(' ','')===ref);
    assert.ok(signal,ref);
    return {orderId:id,version:o.version,stockVersion:o.stock.version,amount:Number(signal.amount),account:o.deposit.account,
      verified:true,reference:ref,eventId:signal.id,occurredAt:signal.occurredAt,reason:'Đã so sao kê và hàng giữ',...extra};
  };
  const confirm=async(ref,extra)=>run((await detail()).deposit.expiredHold?'continueOrder':'reviewReceipt',await evidence(ref,extra));
  const manual=async(reference,amount)=>run('manual',{orderId:id,version:(await detail()).version,amount,reference,
    account:'Quỹ thử',verified:true,occurredAt:at});
  const write=async(op,action)=>{
    const {version,draftVersion}=await detail();
    return orders({...ctx,requestId:uuid()},'write',{id,op,action,version,draftVersion});
  };
  let server;
  const notify=async(index,changes={},bad=false)=>{
    if(!server){
      const app=express();
      installWebhook(app,()=>ctx);
      server=app.listen(0,'127.0.0.1');
      await new Promise(resolve=>server.once('listening',resolve));
      t.after(()=>server.close());
    }
    const data={...items[index],paymentLinkId:link.id,orderCode:link.orderCode,code:'00',currency:'VND',description:'Mẫu',desc:'Thử',...changes};
    const signature=bad?'invalid':await sdk.crypto.createSignatureFromObj(data,sdk.checksumKey);
    const r=await loopback('http://127.0.0.1:'+server.address().port+'/payos/webhook',{method:'POST',
      headers:{'content-type':'application/json'},body:JSON.stringify({code:'00',success:true,data,signature})});
    assert.equal(r.status,bad?400:200);
  };
  return {...s,printer,link,requestId,at,items,id,token,lookup,notify,detail,write,status,jobs,manual,evidence,confirm,until,response};
}

async function checkPaid(a){
  const o=await a.detail(),guest=await a.status();
  assert.deepEqual([o.net,o.due,o.deposit.cod,o.payments.length,o.signals.length,o.stock.state,o.deposit.temporary,
    o.deposit.review,(await a.jobs()).length],[50000,190000,190000,2,0,'held',false,false,1]);
  assert.deepEqual([guest.image,guest.deposit.received,guest.deposit.cod],[null,50000,190000]);
  assert.equal((await a.sql('SELECT request_id FROM pay_qr WHERE channel=$1 AND order_id=$2',a.id)).length,1);
}

test('payOS nhiều khoản • tra nền, đảo dòng, trước và sau hạn, không cấp QR hay in sớm',{timeout:120000},async t=>{
  const a=await splitLookup(t);
  const before=await a.detail();
  assert.equal((await a.checkNow()).applied,0);
  a.response(d=>{d.transactions.reverse();d.transactions[1].reference=' gd- a ';});
  await Promise.all([a.lookup(),a.lookup()]);
  const o=await a.detail();
  assert.deepEqual(o.signals.map(x=>x.reference).sort(),['GD-A','GD-B']);
  assert(o.signals.every(x=>x.requestId===a.requestId && x.occurredAt===a.at));
  await assert.rejects(a.manual(String(a.link.orderCode),50000),{code:'REVIEW'});
  await a.confirm('GD-A');
  await a.queue();
  const interim=await a.detail();
  assert.deepEqual([interim.net,interim.deposit.review,interim.signals.length,interim.deposit.temporary,(await a.jobs()).length],[20000,true,1,true,0]);
  assert.deepEqual(interim.stock.holds,before.stock.holds);
  await assert.rejects(a.write('stage',{stage:'ready'}));
  const guest=await a.status();
  assert.deepEqual([guest.state,guest.image,guest.checkout],['review',null,null]);
  assert.doesNotMatch(JSON.stringify(guest),/GD-A|GD-B|DEMO|Quỹ thử/);
  if(process.env.PAYOS_WAIT==='1'){
    // PostgreSQL trả Date. Date.parse(Date) bỏ phần mili giây khi đổi qua chuỗi.
    const end=new Date(before.stock.expiresAt).getTime();
    assert(Date.now()<end);
    await delay(end-Date.now()+500);
    await a.ctx.store.stockSweep(a.ctx.channel);
    const past=await a.detail();
    assert.equal(past.stock.overdue,true);
    assert.equal(past.deposit.expiredHold,true);
  }else await a.until(now());
  await a.lookup();
  assert.equal((await a.confirm('GD-B')).timing,'onTime');
  await a.lookup();
  await checkPaid(a);
});

test('payOS nhiều khoản • hai tab, giờ về trước hạn, thứ tự ngược và webhook ký đến muộn',async t=>{
  const a=await splitLookup(t);
  await a.lookup();
  await a.until(now());
  const command=await a.evidence('GD-B');
  for(const role of ['staff','guest']){
    await assert.rejects(pay({...a.ctx,role,requestId:uuid()},'continueOrder',command),{code:'DENIED'});
    await assert.rejects(pay({...a.ctx,role,requestId:uuid()},'reconcile',{requestId:a.requestId}),{code:'DENIED'});
  }
  const results=await Promise.allSettled([a.run('continueOrder',command),a.run('continueOrder',command)]);
  assert.equal(results.filter(x=>x.status==='fulfilled').length,1);
  await a.notify(1,{reference:' gd-b '});
  await a.notify(0);
  await a.lookup();
  assert.deepEqual((await a.detail()).signals.map(x=>x.reference),['GD-A']);
  assert.equal((await a.confirm('GD-A')).timing,'onTime');
  await a.notify(0,{description:'Gửi lại'});
  await a.checkNow();
  await checkPaid(a);
  assert.deepEqual((await a.detail()).decisions.map(x=>x.timing),['onTime','onTime']);
});

test('payOS nhiều khoản • đã nhả trước lúc nhận thông tin thì không mở lại đơn',async t=>{
  const a=await splitLookup(t);
  await a.until(a.at);
  await a.lookup();
  await assert.rejects(a.confirm('GD-A'),{code:'HOLD'});
  const o=await a.detail();
  assert.deepEqual([o.stock.state,o.net,(await a.jobs()).length],['released',0,0]);
});

test('payOS nhiều khoản • tiền muộn cần xác nhận riêng, ghi chú và sửa giờ không thay thế xác nhận',async t=>{
  const a=await splitLookup(t);
  await delay(25);
  a.items[1].transactionDateTime=now();
  await a.lookup();
  await a.until(a.at);
  await a.confirm('GD-A');
  const b=await a.evidence('GD-B');
  await a.run('resolve',{eventId:b.eventId,reason:'Đang kiểm tra'});
  await assert.rejects(a.confirm('GD-B',{occurredAt:a.at}),{code:'LATE'});
  await assert.rejects(a.confirm('GD-B'),{code:'LATE'});
  assert.equal((await a.detail()).net,20000);
  assert.equal((await a.confirm('GD-B',{acceptLate:true})).timing,'late');
  await checkPaid(a);
});

test('payOS nhiều khoản • GD-A đã ghi tay, có webhook trước khi tra, nối biên nhận cũ và chỉ thu thêm GD-B',async t=>{
  const a=await splitLookup(t);
  await a.manual('gd- a',20000);
  const prior=(await a.detail()).payments[0];
  await a.notify(0,{},true);
  await a.notify(0);
  await a.lookup();
  assert.equal((await a.detail()).signals.length,2);
  const r=await a.confirm('GD-A');
  assert.equal(r.linked,true);
  assert.equal(r.paymentId,prior.id);
  await a.lookup();
  await a.confirm('GD-B');
  await a.notify(1);
  await checkPaid(a);
});

test('payOS nhiều khoản • cảnh báo tổng cũ chỉ được thay đúng yêu cầu sau khi đủ bằng chứng',async t=>{
  const a=await splitLookup(t);
  const reason='Đã báo có nhưng cần đối chiếu liên kết và từng dòng giao dịch với ngân hàng.';
  const code=a.link.orderCode;
  const old=uuid(),other=uuid();
  for(const [id,key] of [[old,code],[other,code+1]]){
    await a.sql(`INSERT INTO pay_events(channel,request_id,source,fingerprint,reference,order_id,amount,reason,state,detail)
      VALUES($1,$2,'payos',$3,$4,$5,50000,$6,'review',$7)`,id,digest([id,reason,{}]),String(key),a.id,reason,JSON.stringify({orderCode:key}));
  }
  a.state.badSignature=true;
  await a.lookup();
  assert((await a.detail()).signals.some(x=>x.id===old));
  a.state.badSignature=false;
  await a.lookup();
  const o=await a.detail();
  assert.deepEqual(o.signals.map(v=>v.reference).sort(),[String(code+1),'GD-A','GD-B'].sort());
  assert(o.signals.some(x=>x.id===other));
  const history=(await a.run('snapshot')).reviews.find(x=>x.id===old);
  assert.equal(history.state,'resolved');
  assert(history.decision && history.actor && history.resolvedAt);
  assert.equal(o.net,0);
});

test('payOS nhiều khoản • từ chối dữ liệu thiếu hoặc sai, không dùng tổng để ghi thay',async t=>{
  const a=await splitLookup(t);
  for(const [why,mutate] of [
    [/trùng/i,d=>d.transactions[1].reference=' gd- a '],
    [/mã giao dịch/i,d=>delete d.transactions[1].reference],
    [/tài khoản/i,d=>d.transactions[1].accountNumber='OTHER'],
    [/tổng/i,d=>d.transactions[1].amount++],
    [/tổng/i,d=>d.amountPaid++],
    [/thời/i,d=>d.transactions[1].transactionDateTime='2020-01-01 10:30:00'],
    [/tiền/i,d=>d.transactions[1].amount=-1],
    [/VND/,d=>d.transactions[1].currency='USD'],
    [/liên kết/i,d=>d.transactions[1].paymentLinkId=uuid()],
    [/trạng thái/i,d=>d.status='PENDING']
  ]){
    a.response(mutate);
    const result=await a.lookup();
    assert.match(result.reason,why);
    const o=await a.detail();
    assert.equal(o.net,0);
    assert(o.signals.every(x=>!x.requestId && !x.missing));
    await assert.rejects(a.manual(String(a.link.orderCode),50000));
  }
  const o=await a.detail();
  await assert.rejects(a.run('resolve',{eventId:o.signals[0].id,verified:true,decision:'unrelated',orderId:a.id,
    version:o.version,reason:'Không được bỏ qua lỗi dữ liệu'}),{code:'REVIEW'});
  assert.equal((await a.jobs()).length,0);
  a.response();
  await a.lookup();
  assert.deepEqual((await a.detail()).signals.map(x=>x.reference).sort(),['GD-A','GD-B']);
});

test('payOS nhiều khoản • không thuộc đơn cần lý do và xác minh, không thu tổng',async t=>{
  const a=await splitLookup(t);
  await a.lookup();
  const b=await a.evidence('GD-B');
  for(const extra of [{verified:false},{reason:''}])
    await assert.rejects(a.run('resolve',{...b,decision:'unrelated',...extra}));
  await a.run('resolve',{...b,decision:'unrelated',reason:'Đã so với biên nhận của đơn khác'});
  await a.confirm('GD-A');
  await a.lookup();
  await a.notify(1);
  const d=await a.detail();
  assert.deepEqual([d.net,d.signals.length,d.deposit.missing,d.payments.length,(await a.jobs()).length],[20000,0,30000,1,0]);
});

test('payOS nhiều khoản • vận đơn đã lưu bị chặn trong và sau đối chiếu đến khi sửa COD',async t=>{
  const a=await splitLookup(t);
  await a.manual('THU-RIENG',50000);
  await a.write('stage',{stage:'ready'});
  const bill={orderId:a.id,orderVersion:(await a.detail()).version,amount:190000,tracking:'VD-A',carrier:'Hãng thử'};
  await a.run('shipment',bill);
  const move={version:(await a.detail()).stock.version,shipmentVersion:1,verified:true,source:bill.tracking};
  await a.lookup();
  await assert.rejects(a.write('ship',move),{code:'DEPOSIT'});
  await a.confirm('GD-B');
  await assert.rejects(a.write('ship',move),{code:'DEPOSIT'});
  await a.confirm('GD-A');
  const d=await a.detail();
  assert.deepEqual([d.net,d.deposit.cod,d.payments.length,(await a.jobs()).length],[100000,140000,3,1]);
  await assert.rejects(a.write('ship',move),{code:'COD'});
  await a.run('shipment',{...bill,version:1,amount:140000,orderVersion:d.version});
  await a.write('ship',{...move,shipmentVersion:2});
  assert.equal((await a.detail()).stock.state,'shipped');
});

test('payOS nhiều khoản • vượt nợ giữ cảnh báo và không tự hoàn',async t=>{
  const a=await splitLookup(t);
  await a.manual('BIEN-NHAN-CU',230000);
  await a.lookup();
  const o=await a.detail();
  assert.equal(o.signals.length,2);
  assert(o.signals.every(v=>v.excess>0));
  await assert.rejects(a.confirm('GD-A'));
  const d=await a.detail();
  assert.deepEqual([d.net,d.due,d.payments.length,d.deposit.review,(await a.jobs()).length],[230000,10000,1,true,1]);
});

for(const width of [375,1366])test('payOS nhiều khoản • Chrome chủ shop, nhân viên và khách '+width,
  {timeout:100000,skip:!executablePath&&'Cần Chrome hoặc Edge'},async t=>{
  const a=await splitLookup(t);
  const {channel}=a.ctx,db={...a.ctx.db,target:'acceptance'};
  const password=uuid(),staffPassword=uuid();
  await localOwner(db,channel,'owner',password);
  const auth=accounts(db,channel);
  const owner=await auth.resolve(await auth.login({username:'owner',password}));
  await auth.manage(owner,'add',{username:'staff',name:'Nhân viên thử',kind:'staff',current:password,password:staffPassword});
  await auth.manage(owner,'logout');
  // Cổng thử đã ký sẵn. Máy chủ nghiệm thu dùng cùng shop giả để chốt và in mô phỏng.
  a.response(d=>{d.transactions[0].accountNumber='OTHER';});
  await a.lookup();
  const server=createPhaseServer({db,shop:channel,printOptions:{printer:a.printer},createConnection:testSource().createConnection});
  t.after(()=>server.close());
  const {url,shopUrl}=await server.listen(0,0);
  const browser=await chromium.launch({executablePath,headless:true});
  const errors=[];
  t.after(async()=>{await browser.close();assert.deepEqual(errors,[]);});
  const page=async()=>{
    const p=await browser.newPage({locale:'vi-VN',viewport:{width,height:width===375?812:880},isMobile:width===375,hasTouch:width===375});
    p.setDefaultTimeout(16000);
    p.on('pageerror',e=>errors.push(e.message));
    return p;
  };
  const login=async role=>{
    const p=await page();
    await p.goto(url);
    await p.fill('[name=username]',role);
    await p.fill('[name=password]',role==='owner'?password:staffPassword);
    await p.getByRole('button',{name:'Đăng nhập',exact:true}).click();
    await p.locator('.shift-work h2').waitFor();
    await p.goto(url+'/#order?id='+a.id);
    await p.locator('.ds-current [data-deposit]').waitFor();
    return p;
  };
  const capture=async(node,name)=>{
    await node.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
    assert(await node.evaluate(el=>el.scrollWidth<=el.clientWidth+1 && document.documentElement.scrollWidth<=innerWidth+1));
    if(process.env.UX_SHOTS==='1'){
      await mkdir('test-results/payos',{recursive:true});
      await node.screenshot({path:'test-results/payos/'+name+'-'+width+'.png',animations:'disabled',
        maskColor:'#d7e5ef',mask:[node.locator('[name=account]')]});
    }
  };
  const desk=await login('owner'),staff=await login('staff'),guest=await page();
  const panel=desk.locator('.ds-current'),box=guest.locator('.payment-box');
  await guest.goto(shopUrl+'/shop/#'+a.token);
  await box.getByText(/Shop đang kiểm tra/).waitFor();
  assert.equal(await panel.locator('[data-command^=resolve],[data-command^=reviewReceipt]').count(),0);
  assert.equal(await panel.locator('[data-command=lookup]').count(),1);
  a.response();
  await a.checkNow();
  await panel.getByText(/2 khoản payOS/).waitFor();
  assert.equal(await panel.locator('[data-command^=reviewReceipt]').count(),2);
  assert.equal(await staff.locator('[data-command=lookup],[data-command^=reviewReceipt],[data-stage]').count(),0);
  assert.doesNotMatch(await staff.locator('.ds-current').innerText(),/GD-A|GD-B|Quỹ thử/);
  assert.doesNotMatch(await box.innerText(),/GD-A|GD-B|Quỹ thử/);
  await panel.getByText('Xác minh khoản chuyển này',{exact:true}).first().click();
  const submit=async(op,ref,amount)=>{
    const f=panel.locator('[data-command="'+op+'"]');
    assert.equal(await f.locator('[name=reference]').inputValue(),ref);
    assert.equal(await f.locator('[name=amount]').inputValue(),String(amount));
    assert.ok(await f.locator('[name=at]').inputValue());
    await f.locator('[name=reason]').fill('Đã kiểm tra từng khoản trên sao kê');
    await f.locator('[name=verified]').check();
    if(ref==='GD-A')await capture(f,'doi-chieu');
    await f.locator('button').click();
  };
  await submit('reviewReceipt-0','GD-A',20000);
  await panel.locator('[data-command=reviewReceipt]').waitFor({state:'attached'});
  assert.equal((await a.jobs()).length,0);
  assert.equal(await panel.locator('[data-qr],[data-stage],[data-command=ship]').count(),0);
  assert.equal(await box.locator('img,button,a').count(),0);
  await a.until(now());
  await panel.getByText('Tiếp tục đơn',{exact:true}).click();
  await submit('continueOrder','GD-B',30000);
  await panel.locator('[data-stage]').waitFor();
  await staff.locator('.ds-current [data-stage]').waitFor();
  await box.getByText(/Đã nhận cọc 50.000đ · Trả 190.000đ/).waitFor();
  assert.equal(await box.locator('img,button,a').count(),0);
  await capture(box,'khach');
  await capture(staff.locator('.ds-current [data-deposit]'),'nhan-vien');
  await checkPaid(a);
});

test('payOS nhiều khoản • cùng mã đổi tiền giữa các lần tra không được ghi đè hay tách thành khoản mới',async t=>{
  const a=await splitLookup(t);
  await a.lookup();
  const original=(await a.detail()).signals.map(v=>v.id);
  const before=await a.evidence('GD-A');
  a.response(d=>{d.transactions[0].amount++;d.transactions[1].amount--;});
  const conflict=await a.lookup();
  assert.match(conflict.reason,/thay đổi|khác|khớp/i);
  const d=await a.detail();
  assert.deepEqual(d.signals.filter(x=>x.requestId).map(v=>v.id),original);
  assert.equal(d.signals.filter(x=>x.lookupIssue).length,1);
  await assert.rejects(a.run('reviewReceipt',before),{code:'REVIEW'});
  assert.equal(d.net,0);
  a.response();
  await a.lookup();
  assert.deepEqual((await a.detail()).signals.map(v=>v.id),original);
  await a.confirm('GD-A');
  await a.confirm('GD-B');
  await checkPaid(a);
});

test('payOS nhiều khoản • ba dòng hợp lệ, tra lại cùng lệnh sau khi liên kết biên nhận',async t=>{
  const a=await splitLookup(t);
  a.items[1].amount=18000;
  a.items.push({...a.items[0],reference:'GD-C',amount:12000});
  await a.lookup();
  await a.confirm('GD-C');
  await a.confirm('GD-B');
  const data=await a.evidence('GD-A'),key=uuid();
  const first=await a.run('reviewReceipt',data,key);
  assert.deepEqual(await a.run('reviewReceipt',data,key),first);
  await a.lookup();
  const o=await a.detail();
  assert.deepEqual([o.net,o.payments.length,o.deposit.cod,o.signals.length,(await a.jobs()).length],[50000,3,190000,0,1]);
});

test('payOS nhiều khoản • tra nền sai chữ ký dừng QR ngay và chỉ mở từng khoản sau lần tra hợp lệ',async t=>{
  const a=await splitLookup(t);
  a.state.badSignature=true;
  await a.checkNow();
  const o=await a.detail();
  assert.equal(o.deposit.review,true);
  assert.equal(o.net,0);
  assert.match(o.signals[0].reason,/chữ ký/i);
  assert.equal((await a.status()).image,null);
  a.state.badSignature=false;
  await a.lookup();
  assert.deepEqual((await a.detail()).signals.map(x=>x.reference).sort(),['GD-A','GD-B']);
  await a.confirm('GD-A');
  await a.confirm('GD-B');
  await checkPaid(a);
});

test('payOS nhiều khoản • lỗi lặp sau lần tra đúng phải chặn lại và giữ lịch sử lần trước',async t=>{
  const a=await splitLookup(t);
  await a.lookup();
  const before=await a.evidence('GD-A');
  const ids=new Set();
  for(const bad of ['account','account','signature','signature']){
    a.state.badSignature=bad==='signature';
    if(!a.state.badSignature)a.response(d=>{d.transactions[1].accountNumber='OTHER';});
    await a.lookup();
    await a.lookup();
    const issues=(await a.detail()).signals.filter(x=>x.lookupIssue || x.issuance);
    assert.equal(issues.length,1);
    assert(!ids.has(issues[0].id));
    ids.add(issues[0].id);
    await assert.rejects(a.run('reviewReceipt',before),{code:'REVIEW'});
    a.state.badSignature=false;
    a.response();
    await a.lookup();
    assert.equal((await a.detail()).signals.length,2);
  }
  const history=(await a.run('snapshot')).reviews.filter(v=>ids.has(v.id));
  assert.equal(history.length,4);
  assert(history.every(v=>v.state==='resolved' && v.decision && v.actor && v.resolvedAt));
  await a.confirm('GD-A');
  await a.confirm('GD-B');
  await checkPaid(a);
});

test('payOS nhiều khoản • webhook có trước, không được thay mã đã có trong bảng kê đầy đủ',async t=>{
  const a=await splitLookup(t);
  await a.notify(0);
  await a.lookup();
  const before=await a.evidence('GD-A');
  a.response(d=>{d.transactions[0].reference='GD-C';});
  await a.lookup();
  const d=await a.detail();
  assert.deepEqual(d.signals.filter(x=>x.requestId).map(x=>x.reference).sort(),['GD-A','GD-B']);
  assert.equal(d.signals.filter(x=>x.lookupIssue).length,1);
  await assert.rejects(a.run('reviewReceipt',before),{code:'REVIEW'});
  a.response();
  await a.lookup();
  assert((await a.detail()).signals.every(x=>x.batch));
  await a.confirm('GD-B');
  await a.confirm('GD-A');
  await checkPaid(a);
});
