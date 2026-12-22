import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { io } from 'socket.io-client';
import { createLiveServer } from '../lib/server.js';
import { createStore, postgresDatabase } from '../lib/orders/database.js';
import { testSource, executablePath } from './fixture.js';
import { chromium } from 'playwright-core';
import { setTimeout as delay } from 'node:timers/promises';

const mark = () => randomUUID().replaceAll('-','').slice(0,12);
const product = { code:'N01', name:'Nón mây', aliases:[], sku:'N01', price:35000, active:true, color:'', size:'' };
const who = { id:'11', displayId:'u1', nickname:'Mẹ Bông' };
const sourceId = '7300000000000000001';
const context = { channel:'pg_' + mark(), roomId:'101' };

async function start() {
  const db = postgresDatabase('test');
  const meta = await db.check();
  assert.equal(meta.schema,'shop_tests');
  assert.equal(meta.migration,'002');
  const store = createStore(db);
  const { connections, createConnection } = testSource();
  const server = createLiveServer({ createConnection, shop:context.channel, ownerId:'55', store });
  const url = await server.listen(0);
  const clients = [];
  return {
    store, url, connections,
    async tab() {
      const client = io(url, { transports:['websocket'], extraHeaders:{ Origin:url } });
      clients.push(client);
      await once(client,'connect');
      const opening = once(client,'live:state');
      client.emit('live:start', { id:1, mode:'sale', username:context.channel });
      await opening;
      const state = once(client,'live:state');
      const snapshot = once(client,'order:state');
      const source = connections.at(-1);
      source.ready('101',{ data:{ owner:{id_str:'55',display_id:context.channel} } });
      const [{ token }] = await state;
      assert.ok(token);
      const [initial] = await snapshot;
      const incoming = once(client,'live:chat');
      source.chat(sourceId,'N01 35k',who,context.roomId);
      const [{ chat }] = await incoming;
      const request = { id:randomUUID(), token, op:'save', data:{ key:chat.key,
        lines:[{sku:'N01', quantity:1, price:35000}] } };
      return { initial, chat, client, request, write: () => client.timeout(8000).emitWithAck('order:write',request) };
    },
    async stop() {
      clients.forEach(c => c.close());
      await server.close();
      await db.close();
    }
  };
}

test('PostgreSQL • hai socket chốt một nguồn, mất ACK, mở lại server và pool vẫn đúng giá và lịch sử',
  {timeout:30000}, async () => {
    const first = await start();
    let number;
    try {
      await first.store.write(context,{ id:randomUUID(), op:'catalog', data:product });
      const a = await first.tab(), b = await first.tab();
      assert.notEqual(a.request.id,b.request.id);
      assert.equal(a.chat.number,b.chat.number);
      number = a.chat.number;
      const visible = Promise.all([once(a.client,'order:state'),once(b.client,'order:state')]);
      const results = await Promise.all([a.write(),b.write()]);
      assert.ok(results.every(r => r.ok));
      assert.equal(results.filter(r => r.duplicate).length,1);
      for (const [state] of await visible) {
        assert.equal(state.events.length,1);
        assert.equal(state.totals.value,35000);
      }
      assert.deepEqual(await a.write(),results[0]);
    } finally { await first.stop(); }

    const second = await start();
    try {
      await second.store.write(context,{ id:randomUUID(), op:'catalog', data:{ ...product, price:49000 } });
      const c = await second.tab();
      assert.equal(c.chat.number,number);
      assert.equal(c.initial.orders.length,1);
      assert.equal(c.initial.orders[0].lines[0].price,35000);
      assert.equal(c.initial.totals.value,35000);
      assert.equal(c.initial.history.filter(h => h.op === 'save').length,1);
      assert.equal((await c.write()).duplicate,true);
      assert.equal((await second.store.open(context)).events.length,1);
    } finally { await second.stop(); }
});

test('PostgreSQL + Chrome • hai tab bán trong cùng phòng, chốt hai tin vào một đơn rồi tải lại',
  { timeout:45000, skip:!executablePath && 'Cần Chrome hoặc Edge' }, async t => {
    const run = await start();
    t.after(() => run.stop());
    const browser = await chromium.launch({ executablePath,headless:true });
    t.after(() => browser.close());
    const room = { ...context, roomId:'909' };
    for (const data of [product,{...product,code:'A01',sku:'A90',name:'Bộ Gấu',color:'Hồng',size:'90',price:65000}]) {
      await run.store.write(room,{ id:randomUUID(),op:'catalog',data });
    }
    const tabs = await browser.newContext({viewport:{width:1280,height:800}});
    const open = async page => {
      const index = run.connections.length;
      page.setDefaultTimeout(6000);
      await page.goto(run.url);
      assert.equal(await page.isChecked('#sale'),false);
      await page.check('#sale');
      await page.fill('#username',context.channel);
      await page.click('#submit');
      for (let i = 0; i < 100 && !run.connections[index]; i++) await delay(20);
      const source = run.connections[index];
      source.ready(room.roomId,{data:{id_str:room.roomId, owner:{id_str:'55',display_id:context.channel}}});
      await page.getByText('Bán hàng',{exact:true}).waitFor();
      source.chat('711','A01 hồng 90 x2',who,room.roomId);
      source.chat('712','N01 35k',who,room.roomId);
      source.chat('713','Hàng khác phòng',who,'910');
      await page.waitForFunction(() => document.querySelectorAll('#chat-list .order-action').length === 2);
      assert.equal(await page.textContent('#count'),'2');
      assert.equal(await page.getByText('Hàng khác phòng').count(),0);
      return page;
    };
    const a = await open(await tabs.newPage());
    const b = await open(await tabs.newPage());
    const click = (page,text) => page.locator('#chat-list li').filter({hasText:text}).locator('button.quick').click();
    await Promise.all([click(a,'A01 hồng'),click(b,'N01 35k')]);
    const verify = async page => {
      await page.waitForFunction(() => document.querySelector('#value').textContent === '165.000đ');
      assert.equal(await page.textContent('#customers'),'1');
      assert.equal(await page.textContent('#order-count'),'1');
      assert.equal(await page.textContent('#items'),'3');
      assert.equal(await page.getByText('Đã chốt nháp',{exact:true}).count(),2);
    };
    await Promise.all([verify(a),verify(b)]);
    await open(b);
    await verify(b);
    const result = await run.store.open(room);
    assert.equal(result.orders.length,1);
    assert.equal(result.events.length,2);
    assert.equal(result.orders[0].lines.length,2);
    assert.equal(result.totals.value,165000);
});
