import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import express from 'express';
import {testDatabase} from '../engine.js';
import {intake} from '../../lib/phase3/orders.js';
import {web,installShop} from '../../lib/web/service.js';

export function settings(version=0,price=120000) {
  return {version,name:'Mây Nhỏ',enabled:true,products:[
    {code:'A01',description:'Bộ áo gấu cotton có quần đi kèm.',category:'Đồ bộ',chart:'Đo vòng ngực theo áo đang mặc.',
      variants:[{sku:'A01-H-90',enabled:true,price,min:10,max:12},{sku:'A01-H-100',enabled:true},
        {sku:'A01-H-110',enabled:true},{sku:'A01-H-120',enabled:false}]},
    {code:'N01',category:'Phụ kiện',variants:[{sku:'N01',enabled:true}]},
    {code:'V01',category:'Váy',variants:[{sku:'V01',enabled:true}]}
  ]};
}

export function order() {
  return {requestId:randomUUID(),lines:[{sku:'A01-H-90',quantity:1,price:120000}],
    contact:{recipient:'Mẹ Bông',phone:'0900000011',address:'Nhà mẫu số 123',note:'Giao giờ hành chính'}};
}

export async function setup(t) {
  const db=await testDatabase();
  const rows=async (sql,params)=> (await db.query(sql,params)).rows;
  const ctx=(role='owner',channel='one')=>({db,role,channel,practice:true,actor:role,requestId:randomUUID(),
    createOrder:(tx,data)=>intake(tx,channel,data)});
  for (const channel of ['one','two']) {
    await rows('INSERT INTO draft_shops VALUES($1)',[channel]);
    await rows('INSERT INTO draft_rooms(scope,channel,room_id) VALUES($1,$2,$3)',[channel+':101',channel,'101']);
    await rows(`INSERT INTO draft_products(channel,code,name) VALUES
      ($1,'A01','Bộ Gấu hồng'),($1,'N01','Nón mây'),($1,'V01','Váy & yếm')`,[channel]);
    await rows(`INSERT INTO draft_variants VALUES
      ($1,'A01-H-90','A01','Hồng','90',89000,true),($1,'A01-H-100','A01','Hồng','100',89000,true),
      ($1,'A01-H-110','A01','Hồng','110',89000,true),($1,'A01-H-120','A01','Hồng','120',89000,true),
      ($1,'N01','N01','','',35000,true),($1,'V01','V01','Xanh','80',60000,false)`,[channel]);
    await rows("INSERT INTO draft_prices VALUES($1,'A01-H-90',5000)",[channel+':101']);
    await rows("INSERT INTO stock_settings(channel,version,started_at,opening) VALUES($1,1,now(),'{}')",[channel]);
    await rows(`INSERT INTO stock_balances(channel,sku,code,color,size,version,good,held,pending,bad,transit,"returning",good_value)
      SELECT channel,sku,code,color,size,1,CASE WHEN size='100' THEN 0 WHEN size='90' THEN 2 ELSE 5 END,
      CASE WHEN size='90' THEN 1 ELSE 0 END,0,0,0,0,CASE WHEN size='90' THEN 102222 ELSE 0 END
      FROM draft_variants WHERE channel=$1 AND size<>'110'`,[channel]);
    await web(ctx('owner',channel),'save',settings());
  }
  const app=express();
  app.disable('x-powered-by');
  installShop(app,async req=>ctx('guest',req.query.trial==='2'?'two':'one'));
  const server=app.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{
    server.closeAllConnections();
    await new Promise(resolve=>server.close(resolve));
    await db.close();
  });
  const base='http://127.0.0.1:'+server.address().port;
  const api=async (op,data,trial='1',headers={})=>{
    const response=await fetch(base+'/shop/api/'+op+'?trial='+trial,{method:data?'POST':'GET',
      body:data?JSON.stringify(data):undefined,headers:{'Content-Type':'application/json',...headers}});
    return {status:response.status,body:await response.json()};
  };
  return {db,rows,ctx,api,base,app};
}
