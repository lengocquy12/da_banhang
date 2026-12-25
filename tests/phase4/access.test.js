import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID as uuid,randomBytes} from 'node:crypto';
import {io} from 'socket.io-client';
import {testDatabase} from '../engine.js';
import {localOptions,postgresDatabase} from '../../lib/orders/database.js';
import {accounts,localOwner} from '../../lib/operations/accounts.js';
import {guardDestination,restoreName} from '../../lib/operations/storage.js';
import {runtime} from '../../lib/operations/runtime.js';
import {createPhaseServer} from '../../lib/phase3/server.js';
import {trialConnection} from '../../lib/operations/trial.js';

const source=()=>process.env.ORDER_PG_TEST==='1'?postgresDatabase('test'):testDatabase();
const rnd=()=>randomBytes(18).toString('hex');
const channel=()=>'test_'+randomBytes(6).toString('hex');
const limits=()=>AbortSignal.timeout(12000);
const data={PGHOST:'localhost',PGPORT:'5432',PGDATABASE:'da_banhang',PGTESTDATABASE:'da_banhang_phase4_test',
  PGUSER:'test_app',PGPASSWORD:rnd(),SHOP_TIKTOK_ID:'sample'};

test('GĐ4 01 · khóa sai môi trường, không đọc thông tin payOS bán trong nghiệm thu hoặc khởi động trên bản phục hồi',()=>{
  const cfg=runtime({...data,PAYOS_ENABLED:'1',PAYOS_API_KEY:rnd()},true);
  assert.equal(cfg.env.PAYOS_API_KEY,undefined);
  assert.equal(cfg.shop,'shop_nghiemthu');
  assert.equal(cfg.origin,'http://localhost:3023');
  assert.throws(()=>runtime({...data,PGDATABASE:'da_banhang_phase4_test'},true));
  assert.throws(()=>localOptions('acceptance',{...data,PGACCEPTDATABASE:data.PGDATABASE}));
  assert.throws(()=>localOptions('acceptance',{...data,PGACCEPTDATABASE:'bad_name'}));
  assert.throws(()=>runtime({...data,SHOP_PORT:'3032'},false));
  assert.throws(()=>runtime({...data,SHOP_PUBLIC_URL:'http://shop.invalid'},false));
  assert.throws(()=>runtime({...data,PGDATABASE:restoreName()},false));
  assert.throws(()=>guardDestination(data,data.PGDATABASE));
  assert.throws(()=>guardDestination(data,'postgres'));
  const dest=restoreName();
  assert.throws(()=>guardDestination({...data,PGTESTDATABASE:dest},dest));
  assert.doesNotThrow(()=>guardDestination(data,dest));
  assert.throws(()=>createPhaseServer({db:{target:'live'},access:{},shop:'shop'}));
});

async function setup(t){
  const raw=await source();
  if(raw.target==='test')assert.equal((await raw.check()).schema,'shop_tests');
  const db={target:'acceptance',transaction:raw.transaction.bind(raw)};
  const servers=[];
  t.after(async()=>{for(const s of servers)await s.close();await raw.close();});
  const shop=channel(),pw=rnd();
  await localOwner(db,shop,'owner',pw);
  await assert.rejects(localOwner(db,shop,'owner2',rnd()),{code:'EXISTS'});
  async function server(name=shop){
    const s=createPhaseServer({db,shop:name,createConnection:trialConnection});
    servers.push(s);
    return s.listen(0,0);
  }
  const {url,shopUrl}=await server();
  return {db,shop,url,shopUrl,pw,server};
}
async function post(url,path,body,session={},overrides={}) {
  const r=await fetch(url+'/desk-api/'+path,{method:'POST',headers:{origin:url,'content-type':'application/json',
    cookie:session.cookie??'','x-shop-csrf':session.csrf??'',...overrides},body:JSON.stringify(body)});
  return {status:r.status,body:r.headers.get('content-type')?.includes('json')?await r.json():await r.text(),cookie:r.headers.get('set-cookie')};
}
const ask=(url,s,op,data)=>post(url,'accounts',{op,data},s);
const call=(url,s,group,op,data={})=>post(url,'call',{requestId:uuid(),group,op,data},s);
async function login(url,username,password,session){
  const r=await post(url,'login',{username,password},session);
  assert.equal(r.status,200);
  assert.match(r.cookie,/HttpOnly/i);
  assert.match(r.cookie,/SameSite=Strict/i);
  return {cookie:r.cookie.split(';')[0],csrf:r.body.csrf};
}
async function socket(url,session,ok=true){
  const client=io(url,{transports:['websocket'],extraHeaders:{Origin:url,Cookie:session.cookie},auth:{csrf:session.csrf},
    forceNew:true,reconnection:false});
  const connected=await new Promise(resolve=>{
    client.once('connect',()=>resolve(true));client.once('connect_error',()=>resolve(false));
  });
  if(!connected||!ok)client.close();
  assert.equal(connected,ok);
  return client;
}
test('GĐ4 01 · cookie riêng, 2 shop, phiên cũ, hạ quyền chủ, khóa nhân viên, CSRF và Socket.IO',async t=>{
  const {db,shop,url,shopUrl,pw,server}=await setup(t);
  assert.notEqual(new URL(url).hostname,new URL(shopUrl).hostname);
  assert.equal((await fetch(shopUrl+'/shop/?trial=101')).status,403);
  for(const path of ['/desk-api/session','/socket.io/','/live','/.env','/desk/index.html'])
    assert.equal((await fetch(shopUrl+path)).status,404,path);
  assert.equal((await post(url,'session',{}, {},{'x-shop-device':rnd()})).body.role,undefined);
  assert.equal((await post(url,'login',{}, {},{origin:shopUrl})).status,403);
  assert.equal((await call(url,{},'orders','list')).status,401);
  const a=await login(url,'owner',pw);
  const b=await login(url,'owner',pw,a);
  assert.notEqual(a.cookie,b.cookie);
  assert.equal((await call(url,a,'orders','list')).status,401);
  assert.equal((await call(url,{...b,csrf:'invalid'},'orders','list')).status,403);
  assert.equal((await call(url,b,'demo','sample')).status,403);
  assert.equal((await call(url,b,'finance','snapshot',{channel:channel()})).status,403);
  assert.equal((await call(url,b,'orders','list',{role:'owner'})).status,403);
  assert.equal((await call(url,b,'orders','list')).status,200);
  const other=channel();
  await localOwner(db,other,'owner',rnd());
  const second=await server(other);
  assert.equal((await call(second.url,b,'orders','list')).status,401);
  await socket(second.url,b,false);
  assert.notEqual((await ask(url,b,'access',{username:'owner',kind:'staff',locked:true,current:pw})).status,200);
  const password=rnd(),name='tester';
  assert.equal((await ask(url,b,'add',{username:name,kind:'owner',name:'Quản lý thử',password,current:pw})).status,200);
  const manager=await login(url,name,password);
  const live=await socket(url,manager);
  t.after(()=>live.close());
  const disconnected=once(live,'disconnect',{signal:limits()});
  assert.equal((await ask(url,b,'access',{username:name,kind:'staff',locked:false,current:pw})).status,200);
  await disconnected;
  assert.equal((await call(url,manager,'finance','snapshot')).status,401);
  const staff=await login(url,name,password);
  await socket(url,staff,false);
  assert.equal((await fetch(url+'/live',{headers:{cookie:staff.cookie},redirect:'manual'})).status,302);
  for(const [group,op] of [['pay','snapshot'],['finance','snapshot'],['report','snapshot'],['orders','write'],
    ['web','save'],['operations','status']])assert.equal((await call(url,staff,group,op)).status,403,group);
  assert.equal((await call(url,staff,'orders','shift')).status,200);
  assert.equal((await ask(url,staff,'access',{username:name,kind:'owner'})).status,403);
  const staffList=await ask(url,staff,'list');
  assert.equal(staffList.body.sessions.length,1);
  assert.equal(staffList.body.history.length,0);
  assert.equal((await ask(url,b,'revoke',{id:staffList.body.current})).status,200);
  assert.equal((await call(url,staff,'orders','list')).status,401);
  const fresh=await login(url,name,password);
  assert.equal((await ask(url,b,'access',{username:name,kind:'staff',locked:true,current:pw})).status,200);
  assert.equal((await post(url,'login',{username:name,password})).status,401);
  assert.equal((await call(url,fresh,'orders','list')).status,401);
  const list=(await ask(url,b,'list')).body;
  for(const secret of [pw,password,manager.csrf,staff.cookie,'token_hash','password_hash'])assert(!JSON.stringify(list).includes(secret));
  assert(list.history.some(x=>x.actor==='tester'&&x.action==='finance.snapshot'&&x.outcome==='denied'));
  assert(list.history.some(x=>x.action==='account.revoke'));
});
test('GĐ4 01 · đổi mật khẩu, đặt lại có kiểm soát, giới hạn đăng nhập, hết hạn trên socket đã mở',async t=>{
  const {db,url,pw,shop}=await setup(t);
  const owner=await login(url,'owner',pw);
  const newPw=rnd();
  assert.equal((await ask(url,owner,'password',{password:newPw,current:pw})).status,200);
  assert.equal((await call(url,owner,'orders','list')).status,401);
  assert.equal((await post(url,'login',{username:'owner',password:pw})).status,401);
  const next=await login(url,'owner',newPw);
  const live=await socket(url,next);t.after(()=>live.close());
  const disconnect=once(live,'disconnect',{signal:limits()});
  await db.transaction(tx=>tx.query("UPDATE shop_sessions SET expires_at=now()-interval '1 hour' WHERE channel=$1",[shop]));
  live.emit('manager:request',{op:'access'},()=>{});
  await disconnect;
  assert.equal((await call(url,next,'orders','shift')).status,401);
  const last=rnd();
  await localOwner(db,shop,'owner',last,{reset:true});
  const after=await login(url,'owner',last);
  const staffPw=rnd(),second=rnd();
  assert.equal((await ask(url,after,'add',{kind:'staff',username:'saler',name:'Nhân viên',password:staffPw,current:last})).status,200);
  assert.equal((await ask(url,after,'reset',{username:'saler',current:last,password:second})).status,200);
  await login(url,'saler',second);
  for(let i=0;i<6;i++)assert.equal((await post(url,'login',{username:'nouser',password:rnd()})).status,401);
  assert.equal((await post(url,'login',{username:'nouser',password:rnd()})).status,429);
  assert.equal(await accounts(db,shop).resolve('invalid'),null);
});
