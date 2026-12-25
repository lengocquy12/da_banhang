import { createLiveServer } from './lib/server.js';
import { postgresDatabase, dbNotice, loadConfig } from './lib/orders/database.js';

const training = process.argv.includes('--practice');
const config = loadConfig();
if (training && /^da_banhang_phase[34][a-z0-9_]*_test$/.test(config.PGTESTDATABASE)) {
  console.error('Dùng npm run practice:shop để mở bản quản lý có phân quyền cho database thực hành này.');
  process.exit(1);
}
if (config.EULER_API_KEY && !training) process.env.EULER_API_KEY = config.EULER_API_KEY;
const port = Number(training ? (config.PRACTICE_PORT ?? 3001) : (config.PORT ?? 3000));
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error('PORT không hợp lệ. Chọn một cổng từ 1 đến 65535.');
  process.exit(1);
}

// Khi có kênh bán, cả lối tắt cũ phải đi qua quản lý có xác thực.
if(!training && config.SHOP_TIKTOK_ID) {
  const {startShop}=await import('./scripts/shop.js');
  await startShop({env:{...config,SHOP_MANAGER_PORT:String(port)}});
} else {
let practice;
// Chỉ tiến trình bán hoặc lệnh thử thiết bị tường minh được nạp bộ gửi Windows.
const withDevice=training && process.argv.includes('--test-printer');
const printOptions=withDevice?
  {printer:(await import('./lib/print/windows.js')).windows,hardware:true}:undefined;
if (training) {
  const { createPractice } = await import('./lib/orders/practice.js');
  try {
    const trainingDb = postgresDatabase('practice',config);
    practice = await createPractice(trainingDb,printOptions);
  } catch (error) {
    console.error('Chưa mở thực hành.',dbNotice(error));
    process.exit(1);
  }
}
const server = createLiveServer({practice});
try {
  const url = await server.listen(port);
  console.log((training ? 'THỰC HÀNH · Dữ liệu giả tại ' : 'Mở trang xem bình luận TikTok LIVE tại ') + url);
  if(training)console.log(withDevice?'Đang kiểm tra thiết bị Windows. Có thể ra giấy thật.':'Mô phỏng · Chưa gửi máy in');
  console.log('Nhấn Ctrl+C để tắt máy chủ.');
} catch (error) {
  console.error(error.code === 'EADDRINUSE'
    ? 'Cổng ' + port + ' đang được dùng. Hãy mở trang đã chạy hoặc chọn PORT khác.'
    : 'Không mở được máy chủ cục bộ. Hãy kiểm tra PORT và quyền lắng nghe trên máy.');
  process.exit(1);
}

async function shutdown() {
  const deadline = setTimeout(() => process.exit(1), 45000);
  deadline.unref();
  await server.close();
  await practice?.close();
  process.exit(0);
}
for (const signal of ['SIGINT', 'SIGTERM', 'SIGBREAK']) process.once(signal, shutdown);
}
