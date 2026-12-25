import pg from 'pg';
import { migrations, latest, grantApplication, migrationStatus } from '../lib/orders/migrations.js';
import { ConfigError, dbNotice, inspect, loadConfig, localOptions, postgresDatabase } from '../lib/orders/database.js';

const env = loadConfig(true);
const ident = pg.escapeIdentifier;
const flags = process.argv.slice(2);
const targets = flags.length ? flags.map(f => ({ '--live':'live', '--practice':'practice', '--test':'test','--acceptance':'acceptance' })[f])
  : ['live','practice','test'];

async function adminConnection(opts, database, fn) {
  const settings = { ...opts, user:env.PGADMIN_USER, password:env.PGADMIN_PASSWORD, database };
  const client = new pg.Client(settings);
  client.on('error', () => {});
  try {
    await client.connect();
    const status=await inspect(client,settings,true);
    if(!/^17\./.test(status.pg_version))throw new ConfigError('Cần đúng PostgreSQL 17 trước khi khởi tạo.');
    await fn(client);
  } finally {
    await client.end().catch(() => {});
  }
}

async function prepare(client, opts, databases) {
  const { user,password } = opts;
  const { rows:[role] } = await client.query(`SELECT rolcanlogin AS login,
    rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls AS privileged
    FROM pg_roles WHERE rolname=$1`,[user]);
  if (role && (!role.login || role.privileged)) throw new ConfigError('PGUSER đã tồn tại và không phải role ứng dụng riêng, dừng khởi tạo.');
  if (!role) {
    // Không đưa mật khẩu vào nội dung câu lệnh hay đầu ra của chương trình.
    await client.query('BEGIN');
    try {
      await client.query("SELECT set_config('shop.new_role',$1,true),set_config('shop.new_password',$2,true)",[user,password]);
      await client.query(`DO $$ BEGIN
        EXECUTE format('CREATE ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD %L',
          current_setting('shop.new_role'),current_setting('shop.new_password'));
      END $$`);
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    }
    console.log('Đã tạo role ứng dụng', user);
  }
  for (const name of databases) {
    const existing = await client.query('SELECT 1 FROM pg_database WHERE datname=$1',[name]);
    if (existing.rowCount) continue;
    await client.query('CREATE DATABASE ' + ident(name));
    console.log('Đã tạo database',name);
  }
}

async function migrate(client, opts) {
  const schema = ident(opts.schema), user = ident(opts.user);
  await client.query('BEGIN');
  try {
    await client.query('CREATE SCHEMA IF NOT EXISTS ' + schema);
    await client.query('SET LOCAL search_path TO ' + schema);
    await client.query("SET LOCAL lock_timeout='3s'");
    for (const migration of migrations) await client.query(migration.sql);
    await client.query(`GRANT CONNECT ON DATABASE ` + ident(opts.database) + ' TO ' + user);
    await client.query(`GRANT USAGE ON SCHEMA ` + schema + ' TO ' + user);
    await grantApplication(client,opts.user);
    if (await migrationStatus(client,opts.schema,opts.user) !== latest) {
      throw new ConfigError('Cấu trúc, phiên bản hoặc quyền sau nâng cấp chưa đầy đủ.');
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  }
}

try {
  // Xác minh cả hai đích trước khi tạo role, kể cả với --live.
  const base = localOptions('test',env);
  const databases = new Set();
  const all = targets.map(target => localOptions(target,env));
  if (!env.PGADMIN_USER || !env.PGADMIN_PASSWORD || !env.PGADMIN_DATABASE || env.PGADMIN_USER === base.user ||
      [env.PGDATABASE,env.PGTESTDATABASE].includes(env.PGADMIN_DATABASE)) {
    throw new ConfigError('Kiểm tra PGADMIN_DATABASE, PGADMIN_USER và PGADMIN_PASSWORD trong .env. Dùng role quản trị tách biệt.');
  }
  for (const opts of all) databases.add(opts.database);
  await adminConnection(base,env.PGADMIN_DATABASE,client => prepare(client,base,databases));
  for (const opts of all) {
    await adminConnection(opts,opts.database,client => migrate(client,opts));
    const db = postgresDatabase(opts.target,env);
    try {
      const info = await db.check();
      if (info.migration !== latest) throw new ConfigError('Cần kiểm tra lại quyền ứng dụng.');
      console.log(info.database_name, info.schema, '· migration',info.migration,'·',info.role_name);
    } finally { await db.close(); }
  }
} catch (error) {
  console.error('Khởi tạo bị dừng.',dbNotice(error));
  process.exitCode = 1;
}
