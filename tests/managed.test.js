import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash,randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createStore, postgresDatabase } from '../lib/orders/database.js';
import { testDatabase } from './engine.js';

const pg = process.env.ORDER_PG_TEST === '1';
let db, store;
const contact = {recipient:'Người nhận mẫu',phone:'0912345678',address:'Địa chỉ thử',note:'Ghi chú riêng'};
const receipt = (amount,reference=randomUUID()) => ({amount,method:'bank',account:'Quỹ A',reference,
  occurredAt:new Date().toISOString(),verified:true});
const cmd = (op,data) => ({op,data,id:randomUUID()});
const event = (key,userId='11') => ({key,userId,username:'thu',nickname:'Khách thử',comment:'Lấy mẫu này',
  messageId:key,receivedAt:new Date().toISOString()});
const items = [{sku:'A90',price:65000,quantity:2},{sku:'B',price:110000,quantity:1}];
const products = [...['90','100'].map(size=>({sku:'A'+size,code:'A',price:65000,name:'Bộ',size,color:'Hồng'})),
  {sku:'B',code:'B',price:110000,name:'Áo',size:'90',color:'Đỏ'}];
before(async()=>{
  db=pg?postgresDatabase('test'):await testDatabase();
  if(pg) assert.equal((await db.check()).schema,'shop_tests');
  store=createStore(db);
});
after(()=>db.close());

test('05,13 • trùng mã chuyển khoản ở hai đơn, cùng tên khác phiên, lệnh sai phòng không tạo nháp',async()=>{
  const a=await fixture();
  const b=await fixture({room:{...a.room,roomId:'202'}});
  await a.confirm(); await b.confirm();
  const req=await a.request('receive',receipt(50000,'TX-123'));
  const other=await b.request('receive',{...receipt(50000,' tx-123 '),account:'QUỸ A'});
  const results=await Promise.allSettled([a.write(req),b.write(other)]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(results.find(r=>r.status==='rejected').reason.code,'TRANSFER');
  const orders=await Promise.all([a.read(),b.read()]);
  assert.notEqual(orders[0].code,orders[1].code);
  assert.equal(orders.reduce((n,o)=>n+o.net,0),50000);
  const room={...a.room,roomId:'5555'};
  await assert.rejects(store.manage(room,req),{code:'ROOM'});
  await assert.rejects(store.managedDetail(room,a.customer),{code:'ROOM'});
  await assert.rejects(store.managedDetail({...a.room,channel:a.room.channel+'x'},a.customer),{code:'ROOM'});
  const missing=await db.transaction(tx=>tx.query('SELECT 1 FROM draft_rooms WHERE channel=$1 AND room_id=$2',[room.channel,room.roomId]));
  assert.equal(missing.rows.length,0);
});

if (pg) test('04,14 • tiến trình mới đọc lại cọc, SQL chặn sửa sổ, tràn số và sửa nháp đã khóa',async()=>{
  const a=await fixture();
  await a.confirm();
  await a.act('receive',receipt(50000));
  const order=await a.read();
  const run=`import {postgresDatabase,createStore} from './lib/orders/database.js';
    const db=postgresDatabase('test');
    try {
      const o=await createStore(db).managedDetail(JSON.parse(process.argv[1]),'u:11');
      console.log(JSON.stringify([o.net,o.due,o.payments.length]));
    } finally {await db.close()}`;
  const result=execFileSync(process.execPath,['--input-type=module','-e',run,JSON.stringify(a.room)],{windowsHide:true,encoding:'utf8'});
  assert.deepEqual(JSON.parse(result),[50000,190000,1]);
  for(const name of ['managed_payments','managed_journal','managed_slips','managed_lines','managed_contacts','draft_history']) {
    const {rows:[rights]}=await db.transaction(tx=>tx.query(`SELECT has_table_privilege($1,'INSERT') AS append,
      has_table_privilege($1,'UPDATE, DELETE, TRUNCATE') AS alter`,[name]));
    assert.deepEqual(rights,{append:true,alter:false});
  }
  for(const amount of ['0','-1','9007199254740992']) {
    await assert.rejects(db.transaction(tx=>tx.query(`INSERT INTO managed_payments
      (channel,order_id,version,direction,amount,occurred_at,method,account,reference,reason)
      VALUES($1,$2,999,'in',$3,now(),'cash','Quỹ thử','TEST','')`,[a.room.channel,order.id,amount])),{code:'23514'});
  }
  await assert.rejects(db.transaction(tx=>tx.query('UPDATE draft_orders SET version=version+1 WHERE scope=$1',[order.scope])),{code:'P0001'});
  assert.equal((await a.read()).payments.length,1);
});

async function fixture({room={channel:'f'+randomUUID().slice(0,8),roomId:'101'},user='11',lines=items,catalog=products}={}) {
  const customer='u:'+user;
  for(const v of catalog) await store.write(room,cmd('catalog',{...v,aliases:[],active:true}));
  const add=(key,lines)=>store.write(room,cmd('save',{key,reviewed:true,lines,more:true}),event(key,user));
  await add(user,lines);
  const read=()=>store.managedDetail(room,customer);
  const write=(request,chat)=>store.manage(room,request,chat);
  const request=async(op,data={})=>{
    const {version,draftVersion}=await read();
    return {...cmd(op,data),customer,version,draftVersion};
  };
  const act=async(op,data,chat)=>write(await request(op,data),chat);
  const confirm=async()=>{await act('contact',contact);return act('confirm',{verified:true});};
  return {room,customer,read,write,act,request,add,confirm};
}
const edit = (order,changes,reason='Khách đổi ý')=>({reason,lines:order.lines.map(({position,sku,quantity,price},i)=>
  ({position,sku,quantity,price,...changes[i]}))});

test('02 • đọc không tạo đơn, lưu dở, chặn hàng tạm và thiếu địa chỉ, không lộ liên hệ',async()=>{
  const a=await fixture({lines:[{name:'Tạm',quantity:1,price:70000}]});
  assert.equal((await a.read()).code,null);
  await a.act('contact',{...contact,address:''});
  await assert.rejects(a.act('confirm',{verified:true}),{code:'CONTACT'});
  await a.act('contact',contact);
  await assert.rejects(a.act('confirm',{verified:true}),{code:'SKU'});
  await a.act('edit',edit(await a.read(),[{sku:'A90'}]));
  await a.act('confirm',{verified:true});
  const order=await a.read();
  assert.equal(order.total,70000);
  assert.equal(order.contact.phone,contact.phone);
  const publicData=JSON.stringify([await store.managedRooms(a.room.channel),await store.open(a.room),await store.readRoom(a.room),order.history]);
  for(const field of Object.values(contact)) assert.ok(!publicData.includes(field));
  assert.equal(order.history[0].op,'confirm');
});

test('03 • thay đổi nháp, hai tab xác nhận, khóa đường ghi cũ, bổ sung có nguồn',async()=>{
  const a=await fixture();
  await a.act('contact',contact);
  const stale=await a.request('confirm',{verified:true});
  await a.add('33',[items[1]]);
  await assert.rejects(a.write(stale),{code:'DRAFT_CHANGED'});
  assert.equal((await a.read()).draftLines.length,3);
  await a.act('sync',{verified:true});
  const op=await a.request('confirm',{verified:true});
  const responses=await Promise.allSettled([a.write(op),a.write({...op,id:randomUUID()})]);
  assert.equal(responses.filter(r=>r.status==='fulfilled').length,1);
  assert.equal((await a.read()).total,350000);
  await assert.rejects(a.add('44',[items[1]]),{code:'MANAGED'});
  const [line]=(await a.read()).lines;
  for(const action of ['edit','append','attach','remove','restore']){
    await assert.rejects(store.write(a.room,cmd(action,{lineId:line.draftLine,version:2})),{code:'MANAGED'});
  }
  const data={...items[1],key:'44',reason:'Khách mua thêm'};
  await assert.rejects(a.act('add',data,event('44','22')),{code:'SOURCE'});
  await a.act('add',data,event('44'));
  await assert.rejects(a.act('add',data,event('44')),{code:'SOURCE'});
  assert.equal((await a.read()).total,460000);
  assert.equal((await store.open(a.room)).totals.value,350000);
});

test('04–06,12 • mất ACK, mã chuyển khoản liên đơn, thu đủ, giữ nguyên phiếu cũ',async()=>{
  const a=await fixture(),b=await fixture({room:a.room,user:'22'});
  await store.finish(a.room);
  await a.confirm(); await b.confirm();
  const first=await a.read();
  const op=await a.request('receive',receipt(50000,'Ab 123'));
  const result=await a.write(op);
  assert.deepEqual(await a.write({...op,data:{...op.data,reference:' ab123 '}}),result);
  await assert.rejects(a.write({...op,data:{...op.data,amount:1}}),{code:'KEY_CONFLICT'});
  await assert.rejects(b.act('receive',{...receipt(50000,'AB123'),account:' quỹa '}),{code:'TRANSFER'});
  const order=await createStore(db).managedDetail(a.room,a.customer);
  assert.equal(order.payments.length,1);
  assert.equal(order.due,190000);
  assert.equal((await store.slip(a.room,a.customer,first.version)).due,240000);
  const current=await store.slip(a.room,a.customer);
  assert.equal(current.due,190000);
  assert.equal(current.contact,undefined);
  assert.deepEqual(await store.slip(a.room,a.customer),current);
  await a.act('receive',receipt(50000));
  assert.equal((await a.read()).due,140000);
  await a.act('receive',receipt(140000));
  assert.equal((await a.read()).due,0);
  assert.equal((await a.read()).stage,'waiting');
  await a.act('stage',{stage:'packing'});
  await a.act('stage',{stage:'ready'});
  assert.equal((await a.read()).stage,'ready');
});

test('07,10 • điều chỉnh, lý do, bỏ dòng, tính riêng nợ và hoàn, giữ giá lịch sử',async()=>{
  const a=await fixture(),b=await fixture({room:a.room,user:'22'});
  await a.confirm(); await b.confirm();
  await a.act('receive',receipt(200000));
  const old=await a.read();
  await assert.rejects(a.act('edit',edit(old,[{quantity:1}],'')),{code:'REASON'});
  await a.act('edit',edit(old,[{sku:'A100',quantity:1}]));
  const order=await a.read();
  assert.equal(order.total,175000);
  assert.equal(order.refund,25000);
  assert.equal(order.payments.length,1);
  assert.equal(order.lines[0].size,'100');
  const [room]=await store.managedRooms(a.room.channel);
  assert.equal(room.totals.due,240000);
  assert.equal(room.totals.refund,25000);
  assert.equal(room.totals.confirmed,415000);
  assert.equal((await store.slip(a.room,a.customer,old.version)).total,240000);
  await a.act('edit',edit(order,[{price:62000},{remove:true}]));
  assert.equal((await a.read()).total,62000);
  await assert.rejects(a.act('edit',edit(await a.read(),[{remove:true}])),{code:'EMPTY'});
});

test('08–09 • hủy có lý do, thực hoàn hai phần, không thu thêm hay in đơn hủy',async()=>{
  const a=await fixture();
  await a.confirm();
  await a.act('receive',receipt(50000));
  await assert.rejects(a.act('cancel',{verified:true}),{code:'REASON'});
  await a.act('cancel',{verified:true,reason:'Đổi ý'});
  const o=await a.read();
  assert.deepEqual([o.total,o.due,o.net,o.refund,o.payments.length],[240000,0,50000,50000,1]);
  await assert.rejects(a.act('receive',receipt(1)),{code:'STATUS'});
  await assert.rejects(store.slip(a.room,a.customer),{code:'CANCELLED'});
  const refund=amount=>({...receipt(amount),receiptId:o.payments[0].id,reason:'Trả khách'});
  const op=await a.request('refund',refund(20000));
  assert.deepEqual(await a.write(op),await a.write(op));
  assert.equal((await a.read()).refund,30000);
  await assert.rejects(a.act('refund',refund(30001)),{code:'LIMIT'});
  await a.act('refund',refund(30000));
  assert.equal((await a.read()).refund,0);
});

test('11 • tiền bất hợp lệ, hai lần thu/hoàn đồng thời, rollback sau ghi tiền',async()=>{
  const a=await fixture();
  await a.confirm();
  for(const n of [-1,0,1.2,Number.MAX_SAFE_INTEGER+1,240001,'50000']) await assert.rejects(a.act('receive',receipt(n)));
  for(const changes of [{verified:false},{account:''},{reference:''},{occurredAt:'2026-12-01'},{occurredAt:'2026-02-31T09:00:00+07:00'}]){
    await assert.rejects(a.act('receive',{...receipt(1),...changes}));
  }
  const original=await a.read();
  const broken=createStore({transaction:fn=>db.transaction(tx=>fn({query:async(sql,args)=>{
    const result=await tx.query(sql,args);
    if(/INSERT INTO managed_payments/.test(sql)) throw new Error('rollback');
    return result;
  }}))});
  await assert.rejects(broken.manage(a.room,await a.request('receive',receipt(1))),/rollback/);
  assert.equal((await a.read()).version,original.version);
  assert.equal((await a.read()).payments.length,0);
  const race=async(op,data)=>{
    const req=await a.request(op,data);
    const answers=await Promise.allSettled([a.write(req),a.write({...req,id:randomUUID(),data:{...data,reference:randomUUID()}})]);
    assert.equal(answers.filter(r=>r.status==='fulfilled').length,1);
  };
  await race('receive',receipt(200000));
  await a.act('cancel',{verified:true,reason:'Đổi ý'});
  const {payments}=await a.read();
  await race('refund',{...receipt(120000),receiptId:payments[0].id,reason:'Hoàn'});
  assert.equal((await a.read()).refund,80000);
});

test('11 • thu tiền mặt có cảnh báo, không hoàn vượt khoản thu gốc',async()=>{
  const a=await fixture();
  await a.confirm();
  const cash={...receipt(50000),method:'cash',reference:''};
  await a.act('receive',cash);
  await assert.rejects(a.act('receive',cash),{code:'CASH_REPEAT'});
  await a.act('receive',{...cash,allowRepeat:true});
  const {payments}=await a.read();
  assert.notEqual(payments[0].reference,payments[1].reference);
  await a.act('cancel',{verified:true,reason:'Đổi ý'});
  await assert.rejects(a.act('refund',{...receipt(60000),receiptId:payments[0].id,reason:'Hoàn'}),{code:'LIMIT'});
});

test('FIX-04 • khóa giao dịch Unicode bảo toàn dấu, shop, chiều hoàn và ID yêu cầu',async()=>{
  const a=await fixture(), b=await fixture({room:a.room,user:'22'}),other=await fixture();
  for(const f of [a,b,other]) await f.confirm();
  const transfer={...receipt(50000,' ck-Ấ 04 '),account:'Quỹ A'.normalize('NFD')};
  const req=await a.request('receive',transfer);
  const result=await a.write(req);
  const same={...transfer,account:'  QUỸ\u00a0 A ',reference:'CK-Ấ04'.normalize('NFD')};
  assert.deepEqual(await a.write({...req,data:same}),result);
  await assert.rejects(b.act('receive',same),{code:'TRANSFER'});
  await assert.rejects(a.write({...req,data:{...same,account:'Quy A'}}),{code:'KEY_CONFLICT'});
  const {rows}=await db.transaction(tx=>tx.query('SELECT account,account_key,reference_key FROM managed_payments WHERE id=$1',[result.paymentId]),true);
  assert.deepEqual(rows,[{account:'Quỹ A',account_key:'QUỸA',reference_key:'CK-Ấ04'}]);
  await b.act('receive',{...same,account:'Quy A'});
  await b.act('receive',{...same,reference:'CK-Ấ05'});
  await other.act('receive',same);
  assert.equal((await b.read()).net,100000);
  assert.equal((await other.read()).net,50000);
  await a.act('cancel',{verified:true,reason:'Khách đổi ý'});
  const refund={...same,amount:20000,occurredAt:new Date().toISOString(),reason:'Trả khách',receiptId:result.paymentId};
  const out=await a.request('refund',refund);
  const returned=await a.write(out);
  assert.deepEqual(await a.write(out),returned);
  await assert.rejects(a.act('refund',{...refund,account:'quỹ a',reference:'ck-ấ04'}),{code:'TRANSFER'});
  const order=await a.read();
  assert.equal(order.refund,30000);
  assert.equal(order.payments[1].receiptId,result.paymentId);
  assert.equal(order.payments[0].remaining,30000);
});

test('FIX-04 • đối chiếu ID thu đã tạo từ 002 sau nâng cấp',async()=>{
  const a=await fixture();
  await a.confirm();
  const data={account:'Quỹ A',amount:50000,method:'bank',occurredAt:'2025-01-01T00:00:00Z',reference:' tx-123 ',verified:true};
  const request=await a.request('receive',data);
  const previous=[a.room.roomId,a.customer,'receive',request.version,request.draftVersion,
    {...data,account:'QUỸA',reference:'TX-123'}];
  // Mô phỏng mã do tiến trình 002 ghi ngay từ INSERT, không sửa nhật ký đã lưu.
  const legacy=createStore({transaction:fn=>db.transaction(tx=>fn({query(sql,args) {
    if (sql.includes('INSERT INTO managed_journal')) {
      args[4]=createHash('sha256').update(JSON.stringify(previous)).digest('hex');
    }
    return tx.query(sql,args);
  }}))});
  const saved=await legacy.manage(a.room,request);
  assert.deepEqual(await a.write({...request,data:{...data,account:'QUỸ A',reference:'TX-123'}}),saved);
  await assert.rejects(a.write({...request,data:{...data,amount:20000}}),{code:'KEY_CONFLICT'});
  assert.equal((await a.read()).payments.length,1);
});

async function confirmedSource() {
  // Mã mẫu A01 phải có trước khi lưu nháp, không đổi danh tính A100 sau khi dùng.
  const catalog=[
    ...['90','100'].map(size=>({code:'A01',name:'Bộ Gấu',size,color:'Hồng',sku:'A'+size,price:65000})),
    {code:'N01',sku:'N01',name:'Nón mây',size:'',color:'',price:35000}
  ];
  const a=await fixture({catalog,lines:[{sku:'A100',price:65000,quantity:1}]});
  await a.confirm();
  await a.act('receive',receipt(50000));
  const chat={...event('m:901'),messageId:'901',roomId:a.room.roomId,comment:'A01 hồng 90 + N01'};
  const lines=[
    {slot:'0-11-0',action:'keep',sku:'A90',quantity:1,price:65000},
    {slot:'14-17-0',action:'keep',sku:'N01',quantity:1,price:35000}
  ];
  const data={key:chat.key,lines,verified:true,reason:'Khách xác nhận bổ sung'};
  return {a,chat,lines,data};
}
test('FIX-04 • nhóm sau xác nhận, đúng khách, không ghi dở, cọc, phiếu cũ, xung đột và mất ACK',async()=>{
  const {a,chat,lines,data}=await confirmedSource();
  const before=await a.read(),old=await store.slip(a.room,a.customer);
  for(const forged of [{userId:'99'},{roomId:'999'},{key:'m:902'}]){
    await assert.rejects(a.act('add',data,{...chat,...forged}),{code:'SOURCE'});
  }
  for(const bad of [{verified:false},{lines:[lines[0]]},{lines:[lines[0],{...lines[1],price:0}]},
    {lines:[lines[0],{...lines[1],sku:'A100'}]},{lines:[lines[0],{...lines[1],quantity:2}]},{reason:''}]){
    await assert.rejects(a.act('add',{...data,...bad},chat));
  }
  await assert.rejects(a.act('add',{key:chat.key,...lines[0],reason:data.reason},chat));
  const op=await a.request('add',data);
  const broken=createStore({transaction:fn=>db.transaction(tx=>fn({query:async(sql,args)=>{
    const r=await tx.query(sql,args);
    if(sql.includes('INSERT INTO managed_lines') && args[2]===3) throw new Error('Lỗi dòng mới thứ hai');
    return r;
  }}))});
  await assert.rejects(broken.manage(a.room,op,chat),/Lỗi dòng mới thứ hai/);
  assert.deepEqual(await a.read(),before);
  const b={...op,id:randomUUID()};
  const race=await Promise.allSettled([a.write(op,chat),a.write(b,chat)]);
  assert.equal(race.filter(r=>r.status==='fulfilled').length,1);
  const winner=race[0].status==='fulfilled'?op:b;
  assert.deepEqual(await a.write(winner,chat),race.find(r=>r.status==='fulfilled').value);
  await assert.rejects(a.act('add',data,chat),{code:'SOURCE'});
  const result=await a.read();
  assert.deepEqual([result.total,result.net,result.due,result.version],[165000,50000,115000,before.version+1]);
  assert.deepEqual(result.payments,before.payments);
  assert.deepEqual(result.lines.map(l=>[l.sku,l.key]),[['A100','11'],['A90',chat.key],['N01',chat.key]]);
  assert.equal(result.history.length,before.history.length+1);
  assert.deepEqual(await store.slip(a.room,a.customer,old.version),{...old,currentVersion:result.version});
  assert.equal((await store.slip(a.room,a.customer)).due,115000);
  await store.finish(a.room);
  const next={...chat,key:'m:902'};
  await assert.rejects(a.act('add',{...data,key:next.key},next),{code:'ENDED'});
});
test('FIX-04 • nguồn mới sau xác nhận, chỉ bổ sung size, duyệt lặp theo dòng, không dùng đơn hủy',async()=>{
  const {a,chat,data,lines}=await confirmedSource();
  chat.comment='A01 + N01';
  const small={...lines[0],slot:'0-3-0'},cap={...lines[1],slot:'6-9-0'};
  const same={...small,sku:'A100'};
  await assert.rejects(a.act('add',{...data,lines:[same,cap],more:true},chat),{code:'REPEAT'});
  await a.act('add',{...data,lines:[{...same,more:true},cap]},chat);
  const next={...chat,key:'m:902'};
  await a.act('add',{...data,key:next.key,lines:[small],omitted:[{slot:cap.slot,confirmed:true}]},next);
  assert.equal((await a.read()).total,230000);
  await a.act('cancel',{verified:true,reason:'Khách hủy cả đơn'});
  await assert.rejects(a.act('add',{...data,key:'m:903'},{...chat,key:'m:903'}),{code:'STATUS'});
  assert.equal((await a.read()).refund,50000);
});
