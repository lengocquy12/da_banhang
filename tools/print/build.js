import {execFileSync} from 'node:child_process';
import {copyFileSync,existsSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const src=fileURLToPath(new URL('.',import.meta.url));
const out=fileURLToPath(new URL('../../.runtime/print/',import.meta.url));
const csc=['Framework64','Framework'].map(arch=>
  join(process.env.SystemRoot??'C:\\Windows','Microsoft.NET',arch,'v4.0.30319','csc.exe')).find(existsSync);

function compile(name,files,dir=out) {
  if (process.platform!=='win32' || !csc) throw new Error('Cần Windows và trình biên dịch .NET Framework 4.x.');
  mkdirSync(dir,{recursive:true});
  const path=join(dir,name+'.exe');
  execFileSync(csc,[
    '/nologo','/noconfig','/codepage:65001','/optimize+','/warnaserror+','/target:exe','/platform:anycpu',
    '/r:System.dll,System.Core.dll,System.Drawing.dll,System.ServiceProcess.dll,System.Runtime.Serialization.dll,System.Xml.dll,System.Web.Extensions.dll',
    '/out:'+path,'Queues.cs',...files
  ],{cwd:src,stdio:'inherit',windowsHide:true,timeout:45_000});
  return path;
}
export function buildTest() {
  return compile('OfflineTests',['Program.cs','Layout.cs','Printer.cs',join('tests','Offline.cs'),'/main:Printer'],
    join(out,'..','print-tests'));
}
export function build() {
  compile('Check-Printer',['Doctor.cs']);
  compile('BillPrinter',['Program.cs','Layout.cs','Printer.cs','Gdi.cs']);
  copyFileSync(join(src,'Check-Printer.cmd'),join(out,'Check-Printer.cmd'));
  execFileSync(join(out,'BillPrinter.exe'),['version'],{windowsHide:true,timeout:10_000});
}
if (import.meta.main) {
  build();
  console.log('Đã tạo .runtime/print/BillPrinter.exe và cặp Check-Printer.exe, Check-Printer.cmd.');
}
