import { EventEmitter } from 'node:events';
import { existsSync } from 'node:fs';
import { WebcastEvent } from 'tiktok-live-connector';

export const executablePath = [
  process.env.CHROME_PATH,
  process.env.ProgramFiles + '/Google/Chrome/Application/chrome.exe',
  process.env.LOCALAPPDATA + '/Google/Chrome/Application/chrome.exe',
  process.env['ProgramFiles(x86)'] + '/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
].find(path => path && existsSync(path));

// Chỉ thay nguồn mạng trong test. Không mở kết nối tới kênh hoặc dịch vụ ký.
export function testSource() {
  const connections = [];
  function createConnection(channel) {
    const pending = Promise.withResolvers();
    const source = Object.assign(new EventEmitter(), {
      channel, closed: 0,
      connect: () => pending.promise,
      ready: (roomId = '101', roomInfo) => pending.resolve({ isConnected: true, roomId, roomInfo }),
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
