// Cơ sở dữ liệu trong RAM chỉ dùng cho test độc lập. Web không nạp tệp này.
import { readFileSync } from 'node:fs';
import { createPractice } from '../lib/orders/practice.js';

export async function testDatabase() {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite();
  await db.waitReady;
  const migration = readFileSync(new URL('../migrations/001_drafts.sql', import.meta.url),'utf8');
  await db.exec(migration);
  await db.exec(migration);
  return db;
}

export async function testPractice() {
  const db = await testDatabase();
  return createPractice({
    target: 'practice',
    check: async () => ({ migration: '001' }),
    transaction: fn => db.transaction(fn),
    close: () => db.close()
  });
}
