import {loadConfig,postgresDatabase,dbNotice} from '../lib/orders/database.js';
import {createPractice} from '../lib/orders/practice.js';
import {createPhaseServer} from '../lib/phase3/server.js';
import {latest} from '../lib/orders/migrations.js';

const env=loadConfig();
let server,db;
function port(value) {
  const n=Number(value);
  if(!Number.isInteger(n)||n<1||n>65535)throw Error();
  return n;
}
async function stop(code) {
  await server?.close();
  await db?.close();
  process.exit(code);
}
try {
  env.PGTESTDATABASE=process.env.PGTESTDATABASE||'da_banhang_phase3_test';
  if(!/^da_banhang_phase[34][a-z0-9_]*_test$/.test(env.PGTESTDATABASE))throw Error('TARGET');
  db=postgresDatabase('practice',env);
  const status=await db.check();
  if(status.migration!==latest)throw Error('VERSION');
  const practice=await createPractice(db);
  server=createPhaseServer({db,practice});
  const {url,shopUrl}=await server.listen(port(process.env.PRACTICE_PORT??3012),
    port(process.env.SHOP_PORT??3013));
  console.log('THỰC HÀNH · Dữ liệu giả · In và thanh toán mô phỏng');
  console.log('Quản lý',url,'· Cửa hàng',shopUrl+'/shop/');
  console.log('Thiết bị mới cần được cấp quyền tại máy chủ. Nhấn Ctrl+C để dừng.');
  for(const signal of ['SIGINT','SIGTERM','SIGBREAK'])process.once(signal,()=>stop(0));
} catch(e) {
  const messages={TARGET:'Yêu cầu database riêng da_banhang_phase4_test hoặc da_banhang_phase3_test.',
    VERSION:'Chưa nâng cấp đủ migration cho phiên bản này.'};
  console.error(e.code==='EADDRINUSE'?'Cổng đã có tiến trình khác. Giữ nguyên tiến trình đó và chọn cổng mới.':
    messages[e.message]||dbNotice(e));
  await stop(1);
}
