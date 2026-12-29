import test from 'node:test';
import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {Writable} from 'node:stream';
import {isAbsolute,basename,dirname} from 'node:path';
import {windows,renderSample} from '../lib/print/windows.js';
import {buildTest} from '../tools/print/build.js';

const device={id:'b'.repeat(64),name:'Máy in mẫu',driver:'Trình điều khiển',status:'ready',blocked:false,paper:null};
const attempt=randomUUID();
const rows=[{kind:'title',text:'PHIẾU BÁN HÀNG'},{kind:'total',text:'Còn thu',right:'240.000đ'}];
const data={device,paper:58,attempt,rows};
const ack={state:'started',jobId:84};

// No non-render action in this suite ever starts a subprocess.
function stub(t,...responses) {
  const calls=[];
  t.mock.method(childProcess,'execFile',(file,args,options,done)=>{
    const {lines=[],error=null,before,raw}=responses.shift();
    const stdout=raw??lines.map(r=>JSON.stringify(r)).join('\r\n');
    return {pid:before?undefined:7,stdin:new Writable({
      write(chunk,encoding,cb) {
        calls.push({file,args,options,input:JSON.parse(chunk.toString())});
        queueMicrotask(()=>done(error,Buffer.from(stdout),'không đưa ra ngoài'));
        cb();
      }
    })};
  });
  return calls;
}

test('Windows • Đường dẫn cố định, JSON giới hạn trên stdin, không truyền liên hệ và tên máy',async t=>{
  const sent={state:'sent',jobId:84};
  const calls=stub(t,{lines:[ack,sent]});
  const result=await windows.send({...data,phone:'riêng tư',file:'abc',rows:rows.map(row=>({...row,comment:'riêng tư'}))});
  assert.deepEqual(result,sent);
  assert.equal(calls.length,1);
  const [{file,args,options,input}]=calls;
  assert.ok(isAbsolute(file));
  assert.equal(basename(file),'BillPrinter.exe');
  assert.deepEqual(args,['send']);
  assert.equal(options.windowsHide,true);
  assert.equal(options.shell,false);
  assert.equal(options.timeout,30_000);
  assert.ok(options.maxBuffer<=512*1024);
  assert.equal(options.env.PGPASSWORD,undefined);
  assert.deepEqual(input,{id:device.id,paper:58,attempt,rows});
});

test('Windows • Chặn đích bị khóa, đầu vào lạ, ký tự điều khiển, khổ sai và JSON quá lớn',async t=>{
  const calls=stub(t,{lines:[{state:'sent',jobId:1}]});
  for (const patch of [{device:{...device,blocked:true}},{device:{id:'USB001'}},{attempt:'lệnh'},{paper:'80'},
    {paper:210},{rows:[]},{rows:[{kind:'RAW',text:'data'}]},{rows:[{kind:'text',text:'a\u001bb'}]},
    {rows:[{kind:'text',text:'a\u202eb'}]},{rows:[{kind:'total',text:'Tổng'}]},
    {rows:[{kind:'text',text:'x'.repeat(1025)}]},{rows:Array(2049).fill(rows[0])},
    {rows:Array(350).fill({kind:'text',text:'x'.repeat(1000)})}]) {
    assert.equal((await windows.send({...data,...patch})).state,'review');
  }
  assert.equal(await windows.inspect({...data,jobId:-1}),null);
  assert.equal(calls.length,0);
});

test('Windows • Chỉ retry khi chắc chắn chưa gửi, giữ mã job kể cả lúc mất ACK',async t=>{
  const retry={state:'retry',code:'PAPER'},timeout={killed:true};
  const calls=stub(t,{lines:[retry]},{lines:[ack,retry]},{error:timeout,lines:[ack]},
    {error:timeout},{raw:'lỗi có dữ liệu riêng'},{lines:[ack,{state:'sent',jobId:99}]},
    {lines:[{state:'retry',code:'DRIVER'}]},{before:true,error:{code:'ENOENT'}},
    {lines:[{state:'unknown',jobId:5,code:'DRIVER'}]});
  assert.deepEqual(await windows.send(data),retry);
  assert.deepEqual(await windows.send(data),{state:'unknown',code:'PAPER',jobId:84});
  assert.deepEqual(await windows.send(data),{state:'unknown',code:'TIMEOUT',jobId:84});
  assert.deepEqual(await windows.send(data),{state:'unknown',code:'TIMEOUT'});
  assert.deepEqual(await windows.send(data),{state:'unknown',code:'UNKNOWN'});
  assert.deepEqual(await windows.send(data),{state:'unknown',code:'UNKNOWN',jobId:84});
  assert.deepEqual(await windows.send(data),{state:'unknown',code:'DRIVER'});
  assert.deepEqual(await windows.send(data),{state:'review',code:'HELPER'});
  assert.deepEqual(await windows.send(data),{state:'unknown',jobId:5,code:'DRIVER'});
  assert.equal(calls.length,9);
});

test('Windows • Chẩn đoán phân biệt thiếu máy, Spooler dừng, dữ liệu lỗi và job khác',async t=>{
  const calls=stub(t,{lines:[{devices:[{...device,ip:'bí mật',owner:'bí mật'}]}]},
    {lines:[{devices:[]}]},{lines:[{code:'SPOOLER'}]},{lines:[{devices:[null]}]},
    {lines:[{jobId:91,code:'OFFLINE',owner:'bí mật'}]},{lines:[{jobId:91}]},{lines:[{}]});
  assert.deepEqual(await windows.list(),{devices:[device]});
  assert.equal((await windows.list()).code,undefined);
  assert.equal((await windows.list()).code,'SPOOLER');
  assert.equal((await windows.list()).code,'HELPER');
  assert.deepEqual(await windows.inspect(data),{jobId:91,code:'OFFLINE'});
  assert.equal(await windows.inspect({...data,jobId:92}),null);
  assert.equal(await windows.inspect(data),null);
  assert.deepEqual(calls[4].input,{id:device.id,attempt,jobId:0});
  assert.deepEqual(calls[5].input,{id:device.id,attempt,jobId:92});
  assert.ok(calls.every(c=>c.options.timeout===10_000));
});

test('Windows • Mô phỏng GDI, lỗi từng bước, nhiều trang một job và ảnh tiếng Việt 58/80 mm',
  {skip:process.platform!=='win32'},async t=>{
    const offline=buildTest();
    const text=childProcess.execFileSync(offline,[],{timeout:30_000,windowsHide:true,encoding:'utf8'});
    assert.match(text.trim(),/PASS$/);
    const invoke=childProcess.execFile;
    t.mock.method(childProcess,'execFile',(file,args,options,done)=>{
      assert.deepEqual(args,['render']);
      // Bản thử được biên dịch trong print-tests, kể cả trên máy chưa cài tiện ích in thật.
      return invoke(offline,args,{...options,cwd:dirname(offline)},done);
    });
    const long=[...rows,...Array(80).fill({kind:'strong',text:'Bộ Gấu hồng cho bé mặc ngày hè · size 90'}),
      {kind:'text',text:'Á'.repeat(120)},{kind:'pair',text:'Đã nhận ròng',right:'50.000đ'},{kind:'edge',text:''}];
    for (const paper of [58,80]) {
      const image=await renderSample({paper,rows});
      const many=await renderSample({paper,rows:long});
      assert.equal(image.readUInt32BE(16),paper===58?464:640);
      assert.equal(many.readUInt32BE(16),image.readUInt32BE(16));
      assert.ok(many.readUInt32BE(20)>image.readUInt32BE(20)+2000);
      assert.ok(many.length>image.length);
    }
  });
