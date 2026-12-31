import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdir} from 'node:fs/promises';
import {connect} from 'node:net';
import {once} from 'node:events';
import {resolve} from 'node:path';
import {chromium} from 'playwright-core';
import {executablePath} from '../fixture.js';
import {loadConfig} from '../../lib/orders/database.js';
import {localOwner} from '../../lib/operations/accounts.js';
import {runtime,verifiedDatabase,statusReader} from '../../lib/operations/runtime.js';
import {trialConnection,seedTrial} from '../../lib/operations/trial.js';
import {createPhaseServer} from '../../lib/phase3/server.js';
import {finance} from '../../lib/finance/service.js';
import {orders} from '../../lib/phase3/orders.js';

test('GĐ4 02/09 · nghiệm thu riêng trên PG17, qua điện thoại, hai tab quản lý, giao hàng, COD và mở lại', {timeout:130000},async t=>{
  const env={...loadConfig(),PGACCEPTDATABASE:'da_banhang_phase4_qa_acceptance',TRIAL_TRUSTED_PROXY:'',
    SHOP_BACKUP_DIR:resolve('.runtime/gd4/qa-copy'),SHOP_BACKUP_COPY_DIR:resolve('.runtime/gd4/qa-secondary'),
    TRIAL_PUBLIC_URL:'',TRIAL_WEB_ENABLED:'1',PRACTICE_PORT:'3022',SHOP_PORT:'3023'};
  const cfg=runtime(env,true),db=await verifiedDatabase(cfg,env);
  const info=await db.check();
  assert.equal(info.database_name,'da_banhang_phase4_qa_acceptance');
  assert.equal(info.schema,'shop_acceptance');
  let server,browser;
  t.after(async()=>{await browser?.close();await server?.close();await db.close();});
  const shop=cfg.shop;
  const sql=(s,args=[])=>db.transaction(async tx=>(await tx.query(s,args)).rows,true);
  const user='test_qa',password=randomBytes(20).toString('hex');
  const prior=await sql('SELECT username FROM shop_accounts WHERE channel=$1',[shop]);
  assert(prior.every(a=>a.username===user));
  await localOwner(db,shop,user,password,{reset:prior.length>0});
  const setup=async()=>{
    await seedTrial(db,shop);
    const health={},diagnostics=statusReader(db,cfg,env,health);
    server=createPhaseServer({...cfg,db,health,diagnostics,createConnection:trialConnection});
    await diagnostics(server.ownerContext());
    return server.listen(0,0);
  };
  const {url,shopUrl}=await setup();
  // Các lượt thử trên DB QA giữ nguyên lịch sử. Nhập bổ sung bằng chứng từ khi sắp hết hàng.
  const sku='A01-H-100';
  const stock=await server.store.stockView(shop);
  if(stock.catalog.find(v=>v.sku===sku).available<2) {
    const write=(op,data)=>server.store.stockWrite(shop,{op,id:randomUUID(),data});
    const supplier='QA'+Date.now();
    await write('supplier',{code:supplier,name:'Xưởng thử',version:0,active:true});
    await write('receipt',{id:randomUUID(),version:0,supplier,external:supplier,
      account:'cash',payable:600000,paid:0,inboundPaid:0,fee:0,occurredAt:new Date().toISOString(),
      lines:[{sku,good:10,received:10,pending:0,bad:0,price:60000}]});
  }
  const snapshot=async()=>(await finance(server.ownerContext(),'snapshot')).totals;
  const before=await snapshot();
  const click=(p,name)=>p.getByRole('button',{name,exact:true}).click();
  const issues=[];
  browser=await chromium.launch({executablePath,headless:true});
  const context=await browser.newContext({locale:'vi-VN',viewport:{width:1366,height:880}});
  const desk=await context.newPage(),other=await context.newPage();
  const phone=await browser.newPage({locale:'vi-VN',viewport:{width:375,height:812},hasTouch:true,isMobile:true});
  for(const p of [desk,other,phone]) {
    p.setDefaultTimeout(18000);
    p.on('dialog',d=>{issues.push(d.type());d.dismiss();});
    p.on('pageerror',e=>issues.push(e.name));
  }
  await mkdir('test-results/gd4',{recursive:true});
  const shot=async name=>{
    await desk.screenshot({path:'test-results/gd4/'+name+'.png',animations:'disabled',maskColor:'#16433f',
      mask:[desk.locator('#identity, input[name=phone], input[name=reference], .ds-edit-contact, .ac-row small')]});
  };
  const login=async()=>{
    await desk.goto(url);
    await desk.getByLabel('Tên đăng nhập').fill(user);
    await desk.getByLabel('Mật khẩu').fill(password);
    await click(desk,'Đăng nhập');
    await desk.locator('.shift-work').waitFor();
  };
  await login();
  assert.equal((await context.cookies(shopUrl)).length,0);
  const live=await context.newPage();
  await live.goto(url+'/live?show=live');
  await click(live,'Kết nối');
  await live.waitForSelector('body.selling',{timeout:15000});
  await live.getByText('A01 hồng 90 x2 + N01',{exact:true}).first().waitFor({timeout:12000});
  await live.close();
  await other.goto(url+'#accounts');
  await other.getByText('Phiên đang mở',{exact:true}).waitFor();
  await phone.goto(shopUrl+'/shop/');
  await phone.getByText(/NGHIỆM THU CÔ LẬP/).waitFor();
  for(const name of ['Xem Bộ Gấu','Size 100','Thêm vào giỏ','Tiếp tục đặt hàng','Điền thông tin mẫu'])
    await click(phone,name);
  const receipt=phone.waitForResponse(r=>r.url().endsWith('/api/order'));
  await click(phone,'Gửi đơn cho shop');
  const {code,total}=await (await receipt).json();
  assert.equal(total,120000);
  await phone.getByText('Chờ shop xác nhận',{exact:true}).waitFor();
  const row=desk.locator('.shift-work').getByText(code);
  await row.waitFor();
  await shot('nghiem-thu');
  await desk.locator('.shift-work [data-target=orders]').click();
  await click(desk,'Mở '+code);
  const id=Number(code.slice(2));
  const jobs=()=>sql("SELECT state FROM print_jobs WHERE channel=$1 AND order_id=$2 AND origin='auto'",[shop,id]);
  assert.deepEqual(await jobs(),[]);
  await click(desk,'Xác nhận đơn');
  await desk.locator('.ds-order-print').filter({hasText:'Đã mô phỏng'}).waitFor();
  assert.deepEqual(await jobs(),[{state:'simulated'}]);
  assert.equal((await orders(server.ownerContext(),'detail',{id})).stock.holds.length,1);
  await click(desk,'Bắt đầu soạn');
  await click(desk,'Sẵn sàng giao');
  await desk.locator('.ds-tag:not(table *)').filter({hasText:'Sẵn sàng giao'}).last().waitFor();
  const ref=code+'-QA';
  await desk.getByLabel('Hãng vận chuyển').fill('Hãng mô phỏng');
  await desk.getByLabel('Mã vận đơn').fill(ref);
  await click(desk,'Lưu vận đơn');
  await desk.getByText(/Đã lưu vận đơn/).waitFor();
  await desk.getByLabel('Đã giao hàng cho hãng').check();
  await click(desk,'Ghi bàn giao');
  await desk.getByLabel('Mã chứng từ giao thành công').fill(ref+'-G');
  await desk.getByLabel('Khách đã nhận toàn bộ phần đang giao').check();
  await click(desk,'Ghi giao thành công');
  await click(desk,'Đối soát COD');
  const batch=desk.locator('[data-line="'+id+'"]');
  assert(await batch.locator('[name=pick]').isChecked());
  await batch.getByLabel('Phí giữ lại').fill('10000');
  await desk.getByLabel('Tài khoản nhận').fill('Ngân hàng');
  await desk.getByLabel('Mã giao dịch').fill('COD-'+ref);
  await desk.getByLabel('Thực nhận cả đợt').fill('110000');
  await click(desk,'Xem trước đối soát');
  await desk.getByText('Tối đa được ghi tại thời điểm đã chọn').waitFor();
  await desk.getByLabel(/Đã đối chiếu và thực nhận/).check();
  await shot('doi-soat');
  await click(desk,'Ghi tiền đã nhận');
  await desk.getByText(/Đã ghi nhận tiền về/).waitFor();
  const after=await snapshot();
  assert.equal(BigInt(after.money)-BigInt(before.money),110000n);
  assert.equal(BigInt(after.profit)-BigInt(before.profit),50000n);
  assert.equal(after.cod,before.cod);
  await click(desk,'Tổng quan');
  await desk.getByText(/Tài sản ròng/).first().waitFor();
  await click(desk,'Cài đặt');
  await click(desk,'Vận hành');
  await desk.getByText(/Tình trạng vận hành/).waitFor();
  assert.equal(await desk.getByText('Đang đọc dữ liệu…',{exact:true}).count(),0);
  await shot('van-hanh');
  await click(desk,'Đăng xuất');
  await other.bringToFront();
  await other.getByRole('button',{name:'Đăng nhập'}).waitFor();
  // Hai kết nối TCP mở trước của trình duyệt chưa hề gửi HTTP.
  const idle=await Promise.all([url,shopUrl].map(async address=>{
    const u=new URL(address);
    const connection=connect(Number(u.port),u.hostname==='localhost'?'127.0.0.1':u.hostname);
    t.after(()=>connection.destroy());
    await once(connection,'connect');
    return {closed:once(connection,'close')};
  }));
  await server.close();
  await Promise.all(idle.map(s=>s.closed));
  const {url:restarted}=await setup();
  assert(restarted);
  assert.deepEqual(await snapshot(),after);
  assert.deepEqual(await jobs(),[{state:'simulated'}]);
  assert.equal((await sql('SELECT request_id FROM pay_allocations WHERE channel=$1 AND order_id=$2',[shop,id])).length,1);
  const day=new Date(Date.now()+7*3600000).toISOString().slice(0,10);
  const report=await finance(server.ownerContext(),'day',{day});
  const count=await finance({...server.ownerContext(),requestId:randomUUID()},'count',{day,revision:report.revision,
    stamp:report.stamp,actual:Object.fromEntries(report.accounts.map(a=>[a.key,String(a.expected)])),note:'Đối chiếu dữ liệu giả'});
  assert(count.revision>0);
  assert.deepEqual(issues,[]);
  t.diagnostic('Chốt một món 120.000đ, phí 10.000đ, tăng tiền 110.000đ, lãi 50.000đ. Sau khởi động chỉ có một bill và một phân bổ.');
});
