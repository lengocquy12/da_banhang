import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright-core';
import {createLiveServer} from '../lib/server.js';
import {createPractice} from '../lib/orders/practice.js';
import {latest} from '../lib/orders/migrations.js';
import {createSimulator} from '../lib/print/simulator.js';
import {testDatabase} from './engine.js';
import {executablePath} from './fixture.js';

const opts={timeout:120000,skip:!executablePath && 'Cần Chrome hoặc Edge'};
const images=process.env.LIVE_TEST_SCREENSHOTS==='1';
const samples=images || process.env.BILL_SAMPLE==='1';
const privateData=/0900000011|Địa chỉ thử|Khách mẫu|Giao buổi tối|Đóng gói riêng|THU-01|Quỹ thử|Tin riêng|Khách cần bản mới/;
const button=(p,name)=>p.getByRole('button',{name,exact:true});
const click=(p,name)=>button(p,name).click();
const see=(p,text)=>p.locator('#management').getByText(text,{exact:true}).first().waitFor();
const cmd=(op,data)=>({id:randomUUID(),op,data});
async function until(check,message) {
  const end=Date.now()+12000;
  while(!await check()) {
    if(Date.now()>end)assert.fail(message);
    await delay(30);
  }
}
async function layout(p) {
  const spills=await p.evaluate(()=>[document.documentElement,...document.querySelectorAll(
    '#management,#manage-body,.bill-status,.bill-controls,.bill-paper,.bill-paper *')]
    .filter(n=>n.clientWidth && n.scrollWidth>n.clientWidth+1).map(n=>n.id||n.className));
  assert.deepEqual(spills,[]);
}

// Kể cả trong test:pg, bài thao tác THỰC HÀNH có DB riêng trong RAM, không chạm máy in Windows.
async function start(t,width) {
  if(samples)await mkdir('test-results',{recursive:true});
  const db=await testDatabase();
  const practice=await createPractice({target:'practice',check:async()=>({migration:latest}),
    transaction:fn=>db.transaction(fn),close:()=>db.close()});
  const fake=createSimulator();
  const server=createLiveServer({practice,printer:fake});
  const errors=[],dialogs=[],prints=[];
  let instance;
  // Ngắt cả hai tab trước khi chờ HTTP đóng để tránh socket đang nối lại giữ máy chủ thử.
  t.after(async()=>{
    try {await instance?.close();}
    finally {
      try {await server.close();}
      finally {await practice.close();}
    }
    assert.deepEqual(errors,[]);
  });
  const url=await server.listen(0);
  instance=await chromium.launch({executablePath,headless:true});
  const legacy={name:'shop.bill.v1.practice',value:JSON.stringify({size:'58',auto:true})};
  const ctx=await instance.newContext({viewport:{width,height:width===375?812:768},timezoneId:'America/New_York',
    storageState:{cookies:[],origins:[{origin:url,localStorage:[legacy]}]}});
  ctx.setDefaultTimeout(12000);
  ctx.on('page',p=>{
    p.on('dialog',d=>{dialogs.push(d.message());return d.accept();});
    p.on('pageerror',e=>errors.push(e.message));
  });
  // Giữ bộ đếm qua F5 và cả sau khi đóng tab. Chụp đúng DOM tại thời điểm gọi in.
  await ctx.exposeFunction('capturePrint',data=>prints.push(data));
  await ctx.addInitScript(()=>{
    window.print=()=>{
      const target=document.querySelector('#print-sheet');
      window.lastSheet=target.cloneNode(true);
      window.capturePrint({size:target.dataset.bill,text:target.textContent});
      if(window.failPrint)throw Error('Không mở được máy in');
    };
  });
  const p=await ctx.newPage();
  await p.goto(url);
  const jobs=async()=>(await db.query("SELECT order_id,version,origin,state,attempts FROM print_jobs WHERE channel='shop_tap' AND origin<>'test' ORDER BY version,origin")).rows;
  return {p,ctx,store:practice.store,fake,jobs,prints,dialogs};
}

async function configure({p,fake},size) {
  await p.click('#manage-open');
  await p.click('#printer-open');
  await p.waitForSelector('#printer-device option[value="simulator"]',{state:'attached'});
  assert.equal(await p.inputValue('#printer-device'),'');
  assert.ok(await p.isDisabled('#printer-test'));
  assert.equal(await p.isChecked('#printer-auto'),false);
  await p.selectOption('#printer-device','simulator');
  await p.selectOption('#printer-paper',String(size));
  assert.ok(await p.isDisabled('#printer-save'));
  assert.equal(fake.calls.length,0);
  await p.click('#printer-test');
  await p.waitForSelector('#printer-status[data-state="simulated"]');
  await p.locator('.bill-simulation .bill-paper').filter({hasText:'IN THỬ'}).waitFor();
  assert.equal(fake.calls.length,1);
  assert.equal(fake.calls[0].device.id,'simulator');
  assert.equal(fake.calls[0].paper,size);
  assert.match(JSON.stringify(fake.calls[0].rows),/IN THỬ/);
  assert.equal(fake.calls[0].rows.filter(r=>r.kind==='edge').length,2);
  assert.ok(await p.isDisabled('#printer-auto'));
  await p.selectOption('#printer-paper',size===58?'80':'58');
  assert.ok(await p.isDisabled('#printer-verified'));
  await p.selectOption('#printer-paper',String(size));
  await p.check('#printer-verified');
  await p.check('#printer-auto');
  await p.click('#printer-save');
  await p.waitForSelector('#printer-pause');
  await layout(p);
  if(images)await p.screenshot({path:'test-results/printer-'+size+'.png'});
  await p.click('#manage-close');
}
async function scenario(p) {
  const from=p.url();
  await click(p,'Thử xác nhận và cọc');
  await p.waitForURL(u=>u.href!==from && u.searchParams.has('phien'));
  await p.locator('#value').filter({hasText:'240.000đ'}).waitFor();
  return {channel:'shop_tap',roomId:new URL(p.url()).searchParams.get('phien')};
}
async function open(p) {
  await p.click('#manage-open');
  await p.locator('.manage-order').first().click();
}
async function draft(p,auto,quick=false) {
  if(quick) {
    await p.locator('.order-entry').first().click();
    await click(p,'Chốt và in');
  } else await open(p);
  await see(p,'Ước tính 240.000đ');
  await p.locator('.bill-status[data-auto="'+auto+'"]').filter({hasText:'Tự in khi xác nhận'}).waitFor();
  assert.equal(await p.locator('#bill-auto,#printer-auto').count(),0);
  await layout(p);
}
async function contact(p) {
  await p.fill('#recipient','Khách mẫu');
  await p.fill('#phone','0900000011');
  await p.fill('#address','Địa chỉ thử');
  await p.fill('#note','Giao buổi tối');
  await click(p,'Lưu thông tin');
  await see(p,'Đã lưu thông tin');
}
async function deposit(p) {
  await click(p,'Ghi nhận tiền đã nhận');
  await p.fill('#amount','50000');
  await p.selectOption('#method','bank');
  await p.fill('#account','Quỹ thử');
  await p.fill('#reference','THU-01');
  await p.check('#verified');
  await click(p,'Lưu khoản thu');
  await see(p,'Còn thu 190.000đ');
}
async function simulation(p,origin) {
  await p.locator('#print-status[data-state="simulated"]').filter({hasText:'Mô phỏng · Chưa gửi máy in'}).waitFor();
  if(!await p.locator('#print-history').evaluate(n=>n.open))await p.click('#print-history summary');
  const paper=p.locator('.print-job[data-origin="'+origin+'"][data-state="simulated"] .bill-simulation .bill-paper');
  await paper.waitFor();
  await layout(p);
  return paper;
}
function sample(text,order) {
  assert.doesNotMatch(text,privateData);
  const compact=text.replace(/\s/g,'');
  const timeVN=new Date(new Date(order.history[0].at).getTime()+7*3600000).toISOString().slice(11,16);
  for(const expected of ['THỰC HÀNH · DỮ LIỆU GIẢ','@shop_tap','PHIẾU BÁN HÀNG',order.code+'-V'+order.version,
    '#001',timeVN,'Bộ Gấu','Hồng','size 90','TAP-BO-90','2 × 65.000đ','130.000đ','Áo khoác','Kem','size 100','TAP-AO-100',
    '1 × 110.000đ','Tổng 3 món240.000đ',order.net?'Còn thu190.000đ':'Còn thu240.000đ','Cảm ơn','Không phải hóa đơn']) {
    assert.ok(compact.includes(expected.replace(/\s/g,'')),expected+' thiếu trên bill '+text);
  }
  assert.match(compact,order.net?/Đãnhận(ròng)?50\.000đ/:/Đãnhận(ròng)?0đ/);
}
async function checkSimulation(p,fake,order,size,origin) {
  const paper=await simulation(p,origin);
  const call=fake.calls.at(-1);
  assert.equal(call.device.id,'simulator');
  assert.equal(call.paper,size);
  const text=call.rows.map(r=>r.text+(r.right??'')).join('');
  sample(text,order);
  assert.equal(await paper.textContent(),text);
  assert.equal(text.includes('BẢN IN LẠI'),origin==='reprint');
  if(images)await paper.screenshot({path:'test-results/print-'+origin+'-'+size+'.png'});
}

async function reprint(p) {
  await p.click('#reprint-open');
  await p.click('#reprint-submit');
  await p.locator('#manage-alert').filter({hasText:'lý do'}).waitFor();
  await p.fill('#reprint-reason','Khách cần bản mới');
  await p.click('#reprint-submit');
  await p.locator('#manage-alert').filter({hasText:'Kiểm tra'}).waitFor();
  await p.check('#reprint-checked');
  await p.dblclick('#reprint-submit');
  await p.waitForSelector('.print-job[data-origin="reprint"][data-state="simulated"]',{state:'attached'});
}
const job=(order,origin)=>({order_id:order.id,version:order.version,origin,state:'simulated',attempts:1});

test('PRINT • 375 px, PRINT-01 đã bật, bấm đôi và hai tab xác nhận, cọc, in lại đúng một bản',opts,async t=>{
  const app=await start(t,375);
  const {p,ctx,store,fake,jobs,prints,dialogs}=app;
  await configure(app,58);
  const room=await scenario(p);
  const detail=()=>store.managedDetail(room,'u:11');
  await draft(p,true);
  await click(p,'Xác nhận đơn');
  await p.locator('#manage-alert').filter({hasText:'địa chỉ'}).waitFor();
  await contact(p);
  const b=await ctx.newPage();
  await b.goto(p.url());
  await draft(b,true);
  assert.deepEqual(await jobs(),[]);
  assert.equal(fake.calls.length,1); // Chỉ tờ IN THỬ.

  // Cả hai tab gửi trên cùng phiên bản trước khi một trong hai nhận thông báo đã lưu.
  const manage=store.manage,gate=Promise.withResolvers(),ids=[];
  store.manage=async(...args)=>{
    if(args[1].op==='confirm'){ids.push(args[1].id);await gate.promise;}
    return manage(...args);
  };
  try {
    await Promise.all([button(p,'Xác nhận đơn').dblclick(),click(b,'Xác nhận đơn')]);
    await until(()=>ids.length>=2,'Cần yêu cầu xác nhận từ cả hai tab');
  } finally {gate.resolve();store.manage=manage;}
  await Promise.all([see(p,'Đã xác nhận'),see(b,'Đã xác nhận')]);
  assert.equal(ids.length,2);
  assert.notEqual(ids[0],ids[1]);
  const first=await detail();
  assert.equal(first.history.filter(r=>r.op==='confirm').length,1);
  await checkSimulation(p,fake,first,58,'auto');
  assert.deepEqual(await jobs(),[job(first,'auto')]);
  assert.equal(fake.calls.length,2);
  await deposit(p);
  await see(b,'Còn thu 190.000đ');
  assert.equal(fake.calls.length,2);
  const paid=await detail();
  await reprint(p);
  await checkSimulation(p,fake,paid,58,'reprint');
  await click(p,'Xem bill');
  await p.waitForSelector('.bill-preview .bill-paper');
  for(const size of ['58','80','A5','A4']) {
    await p.selectOption('#bill-size',size);
    await p.waitForSelector('.bill-preview [data-size="'+size+'"]');
    await layout(p);
  }
  await b.reload();
  await open(b);
  await see(b,'Còn thu 190.000đ');
  assert.deepEqual(await jobs(),[job(first,'auto'),job(paid,'reprint')]);
  assert.equal(fake.calls.length,3);
  assert.deepEqual(dialogs,[]);
  assert.deepEqual(prints,[]);
  assert.deepEqual(await detail(),paid);
});

test('PRINT • 1366 px, Chốt và in, đóng tab sau commit trước ACK, gửi khi không còn trình duyệt',opts,async t=>{
  const app=await start(t,1366);
  const {p,ctx,store,fake,jobs,prints,dialogs}=app;
  await configure(app,80);
  const room=await scenario(p),url=p.url();
  await draft(p,true,true);
  await contact(p);
  await p.waitForSelector('.bill-status[data-auto="true"]');
  const manage=store.manage,send=fake.send,gate=Promise.withResolvers();
  let saved;
  // Trì hoãn cả ACK lẫn bộ giả lập để không phụ thuộc tốc độ của worker trên máy chạy test.
  store.manage=async(...args)=>{
    saved=await manage(...args);
    await gate.promise;
    return saved;
  };
  fake.send=async data=>{await gate.promise;return send(data);};
  try {
    await click(p,'Xác nhận đơn');
    await until(()=>saved?.status==='confirmed','Đơn chưa được commit');
    await p.close();
    assert.equal(ctx.pages().length,0);
    assert.equal(fake.calls.length,1);
  } finally {gate.resolve();store.manage=manage;}
  await until(async()=>(await jobs())[0]?.state==='simulated','Chưa gửi bill khi đã đóng tab');
  const detail=()=>store.managedDetail(room,'u:11');
  const first=await detail();
  assert.deepEqual(await jobs(),[job(first,'auto')]);
  assert.equal(fake.calls.length,2);
  const b=await ctx.newPage();
  await b.goto(url);
  await open(b);
  await see(b,'Đã xác nhận');
  await checkSimulation(b,fake,first,80,'auto');
  await deposit(b);
  const paid=await detail();
  await reprint(b);
  await checkSimulation(b,fake,paid,80,'reprint');
  assert.deepEqual(dialogs,[]);
  assert.deepEqual(prints,[]);
  await browserBills(b,prints,paid);
  await click(b,'Xem trước');
  await b.selectOption('#slip-version',String(first.version));
  await b.locator('.slip-paper').filter({hasText:'BẢN CŨ'}).waitFor();
  await click(b,'In');
  await until(()=>prints.length===5,'Chưa mở in phiếu nội bộ');
  assert.equal(prints[4].size,undefined);
  assert.match(prints[4].text,/BẢN CŨ.*Phiếu soạn hàng.*Còn thu 240\.000đ/);
  assert.doesNotMatch(prints[4].text,/PHIẾU BÁN HÀNG|0900000011/);
  assert.deepEqual(await jobs(),[job(first,'auto'),job(paid,'reprint')]);
  assert.equal(fake.calls.length,3);
  assert.deepEqual(await detail(),paid);
});

// Dùng bản sao tại window.print vì ứng dụng dọn sạch #print-sheet ngay sau khi đóng hộp thoại.
async function browserBills(p,prints,order) {
  await click(p,'Xem bill');
  await p.waitForSelector('.bill-preview .bill-paper');
  for(const [size,mm,margin] of [['58',58,5],['80',80,5],['A5',148,12],['A4',210,18]]) {
    await p.selectOption('#bill-size',size);
    await p.waitForSelector('.bill-preview [data-size="'+size+'"]');
    await layout(p);
    const n=prints.length;
    await click(p,'In bill');
    await until(()=>prints.length>n,'Chưa mở in bill '+size);
    assert.equal(prints[n].size,size);
    sample(prints[n].text,order);
    assert.equal(await p.locator('#print-sheet').textContent(),'');
    await p.evaluate(()=>{
      document.querySelector('#print-sheet').replaceWith(window.lastSheet);
      document.body.classList.add('printing-order');
    });
    await p.emulateMedia({media:'print'});
    assert.equal(await p.locator('#management').isVisible(),false);
    const file='test-results/bill-'+size;
    const pdf=await p.pdf({preferCSSPageSize:true,path:samples?file+'.pdf':undefined});
    const meta=pdf.toString('latin1');
    assert.equal(meta.match(/\/Type\s*\/Page\b/g)?.length,1,'Số trang của bill '+size);
    const width=Number(meta.match(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)/)?.[1])*25.4/72;
    assert.ok(Math.abs(width-mm)<1,'Khổ '+size+' rộng '+width+' mm');
    if(images) {
      // Media print ở màn hình dùng bề rộng viewport. Chụp vùng chữ theo đúng lề của @page.
      const viewport=p.viewportSize();
      await p.setViewportSize({...viewport,width:Math.round((mm-2*margin)*96/25.4)});
      await p.locator('#print-sheet .bill-paper').screenshot({path:file+'.png'});
      await p.setViewportSize(viewport);
    }
    await p.emulateMedia({media:'screen'});
    await p.evaluate(()=>{
      const t=document.querySelector('#print-sheet');
      t.replaceChildren();delete t.dataset.bill;
      document.body.classList.remove('printing-order');
    });
  }
  await click(p,'Về đơn');
  assert.equal(prints.length,4);
}

test('PRINT • Chưa cấu hình, Chốt và in không tự bật, lỗi in thủ công và phiên bản cũ',opts,async t=>{
  const app=await start(t,1366);
  const {p,store,fake,jobs,prints}=app;
  const room=await scenario(p),customer='u:11';
  const detail=()=>store.managedDetail(room,customer);
  await draft(p,false,true);
  await contact(p);
  await click(p,'Xác nhận đơn');
  await see(p,'Đã xác nhận');
  await p.waitForSelector('#print-status[data-state="none"]');
  assert.deepEqual(prints,[]);
  assert.equal(fake.calls.length,0);
  const before=await detail();
  await click(p,'Xem bill');
  await p.waitForSelector('.bill-preview .bill-paper');
  await p.evaluate(()=>{window.failPrint=true;});
  await click(p,'In bill');
  await p.locator('#manage-alert').filter({hasText:'Không mở được'}).waitFor();
  assert.equal(prints.length,1);
  assert.deepEqual(await detail(),before);
  assert.equal(await p.locator('#print-sheet').textContent(),'');

  // Đổi phiên bản khi trang đang xem chưa nhận thông báo. In thủ công phải đọc lại từ máy chủ.
  await store.manage(room,{...cmd('stage',{stage:'packing'}),customer,version:before.version,draftVersion:before.draftVersion});
  await p.evaluate(()=>{window.failPrint=false;});
  await click(p,'In bill');
  await p.locator('#manage-alert').filter({hasText:'đã thay đổi'}).waitFor();
  assert.equal(prints.length,1);
  await p.click('#manage-close');
  await configure(app,80);
  await p.reload();
  await open(p);
  await see(p,'Đã xác nhận');
  await p.waitForSelector('#print-status[data-state="none"]');
  assert.deepEqual(await jobs(),[]);
  assert.equal(fake.calls.length,1); // Bật sau khi chốt chỉ gửi tờ thử.
  await p.click('#printer-open');
  await p.click('#printer-pause');
  await p.waitForSelector('#printer-summary[data-auto="false"]');
  await p.click('#manage-close');
  await scenario(p);
  await draft(p,false,true);
  await contact(p);
  await click(p,'Xác nhận đơn');
  await see(p,'Đã xác nhận');
  await p.waitForSelector('#print-status[data-state="none"]');
  assert.deepEqual(await jobs(),[]);
  assert.equal(fake.calls.length,1);
  assert.equal(prints.length,1);
});

test('PRINT • 375 px, 20 dòng tên dài có dấu và ký tự điều khiển, SKU cuối không bị cắt',opts,async t=>{
  const app=await start(t,375);
  const {p,store,fake,jobs,prints}=app;
  await configure(app,58);
  const room={channel:'shop_tap',roomId:'101'},lines=[];
  const name='Đầm xòe \x1b\x07\u202e<mark>Mùa Xuân</mark> '+ 'Hồng'.repeat(14);
  for(let i=1;i<=20;i++) {
    const sku='DAI-'+String(i).padStart(2,'0'),price=65000;
    await store.write(room,cmd('catalog',{sku,code:'DAI',name,color:'Xanh ngọc',size:String(90+i),price,aliases:[],active:true}));
    lines.push({sku,quantity:1,price});
  }
  await store.write(room,cmd('save',{key:'msg',reviewed:true,lines}),
    {userId:'11',key:'msg',comment:'Tin riêng',receivedAt:new Date().toISOString()});
  await open(p);
  await contact(p);
  await p.waitForSelector('.bill-status[data-auto="true"]');
  await click(p,'Xác nhận đơn');
  await see(p,'Đã xác nhận');
  const paper=await simulation(p,'auto');
  const rows=fake.calls[1].rows;
  assert.equal(rows.filter(r=>r.kind==='strong').length,20);
  const check=text=>{
    assert.match(text,/Đầm xòe.*Mùa Xuân.*DAI-20.*1\.300\.000đ.*Không phải hóa đơn/);
    assert.doesNotMatch(text,/[\p{Cc}\p{Cf}]/u);
    assert.doesNotMatch(text,privateData);
  };
  check(rows.map(r=>r.text+(r.right??'')).join(''));
  check(await paper.textContent());
  assert.equal(await paper.locator('mark').count(),0);
  await click(p,'Xem bill');
  const preview=p.locator('.bill-preview .bill-paper[data-size="58"]');
  await preview.waitFor();
  await layout(p);
  check(await preview.textContent());
  assert.equal(await preview.locator('mark').count(),0);
  assert.equal(await preview.locator('.bill-item').count(),20);
  assert.deepEqual(prints,[]);
  assert.equal(fake.calls.length,2);
  assert.deepEqual(await jobs(),[job(await store.managedDetail(room,'u:11'),'auto')]);
});

for(const initial of [true,false]) {
  test('PRINT • đổi tự in ở tab khác, giữ liên hệ đang nhập và chốt đúng chế độ '+(initial?'tạm dừng':'đang bật'),opts,async t=>{
    const app=await start(t,1366);
    const {p,ctx,store,fake,jobs,prints,dialogs}=app;
    if(initial)await configure(app,80);
    const room=await scenario(p);
    await draft(p,initial);
    await contact(p);
    await p.waitForSelector('#print-status[data-auto="'+initial+'"]');
    const other=await ctx.newPage();
    await other.goto(p.url());
    const input=p.locator('#address');
    await input.fill('Địa chỉ đang nhập');
    if(initial){
      await other.click('#manage-open');
      await other.click('#printer-open');
      await other.click('#printer-pause');
      await other.waitForSelector('#printer-summary[data-auto="false"]');
    }else await configure({...app,p:other},80);
    await p.waitForSelector('#print-status[data-auto="'+!initial+'"]');
    assert.equal(await input.inputValue(),'Địa chỉ đang nhập');
    await click(p,'Xác nhận đơn');
    await p.locator('#manage-alert').filter({hasText:'Hãy lưu thông tin'}).waitFor();
    assert.deepEqual(await jobs(),[]);
    await click(p,'Lưu thông tin');
    await see(p,'Đã lưu thông tin');
    await click(p,'Xác nhận đơn');
    await see(p,'Đã xác nhận');
    const order=await store.managedDetail(room,'u:11');
    assert.equal(order.contact.address,'Địa chỉ đang nhập');
    assert.equal(order.history.filter(r=>r.op==='confirm').length,1);
    if(initial){
      await p.waitForSelector('#print-status[data-state="none"]');
      assert.equal(dialogs.length,1);
      assert.deepEqual(await jobs(),[]);
      assert.equal(fake.calls.length,1); // Chỉ tờ thử.
    }else{
      await p.waitForSelector('#print-status[data-state="simulated"]');
      assert.deepEqual(dialogs,[]);
      assert.deepEqual(await jobs(),[job(order,'auto')]);
      assert.equal(fake.calls.length,2); // Một tờ thử và một bill.
    }
    assert.deepEqual(prints,[]);
  });
}

test('PRINT • đọc lại trước khi chốt nếu không nhận được sự kiện tạm dừng',opts,async t=>{
  const app=await start(t,375);
  const {p,store,fake,jobs,dialogs,prints}=app;
  await configure(app,58);
  const room=await scenario(p);
  await draft(p,true);
  await contact(p);
  await p.waitForSelector('#print-status[data-auto="true"]');
  const {config}=await store.printing.request(room,{op:'printer'});
  await store.printing.request(room,{op:'printerPause',action:{revision:config.revision}});
  await click(p,'Xác nhận đơn');
  await see(p,'Đã xác nhận');
  await p.waitForSelector('#print-status[data-state="none"]');
  assert.equal(dialogs.length,1); // Hỏi xác nhận theo luồng không in, không mở hộp thoại in.
  assert.deepEqual(prints,[]);
  assert.deepEqual(await jobs(),[]);
  assert.equal(fake.calls.length,1);
});
