import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
import express from 'express';
import {createLiveServer} from '../server.js';
import {OrderError,check} from '../orders/validation.js';
import {uuid} from '../stock/ledger.js';
import {devices} from './access.js';
import {context} from './context.js';
import {finance} from '../finance/service.js';
import {orders} from './orders.js';
import {web,installShop} from '../web/service.js';
import {pay,installWebhook} from '../pay/service.js';
import {report} from '../report/service.js';
import {demo} from './demo.js';

const index=fileURLToPath(new URL('../../public/desk/index.html',import.meta.url));
const services={finance,orders,web,pay,report,demo};
const json=(_key,val)=>typeof val==='bigint'?String(val):val;
const home='101';

export function createPhaseServer({db,practice,access,shop,store=practice?.store,ownerId,createConnection}) {
  const training=!!practice;
  check(training?db.target==='practice'||db.target==='test':db.target==='live' && !!shop && !!access,'TARGET','Sai dữ liệu ứng dụng.');
  access??=devices();
  let shopUrl,guests,io;
  const channelFor=room=>{
    if(!training)return shop;
    check(typeof room==='string' && /^[1-9]\d{0,15}$/.test(room),'ROOM','Mã thực hành không hợp lệ.');
    const name=practice.channelFor(room);
    check(room===home || name!=='shop_tap','ROOM','Không có phiên thực hành này.');
    return name;
  };
  const open=(room,options={})=>context(db,channelFor(room),{store,register:practice?.register,roomId:room,
    shopUrl:shopUrl+'/shop/'+(training?'?trial='+room:''),...options});
  const guest=express();
  guest.disable('x-powered-by');
  guest.use((req,res,next)=>req.get('host')===new URL(shopUrl).host?next():res.sendStatus(403));
  guest.get('/',(_,res)=>res.redirect('/shop/'));
  installShop(guest,req=>open(req.query.trial??home));
  installWebhook(guest,()=>training?null:open(home,{actor:'payOS',role:'owner'}));
  guest.use((_err,_req,res,_next)=>res.sendStatus(400));

  function install(app) {
    app.get('/',(_req,res)=>res.set('Cache-Control','no-store').sendFile(index));
    app.get('/shop',(_req,res)=>res.redirect(shopUrl+'/shop/'));
    app.use('/desk-api',express.json({limit:'256kb',strict:true}),(req,res,next)=>{
      res.set('Cache-Control','no-store');
      if(!req.is('application/json') || req.get('origin')!=='http://'+req.get('host'))return res.sendStatus(403);
      next();
    });
    app.post('/desk-api/session',(req,res)=>{
      try {
        const token=req.get('x-shop-device');
        if(req.body?.disconnect===true) {
          access.revoke(token);
          for(const socket of io.sockets.sockets.values())
            if(socket.handshake.auth.device===token)socket.disconnect(true);
          return res.json({loggedOut:true});
        }
        const room=training?req.body?.room??home:home;
        channelFor(room);
        const identity=access.request(token,room);
        if(!identity.role)return res.json({code:identity.code});
        if(training && identity.role==='staff' && identity.room!==room)
          return res.status(403).json({error:'Thiết bị nhân viên chỉ được dùng trong shop đã cấp quyền.'});
        const ctx=open(room,identity);
        res.json({role:identity.role,actor:identity.actor,practice:training,room,shopUrl:ctx.shopUrl});
      } catch {res.status(400).json({error:'Thiết bị hoặc phiên thực hành chưa hợp lệ.'});}
    });
    app.post('/desk-api/call',async(req,res)=>{
      try {
        const identity=access.get(req.get('x-shop-device'));
        if(!identity)return res.status(401).json({error:'Thiết bị chưa được cấp quyền.'});
        const {group,op,data,room,requestId}=req.body??{};
        check(Object.hasOwn(services,group) && typeof op==='string' && uuid(requestId) &&
          data && typeof data==='object' && !Array.isArray(data) && !['channel','role','actor'].some(k=>Object.hasOwn(data,k)));
        const staff=identity.role==='staff';
        check(!training || !staff || identity.room===room,'DENIED','Thiết bị chưa được cấp quyền cho shop này.');
        check(!staff || group==='orders' && ['detail','list','staff'].includes(op) ||
          group==='web' && ['options','zalo'].includes(op),'DENIED','Thao tác chỉ dành cho chủ shop.');
        const ctx=open(training?room:home,{...identity,requestId});
        const result=await services[group](ctx,op,data);
        if(['approve','codRefund','staff','zalo','manual','settle','simulate','step'].includes(op)) {
          io.to('manager:'+ctx.channel).emit('manager:change',{});
          io.to('inventory:'+ctx.channel).emit('stock:change',{refresh:true,updates:[]});
        }
        res.type('application/json').send(JSON.stringify({result},json));
      } catch(e) {
        const known=e instanceof OrderError;
        const status=known?(['DENIED','FORBIDDEN'].includes(e.code)?403:409):500;
        res.status(status).json({error:known?e.message:'Chưa xử lý được. Kiểm tra dữ liệu và thử lại.',code:known?e.code:'SERVER'});
      }
    });
  }
  function secure(server) {
    io=server;
    server.use((socket,next)=>{
      const allowed=()=>access.get(socket.handshake.auth.device)?.role==='owner';
      if(!allowed())return next(new Error('Cần quyền chủ shop.'));
      socket.use((_,pass)=>{if(allowed())pass();else socket.disconnect(true);});
      next();
    });
  }
  const manager=createLiveServer({practice,shop,ownerId,store,createConnection,desk:{install,secure}});
  return {
    async listen(port=3012,publicPort=3013) {
      guests=guest.listen(publicPort,'127.0.0.1');
      await once(guests,'listening');
      shopUrl='http://127.0.0.1:'+guests.address().port;
      try {return {url:await manager.listen(port),shopUrl};}
      catch(e){guests.close();throw e;}
    },
    async close() {
      if(guests?.listening)await new Promise(done=>guests.close(done));
      await manager.close();
    }
  };
}
