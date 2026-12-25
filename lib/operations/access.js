import {AsyncLocalStorage} from 'node:async_hooks';
import {OrderError,check} from '../orders/validation.js';
import {query} from '../orders/managed-read.js';
import {accounts} from './accounts.js';

export function failure(res,error) {
  const known=error instanceof OrderError;
  const status=known?({SESSION:401,DENIED:403,FORBIDDEN:403,CSRF:403,RATE:429,LOGIN:401}[error.code]??409):500;
  res.status(status).json({error:known?error.message:'Chưa xử lý được. Kiểm tra kết nối và thử lại.',code:known?error.code:'SERVER'});
}
const operation=v=>typeof v==='string' && /^[a-zA-Z]{1,30}$/.test(v)?v:'invalid';
export function auditId(data,fallback=''){
  const n=data?.orderId??data?.id??data?.number;
  return Number.isSafeInteger(n)?String(n):fallback;
}
export function operationsAccess(db,shop) {
  const access=accounts(db,shop);
  const actor=new AsyncLocalStorage();
  // Khi đang thực hiện lệnh từ một phiên tương tác, khóa quyền trong giao dịch ghi.
  const scoped={...db,transaction:(work,read)=>db.transaction(async(tx,...args)=>{
    const current=actor.getStore();
    if(current && !read)await access.authenticated(query(tx),current);
    return work(tx,...args);
  },read)};
  const cookieName='goc_'+db.target;
  const cookie=(headers)=>headers.cookie?.split(/;\s*/).find(s=>s.startsWith(cookieName+'='))?.slice(cookieName.length+1);
  const cookieOptions=secure=>({path:'/',httpOnly:true,secure,sameSite:'strict'});
  const get=(headers,refresh)=>access.resolve(cookie(headers),refresh);
  const allowed=async(socket,refresh=false)=>{
    const person=await get(socket.handshake.headers,refresh);
    return person?.role==='owner' && person.csrf===socket.handshake.auth?.csrf?person:null;
  };
  let io;
  function disconnect(id) {
    for(const socket of io.sockets.sockets.values()){
      if(id===socket.data.sessionId)socket.disconnect(true);
    }
  }
  async function revalidate() {
    await Promise.all(Array.from(io.sockets.sockets.values(),async s=>{
      if(!await allowed(s).catch(()=>false))s.disconnect(true);
    }));
  }
  function secure(server) {
    io=server;
    server.use(async(socket,next)=>{
      const identity=await allowed(socket,true).catch(()=>null);
      if(!identity)return next(new Error('Cần quyền chủ shop.'));
      socket.data.sessionId=identity.id;
      const expiry=setTimeout(()=>socket.disconnect(true),Math.max(0,+new Date(identity.expiresAt)-Date.now()));
      const timer=setInterval(async()=>{
        if(!await allowed(socket).catch(()=>false))socket.disconnect(true);
      },10000);
      socket.once('disconnect',()=>{clearInterval(timer);clearTimeout(expiry);});
      socket.use(async(packet,pass)=>{
        const [event,r]=packet;
        const interactive=['live:start','live:stop','order:write','order:pin'].includes(event) ||
          ['manager:request','stock:request'].includes(event) && ['write','printerTest','printerSave','printerPause','reprint'].includes(r?.op);
        const current=await allowed(socket,interactive).catch(()=>null);
        if(!current || current.id!==identity.id)return socket.disconnect(true);
        const verb=r?.action?.op??r?.op;
        const action=event==='order:write'?'live':event==='stock:request'?'stock':event==='manager:request'?'manager':null;
        if(action && typeof packet.at(-1)==='function' && (r?.op==='write'||event==='order:write'||
          ['printerSave','printerTest','printerPause','reprint'].includes(r?.op))){
          const ack=packet.at(-1),label=action+'.'+operation(verb);
          const key=auditId(r?.action?.data,r?.action?.id??r?.id);
          packet[packet.length-1]=async answer=>{
            try{await access.log(identity.actor,label,/^[\da-f-]{1,36}$/i.test(key)?key:'',answer?.ok?'ok':'denied');}
            catch{console.warn('Không ghi được nhật ký thao tác. Đối chiếu lịch sử đơn.');}
            ack(answer);
          };
        }
        actor.run(identity,pass);
      });
      next();
    });
  }
  const authorize=async req=>{
    const person=await get(req.headers,false);
    check(person,'SESSION','Phiên đã đóng hoặc hết hạn. Hãy đăng nhập lại.');
    check(req.get('x-shop-csrf')===person.csrf,'CSRF','Phiên đã thay đổi. Tải lại trang quản lý.');
    if(req.get('x-shop-active')==='1') {
      const refreshed=await get(req.headers,true);
      check(refreshed?.id===person.id,'SESSION','Phiên đã đóng.');
    }
    return person;
  };
  function install(app,info) {
    const describe=person=>({practice:false,acceptance:db.target==='acceptance',
      ...(person?{role:person.role,actor:person.username,displayName:person.displayName,csrf:person.csrf,shop,...info()}: {})});
    app.post('/desk-api/session',async(req,res)=>{
      try {res.json(describe(await get(req.headers,false)));} catch(e){failure(res,e);}
    });
    app.post('/desk-api/login',async(req,res)=>{
      try {
        const previous=await get(req.headers);
        const raw=await access.login(req.body,cookie(req.headers));
        if(previous)disconnect(previous.id);
        const person=await access.resolve(raw);
        res.cookie(cookieName,raw,cookieOptions(req.secure)).json(describe(person));
      } catch(e){failure(res,e);}
    });
    app.post('/desk-api/accounts',async(req,res)=>{
      let person;
      const op=operation(req.body?.op);
      try {
        person=await authorize(req);
        const result=await access.manage(person,op,req.body?.data);
        if(op!=='list')await revalidate();
        if(result.logout)res.clearCookie(cookieName,cookieOptions(req.secure));
        res.json(result);
      } catch(e){
        if(person)await access.log(person.actor,'account.'+op,'','denied').catch(()=>{});
        failure(res,e);
      }
    });
    app.use(async(req,res,next)=>{
      if(/^\/(live\/?|index\.html)$/i.test(req.path)){
        const identity=await get(req.headers,false);
        if(identity?.role!=='owner')return res.redirect('/');
        if(req.path!=='/live')return res.redirect('/live');
      }
      if(req.path==='/desk/demo.js')return res.sendStatus(404);
      next();
    });
  }
  return {scoped,secure,authorize,install,log:access.log,run:(person,task)=>actor.run(person,task)};
}
