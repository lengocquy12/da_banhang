import {
  ConnectTimeoutError, InvalidUniqueIdError, PremiumFeatureError, SignAPIError,
  SignatureRateLimitError, UserOfflineError
} from 'tiktok-live-connector';

// Chỉ các mã và câu cố định dưới đây được gửi ra web. Lỗi gốc có thể chứa URL,
// khóa, cookie, nội dung phản hồi hoặc nhiều nguyên nhân lồng nhau.
const messages = {
  INVALID_ID: 'TikTok ID không hợp lệ. Chỉ nhập tên kênh, ví dụ @ten_shop.',
  NOT_FOUND: 'Không tìm thấy tài khoản. Kiểm tra lại TikTok ID.',
  OFFLINE: 'Kênh chưa LIVE. Hãy thử lại khi kênh đang phát công khai.',
  ACCESS_DENIED: 'Không được phép truy cập. Kiểm tra quyền xem LIVE công khai trên TikTok.',
  RATE_LIMIT: 'Đã đạt giới hạn yêu cầu. Chờ hạn mức được cấp lại rồi thử lại.',
  SIGN_ACCESS: 'Euler Stream từ chối yêu cầu. Kiểm tra quyền sử dụng dịch vụ và khóa trên máy chủ nếu đã có.',
  SIGN_SERVICE: 'Lỗi dịch vụ ký Euler Stream. Kiểm tra tình trạng dịch vụ rồi thử lại sau.',
  NETWORK: 'Kết nối tới LIVE bị gián đoạn. Kiểm tra mạng Internet.',
  TIMEOUT: 'Quá thời gian kết nối LIVE. Kiểm tra mạng Internet.',
  UNKNOWN: 'Không xác định được trạng thái LIVE. Kiểm tra TikTok ID và thử lại sau.'
};

export function issue(code) {
  return { code, message: messages[code], retryable: code === 'NETWORK' || code === 'TIMEOUT' };
}

function causes(error) {
  const seen = new Set();
  const pending = [error];
  while (pending.length && seen.size < 16) {
    const item = pending.shift();
    if (!item || seen.has(item)) continue;
    seen.add(item);
    pending.push(item.exception, item.cause, item.config?.requestErr);
    if (Array.isArray(item.config?.requestErrs)) pending.push(...item.config.requestErrs.slice(0, 10));
  }
  return [...seen];
}

export function classify(error) {
  const chain = causes(error);
  const text = chain.map(e => [e.code, e.message, e.reason].join(' ')).join('\n');
  const status = chain.map(e => Number(e.response?.status ?? e.response?.statusCode ?? e.statusCode ?? e.status ?? e.code));
  const has = (...codes) => codes.some(code => status.includes(code));
  const limited = chain.find(e => e instanceof SignatureRateLimitError);
  if (limited || has(429) || /rate limit|too many (requests|connections)|(?:HTTP|status) 429/i.test(text)) {
    const result = issue('RATE_LIMIT');
    if (Number.isFinite(limited?.retryAfter) && limited.retryAfter > 0) {
      result.message = 'Đã đạt giới hạn yêu cầu. Chờ ít nhất ' + Math.ceil(limited.retryAfter / 1000) + ' giây rồi thử lại.';
    }
    return result;
  }
  if (chain.some(e => e instanceof InvalidUniqueIdError)) return issue('INVALID_ID');
  if (chain.some(e => e instanceof UserOfflineError) || /\b(user is offline|user is not live|stream is offline)\b/i.test(text)) return issue('OFFLINE');
  if (/\b(user|account|unique id) (?:was )?not found|user does not exist/i.test(text)) return issue('NOT_FOUND');

  const signing = chain.some(e => e instanceof SignAPIError || /fetchSignedWebSocket/i.test(e.config?.routeId))
    || /sign server|Euler Stream/i.test(text);
  if (chain.some(e => e instanceof PremiumFeatureError) || has(401, 402, 403, 1008, 4401, 4403)
      || /(?:HTTP|status|response:?) 40[123]\b|access denied|forbidden|unauthorized|permission denied|invalid api key/i.test(text)) {
    return issue(signing ? 'SIGN_ACCESS' : 'ACCESS_DENIED');
  }
  if (chain.some(e => e instanceof ConnectTimeoutError) || has(408, 504)
      || /\b(ETIMEDOUT|ESOCKETTIMEDOUT|timed? ?out|timeout)\b/i.test(text)) return issue('TIMEOUT');
  if (/\b(ENETUNREACH|ECONNRESET|EHOSTUNREACH|EAI_AGAIN|ENOTFOUND|ECONNREFUSED|EPIPE|socket hang up|network error|no data received from the WebSocket)\b/i.test(text)) {
    return issue('NETWORK');
  }
  if (signing) return issue('SIGN_SERVICE');
  if (has(500, 502, 503, 1001, 1006, 1011, 1012)) return issue('NETWORK');
  return issue('UNKNOWN');
}
