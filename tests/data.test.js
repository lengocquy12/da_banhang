import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WebcastChatMessage, CommonMessageData, User, ImageModel,
  InvalidResponseCompositeError, InvalidResponseError, SignatureRateLimitError,
  UserOfflineError, InvalidUniqueIdError, SignAPIError
} from 'tiktok-live-connector';
import { normalizeChannel, RecentIds } from '../public/channel.js';
import { normalizeChat } from '../lib/chat.js';
import { classify } from '../lib/errors.js';

test('Chuẩn hóa đúng một dấu @ và từ chối URL, tên sai, dữ liệu không phải chuỗi', () => {
  for (const input of ['  @Ten.shop_01 ', 'ten.shop_01', ' @ten.shop_01\n']) {
    assert.equal(normalizeChannel(input), 'ten.shop_01');
  }
  for (const input of [null, {}, '', '  ', '@', '@@shop', '@ shop', 'a b', 'shop.',
    'https://tiktok.com/@shop', 'a/b', 'a?b', 'shop!', 'x'.repeat(25)]) {
    assert.equal(normalizeChannel(input), null);
  }
});

test('Giải mã protobuf v3 của gói đã cài, chỉ chuyển trường cần thiết và giữ nguyên ID 64 bit', () => {
  const empty = new Uint8Array();
  const source = {
    ...WebcastChatMessage.decode(empty),
    common: { ...CommonMessageData.decode(empty), roomId: '7555555555555555555',
      msgId: '7555555555555555556', createTime: '1797901234567' },
    user: { ...User.decode(empty), id: '7555555555555555557', displayId: 'me_bi', nickname: 'Mẹ Bi',
      avatarThumb: { ...ImageModel.decode(empty), urlList: ['http://bad.test/', 'https://cdn.test/a.jpg'] },
      secUid: 'private' },
    content: 'Áo size 5 💜\n<img onerror=alert(1)>', signature: 'private'
  };
  const data = WebcastChatMessage.decode(WebcastChatMessage.encode(source).finish());
  const chat = normalizeChat(data, '1');
  assert.deepEqual(JSON.parse(JSON.stringify(chat)), {
    roomId: '7555555555555555555', messageId: '7555555555555555556', userId: '7555555555555555557',
    username: 'me_bi', nickname: 'Mẹ Bi', avatarUrl: 'https://cdn.test/a.jpg',
    comment: 'Áo size 5 💜\n<img onerror=alert(1)>', sourceTime: '1797901234567',
    receivedAt: new Date(chat.receivedAt).toISOString()
  });
});

test('Thiếu hồ sơ vẫn đọc được, loại avatar không an toàn và số đã mất chính xác', () => {
  assert.equal(normalizeChat({ content: 'Xin chào' }, 12n).roomId, '12');
  assert.equal(normalizeChat({ content: 'Xin chào', common: { msgId: 1234567890123456789n } }).messageId, '1234567890123456789');
  assert.equal(normalizeChat({ content: '  ' }), null);
  for (const url of ['javascript:alert(1)', 'data:text/html,hi', 'https://', 'http://bad.test', 'https://a:b@bad.test/']) {
    const chat = normalizeChat({ content: 'x', common: { msgId: Number.MAX_SAFE_INTEGER + 1 },
      user: { avatarThumb: { urlList: [url] } } });
    assert.equal(chat.messageId, null);
    assert.equal(chat.avatarUrl, null);
    assert.equal(chat.nickname, '');
    assert.equal(chat.comment, 'x');
  }
});

test('Bộ nhớ chống trùng hữu hạn, phân biệt phòng và không suy diễn ID từ nội dung', () => {
  const cache = new RecentIds(2);
  const first = { roomId: '10', messageId: '1', comment: 'mua' };
  assert.ok(cache.accept(first));
  assert.equal(cache.accept(first), false);
  assert.ok(cache.accept({ ...first, messageId: '2' }));
  assert.ok(cache.accept({ ...first, roomId: '11' }));
  assert.ok(cache.accept(first));
  for (const id of [null, '0', '', undefined]) {
    const chat = normalizeChat({ content: 'mua', common: { msgId: id } }, '10');
    assert.ok(cache.accept(chat));
    assert.ok(cache.accept(chat));
  }
  assert.ok(cache.accept({ ...first, roomId: null }));
  assert.ok(cache.accept({ ...first, roomId: null }));
});

test('Lỗi có bằng chứng mới được phân loại, không chuyển thông tin riêng qua trình duyệt', () => {
  const secret = 'private-value';
  const limited = new SignatureRateLimitError(secret, 'Too many', { headers: { 'retry-after': '45' } });
  const nested = new InvalidResponseCompositeError({ routeId: 'lookup', requestErrs: [
    new InvalidResponseError({ routeId: 'html' }, 'Failed to extract Room ID'),
    new InvalidResponseError({ routeId: 'fallback' }, 'Euler Stream responded with HTTP 403: ' + secret)
  ] }, 'Failed to retrieve Room ID');
  for (const [err, code] of [
    [new UserOfflineError(secret), 'OFFLINE'],
    [new InvalidUniqueIdError(secret), 'INVALID_ID'],
    [new Error('User not found ' + secret), 'NOT_FOUND'],
    [new SignAPIError('Sign Error', secret, secret, secret), 'SIGN_SERVICE'],
    [nested, 'SIGN_ACCESS'],
    [limited, 'RATE_LIMIT'],
    [{ response: { statusCode: 403 }, message: secret }, 'ACCESS_DENIED'],
    [{ exception: { response: { status: 429 }, message: secret } }, 'RATE_LIMIT'],
    [new Error('Failed to extract Room ID ' + secret), 'UNKNOWN'],
    [{ code: secret, message: 'https://example.test/?key=' + secret }, 'UNKNOWN']
  ]) {
    const issue = classify(err);
    assert.equal(issue.code, code);
    assert.equal(issue.retryable, false);
    assert.equal(JSON.stringify(issue).includes(secret), false);
  }
  assert.match(classify(limited).message, /45/);
  assert.match(classify({}).message, /Không xác định được trạng thái LIVE/);
  assert.equal(classify({ cause: { code: 'ECONNRESET' } }).retryable, true);
});

test('Chỉ coi cảnh báo mất toàn bộ dữ liệu WebSocket của connector là gián đoạn mạng', () => {
  const failure = new Error('No data received from the WebSocket for 120000 ms. Closing the connection.');
  assert.equal(classify(failure).code, 'NETWORK');
  assert.equal(classify(new Error('No chat messages')).retryable, false);
});
