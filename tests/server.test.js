import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { get } from 'node:http';
import { io } from 'socket.io-client';
import { TikTokLiveConnection } from 'tiktok-live-connector';
import { createTikTokConnection } from '../lib/connector.js';
import { createLiveServer } from '../lib/server.js';
import { testSource } from './fixture.js';

async function setup(t) {
  const source = testSource();
  const server = createLiveServer({ createConnection: source.createConnection });
  assert.ok(server);
  const url = await server.listen(0);
  const clients = [];
  function tab(origin = url) {
    const client = io(url, {
      transports: ['websocket'], reconnection: false, forceNew: true, timeout: 2000,
      extraHeaders: origin ? { Origin: origin } : {}
    });
    clients.push(client);
    return client;
  }
  t.after(async () => {
    clients.forEach(client => client.close());
    await server.close();
  });
  return { ...source, server, url, tab };
}

test('Adapter thật dùng đúng TikTok ID, tự dò phòng và tắt lịch sử', async () => {
  const connection = createTikTokConnection('shop_khac');
  assert.ok(connection instanceof TikTokLiveConnection);
  assert.equal(connection.uniqueId, 'shop_khac');
  assert.equal(connection.options.processInitialData, false);
  assert.equal(connection.roomId, '');
  assert.equal(connection.isConnected, false);
  await connection.disconnect();
});

test('Server chỉ dùng loopback, cấm sai Host, khác nguồn và WebSocket không có Origin', { timeout: 10000 }, async t => {
  const { server, url, tab, connections } = await setup(t);
  assert.match(url, /^http:\/\/127\.0\.0\.1:\d+$/);
  assert.equal(server.http.address().address, '127.0.0.1');
  const denied = await fetch(url, { headers: { Origin: 'https://example.org' } });
  assert.equal(denied.status, 403);
  const wrongHost = await new Promise((resolve, reject) => {
    get(url, { headers: { Host: 'example.org' } }, response => {
      response.resume();
      resolve(response.statusCode);
    }).on('error', reject);
  });
  assert.equal(wrongHost, 403);
  const hidden = await fetch(url + '/package.json');
  assert.equal(hidden.status, 404);
  for (const origin of [null, 'null', 'https://example.org', url + '.example.org']) {
    const [error] = await once(tab(origin), 'connect_error');
    assert.ok(error);
  }
  const valid = tab();
  await once(valid, 'connect');
  assert.equal(connections.length, 0);
  const refused = once(valid, 'live:state');
  valid.emit('live:start', { username: '  @@shop ', id: 1 });
  assert.equal((await refused)[0].issue.code, 'INVALID_ID');
  assert.equal(connections.length, 0);
});

test('Hai tab chỉ nhận chat của mình, dọn connector khi tab và server đóng', { timeout: 10000 }, async t => {
  const { server, tab, connections } = await setup(t);
  const a = tab();
  const b = tab();
  await Promise.all([once(a, 'connect'), once(b, 'connect')]);
  for (const [client, username] of [[a, '@shop_a'], [b, ' shop_b ']]) {
    const opening = once(client, 'live:state');
    client.emit('live:start', { id: 1, username });
    assert.equal((await opening)[0].phase, 'connecting');
    const connected = once(client, 'live:state');
    connections.at(-1).ready(String(100 + connections.length));
    assert.equal((await connected)[0].phase, 'connected');
  }
  const chatA = once(a, 'live:chat');
  const chatB = once(b, 'live:chat');
  connections[0].chat('1', 'A');
  connections[1].chat('1', 'B');
  assert.equal((await chatA)[0].chat.comment, 'A');
  assert.equal((await chatB)[0].chat.comment, 'B');
  const serverSocket = server.io.sockets.sockets.get(a.id);
  const left = once(serverSocket, 'disconnect');
  a.close();
  await left;
  assert.equal(connections[0].closed, 1);
  assert.equal(connections[1].closed, 0);
  await server.close();
  assert.equal(connections[1].closed, 1);
  assert.equal(connections[1].eventNames().length, 0);
});
