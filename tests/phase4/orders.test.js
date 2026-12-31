import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {mkdir} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {executablePath,testSource} from '../fixture.js';
import {testDatabase} from '../engine.js';
import {createStore,postgresDatabase} from '../../lib/orders/database.js';
import {accounts,localOwner} from '../../lib/operations/accounts.js';
import {createPhaseServer} from '../../lib/phase3/server.js';
import {context} from '../../lib/phase3/context.js';
import {orders} from '../../lib/phase3/orders.js';
import {opening} from '../../lib/phase3/demo.js';
import {web,checkout} from '../../lib/web/service.js';
import {pay} from '../../lib/pay/service.js';
import {finance} from '../../lib/finance/service.js';
import {createSimulator} from '../../lib/print/simulator.js';
import {analyze,quickLines} from '../../public/groups.js';

let db,peer;
const pg=process.env.ORDER_PG_TEST==='1';
before(async()=>{
  db=pg?postgresDatabase('test'):await testDatabase();
  peer=pg?postgresDatabase('test'):db;
  if(pg)for(const connection of [db,peer])assert.equal((await connection.check()).schema,'shop_tests');
  else db.target='test';
});
after(async()=>{if(pg)await peer.close();await db.close();});
const list=[
  {code:'A01',name:'Bộ Gấu',color:'Hồng',size:'90',sku:'A01-H-90',price:120000},
  {code:'N01',name:'Nón Mây',color:'Kem',size:'',sku:'N01',price:35000}
];
const lines=list.map(({sku,price})=>({sku,quantity:1,price}));
const contact={recipient:'Người thử',phone:'0900000012',address:'Địa chỉ thử nghiệm',note:'Không in ghi chú'};
const action=(op,data)=>({id:uuid(),op,data});
async function configure(store,channel) {
  const {printing}=store;
  const step=(op,action)=>printing.request({channel},{op,action});
  const target={deviceId:'simulator',paper:58};
  const {id}=await step('printerTest',{...target,id:uuid()});
  await printing.tick([channel]);
  await step('printerSave',{...target,testId:id,enabled:true,verified:true,revision:0});
}
async function setup(qty=2,acceptance=false) {
  const channel='gd4_'+uuid().slice(0,8),room={channel,roomId:'4444'};
  // Tuyến HTTP nghiệm thu chạy trên nguồn giả riêng đã xác minh phía trên.
  const raw=acceptance?{target:'acceptance',transaction:db.transaction.bind(db)}:db;
  const printer=createSimulator(),options={operations:true,printer};
  const store=createStore(raw,options),other=createStore(peer,options);
  const owner=(role='owner',alternate=false)=>context(alternate?peer:raw,channel,{role,actor:'Người thử',store:alternate?other:store});
  const detail=(id,role='owner')=>orders(owner(role),'detail',{id});
  const webOrder=(source='web',items=lines)=>checkout(owner(),source,{requestId:uuid(),contact,lines:items});
  const write=async(id,op,action,role='owner')=>{
    const {version,draftVersion}=await detail(id);
    return orders(owner(role),role==='owner'?'write':'staff',{id,version,draftVersion,op,action});
  };
  const jobs=()=>raw.transaction(async tx=>(await tx.query(
    "SELECT order_id,state,error_code FROM print_jobs WHERE channel=$1 AND origin='auto' ORDER BY created_at",[channel])).rows,true);
  for(const product of list)await store.write(room,action('catalog',{...product,active:true,aliases:[]}));
  const {stamp,version}=await store.stockView(channel);
  await store.stockWrite(channel,action('open',{stamp,version,minutes:30,startedAt:new Date(Date.now()-60000).toISOString(),
    orders:[],external:[],debts:[],lines:list.map(({sku},i)=>({sku,good:qty,cost:i?20000:60000}))}));
  const first={...opening,cash:10000000-qty*80000};
  const preview=await finance(owner(),'preview',first);
  await finance(owner(),'open',{...first,stamp:preview.stamp,verified:true});
  const publish=(version=0,enabled=true,price=null)=>web(owner(),'save',{name:'Cửa hàng thử',version,enabled,
    products:list.map(({code,sku})=>({code,variants:[{sku,price,enabled:true}]}))});
  await publish();
  await configure(store,channel);
  return {raw,room,channel,printer,store,other,owner,detail,webOrder,jobs,write,publish};
}

test('GĐ4 02 • nhân viên chốt một lần, giữ hai SKU, tờ giao 58 mm, soạn rồi nhận COD',async()=>{
  const a=await setup();
  const {orderId:id}=await a.webOrder();
  const staff=()=>a.owner('staff');
  const first=await orders(staff(),'shift');
  assert.deepEqual(first.counts,{waiting:1,deposit:0,packing:0,ready:0,review:0});
  assert.deepEqual(first.pending.map(o=>o.id),[id]);
  assert.equal(first.low.length,2);
  const list=await orders(staff(),'list');
  assert.deepEqual(list[0].goods.map(i=>i.sku),lines.map(i=>i.sku));
  assert.doesNotMatch(JSON.stringify([first,list,await a.detail(id,'staff')]),/cost|stockVersion|cash|asset|actor|reference|payable|ledger|good_value|settled/i);
  const confirm={id,version:1,draftVersion:0,op:'confirm',action:{verified:true,printerRevision:1}};
  for(const op of ['receive','ship','deliver','cancel','edit'])await assert.rejects(orders(staff(),'staff',{...confirm,op}),{code:'DENIED'});
  await assert.rejects(orders(staff(),'staff',{...confirm,action:{verified:true,price:1}}),{code:'DENIED'});
  const ctx=staff();
  const result=await orders(ctx,'staff',confirm);
  assert.deepEqual(await orders(ctx,'staff',confirm),result);
  await assert.rejects(orders(a.owner(),'write',confirm),{code:'STALE'});
  const packing=await orders(staff(),'shift');
  assert.equal(packing.counts.packing,1);
  assert.equal(packing.pending.length,0);
  assert.deepEqual(packing.recent.packing.map(o=>o.id),[id]);
  assert.deepEqual(Object.keys(packing.recent.packing[0]).sort(),['at','id','items','number','recipient','source']);
  await a.write(id,'stage',{stage:'packing'},'staff');
  await a.write(id,'stage',{stage:'ready'},'staff');
  await a.store.printing.tick([a.channel]);
  const ready=await orders(staff(),'shift');
  assert.equal(ready.counts.ready,1);
  assert.equal(ready.recent.packing.length,0);
  assert.deepEqual(ready.recent.ready.map(o=>o.id),[id]);
  assert.equal(a.printer.calls.length,2); // in thử + một bill duy nhất
  const {rows,paper}=a.printer.calls[1];
  assert.equal(paper,58);
  const bill=JSON.stringify(rows);
  assert.match(bill,/Người thử.*0900000012.*Địa chỉ thử nghiệm.*Hồng.*90.*Nón Mây.*155\.000đ.*0đ.*155\.000đ/);
  assert.doesNotMatch(bill,/Không in ghi chú|60000|20000/);
  const o=await a.detail(id);
  assert.equal(o.stock.holds.length,2);
  await pay(a.owner(),'shipment',{orderId:id,carrier:'Hãng thử',tracking:'VC-01',amount:155000});
  const transport={verified:true,source:'VC-01',version:o.stock.version,shipmentVersion:1};
  await assert.rejects(a.write(id,'ship',{...transport,shipmentVersion:2}),{code:'STALE'});
  await a.write(id,'ship',transport);
  await a.write(id,'deliver',{...transport,source:'VC-01-G',version:(await a.detail(id)).stock.version});
  await pay(a.owner(),'settle',{occurredAt:new Date().toISOString(),reference:'NHAN-01',account:'Ngân hàng',
    items:[{orderId:id,amount:155000,fee:5000}],net:150000});
  assert.equal((await finance(a.owner(),'snapshot')).totals.profit,'70000');
  assert.equal((await a.detail(id)).due,0);
  assert.equal(await a.other.printing.tick([a.channel]),false);
  assert.equal((await a.jobs()).length,1);
  assert.deepEqual(await a.store.stockCheck(a.channel),[]);
});

test('GĐ4 03 • LIVE nhiều món và web tranh SKU cuối. Bên thiếu không giữ món khác, không có bill',async()=>{
  const a=await setup(1);
  const w=await a.webOrder('web',[lines[0]]);
  const {room}=a;
  const chat={key:'m:1',roomId:room.roomId,userId:'11',messageId:'1',comment:'A01 hồng 90 + N01',receivedAt:new Date().toISOString()};
  const hint=analyze(chat.comment,await a.store.open(room));
  assert.ok(hint.group && hint.quick);
  await a.store.write(room,action('save',{key:chat.key,lines:quickLines(hint)}),chat);
  await orders(a.owner(),'write',{roomId:room.roomId,customer:'u:11',op:'contact',version:0,draftVersion:1,action:contact});
  const live=await a.store.managedDetail(room,'u:11');
  assert.equal(live.items,2);
  const requests=[w.orderId,live.id].map((id,i)=>({id,version:1,draftVersion:i,op:'confirm',action:{verified:true}}));
  const callers=[a.owner(),a.owner('owner',true)];
  const run=i=>orders(callers[i],'write',requests[i]);
  const results=await Promise.allSettled([run(0),run(1)]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  const winner=results.findIndex(r=>r.status==='fulfilled'),loser=1-winner;
  assert.equal(results[loser].reason.code,'SHORT');
  assert.match(results[loser].reason.message,/A01-H-90.*thiếu 1/);
  assert.deepEqual(await run(winner),results[winner].value);
  assert.equal((await a.detail(requests[loser].id)).status,'draft');
  const stock=await a.store.stockView(a.channel);
  assert.equal(stock.catalog.find(r=>r.sku===lines[0].sku).available,0);
  assert.equal(stock.catalog.find(r=>r.sku==='N01').held,winner);
  assert.deepEqual((await a.jobs()).map(r=>r.order_id),[requests[winner].id]);
  assert.deepEqual(await a.store.stockCheck(a.channel),[]);
});

test('GĐ4 • đổi giá sau khi đặt phải đối chiếu, tắt web vẫn nhận Zalo',async()=>{
  const a=await setup();
  const {orderId}=await a.webOrder();
  await a.publish(1,true,145000);
  await assert.rejects(a.write(orderId,'confirm',{verified:true}),{code:'PRICE'});
  assert.equal((await a.detail(orderId)).status,'draft');
  assert.deepEqual(await a.jobs(),[]);
  await a.publish(2,false);
  assert.equal((await orders(a.owner(),'shift')).connections.web,false);
  await assert.rejects(a.webOrder(),{code:'WEB_CLOSED'});
  const {orderId:id}=await a.webOrder('zalo');
  await a.write(id,'confirm',{verified:true});
  assert.equal((await a.detail(id)).stock.state,'held');
  assert.equal((await a.jobs()).length,1);
  await a.publish(3,true);
  assert.equal((await orders(a.owner(),'shift')).connections.web,true);
  assert.equal((await orders({...a.owner(),env:{SHOP_WEB_ENABLED:'0'}},'shift')).connections.web,false);
});

test('GĐ4 09 • chế độ in đã đổi, hủy đang chờ, mở lại sau mất phản hồi không in thêm',async()=>{
  const a=await setup(3);
  const {orderId:id}=await a.webOrder();
  await a.write(id,'confirm',{verified:true});
  const o=await a.detail(id);
  await a.store.manage({channel:a.channel,roomId:'web'},{...action('cancel',{verified:true,reason:'Thử hủy'}),customer:o.customer,
    version:o.version,draftVersion:o.draftVersion});
  await a.other.printing.tick([a.channel]);
  assert.equal((await a.jobs())[0].error_code,'CANCELLED');
  const z=await a.webOrder('zalo');
  await a.write(z.orderId,'confirm',{verified:true});
  a.printer.results.push(new Error('Mất phản hồi'));
  await a.store.printing.tick([a.channel]);
  assert.equal((await a.jobs())[1].state,'unknown');
  const shift=await orders(a.owner(),'shift');
  assert.deepEqual(shift.print.map(p=>p.id),[z.orderId]);
  await a.other.printing.tick([a.channel]);
  assert.equal(a.printer.calls.length,2);
  const next=await a.webOrder();
  await a.other.printing.request({channel:a.channel},{op:'printerPause',action:{revision:1}});
  await assert.rejects(a.write(next.orderId,'confirm',{verified:true,printerRevision:1}),{code:'PRINTER_CHANGED'});
  assert.equal((await a.detail(next.orderId)).status,'draft');
  await a.write(next.orderId,'confirm',{verified:true,printerRevision:2});
  assert.equal((await a.jobs()).length,2);
});

test('GĐ4 02 • Chrome đăng nhập, đầu ca và tìm SKU khi đang nhận đơn, giữ liên hệ, xác nhận không hộp thoại, LIVE',
  {timeout:120000,skip:!executablePath&&'Cần Edge hoặc Chrome'},async t=>{
  const a=await setup(3,true);
  const password=uuid();
  await localOwner(a.raw,a.channel,'owner',password);
  const {connections,createConnection}=testSource();
  const server=createPhaseServer({db:a.raw,shop:a.channel,createConnection,printOptions:{printer:a.printer}});
  const {url}=await server.listen(0,0);
  t.after(()=>server.close());
  const browser=await chromium.launch({executablePath,headless:true});
  t.after(()=>browser.close());
  const p=await browser.newPage({locale:'vi-VN',viewport:{width:1366,height:840}});
  const errors=[];
  p.setDefaultTimeout(16000);
  p.on('pageerror',e=>errors.push(e.message));
  p.on('dialog',d=>{errors.push(d.type());d.dismiss();});
  const click=name=>p.getByRole('button',{name,exact:true}).click();
  const snap=async name=>{
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),name);
    if(process.env.GD4_SHOTS==='1'){
      await mkdir('test-results/gd4',{recursive:true});
      await p.screenshot({path:'test-results/gd4/'+name+'-'+p.viewportSize().width+'.png',
        fullPage:true,animations:'disabled',mask:[p.locator('.ds-page input[name=phone]')],maskColor:'#dce7e7'});
    }
  };
  await p.goto(url);
  await p.fill('[name=username]','owner');
  await p.fill('[name=password]',password);
  await click('Đăng nhập');
  await p.locator('.shift-work').getByText(/Đã xử lý hết/).waitFor();
  const w=await a.webOrder();
  await p.locator('.shift-work').getByText(w.code).waitFor();
  await snap('dau-ca');
  await p.setViewportSize({width:375,height:812});
  await snap('dau-ca');
  await p.locator('[data-filter=draft]').click();
  await p.locator('.shift-work [data-target=orders]').click();
  await p.locator('[name=text]').fill('a01-h');
  await p.locator('.ds-open').waitFor();
  const z=await a.webOrder('zalo');
  await p.locator('.ds-open').nth(1).waitFor();
  assert.equal(await p.locator('[name=text]').inputValue(),'a01-h');
  await snap('don');
  await click('Mở '+z.code);
  await p.locator('.ds-edit-contact summary').click();
  await p.fill('.ds-staff [name=address]','Nội dung đang nhập');
  await click('Danh sách');
  await click('Mở '+z.code);
  assert.equal(await p.locator('.ds-staff [name=address]').inputValue(),'Nội dung đang nhập');
  await click('Lưu liên hệ');
  await p.getByText('Đã lưu liên hệ.').waitFor();
  await click('Xác nhận đơn');
  await p.getByText('Đã xác nhận đơn và giữ hàng.').waitFor();
  await p.locator('.ds-order-print').filter({hasText:'Đã mô phỏng'}).waitFor();
  await click('Bắt đầu soạn');
  await click('Sẵn sàng giao');
  await p.locator('.ds-tag').filter({hasText:'Sẵn sàng giao'}).waitFor();
  assert.equal((await a.jobs()).length,1);
  await p.goto(url+'/live?show=live');
  await p.getByText('Nghiệm thu · Dữ liệu giả').waitFor();
  await click('Kết nối');
  await p.locator('#live-status').filter({hasText:'Đang kết nối LIVE'}).waitFor();
  for(let n=0;n<100&&!connections.length;n++)await new Promise(resolve=>setTimeout(resolve,30));
  assert.ok(connections.length);
  connections[0].ready('4444',{data:{owner:{id_str:'11',display_id:a.channel}}});
  await p.waitForSelector('body.selling');
  connections[0].chat('1','A01 hồng 90 + N01',{id:'11',nickname:'Khách thử'},'4444');
  await click('Tạo đơn nháp');
  await p.locator('#items').filter({hasText:'2'}).waitFor();
  await snap('live');
  assert.deepEqual(errors,[]);
});

test('GD4 QR • Chrome 375 px, tra đơn và QR riêng đang mở cùng cập nhật sau đối chiếu, không thu hay in thêm',
  {timeout:90000,skip:!executablePath&&'Cần Edge hoặc Chrome'},async t=>{
  const a=await setup(3,true);
  const password=uuid();
  await localOwner(a.raw,a.channel,'owner',password);
  const {orderId,token}=await a.webOrder('web',[{...lines[0],quantity:2}]);
  await a.write(orderId,'confirm',{verified:true});
  await a.store.printing.tick([a.channel]);
  const {createConnection}=testSource();
  const server=createPhaseServer({db:a.raw,shop:a.channel,createConnection,printOptions:{printer:a.printer}});
  const {url,shopUrl}=await server.listen(0,0);
  const browser=await chromium.launch({executablePath,headless:true});
  t.after(async()=>{await browser.close();await server.close();});
  const run=(op,data)=>pay(server.ownerContext(),op,data);
  const version=async()=>(await a.detail(orderId)).version;
  const qr=await run('qr',{orderId,version:await version()});
  assert.equal(qr.amount,240000);
  const {requestId}=qr,reference='THU 240';
  const click=(p,name)=>p.getByRole('button',{name,exact:true}).click();
  const desk=await browser.newPage({locale:'vi-VN',viewport:{width:1366,height:840}});
  desk.setDefaultTimeout(15000);
  await desk.goto(url+'/#pay?tab=qr&orderId='+orderId);
  await desk.getByLabel('Tên đăng nhập').fill('owner');
  await desk.getByLabel('Mật khẩu').fill(password);
  await click(desk,'Đăng nhập');
  await desk.getByText(/240.000đ · Chờ thanh toán/).waitFor();
  const tabs=[];
  for(const link of [shopUrl+'/shop/#'+token,qr.shareUrl]){
    const p=await browser.newPage({locale:'vi-VN',viewport:{width:375,height:812},isMobile:true,hasTouch:true});
    p.setDefaultTimeout(12000);
    await p.clock.install();
    await p.goto(link);
    await p.getByAltText('Mã QR mô phỏng').waitFor();
    tabs.push({p,link});
  }
  await run('simulate',{requestId,reference,kind:'missing'});
  await run('manual',{orderId,amount:240000,account:'Ngân hàng mô phỏng',reference:'thu240',
    occurredAt:new Date().toISOString(),verified:true,version:await version()});
  await click(desk,'Làm mới');
  await desk.getByText(/1 cần kiểm tra/).waitFor();
  for(const {p} of tabs){
    await click(p,'Xem trạng thái');
    await p.getByText(/Yêu cầu thanh toán hết hiệu lực/).waitFor();
    assert.equal(await p.locator('.payment-box img,.payment-box button').count(),0);
  }
  const state=async()=>{
    const order=await a.detail(orderId);
    const {payments,version,stock,net,due}=order;
    const totals=(await finance(a.owner(),'snapshot')).totals;
    return {payments,version,stock,net,due,totals,jobs:await a.jobs(),prints:a.printer.calls.length};
  };
  const before=await state();
  assert.equal(before.net,240000);
  assert.equal(before.due,0);
  assert.equal(before.payments.length,1);
  assert.equal(before.jobs.length,1);
  assert.equal(before.prints,2); // In thử cấu hình và một bill tự động.
  await Promise.all([run('reconcile',{requestId}),run('reconcile',{requestId})]);
  await run('simulate',{requestId,reference});
  assert.deepEqual(await state(),before);
  for(const [index,{p,link}] of tabs.entries()){
    const paid=async()=>{
      await p.getByText('Shop đã nhận tiền. Cảm ơn bạn!').waitFor({timeout:6000});
      assert.equal(await p.locator('.payment-box img,.payment-box button,.payment-box a').count(),0);
      assert.equal(await p.getByText('Số tiền còn phải trả').count(),0);
      assert.equal(await p.getByText(/hết hiệu lực/i).count(),0);
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth && document.querySelector('dialog').scrollWidth<=innerWidth));
    };
    await p.clock.fastForward(16000);
    await paid();
    await p.goto('about:blank');
    await p.goto(link);
    await paid();
    if(process.env.GD4_SHOTS==='1'){
      await mkdir('test-results/gd4',{recursive:true});
      await p.screenshot({path:'test-results/gd4/qr-fix-'+(index?'link':'order')+'-375.png',animations:'disabled',
        mask:[p.locator('#order-token:visible')],maskColor:'#203657'});
    }
  }
  await click(desk,'Xem yêu cầu');
  await desk.locator('.py-qr').getByText(/Đã nhận · Hạn/).waitFor();
  assert.equal(await desk.locator('.py-qr img,[name=share],.py-qr a').count(),0);
  assert.match(await desk.locator('.py-head').innerText(),/0 cần kiểm tra/);
  assert.match(await desk.locator('.py-record').innerText(),/Đã nhận/);
  await click(desk,'Cần đối chiếu');
  assert.equal(await desk.locator('form[data-form=resolve]').count(),0);
  await desk.getByText(/Đã kiểm tra .*Đã nhận biên nhận/).waitFor();
  assert.deepEqual(await state(),before);
});

test('Menu quản lý • Kho, máy in và xử lý đơn nằm trong trang, chỉ vào LIVE khi chọn TikTok LIVE',
  {timeout:90000,skip:!executablePath&&'Cần Chrome hoặc Edge'},async t=>{
  const a=await setup(2,true),password=uuid();
  await localOwner(a.raw,a.channel,'owner',password);
  const {orderId}=await a.webOrder();
  const {connections,createConnection}=testSource();
  const server=createPhaseServer({db:a.raw,shop:a.channel,createConnection,printOptions:{printer:a.printer},
    diagnostics:async()=>({shop:a.channel,items:[]})});
  const {url}=await server.listen(0,0);
  const browser=await chromium.launch({executablePath,headless:true});
  const errors=[];
  t.after(async()=>{await browser.close();await server.close();assert.deepEqual(errors,[]);});
  const p=await browser.newPage({locale:'vi-VN',viewport:{width:1366,height:850}});
  p.setDefaultTimeout(8000);
  p.on('pageerror',e=>errors.push(e.message));
  await p.goto(url+'/#orders');
  await p.fill('[name=username]','owner');
  await p.fill('[name=password]',password);
  await p.getByRole('button',{name:'Đăng nhập'}).click();
  await p.waitForSelector('.ds-open');
  const menu=async name=>{
    if(await p.isVisible('#hamburger'))await p.click('#hamburger');
    const section={printer:'settings',operations:'settings',live:'sales'}[name]||name;
    await p.click('#menu [data-view='+section+']');
    if(name==='live')await p.click('[data-live]');
    else if(name!==section){
      await p.waitForFunction(()=>location.hash==='#stock'||document.querySelector('.ds-settings'));
      if(await p.isVisible('.ds-settings'))await p.click('[data-target='+name+']');
    }
  };
  const check=async view=>{
    assert.equal(new URL(p.url()).pathname,'/');
    assert.deepEqual(await p.locator('#menu button').evaluateAll(list=>list.map(b=>b.dataset.view)),
      ['shift','sales','orders','stock','web','finance','settings']);
    assert.equal(await p.locator('#menu button.active').getAttribute('data-view'),view==='printer'?'settings':view);
    assert.equal(await p.locator(':modal').count(),0);
    assert.ok(await p.isVisible(p.viewportSize().width>990?'#side':'#hamburger'));
    assert.ok(await p.evaluate(()=>[document.documentElement,...document.querySelectorAll('#manage-body,#stock-body')].every(e=>e.scrollWidth<=e.clientWidth+1)));
    if(process.env.DESK_SHOTS==='1'){
      await mkdir('test-results/desk',{recursive:true});
      await p.screenshot({path:'test-results/desk/'+view+'-'+p.viewportSize().width+'.png'});
    }
  };
  for(const width of [1366,375]){
    await p.setViewportSize({width,height:width===375?812:850});
    await menu('stock');
    await p.locator('#stock-search').waitFor();
    await check('stock');
    await p.locator('#stock-new-sku').click();
    await p.locator('#stock-body input[name=sku]').fill('TEST-123');
    p.once('dialog',d=>d.dismiss());
    await menu('printer');
    await p.waitForURL('**/#stock');
    assert.equal(await p.inputValue('#stock-body input[name=sku]'),'TEST-123');
    p.once('dialog',d=>d.accept());
    await menu('printer');
    await p.locator('#printer-device').waitFor();
    await check('printer');
    await p.reload();
    await p.locator('#printer-device').waitFor();
    await check('printer');
    await menu('orders');
    await p.locator('.ds-open').first().click();
    await p.click('[data-live]');
    await p.locator('#management .order-intro').waitFor();
    await check('orders');
    await p.click('#printer-open');
    await p.locator('#printer-device').waitFor();
    await check('printer');
    await p.goBack();
    await p.locator('#management .order-intro').waitFor();
    await p.click('#manage-close');
    await p.locator('[data-live]').waitFor();
    assert.equal(new URL(p.url()).hash,'#order?id='+orderId);
  }
  await menu('operations');
  await p.getByRole('button',{name:'Kiểm tra máy in',exact:true}).click();
  await p.locator('#printer-device').waitFor();
  await check('printer');
  await menu('shift');
  await p.click('[data-filter=low]');
  await p.click('[data-target=stock]');
  await p.locator('#stock-search').waitFor();
  await check('stock');
  assert.equal(await p.locator('.ds-brand').innerText(),'Tiem Sua Kid');
  assert.match(await p.title(),/Tiem Sua Kid/);
  assert.equal(connections.length,0);
  await menu('live');
  await p.waitForSelector('#stock-open');
  assert.equal(new URL(p.url()).pathname,'/live');
  await p.click('#stock-open');
  await p.locator('#stock-desk:modal #stock-search').waitFor();
  await p.click('#stock-close');
  await p.click('#manage-open');
  await p.locator('#management:modal #printer-open').click();
  await p.locator('#printer-device').waitFor();
  await p.click('#manage-close');
  await p.locator('.desk-return').click();
  await p.locator('.ds-open').waitFor();
  assert.equal(connections.length,0);
  assert.equal(a.printer.calls.length,1);
  assert.equal((await a.jobs()).length,0);
  assert.equal((await a.detail(orderId)).status,'draft');
});

test('Menu quản lý • kho chưa khởi tạo, nhập đầu kỳ trong trang, lưu nháp và mở lại, chặn nhân viên',
  {timeout:60000,skip:!executablePath&&'Cần Chrome hoặc Edge'},async t=>{
  const raw={target:'acceptance',transaction:db.transaction.bind(db)},channel='ds_'+uuid().slice(0,8);
  const password=uuid();
  await localOwner(raw,channel,'owner',password);
  const {connections,createConnection}=testSource();
  const printer=createSimulator();
  const server=createPhaseServer({db:raw,shop:channel,createConnection,printOptions:{printer}});
  const {url}=await server.listen(0,0);
  const browser=await chromium.launch({executablePath,headless:true});
  const errors=[];
  t.after(async()=>{await browser.close();await server.close();assert.deepEqual(errors,[]);});
  const p=await browser.newPage({locale:'vi-VN',viewport:{width:1280,height:850}});
  p.on('pageerror',e=>errors.push(e.message));
  p.setDefaultTimeout(9000);
  await p.goto(url+'/#stock');
  await p.locator('.ac-brand').filter({hasText:'Tiem Sua Kid'}).waitFor();
  await p.fill('[name=username]','owner');
  await p.fill('[name=password]',password);
  await p.getByRole('button',{name:'Đăng nhập'}).click();
  await p.locator('[data-page=opening][aria-current=page]').waitFor();
  assert.equal(await p.locator('#stock-status').innerText(),'Chưa khởi tạo kho');
  assert.ok(await p.isVisible('#menu [data-view=stock].active'));
  if(process.env.DESK_SHOTS==='1'){
    await mkdir('test-results/desk',{recursive:true});
    await p.screenshot({path:'test-results/desk/opening.png'});
  }
  await p.click('[data-page=inventory]');
  await p.click('#stock-new-sku');
  for(const [name,value] of Object.entries({code:'A01',sku:'A01-H-90',name:'Bộ Gấu',color:'Hồng',size:'90',price:'120000'})){
    await p.fill('#stock-body input[name='+name+']',value);
  }
  await p.click('#stock-post');
  await p.locator('#stock-search').waitFor();
  await p.click('[data-page=opening]');
  const qty=p.locator('.st-opening-line [name=good]');
  await qty.fill('7');
  await p.fill('.st-opening-line [name=cost]','60000');
  p.once('dialog',d=>d.dismiss());
  await p.click('#menu [data-view=orders]');
  await p.waitForURL('**/#stock');
  assert.equal(await qty.inputValue(),'7');
  await p.click('#stock-save-draft');
  await p.locator('#stock-alert').getByText(/Đã lưu nháp/).waitFor();
  await p.click('#menu [data-view=orders]');
  await p.waitForSelector('.ds-master .ds-filters');
  await p.locator('#ds-empty').getByText(/Chưa có đơn/).waitFor();
  await p.goBack();
  await qty.waitFor();
  assert.equal(await qty.inputValue(),'7');
  assert.equal((await server.store.stockView(channel)).enabled,false);
  assert.equal(connections.length,0);
  assert.equal(printer.calls.length,0);
  await p.click('#leave-device');
  await p.waitForSelector('.ac-login');
  const auth=accounts(raw,channel),staffPassword=uuid();
  const owner=await auth.resolve(await auth.login({username:'owner',password}));
  await auth.manage(owner,'add',{username:'staff',name:'Nhân viên thử',kind:'staff',current:password,password:staffPassword});
  await auth.manage(owner,'logout');
  await p.goto(url+'/#printer');
  await p.fill('[name=username]','staff');
  await p.fill('[name=password]',staffPassword);
  await p.getByRole('button',{name:'Đăng nhập'}).click();
  await p.locator('.shift-work').waitFor();
  for(const view of ['printer','stock','manage']){
    await p.goto(url+'/#'+view);
    await p.locator('.shift-work').waitFor();
    assert.equal(await p.locator('#menu [data-view='+view+'], #stock-desk, #management').count(),0);
  }
});
