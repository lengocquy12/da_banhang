import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {chromium} from 'playwright-core';
import {testSource,executablePath} from '../fixture.js';
import {testDatabase} from '../engine.js';
import {localOwner} from '../../lib/operations/accounts.js';
import {createPhaseServer} from '../../lib/phase3/server.js';
import {createSimulator} from '../../lib/print/simulator.js';
import {finance} from '../../lib/finance/service.js';

test('Tài chính • đổi tab tại chỗ, giữ nháp trước và sau mở sổ, Cửa hàng ở menu chính', {
  timeout:90000,skip:!executablePath&&'Cần Chrome hoặc Edge'
},async t=>{
  const raw=await testDatabase(),shop='tabs_test',password=randomUUID();
  const db={target:'acceptance',transaction:raw.transaction.bind(raw)};
  await localOwner(db,shop,'owner',password);
  const {createConnection}=testSource();
  const server=createPhaseServer({db,shop,createConnection,printOptions:{printer:createSimulator()}});
  const {url}=await server.listen(0,0);
  const browser=await chromium.launch({executablePath,headless:true,args:['--disable-gpu']});
  t.after(async()=>{await browser.close();await server.close();await raw.close();});
  const p=await browser.newPage({locale:'vi-VN',viewport:{width:1366,height:800}});
  p.setDefaultTimeout(7500);
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  const nav=p.locator('nav[aria-label="Tài chính"]');
  const tab=async name=>{
    await nav.getByRole('button',{name,exact:true}).click();
    await nav.locator('[aria-current=page]').filter({hasText:name}).waitFor();
  };
  const snap=()=>finance(server.ownerContext(),'snapshot');
  const photo=async name=>{
    if(process.env.DESK_SHOTS==='1')await p.screenshot({path:'test-results/desk/finance-'+name+'.png',fullPage:true});
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  };
  await p.goto(url+'/#finance');
  await p.fill('[name=username]','owner');
  await p.fill('[name=password]',password);
  await p.getByRole('button',{name:'Đăng nhập'}).click();
  await nav.waitFor();
  const bar=await nav.elementHandle();
  const samePage=async()=>{
    assert.ok(await bar.evaluate(node=>node.isConnected),'Phải giữ nguyên thanh tab Tài chính');
    assert.equal(await p.getByRole('button',{name:/Về Tài chính/}).count(),0);
    assert.equal(await p.innerText('#page-title'),'Tài chính');
    assert.equal(await p.locator('#menu [aria-current=page]').getAttribute('data-view'),'finance');
  };
  const initial=await snap();
  const panels=new Set([await p.locator('.fin .fn-card').first().innerText()]);
  for(const label of ['Sổ thu chi','Công nợ','Quỹ','Chốt ngày']){
    await tab(label);
    const card=p.locator('.fin .fn-card').first();
    panels.add(await card.innerText());
    assert.equal(await card.locator('h3').first().innerText(),label);
    assert.equal(await p.locator('.fin input').count(),0);
  }
  assert.equal(panels.size,5);
  assert.equal((await snap()).version,initial.version);
  await photo('day');
  await tab('Sổ thu chi');
  await photo('ledger');
  await tab('Đối soát COD');
  await p.locator('.py-pay .py-card').first().waitFor();
  await samePage();
  assert.ok(await p.isVisible('#menu [data-view=finance].active'));
  await photo('cod');
  await tab('Sổ thu chi');
  await samePage();
  await tab('Kiểm kê đầu kỳ');
  await p.fill('[name=cash]','432000');
  await p.setViewportSize({width:375,height:812});
  await tab('Cần đối chiếu');
  await p.getByText('Chưa có giao dịch cần kiểm tra.').waitFor();
  await samePage();
  await photo('review');
  await tab('Đối soát COD');
  await p.getByText('Cần có vận đơn để đối soát').waitFor();
  await samePage();
  await p.reload();
  await p.getByText('Cần có vận đơn để đối soát').waitFor();
  await tab('Kiểm kê đầu kỳ');
  await p.locator('[name=cash]').waitFor();
  assert.equal(await p.inputValue('[name=cash]'),'432000');
  const saved=await snap();
  assert.equal(saved.opened,false);
  assert.equal(saved.version,initial.version+1);
  assert.equal(Number(saved.draft.cash),432000);
  await p.goto(url+'/#pay?tab=review');
  await p.getByText('Chưa có giao dịch cần kiểm tra.').waitFor();
  await tab('Tổng quan');
  assert.equal((await snap()).version,saved.version);
  // Only the isolated test shop posts an opening entry.
  await tab('Kiểm kê đầu kỳ');
  for(const key of ['bank','otherAssets','otherPayables','otherReceivables','withdrawn','contributed'])
    await p.fill('[name='+key+']','0');
  await p.getByRole('button',{name:'Xem trước',exact:true}).click();
  await p.check('[name=verified]');
  await p.getByRole('button',{name:'Chốt kiểm kê một lần'}).click();
  await p.locator('.fn-summary').waitFor();
  const opened=await snap();
  assert.equal(opened.opened,true);
  await tab('Sổ thu chi');
  await p.getByRole('button',{name:'+ Ghi thu chi',exact:true}).waitFor();
  await tab('Công nợ');
  await p.locator('h3').filter({hasText:'Cần đối chiếu'}).first().waitFor();
  await tab('Quỹ');
  await p.fill('[name=minimumReserve]','12000');
  await tab('Đối soát COD');
  await p.getByText('Cần có vận đơn để đối soát').waitFor();
  await tab('Quỹ');
  await p.waitForSelector('[name=minimumReserve]');
  assert.equal(await p.inputValue('[name=minimumReserve]'),'12000');
  await tab('Chốt ngày');
  await p.locator('[name=countNote]').waitFor();
  await tab('Kiểm kê đầu kỳ');
  await p.getByText('Đã chốt đầu kỳ',{exact:true}).waitFor();
  assert.equal((await snap()).version,opened.version);
  for(const width of [375,1366]){
    await p.setViewportSize({width,height:width===375?812:850});
    const menu=async view=>{
      if(await p.isVisible('#hamburger'))await p.click('#hamburger');
      await p.click('#menu [data-view='+view+']');
      await p.locator('#menu [data-view='+view+'][aria-current=page]').waitFor({state:'attached'});
    };
    await menu('settings');
    await p.locator('.ds-settings').waitFor();
    assert.equal(await p.locator('[data-target=web]').count(),0);
    await menu('web');
    await p.locator('.web-admin').waitFor();
    assert.equal(await p.innerText('#page-title'),'Cửa hàng');
    assert.equal(await p.locator('#menu [data-view=stock] + [data-view=web]').count(),1);
    await photo('web-'+width);
    await p.getByRole('button',{name:'Thêm sản phẩm',exact:true}).click();
    await p.locator('[data-product-form]').waitFor();
    await menu('finance');
    await nav.waitFor();
  }
  assert.equal((await snap()).version,opened.version);
  assert.deepEqual(errors,[]);
});
