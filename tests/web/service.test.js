import test from 'node:test';
import assert from 'node:assert/strict';
import {web,checkout} from '../../lib/web/service.js';
import {setup,settings,order} from './setup.js';

test('WEB • giá riêng, từ chối SKU ẩn, hết, chưa kiểm, sai giá, trùng SKU hoặc sai khách',async t=>{
  const {api,rows}=await setup(t);
  const {body}=await api('catalog');
  assert.deepEqual(body.products.map(p=>p.code),['A01','N01']);
  assert.deepEqual(body.products[0].variants.map(v=>[v.price,v.stock]),[[120000,1],[89000,0],[89000,null]]);
  assert.equal(JSON.stringify(body).match(/102222|cost|account|channel|token|basePrice|webPrice|A01-H-120|:5000,/),null);
  for (const [sku,type] of [['A01-H-100','stock'],['A01-H-110','unknown'],['A01-H-120','invalid'],['V01','invalid'],['A01-H-90','price']]) {
    const data=order();
    data.lines=[{sku,quantity:1,price:1}];
    const r=await api('order',data);
    assert.equal(r.status,409);
    assert.equal(r.body.issues[0].type,type);
  }
  for (const quantity of [0,-2,'1',1.25,1000]) {
    const data=order();
    data.lines[0].quantity=quantity;
    assert.equal((await api('order',data)).status,400);
  }
  for (const update of [{channel:'two'},{source:'zalo'},{actor:'owner'},{role:'owner'}, {lines:[]},
    {lines:[...order().lines,...order().lines]},{contact:{...order().contact,phone:'090000000X'}},
    {contact:{...order().contact,address:'  '}}]) {
    assert.equal((await api('order',{...order(),...update})).status,400);
  }
  assert.deepEqual(await rows('SELECT * FROM managed_orders'),[]);
});

test('WEB • hai lần gửi đồng thời, thử lại sau ngừng bán, mã riêng và nhiều đơn cùng liên hệ',async t=>{
  const {ctx,api,rows}=await setup(t);
  const request=order();
  const [first,replay]=await Promise.all([api('order',request),api('order',request)]);
  assert.equal(first.status,200,JSON.stringify(first.body));
  assert.deepEqual(replay,first);
  assert.deepEqual(Object.keys(first.body).sort(),['code','token','total']);
  const {code,token}=first.body;
  assert.match(token,/^[\w-]{43}$/);
  assert.equal((await api('order',{...request,contact:{...request.contact,note:'khác'}})).status,409);
  assert.equal((await api('status',{token:code})).status,404);
  assert.equal((await api('status',{token},'2')).status,404);
  assert.equal((await api('status',{token,orderId:2})).status,404);
  assert.deepEqual((await api('status',{token})).body,{code,state:'Chờ shop xác nhận'});
  const second=await api('order',order());
  assert.notEqual(second.body.code,code);
  assert.notEqual(second.body.token,token);
  const orders=await rows('SELECT source,status,customer FROM managed_orders ORDER BY id');
  assert.deepEqual(orders.map(o=>[o.source,o.status]),[['web','draft'],['web','draft']]);
  assert.notEqual(orders[0].customer,orders[1].customer);
  for (const table of ['draft_events','stock_holds','print_jobs','managed_payments']) assert.deepEqual(await rows('SELECT * FROM '+table),[]);
  await web(ctx(),'save',{version:1,name:'Thử',enabled:false});
  assert.equal((await api('catalog')).body.products.length,0);
  assert.deepEqual(await api('order',request),first);
  assert.equal((await api('order',order())).status,409);
  await rows("UPDATE managed_orders SET status='cancelled',stage='stopped' WHERE id=1");
  assert.deepEqual((await api('status',{token})).body,{code,state:'Đã hủy'});
});

test('WEB • cấu hình chỉ dành cho chủ, đổi giá lặp theo phiên bản, Zalo tách nguồn và kiểm quyền',async t=>{
  const {ctx,api,rows}=await setup(t);
  for (const role of ['staff','guest']) {
    await assert.rejects(web(ctx(role),'catalog'),{code:'DENIED'});
    await assert.rejects(web(ctx(role),'save',settings(1)),{code:'DENIED'});
  }
  await assert.rejects(web(ctx('guest'),'zalo',order()),{code:'DENIED'});
  await assert.rejects(web(ctx(),'save',settings(0)),{code:'WEB_STALE'});
  const invalid=settings(1);
  invalid.products[1].image='data:image/svg+xml;base64,PHN2Zz4=';
  await assert.rejects(web(ctx(),'save',invalid),{code:'WEB_IMAGE'});
  invalid.products[1].image='';
  invalid.products[0].variants[0].max=1;
  await assert.rejects(web(ctx(),'save',invalid),{code:'WEB_SIZE'});
  const owner=ctx();
  const data=settings(1,130000);
  assert.deepEqual(await web(owner,'save',data),{version:2});
  assert.deepEqual(await web(owner,'save',data),{version:2});
  await assert.rejects(web(owner,'save',settings(1)),{code:'WEB_CONFLICT'});
  assert.equal((await api('order',order())).body.issues[0].price,130000);
  const staff=ctx('staff');
  const payload=order();
  payload.lines[0].price=130000;
  const first=await web(staff,'zalo',payload);
  assert.deepEqual(await web(staff,'zalo',payload),first);
  assert.equal(first.total,130000);
  assert.equal(first.token,undefined);
  assert.equal((await rows('SELECT source FROM managed_orders'))[0].source,'zalo');
  assert.equal((await api('order',{...payload,requestId:staff.requestId})).status,200);
  assert.equal((await rows('SELECT id FROM managed_orders')).length,2);
  assert.equal((await api('order',order(),'2')).body.total,120000);
});

test('WEB • giao dịch lỗi khôi phục cả đơn lẫn khóa, đường dẫn công khai không cung cấp tài nguyên quản trị',async t=>{
  const {ctx,api,rows,base}=await setup(t);
  const guest=ctx('guest'),req=order();
  await assert.rejects(checkout({...guest,createOrder:async (...args)=>{
    await guest.createOrder(...args);
    throw new Error('rollback');
  }},'web',req),/rollback/);
  assert.deepEqual(await rows('SELECT id FROM managed_orders'),[]);
  assert.equal((await api('order',req)).status,200);
  assert.equal((await api('order',order(),'1',{Origin:'http://127.0.0.1:5555'})).status,403);
  assert.equal((await api('order',order(),'1',{'Content-Type':'text/plain'})).status,415);
  for (const url of ['/shop/.env','/shop/server.js','/shop/api.test.js','/shop/README.md','/shop/api/settings',
    '/shop/api/finance','/shop/api/admin','/socket.io/','/shop/remote.js']) {
    assert.equal((await fetch(base+url)).status,404);
  }
  const document=await fetch(base+'/shop?trial=1');
  assert.equal(document.url,base+'/shop/?trial=1');
  assert.match(document.headers.get('content-security-policy'),/frame-ancestors 'none'/);
  const adapter=await (await fetch(base+'/shop/api.js')).text();
  assert.doesNotMatch(adapter,/Đồ bộ|THU-0001|A01-H-90/);
  for (let i=0;i<30;i++) await api('order',req);
  assert.equal((await api('order',req)).status,429);
  assert.equal((await rows('SELECT id FROM managed_orders')).length,1);
});
