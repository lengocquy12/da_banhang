import {argon2,createHash,randomBytes,randomUUID,timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
import {check,text} from '../orders/validation.js';
import {query} from '../orders/managed-read.js';

const derive=promisify(argon2);
const digest=s=>createHash('sha256').update(s).digest('hex');
const credential=async(password,salt)=>derive('argon2id',{message:Buffer.from(password),nonce:salt,
  memory:32768,passes:3,parallelism:1,tagLength:32});
const username=value=>{
  const name=text(value,40,true).toLowerCase();
  check(/^[a-z0-9][a-z0-9._-]{2,39}$/.test(name),'NAME','Tên đăng nhập cần 3–40 chữ không dấu, số hoặc dấu . _ -');
  return name;
};
async function encode(password) {
  check(typeof password==='string' && password.trim().length>=12 && password.length<=256,
    'PASSWORD','Cần mật khẩu từ 12 đến 256 ký tự.');
  const salt=randomBytes(16);
  const result=await credential(password,salt);
  return 'argon2id:32768:3:1:'+salt.toString('hex')+':'+result.toString('hex');
}
async function matches(password,stored) {
  const [,salt,key]=/^argon2id:32768:3:1:([a-f0-9]{32}):([a-f0-9]{64})$/.exec(stored)??[];
  const result=await credential(password,Buffer.from(salt??'00'.repeat(16),'hex'));
  return !!salt && timingSafeEqual(result,Buffer.from(key,'hex'));
}
const denied=()=>check(false,'DENIED','Bạn không có quyền thực hiện thao tác này.');
const lock=async(q,channel)=>q('SELECT channel FROM draft_shops WHERE channel=$1 FOR UPDATE',[channel]);
const auditSQL='INSERT INTO shop_audit(id,channel,actor,action,object_id,outcome) VALUES($1,$2,$3,$4,$5,$6)';
const audit=(q,channel,actor,action,id,result='ok')=>q(auditSQL,[randomUUID(),channel,actor,action,String(id??''),result]);
const revoke=(q,channel,name)=>q('UPDATE shop_sessions SET revoked_at=clock_timestamp() WHERE channel=$1 AND username=$2 AND revoked_at IS NULL',[channel,name]);
const authSQL=`SELECT s.id,s.username,a.role,a.display_name AS "displayName",s.expires_at AS "expiresAt"
  FROM shop_sessions s JOIN shop_accounts a USING(channel,username)
  WHERE s.channel=$1 AND s.token_hash=$2 AND s.revoked_at IS NULL AND NOT a.locked
    AND s.expires_at>clock_timestamp() AND s.last_seen>clock_timestamp()-interval '60 minutes'`;

// Đường CLI duy nhất để tạo chủ đầu tiên hoặc cứu tài khoản chủ tại máy.
export async function localOwner(db,channel,name,password,{reset=false,displayName='Chủ shop'}={}) {
  const user=username(name),hash=await encode(password);
  await db.transaction(async tx=>{
    const q=query(tx);
    if(!reset)await q('INSERT INTO draft_shops(channel) VALUES($1) ON CONFLICT DO NOTHING',[channel]);
    await lock(q,channel);
    if(reset) {
      const affected=await q(`UPDATE shop_accounts SET password_hash=$3,locked=false
        WHERE channel=$1 AND username=$2 AND role='owner' RETURNING username`,[channel,user,hash]);
      check(affected.length,'ACCOUNT','Không tìm thấy chủ shop này.');
      await revoke(q,channel,user);
    } else {
      check(!(await q('SELECT 1 FROM shop_accounts WHERE channel=$1 LIMIT 1',[channel])).length,
        'EXISTS','Shop đã có tài khoản. Chỉ chủ shop được thêm người dùng.');
      await q(`INSERT INTO shop_accounts(channel,username,display_name,password_hash,role)
        VALUES($1,$2,$3,$4,'owner')`,[channel,user,text(displayName,60,true),hash]);
    }
    await audit(q,channel,'local',reset?'owner.reset':'owner.create',user);
  });
}

export function accounts(db,channel,{sessionHours=12}={}) {
  const run=(work,read=false)=>db.transaction(tx=>work(query(tx)),read);
  const log=(actor,action,id,result)=>run(q=>audit(q,channel,actor,action,id,result));
  const resolve=async(raw,refresh=false)=>{
    if(!/^[a-f0-9]{64}$/.test(raw))return null;
    const key=digest(raw);
    const row=await run(async q=>{
      const [s]=await q(authSQL,[channel,key]);
      if(s && refresh)await q(`UPDATE shop_sessions SET last_seen=clock_timestamp()
        WHERE id=$1 AND last_seen<clock_timestamp()-interval '30 seconds'`,[s.id]);
      return s;
    },!refresh);
    return row?{...row,actor:row.username,csrf:digest('csrf:'+raw)}:null;
  };
  const authenticated=async(q,identity)=>{
    const [row]=await q(`SELECT a.role FROM shop_sessions s JOIN shop_accounts a USING(channel,username)
      WHERE s.channel=$1 AND s.id=$2 AND s.username=$3 AND s.revoked_at IS NULL AND NOT a.locked
      AND s.expires_at>clock_timestamp() AND s.last_seen>clock_timestamp()-interval '60 minutes' FOR SHARE OF a,s`,
      [channel,identity.id,identity.username]);
    check(row?.role===identity.role,'SESSION','Phiên đã hết hạn. Hãy đăng nhập lại.');
  };
  let pending=0;
  async function login(input,previous) {
    const name=username(input?.username);
    check(typeof input.password==='string' && input.password.length<=256);
    check(pending<3,'RATE','Đang có người đăng nhập. Vui lòng thử lại sau.');
    pending++;
    try {
      const before=await run(async q=>{
        const [rate]=await q(`SELECT count(*)::int AS n,count(*) FILTER(WHERE object_id=$2)::int AS own
          FROM shop_audit WHERE channel=$1 AND action='login' AND outcome='denied'
          AND recorded_at>clock_timestamp()-interval '5 minutes'`,[channel,name]);
        check(rate.own<6 && rate.n<24,'RATE','Đăng nhập sai nhiều lần. Hãy thử lại sau 5 phút.');
        return (await q('SELECT password_hash FROM shop_accounts WHERE channel=$1 AND username=$2 AND NOT locked',[channel,name]))[0];
      },true);
      if(!await matches(input.password,before?.password_hash)){
        await log('guest','login',name,'denied');
        check(false,'LOGIN','Tên đăng nhập hoặc mật khẩu không đúng, hoặc tài khoản đã khóa.');
      }
      const raw=randomBytes(32).toString('hex');
      await run(async q=>{
        const [row]=await q('SELECT password_hash FROM shop_accounts WHERE channel=$1 AND username=$2 AND NOT locked FOR UPDATE',[channel,name]);
        check(row?.password_hash===before.password_hash,'LOGIN','Tài khoản đã thay đổi. Hãy đăng nhập lại.');
        if(previous)await q('UPDATE shop_sessions SET revoked_at=clock_timestamp() WHERE channel=$1 AND token_hash=$2 AND revoked_at IS NULL',[channel,digest(previous)]);
        await q(`INSERT INTO shop_sessions(id,channel,username,token_hash,expires_at)
          VALUES($1,$2,$3,$4,clock_timestamp()+$5::int*interval '1 hour')`,[randomUUID(),channel,name,digest(raw),sessionHours]);
        await audit(q,channel,name,'login',name);
      });
      return raw;
    } finally {pending--;}
  }

  async function manage(identity,op,data={}) {
    const {username:self,role}=identity,owner=role==='owner';
    if(!owner && !['list','password','logout','revoke'].includes(op))denied();
    if(op==='list')return run(async q=>{
      const args=[channel,owner?null:self];
      const people=await q(`SELECT username,display_name AS name,role,locked FROM shop_accounts
        WHERE channel=$1 AND ($2::text IS NULL OR username=$2) ORDER BY username`,args);
      const sessions=await q(`SELECT id,username,created_at AS started,last_seen AS seen,expires_at AS expires
        FROM shop_sessions WHERE channel=$1 AND ($2::text IS NULL OR username=$2)
        AND revoked_at IS NULL AND expires_at>clock_timestamp() AND last_seen>clock_timestamp()-interval '60 minutes'
        ORDER BY last_seen DESC`,args);
      const history=owner?await q(`SELECT actor,action,object_id AS object,outcome,recorded_at AS at FROM shop_audit
        WHERE channel=$1 ORDER BY recorded_at DESC LIMIT 60`,[channel]):[];
      return {people,sessions,current:identity.id,history};
    },true);
    const password=['add','password','reset'].includes(op)?await encode(data.password):null;
    const name=['add','access','reset'].includes(op)?username(data.username):self;
    let verified;
    if(op==='password' || op==='reset' || op==='access' || op==='add'){
      const [rate]=await run(q=>q(`SELECT count(*)::int n FROM shop_audit WHERE channel=$1
        AND actor=$2 AND action LIKE 'account.%' AND outcome='denied'
        AND recorded_at>clock_timestamp()-interval '5 minutes'`,[channel,self]),true);
      check(rate.n<6,'RATE','Kiểm tra tài khoản không thành công nhiều lần. Hãy thử lại sau 5 phút.');
      [verified]=await run(q=>q('SELECT password_hash FROM shop_accounts WHERE channel=$1 AND username=$2',[channel,self]),true);
      check(typeof data.current==='string' && data.current.length<=256 && await matches(data.current,verified.password_hash),
        'PASSWORD','Mật khẩu hiện tại không khớp.');
    }
    return run(async q=>{
      await authenticated(q,identity);
      await lock(q,channel);
      const people=await q('SELECT username,password_hash,role,locked FROM shop_accounts WHERE channel=$1 FOR UPDATE',[channel]);
      if(verified && people.find(p=>p.username===self)?.password_hash!==verified.password_hash)denied();
      const target=people.find(p=>p.username===name);
      if(op==='logout'||op==='revoke'){
        const id=op==='logout'?identity.id:data.id;
        check(typeof id==='string' && /^[\da-f-]{36}$/.test(id));
        const [s]=await q(`UPDATE shop_sessions SET revoked_at=clock_timestamp()
          WHERE channel=$1 AND id=$2 AND ($3::text IS NULL OR username=$3) AND revoked_at IS NULL RETURNING username`,
          [channel,id,owner?null:self]);
        if(!s)denied();
        await audit(q,channel,self,'account.'+op,s.username);
        return {logout:id===identity.id};
      }
      if(op==='add') {
        check(!target,'EXISTS','Tên đăng nhập này đã dùng.');
        check(['staff','owner'].includes(data.kind));
        await q(`INSERT INTO shop_accounts(channel,username,display_name,role,password_hash)
          VALUES($1,$2,$3,$4,$5)`,[channel,name,text(data.name,60,true),data.kind,password]);
      } else {
        if(!target)denied();
        if(op==='access') {
          check(['staff','owner'].includes(data.kind) && typeof data.locked==='boolean');
          check(name!==self,'OWNER','Không thể thay quyền hoặc khóa chính mình.');
          check((data.kind==='owner' && !data.locked)||people.some(p=>p.role==='owner'&&!p.locked&&p.username!==name),
            'OWNER','Cần giữ ít nhất một chủ shop hoạt động.');
          await q('UPDATE shop_accounts SET role=$3,locked=$4 WHERE channel=$1 AND username=$2',[channel,name,data.kind,data.locked]);
        } else if(op==='password'||op==='reset') {
          if(op==='reset' && (target.role!=='staff'||name===self))denied();
          await q('UPDATE shop_accounts SET password_hash=$3 WHERE channel=$1 AND username=$2',[channel,name,password]);
        } else denied();
        await revoke(q,channel,name);
      }
      await audit(q,channel,self,'account.'+op,name);
      return {logout:op==='password'};
    });
  }
  return {login,resolve,manage,log,authenticated};
}
