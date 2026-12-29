import {check} from '../orders/validation.js';
import {query} from '../orders/managed-read.js';
import {once,orderRows} from './shared.js';
import {shipment,manual,settle,resolve,codAudit} from './cod.js';
import {issue,qrInfo,readQR,simulate} from './qr.js';
import {reconcile} from './reconcile.js';
import {paymentStatus,depositConfig} from './provider.js';
import {readPolicy} from './deposit.js';

export {installWebhook} from './qr.js';
export {guestPayment,paymentForOrder} from './guest.js';
export {paymentStatus} from './provider.js';
export {syncPayments} from './reconcile.js';
export {processQueue} from './queue.js';

async function snapshot(ctx,q) {
  const args=[ctx.channel],orders=await orderRows(q,ctx.channel);
  const batches=await q(`SELECT s.request_id AS id,s.reference,s.account,s.occurred_at AS "occurredAt",s.net,
      s.recorded_at AS "recordedAt",s.actor,
      jsonb_agg(jsonb_build_object('orderId',a.order_id,'amount',a.amount,'fee',a.fee) ORDER BY a.order_id) AS items
    FROM pay_settlements s JOIN pay_allocations a USING(channel,request_id)
    WHERE s.channel=$1 GROUP BY s.channel,s.request_id ORDER BY s.occurred_at DESC,s.recorded_at DESC`,args);
  const reviews=await q(`SELECT request_id AS id,source,reference,order_id AS "orderId",amount,reason,state,recorded_at AS at,
      detail,decision,actor,resolved_at AS "resolvedAt" FROM pay_events
      WHERE channel=$1 AND state IN ('review','resolved') ORDER BY recorded_at DESC`,args);
  const qrRows=await q('SELECT * FROM pay_qr WHERE channel=$1 ORDER BY recorded_at DESC',args);
  const byId=new Map(orders.map(o=>[o.orderId,o]));
  const policy=await readPolicy(q,ctx.channel),cfg=depositConfig(ctx,policy);
  const payment=cfg?.provider==='local'?{provider:'local',issuing:cfg.issue,receiving:false,
    reason:cfg.issue?'Chủ shop cần kiểm tra báo có trước khi ghi cọc.':'Đã tạm dừng cấp mã.'}:paymentStatus(ctx);
  if(policy.configured && !cfg?.issue) {
    payment.issuing=false;
    payment.reason=policy.enabled?'Kiểm tra kênh nhận cọc của shop.':'Đã tạm dừng cấp mã.';
  }
  return {orders:orders.map(({customer,draftVersion,hasDeposit,moneyVersion,fullyHeld,hasRefund,...safe})=>safe),batches,reviews,
    provider:payment.provider,payment,requests:qrRows.map(row=>qrInfo(row,byId.get(row.order_id),ctx))};
}

export async function pay(ctx,op,data={}) {
  check(ctx.role==='owner' && ctx.channel,'DENIED','Chỉ chủ shop được xem và ghi thanh toán.');
  check(data && typeof data==='object' && !Array.isArray(data));
  if(op==='snapshot')return ctx.db.transaction(tx=>snapshot(ctx,query(tx)),true);
  if(op==='preview')return ctx.db.transaction(tx=>settle(ctx,query(tx),data,op),true);
  if(op==='codAudit')return ctx.db.transaction(tx=>codAudit(ctx,query(tx)),true);
  if(op==='qr')return issue(ctx,data);
  if(op==='qrView')return readQR(ctx,data);
  if(op==='reconcile')return reconcile(ctx,data);
  if(op==='simulate')return simulate(ctx,data);
  const {answer}=await once(ctx,op,data,async(q,tx)=>{
    if(op==='shipment')return shipment(ctx,q,data);
    if(op==='manual')return manual(ctx,q,tx,data);
    if(op==='settle' || op==='flag')return settle(ctx,q,data,op,tx);
    if(op==='resolve') {
      const result=await resolve(ctx,q,data);
      // Quyết định của chủ shop không xác nhận có tiền hay đóng mã tại ngân hàng.
      // Mã đã bị cảnh báo vẫn bị ẩn. Sau đối chiếu, cho phép ghi biên nhận thực.
      await q(`UPDATE pay_qr r SET state='invalid' FROM pay_events e
        WHERE e.channel=$1 AND e.request_id=$2 AND r.channel=e.channel AND r.order_id=e.order_id
          AND r.purpose='deposit' AND r.provider=e.source AND r.state IN ('review','pending')
          AND (r.request_id::text=e.detail->>'requestId' OR r.order_code::text=e.detail->>'orderCode')`,
        [ctx.channel,data.eventId]);
      return result;
    }
    check(false,'OP','Thao tác thanh toán không hợp lệ.');
  });
  return answer;
}
