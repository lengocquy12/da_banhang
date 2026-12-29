import { test } from 'node:test';
import assert from 'node:assert/strict';
import { testDatabase } from './engine.js';
import { postgresDatabase } from '../lib/orders/database.js';
import { migrations, latest } from '../lib/orders/migrations.js';

test('013 • nâng 001 và 005 có đơn, cọc và lịch sử, lỗi giữa chừng rollback, chạy lại an toàn', async t => {
  const pg = process.env.ORDER_PG_TEST === '1';
  const db = pg ? postgresDatabase('test') : await testDatabase(false);
  t.after(() => db.close());
  if (pg) assert.equal((await db.check()).schema,'shop_tests');
  await db.transaction(async tx => {
    // Trên PG chỉ tạo bảng tạm của kết nối kiểm thử. Giữ nguyên dữ liệu shop_tests.
    const run = sql => pg ? tx.query(sql.replaceAll('CREATE TABLE IF NOT EXISTS','CREATE TEMP TABLE IF NOT EXISTS')
      .replaceAll('FUNCTION guard_stock_order','FUNCTION pg_temp.guard_stock_order')
      .replaceAll('FUNCTION protect_draft','FUNCTION pg_temp.protect_draft')
      .replaceAll('managed_transfer_key(','pg_temp.managed_transfer_key(')) : tx.exec(sql);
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
    for (const m of migrations.slice(0,5)) await run(m.sql);
    assert.equal((await rows('SELECT max(version) v FROM draft_migrations'))[0].v,5);
    await run(`INSERT INTO managed_orders(channel,scope,customer,draft_version,version,status,stage)
      VALUES('try','try:1','u',1,1,'confirmed','waiting');
      INSERT INTO managed_journal(order_id,channel,version,request_id,fingerprint,op,fields,answer)
      VALUES(1,'try',1,'abec7081-703f-4d6e-9cb5-697418dd2360','mẫu','confirm','{}','{}');
      INSERT INTO managed_payments(channel,order_id,version,direction,amount,occurred_at,method,account,reference,reason)
      VALUES('try',1,1,'in',50000,now(),'bank','Quỹ cũ','CU-01','')`);
    await tx.query('SET CONSTRAINTS ALL IMMEDIATE');
    for(const m of migrations.slice(5,12))await run(m.sql);
    assert.equal((await rows('SELECT max(version) v FROM draft_migrations'))[0].v,12);
    await run(`INSERT INTO pay_qr(channel,request_id,order_id,version,stock_version,amount,provider,
      order_code,link_id,account,return_id,state,expires_at)
      VALUES('try',gen_random_uuid(),1,1,1,80000,'practice',8000000001,'link-cu',
        'Quỹ cũ',gen_random_uuid(),'pending',clock_timestamp()+interval '10 minutes')`);
    const pending=await rows('SELECT channel,request_id,order_id,version,amount,account,link_id,state,expires_at FROM pay_qr');
    for(let i=0;i<2;i++)for(const m of migrations.slice(5))await run(m.sql);
    assert.equal(latest,'013');
    for(const name of ['deposit_policies','order_deposits'])assert.deepEqual(await rows('SELECT * FROM '+name),[]);
    assert.deepEqual(await rows('SELECT channel,request_id,order_id,version,amount,account,link_id,state,expires_at FROM pay_qr'),pending);
    assert.deepEqual(await rows('SELECT purpose,claimed_at,next_check_at FROM pay_qr'),[
      {purpose:'balance',claimed_at:null,next_check_at:null}
    ]);
    assert.deepEqual(await rows('SELECT version FROM draft_migrations ORDER BY version'),migrations.map(m=>({version:Number(m.version)})));
    await run(migrations.at(-1).sql);
    assert.deepEqual(await rows('SELECT id FROM print_jobs'),[]);
    assert.deepEqual(await counts(),before);
    assert.deepEqual(await rows('SELECT source,status FROM managed_orders'),[{source:'tiktok_live',status:'confirmed'}]);
    assert.deepEqual(await rows('SELECT amount::int,reference FROM managed_payments'),[{amount:50000,reference:'CU-01'}]);
    assert.deepEqual(await rows('SELECT op FROM managed_journal'),[{op:'confirm'}]);
    for (const name of ['finance_entries','pay_allocations','pay_settlements','shop_returns']) {
      assert.deepEqual(await rows('SELECT * FROM '+name),[]);
    }
  });
});

test('FIX-04 • tái hiện 002 với COLLATE C, dừng khi trùng và bảo vệ dữ liệu cũ',async t=>{
  const pg=process.env.ORDER_PG_TEST==='1';
  const db=pg?postgresDatabase('test'):await testDatabase(false);
  t.after(()=>db.close());
  if(pg) assert.equal((await db.check()).schema,'shop_tests');
  await db.transaction(async tx=>{
    // Các tên bảng chỉ tồn tại trong kết nối thử. Dùng chính định nghĩa chỉ mục 002.
    const run=sql=>pg?tx.query(sql):tx.exec(sql);
    const rows=async sql=>(await tx.query(sql)).rows;
    const index=migrations[1].sql.match(/CREATE UNIQUE INDEX IF NOT EXISTS managed_transfer [^;]+;/)[0];
    await run(`SET LOCAL search_path TO pg_temp;
      CREATE TEMP TABLE draft_migrations(version integer PRIMARY KEY) ON COMMIT DROP;
      INSERT INTO draft_migrations VALUES(1),(2);
      CREATE TEMP TABLE managed_payments(
        id integer PRIMARY KEY, channel text, direction text, method text, amount bigint,
        account text COLLATE "C" NOT NULL, reference text COLLATE "C" NOT NULL
      ) ON COMMIT DROP;
      ${index}
      INSERT INTO managed_payments VALUES(41,'a','in','bank',50000,'Quỹ A','TX-123');`);
    await tx.query('SAVEPOINT before_duplicate');
    const duplicate="INSERT INTO managed_payments VALUES(42,'a','in','bank',50000,'QUỸ A',' tx-123 ')";
    await tx.query(duplicate);
    const total=async()=>Number((await rows('SELECT sum(amount) AS n FROM managed_payments'))[0].n);
    assert.equal(await total(),100000);
    t.diagnostic('Chỉ mục 002, cột COLLATE "C" · nhận trùng 2 × 50.000đ');
    const sql=migrations[2]?.sql.replaceAll('managed_transfer_key(', 'pg_temp.managed_transfer_key(');
    assert.ok(sql,'Cần migration 003');
    await tx.query('SAVEPOINT before_upgrade');
    await assert.rejects(run(sql),{code:'P0403',detail:'41,42'});
    await tx.query('ROLLBACK TO SAVEPOINT before_upgrade');
    assert.equal(await total(),100000);
    assert.equal((await rows('SELECT max(version) AS v FROM draft_migrations'))[0].v,2);
    await tx.query('ROLLBACK TO SAVEPOINT before_duplicate');
    const before=await rows('SELECT id,amount,account,reference FROM managed_payments');
    await tx.query('SAVEPOINT simulate_error');
    await assert.rejects(run(sql+'\nSELECT 1/0;'),{code:'22012'});
    await tx.query('ROLLBACK TO SAVEPOINT simulate_error');
    assert.deepEqual(await rows('SELECT id,amount,account,reference FROM managed_payments'),before);
    await run(sql);
    await run(sql);
    assert.deepEqual(await rows('SELECT id,amount,account,reference FROM managed_payments'),before);
    assert.deepEqual(await rows('SELECT account_key,reference_key FROM managed_payments'),
      [{account_key:'QUỸA',reference_key:'TX-123'}]);
    await tx.query('SAVEPOINT after_upgrade');
    await assert.rejects(tx.query(duplicate),{code:'23505',constraint:'managed_transfer'});
    await tx.query('ROLLBACK TO SAVEPOINT after_upgrade');
    assert.equal(await total(),50000);
    assert.equal((await rows('SELECT max(version) AS v FROM draft_migrations'))[0].v,3);
  });
});
