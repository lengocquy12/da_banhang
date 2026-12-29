import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {executablePath,testSource} from '../fixture.js';
import {fixture} from '../phase4/ux-fixture.js';
import {createPhaseServer} from '../../lib/phase3/server.js';
import {pay} from '../../lib/pay/service.js';
import {orders} from '../../lib/phase3/orders.js';

test('UX-01 • Khách 375 và 1366 px, một lần gửi, tự hiện QR, mở lại, nhận cọc ở hai thiết bị', {timeout:90000},async t=>{
  const a=await fixture(t,{acceptance:true});
  const server=createPhaseServer({db:a.db,shop:a.channel,createConnection:testSource().createConnection});
  const browser=await chromium.launch({headless:true,executablePath});
  const {shopUrl}=await server.listen(0,0);
  try {
    const errors=[];
    const shots='test-results/ux01';
    await mkdir(shots,{recursive:true});
    const make=async(width,height)=>{
      const p=await browser.newPage({locale:'vi-VN',viewport:{width,height},isMobile:width===375,hasTouch:width===375});
      p.setDefaultTimeout(12000);
      p.on('pageerror',e=>errors.push(e.name));
      return p;
    };
    const p=await make(375,812),other=await make(1366,856);
    const shot=async(page,name)=>{
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth &&
        document.querySelector('dialog').scrollWidth<=document.querySelector('dialog').clientWidth+1));
      await page.screenshot({path:shots+'/'+name+'.png',animations:'disabled',maskColor:'#d7e5ef',
        mask:[page.locator('input[name=phone],input[name=address],#receipt-link,#order-token')]});
    };
    const click=name=>p.getByRole('button',{name,exact:true}).click();
    await p.goto(shopUrl+'/shop/');
    await click('Xem Bộ Gấu');await click('Size 90');await click('Thêm vào giỏ');
    await p.locator('.stepper button').last().click();
    await click('Tiếp tục đặt hàng');
    await click('Điền thông tin mẫu');
    await p.locator('[name=phone]').press('Enter');
    assert.equal((await a.jobs()).length,0);
    await p.locator('#submit').filter({hasText:'Đặt hàng và cọc 50.000đ'}).waitFor();
    assert.equal(await p.locator('form select,input[type=radio],input[type=checkbox]').count(),0);
    await shot(p,'web-375');
    const sent=p.waitForResponse(r=>r.url().endsWith('/api/order'));
    const t0=Date.now();
    await p.locator('#submit').evaluate(e=>{e.click();e.click();});
    const answer=await (await sent).json();
    assert.match(answer.code??'',/^DH\d+$/,answer.error);
    const id=Number(answer.code.slice(2));
    assert.equal(answer.total,240000);
    await p.locator('.payment-box img').waitFor();
    const bounds=await p.locator('.payment-box img').boundingBox();
    assert(bounds.y+bounds.height<812,'QR phải thấy trọn trong màn 375 px');
    t.diagnostic('Từ đặt hàng đến khi thấy QR ở 375 px · '+(Date.now()-t0)+' ms');
    assert.match(await p.locator('.payment-box').innerText(),/50\.000đ[\s\S]*190\.000đ/);
    assert.equal((await a.jobs()).length,0);
    await shot(p,'coc-375');
    const url=await p.locator('#receipt-link').inputValue();
    const qr=await pay(server.ownerContext(),'qrView',{requestId:(await a.detail(id)).deposit.requestId});
    assert.equal(qr.amount,50000);
    await p.reload();
    await p.locator('.payment-box img').waitFor();
    await other.goto(url);
    await other.locator('.payment-box img').waitFor();
    assert(!other.url().includes('#'));
    await shot(other,'coc-1366');
    const privatePage=await make(375,812);
    await privatePage.goto(qr.shareUrl);
    await privatePage.locator('.payment-box img').waitFor();
    await a.send(id);
    for(const tab of [p,other,privatePage]){
      await tab.getByText('Đã nhận cọc 50.000đ · Trả 190.000đ khi nhận hàng',{exact:true}).waitFor();
      assert.equal(await tab.locator('.payment-box img,.payment-box button').count(),0);
      assert.equal((await tab.locator('body').innerText()).includes(answer.token),false);
    }
    await shot(p,'da-coc-375');
    await other.reload();
    await other.getByText(/Đã nhận cọc 50.000đ/).waitFor();
    assert.equal((await orders(a.ctx(),'list')).length,1);
    assert.equal((await a.sql('SELECT 1 FROM pay_qr WHERE channel=$1')).length,1);
    assert.equal((await a.jobs()).length,1);
    assert.deepEqual(errors,[]);
  }finally{await browser.close();await server.close();}
});

test('UX-01 FIX-01 • khách dừng chuyển khi cọc dở quá hạn, chỉ thấy mã mới từ trang đơn', {timeout:90000},async t=>{
  const a=await fixture(t,{acceptance:true});
  const server=createPhaseServer({db:a.db,shop:a.channel,createConnection:testSource().createConnection});
  const browser=await chromium.launch({headless:true,executablePath});
  t.after(async()=>{await browser.close();await server.close();});
  const {shopUrl}=await server.listen(0,0);
  const {orderId:id,token}=await a.place();
  await a.run();
  const first=await a.detail(id);
  await pay(a.ctx(),'manual',{orderId:id,amount:20000,reference:'TK-A',occurredAt:new Date().toISOString(),
    account:first.deposit.account,version:first.version,verified:true});
  await a.run();
  const o=await a.detail(id);
  const qr=await pay(server.ownerContext(),'qrView',{requestId:o.deposit.requestId});
  const p=await browser.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
  const other=await browser.newPage({viewport:{width:1366,height:880}});
  const box=page=>page.locator('.payment-box');
  await p.goto(shopUrl+'/shop/#'+token);
  await other.goto(qr.shareUrl);
  for(const tab of [p,other]){
    await box(tab).locator('img').waitFor();
    assert.match(await box(tab).innerText(),/30.000đ/);
  }
  for(const table of ['stock_orders','pay_qr'])
    await a.sql("UPDATE "+table+" SET expires_at=clock_timestamp()-interval '1 second' WHERE channel=$1 AND order_id=$2",[id]);
  await a.store.stockSweep(a.channel);
  for(const tab of [p,other]){
    await tab.getByText('Shop đang kiểm tra khoản chuyển. Vui lòng không chuyển thêm.',{exact:true}).waitFor({timeout:15000});
    assert.equal(await box(tab).locator('img,button').count(),0);
    assert(!tab.url().includes('#'));
    if(process.env.UX_SHOTS==='1'){
      await mkdir('test-results/ux01',{recursive:true});
      await tab.screenshot({path:'test-results/ux01/fix01-khach-'+tab.viewportSize().width+'.png',
        maskColor:'#d7e5ef',mask:[tab.locator('#receipt-link,#order-token,.success-line,.payment-box img, [name=address], [name=phone]')]});
    }
  }
  await pay(a.ctx(),'continueOrder',{orderId:id,version:o.version,stockVersion:o.stock.version,
    reason:'Đã kiểm tra giữ tiếp',verified:true,renew:true});
  await a.run();
  // Không dùng F5 để che việc tab dừng theo dõi ở mốc hết hạn.
  await box(p).locator('img').waitFor({timeout:15000});
  assert.match(await box(p).innerText(),/30.000đ/);
  await box(other).getByText(/hết hiệu lực/).waitFor({timeout:15000});
  assert.equal(await box(other).locator('img').count(),0);
  await p.reload();
  await other.reload();
  await box(p).locator('img').waitFor();
  assert.match(await box(p).innerText(),/30.000đ/);
  await box(other).getByText(/hết hiệu lực/).waitFor();
  assert.equal(await box(other).locator('img').count(),0);
  await a.send(id);
  await box(p).getByText(/Đã nhận cọc 50.000đ · Trả 190.000đ/).waitFor({timeout:15000});
  const paid=await a.detail(id);
  await pay(a.ctx(),'additional',{orderId:id,version:paid.version,amount:30000,reference:'TK-C',verified:true,
    account:paid.deposit.account,occurredAt:new Date().toISOString()});
  await box(p).getByText(/Đã nhận trước 80.000đ · Trả 160.000đ/).waitFor({timeout:15000});
  assert.equal(await box(p).locator('img,button').count(),0);
  assert.equal((await a.jobs()).length,1);
});
