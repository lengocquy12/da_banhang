import test from 'node:test';
import assert from 'node:assert/strict';
import {copyFile,open} from 'node:fs/promises';
import {resolve,basename} from 'node:path';
import pg from 'pg';
import {loadConfig,postgresDatabase,localOptions} from '../../lib/orders/database.js';
import {fixture} from './ux-fixture.js';
import {backup,restore,restoreName,inventory,lastBackup,validateArchive} from '../../lib/operations/storage.js';

// Chỉ chạy tường minh trên DB QA dùng riêng sau test:trial. Mỗi lần tạo một DB phục hồi mới.
test('GĐ4 09 · bản sao thứ hai, từ chối tệp bị sửa, từ chối ghi đè và đối chiếu sau phục hồi',async t=>{
  const target='acceptance',env={...loadConfig(true),PGACCEPTDATABASE:'da_banhang_phase4_qa_acceptance',
    SHOP_BACKUP_DIR:resolve('.runtime/gd4/qa-copy'),SHOP_BACKUP_COPY_DIR:resolve('.runtime/gd4/qa-secondary')};
  const db=postgresDatabase(target,env);
  t.after(()=>db.close());
  const info=await db.check();
  assert.equal(info.database_name,'da_banhang_phase4_qa_acceptance');
  assert.equal(info.schema,'shop_acceptance');
  const a=await fixture(t,{qa:db});
  await a.place();
  await a.run();
  await a.chat();
  const before=await a.sql("SELECT state FROM pay_qr WHERE channel=$1 ORDER BY state");
  assert.deepEqual(before.map(r=>r.state),['creating','pending']);
  assert.equal((await a.jobs())[0].state,'waiting');
  const {path,manifest}=await backup(env,target);
  const second=resolve(env.SHOP_BACKUP_COPY_DIR,target,basename(path));
  assert.equal((await validateArchive(env,target,second)).checksum,manifest.checksum);
  const shop=manifest.summary.shops.find(v=>v.channel==='shop_nghiemthu');
  assert(shop?.allocations>0 && shop.orders>0 && shop.balances.length>0,'Chạy test:trial trước.');
  const damaged=path+'.broken.dump';
  await copyFile(path,damaged);
  await copyFile(path+'.json',damaged+'.json');
  const f=await open(damaged,'r+');
  try { await f.write(Buffer.alloc(15),0,15,0); }finally{ await f.close(); }
  await assert.rejects(restore(env,target,damaged),/Checksum/);
  await assert.rejects(restore(env,target,path,env.PGDATABASE),/DB mới/);
  const name=restoreName();
  const result=await restore(env,target,second,name);
  const restored=new pg.Client({...localOptions(target,env),database:name});
  await restored.connect();
  try {
    const {rows:[row]}=await restored.query(`SELECT
      (SELECT enabled FROM shop_acceptance.deposit_policies WHERE channel=$1 ORDER BY revision DESC LIMIT 1) enabled,
      (SELECT count(*)::int FROM shop_acceptance.pay_qr WHERE channel=$1 AND state='review' AND next_check_at IS NULL) qr,
      (SELECT count(*)::int FROM shop_acceptance.print_jobs WHERE channel=$1 AND origin='auto' AND state='review') bills,
      (SELECT count(*)::int FROM shop_acceptance.shop_sessions WHERE revoked_at IS NULL) sessions`,[a.channel]);
    assert.deepEqual(row,{enabled:false,qr:2,bills:1,sessions:0});
    assert.deepEqual(await a.sql("SELECT state FROM pay_qr WHERE channel=$1 ORDER BY state"),before);
  }finally{await restored.end();}
  assert.equal((await lastBackup(env,target)).restoredAt,result.restoredAt);
  await assert.rejects(restore(env,target,path,name),/đã tồn tại/);
  const current=await db.transaction(tx=>inventory(tx,info.schema),true);
  assert.deepEqual(current,manifest.summary);
  t.diagnostic([result.destination,result.at,result.restoredAt,result.elapsedMs+' ms',
    result.tables+' bảng',shop.orders+' đơn',shop.allocations+' phân bổ',manifest.bytes+' byte',result.checksum].join(' · '));
});
