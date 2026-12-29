import {createHash} from 'node:crypto';
import {hostname} from 'node:os';
import {check,text} from '../orders/validation.js';
import {uuid} from '../stock/ledger.js';
import {currentBill,clean} from './bill.js';
import {configFor,deviceList,enqueue,lockShop,query,validateDevice,viewJob} from './jobs.js';
import {createSimulator} from './simulator.js';
import {printWorker} from './worker.js';

const actions={
  printerTest:['id','deviceId','paper'],printerSave:['deviceId','paper','verified','testId','enabled','revision'],
  printerPause:['revision'],reprint:['id','revision','reason','checked']
};
export const printerOps=new Set(['printers','printer','prints',...Object.keys(actions)]);
const allowed=(data,fields)=>data && typeof data==='object' && !Array.isArray(data) &&
  Object.keys(data).every(k=>fields.includes(k));

async function locate(q,{channel,roomId},customer){
  const [order]=await q(`SELECT m.id FROM managed_orders m JOIN draft_rooms r USING(scope,channel)
    WHERE m.channel=$1 AND r.room_id=$2 AND m.customer=$3`,[channel,roomId,customer]);
  check(order,'ROOM','Không tìm thấy đơn trong phiên này.');
  return order.id;
}
async function throttle(q,channel,origin,orderId,deviceId){
  const [limit]=await q(`SELECT count(*)::int AS n, bool_or(created_at>clock_timestamp()-interval '3 seconds' AND
      (order_id=$3 OR (origin='test' AND device_id=$4))) AS rapid
    FROM print_jobs WHERE origin=$2 AND created_at>clock_timestamp()-interval '1 minute'
      AND (channel=$1 OR (origin='test' AND device_id=$4 AND NOT simulated))`,[channel,origin,orderId,deviceId]);
  check(!limit.rapid && limit.n<(origin==='test'?5:12),'RATE','Vừa có yêu cầu in. Hãy xem lại trạng thái trước khi gửi thêm.');
}
async function previous(q,env,channel,orderId,r){
  const origin=r.op==='reprint'?'reprint':'test';
  const a=r.action;
  check(uuid(a.id));
  const [old]=await q('SELECT * FROM print_jobs WHERE channel=$1 AND origin=$2 AND request_id=$3',[channel,origin,a.id]);
  if(!old)return;
  check(old.host_key===env.host && (orderId?
    old.order_id===orderId && old.version===r.version && old.reason===clean(a.reason) && a.checked===true && old.revision===a.revision:
    old.device_id===a.deviceId && old.paper===a.paper),'KEY_CONFLICT','Mã thao tác in đã dùng với nội dung khác.');
  return viewJob(q,old,env.practice,env.operations);
}

export function printService(db,{printer,hardware=false,host=hostname(),operations=false}={}){
  // Cờ bật phần cứng chỉ do tiến trình Node cấp. Schema test không có đường tới máy in thật.
  const practice=db.target!=='live';
  check(!hardware || (printer && ['practice','live'].includes(db.target)),'DEVICE','Không cho in thật trong kiểm thử.');
  // Cấu hình bill có địa chỉ cần được xác nhận một lần, tách khỏi bill cũ.
  const hostKey=createHash('sha256').update(JSON.stringify([host,db.target??'test',hardware,...(operations?['shipping']:[])])).digest('hex');
  let pending;
  const env={practice,hardware,operations,host:hostKey,adapter:printer??createSimulator({record:false}),
    async discover(){
      // Dùng cùng kết quả khi các tab hỏi đồng thời, không giữ cache qua lần kiểm tra sau.
      pending??=env.adapter.list().finally(()=>{pending=null;});
      const list=await pending;
      if(operations && !practice && !hardware)return {devices:[],message:'Chưa bật máy in tại máy bán hàng. Kiểm tra máy và chọn lại trước khi bật tự in.'};
      return {devices:deviceList(list,hardware),message:list.message??'',code:list.code};
    }};
  const worker=printWorker(db,env);
  const read=fn=>db.transaction(tx=>fn(query(tx)),true);
  async function confirmed(q,channel,orderId,version,requestId,expected){
    const config=await configFor(q,channel,hostKey);
    check(expected===undefined || expected===(config?.revision??0),'PRINTER_CHANGED','Chế độ in đã đổi. Kiểm tra lại trước khi xác nhận.');
    if(!config?.enabled)return;
    await enqueue(q,{channel,host:hostKey,orderId,version,origin:'auto',requestId,
      device:config,paper:config.paper,revision:config.revision});
  }

  async function status(q,channel,orderId){
    const config=await configFor(q,channel,hostKey);
    const [job]=orderId?await q(`SELECT p.state,p.error_code AS error,coalesce(p.render_version,p.version) AS version,p.origin,
      p.state IN ('sending','sent','simulated','unknown') AND EXISTS(
        SELECT 1 FROM managed_slips s JOIN managed_orders m ON m.id=s.order_id
        JOIN managed_journal j ON j.order_id=m.id AND j.version=m.version
        WHERE m.channel=p.channel AND s.order_id=p.order_id AND s.version=coalesce(p.render_version,p.version)
          AND (s.snapshot->>'net' IS DISTINCT FROM j.answer->>'net' OR s.snapshot->>'due' IS DISTINCT FROM j.answer->>'due')
      ) AS "moneyChanged" FROM print_jobs p
      WHERE p.channel=$1 AND p.host_key=$2 AND p.order_id=$3 ORDER BY p.created_at DESC LIMIT 1`,[channel,hostKey,orderId]):[];
    return {enabled:!!config?.enabled,revision:config?.revision??0,simulated:!hardware,job};
  }

  async function request(context,r,valid=()=>true){
    const {channel}=context;
    const {op,customer,version,action:a}=r;
    const orderOp=op==='prints'||op==='reprint';
    const write=Object.hasOwn(actions,op);
    const verify=()=>check(valid(),'SESSION','Quyền quản lý đã thay đổi.');
    verify();
    check(printerOps.has(op) && allowed(r,['op','token',...(write?['action']:[]),...(orderOp?['roomId','customer']:[]),
      ...(op==='reprint'?['version']:[])]) && (!write || allowed(a,actions[op])),'INVALID','Kiểm tra lại thao tác máy in.');
    if(orderOp)check(typeof customer==='string' && customer && typeof context.roomId==='string','ROOM','Thiếu phiên hoặc khách.');
    if(!write){
      const list=op==='printers'?await env.discover():{};
      verify();
      return read(async q=>{
        const config=await configFor(q,channel,hostKey);
        const data={config,practice,hardware,operations};
        if(orderOp){
          const id=await locate(q,context,customer);
          const all=await q(`SELECT * FROM print_jobs WHERE channel=$1 AND host_key=$2 AND order_id=$3
            ORDER BY created_at DESC LIMIT 12`,[channel,hostKey,id]);
          const jobs=[];
          for(const j of all)jobs.push(await viewJob(q,j,practice,operations));
          return {...data,jobs};
        }
        const [test]=await q(`SELECT * FROM print_jobs WHERE channel=$1 AND host_key=$2 AND origin='test'
            ORDER BY created_at DESC LIMIT 1`,[channel,hostKey]);
        return {...data,...list,test:await viewJob(q,test,practice)};
      });
    }

    const testing=op==='printerTest',saving=op==='printerSave',again=op==='reprint';
    if(testing || saving)check(typeof a.deviceId==='string' && a.deviceId.length<=128 && [58,80].includes(a.paper));
    if(testing || again)check(uuid(a.id));
    if(again)check(a.checked===true && typeof a.reason==='string' && text(a.reason,160,true) && clean(a.reason),
      'REASON','Kiểm tra giấy và hàng đợi, nhập lý do in lại.');
    // Không chạy tiến trình hệ điều hành bên trong giao dịch.
    const devices=testing || saving?(await env.discover()).devices:null;
    verify();
    const result=await db.transaction(async tx=>{
      const q=query(tx);
      if(testing)await q('INSERT INTO draft_shops VALUES($1) ON CONFLICT DO NOTHING',[channel]);
      await lockShop(q,channel);
      verify();
      const orderId=again?await locate(q,context,customer):null;
      if(testing || again){
        const prior=await previous(q,env,channel,orderId,r);
        if(prior)return prior;
      }
      const config=await configFor(q,channel,hostKey);
      const revision=config?.revision??0;
      if(!testing)check(a.revision===revision,'STALE','Cấu hình đã thay đổi. Mở lại máy in để đối chiếu.');
      const device=devices?validateDevice(devices,a.deviceId,a.paper):config;
      let answer;
      if(again || testing){
        if(again){
          check(config?.enabled,'PAUSED','Cần thiết lập và bật máy in trước khi in lại.');
          await currentBill(q,channel,orderId,version,{shipping:operations});
        }
        const origin=again?'reprint':'test';
        await throttle(q,channel,origin,orderId,device.id);
        const [busy]=await q(`SELECT 1 FROM print_jobs WHERE channel=$1 AND state IN ('waiting','sending')
          AND (order_id=$2 OR ($2 IS NULL AND origin='test' AND host_key=$3)) LIMIT 1`,[channel,orderId,hostKey]);
        check(!busy,'BUSY','Đang có yêu cầu in. Hãy chờ kết quả.');
        const job=await enqueue(q,{channel,host:hostKey,device,paper:device.paper??a.paper,revision,origin,requestId:a.id,
          orderId,version:again?version:null,reason:again?clean(a.reason):''});
        answer=await viewJob(q,job,practice,operations);
      }else{
        if(saving){
          const [test]=await q(`SELECT * FROM print_jobs WHERE channel=$1 AND host_key=$2 AND origin='test'
              ORDER BY created_at DESC LIMIT 1`,[channel,hostKey]);
          check(a.enabled===true && a.verified===true && test && test.id===a.testId &&
            test.state===(hardware?'sent':'simulated') && !test.error_code && test.paper===a.paper &&
            test.device_id===device.id && test.driver===device.driver && test.name===device.name &&
            device.status!=='offline' && device.status!=='paper' && device.status!=='error',
            'VERIFY','Chọn đúng máy, in thử và xác nhận kết quả trước khi bật.');
          await q(`INSERT INTO print_settings(channel,host_key,test_id,revision,enabled) VALUES($1,$2,$3,1,true)
            ON CONFLICT(channel,host_key) DO UPDATE SET test_id=$3,revision=print_settings.revision+1,
              enabled=true,updated_at=clock_timestamp()`,[channel,hostKey,test.id]);
        }else{
          check(config);
          await q(`UPDATE print_settings SET enabled=false,revision=revision+1,updated_at=clock_timestamp()
            WHERE channel=$1 AND host_key=$2`,[channel,hostKey]);
        }
        await q(`UPDATE print_jobs SET state='review',error_code=$3,updated_at=clock_timestamp()
            WHERE channel=$1 AND host_key=$2 AND state='waiting' AND origin<>'test'`,
          [channel,hostKey,saving?'CHANGED':'PAUSED']);
        answer=await configFor(q,channel,hostKey);
      }
      verify();
      return answer;
    });
    if(again||testing)worker.wake();
    return result;
  }
  return {request,confirmed,status,...worker,
    useSimulator(simulator){check(!hardware);env.adapter=simulator;}
  };
}
