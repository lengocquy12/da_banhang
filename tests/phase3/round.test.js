import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {testDatabase} from '../engine.js';
import {createStore,postgresDatabase} from '../../lib/orders/database.js';
import {context} from '../../lib/phase3/context.js';
import {demo,prepareSimulator} from '../../lib/phase3/demo.js';
import {finance} from '../../lib/finance/service.js';
import {report} from '../../lib/report/service.js';
import {orders} from '../../lib/phase3/orders.js';

test('GĐ3 • 6 bước vốn qua WEB → ORDER → STOCK → PRINT → COD → FIN, phát lại, đọc sau khi mở lại',async t=>{
  const pg=process.env.ORDER_PG_TEST==='1';
  let db=pg?postgresDatabase('test'):await testDatabase();
  if(!pg)db.target='test';
  if(pg)assert.equal((await db.check()).schema,'shop_tests');
  t.after(()=>db.close());
  let store=createStore(db);
  const owner=channel=>context(db,channel,{store,role:'owner',actor:'Chủ thử'});
  const first=owner('round_'+randomUUID().slice(0,8));
  await store.open({channel:first.channel,roomId:'1234'});
  const {roomId}=await demo(first,'new');
  assert.equal((await demo(first,'new')).roomId,roomId);
  const channel='tap_'+roomId;
  await prepareSimulator(owner(channel));
  const expected=[[10000000,0,0,10000000,0],[4000000,6000000,0,10000000,0],
    [4000000,5880000,240000,10120000,120000],[4220000,5880000,0,10100000,100000],
    [4220000,5880000,0,10100000,100000],[4200000,5880000,0,10080000,100000]];
  for(let step=1;step<=6;step++) {
    const ctx=owner(channel), row=await demo(ctx,'step',{step});
    t.diagnostic('Bước '+step+' · '+row.actual.join(' '));
    assert.deepEqual(row.actual,expected[step-1].map(String));
    assert.ok(row.match);
    assert.deepEqual(await demo(ctx,'step',{step}),row);
    if(step===3)await store.printing.tick([channel]);
    if(step===5)assert.ok(row.replayed);
  }
  if(pg) {await db.close();db=postgresDatabase('test');}
  store=createStore(db);
  const snapshot=await finance(owner(channel),'snapshot');
  assert.equal(snapshot.totals.profit,'100000');
  assert.equal(snapshot.totals.netAssets,'10080000');
  const view=await report(owner(channel),'snapshot');
  assert.deepEqual(view.total,snapshot.totals);
  assert.equal(view.performance.profit,'100000');
  assert.equal(view.performance.received,'220000');
  const list=await orders(owner(channel),'list');
  assert.equal(list.length,1);
  assert.equal(list[0].source,'web');
  assert.equal(list[0].due,0);
  const result=await db.transaction(async tx=>(await tx.query(`SELECT
    (SELECT count(*)::int FROM pay_settlements WHERE channel=$1) AS batches,
    (SELECT count(*)::int FROM draft_events e JOIN draft_rooms r USING(scope) WHERE channel=$1) AS events,
    (SELECT count(*)::int FROM print_jobs WHERE channel=$1 AND origin='auto' AND state='simulated') AS jobs,
    (SELECT count(*)::int FROM stock_documents WHERE channel=$1 AND op='ship') AS sent`,[channel])).rows[0],true);
  assert.deepEqual(result,{batches:1,events:0,jobs:1,sent:1});
  assert.equal((await demo(owner(channel),'history')).steps.length,6);
});
