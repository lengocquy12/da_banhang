// Cơ sở dữ liệu trong RAM chỉ dùng cho test độc lập. Web không nạp tệp này.
import { migrations, latest } from '../lib/orders/migrations.js';
import { createPractice } from '../lib/orders/practice.js';

export async function testDatabase(prepare = true) {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite();
  await db.waitReady;
  if (prepare) for (const migration of migrations) await db.exec(migration.sql);
  return db;
}

export async function testPractice() {
  const db = await testDatabase();
  return createPractice({
    target: 'practice',
    check: async () => ({ migration: latest }),
    transaction: fn => db.transaction(fn),
    close: () => db.close()
  });
}
