import {randomInt,randomUUID} from 'node:crypto';
import {query} from '../orders/managed-read.js';
import {check,integer} from '../orders/validation.js';
import {digest,uuid} from '../stock/ledger.js';
import {stockLock} from '../stock/index.js';
import {finance} from '../finance/service.js';
import {web,checkout} from '../web/service.js';
import {pay} from '../pay/service.js';
import {context,within} from './context.js';
import {resolveOrder} from './orders.js';

const now=()=>new Date().toISOString();
const action=(op,data)=>({op,data,id:randomUUID()});
const request=ctx=>({...ctx,requestId:randomUUID()});
const sample=[
  ['A01','Bộ Gấu','Hồng','90',120000,'Đồ bộ',10,12],
  ['A01','Bộ Gấu','Hồng','100',120000,'Đồ bộ',12,15],
  ['N01','Nón mây','Kem','',75000,'Phụ kiện',8,15],
  ['Y01','Yếm Vịt con','Vàng','90',95000,'Đồ liền',9,12],
  ['V01','Váy Cúc họa mi','Trắng','100',145000,'Váy',12,15],
  ['A02','Bộ Sọc thủy thủ','Xanh','100',135000,'Đồ bộ',13,16],
  ['T01','Túi Cáo nhỏ','Cam','',85000,'Phụ kiện',10,20],
  ['V02','Váy Dâu sữa','Hồng','90',150000,'Váy',10,12],
  ['A03','Bộ Cỏ non','Xanh lá','110',140000,'Đồ bộ',16,19],
  ['A03','Bộ Cỏ non','Kem','100',140000,'Đồ bộ',12,15]
].map(([code,name,color,size,price,category,min,max],i)=>({
  sku:i<2?'A01-H-'+size:code+(size?'-'+size:''),code,name,color,size,price,category,min,max
}));
const expected=[
  [10000000,0,0,10000000,0],[4000000,6000000,0,10000000,0],[4000000,5880000,240000,10120000,120000],
  [4220000,5880000,0,10100000,100000],[4220000,5880000,0,10100000,100000],[4200000,5880000,0,10080000,100000]
];
export const opening={version:0,initialCapital:10000000,cash:10000000,bank:0,contributed:0,withdrawn:0,
  otherReceivables:0,otherPayables:0,otherAssets:0,cod:{},advances:{},supplierDebt:{},customerDebt:{}};

export async function startRun(ctx,kind='capital') {
  check(ctx.practice && ['practice','test'].includes(ctx.db.target) && ctx.role==='owner' && uuid(ctx.requestId) &&
    ['capital','showcase','empty'].includes(kind),'DENIED','Chỉ tạo phiên từ bản thực hành.');
  const run=await ctx.db.transaction(async tx=>{
    const q=query(tx);
    await stockLock(q,ctx.channel);
    const [old]=await q('SELECT room_id,label,fingerprint FROM shop_runs WHERE request_id=$1',[ctx.requestId]);
    if(old) {
      check(old.fingerprint===digest(kind),'KEY_CONFLICT','Lượt thử này đã tạo với lựa chọn khác.');
      return {roomId:old.room_id};
    }
    const roomId=String(Date.now())+randomInt(100,1000),channel='tap_'+roomId;
    const inner=within(ctx,tx,channel),room={channel,roomId};
    await inner.store.open(room);
    await q('INSERT INTO stock_trials(room_id,channel) VALUES($1,$2)',[roomId,channel]);
    await q('INSERT INTO shop_runs(channel,room_id,request_id,label,fingerprint) VALUES($1,$2,$3,$4,$5)',
      [channel,roomId,ctx.requestId,kind,digest(kind)]);
    if(kind!=='empty') {
      const variants=kind==='capital'?sample.slice(0,1):sample;
      for(const {code,name,color,size,price,sku} of variants)
        await inner.store.write(room,action('catalog',{code,name,color,size,price,sku,active:true,aliases:[]}));
      const products=[...Map.groupBy(variants,v=>v.code)].map(([code,rows])=>({
        code,category:rows[0].category,description:rows[0].name+' · Mẫu minh họa dùng để thử chọn màu và size.',
        chart:rows.map(v=>(v.size?'Size '+v.size:'Một cỡ')+' · '+v.min+'–'+v.max+' kg').join('\n'),
        variants:rows.map(({sku,min,max,price})=>({sku,enabled:true,min,max,price}))
      }));
      await web(request(inner),'save',{version:0,name:'Mây Nhỏ',enabled:true,products});
    }
    return {roomId};
  });
  ctx.register?.(run.roomId,'tap_'+run.roomId);
  return run;
}

export async function prepareSimulator(ctx) {
  check(ctx.practice && ['test','practice'].includes(ctx.db.target) ||
    ctx.acceptance && ctx.db.target==='acceptance');
  const {channel,store:{printing}}=ctx;
  const current=()=>printing.request({channel},{op:'printer'});
  const mode=await current();
  check(!mode.hardware && mode.practice,'DEVICE','Chỉ hỗ trợ máy mô phỏng.');
  if(mode.config)return;
  const target={deviceId:'simulator',paper:80};
  const result=await printing.request({channel},{op:'printerTest',action:{...target,id:randomUUID()}});
  for(let i=0;i<20;i++) {
    await printing.tick([channel]);
    const {test}=await current();
    if(test?.id===result.id && test.state==='simulated') {
      check(test.rows.some(r=>r.text.includes('IN THỬ')));
      return printing.request({channel},{op:'printerSave',action:{...target,testId:test.id,revision:0,enabled:true,verified:true}});
    }
    await new Promise(done=>setTimeout(done,50));
  }
  check(false,'DEVICE','Chờ tờ thử mô phỏng. Xem lịch sử máy in.');
}

const buyer={recipient:'Mẹ Bông',phone:'0900000011',address:'Địa chỉ thực hành tại Đà Nẵng',note:'Đơn mẫu'};
export async function orderAction(ctx,id,op,data) {
  const o=await ctx.db.transaction(tx=>resolveOrder(query(tx),ctx.channel,id),true);
  return ctx.store.manage({channel:ctx.channel,roomId:o.roomId},{...action(op,data),customer:o.customer,
    version:o.version,draftVersion:o.draftVersion});
}
export async function dispatch(ctx,id,options) {
  const o=await ctx.db.transaction(tx=>resolveOrder(query(tx),ctx.channel,id),true);
  return ctx.store.stockWrite(ctx.channel,action('delivery',{orderId:id,orderVersion:o.version,version:o.stock.version,...options}));
}
// Gửi đúng phiên bản đã xác nhận trước khi chuyển sang soạn hàng.
// web_requests là mốc tiếp tục sau khi mất phản hồi. Không giữ giao dịch khi gửi bill.
async function beforeDelivery(ctx) {
  const {db,channel,store}=ctx;
  const [run]=await db.transaction(tx=>query(tx)(`SELECT request_id FROM shop_runs r
    WHERE r.channel=$1 AND (SELECT max(step) FROM shop_steps WHERE channel=$1)=2`,[channel]),true);
  if(!run)return;
  await prepareSimulator(ctx);
  const id=await db.transaction(async tx=>{
    const inner=within(ctx,tx),q=query(tx);
    await stockLock(q,channel);
    const {orderId}=await checkout(inner,'web',{requestId:run.request_id,contact:buyer,
      lines:[{sku:'A01-H-90',quantity:2,price:120000}]});
    const order=await resolveOrder(q,channel,orderId);
    if(order.status==='draft')await orderAction(inner,orderId,'confirm',{verified:true});
    return orderId;
  });
  for(let attempt=0;attempt<35;attempt++) {
    await store.printing.tick([channel]);
    const [job]=await db.transaction(tx=>query(tx)(
      "SELECT state FROM print_jobs WHERE channel=$1 AND order_id=$2 AND origin='auto'",[channel,id]),true);
    if(!job || job.state==='simulated')return;
    if(!['waiting','sending'].includes(job.state))break;
    await new Promise(done=>setTimeout(done,60));
  }
  check(false,'PRINT','Chưa xác nhận được bill mô phỏng. Kiểm tra lịch sử in của đơn.');
}
async function deliver(ctx) {
  const [order]=await ctx.db.transaction(tx=>query(tx)(`SELECT w.answer FROM web_requests w
    JOIN shop_runs r USING(channel,request_id) WHERE w.channel=$1 AND w.source='web'`,[ctx.channel]));
  check(order,'STEP','Chưa có đơn web ở bước trước. Chạy lại bước giao hàng.');
  const {orderId:id,code}=order.answer;
  for(const stage of ['packing','ready'])await orderAction(ctx,id,'stage',{stage});
  await pay(request(ctx),'shipment',{orderId:id,carrier:'Hãng thực hành',tracking:'VC-01',amount:240000});
  await dispatch(ctx,id,{action:'ship',source:'VC-01'});
  await dispatch(ctx,id,{action:'deliver',source:'GIAO-01'});
  return {orderId:id,code};
}
async function processStep(ctx,step,kind,previous) {
  const {store,channel}=ctx,stock=(op,d)=>store.stockWrite(channel,action(op,d));
  if(step===1) {
    const {stamp,version,catalog}=await store.stockView(channel);
    await stock('open',{stamp,version,startedAt:new Date(Date.now()-60000).toISOString(),minutes:null,
      lines:catalog.map(v=>({sku:v.sku,good:0,cost:60000})),orders:[],external:[],debts:[]});
    await finance(request(ctx),'open',opening);
  } else if(step===2) {
    await stock('supplier',{code:'XUONG',name:'Xưởng may mẫu',version:0,active:true});
    const variants=kind==='showcase'?sample:sample.slice(0,1),qty=100/variants.length;
    const receipt=await stock('receipt',{id:randomUUID(),version:0,supplier:'XUONG',external:'NHAP-01',
      account:'cash',payable:6000000,paid:6000000,inboundPaid:0,fee:0,occurredAt:now(),
      lines:variants.map(({sku})=>({sku,good:qty,received:qty,pending:0,bad:0,price:60000}))});
    return {receipt:receipt.receiptNumber};
  } else if(step===3)return deliver(ctx);
  else if(step===4||step===5) {
    const {orderId,code}=previous;
    const occurredAt=previous.occurredAt??now();
    const receipt=await pay(request(ctx),'settle',{reference:'DS-01',account:'Ngân hàng',occurredAt,
      net:220000,items:[{orderId,amount:240000,fee:20000}]});
    return {orderId,code,occurredAt,replayed:!!receipt.replayed};
  } else {
    const {version}=await finance(ctx,'snapshot');
    await finance(request(ctx),'entry',{version,type:'withdraw',account:'cash',amount:20000,reference:'RUT-01',
      party:'Chủ shop',note:'Rút từ tiền mặt trong bài thực hành'});
  }
  return {};
}

export async function demo(ctx,op,data={}) {
  check(ctx.practice && ['practice','test'].includes(ctx.db.target) && ctx.role==='owner','DENIED','Chỉ dành cho chủ shop thực hành.');
  if(op==='new')return startRun(ctx,data.kind);
  if(op==='sample') {
    const sample=await startRun(ctx,'showcase');
    const shop='tap_'+sample.roomId;
    const owner=()=>context(ctx.db,shop,{role:ctx.role,actor:ctx.actor,store:ctx.store});
    for(let step=1;step<=3;step++)await demo(owner(),'step',{step});
    await checkout(owner(),'zalo',{requestId:ctx.requestId,
      contact:{...buyer,recipient:'Mẹ Na',phone:'0900000022',note:'Đang chờ shop chốt'},
      lines:[{sku:'A01-H-100',quantity:1,price:120000},{sku:'N01',quantity:1,price:75000}]});
    return sample;
  }
  const {channel,requestId}=ctx;
  if(op==='history')return ctx.db.transaction(async tx=>{
    const q=query(tx);
    const runs=await q('SELECT room_id AS "roomId",channel,label,created_at AS at FROM shop_runs ORDER BY created_at DESC');
    const steps=await q('SELECT answer FROM shop_steps WHERE channel=$1 ORDER BY step',[channel]);
    return {runs,steps:steps.map(r=>r.answer),expected};
  },true);
  check(op==='step' && uuid(requestId));
  const step=integer(data.step,6);
  if(step===3)await beforeDelivery(ctx);
  const answer=await ctx.db.transaction(async tx=>{
    const q=query(tx);
    await stockLock(q,channel);
    const [run]=await q('SELECT label FROM shop_runs WHERE channel=$1',[channel]);
    check(run && run.label!=='empty','RUN','Tạo một vòng thực hành trước.');
    const done=await q('SELECT answer,request_id FROM shop_steps WHERE channel=$1 ORDER BY step',[channel]);
    check(!done.some(({answer,request_id})=>request_id===requestId && answer.step!==step),'KEY_CONFLICT','Mã đã dùng cho bước khác.');
    if(done[step-1])return done[step-1].answer;
    check(step===done.length+1,'STEP','Hãy chạy các bước theo thứ tự.');
    const inner=within(ctx,tx);
    const info=await processStep(inner,step,run.label,done.at(-1)?.answer);
    const {totals}=await finance(inner,'snapshot');
    const actual=['money','inventory','cod','netAssets','accumulatedProfit'].map(k=>totals[k]===null?null:String(totals[k]));
    const answer={step,...info,actual,match:actual.every((n,i)=>String(expected[step-1][i])===n)};
    await q('INSERT INTO shop_steps(channel,step,request_id,answer) VALUES($1,$2,$3,$4)',[channel,step,requestId,JSON.stringify(answer)]);
    return answer;
  });
  ctx.store.printing.wake();
  return answer;
}
