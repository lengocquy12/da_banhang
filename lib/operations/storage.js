import {readFile,writeFile,stat,mkdir,rename,copyFile,readdir} from 'node:fs/promises';
import {createReadStream,constants} from 'node:fs';
import {createHash,randomUUID,randomBytes} from 'node:crypto';
import {join,resolve,relative,isAbsolute,sep} from 'node:path';
import {spawn} from 'node:child_process';
import {isDeepStrictEqual} from 'node:util';
import pg from 'pg';
import {finance} from '../finance/service.js';
import {inspect,localOptions,postgresDatabase,ConfigError} from '../orders/database.js';
import {latest,grantApplication,migrationStatus} from '../orders/migrations.js';

const requireOk=(v,msg)=>{if(!v)throw new ConfigError(msg);};
const id=pg.escapeIdentifier;
const readJSON=async path=>JSON.parse(await readFile(path,'utf8'));
const json=data=>JSON.stringify(data,null,2)+'\n';
const timestamp=()=>new Date().toISOString();
const pattern=/^da_banhang_restore_[0-9]{8,18}_[a-f0-9]{6,12}$/;
const allowed=new Set(['live','acceptance','practice','test']);
const outsideProject=dir=>{
  if(!dir || !isAbsolute(dir))return false;
  const path=relative(resolve('.'),resolve(dir));
  return path==='..'||path.startsWith('..'+sep)||isAbsolute(path);
};
export function folder(env,target) {
  requireOk(allowed.has(target),'Đích sao lưu không hợp lệ.');
  const dir=env.SHOP_BACKUP_DIR;
  if(target==='live'){
    requireOk(outsideProject(dir) && (!env.SHOP_BACKUP_COPY_DIR||outsideProject(env.SHOP_BACKUP_COPY_DIR)),
      'Cần SHOP_BACKUP_DIR là thư mục bảo mật ngoài dự án.');
  }
  return join(dir||resolve('.runtime','backups'),target);
}
async function sha256(file) {
  const h=createHash('sha256');
  for await(const chunk of createReadStream(file))h.update(chunk);
  return h.digest('hex');
}
async function saveStatus(dir,value) {
  const temp=join(dir,randomUUID()+'.tmp');
  await writeFile(temp,json(value),{mode:0o600,flag:'wx'});
  await rename(temp,join(dir,'latest.json'));
}
export async function lastBackup(env,target) {
  try{
    const dir=folder(env,target),last=await readJSON(join(dir,'latest.json'));
    if(last.target===target && last.database===localOptions(target,env).database && last.status==='ok' &&
      /^goc-shop-\d+-[a-f0-9]{8}\.dump$/.test(last.file)) {
      const meta=await validateArchive(env,target,join(dir,last.file));
      if(meta.checksum===last.checksum && meta.at===last.at)return last;
    }
  }catch{ /* Bản sao chưa tạo hoặc không còn trong thư mục. */ }
  return null;
}
function utility(tool,opts,env,args) {
  const bin=env.PG_BIN || (process.platform==='win32'?join(process.env.ProgramFiles,'PostgreSQL','17','bin'):'');
  const exe=join(bin,tool+(process.platform==='win32'?'.exe':''));
  const {SystemRoot,PATH,TEMP,TMP}=process.env;
  return new Promise((done,fail)=>{
    const child=spawn(exe,['--no-password','-h',opts.host,'-p',String(opts.port),'-U',opts.user,...args],{
      windowsHide:true,stdio:'ignore',env:{SystemRoot,PATH,TEMP,TMP,PGCONNECT_TIMEOUT:'8',PGPASSWORD:opts.password}});
    child.on('error',()=>fail(new ConfigError('Không chạy được '+tool+'. Kiểm tra PG_BIN của PostgreSQL 17.')));
    child.on('exit',code=>code===0?done():fail(new ConfigError(tool+' không thành công. Kiểm tra tệp, quyền và phiên bản PostgreSQL 17.')));
  });
}

// Dùng đúng snapshot đã truyền cho pg_dump để đơn mới không làm sai phép đối chiếu.
export async function inventory(tx,schema) {
  const q=async(sql,args=[])=>(await tx.query(sql,args)).rows;
  await tx.query("SET LOCAL TIME ZONE 'UTC'");
  const tables=await q(`SELECT tablename FROM pg_tables WHERE schemaname=$1 ORDER BY tablename`,[schema]);
  const signatures={};
  for(const {tablename} of tables){
    const [result]=await q(`SELECT count(*)::int AS n,encode(sha256(convert_to(coalesce(string_agg(k,'' ORDER BY k),''),'UTF8')),'hex') hash
      FROM (SELECT encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex') k FROM ${id(schema)}.${id(tablename)} t) a`);
    signatures[tablename]=result;
  }
  const shops=[];
  const db={transaction:fn=>fn(tx)};
  for(const {channel} of await q('SELECT channel FROM draft_shops ORDER BY channel')){
    const {totals}=await finance({db,channel,role:'owner',actor:'Đối chiếu'},'snapshot');
    const balances=await q(`SELECT sku,good,held,pending,bad,transit,"returning" AS back FROM stock_balances
      WHERE channel=$1 ORDER BY sku`,[channel]);
    const [stats]=await q(`SELECT (SELECT count(*)::int FROM managed_orders WHERE channel=$1) orders,
      (SELECT count(*)::int FROM web_listings WHERE channel=$1 AND coalesce(content->>'image','')<>'') images,
      (SELECT count(*)::int FROM pay_allocations a JOIN pay_settlements s USING(channel,request_id)
        JOIN managed_orders m ON m.channel=a.channel AND m.id=a.order_id WHERE a.channel=$1) allocations`,[channel]);
    const {money,inventory,cod,netAssets,profit}=totals;
    shops.push({channel,...stats,balances,money,inventory,cod,netAssets,profit});
  }
  return {signatures,shops};
}
export async function backup(env,target) {
  const opts=localOptions(target,env);
  const dir=folder(env,target);
  const days=Number(env.SHOP_BACKUP_DAYS??30);
  requireOk(Number.isInteger(days)&&days>0&&days<=3650,'Kiểm tra SHOP_BACKUP_DAYS.');
  const db=postgresDatabase(target,env);
  const at=timestamp(),file='goc-shop-'+at.replace(/\D/g,'')+'-'+randomUUID().slice(0,8)+'.dump';
  const path=join(dir,file);
  await mkdir(dir,{recursive:true,mode:0o700});
  try {
    const meta=await db.check();
    requireOk(meta.migration===latest && /^17\./.test(meta.pg_version),'Sai phiên bản, schema hoặc quyền sao lưu.');
    const summary=await db.transaction(async tx=>{
      await tx.query("SET LOCAL statement_timeout='5min'");
      const {rows:[{snapshot}]}=await tx.query('SELECT pg_export_snapshot() snapshot');
      await utility('pg_dump',opts,env,['-Fc','--no-owner','--no-acl','-n',opts.schema,'--snapshot='+snapshot,'-f',path,'-d',opts.database]);
      return inventory(tx,opts.schema);
    },true);
    const manifest={status:'ok',at,finishedAt:timestamp(),file,target,database:opts.database,schema:opts.schema,
      pgVersion:meta.pg_version,version:latest,role:opts.user,bytes:(await stat(path)).size,checksum:await sha256(path),
      retentionDays:days,summary,resources:['web_listings.content.image','shop_accounts','print_settings','shop_audit'],
      separate:['.env · Kho bí mật riêng','TLS · Kho bí mật riêng','Mã nguồn, driver máy in và quyền Windows']};
    await writeFile(path+'.json',json(manifest),{flag:'wx',mode:0o600});
    if(env.SHOP_BACKUP_COPY_DIR){
      const second=join(env.SHOP_BACKUP_COPY_DIR,target);
      requireOk(isAbsolute(second) && relative(dir,second)!=='','Cần vị trí bản sao thứ hai riêng.');
      await mkdir(second,{recursive:true,mode:0o700});
      for(const suffix of ['','.json'])await copyFile(path+suffix,join(second,file+suffix),constants.COPYFILE_EXCL);
      requireOk(await sha256(join(second,file))===manifest.checksum,'Bản sao thứ hai chưa khớp.');
    }
    await saveStatus(dir,manifest);
    return {path,manifest};
  }catch(e){
    await writeFile(path+'.failed.json',json({at,target,status:'failed'}),{flag:'wx'}).catch(()=>{});
    throw e;
  }finally{await db.close();}
}

export async function validateArchive(env,target,path) {
  const opts=localOptions(target,env);
  let meta;
  try {meta=await readJSON(path+'.json');}
  catch{throw new ConfigError('Thiếu hồ sơ đối chiếu của tệp sao lưu.');}
  requireOk(meta?.status==='ok' && meta.target===target && meta.schema===opts.schema && meta.database===opts.database &&
    meta.version===latest && meta.role===opts.user && /^17\./.test(meta.pgVersion),'Sai nguồn, schema, quyền hoặc phiên bản tệp sao lưu.');
  requireOk((await stat(path)).size===meta.bytes && await sha256(path)===meta.checksum,'Checksum hoặc kích thước không khớp. Không phục hồi.');
  return meta;
}
export function restoreName(){
  return 'da_banhang_restore_'+Date.now()+'_'+randomBytes(4).toString('hex');
}
export function guardDestination(env,name) {
  requireOk(pattern.test(name) && ![env.PGDATABASE,env.PGTESTDATABASE,env.PGACCEPTDATABASE,env.PGADMIN_DATABASE]
    .some(db=>db?.toLowerCase()===name),'Chỉ phục hồi vào DB mới da_banhang_restore_<thời gian>_<mã>.');
}
async function connection(opts,admin,work) {
  const c=new pg.Client(opts);
  c.on('error',()=>{});
  try {
    await c.connect();
    const identity=await inspect(c,opts,admin);
    requireOk(/^17\./.test(identity.pg_version),'Chỉ phục hồi trên PostgreSQL 17.');
    return await work(c);
  }finally{await c.end().catch(()=>{});}
}
// Chỉ tài khoản tạm có quyền tạo cấu trúc trong DB mới, không chạy nội dung bản sao bằng quản trị.
export async function restore(env,target,path,destination=restoreName()) {
  const began=Date.now(),opts=localOptions(target,env);
  guardDestination(env,destination);
  const meta=await validateArchive(env,target,path);
  requireOk(env.PGADMIN_DATABASE && env.PGADMIN_USER && env.PGADMIN_PASSWORD &&
    ![opts.database,env.PGDATABASE,env.PGTESTDATABASE,env.PGACCEPTDATABASE].includes(env.PGADMIN_DATABASE) && opts.user!==env.PGADMIN_USER,
    'Kiểm tra tài khoản khởi tạo PostgreSQL.');
  const owner='shop_restore_'+randomBytes(10).toString('hex'),password=randomBytes(32).toString('hex');
  const restored={...opts,database:destination};
  const setup={...opts,user:env.PGADMIN_USER,password:env.PGADMIN_PASSWORD,database:env.PGADMIN_DATABASE};
  const isolated={...restored,user:owner,password};
  await connection(setup,true,async admin=>{
    requireOk(!(await admin.query('SELECT 1 FROM pg_database WHERE datname=$1',[destination])).rowCount,
      'Database đích đã tồn tại. Giữ nguyên và chọn DB mới.');
    await admin.query('BEGIN');
    try {
      await admin.query("SELECT set_config('shop.tmp_user',$1,true),set_config('shop.tmp_pwd',$2,true)",[owner,password]);
      await admin.query(`DO $$ BEGIN EXECUTE format('CREATE ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT PASSWORD %L VALID UNTIL %L',
        current_setting('shop.tmp_user'),current_setting('shop.tmp_pwd'),now()+interval '30 minutes'); END $$`);
      await admin.query('COMMIT');
    }catch(e){await admin.query('ROLLBACK');throw e;}
    try {
      await admin.query('CREATE DATABASE '+id(destination)+' OWNER '+id(owner)+' TEMPLATE template0');
      await admin.query('REVOKE CONNECT ON DATABASE '+id(destination)+' FROM PUBLIC');
      await utility('pg_restore',isolated,env,['--single-transaction','--exit-on-error','--no-owner','--no-acl','-d',destination,path]);
      await connection(isolated,false,async c=>{
        await c.query('BEGIN');
        await c.query('SET LOCAL search_path TO '+id(opts.schema));
        await c.query('GRANT CONNECT ON DATABASE '+id(destination)+' TO '+id(opts.user));
        await c.query('GRANT USAGE ON SCHEMA '+id(opts.schema)+' TO '+id(opts.user));
        await grantApplication(c,opts.user);
        await c.query('COMMIT');
      });
    }finally{
      await admin.query('ALTER ROLE '+id(owner)+' NOLOGIN PASSWORD NULL');
    }
  });
  const summary=await connection(restored,false,async c=>{
    await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    await c.query('SET LOCAL search_path TO '+id(opts.schema));
    await c.query("SET LOCAL statement_timeout='5min'");
    requireOk(await migrationStatus(c,opts.schema,opts.user)===latest,'Kiểm tra quyền hoặc cấu trúc phục hồi không đạt.');
    const result=await inventory(c,opts.schema);
    await c.query('COMMIT');
    requireOk(isDeepStrictEqual(result,meta.summary),'Số liệu, ảnh hoặc liên kết phục hồi không khớp.');
    // DB phục hồi không phải đích chạy ứng dụng. Đóng các phiên và cô lập hàng đợi kể cả khi đổi máy.
    await c.query('BEGIN');
    await c.query('SET LOCAL search_path TO '+id(opts.schema));
    await c.query(`UPDATE shop_sessions SET revoked_at=clock_timestamp() WHERE revoked_at IS NULL;
      UPDATE print_settings SET enabled=false,revision=revision+1 WHERE enabled;
      UPDATE print_jobs SET state='review',error_code='PAUSED' WHERE state IN ('waiting','sending');
      UPDATE pay_qr SET state='review',claimed_at=clock_timestamp(),checks=100,next_check_at=NULL
        WHERE state IN ('creating','pending','review');
      INSERT INTO deposit_policies(channel,revision,amount,enabled,mode,account,account_number,bank,request_id,fingerprint,actor)
        SELECT channel,revision+1,amount,false,mode,account,account_number,bank,gen_random_uuid(),'restore','Phục hồi'
        FROM (SELECT DISTINCT ON(channel) * FROM deposit_policies ORDER BY channel, revision DESC) old WHERE enabled`);
    await c.query('COMMIT');
    return result;
  });
  const proof={destination,at:meta.at,restoredAt:timestamp(),elapsedMs:Date.now()-began,checksum:meta.checksum,
    tables:Object.keys(summary.signatures).length,shops:summary.shops.map(({balances,...shop})=>({...shop,skus:balances.length}))};
  await writeFile(path+'.'+destination+'.json',json(proof),{flag:'wx',mode:0o600});
  const last=await lastBackup(env,target);
  if(last?.checksum===meta.checksum)await saveStatus(folder(env,target),{...last,restoredAt:proof.restoredAt});
  return proof;
}

// Chính sách mặc định chỉ lập danh sách để chủ shop duyệt, không xóa bản nào.
export async function expired(env,target) {
  const dir=folder(env,target);
  const days=Number(env.SHOP_BACKUP_DAYS??30);
  requireOk(Number.isInteger(days)&&days>0,'Kiểm tra thời gian lưu bản sao.');
  const files=[];
  for(const name of await readdir(dir))if(/^goc-shop-\d+-[a-f0-9]{8}\.dump\.json$/.test(name)){
    const meta=await readJSON(join(dir,name));
    if(meta.target===target && Date.now()-Date.parse(meta.at)>days*86400000)files.push(name.slice(0,-5));
  }
  return files;
}
