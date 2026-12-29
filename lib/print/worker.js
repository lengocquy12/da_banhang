import {randomUUID} from 'node:crypto';
import {OrderError} from '../orders/validation.js';
import {currentBill,rowsFor} from './bill.js';
import {configFor,errorCode,lockShop,query,validateDevice} from './jobs.js';

const delays=[2,5,15];
const validId=id=>Number.isSafeInteger(id) && id>0 && id<=2147483647;

// Một lượt gửi được nhận bằng một giao dịch ngắn. Không gọi driver khi còn giữ khóa DB.
export function printWorker(db,env) {
  const read=fn=>db.transaction(tx=>fn(query(tx)),true);
  const write=fn=>db.transaction(tx=>fn(query(tx)));
  let timer,running,again=false,scope;
  // Nếu đích đã mất thì không tự tiếp tục khi Windows tạo lại hàng đợi.
  async function invalidate(q,job,code){
    if(job.origin==='test' || !['DEVICE','DRIVER'].includes(code))return;
    const [paused]=await q(`UPDATE print_settings SET enabled=false,revision=revision+1,updated_at=clock_timestamp()
      WHERE channel=$1 AND host_key=$2 AND revision=$3 AND enabled RETURNING test_id`,[job.channel,env.host,job.revision]);
    if(paused){
      await q("UPDATE print_jobs SET error_code=$2 WHERE id=$1",[paused.test_id,code]);
      await q(`UPDATE print_jobs SET state='review',error_code=$3,updated_at=clock_timestamp()
        WHERE channel=$1 AND host_key=$2 AND origin<>'test' AND state='waiting'`,[job.channel,env.host,code]);
    }
  }
  async function finish(job,state,code=null,jobId=null){
    let delay=0;
    if(state==='retry'){
      delay=delays[job.attempts-1]??0;
      state=delay?'waiting':'review';
    }else if(state==='sent'||state==='unknown')delay=3;
    await write(async q=>{
      if(state==='review'){
        await lockShop(q,job.channel);
        await invalidate(q,job,code);
      }
      await q(`UPDATE print_jobs SET state=$3,error_code=$4,windows_id=$5,
      updated_at=clock_timestamp(),next_at=clock_timestamp()+$6*interval '1 second'
      WHERE id=$1 AND attempt=$2 AND state='sending'`,[job.id,job.attempt,state,code,jobId,delay]);
    });
  }

  async function claim(candidate,devices){
    return write(async q=>{
      const {channel,id}=candidate;
      await lockShop(q,channel);
      const [j]=await q(`SELECT *,created_at<clock_timestamp()-interval '2 minutes' AS old FROM print_jobs
        WHERE id=$1 AND channel=$2 AND host_key=$3 AND state='waiting' AND next_at<=clock_timestamp()
        FOR UPDATE SKIP LOCKED`,[id,channel,env.host]);
      if(!j)return;
      const config=await configFor(q,channel,env.host);
      let device,rows,rendered;
      try{
        if(j.old || j.simulated===env.hardware || j.origin!=='test' &&
          (!config?.enabled || config.revision!==j.revision || config.id!==j.device_id ||
            config.paper!==j.paper || config.simulated!==j.simulated)){
          throw new OrderError(j.old?'OLD':'CHANGED');
        }
        const bill=j.order_id?await currentBill(q,channel,j.order_id,j.version,{shipping:env.operations,auto:j.origin==='auto'}):null;
        rows=rowsFor(bill,{origin:j.origin,practice:env.practice,paper:j.paper});
        rendered=bill?.version??null;
        if(devices){
          device=validateDevice(devices,j.device_id,j.paper);
          if(device.name!==j.name || device.driver!==j.driver)throw new OrderError('DEVICE');
        }
      }catch(e){
        if(!(e instanceof OrderError))throw e;
        await invalidate(q,j,e.code);
        await q(`UPDATE print_jobs SET state='review',updated_at=clock_timestamp(),error_code=$2 WHERE id=$1`,[id,errorCode(e.code)]);
        return;
      }
      // Chỉ mục duy nhất cũng chặn hai tiến trình cùng nhận một máy.
      const [job]=await q(`UPDATE print_jobs SET state='sending',attempt=$2,attempts=attempts+1,
        updated_at=clock_timestamp(),error_code=NULL,render_version=$3 WHERE id=$1 RETURNING *`,[id,randomUUID(),rendered]);
      return {job,device,rows};
    });
  }

  // Sau crash, chỉ dò theo mã lượt gửi. Việc biến mất khỏi spooler không chứng minh chưa in.
  async function reconcile(channels){
    const [j]=await read(q=>q(`SELECT * FROM print_jobs WHERE host_key=$1 AND channel=ANY($2::text[])
      AND ((state='sending' AND updated_at<clock_timestamp()-interval '75 seconds')
      OR (state IN ('unknown','sent') AND next_at<=clock_timestamp() AND created_at>clock_timestamp()-interval '24 hours'
          AND NOT (origin='test' AND state='sent' AND COALESCE(error_code,'') IN ('DEVICE','DRIVER'))))
      ORDER BY (state='sending') DESC,next_at LIMIT 1`,[env.host,channels]));
    if(!j)return;
    let result;
    try {
      result=await env.adapter.inspect?.({device:{id:j.device_id,name:j.name,driver:j.driver},
        attempt:j.attempt,jobId:j.windows_id});
    }catch{ /* Giữ nguyên trạng thái đã giao, không suy diễn đã ra giấy. */ }
    const accepted=!j.simulated && validId(result?.jobId) && (!j.windows_id||j.windows_id===result.jobId);
    const code=accepted?(result.code?errorCode(result.code):null):j.error_code;
    await write(q=>q(`UPDATE print_jobs SET state=$4,windows_id=$5,error_code=$6,updated_at=clock_timestamp(),
        next_at=clock_timestamp()+$7*interval '1 second' WHERE id=$1 AND state=$2 AND attempt=$3
        AND error_code IS NOT DISTINCT FROM $8`,
      [j.id,j.state,j.attempt,accepted||j.state==='sent'?'sent':'unknown',accepted?result.jobId:j.windows_id,code,
        accepted?20:300,j.error_code]));
  }

  async function tick(channels){
    if(!channels?.length)return false;
    const [candidate]=await read(q=>q(`SELECT id,channel FROM print_jobs j
      WHERE host_key=$1 AND channel=ANY($2::text[]) AND state='waiting' AND next_at<=clock_timestamp()
        AND NOT EXISTS(SELECT 1 FROM print_jobs active WHERE active.device_id=j.device_id AND active.state='sending')
      ORDER BY created_at,id LIMIT 1`,[env.host,channels]));
    if(!candidate){await reconcile(channels);return false;}
    let devices,probeError;
    try {
      const list=await env.discover();
      probeError=list.code;
      if(!probeError)devices=list.devices;
    }catch{probeError='HELPER';}
    let payload;
    try {payload=await claim(candidate,devices);}
    catch(e){if(e.code==='23505')return false;throw e;}
    if(!payload)return true;
    const {device,job,rows}=payload;
    const unavailable=probeError || ({offline:'OFFLINE',paper:'PAPER',error:'DRIVER'})[device?.status];
    if(unavailable){await finish(job,'retry',errorCode(unavailable));return true;}
    let result;
    try{
      result=await env.adapter.send({device,paper:job.paper,attempt:job.attempt,rows});
    }catch{
      result={state:'unknown',code:'UNKNOWN'};
    }
    const jobId=validId(result?.jobId)?result.jobId:null;
    const code=result?.code?errorCode(result.code):null;
    if(!env.hardware && result?.state==='simulated')await finish(job,'simulated');
    else if(env.hardware && jobId && result?.state==='sent')await finish(job,'sent',code,jobId);
    else if(!jobId && ['retry','review'].includes(result?.state))await finish(job,result.state,code??'DRIVER');
    else await finish(job,'unknown',code??'UNKNOWN',jobId);
    return true;
  }

  function wake(){
    if(!timer)return;
    if(running){again=true;return;}
    running=(async()=>{
      try{
        do {
          again=false;
          if(await tick(scope()))again=true;
        }while(timer && again);
      }catch{ /* Sau khi mất kết nối, đọc lại trạng thái đã commit trong lượt kế tiếp. */ }
      finally{running=null;}
    })();
  }
  function start(channels){
    if(timer)return;
    scope=channels;
    timer=setInterval(wake,2500);
    timer.unref();
    wake();
  }
  async function stop(){clearInterval(timer);timer=null;await running;}
  return {tick,wake,start,stop};
}
