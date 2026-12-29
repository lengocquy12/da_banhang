import {randomUUID} from 'node:crypto';
import {check} from '../orders/validation.js';
import {snapshot,rowsFor,clean} from './bill.js';

const messages={
  waiting:'Đang chờ',sending:'Đang gửi',sent:'Đã gửi tới Windows · Chưa xác nhận giấy ra',
  simulated:'Mô phỏng · Chưa gửi máy in',review:'Cần kiểm tra',unknown:'Chưa rõ kết quả · Kiểm tra giấy và hàng đợi trước khi in lại'
};
const notes={
  OFFLINE:'Máy in đang ngoại tuyến',PAPER:'Máy in hết giấy',SPOOLER:'Kiểm tra dịch vụ Print Spooler',
  DEVICE:'Thiếu máy hoặc máy đã thay đổi. Hãy chọn lại và in thử',DRIVER:'Kiểm tra trình điều khiển và khổ cuộn',
  HELPER:'Kiểm tra bộ gửi Windows',BUSY:'Máy in đang bận',TIMEOUT:'Quá thời gian chờ',
  STALE:'Đơn đã thay đổi',CANCELLED:'Đơn đã hủy',STATUS:'Đơn chưa được xác nhận',SLIP:'Thiếu phiếu gốc',
  BILL_REVIEW:'Kiểm tra giữ hàng, hạn giữ và hàng hoàn',OLD:'Phiếu đã chờ quá 2 phút',
  PAUSED:'Đã tạm dừng tự in',CHANGED:'Cấu hình in đã thay đổi',UNKNOWN:'Chưa xác định được tình trạng máy in'
};
export const errorCode=c=>Object.hasOwn(notes,c)?c:'UNKNOWN';
export const query=tx=>async(sql,args=[])=>(await tx.query(sql,args)).rows;
export const lockShop=(q,channel)=>q('SELECT channel FROM draft_shops WHERE channel=$1 FOR UPDATE',[channel]);
export async function configFor(q,channel,host) {
  const [row]=await q(`SELECT j.device_id AS id,j.name,j.driver,j.simulated,j.paper,s.enabled,s.revision
    FROM print_settings s JOIN print_jobs j ON j.id=s.test_id AND s.host_key=j.host_key AND s.channel=j.channel
    WHERE s.channel=$1 AND s.host_key=$2 AND j.origin='test'`,[channel,host]);
  return row??null;
}
export async function enqueue(q,{channel,host,device,paper,revision,origin,requestId,orderId=null,version=null,reason=''}) {
  const [job]=await q(`INSERT INTO print_jobs(id,channel,host_key,request_id,order_id,version,origin,document_kind,
    device_id,name,driver,simulated,paper,revision,reason) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING *`,
    [randomUUID(),channel,host,requestId,orderId,version,origin,origin==='test'?'test':'bill',
      device.id,device.name,device.driver,device.simulated,paper,revision,reason]);
  return job;
}

export async function viewJob(q,j,practice,shipping=false) {
  if(!j)return null;
  const code=j.error_code && errorCode(j.error_code);
  const message=[messages[j.state],code && notes[code]].filter(Boolean).join(' · ');
  const out={id:j.id,requestId:j.request_id,version:j.render_version??j.version,origin:j.origin,state:j.state,attempts:j.attempts,
    at:j.created_at,deviceId:j.device_id,name:j.name,paper:j.paper,simulated:j.simulated,jobId:j.windows_id,code,message};
  if(j.state==='simulated'){
    const bill=j.order_id?await snapshot(q,j.channel,j.order_id,j.render_version??j.version,shipping):null;
    out.rows=rowsFor(bill,{practice,origin:j.origin,paper:j.paper});
  }
  return out;
}

export function deviceList(list,hardware) {
  return list.devices.map(d=>{
    const name=clean(d.name),driver=clean(d.driver);
    const virtual=/\b(pdf|xps|fax|onenote|file|portprompt|print to file)\b/i.test(name+' '+driver);
    return {id:d.id,name,driver,status:d.status,paper:d.paper,simulated:!hardware,
      blocked:!!d.blocked || virtual || (hardware ? !!d.simulated : d.id!=='simulator')};
  });
}
export function validateDevice(devices,id,paper) {
  const d=devices.find(d=>d.id===id);
  check(d && !d.blocked,'DEVICE',notes.DEVICE);
  check((paper===58 || paper===80) && (!d.paper || paper===d.paper),'DRIVER',notes.DRIVER);
  return d;
}
