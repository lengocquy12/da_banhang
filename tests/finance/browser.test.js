import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright-core';
import { executablePath } from '../fixture.js';
import { testDatabase } from '../engine.js';
import { createStore } from '../../lib/orders/store.js';
import { finance } from '../../lib/finance/service.js';

test('FIN UI • kiểm kê, thu chi, điều chỉnh và quỹ trên 375 và 1366 px', {
  skip:!executablePath && 'Cần Chrome hoặc Edge',timeout:120000
},async t=>{
  const db=await testDatabase();
  const store=createStore(db),channel='fin_ui',ctx={actor:'Chủ thử',role:'owner',channel,db};
  const browser=await chromium.launch({executablePath,headless:true});
  t.after(async()=>{await browser.close();await db.close();});
  const command=(op,data)=>({id:randomUUID(),op,data});
  await store.write({channel,roomId:'101'},command('catalog',{
    sku:'B01',code:'B01',name:'Bộ thử',color:'',size:'',active:true,price:120000,aliases:[]}));
  const {stamp,version}=await store.stockView(channel);
  await store.stockWrite(channel,command('open',{version,stamp,startedAt:new Date(Date.now()-3600000).toISOString(),
    lines:[{sku:'B01',cost:60000,good:100}],orders:[],external:[],debts:[]}));
  const page=await browser.newPage({viewport:{width:375,height:812}});
  page.setDefaultTimeout(8500);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.exposeFunction('financeTest',(_group,op,data,id)=>finance({...ctx,requestId:id},op,data));
  await page.route('http://127.0.0.1/**',async route=>{
    const path=new URL(route.request().url()).pathname.slice(1);
    if(!path)return route.fulfill({contentType:'text/html',body:`<!doctype html>
      <html lang="vi"><meta charset="utf-8"><link rel="stylesheet" href="/style.css">
      <style>body{font-family:"Segoe UI",sans-serif;background:#f4f7f8;margin:14px}</style>
      <main></main><script type="module">
      import {render} from '/index.js';
      await render(document.querySelector('main'),{role:'owner',call:window.financeTest});
      </script></html>`});
    if(!['style.css','index.js','ui.js','operations.js','day.js'].includes(path))return route.abort();
    return route.fulfill({contentType:path.endsWith('css')?'text/css':'text/javascript',
      body:await readFile(new URL('../../public/finance/'+path,import.meta.url))});
  });
  const click=name=>page.getByRole('button',{name,exact:true}).click();
  const fill=(name,n)=>page.fill('[name="'+name+'"]',String(n));
  const visible=label=>page.getByText(label,{exact:true}).first().waitFor();
  const layout=async()=>{
    const width=await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth);
    assert.ok(width<=1,'Tràn '+width+' px.');
  };
  await page.goto('http://127.0.0.1/');
  await click('Kiểm kê đầu kỳ');
  await layout();
  await fill('cash',4000000);
  for(const k of ['bank','otherAssets','otherPayables','otherReceivables','withdrawn','contributed'])await fill(k,0);
  await click('Lưu nháp');await visible('Đã lưu nháp.');
  await page.reload();
  await click('Tiếp tục bản nháp');
  assert.equal(await page.inputValue('[name=cash]'),'4000000');
  await click('Xem trước');
  await page.check('[name=verified]');
  await click('Chốt kiểm kê một lần');
  await visible('Đã mở sổ theo số dư thực tế.');
  await layout();
  await click('+ Ghi thu chi');
  await fill('amount',20000);await fill('party','Quảng cáo');await fill('reference','CT-1');
  await page.check('[name=verified]');await click('Ghi sổ');
  await visible('Đã ghi sổ. Xem chứng từ để kiểm tra.');
  await layout();
  await page.getByRole('button',{name:/CT-1/}).click();
  await click('Điều chỉnh');
  await fill('reference','DC-1');await fill('note','Ghi nhầm');
  await page.check('[name=verified]');await click('Xác nhận đảo phiếu');
  await visible('Đã ghi sổ. Xem chứng từ để kiểm tra.');
  await click('Công nợ');
  await layout();
  await click('Quỹ');
  const config={purchase:50,operations:10,marketing:10,reserve:15,personal:15};
  for(const [k,n] of Object.entries(config)) {await fill('rate-'+k,n);await fill('fund-'+k,n*50000);}
  await fill('minimumReserve',100000);await fill('upcoming',0);
  await click('Xem trước');await visible('Cân đối nhập và rút');
  await layout();
  await click('Lưu cấu hình');await visible('Đã lưu cấu hình quỹ. Không có chuyển tiền.');
  await click('Chốt ngày');
  await page.getByLabel('Thực đếm Tiền mặt').fill('3999999');
  await page.getByLabel('Thực đếm Ngân hàng').fill('0');
  await fill('countNote','Cần kiểm tra lại một đồng.');
  await click('Lưu kiểm đếm');await visible('Đã lưu lần kiểm đếm 1. Tiền trong sổ giữ nguyên.');
  await visible('Lệch -1đ');
  await layout();
  const download=page.waitForEvent('download');
  await click('Xuất bảng đối chiếu');
  assert.match((await download).suggestedFilename(),/^kiem-dem-\d{4}-\d\d-\d\d\.csv$/);
  await click('Tổng quan');
  for(const width of [375,1366]) {
    await page.setViewportSize({width,height:812});await layout();
    if(process.env.LIVE_TEST_SCREENSHOTS==='1') {
      await mkdir('test-results',{recursive:true});
      await page.screenshot({path:'test-results/finance-'+width+'.png',fullPage:true});
    }
  }
  const {totals}=await finance(ctx,'snapshot');
  assert.equal(totals.money,'4000000');
  assert.equal(totals.profit,'0');
  assert.equal(totals.netAssets,'10000000');
  assert.deepEqual(errors,[]);
});
