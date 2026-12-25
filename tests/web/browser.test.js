import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {mkdir} from 'node:fs/promises';
import express from 'express';
import {chromium} from 'playwright-core';
import {executablePath} from '../fixture.js';
import {setup,settings} from './setup.js';
import {web} from '../../lib/web/service.js';

const screenshotFolder=new URL('../../test-results/web/',import.meta.url);
async function browser(t,width) {
  const fixture=await setup(t);
  const engine=await chromium.launch({headless:true,executablePath});
  const page=await engine.newPage({viewport:{width,height:width===375?812:768},locale:'vi-VN',
    isMobile:width===375,hasTouch:width===375,reducedMotion:'reduce'});
  page.setDefaultTimeout(15000);
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  t.after(async()=>{await engine.close();assert.deepEqual(errors,[]);});
  const button=name=>page.getByRole('button',{name,exact:true});
  const click=name=>button(name).click();
  await mkdir(screenshotFolder,{recursive:true});
  const shot=async title=>{
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth &&
      [...document.querySelectorAll('dialog[open]')].every(d=>d.scrollWidth<=d.clientWidth+1)),true);
    if (process.env.WEB_SHOTS==='1') await page.screenshot({
      path:fileURLToPath(new URL(title+'-'+width+'.png',screenshotFolder)),animations:'disabled',fullPage:!await page.locator('dialog[open]').count(),
      maskColor:'#203657',mask:[page.locator('#order-token,#receipt-link,.payment-box img,[name="phone"],[name="address"]')]
    });
  };
  return {...fixture,page,button,click,shot,shopUrl:fixture.base+'/shop/?trial=1'};
}
const options={timeout:120000,skip:!executablePath && 'Cần Chrome hoặc Edge'};

for (const width of [375,1366]) {
  test('WEB • '+width+' px khách không tài khoản, đổi giá, mất phản hồi, thử lại và tra cứu đơn riêng',options,async t=>{
    const {page,button,click,shot,ctx,rows,shopUrl}=await browser(t,width);
    const customer='Khách <thử>';
    await page.goto(shopUrl);
    await button('Xem Bộ Gấu hồng').waitFor();
    await shot('catalog');
    assert.equal(await page.getByText('THỰC HÀNH · Dữ liệu giả').count(),1);
    await page.getByLabel('Lọc theo cân nặng').selectOption('11');
    assert.equal(await button('Xem Nón mây').count(),0);
    await click('Xem Bộ Gấu hồng');
    await click('Bảng size');
    await page.getByText('Đo vòng ngực theo áo đang mặc.').waitFor();
    assert.ok(await button('Size 100').isDisabled());
    assert.ok(await button('Size 110').isDisabled());
    assert.equal(await button('Size 120').count(),0);
    await click('Size 90');
    await shot('detail');
    await click('Thêm vào giỏ');
    await click('Liên kết Zalo');
    const url=new URL(await page.getByLabel('Liên kết giỏ hàng').inputValue());
    assert.equal(url.searchParams.get('trial'),'1');
    assert.equal(url.searchParams.get('zalo'),'A01-H-90:1');
    assert.equal(url.searchParams.size,2);
    await page.goto(url.href);
    await button('Tiếp tục đặt hàng').waitFor();
    await page.reload();
    await click('Tiếp tục đặt hàng');
    await click('Điền thông tin mẫu');
    await page.getByLabel('Người nhận',{exact:true}).fill(customer);
    await web(ctx(),'save',settings(1,125000));
    await click('Gửi đơn cho shop');
    await button('Xác nhận giá mới').waitFor();
    assert.ok(await button('Tiếp tục đặt hàng').isDisabled());
    assert.deepEqual(await rows('SELECT id FROM managed_orders'),[]);
    await shot('price');
    await click('Xác nhận giá mới');
    await button('Tiếp tục đặt hàng').click();
    assert.equal(await page.getByLabel('Người nhận',{exact:true}).inputValue(),customer);
    assert.equal(await page.locator('[data-total]').innerText(),'125.000đ');
    await shot('checkout');
    const sent=[];
    await page.route('**/shop/api/order*',async route=>{
      sent.push(route.request().postDataJSON());
      if (sent.length===1) {
        await route.fetch();
        return route.abort('failed');
      }
      return route.continue();
    });
    await button('Gửi đơn cho shop').evaluate(el=>{el.click();el.click();});
    await button('Gửi lại cùng yêu cầu').waitFor();
    assert.equal((await rows('SELECT id FROM managed_orders')).length,1);
    await page.reload();
    await click('Gửi lại cùng yêu cầu');
    await page.getByText('Chờ shop xác nhận',{exact:true}).waitFor();
    assert.equal(sent.length,2);
    assert.deepEqual(sent[0],sent[1]);
    assert.equal((await rows('SELECT id FROM managed_orders')).length,1);
    assert.equal((await rows('SELECT recipient FROM managed_contacts'))[0].recipient,customer);
    assert.equal((await rows('SELECT id FROM print_jobs')).length,0);
    await shot('placed');
    const privateUrl=await page.getByLabel('Liên kết tra cứu riêng').inputValue();
    assert.equal(privateUrl.split('#')[0],shopUrl);
    assert.ok(!privateUrl.includes('DH000001') && !privateUrl.includes('090000'));
    await page.goto(shopUrl);
    await page.reload();
    await page.goto(privateUrl);
    await page.reload();
    await page.getByText('DH000001 · Chờ shop xác nhận').waitFor();
    assert.equal(await page.getByText(customer).count(),0);
    await shot('tracking');
  });
}

test('WEB • 375 px chủ lưu cấu hình và ảnh, nhân viên chép giỏ và nhập Zalo không lộ thông tin',options,async t=>{
  const {page,base,app,ctx,shot,button,click,rows,shopUrl}=await browser(t,375);
  // Isolated admin fixture exercises the component contract without mounting admin on the customer site in production.
  app.use('/fixture-assets',express.static(fileURLToPath(new URL('../../public/web/',import.meta.url))));
  app.get('/fixture-admin',(_,res)=>res.type('html').send(`<!doctype html><html lang="vi"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture-assets/style.css">
    <main></main><script type="module">
      import {render} from '/fixture-assets/index.js';
      const role=location.search==='?staff'?'staff':'owner';
      await render(document.querySelector('main'),{
        role,practice:true,shopUrl:${JSON.stringify(shopUrl)},money:n=>n.toLocaleString('vi-VN')+'đ',
        go:(view,params)=>document.querySelector('main').textContent=view+':'+params.id,
        call:async (group,op,data,requestId)=>{
          const response=await fetch('/fixture-call',{method:'POST',headers:{'content-type':'application/json'},
            body:JSON.stringify({role,op,data,requestId})});
          const result=await response.json();
          if(!response.ok)throw new Error(result.error);
          return result;
        }
      });
    </script></html>`));
  app.post('/fixture-call',express.json({limit:'256kb'}),async(req,res)=>{
    const {role,op,data,requestId}=req.body;
    try {res.json(await web({...ctx(role),requestId},op,data));}
    catch (error) { res.status(400).json({error:error.message}); }
  });
  await page.goto(base+'/fixture-admin');
  await page.getByLabel('Tên hiển thị').fill('Đồ xinh <Bé> & Mây');
  await page.getByLabel('Mô tả').fill('Thử <img src="x" onerror="alert(1)">');
  await page.getByText('Liên hệ và chính sách bán hàng').click();
  await page.getByLabel('Sử dụng thông tin khách').fill('Quy tắc mẫu <script>khongChay()</script>');
  const image=await page.screenshot({clip:{x:10,y:10,width:50,height:50}});
  const large=Buffer.concat([image,Buffer.alloc(8*1024*1024)]);
  await page.locator('input[type=file]').setInputFiles({name:'anh.png',mimeType:'image/png',buffer:large});
  await page.getByAltText('Ảnh mẫu đang chọn').waitFor();
  await click('Xem trước ảnh sản phẩm');
  const compressed=await page.getByAltText('Ảnh xem trước').getAttribute('src');
  assert.ok(compressed.startsWith('data:image/webp;base64,') && compressed.length<=92160);
  await click('Đóng ảnh');
  await shot('settings');
  await click('Lưu cài đặt');
  await page.getByText(/Đã lưu cài đặt/).waitFor();
  await click('Sao chép liên kết sản phẩm');
  const productUrl=await page.getByLabel('Liên kết trên máy này').inputValue();
  assert.equal(new URL(productUrl).searchParams.get('product'),'A01');
  await page.goto(productUrl);
  await page.getByText('Đồ xinh <Bé> & Mây',{exact:true}).waitFor();
  await page.getByText(/Thử <img src/).waitFor();
  assert.equal(await page.locator('img[src="x"]').count(),0);
  assert.equal(await page.locator('.feature img.web-photo').count(),1);
  await click('Đóng');
  await page.getByText('Sử dụng thông tin khách').click();
  await page.getByText('Quy tắc mẫu <script>khongChay()</script>').waitFor();
  await page.goto(base+'/fixture-admin?staff');
  await click('Điền liên hệ mẫu');
  assert.equal(await button('Cấu hình cửa hàng').count(),0);
  await click('+ Thêm vào đơn');
  await click('Sao chép liên kết giỏ');
  const shared=new URL(await page.getByLabel('Liên kết trên máy này').inputValue());
  assert.deepEqual([...shared.searchParams],[['trial','1'],['zalo','A01-H-90:1']]);
  assert.equal(shared.hash,'');
  await shot('zalo');
  await button('Tạo đơn Zalo').evaluate(el=>{el.click();el.click();});
  await click('Mở đơn');
  await page.getByText('order:1').waitFor();
  assert.deepEqual(await rows('SELECT source,status FROM managed_orders'),[{source:'zalo',status:'draft'}]);
});

test('WEB GD4 • tải lại giỏ Zalo giữ số lượng đã sửa và yêu cầu duyệt lại giá',options,async t=>{
  const {page,button,click,ctx,rows,shopUrl}=await browser(t,375);
  await page.goto(shopUrl+'&zalo=N01:1');
  await click('Tăng N01');
  await page.getByText('70.000đ',{exact:true}).first().waitFor();
  const changed=settings(1);
  changed.products[1].variants[0].price=40000;
  await web(ctx(),'save',changed);
  await page.reload();
  await button('Xác nhận giá mới').waitFor();
  assert.ok(await button('Tiếp tục đặt hàng').isDisabled());
  await click('Xác nhận giá mới');
  await page.locator('[data-total]').filter({hasText:'80.000đ'}).waitFor();
  assert.deepEqual(await rows('SELECT id FROM managed_orders'),[]);
});
