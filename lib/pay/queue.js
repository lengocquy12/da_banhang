import {randomBytes,randomInt,randomUUID} from 'node:crypto';
import {query} from '../orders/managed-read.js';
import {digest} from '../stock/ledger.js';
import {event,locked,orderFor} from './shared.js';
import {createLink,depositConfig,practice,sameChannel} from './provider.js';
import {eligible,matchesDeposit,valid} from './request.js';
import {vietQR} from './vietqr.js';

const maxIssues=3;
const idOf=row=>[row.channel,row.request_id];
const read=(q,channel,id)=>q('SELECT * FROM pay_qr WHERE channel=$1 AND request_id=$2',[channel,id]);

function alert(q,row,reason,kind='issuance') {
  return event(q,row.channel,{source:row.provider,orderId:row.order_id,amount:Number(row.amount),
    reference:String(row.order_code),reason,fingerprint:digest([kind,row.request_id]),
    detail:{orderCode:Number(row.order_code),issuance:true}});
}

// Một mã đã đưa ra ngoài chỉ được thay thế sau khi có bằng chứng đóng chưa thu.
// Với VietQR, ảnh đã lưu vẫn chuyển được tiền, phải kiểm tra thực tế tại shop.
async function retire(q,row,order) {
  const unclaimed=row.state==='creating' && !row.claimed_at;
  const local=row.provider==='local' && !unclaimed;
  const paid=order.deposit.received>row.snapshot.received;
  if(local && paid && matchesDeposit(row,order,Number(row.amount))) {
    const [receipt]=await q(`SELECT id FROM managed_payments WHERE channel=$1 AND order_id=$2
      AND version=$3 AND direction='in' AND method='bank' AND amount=$4
      AND account_key=managed_transfer_key($5) AND occurred_at >= $6::timestamptz - interval '2 seconds'
      AND occurred_at <= $7::timestamptz`,
      [row.channel,row.order_id,order.version,row.amount,row.account,row.claimed_at,row.expires_at]);
    if(receipt) {
      await q("UPDATE pay_qr SET state='paid' WHERE channel=$1 AND request_id=$2",idOf(row));
      return false;
    }
  }
  // Đã thu đủ bằng tay: giữ nhận dạng mã để còn nối được webhook đúng giao dịch.
  const safe=unclaimed || row.provider==='practice' && !(paid && order.deposit.ready);
  const review=local && eligible(order) && order.deposit.missing>0;
  // Chỉ cảnh báo chặn ghi tay cho đến khi chủ shop đối chiếu. Mã cũ vẫn bị khóa sau đó.
  await q(`UPDATE pay_qr SET state='invalid',cancelled_at=CASE WHEN $3 THEN clock_timestamp() END
    WHERE channel=$1 AND request_id=$2`,[...idOf(row),safe]);
  if(review)await alert(q,row,'Yêu cầu chuyển khoản cũ đã bị ẩn. Kiểm tra báo có và ảnh khách đã lưu trước khi xử lý tiếp.');
  return safe;
}

// Gọi trong cùng giao dịch và khóa shop đã ghi đơn, giữ kho hoặc sửa tiền.
// Bản ghi creating cũng là tác vụ bền vững, không ghi yêu cầu từ đường đọc.
export async function enqueue(q,channel,orderId) {
  const order=await orderFor(q,channel,orderId);
  const {deposit:d,depositPolicy:p}=order;
  if(!d)return null;
  const entries=await q(`SELECT * FROM pay_qr WHERE channel=$1 AND order_id=$2
    ORDER BY sequence_no DESC NULLS LAST,recorded_at DESC`,[channel,orderId]);
  for(const old of entries) {
    if(old.cancelled_at || old.state==='paid')continue;
    if(old.purpose!=='deposit' || old.state==='review' || old.state==='invalid')return null;
    if(valid(old,order))return old.request_id;
    if(!await retire(q,old,order))return null;
  }
  if(!eligible(order) || d.review || d.missing<=0 || !p?.configured || !p.enabled ||
    d.mode!==p.mode || d.account!==p.account)return null;
  const previous=entries.filter(row=>row.purpose==='deposit');
  const attempts=previous.filter(row=>row.stock_version===order.stockVersion && row.snapshot?.received===d.received).length;
  if(attempts>=maxIssues) {
    await alert(q,previous[0],'Đã dừng cấp mã sau nhiều lần thử. Kiểm tra kết nối và đối chiếu đơn trước khi thu.','limit');
    return null;
  }
  const until=Math.min(Date.now()+15*60000,order.holdEnd?new Date(order.holdEnd).getTime():Infinity);
  if(until<Date.now()+1000)return null;
  const expiresAt=new Date(Math.floor(until/1000)*1000).toISOString();
  const requestId=randomUUID(),sequence=(previous[0]?.sequence_no??0)+1;
  const snapshot={fixed:d.fixed,target:d.target,received:d.received,revision:d.revision,
    draftVersion:order.draftVersion,source:order.source,total:order.total,due:order.due,
    bank:p.bank??null,accountNumber:p.accountNumber,holdEnd:order.holdEnd};
  let saved;
  for(let n=0;n<3 && !saved;n++) {
    const code=randomInt(1000000000,99000000000);
    snapshot.description=p.mode==='practice'?'THUC HANH KHONG CHUYEN TIEN':'TSK'+code;
    [saved]=await q(`INSERT INTO pay_qr(channel,request_id,order_id,version,stock_version,amount,provider,order_code,
      account,return_id,state,expires_at,guest_token,purpose,snapshot,sequence_no,next_check_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'creating',$11,$12,'deposit',$13,$14,
        clock_timestamp()+$15::integer * interval '1 second')
      ON CONFLICT(order_code) DO NOTHING RETURNING request_id`,
      [channel,requestId,orderId,order.version,order.stockVersion,d.missing,p.mode,code,p.account,randomUUID(),
        expiresAt,randomBytes(32).toString('base64url'),JSON.stringify(snapshot),sequence,attempts?15*attempts:0]);
  }
  if(!saved)throw new Error('Không tạo được mã yêu cầu duy nhất.');
  const intent={orderId,version:order.version,stockVersion:order.stockVersion,amount:d.missing,sequence,requestId};
  await q(`INSERT INTO pay_actions(channel,request_id,op,fingerprint,answer,actor)
    VALUES($1,$2,'deposit',$3,$4,'Hệ thống')`,
    [channel,requestId,digest([intent,snapshot,p.account,p.mode]),JSON.stringify(intent)]);
  return requestId;
}

async function claim(ctx,id) {
  return locked(ctx,async q=>{
    const [row]=await read(q,ctx.channel,id);
    if(!row || row.purpose!=='deposit' || row.cancelled_at || row.checks>=7)return null;
    if(row.state==='pending' && row.provider!=='payos' && Date.parse(row.expires_at)<=Date.now()) {
      // Mã thử đã hết hạn không thể chuyển tiền. Ảnh local vẫn dùng được ở ngân hàng.
      const order=await orderFor(q,ctx.channel,row.order_id);
      const safe=await retire(q,row,order);
      if(safe && !order.deposit.temporary && !order.deposit.review)await enqueue(q,ctx.channel,row.order_id);
      return {state:'invalid'};
    }
    if(row.state!=='creating' || row.claimed_at &&
      (row.provider==='payos' || Date.parse(row.claimed_at)>Date.now()-20000))return null;
    if(row.link_id || row.qr || row.checkout) {
      await q("UPDATE pay_qr SET state='review' WHERE channel=$1 AND request_id=$2",idOf(row));
      await alert(q,row,'Đã có dấu vết cấp mã. Kiểm tra trước khi thu tiền.');
      return {state:'review'};
    }
    const order=await orderFor(q,ctx.channel,row.order_id);
    if(!valid(row,order)) {
      await retire(q,row,order);
      return {state:'invalid'};
    }
    const cfg=depositConfig(ctx,order.depositPolicy);
    if(!cfg?.issue || !sameChannel(row,cfg) || order.deposit.review) {
      await q(`UPDATE pay_qr SET next_check_at=clock_timestamp()+interval '30 seconds'
        WHERE channel=$1 AND request_id=$2`,idOf(row));
      return null;
    }
    if(cfg.provider!=='payos') {
      const amount=Number(row.amount);
      const qr=cfg.provider==='practice'?'THUC HANH / KHONG CHUYEN TIEN / '+amount+' VND':
        vietQR({...row.snapshot,amount});
      await q(`UPDATE pay_qr SET claimed_at=clock_timestamp(),state='pending',link_id=$3,qr=$4,recipient_tag=$5
        WHERE channel=$1 AND request_id=$2`,[...idOf(row),randomUUID(),qr,cfg.tag??null]);
      return {state:'pending'};
    }
    // Sau khi giành quyền, nếu dừng giữa chừng thì chỉ được tra theo order_code đã lưu.
    await q(`UPDATE pay_qr SET claimed_at=clock_timestamp(),next_check_at=clock_timestamp()+interval '20 seconds',
      recipient_tag=$3 WHERE channel=$1 AND request_id=$2`,[...idOf(row),cfg.tag]);
    return {cfg,request:{orderCode:Number(row.order_code),amount:Number(row.amount),description:row.snapshot.description,
      expiresAt:row.expires_at,returnId:row.return_id}};
  });
}

async function publish(ctx,id,link) {
  return locked(ctx,async q=>{
    const [row]=await read(q,ctx.channel,id);
    if(row.state!=='creating')return row.state;
    const order=await orderFor(q,ctx.channel,row.order_id);
    const cfg=depositConfig(ctx,order.depositPolicy);
    const state=!link?'review':valid(row,order) && !order.deposit.review &&
      cfg?.issue && sameChannel(row,cfg)?'pending':'invalid';
    const snapshot={...row.snapshot};
    if(link) {
      snapshot.bank=link.bin;
      snapshot.description=link.description;
      if(typeof link.accountName==='string')snapshot.accountName=link.accountName.slice(0,100);
    }
    await q(`UPDATE pay_qr SET state=$3,link_id=$4,checkout=$5,qr=$6,snapshot=$7
      WHERE channel=$1 AND request_id=$2`,[...idOf(row),state,link?.paymentLinkId??null,
      link?.checkoutUrl??null,link?.qrCode??null,JSON.stringify(snapshot)]);
    if(!link)await alert(q,row,'Chưa rõ kết quả tạo mã. Hệ thống sẽ tra mã cũ trên payOS trước khi cấp lại.');
    return state;
  });
}

// Một lần lấy việc có giới hạn. Không gọi mạng trong giao dịch hoặc khi nạp module.
export async function processQueue(ctx) {
  const out={processed:0,issued:0};
  if(ctx.role!=='owner' || !practice(ctx) && !(ctx.db.target==='live' && ctx.practice===false && !ctx.acceptance))return out;
  const pending=await ctx.db.transaction(tx=>query(tx)(`SELECT request_id FROM pay_qr
    WHERE channel=$1 AND purpose='deposit' AND provider=ANY($2::text[])
      AND cancelled_at IS NULL AND checks<7 AND (
        state='creating' AND next_check_at<=clock_timestamp() AND (claimed_at IS NULL OR
          provider<>'payos' AND claimed_at<=clock_timestamp()-interval '20 seconds')
        OR state='pending' AND provider<>'payos' AND expires_at<=clock_timestamp()
      ) ORDER BY next_check_at LIMIT 12`,[ctx.channel,practice(ctx)?['practice']:['local','payos']]),true);
  for(const {request_id:id} of pending) {
    const job=await claim(ctx,id);
    if(!job)continue;
    const state=job.state??await publish(ctx,id,await createLink(ctx,job.cfg,job.request));
    out.processed++;
    if(state==='pending')out.issued++;
    ctx.onOrder?.();
  }
  return out;
}
