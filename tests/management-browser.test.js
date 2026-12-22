import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright-core';
import { createLiveServer } from '../lib/server.js';
import { createStore,postgresDatabase } from '../lib/orders/database.js';
import { testDatabase,testPractice } from './engine.js';
import { executablePath,testSource } from './fixture.js';
import { setTimeout as delay } from 'node:timers/promises';

const pg=process.env.ORDER_PG_TEST==='1';
const opts={timeout:90000,skip:!executablePath && 'Cần Chrome hoặc Edge'};
const click=(p,name)=>p.getByRole('button',{name,exact:true}).click();
async function layout(p) {
  const spills=await p.evaluate(()=>[document.documentElement,...document.querySelectorAll('#management, #manage-body, .manage-panel, .slip-paper')]
    .filter(n=>n.scrollWidth>n.clientWidth+1).map(n=>n.id||n.className));
  assert.deepEqual(spills,[]);
}
async function browser(t,width) {
  const instance=await chromium.launch({executablePath,headless:true});
  const ctx=await instance.newContext({viewport:{width,height:812},timezoneId:'America/New_York'});
  const errors=[];
  ctx.setDefaultTimeout(7000);
  ctx.on('page',p=>{
    p.on('pageerror',e=>errors.push(e.message));
    p.on('dialog',d=>d.accept());
  });
  t.after(async()=>{await instance.close();assert.deepEqual(errors,[]);});
  return ctx;
}
const see=(p,text)=>p.locator('#management').getByText(text,{exact:true}).first().waitFor();
async function manage(p) {
  await p.click('#manage-open');
  await p.locator('.manage-order').first().waitFor();
  await layout(p);
  await p.locator('.manage-order').first().click();
  await see(p,'Ước tính 240.000đ');
}
async function contact(p) {
  await p.fill('#recipient','Khách mẫu');
  await p.fill('#phone','0900000011');
  await p.fill('#address','Địa chỉ thử');
  await click(p,'Lưu thông tin');
  await see(p,'Đã lưu thông tin');
  await click(p,'Xác nhận đơn');
  await see(p,'Đã xác nhận');
}
async function payment(p) {
  await click(p,'Ghi nhận tiền đã nhận');
  await p.fill('#amount','50000');
  await p.selectOption('#method','bank');
  await p.fill('#account','Quỹ thử');
  await p.fill('#reference','THU-01');
  await p.check('#verified');
  await click(p,'Lưu khoản thu');
  await see(p,'Còn thu 190.000đ');
}

test('01,04,12,15 • Chrome thực hành 375 px, F5, quản lý, cọc, in lại, hủy và thực hoàn',opts,async t=>{
  const practice=await testPractice();
  const server=createLiveServer({practice});
  const url=await server.listen(0);
  t.after(async()=>{await server.close();await practice.close();});
  const ctx=await browser(t,375),p=await ctx.newPage();
  await p.addInitScript(()=>{window.print=()=>{window.printAttempts=(window.printAttempts||0)+1;};});
  await p.goto(url);
  await click(p,'Thử xác nhận và cọc');
  await p.waitForURL(/phien=\d+/);
  await p.locator('#value').filter({hasText:'240.000đ'}).waitFor();
  await layout(p);
  const room={channel:'shop_tap',roomId:new URL(p.url()).searchParams.get('phien')};
  assert.equal((await practice.store.managedDetail(room,'u:11')).code,null);
  await p.click('#end-practice');
  await p.locator('#practice-room').filter({hasText:'LIVE đã kết thúc'}).waitFor();
  await p.reload();
  await p.click('#archive-open');
  await p.locator('.archive-room').first().click();
  await p.locator('.archive-line').nth(1).waitFor();
  assert.equal(await p.locator('.archive-line').count(),2);
  await p.click('#archive-close');
  await manage(p);
  await layout(p);
  await contact(p);
  await payment(p);
  await layout(p);
  if(process.env.LIVE_TEST_SCREENSHOTS) await p.screenshot({path:'test-results/manage-mobile.png'});
  await click(p,'Xem trước');
  await p.locator('.slip-paper').getByText('Còn thu 190.000đ').waitFor();
  const paper=await p.locator('.slip-paper').innerText();
  assert.match(paper,/THỰC HÀNH/);
  assert.doesNotMatch(paper,/0900000011|Địa chỉ thử|THU-01|Quỹ thử/);
  await layout(p);
  const pdf=await p.pdf({preferCSSPageSize:true,path:'test-results/slip-practice.pdf'});
  assert.ok(pdf.length>5000);
  await p.getByLabel('In kèm thông tin giao hàng').check();
  await p.locator('.slip-paper').getByText('0900000011').waitFor();
  await p.getByLabel('In kèm thông tin giao hàng').uncheck();
  await p.locator('.slip-paper').getByText('Còn thu 190.000đ').waitFor();
  assert.doesNotMatch(await p.locator('.slip-paper').innerText(),/0900000011/);
  await click(p,'In'); await click(p,'In lại');
  await p.waitForFunction(()=>window.printAttempts===2);
  assert.equal(await p.evaluate(()=>window.printAttempts),2);
  await click(p,'Về đơn');
  await click(p,'Hủy đơn');
  await p.fill('#cancel-reason','Đổi ý');
  await click(p,'Xác nhận hủy');
  await see(p,'Cần hoàn 50.000đ');
  for (const amount of [20000,30000]) {
    await click(p,'Ghi nhận hoàn tiền');
    await p.fill('#amount',String(amount));
    await p.fill('#account','Tiền mặt');
    await p.fill('#refund-reason','Hoàn tiền');
    await p.check('#verified');
    await click(p,'Lưu khoản hoàn');
    await see(p,amount===20000?'Cần hoàn 30.000đ':'Đã hoàn');
  }
  const order=await practice.store.managedDetail(room,'u:11');
  assert.equal(order.payments.length,3);
  assert.equal(order.status,'cancelled');
  assert.equal(order.net,0);
});

test('03,04,07,12,15 • Chrome 1366 px, hai tab, mất mạng, khởi động lại, 80 mm và A4',opts,async t=>{
  const db=pg?postgresDatabase('test'):await testDatabase();
  if(pg) assert.equal((await db.check()).schema,'shop_tests');
  const room={channel:'m'+randomUUID().slice(0,8),roomId:'12345'};
  const store=createStore(db);
  let server;
  async function launch() {
    server=createLiveServer({shop:room.channel,store:createStore(db)});
    return server.listen(0);
  }
  t.after(async()=>{await server?.close();await db.close();});
  const url=await launch();
  const ctx=await browser(t,1366);
  const a=await ctx.newPage(),b=await ctx.newPage();
  const write=(op,data,chat)=>store.write(room,{id:randomUUID(),op,data},chat);
  for(const [sku,size,price] of [['A90','90',65000],['A100','100',65000],['B','100',110000]]) {
    await write('catalog',{sku,code:sku[0],name:sku[0]==='A'?'Bộ Gấu':'Áo ấm',aliases:[],size,color:'Hồng',price,active:true});
  }
  await write('save',{key:'e',reviewed:true,lines:[{sku:'A90',quantity:2,price:65000},{sku:'B',quantity:1,price:110000}]},
    {key:'e',userId:'1',nickname:'Khách thử',comment:'Mua hai mẫu',receivedAt:new Date().toISOString()});
  await store.finish(room);
  for(const p of [a,b]) {await p.goto(url);await manage(p);}
  await b.fill('#recipient','Đang nhập');
  await contact(a);
  await b.locator('#manage-alert').filter({hasText:'thay đổi'}).waitFor();
  assert.equal(await b.inputValue('#recipient'),'Đang nhập');
  await b.close();
  await ctx.setOffline(true);
  await a.locator('#manage-alert').filter({hasText:'Mất kết nối'}).waitFor();
  await ctx.setOffline(false);
  await a.locator('#management').getByText('Đã xác nhận',{exact:true}).first().waitFor();
  await a.waitForFunction(()=>!document.querySelector('#management').hasAttribute('data-offline'));
  await payment(a);
  await layout(a);
  await server.close();
  const next=await launch();
  await a.goto(next); await a.reload();
  await a.click('#manage-open');
  await a.locator('.manage-order').getByText('Còn thu 190.000đ').waitFor();
  const search=a.getByRole('searchbox',{name:'Tìm mã đơn, mã khách hoặc tên'});
  await search.fill('khongtimthay');
  assert.equal(await a.locator('.manage-order').count(),0);
  await search.fill('#001');
  await a.getByLabel('Lọc đơn').selectOption('partial');
  assert.equal(await a.locator('.manage-order').count(),1);
  assert.doesNotMatch(await a.locator('#manage-body').innerText(),/0900000011|Địa chỉ thử/);
  if(process.env.LIVE_TEST_SCREENSHOTS) await a.screenshot({path:'test-results/manage-list.png'});
  await a.locator('.manage-order').click();
  await see(a,'Còn thu 190.000đ');
  if(process.env.LIVE_TEST_SCREENSHOTS) await a.screenshot({path:'test-results/manage-desktop.png'});
  await click(a,'Xem trước');
  for(const size of ['80','A4']){
    await a.selectOption('#paper',size);
    await a.locator('.slip-paper').getByText('Còn thu 190.000đ').waitFor();
    const pdf=await a.pdf({preferCSSPageSize:true,path:'test-results/slip-'+size+'.pdf'});
    assert.ok(pdf.length>5000);
    assert.equal(await a.locator('.slip-paper').getByText('0900000011').count(),0);
  }
  await click(a,'Về đơn');
  await click(a,'Sửa hàng');
  await a.locator('.manage-sku').first().selectOption('A100');
  await a.locator('.manage-qty').first().fill('1');
  await a.fill('#edit-reason','Giảm một bộ');
  await see(a,'Chênh lệch −65.000đ');
  await click(a,'Lưu điều chỉnh');
  await see(a,'Còn thu 125.000đ');
  await click(a,'Xem trước');
  await a.selectOption('#slip-version','3');
  await a.locator('.slip-paper').getByText('Còn thu 190.000đ').waitFor();
  await a.locator('.slip-paper').filter({hasText:'BẢN CŨ'}).waitFor();
  const order=await store.managedDetail(room,'u:1');
  assert.equal(order.total,175000);
  assert.equal(order.payments.length,1);
  assert.equal(order.lines[0].size,'100');
});

test('03,13 • Chrome đang bán, thêm từ nguồn mới, không mất phiếu lúc lỗi DB, đổi sang xem thử',opts,async t=>{
  const db=pg?postgresDatabase('test'):await testDatabase();
  const room={channel:'sale'+randomUUID().slice(0,8),roomId:'111'};
  const store=createStore(db);
  const {createConnection,connections}=testSource();
  const server=createLiveServer({shop:room.channel,createConnection,store});
  t.after(async()=>{await server.close();await db.close();});
  await store.write(room,{id:randomUUID(),op:'catalog',data:{code:'N01',sku:'N',name:'Nón',aliases:[],size:'',color:'',price:35000,active:true}});
  const ctx=await browser(t,1366);
  const p=await ctx.newPage();
  await p.goto(await server.listen(0));
  async function connect(sale,index) {
    await p.setChecked('#sale',sale);
    await p.fill('#username',sale?room.channel:'view_shop');
    await p.click('#submit');
    for(let i=0;i<150 && !connections[index];i++) await delay(20);
    connections[index].ready(sale?room.roomId:'222');
    await p.locator('#mode-badge').filter({hasText:sale?'Bán hàng':'Xem thử'}).waitFor();
  }
  await connect(true,0);
  await p.locator('#order-body .empty-orders').waitFor();
  const send=(key,comment)=>connections[0].chat(key,comment,{id:'11',nickname:'Khách mới'},room.roomId);
  send('1','N01 35k');
  await click(p,'Tạo đơn nháp');
  await p.locator('#value').filter({hasText:'35.000đ'}).waitFor();
  await p.click('#manage-open');
  await p.locator('.manage-order').click();
  const manage=store.manage;
  store.manage=async()=>{throw new Error('test-private-db-error');};
  await p.fill('#recipient','Đang nhập');
  await click(p,'Lưu thông tin');
  await p.locator('#manage-alert').filter({hasText:'cơ sở dữ liệu'}).waitFor();
  assert.equal(await p.inputValue('#recipient'),'Đang nhập');
  assert.doesNotMatch(await p.locator('#management').innerText(),/test-private-db-error/);
  store.manage=manage;
  await contact(p);
  await p.click('#manage-close');
  send('2','Lấy thêm nón');
  await p.locator('#chat-list li').filter({hasText:'Lấy thêm nón'}).getByText('Quản lý đơn').click();
  await click(p,'Thêm món từ bình luận');
  await p.locator('.manage-sku').selectOption('N');
  await p.fill('#edit-reason','Khách xác nhận thêm một nón');
  await click(p,'Lưu món mới');
  await see(p,'Còn thu 70.000đ');
  assert.equal((await store.open(room)).totals.value,35000);
  const o=await store.managedDetail(room,'u:11');
  assert.equal(o.lines[1].key,'m:2');
  assert.equal(o.lines[1].comment,'Lấy thêm nón');
  await p.click('#manage-close');
  await connect(false,1);
  assert.equal(await p.isVisible('#manage-open'),false);
  assert.equal(await p.isVisible('#archive-open'),false);
  assert.equal(await p.locator('#management input').count(),0);
});
