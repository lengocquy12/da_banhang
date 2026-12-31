import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {chromium} from 'playwright-core';
import {testSource,executablePath} from '../fixture.js';
import {localOwner} from '../../lib/operations/accounts.js';
import {createPhaseServer} from '../../lib/phase3/server.js';
import {createSimulator} from '../../lib/print/simulator.js';
import {testDatabase} from '../engine.js';
import {createStore,postgresDatabase} from '../../lib/orders/database.js';
import {context} from '../../lib/phase3/context.js';
import {web,readPublic} from '../../lib/web/service.js';

const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const shirt={name:'Áo gấu',price:120000,cost:65000,image,publish:true,
  variants:[{color:'Hồng',size:'90',quantity:3},{color:'Trắng',size:'100',quantity:2}]};
const hat={name:'Nón gấu',price:70000,cost:34000,image:'',publish:false,variants:[{color:'',size:'',quantity:0}]};
let db;
before(async()=>{
  if(process.env.ORDER_PG_TEST==='1'){
    db=postgresDatabase('test');
    assert.equal((await db.check()).schema,'shop_tests');
  }else db=await testDatabase();
});
after(async()=>db?.close());

async function setup() {
  const channel='sp_'+uuid().slice(0,8);
  await db.transaction(tx=>tx.query('INSERT INTO draft_shops(channel) VALUES($1)',[channel]));
  const store=createStore(db);
  const owner=context(db,channel,{role:'owner',actor:'Thử',env:{SHOP_CATALOG_ONLY:'1',SHOP_WEB_ENABLED:'1'}});
  const add=(data,requestId=uuid())=>web({...owner,requestId},'createProduct',data);
  return {channel,owner,add,store,stock:()=>store.stockView(channel),guest:()=>readPublic({...owner,role:'guest'})};
}

test('Một lần lưu tạo mã, ghi đếm và vốn từng màu size, đăng ảnh, không bật nhận đơn',async()=>{
  const {channel,add,stock,guest,store,owner}=await setup();
  const key=uuid(),first=await add(shirt,key);
  assert.equal(first.published,true);
  assert.equal(first.quantity,5);
  assert.equal(new Set(first.variants.map(v=>v.sku)).size,2);
  assert.deepEqual(await add(shirt,key),first);
  await assert.rejects(add({...shirt,cost:1},key),{code:'WEB_CONFLICT'});
  await assert.rejects(add({...shirt,name:' ÁO   gấu '}),{code:'PRODUCT_EXISTS'});
  const second=await add(hat);
  assert.notEqual(first.code,second.code);
  assert.equal(second.published,false);
  const third=await add({...hat,name:'Khăn',variants:[{color:'Kem',size:'',quantity:4}]});
  const view=await stock();
  assert.equal(view.enabled,true);
  assert.equal(view.catalog.length,4);
  for(const p of [first,second,third]) for(const v of p.variants) {
    const row=view.catalog.find(r=>r.sku===v.sku);
    assert.equal(row.available,v.quantity);
    assert.equal(row.goodValue,v.quantity*(p===first?shirt.cost:hat.cost));
    assert.equal(row.price,p===first?shirt.price:hat.price);
    assert.equal(row.version,1);
  }
  assert.deepEqual(await store.stockCheck(channel),[]);
  const shop=await guest();
  assert.equal(shop.catalogOnly,true);
  assert.equal(shop.enabled,false);
  assert.equal(shop.products.length,1);
  assert.equal(shop.products[0].image,image);
  assert.deepEqual(shop.products[0].variants.map(v=>v.stock).sort(),[2,3]);
  assert.doesNotMatch(JSON.stringify(shop),/65000|34000|goodValue|"cost"/);
  assert.equal((await web(owner,'catalog')).products.length,3);
});

test('Chặn nhân viên, giá sai, số lượng thiếu, ảnh hỏng và biến thể trùng. Không lưu dở dang',async()=>{
  const {owner,add,stock,guest}=await setup();
  await assert.rejects(web({...owner,role:'staff'},'createProduct',shirt),{code:'DENIED'});
  for(const invalid of [{price:0},{cost:-1},{cost:null},{name:'  '},{publish:'false'},{image:'https://invalid'},
    {variants:[]},{variants:[{size:'',color:'',quantity:null}]},{variants:[{size:'',color:'',quantity:1.5}]},
    {variants:[shirt.variants[0],{size:'90',color:'HỒNG ',quantity:1}]}]){
    await assert.rejects(add({...shirt,...invalid}));
  }
  assert.equal((await stock()).catalog.length,0);
  assert.equal((await stock()).enabled,false);
  assert.deepEqual((await guest()).products,[]);
});

test('Giữ nháp kiểm kê và cài đặt web của shop cũ, né mã trùng, không tự chốt',async()=>{
  const {owner,channel,add,store,stock,guest}=await setup();
  const write=(op,data)=>store.stockWrite(channel,{op,data,id:uuid()});
  await write('sku',{name:'Cũ',code:'SP001',aliases:['SP002'],sku:'OLD',price:89000,color:'Đỏ',size:'',active:true});
  const {stamp,version}=await stock();
  const old={sku:'OLD',good:7,pending:1,bad:0,cost:42000};
  await write('openingDraft',{stamp,version,startedAt:new Date().toISOString(),minutes:45,
    lines:[old],external:[],debts:[],orders:[]});
  await web(owner,'save',{name:'Shop cũ',version:0,enabled:false,products:[],policy:{contact:'Tiệm'}});
  const res=await add(shirt);
  assert.equal(res.pending,true);
  assert.ok(!['SP001','SP002'].includes(res.code));
  const view=await stock();
  assert.equal(view.enabled,false);
  assert.deepEqual(view.opening.lines[0],old);
  assert.equal(view.opening.minutes,45);
  assert.deepEqual(view.opening.lines.slice(1).map(v=>[v.good,v.cost]),[[3,65000],[2,65000]]);
  const shop=await web(owner,'catalog');
  assert.equal(shop.name,'Shop cũ');
  assert.equal(shop.policy.contact,'Tiệm');
  assert.equal(shop.version,2);
  assert.equal((await guest()).products[0].variants[0].stock,null);
  await write('open',{...view.opening,stamp:view.stamp,version:view.version});
  assert.deepEqual(await store.stockCheck(channel),[]);
  assert.equal((await stock()).catalog.find(v=>v.sku==='OLD').good,7);
});

test('Chủ shop thêm mẫu từ Sản phẩm trên máy tính và điện thoại, xem được trên trang khách',
  {timeout:60000,skip:!executablePath&&'Cần Chrome hoặc Edge'},async t=>{
  const raw={target:'acceptance',transaction:db.transaction.bind(db)},channel='sp_'+uuid().slice(0,8);
  const password=uuid();
  await localOwner(raw,channel,'owner',password);
  const {createConnection,connections}=testSource();
  const server=createPhaseServer({db:raw,shop:channel,createConnection,printOptions:{printer:createSimulator()},
    env:{SHOP_WEB_ENABLED:'1',SHOP_CATALOG_ONLY:'1'}});
  const {url}=await server.listen(0,0);
  t.after(()=>server.close());
  const browser=await chromium.launch({executablePath,headless:true,args:['--disable-gpu']});
  t.after(()=>browser.close());
  const errors=[];
  const p=await browser.newPage({locale:'vi-VN',reducedMotion:'reduce',viewport:{width:1366,height:800}});
  p.on('pageerror',e=>errors.push(e.message));
  p.setDefaultTimeout(8000);
  const shot=async name=>{
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    if(process.env.DESK_SHOTS==='1')await p.screenshot({path:'test-results/desk/product-'+name+'.png',fullPage:true});
  };
  await p.goto(url+'/#stock');
  await p.fill('[name=username]','owner');
  await p.fill('[name=password]',password);
  await p.getByRole('button',{name:'Đăng nhập'}).click();
  await p.waitForSelector('#stock-status');
  await shot('start');
  const add=p.getByRole('button',{name:'Thêm sản phẩm',exact:true});
  assert.equal(await add.count(),1);
  await add.click();
  const form=p.locator('[data-product-form]');
  await form.waitFor();
  assert.ok(await p.isVisible('#menu [data-view=stock].active'));
  assert.equal(await form.locator('[name=publish]').isChecked(),false);
  const file=form.locator('[name=image]');
  await file.setInputFiles({name:'hu.png',mimeType:'image/png',buffer:Buffer.from('invalid png')});
  await form.locator('.pd-image-error').waitFor();
  assert.ok(await form.locator('[type=submit]').isDisabled());
  const logo=await p.locator('.ds-brand img').screenshot();
  await file.setInputFiles({name:'anh.png',mimeType:'image/png',buffer:logo});
  await form.locator('img').waitFor();
  const fill=async (key,value,i=0)=>form.locator('[name='+key+']').nth(i).fill(String(value));
  await fill('name',shirt.name);await fill('price','120.000');await fill('cost','65000');
  for(const [i,v] of shirt.variants.entries()){
    if(i)await form.getByRole('button',{name:'Thêm màu hoặc size'}).click();
    for(const [key,value] of Object.entries(v))await fill(key,value,i);
  }
  await form.locator('[name=publish]').check();
  await shot('desktop');
  assert.ok(await form.locator('[type=submit]').evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight));
  await p.setViewportSize({width:375,height:812});
  await shot('mobile');
  assert.ok(await form.locator('[name=publish]').evaluate(el=>{
    const {x,y}=el.getBoundingClientRect();
    return document.elementFromPoint(x+5,y+5)===el;
  }));
  assert.ok(await form.locator('[type=submit]').evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight));
  await form.getByRole('button',{name:'Lưu và đăng web'}).click();
  const success=p.locator('[data-product-saved]');
  await success.waitFor();
  assert.match(await success.innerText(),/5/);
  const href=await success.locator('a').getAttribute('href');
  assert.match(href,/product=SP/);
  await success.getByRole('button',{name:'Về sản phẩm'}).click();
  await p.locator('#stock-search').waitFor();
  await shot('inventory');
  await p.click('#hamburger');
  await p.click('#menu [data-view=web]');
  await p.locator('.web-config [name=description]').fill('Áo cotton mềm cho bé');
  await p.locator('.web-variant .price').first().fill('110000');
  await p.locator('.web-variant .publish').last().uncheck();
  assert.equal(await p.isVisible('.web-tabs'),false);
  assert.ok(await p.locator('.web-config [name=enabled]').isDisabled());
  await shot('shop-phone');
  await p.setViewportSize({width:1366,height:850});
  await shot('shop');
  await p.getByRole('button',{name:'Lưu cài đặt'}).click();
  await p.getByText(/Đã lưu cài đặt/).waitFor();
  const visible=await readPublic(context(raw,channel,{env:{SHOP_CATALOG_ONLY:'1'}}));
  assert.equal(visible.products[0].detail,'Áo cotton mềm cho bé');
  assert.deepEqual(visible.products[0].variants.map(v=>v.price),[110000]);
  assert.equal(visible.enabled,false);
  await p.click('#menu [data-view=stock]');
  await p.locator('#stock-search').waitFor();
  await p.setViewportSize({width:375,height:812});
  await add.click();
  await form.waitFor();
  for(const key of ['name','price','cost'])await fill(key,hat[key]);
  await fill('quantity',0);
  await form.getByRole('button',{name:'Lưu sản phẩm'}).click();
  await success.waitFor();
  assert.equal(await success.locator('a').count(),0);
  await p.goto(href);
  await p.getByText(shirt.name,{exact:true}).first().waitFor();
  assert.doesNotMatch(await p.innerText('body'),/65.000|Nón gấu/);
  await shot('guest');
  await p.close();
  const phone=await browser.newPage({locale:'vi-VN',viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  phone.on('pageerror',e=>errors.push(e.message));
  phone.setDefaultTimeout(8000);
  await phone.goto(url+'/#stock');
  await phone.fill('[name=username]','owner');
  await phone.fill('[name=password]',password);
  await phone.getByRole('button',{name:'Đăng nhập'}).tap();
  await phone.getByRole('button',{name:'Thêm sản phẩm',exact:true}).tap();
  await phone.waitForSelector('[data-product-form]');
  if(process.env.DESK_SHOTS==='1')await phone.screenshot({path:'test-results/desk/product-phone.png',fullPage:true});
  await phone.getByRole('button',{name:'Thêm màu hoặc size'}).tap();
  await phone.getByRole('button',{name:'Xóa dòng 2'}).tap();
  await phone.setViewportSize({width:320,height:640});
  assert.ok(await phone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  for(const [key,value] of Object.entries({name:'Khăn sữa',price:'35000',cost:'17000',quantity:'5'}))
    await phone.fill('[data-product-form] [name='+key+']',value);
  await phone.locator('[data-product-form] [name=image]').setInputFiles({name:'anh.png',mimeType:'image/png',buffer:logo});
  await phone.locator('.pd-photo img').waitFor();
  await phone.locator('[name=publish]').tap();
  await phone.getByRole('button',{name:'Lưu và đăng web'}).tap();
  await phone.waitForSelector('[data-product-saved]');
  const shop=await readPublic(context(raw,channel,{env:{SHOP_CATALOG_ONLY:'1'}}));
  assert.equal(shop.products.length,2);
  const towel=shop.products.find(item=>item.name==='Khăn sữa');
  assert.match(towel.image,/^data:image\//);
  assert.equal(towel.variants[0].stock,5);
  assert.equal(towel.variants[0].price,35000);
  assert.equal(connections.length,0);
  assert.deepEqual(errors,[]);
});
