import {approve} from '../lib/phase3/access.js';
import {OrderError} from '../lib/orders/validation.js';
const [, ,code,role]=process.argv;
try {
  approve(code,role);
  console.log('Đã cấp quyền thực hành cho thiết bị',code,role==='owner'?'chủ shop':'nhân viên');
} catch(e) {
  console.error(e instanceof OrderError?e.message:'Không lưu được quyền thiết bị.');
  process.exitCode=1;
}
