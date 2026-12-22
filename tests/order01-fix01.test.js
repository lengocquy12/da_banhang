import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { analyze } from '../public/rules.js';
import { createStore } from '../lib/orders/store.js';
import { testDatabase } from './engine.js';

// Dữ liệu giả, chạy độc lập trên PGlite. Không mở TikTok hay đọc thông tin từ .env.
const catalog = [
  ...['90','100'].map(size => ({
    code:'A01', sku:'A01-H-'+size, name:'Bộ Gấu', aliases:['Gấu'],
    color:'Hồng', size, price:65000, active:true
  })),
  {code:'N01',sku:'N01',name:'Nón mây',aliases:[],color:'',size:'',price:35000,active:true}
];
const read = s => analyze(s, {catalog, thousands:true});
const protect = [
  'N01 không lấy nữa',
  'N01 ko chốt nha',
  'N01 giá nhiêu',
  'A01 hồng 90 còn hàng ko',
  'A01 hồng size 90 và size 100',
  'A01 hồng mình lấy size 90, size 100'
];
for (const text of protect) {
  test('Cần xem phiếu trước khi chốt — '+text, () => {
    assert.equal(read(text).quick, false, 'Không được gợi ý chốt một chạm');
  });
}
for (const [text, sku, quantity] of [['N01 35k','N01',1],['A01 hồng 90 x2','A01-H-90',2]]) {
  test('Giữ chốt nhanh cho câu rõ ràng — '+text, () => {
    const a = read(text);
    assert.equal(a.quick,true);
    assert.equal(a.choice?.sku,sku);
    assert.equal(a.quantity,quantity);
  });
}

function cmd(op,data) { return {op,id:randomUUID(),data}; }
function chat(id,comment) {
  return {key:'m:'+id,messageId:id,userId:'11',comment,username:'demo',nickname:'Khách thử',receivedAt:new Date().toISOString()};
}
function pick(message,sku,price,reviewed=true) {
  return cmd('save',{key:message.key,reviewed,lines:[{sku,price,quantity:1}]});
}
async function setup(t) {
  const db = await testDatabase();
  t.after(()=>db.close());
  const store=createStore(db);
  const room={channel:'shop_demo',roomId:'101'};
  const write=(command, source)=>store.write(room,command,source);
  for(const item of catalog) await write(cmd('catalog',item));
  return {write, open:()=>store.open(room)};
}

test('Server từ chối chốt nhanh câu phủ định dù giao diện gửi lựa chọn khớp SKU',async t=>{
  const {open,write}=await setup(t);
  const a=chat('100','N01 không lấy nữa');
  const result=await write(pick(a,'N01',35000,false),a).then(()=>null,e=>e.code);
  assert.equal((await open()).totals.value,0);
  assert.ok(result,'Cần trả trạng thái từ chối để người bán xem lại');
});

test('Hai tab chọn khác size trên cùng nguồn phải có cảnh báo xung đột',async t=>{
  const {open,write}=await setup(t);
  const a=chat('200','A01 65');
  await write(pick(a,'A01-H-90',65000),a);
  const outcome=await write(pick(a,'A01-H-100',65000),a).catch(e=>({code:e.code}));
  const state=await open();
  assert.equal(state.totals.value,65000);
  assert.equal(state.orders[0].lines[0].sku,'A01-H-90');
  assert.ok(outcome.conflict || ['SOURCE_CONFLICT','CONFLICT','STALE'].includes(outcome.code),
    'Tin đã chốt khác size không thể chỉ trả duplicate=true');
});

test('Hai thao tác giống hệt nhau với hai mã yêu cầu vẫn chỉ cộng một lần',async t=>{
  const {open,write}=await setup(t);
  const a=chat('201','N01 35k');
  await write(pick(a,'N01',35000),a);
  await write(pick(a,'N01',35000),a);
  assert.equal((await open()).totals.value,35000);
});

test('Đổi SKU đã bán phải được chặn hoặc vẫn phát hiện khách mua lặp cùng sản phẩm',async t=>{
  const {open,write}=await setup(t);
  const a=chat('300','N01 35k'), b=chat('301','N01 35k');
  await write(pick(a,'N01',35000),a);
  const renamed=await write(cmd('catalog',{...catalog[2],oldSku:'N01',sku:'N01-MOI'}))
    .then(()=>true,e=>{
      assert.ok(['SKU_IN_USE','SKU','CONFLICT'].includes(e.code),'Lỗi đổi mã phải có nguyên nhân rõ ràng');
      return false;
    });
  if(renamed){
    await write(pick(b,'N01-MOI',35000),b).catch(e=>assert.equal(e.code,'REPEAT'));
  }
  const state=await open();
  assert.equal(state.totals.value,35000,'Phải yêu cầu xác nhận mua thêm trước khi tăng tổng');
  assert.equal(state.totals.items,1);
});
