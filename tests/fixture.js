import { EventEmitter } from 'node:events';
import { WebcastEvent } from 'tiktok-live-connector';

// Chỉ thay nguồn mạng trong test. Không mở kết nối tới kênh hoặc dịch vụ ký.
export function testSource() {
  const connections = [];
  function createConnection(channel) {
    const pending = Promise.withResolvers();
    const source = Object.assign(new EventEmitter(), {
      channel, closed: 0,
      connect: () => pending.promise,
      ready: (roomId = '101') => pending.resolve({ isConnected: true, roomId }),
      notConnected: () => pending.resolve({ isConnected: false }),
      fail: pending.reject,
      async disconnect() { this.closed++; },
      chat(msgId, content = 'Chào bạn', user = { displayId: 'mai', nickname: 'Mai' }, roomId) {
        this.emit(WebcastEvent.CHAT, { common: { msgId, roomId }, content, user });
      }
    });
    connections.push(source);
    return source;
  }
  return { connections, createConnection };
}

export const tick = () => new Promise(resolve => setImmediate(resolve));
