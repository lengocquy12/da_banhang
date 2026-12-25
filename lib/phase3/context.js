import {randomUUID} from 'node:crypto';
import {createStore} from '../orders/store.js';
import {intake,refreshOrder} from './orders.js';

export function context(db,channel,options={}) {
  return {
    practice:!['live','acceptance'].includes(db.target),acceptance:db.target==='acceptance',
    role:'guest',actor:'Khách',requestId:randomUUID(),...options,db,channel,
    createOrder:(tx,data)=>intake(tx,channel,data),
    refreshOrder:(tx,id,op,reference)=>refreshOrder(tx,channel,id,op,reference)
  };
}

// Ghép các lệnh độc lập thành một bước thực hành nguyên tử, không mở kết nối lồng nhau.
export function within(ctx,tx,channel=ctx.channel) {
  const db={target:ctx.db.target,transaction:work=>work(tx)};
  return context(db,channel,{role:ctx.role,actor:ctx.actor,requestId:ctx.requestId,store:createStore(db)});
}
