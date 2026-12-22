import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import { WebcastEvent } from 'tiktok-live-connector';
import { createStore, postgresDatabase } from '../lib/orders/database.js';
import { createLiveServer } from '../lib/server.js';
import { testDatabase } from './engine.js';
import { executablePath, testSource } from './fixture.js';

const options = { timeout:60000,skip: !executablePath && 'Cần Chrome hoặc Edge' };
const customer = {id:'11',displayId:'u1',nickname:'Khách thử'};
async function setup(t, width = 1280) {
  const db = process.env.ORDER_PG_TEST === '1' ? postgresDatabase('test') : await testDatabase();
  const store = createStore(db);
  const room = { channel:'fix_' + randomUUID().slice(0,8), roomId:'101' };
  const products = [
    ...['90','100'].map(size=>({code:'A01',sku:'A-'+size, name:'Bộ Gấu',color:'Hồng',size,price:65000})),
    {code:'N01',sku:'N01', name:'Nón mây',color:'',size:'',price:35000}
  ];
  for (const p of products) await store.write(room,{op:'catalog',id:randomUUID(),data:{...p,aliases:[],active:true}});
  const { connections, createConnection } = testSource();
  const server = createLiveServer({createConnection,shop:room.channel,store,ownerId:'55'});
  const url = await server.listen(0);
  const browser = await chromium.launch({executablePath,headless:true});
  const ctx = await browser.newContext({viewport:{width,height:812},timezoneId:'America/New_York'});
  const errors = [];
  ctx.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
  t.after(async () => {
    await browser.close();
    await server.close();
    await db.close();
    assert.deepEqual(errors,[]);
  });
  async function open(id = '101', page = null) {
    if (!page) {
      page = await ctx.newPage();
      page.setDefaultTimeout(5500);
      await page.goto(url);
    }
    const index = connections.length;
    await page.check('#sale');
    await page.fill('#username',room.channel);
    await page.click('#submit');
    for (let i=0;i<150 && !connections[index];i++) await delay(20);
    const source = connections[index];
    source.ready(id,{data:{id_str:id,owner:{id_str:'55',display_id:room.channel}}});
    await page.getByText('Bán hàng',{exact:true}).waitFor();
    await page.getByText('Chưa có đơn nháp',{exact:true}).waitFor({state:'attached'});
    return {page,source,chat:(key,comment)=>source.chat(key,comment,customer,id)};
  }
  return {room,store,open};
}

const total = (page,price) => page.waitForFunction(price => document.querySelector('#value').textContent === price,price);
const row = (page,text) => page.locator('#chat-list li').filter({has:page.getByText(text,{exact:true})});

test('FIX Chrome • cùng nguồn khác size giữ phiếu, cùng size không xung đột',options,async t=>{
  const {open,room,store}=await setup(t);
  const a=await open(), b=await open();
  for (const [key,text,other] of [['201','A01 65','A-100'],['202','A01 65k','A-100']]) {
    const same = key === '202';
    for (const {page,chat} of [a,b]) {
      chat(key,text);
      await row(page,text).click();
      await page.selectOption('.line-sku',page === a.page && !same ? 'A-90' : other);
    }
    await a.page.click('#save-draft');
    await total(b.page,same ? '130.000đ' : '65.000đ');
    if (!same) {
      await b.page.getByText('Đã chốt ở tab khác',{exact:true}).waitFor();
      assert.equal(await b.page.inputValue('.line-sku'),'A-100');
      assert.match(await b.page.textContent('#source-conflict'),/size 90/);
      assert.equal(await b.page.locator('#save-draft:enabled').count(),0);
      await b.page.getByRole('button',{name:'Tải lại đơn gốc'}).click();
      await b.page.locator('.saved-item').first().waitFor();
    } else {
      await b.page.locator('#save-draft').waitFor({state:'detached'});
      assert.equal(await b.page.locator('#source-conflict:visible').count(),0);
    }
  }
  const saved = await store.open(room);
  assert.deepEqual(saved.orders[0].lines.map(l=>l.sku),['A-90','A-100']);
});

test('FIX Chrome • từ chối và hỏi chỉ mở xử lý, hai size giữ đủ hai dòng, khóa đổi SKU',options,async t=>{
  const {open,store,room}=await setup(t);
  const {page,chat}=await open();
  for(const text of ['N01 giá nhiêu','N01 không lấy nữa','A01 hồng 90 còn hàng ko','A01 hồng 90 hoặc 100']){
    chat(String(300 + (await page.locator('#chat-list li').count())),text);
    await row(page,text).click();
    assert.equal(await row(page,text).locator('.quick').count(),0);
    assert.equal(await page.locator('#save-draft:visible').count(),0);
    await page.getByRole('button',{name:'Chốt tay',exact:true}).waitFor();
  }
  const text = 'A01 hồng size 90 và size 100';
  chat('311',text);
  await row(page,text).click();
  assert.equal(await page.locator('.line-sku').count(),2);
  assert.equal(await page.locator('.line-sku').nth(1).inputValue(),'A-100');
  await page.click('#save-draft');
  await total(page,'130.000đ');
  const state = await store.open(room);
  assert.equal(state.events.length,1);
  assert.equal(state.orders[0].lines.length,2);
  chat('312','hủy A01');
  await row(page,'hủy A01').click();
  await page.getByRole('button',{name:'Xem đơn hiện có'}).click();
  assert.equal(await page.locator('.remove-line').count(),2);
  await page.click('#catalog');
  await page.locator('.product-entry').filter({hasText:'A-90'}).click();
  await page.fill('[name=sku]','A-90-NEW');
  await page.click('#product-form button');
  await page.locator('#catalog-message').filter({hasText:'đã dùng'}).waitFor();
  assert.equal((await store.open(room)).totals.value,130000);
});

test('FIX Chrome 375 px • kết thúc LIVE, F5, xem lại 165.000đ chỉ đọc rồi mở phiên mới',options,async t=>{
  const {open} = await setup(t,375);
  const {page,source,chat} = await open();
  chat('401','A01 hồng 90 x2');
  await row(page,'A01 hồng 90 x2').locator('.quick').click();
  await total(page,'130.000đ');
  await page.click('#close-drawer');
  chat('402','N01 35k');
  await row(page,'N01 35k').locator('.quick').click();
  await total(page,'165.000đ');
  source.emit(WebcastEvent.STREAM_END);
  await page.locator('#live-status').filter({hasText:'LIVE đã kết thúc'}).waitFor();
  await page.reload();
  await page.click('#archive-open');
  await page.locator('.archive-room').filter({hasText:'101'}).click();
  const dialog = page.locator('#archive-dialog');
  await dialog.getByText('165.000đ',{exact:true}).first().waitFor();
  assert.equal(await dialog.locator('.archive-line').count(),2);
  assert.match(await dialog.textContent(),/Khách thử/);
  assert.match(await dialog.textContent(),/Chỉ đọc/);
  assert.match(await dialog.textContent(),/\d{2}\/\d{2}\/\d{4}/);
  assert.equal(await dialog.locator('input,select,.edit-line,.remove-line,#save-draft').count(),0);
  assert.ok(await dialog.evaluate(d=>d.scrollWidth<=d.clientWidth));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=375));
  if (process.env.LIVE_TEST_SCREENSHOTS) await page.screenshot({path:'test-results/archive-mobile.png'});
  await page.click('#archive-close');
  await open('102',page);
  await total(page,'0đ');
  assert.equal(await page.locator('#order-body .saved-item').count(),0);
});

test('FIX-02 • hỏi hoặc bỏ chỉ xem, xác nhận 2 bộ và 3 bộ lưu đúng 325.000đ',options,async t=>{
  const {open,store,room} = await setup(t);
  const {page,chat} = await open();
  for(const [i,text] of ['N01 giá ạ','N01 bỏ giúp chị','N01 bo nha','A01 hồng 90 giá shop'].entries()){
    chat(String(510+i),text);
    await row(page,text).click();
    assert.equal(await row(page,text).locator('.quick').count(),0,text);
    assert.equal(await page.locator('#save-draft:visible').count(),0,text);
    await page.getByRole('button',{name:'Chốt tay',exact:true}).waitFor();
  }
  assert.equal((await store.open(room)).events.length,0);
  const text = 'A01 hồng size 90 2 bộ, size 100 3 bộ';
  chat('520',text);
  await row(page,text).click();
  const values = q => page.locator(q).evaluateAll(nodes=>nodes.map(n=>n.value));
  assert.deepEqual(await values('.line-sku'),['A-90','A-100']);
  assert.deepEqual(await values('.line-quantity'),['2','3']);
  await page.click('#save-draft');
  await total(page,'325.000đ');
  const s = await store.open(room);
  assert.equal(s.events.length,1);
  assert.deepEqual(s.orders[0].lines.map(l=>[l.sku,l.quantity]),[['A-90',2],['A-100',3]]);
  assert.equal(s.totals.value,325000);
});

const groupFields=page=>page.locator('.group-line').evaluateAll(rows=>rows.map(r=>
  ['.line-sku','.line-quantity','.line-price'].map(sel=>r.querySelector(sel).value)));
const full='A01 hồng 90 + N01', partial='A01 x2 + N01 x3', three=full+' + A01 hồng 100';
const suit90=['A-90','1','65000'],hat=['N01','1','35000'];
for(const width of [1366,375]) test('FIX-03 Chrome '+width+' • 01/05/06/13, ghim qua 1.000 tin, F5 và đối chiếu từng SKU',
  {...options,timeout:90000},async t=>{
  const {open,room,store}=await setup(t,width);
  const {source,page}=await open();
  const unknown='N01 + Z99 x2';
  for (const [i,text] of [full,partial,three,unknown].entries()) {
    source.chat(String(601+i),text,{...customer,id:String(51+i),nickname:'Khách thử '+(i+1)},room.roomId);
  }
  const close=async()=>{if(width===375) await page.click('#close-drawer');};
  const take=async name=>{
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth &&
      document.querySelector('#order-body').scrollWidth<=document.querySelector('#order-body').clientWidth));
    if (process.env.LIVE_TEST_SCREENSHOTS) await page.screenshot({path:'test-results/fix03-'+name+'-'+width+'.png'});
  };
  await row(page,full).locator('.comment').click();
  assert.deepEqual(await groupFields(page),[suit90,hat]);
  await take('du');
  assert.equal((await store.open(room)).events.length,0);
  await close();
  await row(page,full).getByRole('button',{name:'Tạo đơn nháp'}).click();
  await total(page,'100.000đ');
  await close();
  await row(page,partial).locator('.comment').click();
  assert.deepEqual(await groupFields(page),[['?','2',''],['N01','3','35000']]);
  assert.equal(await page.isDisabled('#save-draft'),true);
  assert.deepEqual(await page.locator('.group-line select:visible option').allTextContents(),['Chọn size…','90','100']);
  assert.equal(await page.locator('.group-line input:visible').count(),0);
  assert.ok(await page.evaluate(()=>document.activeElement.matches('.line-sku') &&
    document.activeElement.getBoundingClientRect().bottom<=document.querySelector('#drawer-actions').getBoundingClientRect().top));
  await take('size');
  await page.selectOption('.line-sku:visible','A-90');
  assert.deepEqual(await groupFields(page),[['A-90','2','65000'],['N01','3','35000']]);
  assert.match(await page.textContent('.group-total'),/235\.000đ/);
  await page.click('#save-draft');
  await total(page,'335.000đ');
  await close();
  await row(page,three).locator('.comment').click();
  assert.deepEqual(await groupFields(page),[suit90,hat,['A-100','1','65000']]);
  await take('ba-mon');
  await page.click('#save-draft');
  await total(page,'500.000đ');
  await close();
  await row(page,unknown).locator('.comment').click();
  assert.deepEqual(await groupFields(page),[hat,['?','2','']]);
  assert.match(await page.textContent('.group-total'),/Tạm tính các món đã rõ · 35\.000đ.*1 dòng/);
  await take('ma-la');
  await page.selectOption('.line-sku:visible','');
  await page.fill('.temp-name:visible','Nơ thử');
  await page.fill('.line-price:visible','10000');
  for(let i=0;i<1000;i++) source.chat(String(9000+i),'Tin thử '+i,customer,room.roomId);
  await page.waitForFunction(()=>document.querySelector('#count').textContent==='1.004',null,{timeout:20000});
  assert.equal(await page.locator('#chat-list li').count(),500);
  assert.equal(await row(page,unknown).count(),0);
  assert.equal(await page.inputValue('.temp-name:visible'),'Nơ thử');
  assert.deepEqual(await groupFields(page),[hat,['','2','10000']]);
  await page.click('#save-draft');
  await total(page,'555.000đ');
  source.emit(WebcastEvent.STREAM_END);
  await page.locator('#live-status').filter({hasText:'LIVE đã kết thúc'}).waitFor();
  await page.reload();
  await page.click('#archive-open');
  await page.locator('.archive-room').filter({hasText:'101'}).click();
  await page.locator('#archive-dialog').getByText('555.000đ',{exact:true}).first().waitFor();
  assert.equal(await page.locator('.archive-line').count(),9);
  const saved=await store.open(room);
  assert.equal(saved.events.length,4);
  assert.deepEqual(saved.orders.map(o=>o.lines.map(l=>[l.sku,l.quantity])),[
    [['A-90',1],['N01',1]],[['A-90',2],['N01',3]],[['A-90',1],['N01',1],['A-100',1]],[['N01',1],[null,2]]
  ]);
  assert.equal(saved.totals.value,555000);
});

test('FIX-03 Chrome • hai tab chốt 02 đồng thời, 05 chọn khác size giữ phiếu xung đột',options,async t=>{
  const {open,room,store}=await setup(t);
  const a=await open(), b=await open(),text='A01 hồng 90 x2 + N01 x3';
  const write=store.write.bind(store),gate=Promise.withResolvers();
  const ids=[];
  store.write=async(...args)=>{
    ids.push(args[1].id);
    if (ids.length===2) gate.resolve();
    await gate.promise;
    return write(...args);
  };
  try {
    for (const tab of [a,b]) tab.chat('631',text);
    await Promise.all([a,b].map(tab=>row(tab.page,text).locator('.quick').click()));
    await Promise.all([a,b].map(tab=>total(tab.page,'235.000đ')));
    assert.equal(new Set(ids).size,2);
  } finally { gate.resolve();store.write=write; }
  const saved=await store.open(room);
  assert.equal(saved.events.length,1);
  assert.equal(saved.orders[0].lines.length,2);
  assert.equal(saved.totals.value,235000);
  for(const tab of [a,b]){
    tab.source.chat('632',partial,{...customer,id:'22'},'101');
    await row(tab.page,partial).locator('.comment').click();
    await tab.page.selectOption('.line-sku:visible',tab===a?'A-90':'A-100');
  }
  await a.page.click('#save-draft');
  await b.page.waitForSelector('#source-conflict');
  assert.deepEqual(await groupFields(b.page),[['A-100','2','65000'],['N01','3','35000']]);
  assert.match(await b.page.textContent('#source-conflict'),/size 90.*Nón mây/);
  assert.equal((await store.open(room)).totals.value,470000);
});

test('FIX-03 Chrome • chỉ kiểm tra dòng đổi giá, giữ nguyên lựa chọn và báo mua lặp đúng nón',options,async t=>{
  const {open,store,room}=await setup(t);
  const {chat,page}=await open();
  page.on('dialog',d=>d.accept());
  const other=(await open()).page;
  chat('640','N01 35k');
  await row(page,'N01 35k').locator('.quick').click();
  await total(page,'35.000đ');
  chat('641',partial);
  await row(page,partial).locator('.comment').click();
  await page.selectOption('.line-sku:visible','A-100');
  assert.equal(await page.locator('.line-more:visible').count(),1);
  await other.click('#catalog');
  await other.locator('.product-entry').filter({hasText:'Nón mây'}).click();
  await other.fill('[name=livePrice]','30000');
  await other.click('#product-form button');
  await other.getByText('Đã lưu biến thể và giá.',{exact:true}).waitFor();
  await page.locator('.refresh-line:visible').waitFor();
  assert.equal(await page.locator('.refresh-line:visible').count(),1);
  assert.equal(await page.isDisabled('#save-draft'),true);
  await page.click('.refresh-line:visible');
  assert.deepEqual(await groupFields(page),[['A-100','2','65000'],['N01','3','30000']]);
  await page.click('.skip-line:visible');
  await page.click('#save-draft');
  await total(page,'165.000đ');
  const saved=await store.open(room);
  assert.deepEqual(saved.orders[0].lines.map(l=>l.sku),['N01','A-100']);
});

test('FIX-03 Chrome • số trần, thiếu ID, bổ sung đúng màu, sửa số lượng và giữ nhãn tăng thêm',options,async t=>{
  const {open,store,room}=await setup(t);
  await store.write(room,{id:randomUUID(),op:'catalog',data:{
    code:'A01',name:'Bộ Gấu',sku:'A-D90',aliases:[],size:'90',color:'Đen',price:65000,active:true
  }});
  const {page,source,chat}=await open();
  const color='A01 size 90 + N01';
  chat('651',color);
  await row(page,color).locator('.comment').click();
  const choices=page.locator('.line-sku:visible');
  assert.deepEqual((await choices.locator('option').allTextContents()).sort(),['Chọn màu…','Đen','Hồng'].sort());
  await choices.selectOption('A-D90');
  await page.click('#save-draft');
  await total(page,'100.000đ');
  const ambiguous='A01 90 + N01';
  source.chat('652',ambiguous,{...customer,id:'22'},'101');
  await row(page,ambiguous).locator('.comment').click();
  assert.equal(await page.locator('.line-meaning:visible').count(),1);
  assert.equal(await page.isDisabled('#save-draft'),true);
  await page.selectOption('.line-meaning:visible','size');
  await choices.selectOption('A-90');
  await page.click('#save-draft');
  await total(page,'200.000đ');
  for(const [id,account] of [[null,{...customer,id:'24'}],['654',{}]]){
    source.chat(id,full,account,'101');
    const card=row(page,full).last();
    await page.waitForFunction(n=>document.querySelectorAll('#chat-list li').length>=n,id?4:3);
    assert.equal(await card.locator('.quick').count(),0);
    await card.locator('.comment').click();
    assert.deepEqual(await groupFields(page),[suit90,hat]);
    if (id) await page.getByLabel('Thiếu định danh khách').selectOption('new');
    await page.click('#save-draft');
    await total(page,id?'400.000đ':'300.000đ');
  }
  const bad='A01 hồng 90 x2 + N01 x0';
  source.chat('655',bad,{...customer,id:'25'},'101');
  await row(page,bad).locator('.comment').click();
  assert.equal(await page.isDisabled('#save-draft'),true);
  assert.equal(await page.inputValue('.line-quantity:visible'),'0');
  await page.fill('.line-quantity:visible','3');
  await page.click('#save-draft');
  await total(page,'635.000đ');
  const addition='A01 hồng 90 + A01 hồng 100 + N01';
  source.chat('657','A01 đen 90',{...customer,id:'26'},'101');
  await row(page,'A01 đen 90').locator('.quick').click();
  await total(page,'700.000đ');
  source.chat('658',addition,{...customer,id:'26'},'101');
  assert.match(await row(page,addition).locator('.suggestion').textContent(),/\+165\.000đ/);
  await row(page,addition).getByRole('button',{name:'Thêm vào đơn'}).click();
  await total(page,'865.000đ');
  const another='A01 hồng 90, A01 hồng 100, N01';
  chat('656',another);
  assert.equal(await row(page,another).locator('.quick').count(),0);
  await row(page,another).locator('.comment').click();
  assert.equal(await page.locator('.line-more:visible').count(),1);
  assert.equal(await page.isDisabled('#save-draft'),true);
  await page.check('.line-more:visible');
  await page.click('#save-draft');
  await total(page,'1.030.000đ');
  assert.equal((await store.open(room)).events.length,8);
});

async function capture04(page,selector,name) {
  assert.ok(await page.locator(selector).evaluate(el=>el.scrollWidth<=el.clientWidth &&
    document.documentElement.scrollWidth<=innerWidth));
  if (process.env.LIVE_TEST_SCREENSHOTS) {
    await page.screenshot({path:'test-results/fix04-'+name+'-'+page.viewportSize().width+'.png'});
  }
}

for (const width of [1366,375]) test('FIX-04 Chrome '+width+' • số lượng, phụ kiện chọn SKU, hàng tạm và xác nhận bỏ',options,async t=>{
  const {open,room,store}=await setup(t,width);
  const {source,page}=await open();
  const close=async()=>{if(width===375) await page.click('#close-drawer');};
  let id=701;
  const send=text=>{
    source.chat(String(id),text,{...customer,id:String(id++)},room.roomId);
    return row(page,text);
  };
  for (const [text,value] of [
    ['N01 cho chị 2 bộ A01 hồng 90','165.000đ'],
    ['A01 hồng 90 lấy 2 cái nón mây','300.000đ'],
    ['A01 hồng 90 x2 N01 x3','535.000đ']
  ]) {
    await send(text).locator('.quick').click();
    await total(page,value);
    await close();
  }
  const unclear=send('N01 2 cái A01 hồng 90');
  await unclear.locator('.comment').click();
  assert.equal(await unclear.locator('.quick').count(),0);
  assert.equal(await page.locator('.line-quantity:visible').count(),2);
  assert.equal(await page.locator('.line-sku:visible').count(),0);
  assert.equal(await page.isDisabled('#save-draft'),true);
  await close();
  const missing=['?','1',''];
  await send('N01 + nơ hồng').locator('.comment').click();
  assert.deepEqual(await groupFields(page),[hat,missing]);
  assert.equal(await page.isDisabled('#save-draft'),true);
  await capture04(page,'#order-body','accessory');
  await page.selectOption('.line-sku:visible','A-90');
  await page.click('#save-draft');
  await total(page,'635.000đ');
  await close();
  await send('N01 + nơ xanh').locator('.comment').click();
  await page.selectOption('.line-sku:visible','');
  await page.fill('.temp-name:visible','Nơ xanh');
  await page.fill('.line-price:visible','15000');
  await page.click('#save-draft');
  await total(page,'685.000đ');
  await close();
  await send('A01 hồng 90 + N01 + túi xanh').locator('.comment').click();
  assert.deepEqual(await groupFields(page),[suit90,hat,missing]);
  assert.match(await page.textContent('.group-total'),/100\.000đ.*1 dòng/);
  assert.equal(await page.isDisabled('#save-draft'),true);
  const omit=page.locator('.discard-line').last();
  page.once('dialog',d=>d.dismiss());
  await omit.click();
  assert.deepEqual(await groupFields(page),[suit90,hat,missing]);
  page.once('dialog',d=>d.accept());
  await omit.click();
  assert.deepEqual(await groupFields(page),[suit90,hat]);
  await page.click('#save-draft');
  await total(page,'785.000đ');
  const saved=await store.open(room);
  assert.deepEqual(saved.orders.map(o=>o.lines.map(l=>[l.sku,l.quantity])),[
    [['N01',1],['A-90',2]],[['A-90',1],['N01',2]],[['A-90',2],['N01',3]],
    [['N01',1],['A-90',1]],[['N01',1],[null,1]],[['A-90',1],['N01',1]]
  ]);
});

for (const width of [1366,375]) test('FIX-04 Chrome '+width+' • cọc 50.000, thêm nhóm sau xác nhận, mất phản hồi và hết phiên',options,async t=>{
  const {open,room,store}=await setup(t,width);
  const {chat,source,page}=await open();
  const other=width===1366?await open():null;
  const read=()=>store.managedDetail(room,'u:11');
  page.on('dialog',d=>d.accept());
  const click=name=>page.getByRole('button',{name,exact:true}).click();
  const see=text=>page.locator('#management').getByText(text,{exact:true}).first().waitFor();
  const first='A01 hồng 100';
  chat('771',first);
  await row(page,first).locator('.quick').click();
  await total(page,'65.000đ');
  if (width===375) await page.click('#close-drawer');
  await page.click('#manage-open');
  await page.locator('.manage-order').click();
  await page.fill('#recipient','Khách mẫu');
  await page.fill('#phone','0900000011');
  await page.fill('#address','Địa chỉ thử');
  await click('Lưu thông tin');
  await see('Đã lưu thông tin');
  await click('Xác nhận đơn');
  await see('Đã xác nhận');
  await click('Ghi nhận tiền đã nhận');
  await page.fill('#amount','50000');
  await page.selectOption('#method','bank');
  await page.fill('#account','Quỹ A');
  await page.fill('#reference','TX-123');
  await page.check('#verified');
  await click('Lưu khoản thu');
  await see('Còn thu 15.000đ');
  await page.click('#manage-close');
  const before=await read();
  chat('772',full);
  await row(page,full).getByText('Quản lý đơn').click();
  await click('Thêm món từ bình luận');
  const skus=()=>page.locator('#management .manage-sku').evaluateAll(list=>list.map(el=>el.value));
  assert.deepEqual(await skus(),['A-90','N01']);
  await see('Tổng mới 165.000đ · Còn thu 115.000đ');
  await see('Tiền hàng 65.000đ · Đã nhận ròng 50.000đ');
  await capture04(page,'#manage-body','confirmed');
  assert.deepEqual(await read(),before);
  if (other) {
    other.chat('772',full);
    await row(other.page,full).getByText('Quản lý đơn').click();
    await other.page.getByRole('button',{name:'Thêm món từ bình luận'}).click();
    await other.page.fill('#edit-reason','Đang kiểm tra ở tab hai');
  }
  const ids=[],manage=store.manage;
  store.manage=async (...args)=>{
    const result=await manage(...args);
    if (args[1].op==='add') {
      ids.push(args[1].id);
      if (ids.length===1) throw new Error('Giả lập mất phản hồi sau khi COMMIT');
    }
    return result;
  };
  await page.fill('#edit-reason','Khách xác nhận bổ sung');
  await click('Lưu món mới');
  await page.locator('#manage-alert').getByRole('button',{name:'Thử lại'}).click();
  await see('Còn thu 115.000đ');
  assert.ok(ids.length===2 && ids[0]===ids[1]);
  if (other) {
    await other.page.locator('#manage-alert').getByText('Đối chiếu',{exact:true}).click();
    assert.equal(await other.page.inputValue('#edit-reason'),'Đang kiểm tra ở tab hai');
    assert.equal(await other.page.locator('#manage-alert .comparison p').count(),3);
    other.page.once('dialog',d=>d.accept());
    await other.page.getByRole('button',{name:'Tải lại đơn'}).click();
    await other.page.locator('#management b.manage-due').filter({hasText:'Còn thu 115.000đ'}).waitFor();
    assert.equal(await other.page.getByText('Thêm món từ bình luận').count(),0);
  }
  const after=await read();
  assert.deepEqual([after.total,after.net,after.due,after.lines.length,after.version],[165000,50000,115000,3,before.version+1]);
  assert.equal(after.payments.length,1);
  await page.click('#manage-close');
  await row(page,full).getByText('Quản lý đơn').click();
  await see('Còn thu 115.000đ');
  assert.equal(await page.getByText('Thêm món từ bình luận').count(),0);
  await page.click('#manage-close');
  chat('773',partial);
  await row(page,partial).getByText('Quản lý đơn').click();
  await click('Thêm món từ bình luận');
  assert.deepEqual(await skus(),['?','N01']);
  assert.deepEqual(await page.locator('#management .manage-sku:visible option').allTextContents(),['Chọn size…','90','100']);
  await page.selectOption('#management .manage-sku:visible','A-90');
  assert.equal(await page.locator('#management .line-more:visible').count(),2);
  for (const box of await page.locator('#management .line-more:visible').all()) await box.check();
  await see('Tổng mới 400.000đ · Còn thu 350.000đ');
  source.emit(WebcastEvent.STREAM_END);
  await page.locator('#live-status').filter({hasText:'LIVE đã kết thúc'}).waitFor();
  await page.getByText('Lưu món mới',{exact:true}).waitFor({state:'hidden'});
  assert.deepEqual(await read(),after);
});
