import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import pg from 'pg';
import { migrationStatus } from './migrations.js';
export { createStore } from './store.js';

const schemas = { live: 'shop_live', practice: 'shop_practice', test: 'shop_tests', acceptance:'shop_acceptance' };
const local = new Set(['localhost', '127.0.0.1', '::1']);
const databaseName = /^[a-zA-Z_][a-zA-Z0-9_-]{0,62}$/;
const rootEnv = new URL('../../.env', import.meta.url);

// Giữ thông tin quản trị ngoài process.env của web và connector.
export function loadConfig(setup = false) {
  const file = existsSync(rootEnv) ? parseEnv(readFileSync(rootEnv, 'utf8')) : {};
  const config = { ...file, ...process.env };
  if (!setup) for (const key of Object.keys(config)) if (key.startsWith('PGADMIN_')) delete config[key];
  return config;
}

export class ConfigError extends Error {}
export function dbNotice(error) {
  if (error instanceof ConfigError) return error.message;
  if (error?.code==='P0403' && /^\d+(?:,\d+)*(?: \/ \d+(?:,\d+)*)*$/.test(error.detail)) {
    return 'Đã dừng nâng cấp do trùng chuyển khoản. Đối chiếu các nhóm ID nội bộ '+error.detail+'.';
  }
  return ({
    '28P01': 'Thông tin đăng nhập PostgreSQL chưa đúng.',
    '28000': 'PostgreSQL từ chối đăng nhập.',
    '3D000': 'Chưa tìm thấy database đã cấu hình.',
    '42501': 'Tài khoản chưa đủ quyền cho thao tác này.',
    '42P01': 'Thiếu bảng. Hãy chạy npm run db:setup.',
    ECONNREFUSED: 'Không kết nối được PostgreSQL local. Kiểm tra dịch vụ và cổng.'
  })[error?.code] || 'Không kết nối hoặc khởi tạo được PostgreSQL local. Kiểm tra .env, dịch vụ và quyền truy cập.';
}
export function localOptions(target, env = loadConfig()) {
  const host = env.PGHOST ?? 'localhost';
  const port = Number(env.PGPORT ?? 5432);
  const { PGUSER:user, PGPASSWORD:password, PGDATABASE:sales, PGTESTDATABASE:testing } = env;
  if (!Object.hasOwn(schemas, target) || !local.has(host) || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new ConfigError('Chỉ cho phép PostgreSQL trên localhost với cổng hợp lệ.');
  }
  const valid = name => name && databaseName.test(name) && !/^(postgres|template[01])$/i.test(name);
  if (!valid(sales) || (target !== 'live' && !valid(testing)) ||
      sales.toLowerCase() === testing?.toLowerCase()) {
    throw new ConfigError('Kiểm tra PGDATABASE và PGTESTDATABASE trong .env. Cần hai database riêng của dự án.');
  }
  if (!user || !databaseName.test(user) || /^(postgres|pg_.*)$/i.test(user) || !password) {
    throw new ConfigError('Cần PGUSER và PGPASSWORD của tài khoản ứng dụng trong .env.');
  }
  const isolated=env.PGACCEPTDATABASE || 'da_banhang_phase4_acceptance';
  if(target==='acceptance' && (!valid(isolated) || !/^da_banhang_phase4(_[a-z0-9]+)*_acceptance$/.test(isolated) ||
    [sales,testing,env.PGADMIN_DATABASE].some(name=>name?.toLowerCase()===isolated)))
    throw new ConfigError('Nghiệm thu yêu cầu database riêng da_banhang_phase4_acceptance.');
  if (target==='live' && /(?:_test|_acceptance|_restore_\w+)$/i.test(sales) ||
    target!=='live' && /(?:_acceptance|_restore_\w+)$/i.test(testing))
    throw new ConfigError('Đích bán không được trỏ vào bản kiểm thử hoặc phục hồi.');
  return { host, port, user, password, database: target === 'live' ? sales : target==='acceptance'?isolated:testing,
    schema: schemas[target], target, ssl: false, application_name: 'da_banhang_' + target,
    options: '-c search_path=pg_catalog', connectionTimeoutMillis: 4000, statement_timeout: 12000, max: 6 };
}

export const identitySql = `SELECT current_database() AS database_name, current_user AS role_name,
  host(inet_server_addr()) AS server_ip, inet_server_port() AS server_port,
  current_setting('server_version') AS pg_version,
  (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls) AS privileged
  FROM pg_catalog.pg_roles WHERE rolname=current_user`;

export function verifyTarget(opts, row, admin = false) {
  if (!row || !['127.0.0.1','::1','::ffff:127.0.0.1'].includes(row.server_ip) ||
      row.server_port !== opts.port || row.database_name !== opts.database || row.role_name !== opts.user ||
      (!admin && row.privileged)) {
    throw new ConfigError('Sai đích PostgreSQL hoặc tài khoản ứng dụng có quyền quản trị. Đã chặn thao tác.');
  }
}
export async function inspect(client, opts, admin = false) {
  const { rows: [row] } = await client.query(identitySql);
  verifyTarget(opts, row, admin);
  return row;
}

export function postgresDatabase(target, env = loadConfig()) {
  const opts = localOptions(target,env);
  const pool = new pg.Pool(opts);
  pool.on('error', () => console.warn('Kết nối PostgreSQL bị ngắt.'));
  async function transaction(work, checkOnly = false) {
    const client = await pool.connect();
    let failed = false;
    try {
      await client.query(checkOnly ? 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY' : 'BEGIN');
      const row = await inspect(client,opts);
      await client.query('SET LOCAL search_path TO ' + pg.escapeIdentifier(opts.schema));
      if (!checkOnly) {
        const { rows: [scope] } = await client.query('SELECT current_schema() AS name');
        if (scope.name !== opts.schema) throw new ConfigError('Thiếu schema. Hãy chạy npm run db:setup.');
      }
      const result = await work(client,row);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => { failed = true; });
      throw error;
    } finally {
      client.release(failed);
    }
  }
  return {
    target, transaction,
    check: () => transaction(async (client, row) => ({
      ...row, host: opts.host, schema: opts.schema, migration: await migrationStatus(client,opts.schema,opts.user)
    }), true),
    close: () => pool.end()
  };
}
