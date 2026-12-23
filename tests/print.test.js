import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {testDatabase} from './engine.js';
import {postgresDatabase,createStore} from '../lib/orders/database.js';
import {createSimulator} from '../lib/print/simulator.js';

const pg=process.env.ORDER_PG_TEST==='1';
let db,pool;
before(async()=>{
  db=pg?postgresDatabase('test'):await testDatabase();
  pool=pg?postgresDatabase('test'):db;
  if(pg)for(const conn of [db,pool]){
    const m=await conn.check();
    assert.equal(m.schema,'shop_tests');
    assert.equal(m.migration,'009');
  }
});
after(async()=>{if(pg)await pool.close();await db?.close();});
const cmd=(op,data={})=>({id:randomUUID(),op,data});
const contact={phone:'0900000011',recipient:'Không in tên',address:'Không in địa chỉ'};
const now=()=>new Date().toISOString();
const payment=()=>({amount:50000,verified:true,occurredAt:now(),account:'Quỹ bí mật',reference:randomUUID(),method:'bank'});
const products=[['A90','Bộ Gấu','Hồng','90',65000],['AK100','Áo khoác','Kem','100',110000]];
async function shop(qty=null){
  const channel='p'+randomUUID().slice(0,10),room={channel,roomId:'123'};
  const printer=createSimulator(),store=createStore(db,{printer}),peer=createStore(pool,{printer});
  const write=(op,data)=>store.write(room,cmd(op,data));
  for(const [sku,name,color,size,price] of products)await write('catalog',{sku,code:sku,name,color,size,price,aliases:[],active:true});
  if(qty!==null){
    const {stamp,version}=await store.stockView(channel);
    await store.stockWrite(channel,cmd('open',{stamp,version,minutes:1,startedAt:new Date(Date.now()-60000).toISOString(),
      orders:[],debts:[],external:[],lines:products.map(([sku])=>({sku,good:qty,cost:19536}))}));
  }
  const query=(sql,args=[])=>db.transaction(async tx=>(await tx.query(sql,[channel,...args])).rows);
  const jobs=()=>query('SELECT * FROM print_jobs WHERE channel=$1 AND origin<>\'test\' ORDER BY created_at');
  const ask=(op,props={})=>store.printing.request(room,{op,...props});
  const work=(s=store)=>s.printing.tick([channel]);
  const setup=async(paper=80)=>{
    const target={deviceId:'simulator',paper};
    const result=await ask('printerTest',{action:{id:randomUUID(),...target}});
    await work();
    const {test,config}=await ask('printer');
    assert.equal(test.id,result.id);
    assert.equal(test.state,'simulated');
    assert.ok(test.rows.some(r=>r.text.includes('IN THỬ')));
    return ask('printerSave',{action:{...target,revision:config?.revision??0,verified:true,enabled:true,testId:test.id}});
  };
  let i=10;
  const draft=async(complete=true)=>{
    const userId=String(++i),customer='u:'+userId;
    for(const [sku,,,,price] of products){
      const key='m:'+sku+i,chat={key,messageId:sku+i,userId,roomId:room.roomId,comment:'Tin riêng của khách',receivedAt:now()};
      await store.write(room,cmd('save',{key,reviewed:true,more:true,lines:[{sku,price,quantity:sku==='A90'?2:1}]}),chat);
    }
    const detail=()=>store.managedDetail(room,customer);
    const command=async(op,data={verified:true})=>{
      const {version,draftVersion}=await detail();
      return {...cmd(op,data),version,draftVersion,customer};
    };
    const act=async(op,data)=>store.manage(room,await command(op,data));
    if(complete)await act('contact',contact);
    return {customer,detail,command,act};
  };
  return {room,store,peer,printer,ask,query,jobs,work,setup,draft};
}

test('PRINT • một bill cho hai tin, hai kết nối, mất ACK, hai worker, cọc và in lại theo phiên bản',async()=>{
  const a=await shop(2),cfg=await a.setup(58),x=await a.draft();
  assert.equal((await a.jobs()).length,0);
  const request=await x.command('confirm');
  const [first,ack]=await Promise.all([a.store.manage(a.room,request),a.peer.manage(a.room,request)]);
  assert.deepEqual(first,ack);
  assert.equal((await x.detail()).history[0].confirmationId,request.id);
  await assert.rejects(a.peer.manage(a.room,{...request,id:randomUUID()}),{code:'STALE'});
  assert.deepEqual((await a.jobs()).map(j=>[j.origin,j.version,j.request_id,j.state]),[['auto',first.version,request.id,'waiting']]);
  assert.equal((await x.detail()).stock.holds.reduce((n,h)=>n+h.quantity,0),3);
  await Promise.all([a.work(),a.work(a.peer)]);
  await a.work(a.peer);
  assert.equal(a.printer.calls.length,2);
  const call=a.printer.calls[1];
  assert.equal(call.paper,58);
  assert.equal(call.device.id,cfg.id);
  const show=()=>a.ask('prints',{customer:x.customer});
  const latest=(await show()).jobs[0];
  assert.equal(latest.state,'simulated');
  assert.deepEqual(latest.rows,call.rows);
  const text=JSON.stringify(latest.rows);
  assert.match(text,/Tổng 3 món.*240\.000đ.*0đ.*240\.000đ/);
  assert.doesNotMatch(text,/Không in|0900000011|19536|Tin riêng|Quỹ bí mật/);
  const paid=await x.act('receive',payment());
  await a.work();
  assert.equal((await a.jobs()).length,1);
  assert.deepEqual((await show()).jobs[0].rows,latest.rows);
  const reprint={customer:x.customer,version:paid.version,action:{revision:cfg.revision,id:randomUUID(),reason:'Bổ sung cọc',checked:true}};
  const job=await a.ask('reprint',reprint);
  assert.equal((await a.ask('reprint',reprint)).id,job.id);
  await assert.rejects(a.ask('reprint',{...reprint,action:{...reprint.action,id:randomUUID()}}),{code:'RATE'});
  await a.work();
  assert.equal(a.printer.calls.length,3);
  const printed=JSON.stringify(a.printer.calls[2].rows);
  assert.match(printed,/BẢN IN LẠI.*50\.000đ.*190\.000đ/);
  assert.doesNotMatch(printed,/Quỹ bí mật|Không in|0900000011/);
  assert.equal((await x.detail()).version,paid.version);
  assert.deepEqual(await a.store.stockCheck(a.room.channel),[]);
});

test('PRINT • thiếu tồn, thiếu địa chỉ, xung đột và mất quyền sát commit không để lại job',async()=>{
  const a=await shop(1);await a.setup();
  const x=await a.draft(false);
  await assert.rejects(x.act('confirm'),{code:'CONTACT'});
  await x.act('contact',contact);
  const req=await x.command('confirm');
  await assert.rejects(a.store.manage(a.room,{...req,version:0}),{code:'STALE'});
  await assert.rejects(a.store.manage(a.room,req),{code:'SHORT'});
  assert.deepEqual(await a.jobs(),[]);
  const b=await shop(2);await b.setup();
  const y=await b.draft();
  let checks=0;
  await assert.rejects(b.store.manage(b.room,await y.command('confirm'),null,()=>++checks===1),{code:'SESSION'});
  assert.equal((await y.detail()).status,'draft');
  assert.deepEqual(await b.jobs(),[]);
  assert.deepEqual(await b.store.stockCheck(b.room.channel),[]);
  await b.work();
  assert.equal(b.printer.calls.length,1);
});

test('PRINT • mặc định tắt, không in bù, thao tác cũ/khác shop/giả mạo bị chặn',async()=>{
  const a=await shop(),b=await shop();
  const x=await a.draft();
  assert.equal((await a.ask('printer')).config,null);
  await x.act('confirm');
  const cfg=await a.setup();
  await a.work();
  assert.equal(a.printer.calls.length,1);
  assert.deepEqual(await a.jobs(),[]);
  assert.equal((await b.ask('printer')).config,null);
  const other=createStore(pool,{host:'computer-2'});
  assert.equal((await other.printing.request(a.room,{op:'printer'})).config,null);
  const test=(await a.ask('printer')).test;
  await assert.rejects(b.ask('printerSave',{action:{deviceId:cfg.id,paper:80,verified:true,enabled:true,revision:0,testId:test.id}}),
    {code:'VERIFY'});
  const action={id:randomUUID(),deviceId:cfg.id,paper:80};
  await assert.rejects(a.ask('printerTest',{action}),{code:'RATE'});
  for(const change of [{raw:'arbitrary'},{file:'foo'},{url:'http://example.invalid'},{channel:b.room.channel},{rows:[]}]){
    await assert.rejects(a.ask('printerTest',{action:{...action,...change}}),{code:'INVALID'});
  }
  await assert.rejects(a.ask('printerTest',{action:{...action,deviceId:'FILE:'}}),{code:'DEVICE'});
  await assert.rejects(a.store.printing.request(a.room,{op:'printerPause',action:{revision:1}},()=>false),{code:'SESSION'});
  await assert.rejects(a.store.printing.request({...a.room,roomId:'777'},{op:'prints',customer:x.customer}),{code:'ROOM'});
  const o=await x.detail();
  await assert.rejects(a.ask('reprint',{customer:x.customer,version:o.version,
    action:{id:randomUUID(),checked:false,reason:'',revision:1}}),{code:'REASON'});
  const y=await a.draft();await y.act('confirm');
  await a.ask('printerPause',{action:{revision:cfg.revision}});
  await a.work(a.peer);
  assert.equal((await a.jobs())[0].error_code,'PAUSED');
  assert.equal(a.printer.calls.length,1);
  assert.equal((await y.detail()).status,'confirmed');
});

test('PRINT • hai ID khác nhau tranh xác nhận, job cũ sau sửa, hủy, thu, soạn hay nhả đều dừng',async()=>{
  const a=await shop(16);await a.setup();
  for(const [action,why] of [['receive','STALE'],['edit','STALE'],['cancel','CANCELLED'],['stage','STALE'],['expire','BILL_REVIEW']]){
    const x=await a.draft(),req=await x.command('confirm');
    const results=await Promise.allSettled([a.store.manage(a.room,req),a.peer.manage(a.room,{...req,id:randomUUID()})]);
    assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
    const o=await x.detail();
    if(action==='expire'){
      await a.query("UPDATE stock_orders SET expires_at=clock_timestamp()-interval '1 second' WHERE channel=$1 AND order_id=$2",[o.id]);
      await assert.rejects(a.store.slip(a.room,x.customer,o.version,false,true),{code:'BILL_REVIEW'});
      await a.store.stockSweep(a.room.channel);
    }else if(action==='receive')await x.act(action,payment());
    else if(action==='edit')await x.act(action,{lines:o.lines.map(l=>({...l,quantity:1})),reason:'Giảm số lượng'});
    else if(action==='stage')await x.act('stage',{stage:'packing'});
    else await x.act('cancel',{verified:true,reason:'Đổi ý'});
    await a.work();
    const list=(await a.jobs()).filter(j=>j.order_id===o.id);
    assert.deepEqual(list.map(j=>[j.origin,j.error_code,j.state]),[['auto',why,'review']]);
  }
  assert.equal(a.printer.calls.length,1);
  assert.deepEqual(await a.store.stockCheck(a.room.channel),[]);
});

test('PRINT • giao hàng, trả theo dòng và phục hồi không tự tạo thêm bill',async()=>{
  const a=await shop(3);await a.setup();
  const x=await a.draft();await x.act('confirm');await a.work();
  await x.act('stage',{stage:'packing'});
  await x.act('stage',{stage:'ready'});
  const move=async(action,fields={})=>{
    const d=await x.detail();
    await a.store.stockWrite(a.room.channel,cmd('delivery',{action,orderId:d.id,orderVersion:d.version,version:d.stock.version,
      source:randomUUID(),...fields}));
  };
  await move('ship');await move('deliver');
  const o=await x.detail();
  assert.equal((await a.store.slip(a.room,x.customer,o.version,false,true)).total,240000);
  const fields={id:o.stock.parcels[0].id,quantity:1};
  await move('return',fields);
  await move('receive',fields);
  await move('inspect',{...fields,good:1,bad:0});
  await assert.rejects(a.store.slip(a.room,x.customer,o.version,false,true),{code:'BILL_REVIEW'});
  await assert.rejects(a.ask('reprint',{customer:x.customer,version:o.version,
    action:{revision:1,id:randomUUID(),reason:'Mờ',checked:true}}),{code:'BILL_REVIEW'});
  await a.work(a.peer);
  assert.equal((await a.jobs()).length,1);
  assert.equal(a.printer.calls.length,2);
});

test('PRINT • không có máy, không chuyển sang hàng đợi khác, bắt buộc kiểm tra lại',async()=>{
  const a=await shop();await a.setup();
  const x=await a.draft();await x.act('confirm');
  a.printer.device.id='other';
  await a.work();
  assert.equal((await a.jobs())[0].error_code,'DEVICE');
  assert.equal((await x.detail()).status,'confirmed');
  const {config,test}=await a.ask('printer');
  assert.equal(config.enabled,false);
  a.printer.device.id='simulator';
  await assert.rejects(a.ask('printerSave',{action:{deviceId:config.id,paper:80,verified:true,enabled:true,
    revision:config.revision,testId:test.id}}),{code:'VERIFY'});
  assert.equal(a.printer.calls.length,1);
});

const due=a=>a.query("UPDATE print_jobs SET next_at=clock_timestamp()-interval '1 second' WHERE channel=$1 AND origin='auto'");
test('PRINT • lỗi chắc chắn trước gửi chỉ thử lại 2, 5, 15 giây, không mất đơn',async()=>{
  const a=await shop();await a.setup();
  const x=await a.draft();await x.act('confirm');
  a.printer.device.status='offline';
  for(const [i,seconds] of [2,5,15,0].entries()){
    await a.work();
    const [job]=await a.jobs();
    assert.equal(job.state,seconds?'waiting':'review');
    assert.equal(job.attempts,i+1);
    assert.equal(Math.round((job.next_at-job.updated_at)/1000),seconds);
    assert.equal(job.error_code,'OFFLINE');
    await due(a);
  }
  await a.work(a.peer);
  assert.equal((await x.detail()).status,'confirmed');
  assert.equal(a.printer.calls.length,1);
  assert.equal((await a.jobs()).length,1);
});
test('PRINT • hết giấy trước khi gửi, khởi động lại và mất phản hồi sau khi có thể đã giao',async()=>{
  const a=await shop();await a.setup();
  const x=await a.draft();await x.act('confirm');
  a.printer.results.push({state:'retry',code:'PAPER'},new Error('thông báo riêng không được lưu'));
  await a.work();await due(a);await a.work(a.peer);
  const [job]=await a.jobs();
  assert.deepEqual([job.attempts,job.state,job.error_code],[2,'unknown','UNKNOWN']);
  await due(a);await a.work();
  assert.equal(a.printer.calls.length,3);
  assert.equal((await a.jobs())[0].state,'unknown');
  const current=await x.detail();
  await a.ask('reprint',{customer:x.customer,version:current.version,action:{id:randomUUID(),revision:1,checked:true,reason:'Đã kiểm tra giấy'}});
  await a.work();
  assert.equal(a.printer.calls.length,4);
  assert.equal((await a.jobs()).length,2);
});
test('PRINT • một worker đang gửi, worker khác không lấy job thứ hai trên cùng máy',async()=>{
  const a=await shop();await a.setup();
  const x=await a.draft(),y=await a.draft();
  await x.act('confirm');await y.act('confirm');
  const gate=Promise.withResolvers(),sent=Promise.withResolvers();
  const send=a.printer.send;
  a.printer.send=async job=>{sent.resolve();await gate.promise;return send(job);};
  const first=a.work();
  await sent.promise;
  try{
    assert.deepEqual((await a.jobs()).map(j=>j.state),['sending','waiting']);
    assert.equal(await a.work(a.peer),false);
    // Không giữ khóa đơn hoặc shop khi driver chờ phản hồi.
    await x.act('receive',payment());
  }finally{gate.resolve();await first;}
  await a.work(a.peer);
  assert.equal(a.printer.calls.length,3);
});

// Giả lập hợp đồng Windows ngay trên adapter. Không nạp windows.js, không mở schema bán.
async function driverFixture(){
  const a=await shop(),calls=[],inspections=[];
  const device={id:'mock-'+a.room.channel,name:'Quầy thử',driver:'Máy nhiệt mẫu',paper:80,status:'ready',blocked:false};
  const driver={
    async list(){return {devices:[device]};},
    async send(job){calls.push(job);return {state:'sent',jobId:100+calls.length};},
    async inspect(job){inspections.push(job);return null;}
  };
  const connection={target:'practice',transaction:db.transaction.bind(db)};
  const restart=()=>createStore(connection,{printer:driver,hardware:true});
  const server=restart();
  const listen=(op,action)=>server.printing.request(a.room,{op,action});
  const setup=async()=>{
    const target={paper:80,deviceId:device.id};
    const test=await listen('printerTest',{...target,id:randomUUID()});
    await a.work(server);
    return listen('printerSave',{...target,revision:0,enabled:true,verified:true,testId:test.id});
  };
  const confirm=async()=>{
    const x=await a.draft();
    await server.manage(a.room,await x.command('confirm'));
    return x;
  };
  return {...a,calls,inspections,device,driver,restart,server,listen,setup,confirm};
}

test('PRINT • thiết bị bị chặn, máy khác, cấu hình và dữ liệu thực hành tách biệt',async()=>{
  const a=await driverFixture(),name=a.device.name;
  for(const invalid of ['Microsoft Print to PDF','XPS','Fax','OneNote','FILE:','PORTPROMPT:']){
    a.device.name=invalid;
    await assert.rejects(a.listen('printerTest',{id:randomUUID(),deviceId:a.device.id,paper:80}),{code:'DEVICE'});
  }
  assert.equal(a.calls.length,0);
  a.device.name=name;
  await assert.rejects(a.listen('printerTest',{id:randomUUID(),deviceId:a.device.id,paper:58}),{code:'DRIVER'});
  await a.setup();
  assert.equal((await a.ask('printer')).config,null);
  const other=createStore({target:'live',transaction:db.transaction.bind(db)},{printer:a.driver,hardware:true});
  assert.equal((await other.printing.request(a.room,{op:'printer'})).config,null);
  assert.equal((await a.restart().printing.request(a.room,{op:'printer'})).config.id,a.device.id);
  const x=await a.confirm();
  assert.equal(await a.work(),false);
  assert.equal(await a.work(other),false);
  await a.work(a.server);
  assert.equal((await x.detail()).status,'confirmed');
  assert.equal(a.calls.length,2);
  assert.equal(a.calls[1].rows[0].text,'THỰC HÀNH · DỮ LIỆU GIẢ');
});

test('PRINT • Spooler dừng trước gửi và Windows đã nhận mã nhưng hết giấy, không gửi thêm',async()=>{
  const a=await driverFixture();
  await a.setup();const x=await a.confirm();
  const discover=a.driver.list;
  a.driver.list=async()=>({devices:[],code:'SPOOLER'});
  await a.work(a.server);
  assert.equal((await a.jobs())[0].state,'waiting');
  assert.equal(a.calls.length,1);
  a.driver.list=discover;
  await due(a);await a.work(a.restart());
  const [first]=await a.jobs();
  assert.deepEqual([first.state,first.windows_id,first.attempts],['sent',102,2]);
  a.driver.inspect=async({jobId,attempt})=>jobId===102&&attempt===first.attempt?{jobId,code:'PAPER'}:null;
  await due(a);await a.work(a.server);
  const [last]=await a.jobs();
  assert.deepEqual([last.state,last.windows_id,last.error_code],['sent',102,'PAPER']);
  a.driver.inspect=async()=>null;
  await due(a);await a.work(a.restart());
  assert.equal((await a.jobs())[0].state,'sent');
  assert.equal((await x.detail()).status,'confirmed');
  assert.equal(a.calls.length,2);
});

test('PRINT • sau crash chỉ dò mã lượt gửi, không tự gửi lại khi chưa rõ',async()=>{
  const a=await driverFixture();await a.setup();await a.confirm();
  const attempt=randomUUID();
  await a.query(`UPDATE print_jobs SET state='sending',attempts=1,attempt=$2,
    updated_at=clock_timestamp()-interval '2 minutes' WHERE channel=$1 AND origin='auto'`,[attempt]);
  await a.work(a.restart());
  assert.equal((await a.jobs())[0].state,'unknown');
  assert.equal(a.inspections[0].attempt,attempt);
  a.driver.inspect=async data=>data.attempt===attempt?{jobId:142}:null;
  await due(a);await a.work(a.restart());
  const [job]=await a.jobs();
  assert.deepEqual([job.state,job.windows_id,job.attempts],['sent',142,1]);
  assert.equal(a.calls.length,1); // Chỉ tờ thử.
});

test('PRINT • timeout sau StartDoc có ID không được retry, in lại phải kiểm tra và có lý do',async()=>{
  const a=await driverFixture();await a.setup();
  a.driver.send=async job=>{a.calls.push(job);return {state:'unknown',jobId:106,code:'TIMEOUT'};};
  const x=await a.confirm();
  await a.work(a.server);await due(a);await a.work(a.restart());
  const [job]=await a.jobs();
  assert.deepEqual([job.state,job.windows_id,job.attempts],['unknown',106,1]);
  assert.equal(a.calls.length,2);
  const req={op:'reprint',customer:x.customer,version:job.version,action:{id:randomUUID(),revision:1,reason:'Đã đối chiếu',checked:false}};
  await assert.rejects(a.server.printing.request(a.room,req),{code:'REASON'});
  assert.equal((await a.jobs()).length,1);
});

test('PRINT • lỗi driver sau StartDoc vẫn đối chiếu đúng mã, không gửi lại',async()=>{
  const a=await driverFixture();await a.setup();
  a.driver.send=async job=>{a.calls.push(job);return {state:'unknown',jobId:107,code:'DRIVER'};};
  await a.confirm();await a.work(a.server);
  const [original]=await a.jobs();
  assert.equal(original.state,'unknown');
  a.driver.inspect=async job=>job.attempt===original.attempt && job.jobId===107?{jobId:107,code:'DRIVER'}:null;
  await due(a);await a.work(a.restart());
  const [seen]=await a.jobs();
  assert.deepEqual([seen.state,seen.windows_id,seen.error_code],['sent',107,'DRIVER']);
  a.driver.inspect=async()=>({jobId:107});
  await due(a);await a.work(a.server);
  assert.equal((await a.jobs())[0].error_code,null);
  assert.equal(a.calls.length,2);
});

test('PRINT • ràng buộc duy nhất theo đơn và phiếu tồn cũ không tự xả sau mở lại',async()=>{
  const a=await shop();await a.setup();
  const x=await a.draft();await x.act('confirm');await a.work();
  const old=origin=>a.query(`INSERT INTO print_jobs(id,channel,host_key,request_id,order_id,version,origin,
      document_kind,device_id,name,driver,simulated,paper,revision,created_at,reason)
    SELECT $2,channel,host_key,$3,order_id,version,$4,document_kind,device_id,name,driver,simulated,paper,revision,
      clock_timestamp()-interval '10 minutes',$5 FROM print_jobs WHERE channel=$1 AND origin='auto'`,
    [randomUUID(),randomUUID(),origin,origin==='reprint'?'Đối chiếu':'']);
  await assert.rejects(old('auto'),{code:'23505'});
  await old('reprint');await a.work(a.peer);
  const [job]=await a.jobs();
  assert.deepEqual([job.state,job.error_code,job.attempts],['review','OLD',0]);
  assert.equal(a.printer.calls.length,2);
  if(pg) {
    await assert.rejects(a.query("UPDATE print_jobs SET version=123 WHERE channel=$1"),{code:'42501'});
    const [row]=await a.query(`SELECT has_table_privilege(current_user,'print_jobs','DELETE') AS del FROM draft_shops WHERE channel=$1`);
    assert.equal(row.del,false);
  }
});
