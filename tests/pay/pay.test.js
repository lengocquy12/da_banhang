import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import express from 'express';
import {PayOS} from '@payos/node';
import {testDatabase} from '../engine.js';
import {createStore,postgresDatabase} from '../../lib/orders/database.js';
import {pay,installWebhook,guestPayment,paymentForOrder,paymentStatus,syncPayments} from '../../lib/pay/service.js';
import {fileURLToPath} from 'node:url';
import {mkdir} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {executablePath} from '../fixture.js';
import {report} from '../../lib/report/service.js';
import {finance} from '../../lib/finance/service.js';

let db;
before(async()=>{
  db=process.env.ORDER_PG_TEST==='1'?postgresDatabase('test'):await testDatabase();
  if(db.target)assert.equal((await db.check()).schema,'shop_tests');
});
after(async()=>db.close());

const cmd=(op,data)=>({op,data,id:uuid()});
const now=()=>new Date().toISOString();
async function shop() {
  const channel='p'+uuid().slice(0,8),store=createStore(db),room={channel,roomId:'203'};
  const ctx={db,channel,store,practice:true,role:'owner',actor:'Thử nghiệm'};
  const run=(op,data={},requestId=uuid())=>pay({...ctx,requestId},op,data);
  await store.write(room,cmd('catalog',{active:true,code:'A1',sku:'A01',price:120000,name:'Bộ gấu',
    color:'Hồng',size:'90',aliases:[]}));
  const {version,stamp}=await store.stockView(channel);
  await store.stockWrite(channel,cmd('open',{version,stamp,startedAt:new Date(Date.now()-7200000).toISOString(),
    minutes:null,orders:[],external:[],debts:[],lines:[{sku:'A01',good:100,pending:0,bad:0,cost:60000}]}));
  let serial=50;
  const order=async()=>{
    const userId=String(++serial),customer='u:'+userId,key='msg:'+userId;
    await store.write(room,cmd('save',{key,lines:[{sku:'A01',price:120000,quantity:2}],more:true,reviewed:true}),
      {key,messageId:userId,userId,roomId:room.roomId,comment:'Đặt mua',receivedAt:now()});
    const detail=()=>store.managedDetail(room,customer);
    async function act(op,data) {
      const {version,draftVersion}=await detail();
      return store.manage(room,{...cmd(op,data),version,draftVersion,customer});
    }
    await act('contact',{recipient:'Khách giả',phone:'0900000011',address:'Địa chỉ giả'});
    await act('confirm',{verified:true});
    const {id:orderId}=await detail();
    async function move(action,extra={}) {
      const o=await detail();
      await store.stockWrite(channel,cmd('delivery',{orderId,action,source:uuid(),version:o.stock.version,orderVersion:o.version,...extra}));
    }
    const ship=async(advance=0)=>{
      const tracking=uuid();
      const result=await run('shipment',{orderId,amount:240000-advance,tracking,carrier:'Hãng mẫu'});
      await act('stage',{stage:'packing'});
      await act('stage',{stage:'ready'});
      await move('ship',{source:tracking});
      return result;
    };
    const manual=async(amount,reference=uuid())=>run('manual',{orderId,reference,amount,account:'Quỹ thử',
      occurredAt:now(),verified:true,version:(await detail()).version});
    const qr=async()=>run('qr',{orderId,version:(await detail()).version});
    return {orderId,act,detail,move,ship,manual,qr};
  };
  return {run,order,ctx};
}
const batch=(items,net)=>({items,net,occurredAt:now(),account:'Giao thử',reference:uuid()});

test('PAY • cọc 50.000, giao 240.000, thu hộ 190.000, phí 20.000, nhận 170.000 đúng một lần',async()=>{
  const {run,order}=await shop(),o=await order(),{orderId}=o;
  await o.manual(50000);
  await assert.rejects(run('shipment',{orderId,tracking:uuid(),carrier:'Hãng',amount:240000}),{code:'DUE'});
  assert.equal((await o.ship(50000)).advance,50000);
  const items=[{orderId,amount:190000,fee:20000}];
  await assert.rejects(run('settle',batch(items,170000)),{code:'UNMATCHED'});
  await o.move('deliver');
  const request=batch(items,170000),id=uuid();
  const preview=await run('preview',request);
  assert.deepEqual(preview.issues,[]);
  assert.equal(preview.orders[0].before,190000);
  const [first,next]=await Promise.all([run('settle',request,id),run('settle',request,id)]);
  assert.deepEqual(first,next);
  assert.equal((await run('settle',request)).replayed,true);
  await assert.rejects(run('settle',{...request,net:171000},id),{code:'CONFLICT'});
  await assert.rejects(run('settle',{...request,net:171000}),{code:'CONFLICT'});
  const {orders,batches}=await run('snapshot');
  assert.equal(orders[0].cod,0);
  assert.equal(batches.length,1);
  assert.equal(orders[0].direct+Number(batches[0].net),220000);
});

test('PAY • một đơn nhiều đợt, một đợt nhiều đơn, lệch gốc và phí, ghi đối chiếu không tăng tiền',async()=>{
  const {run,order}=await shop(),a=await order(),b=await order();
  for(const o of [a,b]){await o.ship();await o.move('deliver');}
  const one={orderId:a.orderId,amount:100000,fee:10000},two={orderId:b.orderId,amount:240000,fee:20000};
  const bad=batch([one,two],300000);
  assert.ok((await run('preview',bad)).issues.length);
  await assert.rejects(run('settle',bad),{code:'UNMATCHED'});
  await assert.rejects(run('settle',batch([one,one],180000)),{code:'DUPLICATE'});
  const review=await run('flag',bad);
  assert.equal((await run('snapshot')).batches.length,0);
  const good={...bad,net:310000},before=await run('preview',good);
  await run('settle',{...good,revision:before.revision});
  assert.equal((await run('snapshot')).orders.find(o=>o.orderId===a.orderId).cod,140000);
  await run('settle',batch([{orderId:a.orderId,amount:140000,fee:0}],140000));
  await run('resolve',{eventId:review.eventId,reason:'Đã kiểm chứng từ đợt một'});
  const result=await run('snapshot');
  assert.equal(result.reviews[0].state,'resolved');
  assert.equal(result.batches.length,2);
  assert.equal(result.orders.reduce((n,o)=>n+o.cod,0),0);
});

test('PAY • giao từng dòng rồi thất bại một món, chỉ ghi phần đã giao',async()=>{
  const {run,order}=await shop(),o=await order();
  await o.ship();
  const {id}=(await o.detail()).stock.parcels[0];
  await o.move('deliver',{id,quantity:1});await o.move('fail',{id,quantity:1});
  const [row]=(await run('snapshot')).orders;
  assert.equal(row.cod,120000);
  assert.equal(row.parcels[0].returning,1);
  // Duyệt giao thất bại giảm giá trị đơn, không trừ lần nữa khỏi khoản đã giao thành công.
  await db.transaction(tx=>tx.query(`INSERT INTO shop_returns(channel,order_id,parcel_id,document_no,quantity,amount,cost,request_id,reason,actor,fingerprint)
    SELECT d.channel,d.order_id,$2,d.number,1,120000,60000,$3,'Thất bại','Người thử',$4
    FROM stock_documents d WHERE d.op='fail' AND d.order_id=$1`,[o.orderId,id,uuid(),uuid()]));
  const [approved]=(await run('snapshot')).orders;
  assert.equal(approved.cod,120000);
  assert.equal(approved.due,120000);
  await assert.rejects(run('settle',batch([{orderId:o.orderId,amount:240000,fee:0}],240000)),{code:'UNMATCHED'});
});

test('PAY • SDK xác minh chữ ký mô phỏng, lặp, sai trạng thái, sai tiền, tiền tệ và sai đơn',async()=>{
  const {run,order}=await shop(),o=await order();
  await o.manual(50000);
  const qr=await o.qr(),{requestId}=qr;
  assert.match(qr.image,/^data:image\/png/);
  assert.equal(qr.amount,190000);
  assert.equal((await o.qr()).requestId,requestId);
  await assert.rejects(run('simulate',{requestId,kind:'signature'}),{code:'SIGNATURE'});
  for(const kind of ['amount','order','link','status','currency']) {
    assert.equal((await run('simulate',{requestId,kind})).state,'review');
    assert.equal((await o.detail()).net,50000);
  }
  const done=await run('simulate',{requestId});
  assert.equal(done.state,'applied');
  assert.equal((await run('simulate',{requestId})).replayed,true);
  assert.equal((await o.detail()).payments.length,2);
  assert.equal((await o.detail()).net,240000);
  assert.equal((await run('qrView',{requestId})).state,'paid');
});

test('PAY • nhập tay trước webhook, cùng tham chiếu khác đơn, tiền sau hủy/sửa hoặc hết hạn cần đối chiếu',async()=>{
  const {run,order}=await shop(),a=await order(),b=await order(),c=await order(),d=await order();
  const qa=await a.qr(),qb=await b.qr(),qc=await c.qr(),qd=await d.qr();
  await a.manual(240000,'CK 001');
  const duplicate=await run('simulate',{requestId:qa.requestId,reference:'ck001'});
  assert.equal(duplicate.state,'duplicate');
  assert.equal((await a.detail()).payments.length,1);
  assert.equal((await run('simulate',{requestId:qb.requestId,reference:'CK001'})).state,'review');
  await b.act('cancel',{verified:true,reason:'Hủy theo yêu cầu'});
  await c.act('edit',{lines:[{position:1,sku:'A01',price:120000,quantity:1}],reason:'Giảm một món'});
  await db.transaction(tx=>tx.query("UPDATE pay_qr SET expires_at=now()-interval '1 minute' WHERE request_id=$1",[qd.requestId]));
  for(const [o,qr] of [[b,qb],[c,qc],[d,qd]]) {
    assert.equal((await run('qrView',{requestId:qr.requestId})).state,'invalid');
    assert.equal((await run('simulate',{requestId:qr.requestId})).state,'review');
    assert.equal((await o.detail()).payments.length,0);
  }
});

test('PAY • cách ly phân quyền, mã shop khác, khóa mô phỏng trên đích bán và đóng webhook thật khi thực hành',async t=>{
  const {ctx,order}=await shop(),other=await shop(),qr=await(await order()).qr();
  await assert.rejects(pay({...ctx,role:'staff'},'snapshot'),{code:'DENIED'});
  await assert.rejects(other.run('simulate',{requestId:qr.requestId}),{code:'QR'});
  await assert.rejects(pay({...ctx,db:{target:'live'}},'simulate',{requestId:qr.requestId}),{code:'DENIED'});
  const app=express();installWebhook(app,async()=>ctx);
  const server=app.listen(0,'127.0.0.1');
  t.after(()=>server.close());
  await new Promise(resolve=>server.once('listening',resolve));
  const base='http://127.0.0.1:'+server.address().port;
  assert.equal((await fetch(base+'/payos/webhook',{method:'POST'})).status,404);
  assert.equal((await fetch(base+'/payos/return/'+uuid()+'?status=PAID')).status,404);
});

test('PAY • webhook HTTP ký bằng SDK cục bộ, xác minh tài khoản, chống lặp và không tin URL quay lại',async t=>{
  // Chỉ gọi API xác minh ngoại tuyến. Không gọi tạo link hay đăng ký webhook.
  const {ctx,order}=await shop(),a=await order();
  const row=await a.detail(),nonce=uuid(),link=uuid(),account='Quỹ thử';
  const code=Number.parseInt(uuid().replaceAll('-','').slice(0,11),16);
  const settings={PAYOS_ENABLED:'1',PAYOS_CHANNEL:ctx.channel,PAYOS_CLIENT_ID:uuid(),PAYOS_API_KEY:uuid(),
    PAYOS_CHECKSUM_KEY:uuid(),PAYOS_ACCOUNT:account,PAYOS_ACCOUNT_NUMBER:'DEMO',PAYOS_PUBLIC_URL:'https://example.invalid'};
  const sdk=new PayOS({clientId:settings.PAYOS_CLIENT_ID,apiKey:settings.PAYOS_API_KEY,
    checksumKey:settings.PAYOS_CHECKSUM_KEY,fetch:async()=>{throw new Error('Test không gọi mạng');},logger:null});
  const original=Object.fromEntries(Object.keys(settings).map(k=>[k,process.env[k]]));
  t.after(()=>{for(const [k,v] of Object.entries(original))if(v===undefined)delete process.env[k];else process.env[k]=v;});
  Object.assign(process.env,settings);
  await db.transaction(tx=>tx.query(`INSERT INTO pay_qr(channel,request_id,order_id,version,stock_version,amount,
      provider,order_code,link_id,account,return_id,state,expires_at) VALUES($1,$2,$3,$4,$5,240000,'payos',$6,$7,$8,$9,
      'pending',clock_timestamp()+interval '5 minutes')`,
    [ctx.channel,uuid(),a.orderId,row.version,row.stock.version,code,link,account,nonce]));
  // Chỉ giả lập cờ chế độ trên đường HTTP. Kết nối bên dưới vẫn là DB kiểm thử ở đầu tệp.
  const testOnly={...ctx,practice:false,db:{target:'live',transaction:fn=>db.transaction(fn)}};
  const app=express();installWebhook(app,()=>testOnly);
  const server=app.listen(0,'127.0.0.1');
  t.after(()=>server.close());
  await new Promise(resolve=>server.once('listening',resolve));
  const origin='http://127.0.0.1:'+server.address().port;
  const get=async token=>(await fetch(origin+'/payos/return/'+token+'?status=PAID')).text();
  assert.match(await get(nonce),/chưa xác nhận/);
  assert.equal((await fetch(origin+'/payos/return/'+uuid())).status,404);
  const data={orderCode:code,amount:240000,description:'THU',accountNumber:'DEMO',reference:'TEST',
    transactionDateTime:new Date(Date.now()+7*3600000).toISOString().slice(0,19).replace('T',' '),
    currency:'VND',paymentLinkId:link,code:'00',desc:'Thử'};
  const send=async(d,signature)=>fetch(origin+'/payos/webhook',{method:'POST',
    headers:{'content-type':'application/json'},body:JSON.stringify({code:'00',success:true,data:d,
      signature:signature??await sdk.crypto.createSignatureFromObj(d,sdk.checksumKey)})});
  assert.equal((await send(data,'invalid')).status,400);
  assert.equal((await send({...data,orderCode:123,reference:'TF230204212323'})).status,200);
  assert.equal((await pay(testOnly,'snapshot')).reviews.length,0);
  assert.equal((await send({...data,accountNumber:'OTHER'})).status,200);
  assert.equal((await a.detail()).net,0);
  assert.equal((await send(data)).status,200);
  assert.equal((await send(data)).status,200);
  assert.match(await get(nonce),/Đã nhận tiền/);
  assert.equal((await a.detail()).payments.length,1);
});

for(const width of [375,1366])test('PAY + REPORT • Chrome '+width+' px, đối soát COD, QR và chứng từ trong kỳ',
  {timeout:120000,skip:!executablePath && 'Cần Chrome hoặc Edge'},async t=>{
    const {ctx,order}=await shop();
    await finance({...ctx,requestId:uuid()},'open',{version:0,cash:4000000,bank:0,initialCapital:10000000,
      contributed:0,withdrawn:0,otherAssets:0,otherPayables:0,otherReceivables:0});
    const a=await order(),b=await order();
    await a.ship();await a.move('deliver');
    const app=express();
    app.get('/',(_,res)=>res.send(`<!doctype html><html lang="vi"><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/report/style.css">
      <link rel="stylesheet" href="/pay/style.css">
      <style>body{margin:0;background:#f4f7f8}main{padding:14px;max-width:1120px;margin:auto}</style>
      <main></main><script type="module">
      const query=new URLSearchParams(location.search),view=query.get('view');
      const {render}=await import('/'+view+'/index.js');
      await render(document.querySelector('main'),{call:window.invoke,practice:true,role:'owner',
        go:(view,o)=>{document.title=view+':'+JSON.stringify(o)},params:{orderId:Number(query.get('id'))},
        money:n=>new Intl.NumberFormat('vi-VN').format(BigInt(n))+'đ'});
      </script></html>`));
    for(const mod of ['pay','report'])app.use('/'+mod,express.static(fileURLToPath(new URL('../../public/'+mod+'/',import.meta.url))));
    const server=app.listen(0,'127.0.0.1');
    t.after(()=>server.close());
    await new Promise(resolve=>server.once('listening',resolve));
    const base='http://127.0.0.1:'+server.address().port;
    const instance=await chromium.launch({executablePath,headless:true});
    t.after(()=>instance.close());
    const page=await instance.newPage({viewport:{width,height:width===375?812:768}});
    page.setDefaultTimeout(13000);
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.exposeFunction('invoke',async(mod,op,data={},requestId=uuid())=>
      JSON.parse(JSON.stringify(await ({report,pay})[mod]({...ctx,requestId},op,data))));
    const click=name=>page.getByRole('button',{name,exact:true}).click();
    const layout=async name=>{
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      if(process.env.LIVE_TEST_SCREENSHOTS==='1'){
        await mkdir('test-results',{recursive:true});
        await page.screenshot({path:'test-results/'+name+'-'+width+'.png',fullPage:true});
      }
    };
    await page.goto(base+'/?view=report');
    await page.locator('.rp-total').filter({hasText:'10.120.000đ'}).waitFor();
    await page.locator('.rp-kpis [data-metric=profit]').filter({hasText:'120.000đ'}).waitFor();
    await layout('report');
    await page.locator('.rp-kpis [data-metric=revenue]').click();
    await page.locator('dialog [data-key]').first().click();
    assert.match(await page.title(),/^finance:/);
    await click('Tuần');
    await page.locator('[data-period=week][aria-pressed=true]').waitFor();
    await page.selectOption('select[name=source]','web');
    await page.locator('.rp-kpis [data-metric=revenue]').filter({hasText:'0đ'}).waitFor();
    await page.goto(base+'/?view=pay&id='+a.orderId);
    await click('Đối soát COD');
    await page.fill('[name=account]','Ngân hàng thử');
    await page.fill('[name=reference]','DS-01');
    await page.fill('[name=fee]','20000');
    await page.fill('[name=net]','220000');
    await click('Xem trước đối soát');
    await page.getByText('COD còn thu hiện tại').waitFor();
    await page.getByText('Tối đa được ghi tại thời điểm đã chọn').waitFor();
    await page.locator('[name=verified]').check();
    await layout('cod');
    await click('Ghi tiền đã nhận');
    await page.locator('.py-history summary').filter({hasText:'220.000đ'}).waitFor();
    const after=await report(ctx,'snapshot');
    assert.equal(after.performance.profit,'100000');
    assert.equal(after.total.netAssets,'10100000');
    await page.goto(base+'/?view=pay&id='+b.orderId);
    await click('Chuyển khoản & QR');
    await click('Tạo QR · 240.000đ');
    await page.locator('.py-qr img').waitFor();
    await layout('qr');
    await click('Mô phỏng webhook');
    await page.locator('[role=status]').filter({hasText:'biên nhận'}).waitFor();
    assert.equal((await b.detail()).net,240000);
    assert.deepEqual(errors,[]);
  });

test('PAY • hai lần giao, không nhận thêm COD trước khi có hàng giao đợt sau',async()=>{
  const {run,order}=await shop(),o=await order();
  await o.ship();
  const {id}=(await o.detail()).stock.parcels[0];
  const at=new Date(Date.now()).toISOString();
  await o.move('deliver',{id,quantity:1,occurredAt:at});
  const items=[{orderId:o.orderId,amount:120000,fee:0}];
  const a={...batch(items,120000),occurredAt:at};
  await run('settle',a);
  // Giao tiếp ở giây khác để khớp độ chính xác của ô "Lúc thực nhận".
  await new Promise(resolve=>setTimeout(resolve,1050));
  await o.move('deliver',{id,quantity:1});
  const b={...batch(items,120000),occurredAt:at};
  const old=await run('preview',b);
  assert.ok(old.issues.length,'Cần từ chối thu thêm 120.000đ khi mới giao 120.000đ và đã đối soát đủ');
  await assert.rejects(run('settle',b),{code:'UNMATCHED'});
  const before=await run('snapshot');
  assert.equal(before.batches.length,1);
  assert.equal(before.orders[0].cod,120000);
  assert.equal((await run('settle',a)).replayed,true);
  const right={...b,occurredAt:now()};
  assert.equal((await run('settle',right)).state,'settled');
  assert.equal((await run('snapshot')).orders[0].cod,0);
});

test('PAY • nhập bù có cọc, bảo toàn cả các đợt đối soát đã ghi ở giữa',async()=>{
  const {run,order}=await shop(),o=await order();
  await o.manual(50000);
  await o.ship(50000);
  const {id}=(await o.detail()).stock.parcels[0];
  const early=now();
  await o.move('deliver',{id,quantity:1,occurredAt:early});
  await new Promise(resolve=>setTimeout(resolve,1050));
  const row=(amount,fee=0)=>batch([{orderId:o.orderId,amount,fee}],amount-fee);
  await run('settle',row(40000,5000));
  await new Promise(resolve=>setTimeout(resolve,1050));
  await o.move('deliver',{id,quantity:1});
  // Trước đợt giao cuối còn 120.000 - 50.000 - 40.000 = 30.000đ, không phải 35.000đ.
  await assert.rejects(run('settle',{...row(30001),occurredAt:early}),{code:'UNMATCHED'});
  const valid={...row(30000),occurredAt:early};
  const plan=await run('preview',valid);
  assert.deepEqual(plan.issues,[]);
  await run('settle',{...valid,revision:plan.revision});
  const snapshot=await run('snapshot');
  assert.equal(snapshot.batches.length,2);
  assert.equal(snapshot.orders[0].cod,120000);
});

test('PAY • chặn cả đợt hai đơn khi một dòng sai mốc COD, sửa giờ rồi ghi đúng một lần',async()=>{
  const {ctx,run,order}=await shop();
  await finance({...ctx,requestId:uuid()},'open',{version:0,cash:4000000,bank:0,initialCapital:10000000,
    contributed:0,withdrawn:0,otherAssets:0,otherPayables:0,otherReceivables:0});
  const a=await order(),b=await order();
  await a.ship();
  await a.move('deliver');
  await b.ship();
  const {id}=(await b.detail()).stock.parcels[0];
  const early=now();
  await b.move('deliver',{id,quantity:1,occurredAt:early});
  await run('settle',{...batch([{orderId:b.orderId,amount:120000,fee:0}],120000),occurredAt:early});
  await new Promise(resolve=>setTimeout(resolve,1050));
  await b.move('deliver',{id,quantity:1});
  const items=[{orderId:a.orderId,amount:240000,fee:10000},{orderId:b.orderId,amount:120000,fee:5000}];
  const wrong={...batch(items,345000),occurredAt:early};
  const balances=async()=>{
    const {orders,batches}=await run('snapshot');
    const {totals}=await finance(ctx,'snapshot');
    return [batches.length,...[a,b].map(o=>orders.find(r=>r.orderId===o.orderId).cod),totals.money,totals.cod];
  };
  const before=[1,240000,120000,'4120000','360000'];
  assert.deepEqual(await balances(),before);
  const right={...wrong,occurredAt:now()};
  const plan=await run('preview',right);
  assert.deepEqual(plan.issues,[]);
  // Máy chủ phải kiểm tra lại mốc ngay cả khi gửi kèm phiên bản xem trước hợp lệ.
  await assert.rejects(run('settle',{...wrong,revision:plan.revision}),{code:'UNMATCHED'});
  assert.equal((await run('preview',wrong)).issues.length,1);
  assert.deepEqual(await balances(),before);
  await run('settle',{...right,revision:plan.revision});
  assert.equal((await run('settle',right)).replayed,true);
  assert.deepEqual(await balances(),[2,0,0,'4465000','0']);
});


async function deliveries() {
  const {run,order}=await shop(),o=await order();
  await o.ship();
  const {id}=(await o.detail()).stock.parcels[0];
  const at=now();
  await o.move('deliver',{id,quantity:1,occurredAt:at});
  await new Promise(resolve=>setTimeout(resolve,1050));
  await o.move('deliver',{id,quantity:1});
  const row=(amount,occurredAt=at)=>({...batch([{orderId:o.orderId,amount,fee:0}],amount),occurredAt});
  return {run,at,row};
}

test('GD4 • 06 • hai người cùng xem trước và nhận hai mã khác nhau cho hạn mức lịch sử 120.000đ',async()=>{
  const {run,row}=await deliveries();
  const drafts=[row(120000),row(120000)];
  const previews=await Promise.all(drafts.map(d=>run('preview',d)));
  for(const p of previews) {
    assert.deepEqual(p.issues,[]);
    assert.deepEqual([p.orders[0].before,p.orders[0].maximum,p.orders[0].excess],[240000,120000,0]);
  }
  const results=await Promise.allSettled(drafts.map((d,i)=>run('settle',{...d,revision:previews[i].revision})));
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(results.find(r=>r.status==='rejected').reason.code,'UNMATCHED');
  const snapshot=await run('snapshot');
  assert.equal(snapshot.orders[0].cod,120000);
  assert.equal(snapshot.batches.length,1);
  assert.deepEqual(await run('codAudit'),[]);
});

test('GD4 • 06 • UTC và UTC+7 là cùng một mốc, đã thu 119.999đ chỉ nhận thêm 1đ',async()=>{
  const {run,row,at}=await deliveries();
  const vn=new Date(Date.parse(at)+7*3600000).toISOString().slice(0,19)+'+07:00';
  await run('settle',row(119999));
  const over=row(2,vn),[p]=(await run('preview',over)).orders;
  assert.deepEqual([p.before,p.maximum,p.excess],[120001,1,1]);
  await assert.rejects(run('settle',over),{code:'UNMATCHED'});
  await run('settle',row(1,vn));
  assert.equal((await run('preview',row(1))).orders[0].maximum,0);
  assert.equal((await run('snapshot')).orders[0].cod,120000);
  assert.deepEqual(await run('codAudit'),[]);
});


test('GD4 • 07 • liên kết khách riêng không lộ mã nội bộ, vô hiệu ngay sau cọc, tra lại webhook mô phỏng',async()=>{
  const {ctx,order,run}=await shop(),other=await shop(),o=await order();
  ctx.shopUrl='http://localhost:3023/shop/';
  const qr=await o.qr(),token=qr.shareUrl.split('#pay=')[1];
  assert.match(token,/^[\w-]{43}$/);
  const guest={...ctx,role:'guest'};
  const current=()=>guestPayment(guest,{token});
  const pending=await current();
  assert.equal(pending.state,'pending');
  assert.equal(pending.checkout,null);
  assert.match(pending.image,/^data:image\/png/);
  assert.deepEqual(pending,await db.transaction(tx=>paymentForOrder(guest,tx,o.orderId)));
  for(const k of ['orderId','orderCode','requestId','accountNumber','actor','token'])assert.ok(!(k in pending));
  await assert.rejects(guestPayment(other.ctx,{token}),{code:'WEB_NOT_FOUND'});
  await assert.rejects(guestPayment(guest,{orderId:o.orderId,token}),{code:'WEB_NOT_FOUND'});
  await o.manual(50000);
  assert.equal((await current()).image,null);
  assert.equal((await current()).state,'invalid');
  const second=await o.qr(),nextToken=second.shareUrl.split('#pay=')[1];
  assert.notEqual(token,nextToken);
  assert.equal(second.amount,190000);
  await run('simulate',{requestId:second.requestId,kind:'missing'});
  assert.equal((await guestPayment(guest,{token:nextToken})).image,null);
  await assert.rejects(o.qr(),{code:'PENDING'});
  assert.equal((await o.detail()).payments.length,1);
  assert.equal((await run('snapshot')).reviews[0].state,'review');
  await Promise.all([run('reconcile',{requestId:second.requestId}),run('reconcile',{requestId:second.requestId})]);
  assert.equal((await o.detail()).payments.length,2);
  assert.equal((await run('snapshot')).reviews[0].state,'resolved');
  assert.equal((await guestPayment(guest,{token:nextToken})).state,'paid');
  assert.equal((await run('simulate',{requestId:second.requestId})).state,'duplicate');
  assert.equal((await o.detail()).net,240000);
});

test('GD4 • 07 • mất phản hồi tạo QR, tra mã cũ, hủy khi chưa thu, chống lặp khi tra lại và tạm dừng cấp mới',async t=>{
  const {ctx,order}=await shop(),a=await order(),b=await order();
  const env={PAYOS_ENABLED:'1',PAYOS_CHANNEL:ctx.channel,PAYOS_CLIENT_ID:uuid(),PAYOS_API_KEY:uuid(),
    PAYOS_CHECKSUM_KEY:uuid(),PAYOS_ACCOUNT:'Tài khoản thử',PAYOS_ACCOUNT_NUMBER:'DEMO',PAYOS_PUBLIC_URL:'https://shop.invalid'};
  const sdk=new PayOS({clientId:env.PAYOS_CLIENT_ID,apiKey:env.PAYOS_API_KEY,checksumKey:env.PAYOS_CHECKSUM_KEY,
    fetch:async()=>{throw Error('Chỉ dùng ký cục bộ.');},logger:null});
  const rows=new Map(),lookups=[],cancels=[];
  let fail=true,paid=false,writing=0,sentWithTransaction=false;
  const testOnly={...ctx,practice:false,env,shopUrl:env.PAYOS_PUBLIC_URL+'/shop/',
    db:{target:'live',transaction:fn=>db.transaction(async tx=>{
      writing++;
      try {return await fn(tx);} finally {writing--;}
    })}};
  const run=(op,data={},id=uuid())=>pay({...testOnly,requestId:id},op,data);
  // Tất cả lời gọi SDK chạy qua fetch cục bộ có chữ ký, kể cả GET và hủy.
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    sentWithTransaction||=writing>0;
    const path=new URL(url).pathname.split('/'),code=Number(path[3]);
    let data;
    if(!code) {
      const input=JSON.parse(options.body);
      assert.match(input.returnUrl,/^https:\/\/shop\.invalid\/payos\/return\//);
      const id=uuid();
      data={paymentLinkId:id,orderCode:input.orderCode,currency:'VND',amount:input.amount,status:'PENDING',
        accountNumber:'DEMO',checkoutUrl:'https://pay.payos.vn/web/'+id,qrCode:'NO MONEY'};
      rows.set(input.orderCode,{id,createdAt:now(),orderCode:input.orderCode,amount:input.amount});
      if(fail)throw Error('Giả lập mất phản hồi.');
    } else {
      const row=rows.get(code),cancel=path[4]==='cancel';
      (cancel?cancels:lookups).push(code);
      data={...row,status:cancel?'CANCELLED':paid?'PAID':'PENDING',amountPaid:paid?row.amount:0,
        amountRemaining:paid?0:row.amount,transactions:paid?[{reference:'GD4-'+code,amount:row.amount,
          transactionDateTime:row.createdAt,accountNumber:'DEMO'}]:[]};
    }
    return Response.json({code:'00',desc:'ok',data,signature:await sdk.crypto.createSignatureFromObj(data,sdk.checksumKey)});
  });
  assert.equal(paymentStatus(testOnly).provider,'payos');
  assert.equal(paymentStatus({...testOnly,shopUrl:'https://other.invalid/shop/'}).provider,'off');
  assert.equal(paymentStatus({...testOnly,acceptance:true,db:{target:'acceptance'}}).provider,'practice');
  const data={orderId:a.orderId,version:(await a.detail()).version},request=uuid();
  const lost=await run('qr',data,request);
  assert.equal(lost.state,'review');
  assert.equal((await run('qr',data,request)).orderCode,lost.orderCode);
  await assert.rejects(run('qr',data),{code:'PENDING'});
  assert.equal(rows.size,1);
  assert.equal((await run('reconcile',{requestId:lost.requestId})).state,'invalid');
  assert.deepEqual(lookups,[lost.orderCode]);
  assert.deepEqual(cancels,[lost.orderCode]);
  fail=false;
  const issued=await run('qr',data);
  assert.equal(issued.state,'pending');
  assert.equal(rows.size,2);
  assert.equal((await guestPayment(testOnly,{token:issued.shareUrl.split('#pay=')[1]})).checkout,issued.checkout);
  const stale=await run('qr',{orderId:b.orderId,version:(await b.detail()).version});
  await b.manual(20000);
  assert.equal((await run('qrView',{requestId:stale.requestId})).state,'invalid');
  await db.transaction(tx=>tx.query("UPDATE pay_qr SET recorded_at=clock_timestamp()-interval '40 seconds' WHERE channel=$1",[ctx.channel]));
  await syncPayments(testOnly);
  assert.deepEqual(cancels,[lost.orderCode,stale.orderCode]);
  assert.equal(sentWithTransaction,false);
  env.PAYOS_ENABLED='0';env.PAYOS_RECONCILE='1';paid=true;
  assert.equal(paymentStatus(testOnly).issuing,false);
  assert.equal(paymentStatus(testOnly).receiving,true);
  await assert.rejects(run('qr',data),{code:'QR'});
  await syncPayments(testOnly);
  assert.equal((await a.detail()).payments.length,0);
  const waiting=await guestPayment(testOnly,{token:issued.shareUrl.split('#pay=')[1]});
  assert.deepEqual([waiting.state,waiting.checkout,waiting.image],['review',null,null]);
  assert.ok((await run('snapshot')).reviews.some(r=>r.detail.missing));
  await Promise.all([run('reconcile',{requestId:issued.requestId}),run('reconcile',{requestId:issued.requestId})]);
  assert.equal((await a.detail()).payments.length,1);
  assert.equal((await a.detail()).net,240000);
  assert.equal((await run('qrView',{requestId:issued.requestId})).state,'paid');
  assert.equal((await run('reconcile',{requestId:stale.requestId})).state,'review');
  assert.equal((await b.detail()).payments.length,1);
  env.PAYOS_RECONCILE='0';
  assert.equal(paymentStatus(testOnly).provider,'off');
  assert.equal((await syncPayments(testOnly)).checked,0);
});

test('GD4 • 07 • xác nhận tay đồng thời với webhook và gửi lại không ghi trùng',async()=>{
  const {run,order}=await shop(),a=await order();
  const {requestId}=await a.qr(),reference=uuid();
  const results=await Promise.allSettled([a.manual(240000,reference),run('simulate',{requestId,reference})]);
  assert.ok(results.some(r=>r.status==='fulfilled'));
  await run('simulate',{requestId,reference});
  const final=await a.detail();
  assert.equal(final.payments.length,1);
  assert.equal(final.net,240000);
});

test('GD4 • chặn nhập tay lại mã payOS ở đơn khác dù đã đổi tên quỹ nhận',async()=>{
  const {run,order}=await shop(),a=await order(),b=await order();
  const {requestId}=await a.qr(),reference='BANK-'+uuid();
  assert.equal((await run('simulate',{requestId,reference})).state,'applied');
  await assert.rejects(b.act('receive',{method:'bank',amount:240000,account:'Quỹ khác',
    verified:true,occurredAt:now(),reference:reference.toLowerCase()}),{code:'TRANSFER'});
  assert.equal((await b.detail()).net,0);
});

test('GD4 • rà soát phát hiện dòng sai mốc, không sửa chứng từ cũ',async()=>{
  const {ctx,run,order}=await shop(),o=await order();
  await o.ship();
  const reference='KIEM-'+uuid(),requestId=uuid();
  const rollback=new Error('Kết thúc ca với dữ liệu sai mốc chưa commit.');
  await assert.rejects(db.transaction(async tx=>{
    await tx.query(`INSERT INTO pay_settlements(channel,request_id,reference,account,occurred_at,actor,fingerprint,net)
      VALUES($1,$2,$3,'Thử',clock_timestamp(),'Dữ liệu giả','audit',120000)`,[ctx.channel,requestId,reference]);
    await tx.query('INSERT INTO pay_allocations VALUES($1,$2,$3,120000,0)',[ctx.channel,requestId,o.orderId]);
    const audit=()=>pay({...ctx,db:{transaction:fn=>fn(tx)}},'codAudit');
    const rows=await audit();
    assert.equal(rows.length,1);
    assert.equal(rows[0].reference,reference);
    assert.equal(String(rows[0].excess),'120000');
    assert.deepEqual(await audit(),rows);
    throw rollback;
  }),e=>e===rollback);
  assert.deepEqual(await run('codAudit'),[]);
});

test('GD4 QR • webhook sau nhập tay khớp biên nhận, khách thấy đã nhận tiền và không thu lần hai',async()=>{
  const {ctx,run,order}=await shop(),o=await order();
  ctx.shopUrl='http://localhost:3023/shop/';
  await o.manual(50000);
  const qr=await o.qr(),token=qr.shareUrl.split('#pay=')[1];
  const guest={...ctx,role:'guest'};
  const amount=190000,reference='CK GD4 19';
  assert.equal(qr.amount,amount);
  await run('manual',{orderId:o.orderId,amount,reference,account:'Ngân hàng mô phỏng',
    occurredAt:now(),verified:true,version:(await o.detail()).version});
  assert.equal((await guestPayment(guest,{token})).image,null);
  const payload={requestId:qr.requestId,reference:'ckgd419'};
  const before=await o.detail();
  assert.equal(before.due,0);
  const result=await run('simulate',payload);
  assert.equal(result.state,'duplicate');
  assert.equal((await run('simulate',payload)).replayed,true);
  const info=await guestPayment(guest,{token});
  assert.equal(info.state,'paid');
  assert.equal(info.image,null);
  assert.equal(info.checkout,null);
  assert.equal((await run('qrView',{requestId:qr.requestId})).state,'paid');
  assert.equal((await run('reconcile',{requestId:qr.requestId})).state,'paid');
  assert.equal((await run('snapshot')).requests[0].state,'paid');
  const after=await o.detail();
  assert.deepEqual(after.payments,before.payments);
  assert.equal(after.version,before.version);
  assert.equal(after.net,240000);
});

test('GD4 QR • tra lại sau khi nhập tay và mất webhook đóng đúng cảnh báo thiếu biên nhận',async()=>{
  const {ctx,run,order}=await shop(),o=await order();
  ctx.shopUrl='http://localhost:3023/shop/';
  const qr=await o.qr(),id=qr.requestId,reference='GD4-CK-240';
  await run('simulate',{requestId:id,reference,kind:'missing'});
  await run('manual',{orderId:o.orderId,amount:240000,reference,account:'Ngân hàng mô phỏng',
    occurredAt:now(),verified:true,version:(await o.detail()).version});
  await Promise.all([run('reconcile',{requestId:id}),run('reconcile',{requestId:id})]);
  const snapshot=await run('snapshot');
  assert.equal(snapshot.requests[0].state,'paid');
  assert.equal(snapshot.reviews.filter(r=>r.detail.missing && r.state==='review').length,0);
  assert.equal((await o.detail()).payments.length,1);
});

test('GD4 QR • khác tài khoản, đơn đã sửa hoặc mã hết hạn không tự khớp biên nhận tay',async()=>{
  const {run,order}=await shop();
  for(const kind of ['account','changed','expired']) {
    const o=await order(),qr=await o.qr(),reference=uuid();
    if(kind==='expired')await db.transaction(tx=>tx.query(
      "UPDATE pay_qr SET expires_at=now()-interval '1 minute' WHERE request_id=$1",[qr.requestId]));
    if(kind==='changed')await o.act('edit',{lines:[{position:1,sku:'A01',price:120000,quantity:3}],reason:'Thêm món'});
    await run('manual',{orderId:o.orderId,amount:240000,reference,
      account:kind==='account'?'Quỹ khác':'Ngân hàng mô phỏng',occurredAt:now(),verified:true,version:(await o.detail()).version});
    await run('simulate',{requestId:qr.requestId,reference});
    const status=await run('qrView',{requestId:qr.requestId});
    assert.notEqual(status.state,'paid');
    assert.equal(status.image,null);
    assert.equal((await o.detail()).payments.length,1);
  }
});

test('GD4 QR • nhận đủ 240.000đ, chỉ đóng cảnh báo thiếu webhook khớp mã chuẩn hóa',async()=>{
  const {run,order}=await shop(),a=await order(),b=await order();
  const {requestId}=await a.qr(),other=await b.qr();
  const reference='CK 240 01';
  await run('simulate',{requestId,kind:'missing',reference});
  await run('simulate',{requestId:other.requestId,kind:'missing',reference});
  await run('simulate',{requestId,kind:'amount',reference});
  await run('manual',{orderId:a.orderId,amount:240000,reference,account:'Ngân hàng mô phỏng',
    occurredAt:now(),verified:true,version:(await a.detail()).version});
  const before=await a.detail();
  const payload={requestId,reference:'ck24001'};
  const replies=await Promise.all([run('simulate',payload),run('simulate',payload)]);
  assert.ok(replies.every(r=>r.state==='duplicate'));
  assert.equal(replies.filter(r=>r.replayed).length,1);
  assert.equal((await run('qrView',{requestId})).state,'paid');
  const {reviews}=await run('snapshot');
  const closed=reviews.filter(r=>r.state==='resolved');
  assert.equal(closed.length,1);
  assert.equal(closed[0].orderId,a.orderId);
  assert.equal(closed[0].detail.missing,true);
  assert.ok(reviews.some(r=>r.orderId===b.orderId && r.detail.missing && r.state==='review'));
  assert.ok(reviews.some(r=>r.orderId===a.orderId && Number(r.amount)===240001 && r.state==='review'));
  assert.equal((await a.detail()).version,before.version);
  assert.deepEqual((await a.detail()).payments,before.payments);
  assert.equal(before.net,240000);
  assert.equal(before.payments.length,1);
});

test('GD4 QR • khác đơn, sai số tiền, cũ hơn QR, hủy hoặc hoàn đều giữ cảnh báo để đối chiếu',async()=>{
  const {run,order}=await shop();
  for(const kind of ['different-order','amount','earlier','cancel','refund']){
    const a=await order(),target=kind==='different-order'?await order():a;
    const {requestId}=await a.qr(),reference=uuid(),account='Ngân hàng mô phỏng';
    await run('simulate',{requestId,kind:'missing',reference});
    await run('manual',{orderId:target.orderId,amount:kind==='amount'?239999:240000,reference,account,
      occurredAt:kind==='earlier'?new Date(Date.now()-60000).toISOString():now(),
      verified:true,version:(await target.detail()).version});
    if(kind==='cancel'||kind==='refund')await a.act('cancel',{verified:true,reason:'Hủy theo yêu cầu'});
    if(kind==='refund')await a.act('refund',{receiptId:(await a.detail()).payments[0].id,amount:240000,verified:true,
      reference:uuid(),account,method:'bank',occurredAt:now(),reason:'Hoàn đủ cho khách'});
    const before=await a.detail();
    await run('reconcile',{requestId});
    await run('simulate',{requestId,reference});
    const check=await run('qrView',{requestId});
    assert.notEqual(check.state,'paid',kind);
    assert.equal(check.image,null,kind);
    assert.equal(check.checkout,null,kind);
    assert.ok((await run('snapshot')).reviews.some(r=>r.orderId===a.orderId && r.detail.missing && r.state==='review'),kind);
    const after=await a.detail();
    assert.deepEqual(after.payments,before.payments,kind);
    assert.equal(after.version,before.version,kind);
  }
});
