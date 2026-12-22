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
