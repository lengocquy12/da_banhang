import {backup,restore,expired} from '../lib/operations/storage.js';
import {loadConfig,dbNotice,ConfigError} from '../lib/orders/database.js';
import {runtime} from '../lib/operations/runtime.js';
import {resolve} from 'node:path';

const args=process.argv.slice(2),restoreMode=args.includes('--restore');
const env=loadConfig(restoreMode);
try {
  const targets=args.filter(a=>['--acceptance','--live','--practice','--test'].includes(a));
  if(targets.length!==1)throw new ConfigError('Chọn đúng một môi trường với --acceptance, --live, --test hoặc --practice.');
  const target=targets[0].slice(2);
  if(target==='live'||target==='acceptance')runtime(env,target==='acceptance');
  if(restoreMode){
    const file=args[args.indexOf('--file')+1];
    if(!args.includes('--file') || !file?.endsWith('.dump'))throw new ConfigError('Chọn bản sao đã xác minh bằng --file đường-dẫn.dump.');
    const dest=args.includes('--to')?args[args.indexOf('--to')+1]:undefined;
    const result=await restore(env,target,resolve(file),dest);
    console.log('Phục hồi cô lập đạt',result.destination,'·',result.tables,'bảng ·',result.shops.length,'shop ·',result.elapsedMs,'ms');
    console.log('Đối chiếu các chứng từ ghi sau',result.at,'· Hoàn thành kiểm tra lúc',result.restoredAt);
  } else if(args.includes('--review')) {
    console.log('Bản đã đến hạn xem xét, chưa xóa',await expired(env,target));
  } else {
    const {path,manifest}=await backup(env,target);
    console.log('Sao lưu thành công',path,manifest.bytes,'byte · SHA-256',manifest.checksum);
  }
} catch(e) {
  console.error('Đã dừng.',dbNotice(e));
  process.exitCode=1;
}
