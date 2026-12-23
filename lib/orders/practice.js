import { EventEmitter } from 'node:events';
import { randomUUID,randomInt } from 'node:crypto';
import { WebcastEvent } from 'tiktok-live-connector';
import { createStore, ConfigError } from './database.js';
import { latest } from './migrations.js';

const users = [
  { id: '11', displayId: 'u1', nickname: 'Mẹ Bông' },
  { id: '22', displayId: 'u2', nickname: 'Mẹ Bông' },
  { id: '33', displayId: 'u3', nickname: 'Mẹ Na' }
];
const products = [
  ...['90','100'].map(size => ({ code: 'A01', name: 'Bộ Gấu', aliases: ['Gấu'], sku: 'A01-H-' + size,
    color: 'Hồng', size, price: 65000, active: true })),
  { code: 'N01', name: 'Nón mây', aliases: ['Nón mây'], sku: 'N01', color: '', size: '', price: 35000, active: true }
];
const examples = [
  [1, 'A01 hồng 90 x2'], [1, 'N01 35k'], [1, 'A01 65'], [1, 'Gấu 65'],
  [1, 'Chị lấy bộ bên trái cho bé 12kg'], [2, 'N01 35k'], [3, 'A01 90'],
  [2, 'A01 giá bao nhiêu?'], [1, 'đổi sang 100'], [1, 'hủy A01'],
  [1, 'A01 hồng 90 x2'], [2, 'N01 40k'], [3, 'A01 hồng 90 + N01'], [0, 'Lấy giúp chị mẫu này']
];
const multiExamples = [
  ['01','A01 hồng 90 + N01'],['02','A01 hồng 90 x2 + N01 x3'],
  ['04','A01 + N01'],['05','A01 x2 + N01 x3'],['06','A01 hồng 90 + N01 + A01 hồng 100'],
  ['13','N01 + Z99 x2'],['14','A01 hồng 90 + N01 40k'],['17','A01 hồng 90 hoặc 100 + N01'],['19','N01 + N01']
];
const fixExamples = [
  ['01','N01 cho chị 2 bộ A01 hồng 90'],['02','A01 hồng 90 lấy 2 cái nón mây'],
  ['03','N01 + nơ hồng'],['04','A01 hồng 90 + N01 + túi xanh'],
  ['05','A01 hồng 100'],['05','A01 hồng 90 + N01']
];
const reviewExamples = [
  [1,'N01 không lấy nữa'],[2,'N01 ko chốt nha'],[3,'N01 giá nhiêu'],
  [1,'A01 hồng 90 còn hàng ko'],[2,'A01 hồng 90 hoặc 100'],[3,'A01 65'],
  [2,'A01 hồng mình lấy size 90, size 100'],[1,'A01 hồng size 90 và size 100']
];
export async function createPractice(db,options) {
  if (db?.target !== 'practice') throw new ConfigError('Cần schema thực hành riêng trong PGTESTDATABASE.');
  if ((await db.check()).migration !== latest) throw new ConfigError('Thiếu migration cho thực hành. Chạy npm run db:setup -- --practice.');
  const store = createStore(db,options);
  const seed = { channel: 'shop_tap', roomId: '101' };
  if (!(await store.open(seed)).catalog.length) {
    for (const data of products) await store.write(seed, { op: 'catalog', id: randomUUID(), data });
  }
  // Mỗi bài thực hành kho có một shop riêng, tra cứu lại được sau khi khởi động.
  const trials=new Map((await db.transaction(async tx=>(await tx.query('SELECT room_id,channel FROM stock_trials')).rows,true))
    .map(r=>[r.room_id,r.channel]));
  const channelFor=id=>trials.get(id)??seed.channel;
  async function stockScenario() {
    const roomId=String(Date.now())+randomInt(100,1000);
    const channel='tap_'+roomId;
    const context={roomId,channel};
    for(const data of products) await store.write(context, {op:'catalog',id:randomUUID(),data});
    await db.transaction(tx=>tx.query('INSERT INTO stock_trials VALUES($1,$2)',[roomId,channel]));
    trials.set(roomId,channel);
    return {roomId};
  }
  const sessions = new Map();
  function room(id) {
    if (!sessions.has(id)) {
      const packets=trials.has(id)?['A01 hồng 90','A01 hồng 90','A01 hồng 100 + N01','2 nón mây + A01 hồng 90'].map((content,i)=>({
        user:{id:String(91+i),nickname:'Khách kho '+(i+1),displayId:'khach_kho_'+(i+1)},content,common:{roomId:id,msgId:String(8001+i)}
      })):[];
      sessions.set(id,{clients:new Set(),packets,serial:10000});
    }
    return sessions.get(id);
  }
  function connection(id) {
    const emitter = new EventEmitter();
    const group = room(id);
    emitter.connect = async () => {
      group.clients.add(emitter);
      for (const event of group.packets) emitter.emit('chat', event);
      return { isConnected: true, roomId: id };
    };
    emitter.disconnect = async () => group.clients.delete(emitter);
    return emitter;
  }
  function play(id, type) {
    const group = room(id);
    if (type === 'end') {
      for (const client of [...group.clients]) client.emit(WebcastEvent.STREAM_END);
      return;
    }
    function add(user, content, msgId) {
      const event = { user: typeof user==='object' ? user : users[user - 1] || {}, content, common: { roomId: id, msgId } };
      group.packets.push(event);
      if (group.packets.length > 500) group.packets.shift();
      for (const client of group.clients) client.emit('chat', event);
    }
    if (type === 'fix04') {
      const batch=String(Date.now())+randomInt(10,100);
      for (const [code,content] of fixExamples) {
        add({id:batch+code,displayId:'fix04_'+code,nickname:'Thử đơn '+code},content,'74'+batch+(++group.serial));
      }
    } else if (type === 'multi') {
      const batch=String(Date.now())+randomInt(10,100);
      for (const [code,content] of multiExamples) {
        const key=batch+code;
        add({id:key,displayId:'tap'+code,nickname:'Khách thử '+code},content,'72'+key);
      }
    } else if (type === 'examples' || type === 'review') {
      const samples = type === 'review' ? reviewExamples : examples;
      for (const [user, text] of samples) add(user,text,(type === 'review' ? '71' : '') + String(++group.serial));
    } else if (['replay','unique'].includes(type)) {
      group.packets.length = 0;
      const first = '7300000000000000001';
      for (const [user, key] of [[1,first],[2,'8201'],[1,type === 'replay' ? first : '8203'],
        [1,'7300000000000000002'],[3,null],[3,null]]) add(user, 'Dọn 10', key);
      add(2, 'Đã săn', '8202');
    }
  }
  async function scenario() {
    const roomId=String(Date.now())+String(randomInt(100,1000));
    const context={channel:seed.channel,roomId};
    const group=room(roomId);
    const {catalog}=await store.open(context);
    const demo=[
      {...products[0],sku:'TAP-BO-90',code:'TAP-BO',aliases:[]},
      {sku:'TAP-AO-100',code:'TAP-AO',name:'Áo khoác',size:'100',color:'Kem',price:110000,active:true,aliases:[]}
    ];
    for (const [i,v] of demo.entries()) {
      if (!catalog.some(p=>p.sku===v.sku)) {
        await store.write(context,{op:'catalog',id:randomUUID(),data:{...v,creating:true}});
      }
      const quantity=i?1:2;
      const msgId=String(++group.serial);
      const comment=v.name+' '+v.color+' size '+v.size+' x'+quantity;
      const key='m:'+msgId;
      const chat={key,messageId:msgId,userId:users[0].id,nickname:users[0].nickname,
        username:users[0].displayId,comment,receivedAt:new Date().toISOString()};
      const lines=[{sku:v.sku,quantity,price:v.price,reason:'Giá mẫu thực hành',confirmPrice:true}];
      await store.write(context,{op:'save',id:randomUUID(),data:{key,reviewed:true,lines}},chat);
      group.packets.push({user:users[0],content:comment,common:{roomId,msgId}});
    }
    return {roomId};
  }
  return { store, connection, play, scenario, stockScenario, channelFor, register:(id,channel)=>trials.set(id,channel),
    channels:()=>[seed.channel,...trials.values()], close: () => db.close() };
}
