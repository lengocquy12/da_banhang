import {createInterface} from 'node:readline/promises';
import {stdin,stdout} from 'node:process';
import {Writable} from 'node:stream';
import {loadConfig,dbNotice,ConfigError} from '../lib/orders/database.js';
import {OrderError} from '../lib/orders/validation.js';
import {runtime,verifiedDatabase} from '../lib/operations/runtime.js';
import {localOwner} from '../lib/operations/accounts.js';

let db,rl;
try {
  const env=loadConfig(),args=process.argv.slice(2);
  if(!stdin.isTTY || !stdout.isTTY || Number(args.includes('--acceptance'))+Number(args.includes('--live'))!==1)
    throw new ConfigError('Mở trên máy quản lý và chọn rõ --acceptance hoặc --live. Không truyền mật khẩu qua lệnh.');
  const cfg=runtime(env,args.includes('--acceptance'));
  db=await verifiedDatabase(cfg,env);
  const reset=args.includes('--reset');
  console.log(cfg.acceptance?'NGHIỆM THU · Dữ liệu giả':'BÁN HÀNG','· @'+cfg.shop);
  const muted=new Writable({write(_chunk,_encoding,next){next();}});
  rl=createInterface({input:stdin,output:muted,terminal:true,historySize:0});
  const ask=async message=>{
    stdout.write(message);
    const answer=await rl.question('');
    stdout.write('\n');
    return answer;
  };
  const name=(await ask('Tên đăng nhập (ẩn) > ')).trim();
  if(reset && (await ask('Nhập lại tên để đặt lại mật khẩu và đóng mọi phiên của chủ này > '))!==name)
    throw new ConfigError('Chưa xác nhận đặt lại.');
  const password=await ask('Mật khẩu mới từ 12 ký tự (ẩn) > ');
  if(await ask('Nhập lại mật khẩu (ẩn) > ')!==password)throw new ConfigError('Hai mật khẩu chưa khớp.');
  await localOwner(db,cfg.shop,name,password,{reset});
  console.log(reset?'Đã đặt lại mật khẩu và thu hồi phiên cũ.':'Đã tạo chủ đầu tiên. Mở trang quản lý để đăng nhập.');
} catch(e){
  console.error(e instanceof OrderError?e.message:dbNotice(e));process.exitCode=1;
}finally{rl?.close();await db?.close();}
