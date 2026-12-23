import {randomBytes,createHash} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync,unlinkSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {check} from '../orders/validation.js';

export const practiceFolder=fileURLToPath(new URL('../../.runtime/phase3-access/',import.meta.url));
const codePattern=/^[0-9A-F]{10}$/;
const digest=token=>createHash('sha256').update(token).digest('hex');
const key=token=>typeof token==='string' && /^[a-f0-9]{64}$/.test(token)?digest(token):null;
const read=file=>{
  try { return JSON.parse(readFileSync(file,'utf8')); } catch { return null; }
};
const valid=r=>r && r.until>Date.now() && ['owner','staff'].includes(r.role);

// Mã hiển thị chỉ để đối chiếu thiết bị. Cấp quyền từ máy chủ, ngoài HTTP.
export function approve(code,role,folder=practiceFolder) {
  check(codePattern.test(code) && ['owner','staff'].includes(role),'CODE','Kiểm tra mã máy và quyền owner hoặc staff.');
  const file=join(folder,'request-'+code+'.json');
  const request=read(file);
  check(request?.until>Date.now() && key(request.id),'CODE','Mã máy không còn hiệu lực. Mở lại trang quản lý.');
  writeFileSync(join(folder,request.id+'.json'),JSON.stringify({role,device:code,room:request.room??'101',until:Date.now()+30*86400000}),{mode:0o600});
  unlinkSync(file);
}
export function devices(folder=practiceFolder) {
  mkdirSync(folder,{recursive:true,mode:0o700});
  const pending=new Map();
  function get(token) {
    const id=key(token);
    if(!id)return;
    const row=read(join(folder,id+'.json'));
    if(valid(row))return {...row,actor:(row.role==='owner'?'Chủ shop':'Nhân viên')+' · '+row.device};
  }
  function request(token,room='101') {
    const id=key(token);
    check(id);
    const found=get(token);
    if(found) return found;
    const current=pending.get(id);
    if(current?.until>Date.now() && current.room===room)return current;
    for(const [k,v] of pending)if(v.until<=Date.now())pending.delete(k);
    check(pending.size<40,'LIMIT','Có nhiều máy chờ cấp quyền. Thử lại sau.');
    const code=randomBytes(5).toString('hex').toUpperCase();
    const until=Date.now()+600000;
    writeFileSync(join(folder,'request-'+code+'.json'),JSON.stringify({id,room,until}),{flag:'wx',mode:0o600});
    pending.set(id,{code,room,until});
    return {code,until};
  }
  function revoke(token) {
    const id=key(token);
    if(id && get(token))unlinkSync(join(folder,id+'.json'));
    pending.delete(id);
  }
  return {get,request,revoke};
}
