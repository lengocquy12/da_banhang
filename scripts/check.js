import { dbNotice, postgresDatabase } from '../lib/orders/database.js';
import { latest } from '../lib/orders/migrations.js';

const options = { '--live':'live','--practice':'practice','--test':'test','--acceptance':'acceptance' };
const args = process.argv.slice(2);
for (const name of args.length ? args : ['--live','--practice','--test']) {
  let db;
  try {
    db = postgresDatabase(options[name]);
    const info = await db.check();
    try {await db.transaction(tx=>tx.query(`SELECT upper('tiem sua kid' COLLATE pg_catalog."unicode")`),true);}
    catch(e){
      if(e.code!=='42704')throw e;
      console.error('PostgreSQL thiếu ICU hoặc collation unicode. Kiểm tra bản cài đặt trước khi nâng cấp.');
      process.exitCode=1;
    }
    console.log(info.host + ':' + info.server_port, '(' + info.server_ip + ')', '·', info.database_name, '·',
      info.schema, '· role', info.role_name, '· PostgreSQL', info.pg_version, '· migration', info.migration);
    if (info.migration !== latest) process.exitCode = 1;
  } catch (error) {
    console.error(name,dbNotice(error));
    process.exitCode = 1;
  } finally { await db?.close(); }
}
