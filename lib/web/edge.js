import {isIP} from 'node:net';

// One explicit TLS hop. Express must never trust a forwarded chain from the client.
const cleanIp=ip=>ip?.startsWith('::ffff:')?ip.slice(7):ip;
export function publicOrigin(value,proxy='') {
  if (!value && !proxy) return '';
  const message='Cần địa chỉ HTTPS riêng của cửa hàng và IP của máy chủ chuyển tiếp.';
  if (!isIP(proxy) || typeof value!=='string' ||
    !/^https:\/\/[a-z0-9.-]+(?::[1-9]\d{0,4})?\/?$/i.test(value)) throw new Error(message);
  let site;
  try { site=new URL(value); } catch { throw new Error(message); }
  if (isIP(site.hostname) || !site.hostname.includes('.') ||
      /(^|\.)localhost$/.test(site.hostname) ||
      site.hostname.split('.').some(part=>!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(part))) {
    throw new Error(message);
  }
  return site.origin;
}

export const assets=['index.html','style.css','app.js','cloud.svg','sky.svg','art.js','illustrations.js','guest.js'];
const pages=new Set(['/shop','/shop/','/shop/api.js','/shop/api/catalog',...assets.map(file=>'/shop/'+file)]);
const apis=new Set(['cart','order','status','payment'].map(path=>'/shop/api/'+path));
export function guestPath(method,path) {
  if ((method==='GET' && pages.has(path)) || (method==='POST' && apis.has(path))) return 'shop';
  if (method==='POST' && path==='/payos/webhook' ||
    method==='GET' && /^\/payos\/return\/[0-9a-f-]{36}$/i.test(path)) return 'payos';
  return null;
}

export function configureGuest(app,{origin,practice=false,acceptance=false,proxy='',enabled=true,catalogOnly=false}) {
  app.disable('x-powered-by');
  const trusted=(ip,hop)=>Boolean(proxy && hop===0 && isIP(proxy) && cleanIp(ip)===cleanIp(proxy));
  app.set('trust proxy',trusted);
  app.use((req,res,next)=>{
    res.set({'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Shop-Surface':'customer',
      'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY'});
    const site=new URL(origin());
    const host=req.get('host');
    if (host!==site.host || site.protocol!==req.protocol+':') return res.sendStatus(403);
    if (site.protocol==='https:') {
      if (practice || !trusted(req.socket.remoteAddress,0) || req.get('x-forwarded-proto')!=='https' ||
          req.get('x-forwarded-host')!==host || !isIP(req.get('x-forwarded-for')) ||
          req.get('x-forwarded-for').includes('%')) return res.sendStatus(403);
    } else if (proxy || req.get('x-forwarded-for') || req.get('x-forwarded-host') || req.get('x-forwarded-proto')) {
      return res.sendStatus(403);
    }
    if (req.headers.forwarded || !practice && Object.hasOwn(req.query,'trial')) return res.sendStatus(403);
    const type=guestPath(req.method,req.path);
    if (catalogOnly && (type==='payos' || (req.method==='POST' && req.path!=='/shop/api/cart'))) return res.sendStatus(404);
    if (type==='payos') return practice?res.sendStatus(404):next();
    if (req.path==='/shop/art.js' && !practice && !acceptance) return res.sendStatus(404);
    if (!type && !(req.method==='GET' && req.path==='/' && !proxy)) return res.sendStatus(404);
    if (!enabled) return res.status(503).type('text/plain').send('Cửa hàng đang tạm dừng. Vui lòng liên hệ shop.');
    if (req.method==='POST' && req.get('origin')!==site.origin) return res.sendStatus(403);
    if (req.path.startsWith('/shop/api/') && Object.keys(req.query).some(k=>!practice || k!=='trial')) {
      return res.sendStatus(400);
    }
    next();
  });
}
