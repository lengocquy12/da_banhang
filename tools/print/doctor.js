import {execFile} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const doctor=fileURLToPath(new URL('../../.runtime/print/Check-Printer.exe',import.meta.url));
execFile(doctor,[],{windowsHide:true,timeout:15_000,maxBuffer:64*1024},(error,report)=>{
  if (!error) return process.stdout.write(report);
  if (error.code===1 && report.startsWith('Kiểm tra máy in bill')) process.stdout.write(report);
  console.error(error.code==='ENOENT'
    ?'Cần Windows và .NET Framework 4.x. Chạy npm.cmd run printer:build trước.'
    :'Không đọc được danh sách máy in. Kiểm tra Settings → Printers & scanners và dịch vụ Print Spooler.');
  process.exitCode=1;
});
