import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import { createStore, ConfigError } from './database.js';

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
export async function createPractice(db) {
  if (db?.target !== 'practice') throw new ConfigError('Cần schema thực hành riêng trong PGTESTDATABASE.');
  if ((await db.check()).migration !== '001') throw new ConfigError('Thiếu migration cho thực hành. Chạy npm run db:setup.');
  const store = createStore(db);
  const seed = { channel: 'shop_tap', roomId: '101' };
  if (!(await store.open(seed)).catalog.length) {
    for (const data of products) await store.write(seed, { op: 'catalog', id: randomUUID(), data });
  }
  const sessions = new Map();
  function room(id) {
    if (!sessions.has(id)) sessions.set(id, { clients: new Set(), packets: [], serial: 10000 });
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
    function add(user, content, msgId) {
      const event = { user: users[user - 1] || {}, content, common: { roomId: id, msgId } };
      group.packets.push(event);
      if (group.packets.length > 500) group.packets.shift();
      for (const client of group.clients) client.emit('chat', event);
    }
    if (type === 'examples') {
      for (const [user, text] of examples) add(user,text,String(++group.serial));
    } else if (['replay','unique'].includes(type)) {
      group.packets.length = 0;
      const first = '7300000000000000001';
      for (const [user, key] of [[1,first],[2,'8201'],[1,type === 'replay' ? first : '8203'],
        [1,'7300000000000000002'],[3,null],[3,null]]) add(user, 'Dọn 10', key);
      add(2, 'Đã săn', '8202');
    }
  }
  return { store, connection, play, close: () => db.close() };
}
