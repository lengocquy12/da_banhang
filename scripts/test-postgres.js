import { spawnSync } from 'node:child_process';
import { latest } from '../lib/orders/migrations.js';
import { ConfigError, dbNotice, postgresDatabase } from '../lib/orders/database.js';

let db;
try {
  db = postgresDatabase('test');
  const info = await db.check();
  if (info.schema !== 'shop_tests' || info.migration !== latest) {
    throw new ConfigError('Chưa sẵn sàng schema shop_tests. Chạy npm run db:setup -- --test.');
  }
  console.log('PostgreSQL',info.pg_version,info.database_name,info.schema,info.role_name);
  // Giới hạn số tệp chạy cùng lúc trên máy shop. Các ca tranh chấp vẫn mở đủ tab và kết nối.
  const test = spawnSync(process.execPath,['--test','--test-concurrency=2','tests/order-fix04.test.js','tests/group.test.js','tests/store.test.js','tests/integration.pg.js','tests/fix-browser.test.js',
    'tests/upgrade.test.js','tests/managed.test.js','tests/gateway.test.js','tests/management-browser.test.js',
    'tests/stock.test.js','tests/stock-fix01.test.js','tests/stock-browser.test.js',
    'tests/bill.test.js','tests/print.test.js','tests/print-browser.test.js',
    'tests/finance/*.test.js','tests/web/*.test.js','tests/pay/*.test.js','tests/report/*.test.js','tests/phase3/*.test.js','tests/phase4/*.test.js','tests/phase3/checkout.pg.js'], {
    env: { ...process.env, ORDER_PG_TEST:'1' }, windowsHide:true, stdio:'inherit'
  });
  process.exitCode = test.status ?? 1;
} catch (error) {
  console.error('Dừng kiểm thử PostgreSQL.',dbNotice(error));
  process.exitCode = 1;
} finally { await db?.close(); }
