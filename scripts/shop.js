import {spawn} from 'node:child_process';
import {loadConfig,dbNotice,ConfigError,createStore} from '../lib/orders/database.js';
import {OrderError} from '../lib/orders/validation.js';
import {runtime,verifiedDatabase,statusReader} from '../lib/operations/runtime.js';
import {createPhaseServer} from '../lib/phase3/server.js';
import {syncPayments,paymentStatus} from '../lib/pay/service.js';
import {savePolicy,readPolicy} from '../lib/pay/deposit.js';
import {query} from '../lib/orders/managed-read.js';
import {randomUUID} from 'node:crypto';

export async function startShop({acceptance=false,doctor=false,env=loadConfig()}={}) {
  let db,server,job,timer,closing;
  async function close(){
    if(closing)return closing;
    clearInterval(timer);
    closing=(async()=>{await job;await server?.close();await db?.close();})();
    return closing;
  }
  try {
    const cfg=runtime(env,acceptance),health={};
    db=await verifiedDatabase(cfg,env);
    const diagnostics=statusReader(db,cfg,env,health);
    console.log(acceptance?'NGHIỆM THU CÔ LẬP · Dữ liệu giả':'BÁN HÀNG','· @'+cfg.shop);
    let printOptions,createConnection;
    if(acceptance) {
      const trial=await import('../lib/operations/trial.js');
      createConnection=trial.trialConnection;
      if(!doctor){
        await trial.trialOwner(db);
        await trial.seedTrial(db,cfg.shop);
        await db.transaction(async tx=>{
          const q=query(tx);
          await q('SELECT channel FROM draft_shops WHERE channel=$1 FOR UPDATE',[cfg.shop]);
          if(!(await readPolicy(q,cfg.shop)).configured)await savePolicy(q,{db,channel:cfg.shop,role:'owner',
            actor:'Khởi tạo nghiệm thu',acceptance:true,requestId:randomUUID()},{amount:50000,revision:0,enabled:true,mode:'practice'});
        });
      }
    } else {
      if(env.EULER_API_KEY)process.env.EULER_API_KEY=env.EULER_API_KEY;
      printOptions={hardware:true,printer:(await import('../lib/print/windows.js')).windows};
    }
    const preflight=await diagnostics({store:createStore(db,{...printOptions,operations:true})});
    for(const item of preflight.items)console.log(item.ok?'[OK]':'[Kiểm tra]',item.title,'·',item.note);
    if(!preflight.ready)throw new ConfigError('Chưa có chủ shop. Chạy npm run shop:owner -- --'+cfg.target+' tại máy.');
    if(doctor){await close();return;}
    server=createPhaseServer({...cfg,db,createConnection,printOptions,health,diagnostics});
    const {url,shopUrl}=await server.listen(cfg.port,cfg.publicPort);
    console.log('Quản lý',url,'· Cửa hàng',cfg.webEnabled?shopUrl+'/shop/':'đang tạm dừng');
    if(process.platform==='win32' && process.argv.includes('--open')){
      const open=spawn('explorer.exe',[url],{windowsHide:true,detached:true,stdio:'ignore'});
      open.on('error',()=>console.warn('Mở địa chỉ quản lý ở trên bằng trình duyệt.'));
      open.unref();
    }
    if(acceptance)console.log('Tài khoản thử tạo lần đầu lưu riêng ở .runtime/gd4/dang-nhap-thu.txt. Không chia sẻ tệp này.');
    if(!acceptance && paymentStatus(server.ownerContext()).receiving) {
      const sync=()=>job??=syncPayments(server.ownerContext()).catch(()=>{
        console.warn('Chưa đối chiếu được với payOS. Kiểm tra chuyển khoản và yêu cầu đang chờ.');
      }).finally(()=>{job=null;});
      sync();timer=setInterval(sync,60000);timer.unref();
    }
    for(const signal of ['SIGINT','SIGTERM','SIGBREAK'])process.once(signal,async()=>{await close();process.exit(0);});
  }catch(e){
    await close();
    console.error(e.code==='EADDRINUSE'?'Cổng đang dùng. Giữ phiên đang chạy và chọn cặp cổng khác.':
      e instanceof OrderError?e.message:dbNotice(e));
    process.exitCode=1;
  }
}
if(import.meta.main)await startShop({acceptance:process.argv.includes('--acceptance'),doctor:process.argv.includes('--doctor')});
