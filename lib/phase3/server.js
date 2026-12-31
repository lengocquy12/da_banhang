import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
import express from 'express';
import {createLiveServer,trackPreconnections} from '../server.js';
import {check} from '../orders/validation.js';
import {uuid} from '../stock/ledger.js';
import {devices} from './access.js';
import {context} from './context.js';
import {finance} from '../finance/service.js';
import {orders} from './orders.js';
import {web,installShop} from '../web/service.js';
import {pay,installWebhook} from '../pay/service.js';
import {report} from '../report/service.js';
import {demo} from './demo.js';
import {normalizeChannel} from '../../public/channel.js';
import {operationsAccess,failure,auditId} from '../operations/access.js';
import {createStore} from '../orders/database.js';
import {configureGuest,publicOrigin} from '../web/edge.js';
import {processQueue} from '../pay/queue.js';

const deskRoot=fileURLToPath(new URL('../../public/desk/',import.meta.url));
const services={finance,orders,web,pay,report,demo};
const json=(_key,val)=>typeof val==='bigint'?String(val):val;
const home='101';

export function createPhaseServer({db,practice,access,shop,store=practice?.store,ownerId,createConnection,
  env={},printOptions={},health={},diagnostics}) {
  const training=!!practice,acceptance=db.target==='acceptance';
  check(training?db.target==='practice'||db.target==='test':(db.target==='live'||acceptance) &&
    !!shop && normalizeChannel(shop)===shop && !access && !store && (!acceptance||!!createConnection),
    'TARGET','Sai dữ liệu ứng dụng.');
  const auth=training?null:operationsAccess(db,shop);
  if(training)access??=devices();
  else {
    db=auth.scoped;
    store=createStore(db,{...printOptions,operations:true,payments:{env,shopUrl:env.SHOP_PUBLIC_URL}});
  }
  const proxy=training?'':env.SHOP_TRUSTED_PROXY??'';
  const outside=training?'':publicOrigin(env.SHOP_PUBLIC_URL,proxy);
  const webEnabled=training||env.SHOP_WEB_ENABLED!=='0';
  let shopUrl,guests,io,stopIdle,timer,processing;
  const channelFor=room=>{
    if(!training)return shop;
    check(typeof room==='string' && /^[1-9]\d{0,15}$/.test(room),'ROOM','Mã thực hành không hợp lệ.');
    const name=practice.channelFor(room);
    check(room===home || name!=='shop_tap','ROOM','Không có phiên thực hành này.');
    return name;
  };
  function notify(channel) {
    io?.to('manager:'+channel).emit('manager:change',{});
    io?.to('inventory:'+channel).emit('stock:change',{refresh:true,updates:[]});
    for(const id of io?.sockets.adapter.rooms.get('inventory:'+channel)??[])
      io.sockets.sockets.get(id)?.data.syncOrders?.();
  }
  const open=(room,options={})=>context(db,channelFor(room),{store,register:practice?.register,roomId:room,health,env,
    onOrder:()=>notify(channelFor(room)),
    shopUrl:shopUrl+'/shop/'+(training?'?trial='+room:''),...options});
  const guest=express();
  configureGuest(guest,{origin:()=>shopUrl,practice:training,acceptance,proxy,enabled:webEnabled,
    catalogOnly:env.SHOP_CATALOG_ONLY==='1'});
  guest.get('/',(_,res)=>res.redirect('/shop/'));
  installShop(guest,req=>open(training?req.query.trial??home:home));
  installWebhook(guest,()=>training?null:open(home,{actor:'payOS',role:'owner'}));
  guest.use((_err,_req,res,_next)=>res.sendStatus(400));

  function install(app) {
    app.get('/',(_req,res)=>res.set('Cache-Control','no-store').sendFile('index.html',{root:deskRoot}));
    app.get('/shop',(_req,res)=>res.redirect(shopUrl+'/shop/'));
    app.use('/desk-api',(req,res,next)=>{
      res.set('Cache-Control','no-store');
      if(!req.is('application/json') || req.get('origin')!=='http://'+req.get('host') ||
        req.get('sec-fetch-site') && req.get('sec-fetch-site')!=='same-origin')return res.sendStatus(403);
      next();
    },express.json({limit:'1mb',strict:true,inflate:false}));
    if(auth)auth.install(app,()=>({shopUrl:open(home).shopUrl,webEnabled}));
    else app.post('/desk-api/session',(req,res)=>{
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
      let identity,action,object;
      try {
        identity=training?access.get(req.get('x-shop-device')):await auth.authorize(req);
        if(!identity)return res.status(401).json({error:'Thiết bị chưa được cấp quyền.'});
        const {group,op,data,room,requestId}=req.body??{};
        check(typeof group==='string' && (Object.hasOwn(services,group)||auth && group==='operations') &&
          typeof op==='string' && /^[a-zA-Z]{1,32}$/.test(op) && uuid(requestId) &&
          data && typeof data==='object' && !Array.isArray(data));
        action=group+'.'+op;
        if(group==='orders' && ['staff','write'].includes(op) && ['confirm','contact','stage','ship','deliver'].includes(data.op))
          action='orders.'+data.op;
        object=auditId(data,requestId);
        check(!['channel','role','actor','shop','env','practice','acceptance'].some(k=>Object.hasOwn(data,k)) &&
          (training || group!=='demo' && (room==null || room===home) && (acceptance || group!=='pay'||op!=='simulate')),
          'DENIED','Thao tác không thuộc shop này.');
        const staff=identity.role==='staff';
        check(!training || !staff || identity.room===room,'DENIED','Thiết bị chưa được cấp quyền cho shop này.');
        check(!staff || group==='orders' && ['detail','list','staff','shift','policy'].includes(op) ||
          group==='web' && ['options','zalo'].includes(op),'DENIED','Thao tác chỉ dành cho chủ shop.');
        const ctx=open(training?room:home,{...identity,requestId});
        const run=async()=>{
          if(group==='operations') {
            check(op==='status' && diagnostics);
            return diagnostics(ctx);
          }
          return services[group](ctx,op,data);
        };
        const result=await (auth?auth.run(identity,run):run());
        if(auth && !['list','shift','options','snapshot','detail','preview','status','day','qrView','policy'].includes(op))
          await auth.log(identity.actor,action,auditId(result,object),'ok');
        if(['createProduct','savePolicy','waive','approve','codRefund','write','staff','zalo','manual','additional','continueOrder',
          'reviewReceipt','settle','shipment','simulate','resolve','reconcile','step'].includes(op))notify(ctx.channel);
        res.type('application/json').send(JSON.stringify({result},json));
      } catch(e) {
        if(auth && identity && action)await auth.log(identity.actor,action,object,'denied').catch(()=>{});
        failure(res,e);
      }
    });
  }
  function secure(server) {
    io=server;
    if(auth)return auth.secure(server);
    server.use((socket,next)=>{
      const allowed=()=>access.get(socket.handshake.auth.device)?.role==='owner';
      if(!allowed())return next(new Error('Cần quyền chủ shop.'));
      socket.use((_,pass)=>{if(allowed())pass();else socket.disconnect(true);});
      next();
    });
  }
  const manager=createLiveServer({practice,shop,ownerId,store,createConnection,desk:{install,secure,target:db.target}});
  return {
    store,
    ownerContext:()=>open(home,{role:'owner',actor:'Hệ thống'}),
    async listen(port=3012,publicPort=3013) {
      guests=guest.listen(publicPort,'127.0.0.1');
      stopIdle=trackPreconnections(guests);
      await once(guests,'listening');
      shopUrl=outside||'http://'+(training?'127.0.0.1':'localhost')+':'+guests.address().port;
      try {
        const url=await manager.listen(port);
        // Tác vụ tách khỏi phiên nhân viên hoặc khách. Khởi động lại đọc việc đã ghi,
        // kể cả khi không còn ai mở trang. Không cấp mã trong bất kỳ lệnh GET nào.
        const drain=async()=>{
          if(!training)return processQueue(open(home,{role:'owner',actor:'Hệ thống'}));
          for(const channel of new Set(practice.channels?.()??[channelFor(home)])) {
            await processQueue(context(db,channel,{store,role:'owner',actor:'Hệ thống',onOrder:()=>notify(channel)}));
          }
        };
        const tick=()=>processing??=drain().catch(()=>{health.pay=false;}).finally(()=>{processing=null;});
        timer=setInterval(tick,1000);
        timer.unref();
        tick();
        return {url,shopUrl};
      }
      catch(e){stopIdle();guests.close();throw e;}
    },
    async close() {
      clearInterval(timer);
      await processing;
      stopIdle?.();
      if(guests?.listening)await new Promise(done=>guests.close(done));
      await manager.close();
    }
  };
}
