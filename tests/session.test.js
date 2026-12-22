import test from 'node:test';
import assert from 'node:assert/strict';
import { ControlEvent, WebcastEvent, UserOfflineError, SignAPIError } from 'tiktok-live-connector';
import { testSource, tick } from './fixture.js';
import { LiveSession } from '../lib/session.js';
import { createTikTokConnection } from '../lib/connector.js';

function setup(t) {
  const { connections, createConnection } = testSource();
  const states = [];
  const chats = [];
  const session = new LiveSession({
    createConnection,
    send(event, data) {
      if (event === 'live:state') states.push(data);
      if (event === 'live:chat') chats.push(data);
    }
  });
  t.after(() => session.stop());
  return { session, connections, states, chats, last: () => states.at(-1) };
}

test('Từ chối tên sai trước khi tạo connector, chỉ bắt đầu một lần cho cùng kênh', t => {
  const { session, connections, last } = setup(t);
  session.start({ id: 1, username: 'https://www.tiktok.com/@ten_shop' });
  assert.equal(last()?.issue.code, 'INVALID_ID');
  assert.equal(connections.length, 0);
  session.start({ id: 2, username: ' @Ten_Shop ' });
  session.start({ id: 2, username: 'ten_shop' });
  assert.equal(connections.length, 1);
  assert.equal(connections[0].channel, 'ten_shop');
  assert.equal(last().phase, 'connecting');
});

test('Đợi connect thành công, không mất chat sát thời điểm mở, phòng im lặng vẫn kết nối', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { session, connections, chats, last } = setup(t);
  session.start({ id: 1, username: 'shop' });
  assert.equal(last()?.phase, 'connecting');
  const [source] = connections;
  source.chat(1n);
  assert.equal(chats.length, 0);
  source.ready(1234567890123456789n);
  await tick();
  assert.equal(last().phase, 'connected');
  assert.equal(last().roomId, '1234567890123456789');
  assert.equal(chats[0].chat.roomId, last().roomId);
  source.emit(WebcastEvent.LIKE, { content: 'like' });
  source.chat(1n);
  source.chat(2n);
  source.chat('0');
  source.chat('0');
  assert.deepEqual(chats.map(item => item.chat.messageId), ['1', '2', null, null]);
  t.mock.timers.tick(3600000);
  assert.equal(last().phase, 'connected');
  assert.equal(connections.length, 1);
});

test('Đổi kênh loại cả callback trễ lẫn connect cũ hoàn tất muộn', async t => {
  const { session, connections, chats, last } = setup(t);
  session.start({ id: 1, username: 'kenh_cu' });
  assert.equal(connections.length, 1);
  const [old] = connections;
  const delayed = old.listeners(WebcastEvent.CHAT)[0];
  old.chat('8');
  session.start({ id: 2, username: 'kenh_moi' });
  assert.equal(old.closed, 1);
  assert.equal(old.eventNames().length, 0);
  connections[1].ready('202');
  await tick();
  delayed({ content: 'cũ', common: { msgId: '9' } });
  old.ready('101');
  await tick();
  assert.equal(old.closed, 2);
  assert.equal(last().roomId, '202');
  connections[1].chat('8', 'mới');
  assert.deepEqual(chats.map(({ chat }) => chat.comment), ['mới']);
});

test('Ngắt khi đang chờ thử lại hủy cả bộ hẹn giờ', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { session, connections, last } = setup(t);
  session.start({ id: 1, username: 'shop' });
  assert.equal(connections.length, 1);
  connections[0].fail({ code: 'ECONNRESET' });
  await tick();
  assert.equal(last().phase, 'retrying');
  await session.stop();
  t.mock.timers.tick(60000);
  assert.equal(connections.length, 1);
});

test('Hết thời gian sau 30 giây, lỗi mạng chỉ được thử lại 5 lần theo lịch', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { session, connections, last } = setup(t);
  session.start({ id: 1, username: 'shop' });
  t.mock.timers.tick(30000);
  assert.equal(last()?.issue.code, 'TIMEOUT');
  for (const [index, delay] of [2, 5, 10, 20, 30].entries()) {
    assert.equal(last().phase, 'retrying');
    assert.equal(last().retryIn, delay);
    t.mock.timers.tick(delay * 1000 - 1);
    assert.equal(connections.length, index + 1);
    t.mock.timers.tick(1);
    assert.equal(connections.length, index + 2);
    connections.at(-1).fail({ code: 'ENOTFOUND' });
    await tick();
  }
  assert.equal(last().phase, 'error');
  assert.equal(last().retryCount, 5);
  t.mock.timers.tick(60000);
  assert.equal(connections.length, 6);
});

test('Rớt mạng rồi nối lại cùng phòng vẫn lọc trùng, LIVE kết thúc thì dừng', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { session, connections, chats, last } = setup(t);
  session.start({ id: 3, username: 'shop' });
  assert.equal(connections.length, 1);
  connections[0].ready();
  await tick();
  connections[0].chat('1');
  connections[0].emit(ControlEvent.DISCONNECTED, { code: 1006 });
  t.mock.timers.tick(2000);
  connections[1].ready();
  await tick();
  connections[1].chat('1');
  connections[1].chat('2');
  assert.equal(chats.length, 2);
  assert.equal(last().retryCount, 1);
  connections[1].emit(WebcastEvent.STREAM_END, { action: 3 });
  assert.equal(last().phase, 'ended');
  t.mock.timers.tick(60000);
  assert.equal(connections.length, 2);
});

test('Không thử lại khi chưa LIVE, bị giới hạn, từ chối truy cập hoặc dịch vụ ký báo lỗi', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { session, connections, last } = setup(t);
  for (const [index, error] of [new UserOfflineError(''), { status: 429 },
    { response: { status: 403 } }, new SignAPIError('Sign Error')].entries()) {
    session.start({ id: index + 1, username: 'shop' });
    assert.equal(connections.length, index + 1);
    const source = connections.at(-1);
    source.emit(ControlEvent.ERROR, { info: 'Error while connecting', exception: error });
    source.fail(error);
    await tick();
    assert.equal(last().phase, 'error');
    assert.equal(source.eventNames().length, 0);
    t.mock.timers.tick(60000);
    assert.equal(connections.length, index + 1);
  }
});

test('Kết nối và ngắt 30 lần không giữ listener hoặc nhân bản bình luận', async t => {
  const { session, connections, chats } = setup(t);
  for (let i = 1; i <= 30; i++) {
    session.start({ id: i, username: 'shop' });
    assert.equal(connections.length, i);
    const current = connections.at(-1);
    current.ready();
    await tick();
    current.chat(i);
    await session.stop();
    assert.equal(current.closed, 1);
    assert.equal(current.eventNames().length, 0);
    current.chat(i + 1);
    assert.equal(chats.length, i);
  }
});

test('Connector 2.6.0 xử lý phản hồi ngoại tuyến cục bộ đúng một lần, bỏ lỗi gốc', async t => {
  const states = [];
  const session = new LiveSession({
    createConnection(channel) {
      const connection = createTikTokConnection(channel);
      // Giữ nguyên connect(), sự kiện error và disconnect() thật, thay hai truy vấn mạng.
      connection.fetchRoomId = async () => '987654321';
      connection.fetchRoomInfo = async () => ({ data: { status: 4 } });
      return connection;
    },
    send(_event, data) { states.push(data); }
  });
  t.after(() => session.stop());
  session.start({ username: 'shop_test', id: 1 });
  await tick();
  assert.deepEqual(states.map(s => s.phase), ['connecting', 'error']);
  assert.equal(states.at(-1).issue.code, 'OFFLINE');
  assert.equal(JSON.stringify(states).includes('987654321'), false);
});

test('Lý do đóng nêu rõ LIVE đã kết thúc thì dừng dù thiếu sự kiện streamEnd', async t => {
  const { session, connections, last } = setup(t);
  session.start({ username: 'shop', id: 1 });
  connections[0].ready();
  await tick();
  connections[0].emit(ControlEvent.DISCONNECTED, { code: 1000, reason: 'Live stream ended' });
  assert.equal(last().phase, 'ended');
  assert.equal(connections[0].eventNames().length, 0);
});

test('Không báo LIVE khi connect trả về trạng thái chưa kết nối', async t => {
  const { session, connections, last } = setup(t);
  session.start({ username: 'shop', id: 1 });
  connections[0].notConnected();
  await tick();
  assert.equal(last().phase, 'error');
  assert.equal(last().issue.code, 'UNKNOWN');
});

test('Phòng 101 từ chối gói phòng 202 kể cả trùng mã hoặc có mã mới', async t => {
  const { session, connections, chats } = setup(t);
  session.start({ username: 'shop', id: 1 });
  const [source] = connections;
  const user = { id: '11', displayId: 'u1' };
  source.ready('101');
  await tick();
  source.chat('7001', 'Dọn 10', user, '101');
  source.chat('7002', 'Dọn 10', { id: '22' });
  source.chat('7001', 'Dọn 10', user, '202');
  source.chat('7300000000000000002', 'Tin sai phòng', user, '202');
  assert.deepEqual(chats.map(p => p.chat.messageId), ['7001', '7002']);
  assert.equal(chats[1].chat.roomId, '101');
});

test('Duyệt lại phòng cho hàng đợi trước connect và phòng tạm không cho ghi', async t => {
  const { session, connections, chats } = setup(t);
  session.start({ username: 'shop', id: 1 });
  const [source] = connections;
  source.chat('40', 'chờ sai', {}, '202');
  source.chat('41', 'chờ đúng');
  source.ready('101');
  await tick();
  session.start({ username: 'shop_b', id: 2 });
  connections[1].ready('');
  await tick();
  connections[1].chat('41', 'mốc tạm', {}, '202');
  connections[1].chat('42', 'phòng khác', {}, '101');
  assert.deepEqual(chats.map(p => p.chat.comment), ['chờ đúng', 'mốc tạm']);
});

test('Nối lại 5 lần chỉ nhận 1 bản tin và chỉ còn 1 listener', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { session, connections, chats } = setup(t);
  session.start({ username: 'shop', id: 1 });
  for (const wait of [2, 5, 10, 20, 30]) {
    const current = connections.at(-1);
    current.ready();
    await tick();
    current.chat('70');
    current.emit(ControlEvent.DISCONNECTED, { code: 1006 });
    t.mock.timers.tick(wait * 1000);
    assert.equal(current.listenerCount(WebcastEvent.CHAT), 0);
  }
  const current = connections.at(-1);
  current.ready();
  await tick();
  current.chat('70');
  current.chat('71');
  assert.equal(current.listenerCount(WebcastEvent.CHAT), 1);
  assert.equal(chats.length, 2);
});

test('Dấu vết cùng mã cho bản phát lại, không đưa nội dung hoặc ID người dùng vào chẩn đoán', async t => {
  const { createConnection, connections } = testSource();
  const trace = [];
  const session = new LiveSession({ createConnection, send(name,data) {
    if (name === 'live:trace' && data.receivedAt) trace.push(data);
  }});
  t.after(() => session.stop());
  session.track(true);
  session.start({id:1,username:'shop'});
  const [source] = connections;
  source.ready('101');
  await tick();
  for (const r of ['101','101','202']) source.chat('331','Tin riêng',{ id:'9999990000',nickname:'Tên riêng' },r);
  assert.equal(trace.length,3);
  assert.equal(trace[0].ref,trace[1].ref);
  assert.equal(trace[1].result,'Server bỏ trùng');
  assert.equal(trace[2].stats.wrongRoom,1);
  assert.doesNotMatch(JSON.stringify(trace),/Tin riêng|Tên riêng|9999990000/);
});
