import { createLiveServer } from './lib/server.js';

const port = Number(process.env.PORT ?? 3000);
if (!Number.isInteger(port) || port < 0 || port > 65535 || process.env.PORT === '') {
  console.error('PORT không hợp lệ. Chọn một cổng từ 1 đến 65535.');
  process.exit(1);
}

const server = createLiveServer();
try {
  const url = await server.listen(port);
  console.log('Mở trang xem bình luận TikTok LIVE tại ' + url);
  console.log('Nhấn Ctrl+C để tắt máy chủ.');
} catch (error) {
  console.error(error.code === 'EADDRINUSE'
    ? 'Cổng ' + port + ' đang được dùng. Hãy mở trang đã chạy hoặc chọn PORT khác.'
    : 'Không mở được máy chủ cục bộ. Hãy kiểm tra PORT và quyền lắng nghe trên máy.');
  process.exit(1);
}

async function shutdown() {
  const deadline = setTimeout(() => process.exit(1), 12000);
  deadline.unref();
  await server.close();
  process.exit(0);
}
for (const signal of ['SIGINT', 'SIGTERM', 'SIGBREAK']) process.once(signal, shutdown);
