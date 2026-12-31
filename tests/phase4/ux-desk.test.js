import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {io} from 'socket.io-client';
import {executablePath,testSource} from '../fixture.js';
import {fixture,contact,act} from './ux-fixture.js';
import {pay} from '../../lib/pay/service.js';
import {localOwner,accounts} from '../../lib/operations/accounts.js';
import {createPhaseServer} from '../../lib/phase3/server.js';
import {finance} from '../../lib/finance/service.js';

const options={timeout:120000,skip:!executablePath&&'Cần Chrome hoặc Edge'};
const click=(p,name)=>p.getByRole('button',{name,exact:true}).click();
const stamp=()=>new Date(Date.now()+7*3600000).toISOString().slice(0,19);
async function openOrderId(page){
  await page.waitForURL(url=>/^#order\?id=[1-9]\d*(&|$)/.test(url.hash));
  await page.locator('.ds-current [data-deposit]').waitFor();
  const id=Number(new URLSearchParams(new URL(page.url()).hash.split('?')[1]).get('id'));
  assert.ok(Number.isSafeInteger(id)&&id>0);
  return id;
}

async function ownerSocket(p){
  const origin=new URL(p.url()).origin;
  const auth=await p.evaluate(async()=> {
    const response=await fetch('/desk-api/session',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});
    return {csrf:(await response.json()).csrf};
  });
  const cookie=(await p.context().cookies(origin)).map(c=>c.name+'='+c.value).join('; ');
  return io(origin,{auth,extraHeaders:{Origin:origin,Cookie:cookie},transports:['websocket'],forceNew:true,reconnection:false});
}

async function setup(t,width,policy=true) {
  const a=await fixture(t,{acceptance:true,policy});
  const password=randomUUID(),staffPassword=randomUUID();
  await localOwner(a.db,a.channel,'owner',password);
  const auth=accounts(a.db,a.channel);
  const owner=await auth.resolve(await auth.login({username:'owner',password}));
  await auth.manage(owner,'add',{username:'staff',name:'Nhân viên thử',kind:'staff',current:password,password:staffPassword});
  await auth.manage(owner,'logout');
  const {connections,createConnection}=testSource();
  const server=createPhaseServer({db:a.db,shop:a.channel,printOptions:{printer:a.printer},createConnection});
  const {url,shopUrl}=await server.listen(0,0);
  const browser=await chromium.launch({executablePath,headless:true});
  const errors=[];
  t.after(async()=>{await browser.close();await server.close();assert.deepEqual(errors,[]);});
  async function login(role='owner'){
    const context=await browser.newContext({locale:'vi-VN',viewport:{width,height:width===375?812:880},isMobile:width===375,hasTouch:width===375});
    const p=await context.newPage();
    p.setDefaultTimeout(12000);
    p.on('pageerror',e=>errors.push(e.message));
    p.on('dialog',d=>{errors.push(d.type());d.dismiss();});
    await p.goto(url);
    await p.fill('[name=username]',role);
    await p.fill('[name=password]',role==='owner'?password:staffPassword);
    await click(p,'Đăng nhập');
    await p.locator('.shift-work h2').waitFor();
    assert.deepEqual(await p.locator('#menu button').evaluateAll(list=>list.map(b=>b.dataset.view)),
      ['shift','sales','orders',...(role==='owner'?['stock','web','finance']:[]),'settings']);
    return p;
  }
  const shot=async(p,name)=>{
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name);
    if(process.env.UX_SHOTS==='1'){
      await mkdir('test-results/ux01',{recursive:true});
      const mask=[];
      for(const field of await p.locator('[name=address]:visible,[name=phone]:visible,[name=reference]:visible,.ds-current .ds-card>p:first-of-type:visible,.live-contact input:visible,#management #address:visible,#management #phone:visible').all()){
        if(await field.evaluate(el=>{
          const box=el.getBoundingClientRect();
          return [box.y+1,box.y+box.height/2,box.bottom-1].some(y=>el.contains(document.elementFromPoint(box.x+box.width/2,y)));
        }))mask.push(field);
      }
      await p.screenshot({path:'test-results/ux01/'+name+'-'+width+'.png',animations:'disabled',
        maskColor:'#d7e5ef',mask});
    }
  };
  const menu=async(p,name)=>{
    if(await p.isVisible('#hamburger'))await p.click('#hamburger');
    await click(p,name);
  };
  return {...a,url,shopUrl,login,shot,menu,connections};
}

test('Tổng quan · năm ô lọc tại chỗ, chỉ Xem tất cả mở danh sách đúng trạng thái',options,async t=>{
  const a=await setup(t,1366),p=await a.login();
  const groups={draft:'Chờ xác nhận',deposit:'Chờ cọc',packing:'Cần soạn',ready:'Sẵn sàng giao',review:'Cần đối chiếu'};
  const tab=key=>p.locator('.shift-grid [data-filter='+key+']');
  const panel=p.locator('.shift-work');
  const select=async key=>{
    const before=p.url(),length=await p.evaluate(()=>history.length);
    await tab(key).click();
    assert.equal(p.url(),before);
    assert.equal(await p.evaluate(()=>history.length),length);
    assert.equal(await p.locator('#menu .active').getAttribute('data-view'),'shift');
    assert.equal(await p.locator('.shift-grid [aria-pressed=true]').getAttribute('data-filter'),key);
    assert.ok((await panel.locator('h2').innerText()).includes(groups[key]));
  };
  const viewAll=()=>panel.getByRole('button',{name:'Xem tất cả',exact:true}).click();
  const empty=new Set();
  for(const key of Object.keys(groups)){
    await select(key);
    empty.add(await panel.locator('.ds-muted').innerText());
  }
  assert.equal(empty.size,5);
  const codes={draft:[]};
  for(let i=1;i<=7;i++){
    const draft=await a.chat({source:'manual',confirm:false,contact:{recipient:'Khách nháp '+i}});
    codes.draft.unshift(draft.code);
  }
  const pending=await a.chat(),packing=await a.chat(),ready=await a.chat(),review=await a.place();
  await a.run();
  await a.send(packing.orderId,'ok','GOI-01');
  await a.send(ready.orderId,'ok','GOI-02');
  await a.write(ready.orderId,'stage',{stage:'ready'});
  await a.send(review.orderId,'amount','LECH-01');
  Object.assign(codes,{deposit:[pending.code],packing:[packing.code],ready:[ready.code],review:[review.code]});
  await p.click('#ds-reload');
  await panel.getByText(review.code,{exact:true}).waitFor();
  const version=(await finance(a.ctx(),'snapshot')).version;
  for(const key of Object.keys(groups)){
    await select(key);
    assert.equal(await tab(key).locator('b').innerText(),String(codes[key].length));
    assert.equal(await panel.locator('.shift-row').count(),Math.min(6,codes[key].length));
    for(const code of codes[key].slice(0,6))assert.ok(await panel.getByText(code,{exact:true}).isVisible(),code);
    await panel.locator('.shift-row').first().click();
    assert.ok(await panel.isVisible());
    if(key==='deposit')await a.shot(p,'tong-quan-cho-coc');
    await viewAll();
    await p.waitForURL('**/#orders?status='+key);
    await p.locator('.ds-open').first().waitFor();
    assert.equal(await p.inputValue('.ds-filters [name=status]'),key);
    assert.deepEqual((await p.locator('.ds-order-table tbody td:first-child b').allTextContents()).sort(),[...codes[key]].sort());
    if(key==='draft')await p.fill('.ds-filters [name=text]','không khớp');
    await p.goBack();
    await panel.locator('h2').waitFor();
    assert.equal(await tab(key).getAttribute('aria-pressed'),'true');
    if(key==='draft'){
      await viewAll();
      await p.locator('.ds-open').first().waitFor();
      assert.equal(await p.inputValue('.ds-filters [name=text]'),'');
      await p.goBack();
    }
  }
  await p.setViewportSize({width:375,height:812});
  await select('packing');
  await a.shot(p,'tong-quan-can-soan');
  await a.write(packing.orderId,'stage',{stage:'ready'});
  await panel.locator('.ds-muted').waitFor();
  assert.equal(await tab('packing').getAttribute('aria-pressed'),'true');
  await select('ready');
  assert.equal(await panel.locator('.shift-row').count(),2);
  await p.setViewportSize({width:320,height:640});
  await a.shot(p,'tong-quan-san-sang');
  assert.equal((await finance(a.ctx(),'snapshot')).version,version);
});

test('UX-01 · 1366 px · chốt hai món, QR tự cập nhật, vận đơn, phí COD và sổ quỹ',options,async t=>{
  const a=await setup(t,1366,false),p=await a.login();
  await a.menu(p,'Cài đặt');
  await click(p,'Cọc và thanh toán');
  await p.fill('[name=amount]','50000');
  await p.check('[name=enabled]');
  await click(p,'Lưu chính sách');
  await p.getByText('Đã lưu chính sách.').waitFor();
  await a.shot(p,'cai-dat');
  await a.menu(p,'Bán hàng');
  await click(p,'Điền liên hệ mẫu');
  await p.locator('[name=search]').fill('A01-H-90');
  await p.locator('[data-hits] button').click();
  await p.locator('[data-hits] button').click();
  await p.locator('[name=recipient]').press('Enter');
  assert.equal((await a.jobs()).length,0);
  await a.shot(p,'don-nhanh');
  await click(p,'Xác nhận đơn');
  const id=await openOrderId(p);
  await p.locator('[data-copy-deposit]').waitFor();
  await p.locator('.ds-open').waitFor();
  assert.ok(await p.locator('.ds-current').boundingBox());
  await a.shot(p,'cho-coc');
  const order=await a.detail(id);
  assert.equal(order.total,240000);
  assert.equal(order.deposit.missing,50000);
  assert.equal(order.source,'zalo');
  assert.equal((await a.jobs()).length,1);
  // Cùng phiên chủ shop, cố bỏ qua nút bị ẩn từ cả hai cửa sổ LIVE.
  const socket=await ownerSocket(p);
  try {
    const {token}=await socket.timeout(10000).emitWithAck('manager:request',{op:'access'});
    assert.ok(token);
    const block=await socket.timeout(10000).emitWithAck('stock:request',{op:'write',token,
      action:{op:'delivery',id:randomUUID(),data:{action:'ship',orderId:id,orderVersion:order.version,
        version:order.stock.version,source:'MA-THU-CHUA-COC'}}});
    assert.equal(block.code,'DEPOSIT');
    const stage=await socket.timeout(10000).emitWithAck('manager:request',{op:'write',token,roomId:order.roomId,
      customer:order.customer,action:{op:'stage',id:randomUUID(),version:order.version,draftVersion:order.draftVersion,
        data:{stage:'ready'}}});
    assert.equal(stage.code,'DEPOSIT');
    assert.equal((await a.detail(id)).stock.state,'held');
  } finally { socket.close(); }
  await p.context().grantPermissions(['clipboard-read','clipboard-write']);
  await click(p,'Sao chép tin cọc');
  await p.getByText(/Đã sao chép\. Chỉ gửi riêng/).waitFor();
  const text=await p.evaluate(()=>navigator.clipboard.readText());
  assert.match(text,/MÔ PHỎNG.*240\.000đ.*50\.000đ.*190\.000đ/);
  assert.doesNotMatch(text,/localhost|127\./);
  const before=(await finance(a.ctx(),'snapshot')).totals;
  const other=await p.context().newPage();
  await other.goto(a.url+'/#pay?tab=qr&orderId='+id);
  assert.equal(await other.locator('[data-issue]').count(),0);
  await click(other,'Mô phỏng webhook');
  await p.bringToFront();
  await p.locator('[data-stage]').waitFor();
  assert.equal(await p.locator('[data-copy-deposit]').count(),0);
  assert.match(await p.locator('.ds-current').innerText(),/Đã nhận cọc 50\.000đ/);
  await click(p,'Đã soạn đủ');
  await p.getByLabel('Hãng vận chuyển').fill('Hãng mô phỏng');
  await p.getByLabel('Mã vận đơn').fill('VC-'+id);
  await click(p,'Lưu vận đơn');
  await p.getByLabel('Đã giao hàng cho hãng').check();
  await click(p,'Ghi bàn giao');
  await p.getByLabel('Mã chứng từ giao thành công').fill('GH-'+id);
  await p.getByLabel('Khách đã nhận toàn bộ phần đang giao').check();
  await click(p,'Ghi giao thành công');
  await click(p,'Đối soát COD');
  const batch=p.locator('[data-line="'+id+'"]');
  assert.ok(await batch.locator('[name=pick]').isChecked());
  await batch.getByLabel('Phí giữ lại').fill('20000');
  await p.locator('[data-expected]').filter({hasText:/170\.000đ/}).waitFor();
  await p.getByLabel('Tài khoản nhận').fill('Ngân hàng');
  await p.getByLabel('Mã giao dịch').fill('COD-'+id);
  await p.getByLabel('Thực nhận cả đợt').fill('170000');
  await click(p,'Xem trước đối soát');
  await p.getByLabel(/Đã đối chiếu và thực nhận/).check();
  await a.shot(p,'doi-soat');
  await click(p,'Ghi tiền đã nhận');
  await p.getByText('Đã ghi nhận tiền về.').waitFor();
  const after=(await finance(a.ctx(),'snapshot')).totals;
  assert.equal(BigInt(after.money)-BigInt(before.money),220000n);
  assert.equal((await a.jobs()).length,1);
  await a.menu(p,'Đơn hàng');
  await p.locator('[name=text]').fill('VC-'+id);
  await p.locator('.ds-open').waitFor();
  await p.locator('[name=text]').fill('0900000022');
  await p.locator('.ds-open').waitFor();
  assert.equal(await p.locator('.ds-open').count(),1);
});

test('UX-01 · 375 px · nhập tay, quay lại nháp, nhân viên, miễn cọc và báo có tại đơn',options,async t=>{
  const a=await setup(t,375),p=await a.login('staff');
  await a.shot(p,'nhan-vien');
  await a.menu(p,'Bán hàng');
  await p.selectOption('[name=source]','manual');
  await p.getByText('Dán liên hệ từ tin nhắn riêng').click();
  await p.fill('[name=paste]',contact.recipient+'\n'+contact.phone+'\n'+contact.address);
  await click(p,'+ Thêm vào đơn');
  await a.menu(p,'Đơn hàng');
  await p.locator('.ds-master').waitFor();
  await a.menu(p,'Bán hàng');
  assert.equal(await p.inputValue('[name=phone]'),contact.phone);
  await a.shot(p,'don-nhanh');
  await click(p,'Xác nhận đơn');
  const id=await openOrderId(p);
  await a.shot(p,'don-nhan-vien');
  assert.equal((await a.detail(id)).source,'manual');
  assert.equal(await p.locator('[data-copy-deposit],[data-command=manual],[data-command=waive],[data-stage],#menu [data-view=finance]').count(),0);
  const owner=await a.login();
  await owner.click('[data-filter=deposit]');
  await owner.locator('.shift-work [data-target=orders]').click();
  await owner.locator('.ds-open').click();
  await owner.locator('[data-copy-deposit]').waitFor();
  await owner.locator('.ds-current [data-deposit]').evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
  await a.shot(owner,'cho-coc');
  await owner.getByText(/Đã nhận chuyển khoản · Ghi tay/).click();
  const receipt=owner.locator('[data-command=manual]');
  assert.equal(await receipt.locator('[name=amount]').inputValue(),'50000');
  await receipt.locator('[name=reference]').fill('NH-'+id);
  await receipt.locator('[name=at]').fill(stamp());
  await receipt.locator('[name=verified]').check();
  await click(owner,'Ghi nhận chuyển khoản');
  await owner.locator('[data-stage]').waitFor();
  await p.bringToFront();
  await p.locator('[data-stage]').waitFor();
  assert.equal((await a.detail(id)).deposit.ready,true);
  const z=await a.chat();
  await owner.goto(a.url+'/#order?id='+z.orderId);
  await owner.getByText('Khác',{exact:true}).click();
  await owner.getByText('Miễn cọc',{exact:true}).click();
  await owner.fill('[data-command=waive] [name=reason]','Khách quen của shop thử');
  await click(owner,'Xác nhận miễn cọc');
  await owner.getByText('Đã miễn cọc',{exact:true}).waitFor();
  assert.equal((await a.detail(z.orderId)).deposit.cod,240000);
});

test('UX-01 · LIVE · liên hệ và một lần xác nhận từ nháp, không mất kết nối',options,async t=>{
  const a=await setup(t,1366),p=await a.login();
  await a.menu(p,'Bán hàng');
  await click(p,'TikTok LIVE');
  await click(p,'Kết nối');
  for(let n=0;n<100&&!a.connections.length;n++)await new Promise(r=>setTimeout(r,30));
  a.connections[0].ready('41001',{data:{owner:{id_str:'11',display_id:a.channel}}});
  await p.waitForSelector('body.selling');
  a.connections[0].chat('111','A01 hồng 90 x2 + N01',{id:'110',nickname:'Mẹ thử'},'41001');
  await click(p,'Tạo đơn nháp');
  for(const [key,value] of Object.entries(contact))await p.fill('.live-contact [name='+key+']',value);
  await click(p,'Xác nhận đơn');
  await p.locator('#management [data-copy-deposit]').waitFor();
  await a.shot(p,'live');
  await p.click('#manage-close');
  await p.getByText('A01 hồng 90 x2 + N01',{exact:true}).first().waitFor();
  assert.equal((await a.jobs()).length,1);
  assert.equal(a.connections.length,1);
});

test('UX-01 · thêm món sau cọc, giao, nhận hàng trả, kiểm, duyệt và hoàn theo biên nhận',options,async t=>{
  const a=await setup(t,1366),p=await a.login();
  const {orderId:id}=await a.chat();
  await a.run();
  await a.send(id,'ok','CK-'+id);
  await p.goto(a.url+'/#order?id='+id);
  await p.getByText('Sửa hàng hoặc mua thêm').click();
  await click(p,'Thêm món');
  await p.locator('.ds-edit-lines [name=sku]').last().selectOption('B01');
  await p.fill('.ds-edit-lines [name=reason]','Khách mua thêm');
  await click(p,'Lưu điều chỉnh');
  await p.getByText(/Đã cập nhật dòng hàng/).waitFor();
  const current=await a.detail(id);
  assert.equal(current.deposit.cod,250000);
  assert.equal((await a.jobs()).length,1);
  await click(p,'Đã soạn đủ');
  await p.getByLabel('Hãng vận chuyển').fill('Hãng mô phỏng');
  await p.getByLabel('Mã vận đơn').fill('VC-'+id);
  await click(p,'Lưu vận đơn');
  await p.getByLabel('Đã giao hàng cho hãng').check();
  await click(p,'Ghi bàn giao');
  await p.getByLabel('Mã chứng từ giao thành công').fill('GH-'+id);
  await p.getByLabel('Khách đã nhận toàn bộ phần đang giao').check();
  await click(p,'Ghi giao thành công');
  for(let i=0;i<2;i++){
    const parcel=p.locator('.ds-parcel').nth(i);
    for(const [op,title] of [['return','Khách trả hàng'],['receive','Đã nhận kiện hoàn'],['inspect','Kiểm hàng hoàn']]){
      await parcel.getByText(title,{exact:true}).click();
      const form=parcel.locator('[data-command^=parcel-'+op+']');
      await form.locator('[name=source]').fill(op+'-'+id+'-'+i);
      if(op==='return')await form.locator('[name=reason]').fill('Sai kích cỡ');
      if(op==='inspect')await form.locator('[name=good]').fill(i===0?'2':'1');
      await form.locator('[name=verified]').check();
      await form.locator('button').click();
      await form.waitFor({state:'detached'});
      await p.getByText('Đã ghi vào kho · '+title,{exact:true}).waitFor();
    }
    await p.getByText(/Duyệt giá trị trả · /).first().click();
    const accept=p.locator('[data-command^=approve-]').first();
    await accept.locator('[name=reason]').fill('Chấp nhận trả đủ số hàng');
    await accept.locator('[name=verified]').check();
    await click(p,'Xác nhận duyệt');
    await p.getByText('Đã duyệt giá trị trả.').waitFor();
  }
  const refund=p.locator('[data-command=refund]');
  assert.equal(await refund.locator('[name=amount]').inputValue(),'50000');
  await refund.locator('[name=account]').fill('Ngân hàng mô phỏng');
  await refund.locator('[name=reference]').fill('HOAN-'+id);
  await refund.locator('[name=at]').fill(stamp());
  await refund.locator('[name=reason]').fill('Khách đã nhận tiền hoàn');
  await refund.locator('[name=verified]').check();
  await click(p,'Ghi khoản đã hoàn');
  await p.getByText('Đã ghi hoàn tiền theo chứng từ gốc.').waitFor();
  const result=await a.detail(id);
  assert.equal(result.refund,0);
  assert.equal(result.payments.length,2);
  assert.equal(result.payments[1].receiptId,result.payments[0].id);
});

for(const width of [375,1366])test('UX-01 FIX-01 · '+width+' px · khoản chuyển thêm và tiếp tục đơn ngay tại chỗ',options,async t=>{
  const a=await setup(t,width),p=await a.login();
  const open=async id=>{
    await p.goto(a.url+'/#order?id='+id);
    await p.locator('.ds-current [data-deposit]').waitFor();
  };
  const capture=async(form,name)=>{
    await form.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    if(process.env.UX_SHOTS==='1'){
      await mkdir('test-results/ux01',{recursive:true});
      await p.screenshot({path:'test-results/ux01/'+name+'-'+width+'.png',animations:'disabled',
        maskColor:'#d7e5ef',mask:[p.locator('.ds-current .ds-card>p:first-of-type:visible, [name=reference]:visible, [name=account]:visible, .ds-qr, .ds-master tbody, .ds-current h2, .ds-current .ds-kicker')]});
    }
  };
  const fill=async(f,n,ref)=>{
    await f.locator('[name=amount]').fill(String(n));
    await f.locator('[name=at]').fill(stamp());
    await f.locator('[name=reference]').fill(ref);
    await f.locator('[name=verified]').check();
  };
  const {orderId:id}=await a.chat();
  await a.run();
  await open(id);
  await p.getByText('Đã nhận chuyển khoản · Ghi tay',{exact:true}).click();
  const manual=p.locator('[data-command=manual]');
  await fill(manual,80000,'NH-1');
  assert.match(await manual.locator('output').textContent(),/160.000đ/);
  await click(p,'Ghi nhận chuyển khoản');
  await p.locator('[data-stage]').waitFor();
  await p.getByText('Khác',{exact:true}).click();
  await p.getByText('Ghi khoản khách chuyển thêm',{exact:true}).click();
  const extra=p.locator('[data-command=additional]');
  await fill(extra,160000,'NH-2');
  assert.match(await extra.locator('output').textContent(),/COD mới 0đ/);
  await capture(extra,'fix01-chuyen-them');
  await extra.locator('button').click();
  await p.getByText('Đã thanh toán đủ',{exact:true}).first().waitFor();
  assert.equal((await a.detail(id)).due,0);
  const {orderId:web}=await a.place();
  await a.run();
  const o=await a.detail(web);
  await (await import('../../lib/pay/service.js')).pay(a.ctx(),'manual',{orderId:web,version:o.version,amount:20000,
    account:o.deposit.account,reference:'NH-3',verified:true,occurredAt:new Date().toISOString()});
  await a.run();
  for(const table of ['stock_orders','pay_qr'])
    await a.sql("UPDATE "+table+" SET expires_at=clock_timestamp()-interval '5 seconds' WHERE channel=$1 AND order_id=$2",[web]);
  await a.store.stockSweep(a.channel);
  await open(web);
  await p.locator('.ds-current .ds-problem').waitFor();
  assert.equal(await p.locator('[data-copy-deposit],[data-stage],[data-qr],[data-command=manual]').count(),0);
  await p.getByText('Tiếp tục đơn',{exact:true}).click();
  const resume=p.locator('[data-command=continueOrder]');
  await fill(resume,30000,'NH-4');
  await resume.locator('[name=reason]').fill('Đã so lại hàng và sao kê');
  await resume.locator('[name=acceptLate]').check();
  await capture(resume,'fix01-het-han');
  await resume.locator('button').click();
  await p.locator('[data-stage]').waitFor();
  assert.equal((await a.detail(web)).due,190000);
  assert.equal((await a.jobs()).length,2);
  const staff=await a.login('staff');
  await staff.goto(a.url+'/#order?id='+web);
  await staff.locator('[data-stage]').waitFor();
  assert.equal(await staff.locator('[data-command=additional],[data-command=continueOrder],[data-command=reviewReceipt]').count(),0);
});

for(const width of [375,1366])test('UX-01 FIX-02 • so từng báo có, đổi COD sau khi in, chủ shop, nhân viên và khách '+width,options,async t=>{
  const a=await setup(t,width);
  const {version}=await a.store.stockView(a.channel);
  await a.store.stockWrite(a.channel,act('policy',{minutes:1,version}));
  const p=await a.login(),staff=await a.login('staff');
  const guest=await p.context().browser().newPage({locale:'vi-VN',viewport:p.viewportSize(),isMobile:width===375,hasTouch:width===375});
  guest.setDefaultTimeout(15000);
  const open=async(tab,id)=>{
    await tab.goto(a.url+'/#order?id='+id);
    await tab.locator('.ds-current [data-deposit]').waitFor();
  };
  const past=async id=>{
    await a.sql("UPDATE stock_orders SET expires_at=clock_timestamp()-interval '5 seconds' WHERE channel=$1 AND order_id=$2",[id]);
    await a.store.stockSweep(a.channel);
  };
  const capture=async(node,name)=>{
    await node.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
    assert.ok(await node.evaluate(el=>el.scrollWidth<=el.clientWidth+1 && document.documentElement.scrollWidth<=innerWidth+1));
    if(process.env.UX_SHOTS==='1'){
      await mkdir('test-results/ux01',{recursive:true});
      await node.screenshot({path:'test-results/ux01/fix02-'+name+'-'+width+'.png',animations:'disabled',
        maskColor:'#d7e5ef',mask:[node.locator('[name=account],[name=reference]')]});
    }
  };
  const blocked=async(id,code)=>{
    const o=await a.detail(id);
    const socket=await ownerSocket(p);
    try{
      const {token}=await socket.timeout(10000).emitWithAck('manager:request',{op:'access'});
      const result=await socket.timeout(10000).emitWithAck('stock:request',{op:'write',token,
        action:act('delivery',{action:'ship',orderId:id,orderVersion:o.version,version:o.stock.version,
          source:'MA-FIX02',shipmentVersion:o.shipment?.version,verified:true})});
      assert.equal(result.code,code);
      assert.equal((await a.detail(id)).stock.state,'held');
    }finally{socket.close();}
  };
  const {orderId:web,token}=await a.place();
  await a.run();
  await a.send(web,'amount','W1');
  await past(web);
  await open(p,web);
  await p.locator('[data-command=continueOrder]').waitFor({state:'attached'});
  await open(staff,web);
  await guest.goto(a.shopUrl+'/shop/#'+token);
  const box=guest.locator('.payment-box');
  await box.getByText(/Shop đang kiểm tra/).waitFor();
  // Báo có mới đến khi tab vẫn đang mở, chưa có thay đổi phiên bản đơn.
  await a.send(web,'amount','W2');
  const current=p.locator('.ds-current');
  await current.getByText('Xác minh khoản chuyển này',{exact:true}).nth(1).click();
  for(const [op,ref] of [['continueOrder-1','W2'],['continueOrder','W1']]){
    const f=current.locator('[data-command="'+op+'"]');
    await f.waitFor();
    assert.equal(await f.locator('[name=reference]').inputValue(),ref);
    assert.equal(await f.locator('[name=amount]').inputValue(),'50001');
    assert.ok(await f.locator('[name=at]').inputValue());
    assert.equal(await f.locator('[name=acceptLate]').isChecked(),false);
    assert.equal(await f.locator('[name=acceptLate]').isVisible(),true);
    await f.locator('[name=reason]').fill('Đã so sao kê và kiểm đủ hàng');
    await f.locator('[name=acceptLate]').check();
    await f.locator('[name=verified]').check();
    if(ref==='W1')await capture(f,'doi-chieu');
    await f.locator('button').click();
    if(ref==='W2'){
      await current.getByText(/Đã đủ cọc.*còn 1 khoản/i).waitFor();
      assert.equal((await a.jobs()).length,0);
      assert.equal((await a.detail(web)).signals.length,1);
      await blocked(web,'DEPOSIT');
      assert.equal(await current.locator('[data-copy-deposit],[data-qr],[data-stage],[data-command=ship]').count(),0);
      assert.equal(await staff.locator('[data-stage],[data-command^=continueOrder],[data-command^=reviewReceipt]').count(),0);
      assert.match(await box.innerText(),/không chuyển thêm/);
      assert.equal(await box.locator('img,button,a').count(),0);
      await current.getByText('Tiếp tục đơn',{exact:true}).click();
    }
  }
  await current.locator('[data-stage]').waitFor();
  await box.getByText(/Đã nhận trước 100.002đ · Trả 139.998đ/).waitFor();
  assert.equal(await box.locator('img,button,a').count(),0);
  await capture(box,'khach');
  assert.equal((await a.detail(web)).payments.length,2);
  assert.equal((await a.jobs()).length,1);

  const {orderId:id}=await a.chat();
  await a.run();
  const d=await a.detail(id);
  await pay(a.ctx(),'manual',{orderId:id,version:d.version,account:d.deposit.account,amount:50000,
    verified:true,reference:'Z1',occurredAt:new Date().toISOString()});
  await a.store.printing.tick([a.channel]);
  await a.write(id,'stage',{stage:'ready'},'staff');
  await pay(a.ctx(),'shipment',{orderId:id,orderVersion:(await a.detail(id)).version,carrier:'Hãng thử',tracking:'MA-FIX02',amount:190000});
  await past(id);
  await open(p,id);
  await open(staff,id);
  await current.getByText('Khác',{exact:true}).click();
  await current.getByText('Ghi khoản khách chuyển thêm',{exact:true}).click();
  const f=current.locator('[data-command=additional]');
  await f.locator('[name=amount]').fill('190000');
  await f.locator('[name=reference]').fill('Z2');
  await f.locator('[name=at]').fill(stamp());
  await f.locator('[name=verified]').check();
  assert.match(await f.locator('output').innerText(),/COD mới 0đ/);
  await f.locator('button').click();
  await current.getByText('Đã thanh toán đủ',{exact:true}).waitFor();
  await current.getByText(/Số thu hộ đã đổi thành 0đ/).waitFor();
  assert.equal(await current.locator('[data-command=ship]').count(),0);
  await blocked(id,'COD');
  await staff.locator('.ds-current [data-bill-change]').waitFor();
  assert.equal(await staff.locator('[data-command=additional],[data-command=ship]').count(),0);
  await capture(current.locator('[data-command=shipment]').locator('..'),'van-don');
  await current.locator('[data-command=shipment] button').click();
  await current.locator('[data-command=ship]').waitFor();
  assert.equal(Number((await a.detail(id)).shipment.amount),0);
  assert.equal((await a.jobs()).length,2);
});
