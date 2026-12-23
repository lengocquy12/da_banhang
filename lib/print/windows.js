import childProcess from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {dirname} from 'node:path';

const helper=fileURLToPath(new URL('../../.runtime/print/BillPrinter.exe',import.meta.url));
const kinds=new Set(['title','center','text','strong','pair','total','rule','edge']);
const statuses=new Set(['ready','offline','paper','error','unknown']);
const retryable=new Set(['SPOOLER','OFFLINE','PAPER','BUSY']);
const codes=new Set([...retryable,'DEVICE','DRIVER','HELPER','TIMEOUT','UNKNOWN']);
const isDeviceId=id=>typeof id==='string' && /^[a-f0-9]{64}$/.test(id);
const isJob=id=>Number.isInteger(id) && id>0 && id<=2147483647;
const safeText=(s,n)=>typeof s==='string' && s.length<=n && s.isWellFormed() && !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(s);

function target(device,attempt) {
  if (!isDeviceId(device?.id) || device.blocked || typeof attempt!=='string' ||
    !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(attempt)) return null;
  return {id:device.id,attempt:attempt.toLowerCase()};
}

// Whitelist the drawing primitives. Never pass the order, caller-supplied queue
// name, a filename, or the server's DB credentials to the child process.
function receipt(paper,rows) {
  if (![58,80].includes(paper) || !Array.isArray(rows) || !rows.length || rows.length>2048) return null;
  const lines=[];
  for (const row of rows) {
    if (!kinds.has(row?.kind) || !safeText(row.text,1024)) return null;
    const line={kind:row.kind,text:row.text.normalize('NFC')};
    if (['pair','total'].includes(row.kind)) {
      if (!safeText(row.right,96) || !row.right) return null;
      line.right=row.right.normalize('NFC');
    }
    lines.push(line);
  }
  return {paper,rows:lines};
}

function invoke(action,payload={}) {
  const input=Buffer.from(JSON.stringify(payload));
  if (input.length>256*1024) return Promise.resolve({before:true,code:'DRIVER'});
  const env={};
  for (const k of ['SystemRoot','WINDIR','TEMP','TMP','USERPROFILE','LOCALAPPDATA','APPDATA','ProgramData']) {
    if (process.env[k]) env[k]=process.env[k];
  }
  return new Promise(resolve=>{
    const child=childProcess.execFile(helper,[action],{
      windowsHide:true,shell:false,cwd:dirname(helper),env,encoding:'buffer',
      timeout:action==='send'?30_000:10_000,maxBuffer:action==='render'?16*1024*1024:512*1024
    },(error,stdout)=>{
      if (error && !child.pid) return resolve({before:true,code:'HELPER'});
      if (action==='render') return resolve({png:error?null:stdout});
      // StartDoc emits a separate line immediately. Retain the spool id even
      // if a driver subsequently stalls, aborts or returns a partial response.
      const records=stdout.toString('utf8').trim().split(/\r?\n/);
      let jobId;
      try {
        let result=JSON.parse(records[0]);
        if (action==='send' && result.state==='started' && isJob(result.jobId)) {
          jobId=result.jobId;
          records.shift();
          result=JSON.parse(records[0]);
        }
        if (!error && records.length===1 && result && typeof result==='object') return resolve({result,jobId});
      } catch { /* Never include the helper's raw output in logs/errors. */ }
      resolve({jobId,code:error?.killed?'TIMEOUT':'UNKNOWN'});
    });
    child.stdin.on('error',()=>{}); // close/exit above is authoritative, including EPIPE
    child.stdin.end(input);
  });
}

function unavailable(code) {
  if (!codes.has(code)) code='HELPER';
  const message={
    SPOOLER:'Không đọc được Print Spooler. Kiểm tra dịch vụ và quyền xem máy in.',
    TIMEOUT:'Windows chưa trả lời. Kiểm tra kết nối máy in.',
    DEVICE:'Không xác định được máy chạy ứng dụng. Kiểm tra lại Windows.',
    HELPER:'Thiếu tiện ích in Windows. Chạy npm.cmd run printer:build trên máy chủ.'
  }[code]??'Không đọc được máy in. Kiểm tra Printers & scanners trên máy chủ.';
  return {devices:[],message,code};
}

function outcome({before,code,jobId,result}) {
  if (before) return {state:'review',code};
  if (result?.state==='sent' && isJob(result.jobId) && (!jobId || result.jobId===jobId)) {
    return {state:'sent',jobId:result.jobId,...(codes.has(result.code)?{code:result.code}:{})};
  }
  // Never translate a lost ACK, a malformed reply or a known job into retry.
  if (!jobId && result?.jobId==null && codes.has(result?.code)) {
    if (result.state==='retry' && retryable.has(result.code)) return {state:'retry',code:result.code};
    if (result.state==='review') return {state:'review',code:result.code};
  }
  if (!jobId && isJob(result?.jobId)) jobId=result.jobId;
  return {state:'unknown',code:code??(codes.has(result?.code)?result.code:'UNKNOWN'),...(jobId?{jobId}:{})};
}

export const windows={
  async list() {
    const {result,code}=await invoke('list').catch(()=>({code:'HELPER'}));
    if (!Array.isArray(result?.devices)) return unavailable(code??result?.code);
    const devices=[];
    for (const row of result.devices) {
      const {id,name,driver,status,blocked,paper}=row??{};
      if (!isDeviceId(id) || !safeText(name,512) || !safeText(driver,512) || !statuses.has(status) ||
        typeof blocked!=='boolean' || ![58,80,null].includes(paper)) return unavailable();
      devices.push({id,name,driver,status,blocked,paper});
    }
    if (!devices.length) return {devices,message:'Chưa có máy in trong Printers & scanners trên máy chủ.'};
    if (devices.every(d=>d.blocked)) return {devices,message:'Chưa thấy hàng đợi máy in giấy phù hợp.'};
    return {devices};
  },
  async send({device,attempt,paper,rows}) {
    const dest=target(device,attempt);
    if (!dest) return {state:'review',code:'DEVICE'};
    const data=receipt(paper,rows);
    if (!data) return {state:'review',code:'DRIVER'};
    return outcome(await invoke('send',{...dest,...data}).catch(()=>({code:'UNKNOWN'})));
  },
  async inspect({device,attempt,jobId}) {
    const dest=target(device,attempt);
    if (!dest || (jobId!=null && !isJob(jobId))) return null;
    const {result}=await invoke('inspect',{...dest,jobId:jobId??0}).catch(()=>({}));
    if (!isJob(result?.jobId) || (jobId && result.jobId!==jobId)) return null;
    return {jobId:result.jobId,...(codes.has(result.code)?{code:result.code}:{})};
  }
};

// Offline only. The helper renders to memory, without enumerating devices.
export async function renderSample({paper,rows}) {
  const data=receipt(paper,rows);
  const {png}=data?await invoke('render',data).catch(()=>({})):{};
  if (!png?.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))) {
    throw new Error('Không tạo được ảnh mô phỏng. Kiểm tra khổ giấy và tiện ích in Windows.');
  }
  return png;
}
