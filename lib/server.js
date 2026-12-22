import { createServer } from 'node:http';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server } from 'socket.io';
import { LiveSession } from './session.js';

const HOST = '127.0.0.1';
const webRoot = fileURLToPath(new URL('../public/', import.meta.url));
const socketClient = fileURLToPath(new URL('client-dist/socket.io.esm.min.js', import.meta.resolve('socket.io')));

export function createLiveServer({ createConnection } = {}) {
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
        "; img-src 'self' https:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'",
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'same-origin'
    });
    next();
  });
  app.get('/socket-client.js', (_req, res) => res.sendFile(socketClient));
  app.use(express.static(webRoot));
  app.use((_req, res) => res.sendStatus(404));
  app.use((_error, _req, res, _next) => res.sendStatus(500));

  const io = new Server(http, {
    serveClient: false,
    transports: ['websocket'],
    maxHttpBufferSize: 2048,
    allowRequest(req, done) {
      done(null, req.headers.host === host && req.headers.origin === origin);
    }
  });
  io.on('connection', socket => {
    const session = new LiveSession({
      createConnection,
      send: (event, data) => socket.emit(event, data)
    });
    const stop = () => {
      const operation = session.stop();
      if (operation) {
        closing.add(operation);
        operation.finally(() => closing.delete(operation));
      }
    };
    socket.on('live:start', request => session.start(request));
    socket.on('live:stop', stop);
    socket.on('disconnect', stop);
  });

  async function listen(port = 3000) {
    http.listen(port, HOST);
    await once(http, 'listening');
    const url = new URL('http://' + HOST + ':' + http.address().port);
    host = url.host;
    origin = url.origin;
    return origin;
  }

  async function close() {
    shutdown ??= (async () => {
      await io.close();
      await Promise.allSettled(closing);
    })();
    await shutdown;
  }

  return { http, io, listen, close };
}
