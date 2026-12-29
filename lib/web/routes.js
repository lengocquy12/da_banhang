import express from 'express';
import { fileURLToPath } from 'node:url';
import { OrderError } from '../orders/validation.js';
import { assets } from './edge.js';

const root=fileURLToPath(new URL('../../storefront-preview/',import.meta.url));
function allowed(req,res,next) {
  res.set({
    'Cache-Control':'no-store',
    'Content-Security-Policy':"default-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; form-action 'none'; object-src 'none'; base-uri 'none'",
    'X-Content-Type-Options':'nosniff',
    'Referrer-Policy':'no-referrer',
    'Cross-Origin-Resource-Policy':'same-origin'
  });
  if (req.path.startsWith('/api/')) {
    const site=req.get('sec-fetch-site'),origin=req.get('origin');
    if ((site && !['same-origin','none'].includes(site)) || (origin && origin!==req.protocol+'://'+req.get('host'))) {
      return res.status(403).json({error:'Chỉ dùng địa chỉ cửa hàng trong trang này.'});
    }
    if (req.method==='POST' && !req.is('application/json')) return res.status(415).json({error:'Cần gửi thông tin dạng JSON.'});
  }
  next();
}
function throttle() {
  const counts=new Map();
  return (req,res,next)=>{
    const ip=req.ip;
    const now=Date.now();
    const entry=counts.get(ip);
    if (!entry || entry.expires<=now) {
      if (counts.size>=1000) {
        for (const [key,item] of counts) if (item.expires<=now) counts.delete(key);
        if (counts.size>=1000) return res.status(429).json({error:'Cửa hàng đang bận.'});
      }
      counts.set(ip,{expires:now+60000,requests:0,orders:0});
    }
    const client=counts.get(ip);
    if (++client.requests>240 || (/^\/order\/?$/.test(req.path) && ++client.orders>30)) {
      res.set('Retry-After',String(Math.ceil((client.expires-now)/1000)));
      return res.status(429).json({error:'Có nhiều yêu cầu liên tiếp. Vui lòng thử lại sau một phút.'});
    }
    next();
  };
}

// Mount only on the dedicated customer HTTP server. No manager scripts, token or Socket.IO.
export function installShopRoutes(app,context,{readPublic,checkout,status,checkCart,guestPayment}) {
  const shop=express.Router({caseSensitive:true});
  app.get('/shop',(req,res,next)=>{
    if (req.path.endsWith('/')) return next();
    const query=new URLSearchParams(req.query);
    res.redirect('/shop/'+(query.size?'?'+query:''));
  });
  app.use('/shop',shop);
  shop.use(allowed);
  shop.get('/',(_,res)=>res.sendFile('index.html',{root}));
  shop.get('/api.js',(_,res)=>res.sendFile('remote.js',{root}));
  for (const file of assets) shop.get('/'+file,(_,res)=>res.sendFile(file,{root}));
  shop.use('/api',throttle(),express.json({limit:'24kb',strict:true,inflate:false}));
  shop.get('/api/catalog',async(req,res)=>res.json(await readPublic(await context(req))));
  shop.post('/api/cart',async(req,res)=>res.json(await checkCart(await context(req),req.body)));
  shop.post('/api/order',async(req,res)=>{
    const {code,total,token}=await checkout(await context(req),'web',req.body);
    res.json({code,total,token});
  });
  shop.post('/api/status',async(req,res)=>res.json(await status(await context(req),req.body)));
  shop.post('/api/payment',async(req,res)=>res.json(await guestPayment(await context(req),req.body)));
  shop.use((_,res)=>res.status(404).json({error:'Không có trang này.'}));
  shop.use((error,req,res,next)=>{
    if (res.headersSent) return next(error);
    if (error instanceof OrderError) {
      const code=error.code==='WEB_NOT_FOUND'?404:['WEB_CONFLICT','WEB_REVIEW','WEB_CLOSED','WEB_POLICY','WEB_LIMIT'].includes(error.code)?409:400;
      // Only expose customer-facing validation messages. Do not serialize internal order exceptions.
      const safe=error.code.startsWith('WEB_');
      return res.status(code).json({error:safe?error.message:'Kiểm tra mã hàng, số lượng, tên, điện thoại và địa chỉ.',
        ...(error.code==='WEB_REVIEW'?{issues:error.issues}:{})});
    }
    if (['entity.parse.failed','entity.too.large','encoding.unsupported','charset.unsupported'].includes(error.type)) {
      return res.status(400).json({error:'Thông tin gửi lên không hợp lệ.'});
    }
    res.status(503).json({error:'Chưa kết nối được cửa hàng. Vui lòng thử lại.'});
  });
}
