import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,mkdtemp} from 'node:fs/promises';
import {randomBytes,randomUUID} from 'node:crypto';
import {chromium} from 'playwright-core';
import {executablePath} from '../fixture.js';
import {testDatabase} from '../engine.js';
import {latest} from '../../lib/orders/migrations.js';
import {postgresDatabase} from '../../lib/orders/database.js';
import {createPractice} from '../../lib/orders/practice.js';
import {devices,approve} from '../../lib/phase3/access.js';
import {createPhaseServer} from '../../lib/phase3/server.js';
import {context} from '../../lib/phase3/context.js';
import {demo} from '../../lib/phase3/demo.js';
import {io} from 'socket.io-client';

async function setup(t) {
  let db;
  if(process.env.ORDER_PG_TEST==='1') {
    db=postgresDatabase('test');
    assert.equal((await db.check()).schema,'shop_tests');
  } else {
    const mem=await testDatabase();
    db={target:'test',transaction:fn=>mem.transaction(fn),close:()=>mem.close()};
  }
  db={...db,target:'practice',check:async()=>({migration:latest})};
  const practice=await createPractice(db);
  await mkdir('test-results/phase3',{recursive:true});
  const folder=await mkdtemp('test-results/phase3/pair-');
  const access=devices(folder);
  const server=createPhaseServer({db,practice,access});
  t.after(async()=>{await server.close();await practice.close();});
  const {url,shopUrl}=await server.listen(0,0);
  const owner=(channel='shop_tap')=>context(db,channel,{role:'owner',actor:'Admin',store:practice.store,register:practice.register});
  const {roomId}=await demo(owner(),'new',{kind:'showcase'});
  const channel=practice.channelFor(roomId);
  for(let step=1;step<=3;step++)assert.ok((await demo(owner(channel),'step',{step})).match);
  return {db,practice,roomId,channel,access,folder,shopUrl,url};
}
const body=(url,device,data,session=false)=>fetch(url+'/desk-api/'+(session?'session':'call'),{
  method:'POST',headers:{origin:url,'content-type':'application/json','x-shop-device':device},body:JSON.stringify(data)
});
test('GĐ3 • tách trang khách, phiên chủ, nhân viên và Socket.IO',async t=>{
  const {url,shopUrl,folder,roomId}=await setup(t);
  const device=randomBytes(32).toString('hex');
  const ask=(group,op,data={})=>body(url,device,{group,op,data,room:roomId,requestId:randomUUID()});
  assert.equal((await ask('report','snapshot')).status,401);
  assert.equal((await fetch(shopUrl+'/desk-api/call')).status,404);
  assert.equal((await fetch(shopUrl+'/socket.io/')).status,404);
  assert.equal((await fetch(shopUrl+'/lib/finance/service.js')).status,404);
  assert.equal((await fetch(shopUrl+'/payos/webhook',{method:'POST'})).status,404);
  const {code}=await (await body(url,device,{room:roomId},true)).json();
  approve(code,'staff',folder);
  assert.throws(()=>approve(code,'owner',folder));
  assert.equal((await body(url,device,{room:'101'},true)).status,403);
  assert.equal((await body(url,device,{room:'101',group:'orders',op:'list',data:{},requestId:randomUUID()})).status,403);
  for(const group of ['pay','report','finance','demo'])assert.equal((await ask(group,'snapshot')).status,403);
  assert.equal((await ask('web','save')).status,403);
  assert.notEqual((await ask('finance','snapshot',{role:'owner'})).status,200);
  const {result:list}=await (await ask('orders','list')).json();
  const {result:order}=await (await ask('orders','detail',{id:list[0].id})).json();
  assert.equal(order.source,'web');
  assert.doesNotMatch(JSON.stringify(order),/cost|stockVersion|pricePaid|actor|reference|payable|ledger|good_value/i);
  const client=io(url,{transports:['websocket'],extraHeaders:{Origin:url},auth:{device,room:roomId},reconnection:false});
  try {
    const blocked=await new Promise(resolve=>{client.on('connect',()=>resolve(false));client.on('connect_error',()=>resolve(true));});
    assert.ok(blocked);
  } finally {client.close();}
  const {result}=await (await ask('web','options')).json();
  const v=result.products[0].variants[0];
  const request={group:'web',op:'zalo',room:roomId,requestId:randomUUID(),data:{
    contact:{recipient:'Mẫu',phone:'0900000001',address:'Địa chỉ thử'},
    lines:[{sku:v.sku,quantity:1,price:v.price}]}};
  const a=await (await body(url,device,request)).json();
  const b=await (await body(url,device,request)).json();
  assert.ok(a.result.orderId);assert.equal(a.result.orderId,b.result.orderId);
  assert.equal((await ask('orders','staff',{id:a.result.orderId,version:1,draftVersion:0,op:'confirm',action:{verified:true}})).status,200);
  assert.equal((await ask('orders','staff',{id:a.result.orderId,version:2,draftVersion:0,op:'receive',action:{}})).status,403);
  await body(url,device,{disconnect:true},true);
  assert.equal((await ask('orders','list')).status,401);
});
test('GĐ3 • Chrome 375 và 1366 px, hai cổng, sáu bước qua quản lý, khách, chi tiết và LIVE',
  {skip:!executablePath,timeout:180000},async t=>{
  const {url,shopUrl,roomId,folder,db,channel}=await setup(t);
  const browser=await chromium.launch({executablePath,headless:true});
  const errors=[];
  t.after(async()=>{await browser.close();assert.deepEqual(errors,[]);});
  const p=await browser.newPage({locale:'vi-VN',viewport:{width:1366,height:850},reducedMotion:'reduce'});
  p.setDefaultTimeout(16000);
  p.on('pageerror',e=>errors.push(e.message));
  p.on('response',r=>{if(r.status()>=400 && !r.url().endsWith('favicon.ico'))errors.push(r.status()+' '+new URL(r.url()).pathname);});
  const page=path=>p.goto(url+'/?phien='+roomId+'#'+path);
  const snap=async name=>{
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true,name);
    if(process.env.PHASE3_SHOTS==='1')
      await p.screenshot({path:'test-results/phase3/'+name+'-'+p.viewportSize().width+'.png',animations:'disabled',fullPage:true});
  };
  await page('report');
  await p.waitForSelector('#pair-code');
  approve(await p.locator('#pair-code').textContent(),'owner',folder);
  await p.waitForSelector('.rp-hero');
  assert.match(await p.locator('.rp-report').innerText(),/10\.120\.000/);
  for(const width of [1366,375]) {
    await p.setViewportSize({width,height:width===375?812:850});
    for(const [view,selector] of [['report','.rp-hero'],['finance','text=Kiểm kê đầu kỳ'],['pay','.py-card'],['web','.web-admin'],['orders','.ds-open']]) {
      await page(view);
      await p.waitForSelector(selector);
      await snap(view);
    }
    await p.locator('.ds-open').first().click();
    await p.waitForSelector('[data-live]');
    await snap('order');
    await p.locator('[data-live]').click();
    await p.locator('#management[open] .order-intro').waitFor();
    assert.equal(new URL(p.url()).pathname,'/');
    assert.equal(new URL(p.url()).searchParams.get('phien'),roomId);
    assert.equal(await p.locator(':modal').count(),0);
    assert.match(await p.locator('#management').innerText(),/Website/);
    await snap('manage');
    await p.getByRole('button',{name:'Đối soát COD',exact:true}).click();
    await p.locator('.py-batch input[name=pick]:checked').waitFor();
    await p.goto(shopUrl+'/shop/?trial='+roomId);
    await p.getByRole('button',{name:'Xem Bộ Gấu',exact:true}).waitFor();
    await snap('store');
  }
  await page('demo');
  await p.locator('button[data-new="capital"]').click();
  for(let step=1;step<=6;step++) {
    await p.locator('#next-step').filter({hasText:step+'/6'}).click();
    await p.locator('.ds-tag').filter({hasText:step+'/6 khớp'}).waitFor();
  }
  await snap('demo');
  await p.setViewportSize({width:1366,height:850});
  await snap('demo');
  const trial=new URL(p.url()).searchParams.get('phien');
  assert.notEqual(roomId,trial);
  await p.reload();
  await p.getByText('6/6 khớp').waitFor();
  await p.locator('button[data-new=showcase]').click();
  await p.waitForSelector('.rp-hero');
  assert.match(await p.locator('.rp-report').innerText(),/10\.120\.000/);
  await p.locator('[data-view=orders]').click();
  await p.locator('.ds-open').first().waitFor();
  assert.equal(await p.locator('.ds-open').count(),2);
  await p.goto(url+'/live?phien='+roomId+'&show=stock');
  await p.getByText('Tồn kho',{exact:true}).first().waitFor();
  await p.locator('.st-tab[data-page=opening]').waitFor({state:'hidden'});
  assert.equal(await db.transaction(async tx=>(await tx.query("SELECT count(*)::int n FROM print_jobs WHERE channel=$1 AND origin='auto' AND state='simulated'",[channel])).rows[0].n,true),1);
});
