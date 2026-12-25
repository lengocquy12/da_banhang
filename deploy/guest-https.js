// TLS endpoint for the single public hostname. No routes to the management server.
import {readFileSync} from 'node:fs';
import {X509Certificate} from 'node:crypto';
import {request} from 'node:http';
import {createServer} from 'node:https';
import {isIP} from 'node:net';
import {guestPath,publicOrigin} from '../lib/web/edge.js';

function fail(res,status) {
  if (res.headersSent) return res.destroy();
  res.writeHead(status,{'Cache-Control':'no-store','Referrer-Policy':'no-referrer',
    'Content-Type':'text/plain; charset=utf-8'});
  res.end(status===502?'Cửa hàng đang mất kết nối. Vui lòng thử lại sau.':'Yêu cầu không hợp lệ.');
}

export function guestProxy({cert,key,origin,shopPort,callbacks=false}) {
  const site=new URL(publicOrigin(origin,'127.0.0.1'));
  if (!Number.isInteger(shopPort) || shopPort<1 || shopPort>65535 || Number(site.port||443)===shopPort) {
    throw new Error('Kiểm tra cổng khách nội bộ.');
  }
  const leaf=new X509Certificate(cert);
  if (!leaf.checkHost(site.hostname) || Date.now()<Date.parse(leaf.validFrom) || Date.now()>=Date.parse(leaf.validTo)) {
    throw new Error('Kiểm tra tên miền và thời hạn chứng thư.');
  }
  const server=createServer({cert,key,minVersion:'TLSv1.2',headersTimeout:10000,requestTimeout:20000},async(req,res)=>{
    const path=req.url.split('?')[0];
    const type=guestPath(req.method,path);
    if (req.headers.host!==site.host || req.socket.servername!==site.hostname) return fail(res,403);
    if (!type || type==='payos' && !callbacks) return fail(res,404);
    // Never forward credentials, arbitrary forwarding headers, URLs or access logs.
    if (req.headers['content-encoding']) return fail(res,415);
    const limit=req.method==='GET'?0:type==='payos'?128*1024:24*1024;
    if (+req.headers['content-length']>limit) return fail(res,413);
    const parts=[];
    let bytes=0;
    try {
      for await (const chunk of req) {
        bytes+=chunk.length;
        if (bytes>limit) return fail(res,413);
        parts.push(chunk);
      }
    } catch { return fail(res,400); }
    const headers={host:site.host,'x-forwarded-host':site.host,'x-forwarded-proto':'https',
      'x-forwarded-for':req.socket.remoteAddress};
    for (const name of ['origin','sec-fetch-site','content-type']) {
      if (req.headers[name]) headers[name]=req.headers[name];
    }
    if (req.method==='POST') headers['content-length']=bytes;
    const upstream=request({host:'127.0.0.1',port:shopPort,path:type==='payos'?path:req.url,method:req.method,headers},reply=>{
      // A configuration mistake must never relay a management page or cookie.
      if (reply.headers['x-shop-surface']!=='customer') {
        reply.resume();
        return fail(res,502);
      }
      const safe={};
      for (const name of ['content-type','cache-control','content-security-policy','x-frame-options','referrer-policy',
        'cross-origin-resource-policy','x-content-type-options','retry-after']) {
        if (reply.headers[name]) safe[name]=reply.headers[name];
      }
      if (reply.statusCode===302 && path==='/shop' && reply.headers.location?.startsWith('/shop/')) {
        safe.location=reply.headers.location;
      }
      res.writeHead(reply.statusCode,safe);
      reply.on('error',()=>res.destroy());
      reply.pipe(res);
    });
    upstream.setTimeout(15000,()=>upstream.destroy());
    upstream.on('error',()=>fail(res,502));
    res.on('close',()=>upstream.destroy());
    upstream.end(Buffer.concat(parts));
  });
  server.on('upgrade',(_,socket)=>socket.destroy());
  return server;
}

if (import.meta.main) {
  try {
    const env=process.env;
    const site=new URL(publicOrigin(env.SHOP_PUBLIC_URL,env.SHOP_TRUSTED_PROXY));
    const bind=env.SHOP_TLS_BIND||'127.0.0.1';
    if (!isIP(bind) || env.SHOP_TRUSTED_PROXY!=='127.0.0.1' ||
        process.argv.length>3 || ![undefined,'--check'].includes(process.argv[2])) throw new Error();
    const proxy=guestProxy({origin:site.origin,shopPort:Number(env.SHOP_PORT),callbacks:env.SHOP_PAYMENT_ROUTES==='1',
      key:readFileSync(env.SHOP_TLS_KEY),cert:readFileSync(env.SHOP_TLS_CERT)});
    if (process.argv[2]==='--check') console.log('Đã kiểm tra cú pháp cấu hình và nạp cặp khóa TLS. Chưa mở cổng.');
    else {
      proxy.once('error',()=>{console.error('Không mở được cổng HTTPS đã chọn.');process.exitCode=1;});
      proxy.listen(Number(site.port||443),bind,()=>console.log('Đã mở cổng HTTPS khách trên '+bind+'. Cần kiểm tra đường truyền riêng.'));
    }
  } catch {
    console.error('Kiểm tra địa chỉ HTTPS, IP chuyển tiếp, cổng khách và đường dẫn tệp TLS riêng của shop.');
    process.exitCode=1;
  }
}
