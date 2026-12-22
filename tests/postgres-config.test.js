import test from 'node:test';
import assert from 'node:assert/strict';
import { localOptions, verifyTarget, dbNotice } from '../lib/orders/database.js';

const env = { PGDATABASE:'da_banhang', PGTESTDATABASE:'da_banhang_test', PGUSER:'shop_app',
  PGPASSWORD:'noi-bo', DATABASE_URL:'postgres://ignore-me@outside/sales' };

test('PG • đích thật, thử và thực hành tách biệt, bỏ qua URL khác', () => {
  const live = localOptions('live',env);
  const practice = localOptions('practice',env);
  const tests = localOptions('test',env);
  assert.equal(live.database,env.PGDATABASE);
  assert.equal(practice.database,env.PGTESTDATABASE);
  assert.equal(tests.database,env.PGTESTDATABASE);
  assert.notEqual(practice.schema,tests.schema);
  assert.equal(live.host,'localhost');
  assert.equal(live.port,5432);
  assert.equal(live.connectionString,undefined);
  assert.equal(localOptions('test',{...env,PGTESTDATABASE:'thu_rieng'}).database,'thu_rieng');
});

test('PG • thiếu đích thử, trùng DB, đích ngoài máy hoặc tài khoản quản trị đều bị chặn trước khi kết nối', () => {
  for (const bad of [{PGTESTDATABASE:''},{PGTESTDATABASE:undefined},{PGTESTDATABASE:'da_banhang'},
    {PGTESTDATABASE:'postgres'},{PGHOST:'remote.invalid'},{PGPORT:'5432.1'},{PGUSER:'postgres'},
    {PGDATABASE:''},{PGDATABASE:'postgres'}]) {
    for (const purpose of ['test','practice']) assert.throws(() => localOptions(purpose,{...env,...bad}));
  }
  assert.throws(() => localOptions('other',env));
});

test('PG • xác minh địa chỉ, port, DB, quyền và role thực, lỗi không chứa thông tin đăng nhập', () => {
  const opts = localOptions('test',env);
  const row = { database_name:opts.database, role_name:opts.user, server_ip:'::1', server_port:5432, privileged:false };
  verifyTarget(opts,row);
  for (const diff of [{server_ip:'192.0.2.1'},{server_port:5321},{privileged:true},{role_name:'postgres'},{database_name:env.PGDATABASE}]) {
    assert.throws(() => verifyTarget(opts,{...row,...diff}));
  }
  assert.doesNotMatch(dbNotice(new Error('postgres://noi-bo')), /noi-bo/);
});

test('PG • thực hành từ chối đích bán, thiếu migration hoặc thiếu DB trước khi nạp mẫu', async () => {
  const { createPractice } = await import('../lib/orders/practice.js');
  await assert.rejects(createPractice(),/schema thực hành/);
  await assert.rejects(createPractice({target:'live'}),/schema thực hành/);
  await assert.rejects(createPractice({target:'practice',check:async () => ({migration:'thiếu'})}),/migration/);
});
