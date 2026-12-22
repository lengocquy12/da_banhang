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
  const page=await browser.newPage({viewport:{width,height:width===375?812:768}});
  page.setDefaultTimeout(12000);
  page.on('pageerror',e=>errors.push(e.message));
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
