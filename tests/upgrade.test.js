import { test } from 'node:test';
import assert from 'node:assert/strict';
import { testDatabase } from './engine.js';
import { postgresDatabase } from '../lib/orders/database.js';
import { migrations, latest } from '../lib/orders/migrations.js';

test('002 • nâng từ 001 có dữ liệu, lỗi giữa chừng rollback, chạy lại an toàn', async t => {
  const pg = process.env.ORDER_PG_TEST === '1';
  const db = pg ? postgresDatabase('test') : await testDatabase(false);
  t.after(() => db.close());
  if (pg) assert.equal((await db.check()).schema,'shop_tests');
  await db.transaction(async tx => {
    // Trên PG chỉ tạo bảng tạm của kết nối kiểm thử. Giữ nguyên dữ liệu shop_tests.
    const run = sql => pg ? tx.query(sql.replaceAll('CREATE TABLE IF NOT EXISTS','CREATE TEMP TABLE IF NOT EXISTS')
      .replaceAll('FUNCTION protect_draft','FUNCTION pg_temp.protect_draft')) : tx.exec(sql);
    const rows = async sql => (await tx.query(sql)).rows;
    if (pg) await tx.query('SET LOCAL search_path TO pg_temp');
    const [one,two] = migrations;
    await run(one.sql);
    await run(`INSERT INTO draft_shops VALUES('try');
      INSERT INTO draft_rooms(scope,channel,room_id) VALUES('try:1','try','1');
      INSERT INTO draft_products(channel,code,name) VALUES('try','A','Mẫu');
      INSERT INTO draft_variants VALUES('try','A','A','','',65000,true);
      INSERT INTO draft_customers VALUES('try:1','u',1,'Thử','guest');
      INSERT INTO draft_orders VALUES('try:1','u',1);
      INSERT INTO draft_events VALUES('try:1','e','u','A',now());
      INSERT INTO draft_lines(scope,customer,event_key,sku,name,quantity,price) VALUES('try:1','u','e','A','Bộ',2,65000);
      INSERT INTO draft_history(scope,revision,op,detail) VALUES('try:1',1,'save','{}')`);
    const counts = () => rows(`SELECT (SELECT count(*) FROM draft_orders) orders,
      (SELECT count(*) FROM draft_history) history,(SELECT count(*) FROM draft_variants) skus,
      count(*) lines,sum(price*quantity) total FROM draft_lines`);
    const before = await counts();
    await tx.query('SAVEPOINT before_upgrade');
    await assert.rejects(run(two.sql+'\nSELECT 1/0;'));
    await tx.query('ROLLBACK TO SAVEPOINT before_upgrade');
    assert.equal((await rows('SELECT max(version) v FROM draft_migrations'))[0].v,1);
    assert.deepEqual(await counts(),before);
    await run(two.sql);
    for (const m of migrations) await run(m.sql);
    assert.equal(latest,'002');
    assert.deepEqual(await rows('SELECT version FROM draft_migrations ORDER BY version'),[{version:1},{version:2}]);
    assert.deepEqual(await counts(),before);
    for (const name of ['managed_orders','managed_payments','managed_journal']) {
      assert.deepEqual(await rows('SELECT * FROM '+name),[]);
    }
  });
});
