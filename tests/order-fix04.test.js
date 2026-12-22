// Bộ hồi quy bổ sung cho ba32aad. Chỉ dùng dữ liệu giả và DB kiểm thử riêng.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';
import {chromium} from 'playwright-core';
import {analyze, quickLines} from '../public/groups.js';
import {createLiveServer} from '../lib/server.js';
import {createStore,postgresDatabase} from '../lib/orders/database.js';
import {executablePath,testSource} from './fixture.js';
import {testDatabase} from './engine.js';

const catalog=[
  ...['90','100'].map(size=>({code:'A01',sku:'A-'+size,name:'Bộ Gấu',color:'Hồng',size,aliases:['Gấu'],price:65000,active:true})),
  {code:'N01',sku:'N01',name:'Nón mây',color:'',size:'',aliases:['Nón mây'],price:35000,active:true}
];
const read=text=>analyze(text,{catalog});
const shape=s=>s.lines.map(l=>[l.choice?.sku??null,l.quantity]);
const cmd=(op,data)=>({op,id:randomUUID(),data});
const pg=process.env.ORDER_PG_TEST==='1';
async function fixture(t) {
  const db=pg?postgresDatabase('test'):await testDatabase();
  t.after(()=>db.close());
  if (pg) assert.equal((await db.check()).schema,'shop_tests');
  const room={channel:'ord04_'+randomUUID().slice(0,8),roomId:'101'};
  const store=createStore(db);
  for (const item of catalog) await store.write(room,cmd('catalog',item));
  return {room,store,db};
}

test('04.1 • đối chứng số lượng đứng sau dấu cộng và ba dòng xen kẽ',()=>{
  for(const [text,expected,total] of [
    ['N01 + 2 bộ A01 hồng 90',[['N01',1],['A-90',2]],165000],
    ['A01 hồng 90 + N01 + A01 hồng 100',[['A-90',1],['N01',1],['A-100',1]],165000]
  ]){
    const s=read(text);
    assert.equal(s.quick,true);
    assert.deepEqual(shape(s),expected);
    assert.equal(quickLines(s).reduce((sum,l)=>sum+l.quantity*l.price,0),total);
  }
});

test('04.2 • đối chứng chỉ hỏi size, giữ số lượng đã biết',()=>{
  const s=read('A01 x2 + N01 x3');
  assert.equal(s.quick,false);
  assert.deepEqual(s.lines[0].missing,['size']);
  assert.deepEqual(shape(s),[[null,2],['N01',3]]);
});

for(const [number,text,expected] of [
  [3,'N01 cho chị 2 bộ A01 hồng 90',[['N01',1],['A-90',2]]],
  [4,'A01 hồng 90 lấy 2 cái nón mây',[['A-90',1],['N01',2]]]
]) {
  test('04.'+number+' • số lượng đứng trước món tiếp theo – '+text,()=>{
    const s=read(text);
    // Cho phép hỏi lại khi mơ hồ, nhưng không điền một số sai rồi cho bấm lưu.
    assert.equal(s.lines.length,2);
    assert.deepEqual(s.lines.map(l=>l.choice?.sku),expected.map(([sku])=>sku));
    if(!s.quick && s.lines.some(l=>l.missing?.includes('quantity'))) {
      assert.ok(s.lines.every((l,i)=>l.quantity===expected[i][1] ||
        (l.missing.includes('quantity') && !l.quantity)), 'Không gán sẵn số lượng sai');
    } else {
      assert.deepEqual(shape(s),expected);
    }
  });
}
for(const [number,text,skus,part] of [
  [5,'N01 + nơ hồng',['N01',null],'nơ hồng'],
  [6,'A01 hồng 90 + N01 + túi xanh',['A-90','N01',null],'túi xanh']
]) {
  test('04.'+number+' • tách riêng phụ kiện chưa biết có từ chỉ màu – '+text,()=>{
    const s=read(text);
    assert.equal(s.quick,false);
    assert.deepEqual(s.lines.map(l=>l.choice?.sku??null),skus);
    const extra=s.lines.at(-1);
    assert.equal(extra.raw,part);
    assert.ok(extra.missing.includes('product'));
  });
}

test('04.7 • sau xác nhận, giao diện thêm từ một nguồn phải đề xuất đủ hai SKU',
  {timeout:60000,skip:!executablePath && 'Đặt CHROME_PATH để chạy ca trình duyệt'},async t=>{
  const {room,store}=await fixture(t);
  const {connections,createConnection}=testSource();
  const server=createLiveServer({createConnection,shop:room.channel,store,ownerId:'55'});
  const browser=await chromium.launch({executablePath,headless:true});
  try {
    const p=await browser.newPage({viewport:{width:1366,height:812}});
    p.setDefaultTimeout(8000);
    p.on('dialog',d=>d.accept());
    const click=name=>p.getByRole('button',{name,exact:true}).click();
    const see=text=>p.locator('#management').getByText(text,{exact:true}).first().waitFor();
    const send=(key,text)=>{
      connections[0].chat(key,text,{id:'77',displayId:'khachthu',nickname:'Khách thử'},room.roomId);
      return p.locator('#chat-list li').filter({has:p.getByText(text,{exact:true})});
    };
    await p.goto(await server.listen(0));
    await p.check('#sale');
    await p.fill('#username',room.channel);
    await p.click('#submit');
    for(let i=0;i<200 && !connections[0];i++) await wait(20);
    connections[0].ready(room.roomId,{data:{id_str:room.roomId,owner:{id_str:'55',display_id:room.channel}}});
    await p.locator('#order-body .empty-orders').waitFor();
    const first=send('77','A01 hồng 100');
    await first.locator('.quick').click();
    await first.getByText('Đã chốt nháp',{exact:true}).waitFor();
    await p.click('#manage-open');
    await p.locator('.manage-order').click();
    await p.fill('#recipient','Khách mẫu');
    await p.fill('#phone','0900000011');
    await p.fill('#address','Địa chỉ thử');
    await click('Lưu thông tin');
    await see('Đã lưu thông tin');
    await click('Xác nhận đơn');
    await see('Đã xác nhận');
    await p.click('#manage-close');
    const next=send('78','A01 hồng 90 + N01');
    await next.getByText('Quản lý đơn').click();
    await click('Thêm món từ bình luận');
    const skus=await p.locator('#management .manage-sku').evaluateAll(nodes=>nodes.map(el=>el.value));
    assert.deepEqual(skus,['A-90','N01'],'Hiện đủ cả nhóm trước khi người bán xác nhận');
    assert.equal((await store.managedDetail(room,'u:77')).total,65000);
    await p.fill('#edit-reason','Khách đồng ý bổ sung hai món');
    await click('Lưu món mới');
    await see('Còn thu 165.000đ');
    const o=await store.managedDetail(room,'u:77');
    assert.deepEqual(o.lines.map(l=>[l.sku,l.quantity,l.key]),[['A-100',1,'m:77'],['A-90',1,'m:78'],['N01',1,'m:78']]);
    assert.equal(o.total,165000);
  } finally {
    await browser.close();
    await server.close();
  }
});

test('04.8 • cùng mã thu và quỹ tiếng Việt ở hai đơn chỉ ghi đúng một lần',async t=>{
  const {room,store,db}=await fixture(t);
  if(pg) {
    const {rows:[config]}=await db.transaction(tx=>tx.query(
      'SELECT datctype FROM pg_database WHERE datname=current_database()'),true);
    t.diagnostic('PostgreSQL datctype = '+config.datctype);
  }
  const receive=async(user,account,reference)=>{
    const customer='u:'+user;
    const chat={userId:user,key:'m:'+user,messageId:user,roomId:room.roomId,comment:'A01 hồng 90',receivedAt:new Date().toISOString()};
    await store.write(room,cmd('save',{key:chat.key,lines:[{sku:'A-90',quantity:1,price:65000}]}),chat);
    const action=async(op,data)=>{
      const {version,draftVersion}=await store.managedDetail(room,customer);
      return store.manage(room,{...cmd(op,data),version,draftVersion,customer});
    };
    await action('contact',{recipient:'Khách mẫu',phone:'0900000011',address:'Địa chỉ thử'});
    await action('confirm',{verified:true});
    return ()=>action('receive',{method:'bank',amount:50000,verified:true,account,reference,occurredAt:new Date().toISOString()});
  };
  const a=await receive('61','Quỹ A','CK-004');
  const b=await receive('62','QUỸ A',' ck-004 ');
  const results=await Promise.allSettled([a(),b()]);
  const orders=await Promise.all(['u:61','u:62'].map(customer=>store.managedDetail(room,customer)));
  assert.equal(orders.reduce((sum,o)=>sum+o.net,0),50000);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(results.find(r=>r.status==='rejected')?.reason.code,'TRANSFER');
});
