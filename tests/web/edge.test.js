import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createServer,request} from 'node:http';
import {request as https} from 'node:https';
import {spawnSync} from 'node:child_process';
import {createHash,randomUUID,X509Certificate} from 'node:crypto';
import {existsSync} from 'node:fs';
import {mkdir} from 'node:fs/promises';
import express from 'express';
import {chromium} from 'playwright-core';
import {executablePath} from '../fixture.js';
import {testDatabase} from '../engine.js';
import {configureGuest,publicOrigin} from '../../lib/web/edge.js';
import {installShopRoutes} from '../../lib/web/routes.js';
import {guestProxy} from '../../deploy/guest-https.js';
import {installShop,web,readPublic} from '../../lib/web/service.js';
import {pay,installWebhook} from '../../lib/pay/service.js';
import {context} from '../../lib/phase3/context.js';
import {orderAction} from '../../lib/phase3/demo.js';
import {createStore} from '../../lib/orders/store.js';

const loop='127.0.0.1',hostname='shop.example.test';
const close=server=>new Promise(resolve=>{
  server.closeAllConnections();
  server.close(resolve);
});
async function local(t,server,port=0) {
  server.listen(port,loop);
  await once(server,'listening');
  t.after(()=>close(server));
  return server.address().port;
}

// Always dial loopback. Verify the test certificate against the generated CA in memory.
function visit(port,path,{method='GET',data,headers={},cert}={}) {
  return new Promise((resolve,reject)=>{
    const req=(cert?https:request)({host:loop,port,path,method,headers,agent:false,
      ...(cert?{servername:hostname,ca:cert}:{})},res=>{
      let body='';
      res.setEncoding('utf8');
      res.on('data',s=>body+=s);
      res.on('end',()=>resolve({code:res.statusCode,headers:res.headers,body}));
    });
    req.on('error',reject);
    req.end(data);
  });
}

test('WEB GD4 • chỉ tin một proxy đúng IP, chặn sai Host/Origin và giới hạn riêng từng khách',async t=>{
  const site='https://'+hostname;
  assert.equal(publicOrigin(site+'/',loop),site);
  assert.equal(publicOrigin('',''),'');
  for (const [address,proxy] of [[site,''],[site,'*'],['http://'+hostname,loop],[site+'/shop/',loop],
    ['https://localhost',loop],['https://127.0.0.1',loop],['https://a@'+hostname,loop]]) {
    assert.throws(()=>publicOrigin(address,proxy));
  }
  const make=async(origin,proxy,enabled=true)=>{
    const app=express();
    configureGuest(app,{origin:()=>origin,proxy,enabled});
    installShopRoutes(app,req=>req.ip,{checkout:async ip=>({code:ip}),readPublic:async()=>({})});
    app.post('/payos/webhook',(_,res)=>res.sendStatus(204));
    return local(t,createServer(app));
  };
  const right=await make(site,loop),wrong=await make(site,'192.0.2.1');
  const headers={host:hostname,origin:site,'x-forwarded-host':hostname,'x-forwarded-proto':'https',
    'x-forwarded-for':'192.0.2.2','content-type':'application/json'};
  const send=(port,extra={},query='')=>visit(port,'/shop/api/order'+query,{method:'POST',headers:{...headers,...extra},data:'{}'});
  assert.equal((await send(wrong)).code,403);
  for (const update of [{host:'other.example.test'},{origin:'https://other.example.test'},{origin:''},
    {'x-forwarded-proto':'http'},{'x-forwarded-host':'other.example.test'},{'x-forwarded-for':'1.2.3.4, 192.0.2.2'},
    {'sec-fetch-site':'cross-site'},{forwarded:'host=other.example.test'}]) {
    assert.equal((await send(right,update)).code,403);
  }
  assert.equal((await send(right,{},'?trial=1')).code,403);
  assert.equal((await visit(right,'/shop/art.js',{headers})).code,404);
  for (let n=0;n<30;n++) assert.equal((await send(right)).code,200);
  assert.equal((await send(right)).code,429);
  const another=await send(right,{'x-forwarded-for':'192.0.2.3'});
  assert.equal(another.code,200);
  assert.equal(JSON.parse(another.body).code,'192.0.2.3');
  const paused=await make(site,loop,false);
  assert.equal((await send(paused)).code,503);
  assert.equal((await visit(paused,'/payos/webhook',{method:'POST',headers})).code,204);
  const direct=await make('http://localhost:3023','');
  assert.equal((await visit(direct,'/shop/',{headers:{host:'127.0.0.1:3023'}})).code,403);
  assert.equal((await visit(direct,'/shop/',{headers:{host:'localhost:3023','x-forwarded-for':'192.0.2.7'}})).code,403);
  assert.equal((await visit(direct,'/shop/',{headers:{host:'localhost:3023'}})).code,200);
});

// The key never leaves this test process and its short-lived child. No trust-store changes.
function fixtureTLS() {
  const windows=process.platform==='win32';
  let pem;
  if (windows) pem=spawnSync('pwsh.exe',['-NoProfile','-NonInteractive','-Command',`
    $ErrorActionPreference='Stop'
    $rsa=[Security.Cryptography.RSA]::Create(2048)
    $req=[Security.Cryptography.X509Certificates.CertificateRequest]::new('CN=shop.example.test',$rsa,[Security.Cryptography.HashAlgorithmName]::SHA256,[Security.Cryptography.RSASignaturePadding]::Pkcs1)
    $san=[Security.Cryptography.X509Certificates.SubjectAlternativeNameBuilder]::new()
    $san.AddDnsName('shop.example.test')
    $req.CertificateExtensions.Add($san.Build())
    $cert=$req.CreateSelfSigned([DateTimeOffset]::UtcNow.AddMinutes(-5),[DateTimeOffset]::UtcNow.AddDays(1))
    $cert.ExportCertificatePem()
    $rsa.ExportPkcs8PrivateKeyPem()
    $cert.Dispose()
    $rsa.Dispose()
  `],{encoding:'utf8',windowsHide:true}).stdout;
  if (!pem) {
    const git=process.env.ProgramFiles+'/Git/usr/bin/openssl.exe';
    pem=spawnSync(windows && existsSync(git)?git:'openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1',
      '-subj','/CN='+hostname,'-addext','subjectAltName=DNS:'+hostname,'-keyout','-','-out','-'],
      {encoding:'utf8',windowsHide:true}).stdout;
  }
  const cert=pem?.match(/-----BEGIN CERTIFICATE-----[^-]+-----END CERTIFICATE-----/)?.[0];
  const key=pem?.match(/-----BEGIN PRIVATE KEY-----[^-]+-----END PRIVATE KEY-----/)?.[0];
  assert.ok(cert && key,'Cần PowerShell 7 hoặc OpenSSL để tạo chứng thư HTTPS tạm thời.');
  const pin=createHash('sha256').update(new X509Certificate(cert).publicKey.export({type:'spki',format:'der'})).digest('base64');
  return {cert,key,pin};
}

async function seed(t,origin) {
  const db=await testDatabase();
  db.target='acceptance';
  t.after(()=>db.close());
  const channel='test_web',store=createStore(db);
  const owner=()=>context(db,channel,{role:'owner',actor:'Chủ thử',store,shopUrl:origin+'/shop/'});
  const cmd=(op,data)=>({id:randomUUID(),op,data});
  const variants=[['A01','A01-H-90',120000,'Bộ Gấu','Hồng','90'],['A01','A01-X-90',120000,'Bộ Gấu','Xanh','90'],
    ['N01','N01',35000,'Nón mây','','']];
  for (const [code,sku,price,name,color,size] of variants) {
    await store.write({channel,roomId:'123'},cmd('catalog',{active:true,code,sku,name,color,size,price,aliases:[]}));
  }
  const {stamp,version}=await store.stockView(channel);
  await store.stockWrite(channel,cmd('open',{version,stamp,startedAt:new Date(Date.now()-60000).toISOString(),
    minutes:30,orders:[],external:[],debts:[],lines:variants.map(([,sku])=>({sku,good:3,cost:20000}))}));
  const data={name:'Shop kiểm thử',enabled:true,version:0,products:[
    {code:'A01',variants:[{sku:'A01-H-90',enabled:true},{sku:'A01-X-90',enabled:true}]},
    {code:'N01',variants:[{sku:'N01',enabled:true}]}
  ]};
  await assert.rejects(web({...owner(),acceptance:false},'save',data),{code:'WEB_SETTINGS'});
  await web(owner(),'save',data);
  assert.equal((await readPublic({...owner(),acceptance:false})).enabled,false);
  const policy={contact:'Liên hệ mẫu',privacy:'Chỉ nhập dữ liệu giả',delivery:'Không giao hàng thật',returns:'Ví dụ đổi hàng'};
  await web({...owner(),acceptance:false},'save',{name:data.name,enabled:true,version:1,policy});
  const actual=await readPublic({...owner(),acceptance:false});
  assert.equal(actual.products[0].art,'');
  assert.deepEqual(actual.policy,policy);
  return {db,owner,channel};
}

test('WEB GD4 • HTTPS cục bộ, 375 px gửi giỏ, tra đơn và QR, 1366 px mở lại, callback chỉ đọc',
  {timeout:120000,skip:!executablePath && 'Cần Chrome hoặc Edge'},async t=>{
  const {cert,key,pin}=fixtureTLS();
  const probe=createServer().listen(0,loop);
  await once(probe,'listening');
  const port=probe.address().port;
  await close(probe);
  const host=hostname+':'+port,origin='https://'+host,shopUrl=origin+'/shop/';
  const {db,owner,channel}=await seed(t,origin);
  const app=express(),seen=[];
  let accepted=0;
  configureGuest(app,{origin:()=>origin,proxy:loop,acceptance:true});
  app.use((req,res,next)=>{
    seen.push({url:req.url,ip:req.ip,secret:Boolean(req.headers.cookie || req.headers.authorization || req.headers['x-shop-device'])});
    next();
  });
  installShop(app,()=>context(db,channel,{shopUrl,onOrder:()=>{accepted++;}}));
  installWebhook(app,owner);
  const shopPort=await local(t,createServer(app));
  await local(t,guestProxy({cert,key,origin,shopPort,callbacks:true}),port);
  const get=(path,headers={})=>visit(port,path,{headers:{host,...headers},cert});
  const catalog=await get('/shop/api/catalog',{'x-forwarded-for':'192.0.2.99',cookie:'ignored=1',authorization:'test','x-shop-device':'test'});
  assert.equal(catalog.code,200);
  assert.equal(seen.at(-1).ip,loop);
  assert.equal(seen.at(-1).secret,false);
  assert.equal(catalog.headers['referrer-policy'],'no-referrer');
  assert.equal((await get('/shop/?trial=123')).code,403);
  for(const path of ['/','/desk','/desk-api/session','/socket.io/','/live','/.env','/config/','/shop/remote.js',
    '/shop/api.test.js','/shop/../desk','/shop/screenshots/','/shop/api/settings','/shop/api/payment','/payos/webhook']) {
    assert.equal((await get(path)).code,404,path);
  }
  const browser=await chromium.launch({executablePath,headless:true,args:[
    '--disable-background-networking','--no-proxy-server','--host-resolver-rules=MAP '+hostname+' '+loop,
    '--ignore-certificate-errors-spki-list='+pin
  ]});
  const errors=[];
  t.after(async()=>{await browser.close();assert.deepEqual(errors,[]);});
  const page=await browser.newPage({locale:'vi-VN',viewport:{width:375,height:812},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(15000);
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  const click=name=>page.getByRole('button',{name,exact:true}).click();
  const capture=async name=>{
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth &&
      [...document.querySelectorAll('dialog[open]')].every(d=>d.scrollWidth<=d.clientWidth+1)));
    if (process.env.WEB_SHOTS==='1') {
      await mkdir('test-results/web',{recursive:true});
      await page.screenshot({path:'test-results/web/'+name+'.png',animations:'disabled',maskColor:'#203657',
        mask:[page.locator('#order-token,#receipt-link,.payment-box img')]});
    }
  };
  await page.goto(shopUrl);
  await page.getByText('NGHIỆM THU CÔ LẬP · Dữ liệu giả').waitFor();
  await capture('https-mobile');
  for(const action of ['Xem Bộ Gấu','Hồng','Size 90','Thêm vào giỏ','Mua thêm','Xem Nón mây','Thêm vào giỏ','Liên kết Zalo']) {
    await click(action);
  }
  const shared=new URL(await page.getByLabel('Liên kết giỏ hàng').inputValue());
  assert.equal(shared.origin,origin);
  assert.deepEqual([...shared.searchParams],[['zalo','A01-H-90:1,N01:1']]);
  assert.equal(shared.hash,'');
  await click('Tiếp tục đặt hàng');
  await click('Điền thông tin mẫu');
  await click('Gửi đơn cho shop');
  await page.getByText('Chờ shop xác nhận',{exact:true}).waitFor();
  assert.equal(accepted,1);
  const tracking=new URL(await page.getByLabel('Liên kết tra cứu riêng').inputValue());
  assert.equal(tracking.origin,origin);
  const token=tracking.hash.slice(1);
  const rows=async sql=>(await db.query(sql)).rows;
  const [{id}]=await rows('SELECT id FROM managed_orders');
  const version=async()=>(await rows('SELECT version FROM managed_orders'))[0].version;
  await assert.rejects(pay(owner(),'qr',{orderId:id,version:await version()}),{code:'ORDER'});
  assert.deepEqual(await rows('SELECT request_id FROM pay_qr'),[]);
  await orderAction(owner(),id,'confirm',{verified:true});
  const qr=await pay(owner(),'qr',{orderId:id,version:await version()});
  assert.equal(qr.shareUrl.split('#')[0],shopUrl);
  const privateToken=qr.shareUrl.split('#pay=')[1];
  assert.notEqual(token,privateToken);
  const post=(op,data)=>visit(port,'/shop/api/'+op,{method:'POST',cert,data:JSON.stringify(data),
    headers:{host,origin,'content-type':'application/json'}});
  assert.equal((await post('payment',{token})).code,404);
  assert.equal((await post('status',{token:privateToken})).code,404);
  assert.equal((await post('payment',{token:privateToken,orderId:id})).code,404);
  const info=JSON.parse((await post('payment',{token:privateToken})).body);
  assert.deepEqual(Object.keys(info).sort(),['amount','checkout','expiresAt','image','provider','simulation','state']);
  assert.equal(info.checkout,null);
  await click('Xem trạng thái');
  await page.getByAltText('Mã QR mô phỏng').waitFor();
  assert.equal(await page.locator('.payment-box strong').innerText(),'155.000đ');
  await capture('https-qr-mobile');
  const [{return_id}]=await rows('SELECT return_id FROM pay_qr');
  const callback='/payos/return/'+return_id+'?status=PAID';
  assert.match((await get(callback)).body,/chưa xác nhận/);
  assert.equal((await rows('SELECT id FROM managed_payments')).length,0);
  await page.setViewportSize({width:1366,height:768});
  await page.goto(qr.shareUrl);
  await page.getByRole('heading',{name:'Thanh toán đơn hàng'}).waitFor();
  await page.getByAltText('Mã QR mô phỏng').waitFor();
  assert.equal(page.url(),shopUrl);
  await page.reload();
  await page.getByAltText('Mã QR mô phỏng').waitFor();
  await capture('https-qr-desktop');
  await pay(owner(),'simulate',{requestId:qr.requestId});
  await click('Xem trạng thái');
  await page.getByText('Shop đã nhận tiền. Cảm ơn bạn!').waitFor();
  assert.equal(await page.locator('.payment-box img').count(),0);
  assert.match((await get(callback)).body,/Đã nhận tiền/);
  assert.equal((await rows('SELECT id FROM managed_payments')).length,1);
  assert.ok(!seen.some(row=>row.secret || row.url.includes(token) || row.url.includes(privateToken) ||
    row.url.includes('090000') || row.url.includes('status=')));
  // A stale open tab must re-read the status before a customer leaves the shop.
  // Supply an artificial response only in the browser. All outbound URLs remain blocked.
  let calls=0;
  await page.route('**/shop/api/payment',route=>route.fulfill({json:++calls===1?
    {state:'pending',simulation:false,amount:155000,expiresAt:new Date(Date.now()+60000).toISOString(),
      checkout:'https://pay.payos.vn/test-only'}:{state:'invalid'}}));
  await click('Xem trạng thái');
  await click('Mở payOS trên điện thoại');
  await page.getByText(/Yêu cầu thanh toán hết hiệu lực/).waitFor();
  assert.equal(calls,2);
  assert.equal(page.url(),shopUrl);
});
