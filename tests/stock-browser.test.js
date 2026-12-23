import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright-core';
import {createLiveServer} from '../lib/server.js';
import {createStore,postgresDatabase} from '../lib/orders/database.js';
import {testDatabase,testPractice} from './engine.js';
import {executablePath,testSource} from './fixture.js';

const opts={timeout:120000,skip:!executablePath && 'Cần Chrome hoặc Edge'};
async function visit(t,server,width,close) {
  const url=await server.listen(0);
  const errors=[];
  const browser=await chromium.launch({executablePath,headless:true});
  t.after(async()=>{await browser.close();await server.close();await close();assert.deepEqual(errors,[]);});
  const ctx=await browser.newContext({viewport:{width,height:width===375?812:768}});
  ctx.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
  const page=await ctx.newPage();
  page.setDefaultTimeout(12000);
  page.on('dialog',d=>d.accept());
  await page.goto(url);
  return page;
}
async function layout(p,where) {
  const overflowing=await p.evaluate(()=>[document.documentElement,...document.querySelectorAll('#stock-body,#order-body,#manage-body,.stock-order,.shipment-line')]
    .filter(el=>el.clientWidth && el.scrollWidth>el.clientWidth+1).map(n=>n.id||n.className));
  assert.deepEqual(overflowing,[],where);
  if(process.env.LIVE_TEST_SCREENSHOTS) await p.screenshot({path:'test-results/stock-'+where+'-'+p.viewportSize().width+'.png'});
}
async function openStock(p,skus) {
  await p.click('#stock-open');
  for(const [i,sku] of skus.entries()) {
    const row=p.locator('.st-opening-line[data-sku="'+sku+'"]');
    await row.locator('[name=good]').fill(String(i+1));
    await row.locator('[name=cost]').fill(i===2?'20000':'60000');
  }
  await layout(p,'opening');
  await p.click('#stock-review');
  await p.click('#stock-post');
  await p.waitForSelector('#stock-search');
  await layout(p,'inventory');
  await p.click('#stock-close');
}

for(const width of [375,1366])test('STOCK 11/13/14/19 • Chrome '+width+', đầu kỳ, size, 1.000 tin, xác nhận, bàn giao, nhận hoàn',opts,async t=>{
  const db=process.env.ORDER_PG_TEST==='1'?postgresDatabase('test'):await testDatabase();
  const store=createStore(db);
  const room={channel:'sk'+randomUUID().slice(0,8),roomId:'101'};
  const skus=['A90','A100','N01'];
  for(const sku of skus) {
    const hat=sku==='N01';
    await store.write(room,{op:'catalog',id:randomUUID(),data:{sku,code:hat?'N01':'A01',name:hat?'Nón mây':'Bộ Gấu',
      size:hat?'':sku.slice(1),color:hat?'':'Hồng',price:hat?35000:65000,aliases:[],active:true}});
  }
  const stock=async()=>{
    const {catalog}=await store.stockView(room.channel);
    return skus.map(sku=>catalog.find(v=>v.sku===sku).available);
  };
  const {connections,createConnection}=testSource();
  const server=createLiveServer({store,shop:room.channel,createConnection,ownerId:'55'});
  const p=await visit(t,server,width,()=>db.close());
  const click=name=>p.getByRole('button',{name,exact:true}).click();
  const see=text=>p.locator('#management').getByText(text,{exact:true}).first().waitFor();
  await openStock(p,skus);
  assert.deepEqual(await stock(),[1,2,3]);
  assert.equal(await p.isVisible('#try-stock'),false);
  await p.check('#sale');
  await p.fill('#username',room.channel);
  await p.click('#submit');
  for(let i=0;i<300&&!connections[0];i++)await delay(20);
  const source=connections[0];
  source.ready(room.roomId,{data:{id_str:room.roomId,owner:{id_str:'55',display_id:room.channel}}});
  await p.locator('#order-body .empty-orders').waitFor({state:'attached'});
  const text='A01 x1 + N01 x2';
  source.chat('77',text,{id:'77',displayId:'khachthu',nickname:'Khách thử'},room.roomId);
  await p.locator('#chat-list li').filter({has:p.getByText(text,{exact:true})}).locator('.comment').click();
  assert.deepEqual(await p.locator('.group-line select:visible option').allTextContents(),['Chọn size…','90 · Còn 1','100 · Còn 2']);
  await p.selectOption('.line-sku:visible','A90');
  for(let i=0;i<1000;i++) source.chat(String(9000+i),'Tin '+i,{id:'55',displayId:'mau',nickname:'Mẫu'},room.roomId);
  await p.waitForFunction(()=>document.querySelector('#count').textContent==='1.001' && document.querySelectorAll('#chat-list li').length===500,null,{timeout:35000});
  assert.equal(await p.locator('.line-sku').first().inputValue(),'A90');
  assert.equal(await p.locator('.line-quantity').nth(1).inputValue(),'2');
  await layout(p,'group');
  await p.click('#save-draft');
  await p.locator('#value').filter({hasText:'135.000đ'}).waitFor({state:'attached'});
  assert.deepEqual(await stock(),[1,2,3]);
  if(width===375)await p.click('#close-drawer');
  await p.click('#manage-open');
  await p.locator('.manage-order').first().click();
  await p.fill('#recipient','Khách mẫu');
  await p.fill('#phone','0900000011');
  await p.fill('#address','Địa chỉ thử');
  await click('Lưu thông tin');
  await see('Đã lưu thông tin');
  await click('Xác nhận đơn');
  await see('Đã xác nhận');
  await see('Đang giữ hàng');
  assert.deepEqual(await stock(),[0,2,1]);
  await layout(p,'hold');
  await click('Bắt đầu soạn');
  await click('Sẵn sàng giao');
  const act=async(action,next)=>{
    await p.locator('.ship-'+action).first().click();
    await p.fill('.ship-source',randomUUID());
    if(action==='inspect') await p.fill('.ship-good','1');
    await p.click('.stock-execute');
    await p.waitForSelector(next);
  };
  await act('ship','.ship-fail');
  await layout(p,'transit');
  await act('fail','.ship-receive');
  await act('receive','.ship-inspect');
  assert.deepEqual(await stock(),[0,2,1]);
  await act('inspect','.shipment-line:has-text("Đạt 1")');
  await layout(p,'returned');
  assert.deepEqual(await stock(),[1,2,1]);
  assert.deepEqual(await store.stockCheck(room.channel),[]);
  await p.click('#manage-close');
  await p.click('#stock-open');
  await click('Nhà cung cấp');
  await click('+ Thêm');
  await p.fill('#stock-body [name=code]','NCC');
  await p.fill('#stock-body [name=name]','Xưởng mẫu');
  await click('Lưu nhà cung cấp');
  await p.locator('#stock-body').getByText(/Xưởng mẫu/).first().waitFor();
  await click('Nhập hàng');
  await click('+ Tạo phiếu');
  await p.selectOption('#stock-body [name=supplier]','NCC');
  await p.fill('#stock-body [name=external]','HD01');
  for(const [sku,n,price] of [['A90','10','60000'],['N01','4','100000']]) {
    await p.selectOption('#stock-body [name=sku]',sku);
    await click('+ Thêm dòng');
    const r=p.locator('.st-receipt-line[data-sku="'+sku+'"]');
    await r.locator('[name=received]').fill(n);
    await r.locator('[name=price]').fill(price);
  }
  await p.fill('#stock-body [name=fee]','100001');
  await p.fill('#stock-body [name=payable]','1000000');
  await p.fill('#stock-body [name=paid]','500000');
  await p.click('#stock-review');
  await p.locator('#stock-body').getByText('60.001đ',{exact:true}).first().waitFor();
  await layout(p,'purchase');
  await p.click('#stock-post');
  await p.locator('.st-receipt').filter({hasText:'HD01'}).waitFor();
  assert.deepEqual(await stock(),[11,2,5]);
  const [receipt]=(await store.stockView(room.channel)).receipts;
  assert.equal(receipt.result.total,1100001);
  assert.equal(receipt.data.payable-receipt.data.paid,500000);
  await click('Thiết lập');
  await p.click('#stock-check');
  await p.getByText('Số dư khớp với nhật ký và các đơn').waitFor();
});

test('STOCK 18 • Thử quản lý kho tách hai phiên, F5 giữ kho, không tự tạo đơn hoặc thu tiền',opts,async t=>{
  const practice=await testPractice();
  const p=await visit(t,createLiveServer({practice}),375,()=>practice.close());
  async function start() {
    const from=p.url();
    await p.click('#try-stock');
    await p.waitForURL(u=>u.href!==from && u.searchParams.has('phien'));
    await p.locator('#chat-list li').nth(3).waitFor();
    const roomId=new URL(p.url()).searchParams.get('phien');
    const channel=practice.channelFor(roomId);
    assert.notEqual(channel,'shop_tap');
    assert.equal((await practice.store.open({roomId,channel})).orders.length,0);
    assert.equal((await practice.store.stockView(channel)).enabled,false);
    return channel;
  }
  const first=await start();
  await openStock(p,['A01-H-90','A01-H-100','N01']);
  await p.reload();
  await p.locator('#chat-list li').nth(3).waitFor();
  const room={channel:first,roomId:new URL(p.url()).searchParams.get('phien')};
  const line=p.locator('#chat-list li').filter({hasText:'2 nón mây + A01 hồng 90'});
  assert.equal(await line.locator('.quick').count(),0);
  await line.locator('.comment').click();
  await p.locator('.edit-group').first().click();
  await p.fill('.line-quantity:visible','2');
  assert.equal(await p.inputValue('.line-price:visible'),'35000');
  await p.check('.accept-price:visible');
  await layout(p,'review-hat');
  await p.click('#save-draft');
  await p.locator('#value').filter({hasText:'135.000đ'}).waitFor({state:'attached'});
  await p.click('#close-drawer');
  assert.ok((await practice.store.stockView(first)).catalog.every(v=>v.held===0));
  await p.click('#manage-open');
  await p.locator('.manage-order').first().click();
  await p.fill('#recipient','Khách mẫu');
  await p.fill('#phone','0900000011');
  await p.fill('#address','Địa chỉ thử');
  await p.getByRole('button',{name:'Lưu thông tin',exact:true}).click();
  await p.getByText('Đã lưu thông tin',{exact:true}).waitFor();
  await p.getByRole('button',{name:'Xác nhận đơn',exact:true}).click();
  await p.getByText('Đang giữ hàng',{exact:true}).waitFor();
  const o=await practice.store.managedDetail(room,'u:94');
  assert.deepEqual(o.stock.holds.map(l=>[l.sku,l.quantity]).sort(),[['A01-H-90',1],['N01',2]]);
  assert.equal(o.net,0);
  await p.click('#manage-close');
  assert.notEqual(await start(),first);
  const view=await practice.store.stockView(first);
  assert.equal(view.enabled,true);
  assert.equal(view.catalog.find(v=>v.sku==='N01').good,3);
  assert.equal((await practice.store.stockView('shop_tap')).enabled,false);
});

for(const width of [375,1366])test('STOCK FIX-01 • Chrome '+width+' · SKU cũ, hai tab, tiền muộn và chứng từ đầu kỳ',opts,async t=>{
  const db=process.env.ORDER_PG_TEST==='1'?postgresDatabase('test'):await testDatabase();
  const store=createStore(db);
  const channel='guard'+randomUUID().slice(0,8),room={channel,roomId:'101'};
  const cmd=(op,data)=>({id:randomUUID(),op,data});
  await store.write(room,cmd('catalog',{sku:'A90',code:'A01',name:'Bộ Gấu',size:'90',color:'Hồng',price:65000,aliases:[],active:true}));
  await store.stockWrite(channel,cmd('supplier',{code:'NCC1',name:'Xưởng mẫu',contact:'',active:true,version:0}));
  async function act(user,op,data) {
    const customer='u:'+user;
    const {version,draftVersion}=await store.managedDetail(room,customer);
    return store.manage(room,{...cmd(op,data),customer,version,draftVersion});
  }
  for(const user of ['21','22']) {
    const key='m:'+user;
    const source={userId:user,key,messageId:user,nickname:'Mẫu '+user,comment:'A01 hồng 90',roomId:room.roomId,receivedAt:new Date().toISOString()};
    await store.write(room,cmd('save',{key,reviewed:true,more:true,lines:[{sku:'A90',quantity:1,price:65000}]}),source);
    await act(user,'contact',{recipient:'Khách mẫu',phone:'0900000011',address:'Địa chỉ giả'});
  }
  await act('21','confirm',{verified:true});
  const {connections,createConnection}=testSource();
  const server=createLiveServer({store,shop:channel,createConnection,ownerId:'55'});
  const p=await visit(t,server,width,()=>db.close());
  const click=(page,name)=>page.getByRole('button',{name,exact:true}).click();
  const details=user=>store.managedDetail(room,'u:'+user);
  const balance=async()=>(await store.stockView(channel)).catalog[0];
  await p.check('#sale');
  await p.fill('#username',channel);
  await p.click('#submit');
  for(let i=0;i<300&&!connections[0];i++)await delay(20);
  connections[0].ready(room.roomId,{data:{id_str:room.roomId,owner:{id_str:'55',display_id:channel}}});
  await p.waitForSelector('#catalog');
  await p.click('#catalog');
  await p.click('.product-entry');
  await p.fill('#product-form [name=size]','110');
  await p.click('#product-form button');
  await p.locator('#catalog-message').filter({hasText:'SKU A90'}).waitFor();
  assert.equal((await balance()).size,'90');
  await p.click('#catalog-close');

  // Mô phỏng một shop 004 cũ có biến thể đã bị sửa sai trước khi mở biểu mẫu.
  const legacy=size=>db.transaction(tx=>tx.query("UPDATE draft_variants SET size=$2 WHERE channel=$1 AND sku='A90'",[channel,size]));
  await legacy('110');
  await p.click('#stock-open');
  await p.locator('.st-order .st-notice').filter({hasText:/DH\d+.*A90.*90.*110/}).waitFor();
  await p.selectOption('.st-order [name=state]','held');
  await p.fill('.st-opening-line [name=good]','1');
  await p.click('#stock-review');
  await p.locator('#stock-alert').filter({hasText:/đối chiếu/i}).waitFor();
  await layout(p,'fix01-size');
  assert.equal((await store.stockView(channel)).enabled,false);
  await p.click('#stock-close');
  await legacy('90');
  await p.click('#stock-open');
  await p.selectOption('.st-order [name=state]','held');
  await p.fill('#stock-body [name=minutes]','30');
  await p.fill('.st-opening-line [name=good]','1');
  await p.fill('.st-opening-line [name=cost]','60000');
  await click(p,'+ Thêm công nợ');
  await p.selectOption('.st-extra [name=supplier]','NCC1');
  await p.fill('.st-extra [name=source]','PN-001');
  await p.fill('.st-extra [name=payable]','600000');
  await p.fill('.st-extra [name=paid]','0');
  await p.click('#stock-review');
  await p.click('#stock-post');
  await p.waitForSelector('#stock-search');
  await p.click('#stock-close');
  await act('21','stage',{stage:'packing'});
  await act('21','stage',{stage:'ready'});
  const one=await details('21'),two=await details('22');
  assert.equal((await balance()).held,1);
  await p.click('#manage-open');
  await p.locator('.manage-order').filter({hasText:one.code}).click();
  await click(p,'Ghi nhận tiền đã nhận');
  await p.fill('#amount','50000');
  await p.fill('#account','Quỹ mẫu');
  await p.check('#verified');

  const other=await p.context().newPage();
  other.setDefaultTimeout(12000);
  other.on('dialog',d=>d.accept());
  await other.goto(p.url());
  await other.waitForSelector('#stock-open');
  await db.transaction(tx=>tx.query("UPDATE stock_orders SET expires_at=clock_timestamp()-interval '1 second' WHERE channel=$1",[channel]));
  await other.click('#stock-open');
  await other.waitForSelector('#stock-search');
  await other.click('#stock-close');
  await p.locator('.stock-warning').filter({hasText:/Hết hạn giữ/}).waitFor();
  await other.click('#manage-open');
  await other.locator('.manage-order').filter({hasText:two.code}).click();
  await click(other,'Xác nhận đơn');
  await other.locator('.stock-order').filter({hasText:'Đang giữ hàng'}).waitFor();
  await other.click('#manage-back');
  await other.waitForSelector('.manage-order');
  assert.equal(await p.inputValue('#amount'),'50000');
  await layout(p,'fix01-payment');
  await click(p,'Lưu khoản thu');
  await p.locator('.stock-warning').filter({hasText:'50.000đ'}).waitFor();
  await other.waitForSelector('.stock-unheld');
  await layout(other,'fix01-queue');
  await other.click('.stock-unheld');
  await other.locator('.stock-warning').filter({hasText:/chưa giữ hàng/}).waitFor();
  assert.equal(await other.locator('.ship-ship').count(),0);
  assert.equal((await details('21')).net,50000);
  assert.equal((await details('22')).stock.holds[0].quantity,1);
  assert.equal((await balance()).available,0);
  await other.close();

  await p.click('#manage-close');
  await p.click('#stock-open');
  await click(p,'Nhập hàng');
  await click(p,'+ Tạo phiếu');
  await p.selectOption('#stock-body [name=supplier]','NCC1');
  await p.fill('#stock-body [name=external]',' pn- 001 ');
  await p.selectOption('#stock-body [name=sku]','A90');
  await click(p,'+ Thêm dòng');
  await p.fill('.st-receipt-line [name=received]','10');
  await p.fill('.st-receipt-line [name=price]','60000');
  await p.click('#stock-review');
  await p.locator('#stock-alert').filter({hasText:/đầu kỳ/}).waitFor();
  assert.equal((await balance()).good,1);
  await p.selectOption('[name=openingReview]','0');
  await p.fill('[name=reviewReason]','Kiểm chứng từ hàng về sau, nợ đã khai');
  await p.fill('#stock-body [name=payable]','0');
  await p.fill('#stock-body [name=paid]','0');
  await p.check('[name=reviewedOpening]');
  await layout(p,'fix01-source');
  await p.click('#stock-review');
  await p.locator('#stock-body').getByText(/Nợ đã ghi đầu kỳ/).waitFor();
  await p.click('#stock-post');
  await p.waitForSelector('.st-receipt');
  assert.equal((await balance()).good,11);
  assert.deepEqual(await store.stockCheck(channel),[]);
});
