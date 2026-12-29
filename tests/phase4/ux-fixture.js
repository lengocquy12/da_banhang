import {randomUUID as uid} from 'node:crypto';
import {testDatabase} from '../engine.js';
import {createStore,postgresDatabase} from '../../lib/orders/database.js';
import {context} from '../../lib/phase3/context.js';
import {orders} from '../../lib/phase3/orders.js';
import {opening} from '../../lib/phase3/demo.js';
import {web,checkout} from '../../lib/web/service.js';
import {pay} from '../../lib/pay/service.js';
import {processQueue} from '../../lib/pay/queue.js';
import {finance} from '../../lib/finance/service.js';
import {createSimulator} from '../../lib/print/simulator.js';

export const contact={recipient:'Mẹ Bông',phone:'0900000823',address:'Địa chỉ mẫu tại shop',note:''};
export const lines=[{sku:'A01-H-90',quantity:2,price:120000}];
export const act=(op,data)=>({op,data,id:uid()});
export const sample=(overrides={})=>({requestId:uid(),contact,lines,policyRevision:1,...overrides});
export async function fixture(t,{quantity=10,off=false,policy=true,acceptance=false,paper=58,qa=null}={}) {
  const pg=process.env.ORDER_PG_TEST==='1',channel='ux_'+uid().slice(0,8),room={channel,roomId:'41001'};
  const original=qa??(pg?postgresDatabase('test'):await testDatabase());
  if(qa) {
    const info=await qa.check();
    if(info.schema!=='shop_acceptance'||info.database_name!=='da_banhang_phase4_qa_acceptance')
      throw Error('Sai đích phục hồi QA');
  } else if(pg && (await original.check()).schema!=='shop_tests')throw Error('Sai schema kiểm thử');
  const db=acceptance?{target:'acceptance',transaction:original.transaction.bind(original)}:original;
  const printer=createSimulator(),store=createStore(db,{operations:true,printer});
  t.after(async()=>{await store.printing.stop();if(!qa)await original.close();});
  const ctx=(role='owner')=>context(db,channel,{store,role,actor:role,shopUrl:'http://localhost:3123/shop/'});
  const sql=(s,args=[])=>db.transaction(async tx=>(await tx.query(s,[channel,...args])).rows);
  const items=[
    ['A01','Bộ Gấu','A01-H-90','Hồng','90',120000],['A01','Bộ Gấu','A01-H-100','Hồng','100',120000],
    ['N01','Nón Mây','N01','Kem','',35000],['B01','Bộ Sọc','B01','Xanh','90',60000]
  ];
  for(const [code,name,sku,color,size,price] of items)
    await store.write(room,act('catalog',{code,name,sku,color,size,price,active:true,aliases:[]}));
  const {stamp,version}=await store.stockView(channel);
  await store.stockWrite(channel,act('open',{stamp,version,minutes:null,startedAt:new Date(Date.now()-60000).toISOString(),
    orders:[],external:[],debts:[],lines:items.map(([,,sku])=>({sku,good:quantity,cost:60000}))}));
  const base={...opening,cash:10000000-quantity*240000};
  const preview=await finance(ctx(),'preview',base);
  await finance(ctx(),'open',{...base,stamp:preview.stamp,verified:true});
  const publish=(version=0,enabled=true,price=null)=>web(ctx(),'save',{name:'Tiem Sua Kid',version,enabled,
    products:[...Map.groupBy(items,x=>x[0])].map(([code,group])=>({code,variants:group.map(([,,sku])=>({sku,enabled:true,price}))}))});
  await publish();
  if(!off){
    const target={deviceId:'simulator',paper};
    const {id}=await store.printing.request({channel},{op:'printerTest',action:{...target,id:uid()}});
    await store.printing.tick([channel]);
    await store.printing.request({channel},{op:'printerSave',action:{...target,testId:id,enabled:true,verified:true,revision:0}});
  }
  const save=(amount=50000,revision=0,enabled=true)=>orders(ctx(),'savePolicy',{revision,amount,enabled,mode:'practice'});
  if(policy)await save();
  const detail=(id,role='owner')=>orders(ctx(role),'detail',{id});
  const write=async(id,op,action,role='owner')=>{
    const {version,draftVersion}=await detail(id);
    return orders(ctx(role),role==='owner'?'write':'staff',{id,version,draftVersion,op,action});
  };
  const place=(data=sample())=>checkout(ctx('guest'),'web',data);
  const chat=(data={},role='owner')=>web(ctx(role),'zalo',{source:'zalo',confirm:true,policyRevision:1,lines,contact,...data});
  const jobs=()=>sql("SELECT order_id,state,error_code,version,render_version FROM print_jobs WHERE channel=$1 AND origin='auto' ORDER BY created_at");
  const run=()=>processQueue(ctx());
  const send=async(id,kind='ok',reference)=>pay(ctx(),'simulate',{requestId:(await detail(id)).deposit.requestId,kind,reference});
  return {db,ctx,channel,room,store,sql,printer,save,detail,write,place,chat,publish,jobs,run,send};
}
