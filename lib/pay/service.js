import {check} from '../orders/validation.js';
import {query} from '../orders/managed-read.js';
import {once,orderRows} from './shared.js';
import {shipment,manual,settle,resolve,codAudit} from './cod.js';
import {issue,provider,qrInfo,readQR,simulate} from './qr.js';
import {reconcile} from './reconcile.js';
import {paymentStatus} from './provider.js';

export {installWebhook} from './qr.js';
export {guestPayment,paymentForOrder} from './guest.js';
export {paymentStatus} from './provider.js';
export {syncPayments} from './reconcile.js';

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
  return {orders:orders.map(({customer,draftVersion,...safe})=>safe),batches,reviews,
    provider:provider(ctx),payment:paymentStatus(ctx),requests:qrRows.map(row=>qrInfo(row,byId.get(row.order_id),ctx))};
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
  const {answer}=await once(ctx,op,data,(q,tx)=>{
    if(op==='shipment')return shipment(ctx,q,data);
    if(op==='manual')return manual(ctx,q,tx,data);
    if(op==='settle' || op==='flag')return settle(ctx,q,data,op,tx);
    if(op==='resolve')return resolve(ctx,q,data);
    check(false,'OP','Thao tác thanh toán không hợp lệ.');
  });
  return answer;
}
