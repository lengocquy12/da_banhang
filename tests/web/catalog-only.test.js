import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {once} from 'node:events';
import {chromium} from 'playwright-core';
import {executablePath} from '../fixture.js';
import {setup,settings,order} from './setup.js';
import {web,installShop,readPublic,checkout,checkCart} from '../../lib/web/service.js';
import {configureGuest} from '../../lib/web/edge.js';
import {runtime} from '../../lib/operations/runtime.js';

const browse = ctx=>({...ctx,practice:false,shopUrl:'https://tiemsuakid.com/shop/',
  env:{SHOP_WEB_ENABLED:'1',SHOP_CATALOG_ONLY:'1'}});

test('Cửa hàng chỉ xem • tách bản thử, từ chối cấu hình nhận tiền hoặc đối chiếu',()=>{
  const env={PGHOST:'localhost',PGDATABASE:'da_banhang',PGTESTDATABASE:'example_test',
    PGUSER:'test_app',PGPASSWORD:'fixture',SHOP_TIKTOK_ID:'sample',SHOP_WEB_ENABLED:'1',
    SHOP_CATALOG_ONLY:'1',SHOP_PUBLIC_URL:'https://shop.example.org',SHOP_TRUSTED_PROXY:'127.0.0.1'};
  assert.equal(runtime(env,false).env.SHOP_CATALOG_ONLY,'1');
  assert.equal(runtime(env,true).env.SHOP_CATALOG_ONLY,undefined);
  assert.throws(()=>runtime({...env,PAYOS_ENABLED:'1'},false),/payOS/);
  assert.throws(()=>runtime({...env,PAYOS_RECONCILE:'1'},false),/payOS/);
});

test('Cửa hàng chỉ xem • chỉ hiện SKU đã đăng, giỏ không lập đơn, không công khai nháp chính sách',async t=>{
  const {ctx,rows}=await setup(t);
  const owner=()=>browse(ctx()), customer=()=>browse(ctx('guest'));
  const publish={...settings(1),enabled:false,policy:{contact:'Bản nháp'}};
  await web(owner(),'save',publish);
  const data=await readPublic(customer());
  assert.equal(data.catalogOnly,true);
  assert.equal(data.enabled,false);
  assert.deepEqual(data.products.map(p=>p.code),['A01','N01']);
  assert.ok(!JSON.stringify(data).match(/Bản nháp|A01-H-120|basePrice|accountNumber|deposit/));
  assert.deepEqual((await readPublic(ctx('guest'))).products,[]);
  assert.deepEqual((await checkCart(customer(),{lines:order().lines})).issues,[]);
  await assert.rejects(checkout(customer(),'web',order()),{code:'WEB_CLOSED'});
  await assert.rejects(web(owner(),'save',{...settings(2),enabled:true}),{code:'WEB_CLOSED'});
  assert.deepEqual(await rows('SELECT * FROM managed_orders'),[]);
  assert.deepEqual(await rows('SELECT * FROM order_deposits'),[]);
  assert.deepEqual(await rows('SELECT * FROM pay_qr'),[]);
});

test('Cửa hàng chỉ xem • chặn đơn, tra đơn, thanh toán, webhook ngay từ cổng khách',async t=>{
  const app=express();
  let origin;
  configureGuest(app,{origin:()=>origin,catalogOnly:true});
  app.use((_,res)=>res.sendStatus(200));
  const server=app.listen(0,'127.0.0.1');
  t.after(()=>server.close());
  await once(server,'listening');
  origin='http://localhost:'+server.address().port;
  const post=path=>fetch(origin+path,{method:'POST',headers:{origin}});
  assert.equal((await post('/shop/api/cart')).status,200);
  for(const path of ['/shop/api/order','/shop/api/payment','/shop/api/status','/payos/webhook','/desk-api/session'])
    assert.equal((await post(path)).status,404,path);
  assert.equal((await fetch(origin+'/payos/return/00000000-0000-0000-0000-000000000000')).status,404);
});

test('Cửa hàng chỉ xem • mở cả khi chưa có hàng, chọn hàng được, không hỏi thông tin khách',
  {skip:!executablePath,timeout:90000},async t=>{
  const {ctx,rows}=await setup(t);
  const app=express();
  installShop(app,()=>browse(ctx('guest')));
  const server=app.listen(0,'127.0.0.1');
  t.after(()=>server.close());
  await once(server,'listening');
  const url='http://127.0.0.1:'+server.address().port+'/shop/';
  const engine=await chromium.launch({executablePath,headless:true});
  t.after(()=>engine.close());
  const page=await engine.newPage({reducedMotion:'reduce'});
  page.setDefaultTimeout(5000);
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.on('request',r=>{if(r.method()!=='GET' && !r.url().endsWith('/api/cart'))errors.push(r.url());});
  await rows("UPDATE web_settings SET name='Tiem Sua Kid',enabled=false WHERE channel='one'");
  await page.goto(url);
  await page.getByRole('button',{name:'Xem Bộ Gấu hồng'}).click();
  await page.getByRole('button',{name:'Size 90'}).click();
  await page.locator('#add').click();
  await page.locator('.item').waitFor();
  assert.equal(await page.locator('#proceed,dialog input[name],#submit,#track:visible').count(),0);
  assert.match(await page.locator('dialog').innerText(),/chưa nhận đơn/i);
  await rows("DELETE FROM web_listings WHERE channel='one'");
  for (const width of [375,1366]){
    await page.setViewportSize({width,height:812});
    await page.goto(url);
    await page.getByText('Tiem Sua Kid',{exact:true}).first().waitFor();
    assert.ok(await page.locator('.hero').isVisible());
    assert.doesNotMatch(await page.locator('body').innerText(),/tạm nghỉ|Đặt hàng trực tiếp|payOS/i);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  assert.deepEqual(errors,[]);
});
