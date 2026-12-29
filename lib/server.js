import { createServer } from 'node:http';
import { dirname } from 'node:path';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server } from 'socket.io';
import { LiveSession } from './session.js';
import { normalizeChannel } from '../public/channel.js';
import { orderGateway } from './orders/gateway.js';

const webRoot = fileURLToPath(new URL('../public/', import.meta.url));
const socketClient = fileURLToPath(new URL('client-dist/socket.io.esm.min.js', import.meta.resolve('socket.io')));

// Chrome có thể mở TCP trước khi gửi HTTP. Node không đóng loại kết nối
// này trong closeIdleConnections(). Không cắt yêu cầu hoặc bill đang xử lý.
export function trackPreconnections(server) {
  const pending=new Set();
  let stopping=false;
  server.on('connection',socket=>{
    if(stopping)return socket.destroy();
    pending.add(socket);
    socket.once('close',()=>pending.delete(socket));
  });
  server.on('request',req=>pending.delete(req.socket));
  return ()=>{
    stopping=true;
    for(const socket of pending)if(socket.bytesRead===0)socket.destroy();
    pending.clear();
  };
}

export function createLiveServer({ createConnection, shop, ownerId, store, practice, printer, desk } = {}) {
  // Cookie theo host, không theo cổng. Tách cả khỏi các trang thực hành cũ.
  const bind=desk?.target==='live'?'127.0.0.3':desk?.target==='acceptance'?'127.0.0.2':'127.0.0.1';
  const app = express();
  const http = createServer(app);
  const closing = new Set();
  let host;
  let origin;
  let shutdown;

  app.disable('x-powered-by');
  app.use((req, res, next) => {
    if (req.headers.host !== host || (req.headers.origin !== undefined && req.headers.origin !== origin)) {
      return res.sendStatus(403);
    }
    res.set({
      'Content-Security-Policy': "default-src 'self'; connect-src 'self' ws://" + host +
        (desk?"; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:":"; img-src 'self' https:")+
        "; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'",
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'same-origin'
    });
    next();
  });
  if(desk) {
    desk.install(app);
    app.get('/live',(_req,res)=>res.sendFile('index.html',{root:webRoot}));
  }
  app.get('/socket-client.js', (_req, res) => res.sendFile('socket.io.esm.min.js',{root:dirname(socketClient)}));
  // Chỉ các máy chủ khởi động từ bản mới nạp giao diện phiếu nhóm.
  app.get('/managed-base.js', (_req, res) => res.sendFile('managed-view.js',{root:webRoot}));
  app.use(express.static(fileURLToPath(new URL('../client/',import.meta.url))));
  app.use(express.static(webRoot));
  app.use((_req, res) => res.sendStatus(404));
  app.use((_error, _req, res, _next) => res.sendStatus(500));

  const io = new Server(http, {
    serveClient: false,
    transports: ['websocket'],
    maxHttpBufferSize: 65536,
    allowRequest(req, done) {
      done(null, req.headers.host === host && req.headers.origin === origin);
    }
  });
  const stopIdle=trackPreconnections(http);
  if(desk) desk.secure(io);
  const orders=practice?.store??store;
  const printing=orders?.printing;
  if(printer)printing?.useSimulator(printer);
  const gateway = orderGateway(io, { store:orders, shop, ownerId, practice });
  io.on('connection', socket => {
    const practiceRoom = /^[1-9]\d{0,15}$/.test(socket.handshake.auth?.room) ? String(socket.handshake.auth.room) : '101';
    const access = gateway.connect(socket,practiceRoom);
    const session = new LiveSession({
      createConnection: practice ? () => practice.connection(practiceRoom) : createConnection,
      authorize: access.authorize,
      send(event, data) {
        if (event === 'live:state') access.transition(data.phase);
        if (event === 'live:chat') access.register(data.chat);
        socket.emit(event, data);
      }
    });
    const stop = () => {
      access.stop();
      const operation = session.stop();
      if (operation) {
        closing.add(operation);
        operation.finally(() => closing.delete(operation));
      }
    };
    socket.on('live:start', request => session.start(practice ?
      { id: request?.id, username: 'shop_tap', mode: 'practice' } : request));
    socket.on('live:tracking', flag => session.track(flag));
    if (practice) {
      socket.data.resetFeed = () => {
        session.resetWindow();
        socket.emit('practice:reset');
      };
      socket.on('practice:play', type => {
        const scope = (practice.channelFor?.(practiceRoom)??'shop_tap')+':' + practiceRoom;
        if (!socket.rooms.has(scope)) return;
        if (type === 'replay' || type === 'unique') {
          for (const id of io.sockets.adapter.rooms.get(scope)) io.sockets.sockets.get(id)?.data.resetFeed();
        }
        practice.play(practiceRoom, type);
      });
    }
    socket.on('live:stop', stop);
    socket.on('disconnect', stop);
  });

  async function listen(port = 3000) {
    http.listen(port, bind);
    await once(http, 'listening');
    const url = new URL('http://' + bind + ':' + http.address().port);
    host = url.host;
    origin = url.origin;
    printing?.start(()=>practice?(practice.channels?.()??['shop_tap']):[normalizeChannel(shop)].filter(Boolean));
    return origin;
  }

  async function close() {
    shutdown ??= (async () => {
      stopIdle();
      await io.close();
      await Promise.allSettled(closing);
      await gateway.close();
      await printing?.stop();
    })();
    await shutdown;
  }

  return { http, io, listen, close };
}
