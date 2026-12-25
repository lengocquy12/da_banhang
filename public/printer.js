import {node,button,input,option,field} from './ui.js';
import {block,header,localDate} from './managed-view.js';
import {simulation} from './bill.js';

const states={
  waiting:'Đang chờ',sending:'Đang gửi',sent:'Đã gửi tới Windows',
  review:'Cần kiểm tra',unknown:'Chưa rõ kết quả',simulated:'Mô phỏng · Chưa gửi máy in'
};
const devices={ready:'Sẵn sàng',offline:'Ngoại tuyến',paper:'Hết giấy',error:'Lỗi máy in',unknown:'Chưa rõ trạng thái'};
const pending=job=>job?.state==='waiting'||job?.state==='sending';
const checkPaper='Kiểm tra giấy và hàng đợi Windows trước khi in thêm.';
const hint=text=>node('small',text,'manage-muted');
const destination=printer=>printer.name+' · '+printer.paper+' mm';
const canUse=(printer,mode)=>printer.simulated?mode.practice && !mode.hardware:mode.hardware===true;
const enabled=mode=>!!(mode.config?.enabled && canUse(mode.config,mode));

function control(element,id) {
  element.id=id;
  return element;
}
function check(box,text) {
  const label=node('label','','check');
  label.append(box,text);
  return label;
}
function status(id) {
  const box=control(node('div','Đang kiểm tra máy in…','bill-status'),id);
  box.setAttribute('role','status');
  return box;
}
function setupButton(api) {
  return control(button('Máy in bill',()=>api.page('printer')),'printer-open');
}
function autoStatus(box,mode) {
  const {config}=mode;
  const on=enabled(mode);
  box.dataset.auto=String(on);
  box.replaceChildren(node('strong','Tự in khi xác nhận · '+(on?'Đang bật':config?'Tạm dừng':'Đang tắt')));
  if(config) box.append(hint(destination(config)));
  if(on && mode.practice && mode.hardware) box.append(node('strong','Thực hành trên máy in thật','print-warning'));
}

export function printerLink(api) {
  const box=status('printer-summary');
  api.body.prepend(block('bill-controls',node('strong','Cài đặt'),setupButton(api),box));
  let turn=0;
  async function refresh() {
    const current=++turn;
    const reply=await api.request({op:'printer'});
    if(!reply || current!==turn || !box.isConnected) return;
    if(reply.ok) autoStatus(box,reply.result);
    else box.textContent='Chưa đọc được cài đặt máy in.';
  }
  refresh();
  return {refresh};
}

function jobStatus(box,job) {
  const title=states[job.state]??states.unknown;
  box.dataset.state=job.state;
  box.classList.toggle('print-error',!!job.code);
  box.replaceChildren(node('strong',title));
  const message=job.message?.startsWith(title)?job.message.slice(title.length).replace(/^ · /,''):job.message;
  if(message) box.append(hint(message));
  if(job.jobId) box.append(hint('Mã lệnh Windows #'+job.jobId));
  if(!job.simulated && (job.state==='sent' || job.state==='unknown' && !message)) box.append(hint(checkPaper));
}
function historyRow(job,order) {
  const row=node('div','','print-job');
  row.dataset.origin=job.origin;
  row.dataset.state=job.state;
  const origin=job.origin==='auto'?'Tự in':'In lại';
  const state=node('div','','bill-status');
  jobStatus(state,job);
  row.append(node('strong',origin+' · V'+job.version+' · '+localDate(job.at)),
    hint(destination(job)+' · '+job.attempts+' lần thử gửi'),state);
  if(job.rows) {
    if(order.status==='cancelled') row.append(node('strong','Đơn đã hủy · Chỉ để đối chiếu','print-warning'));
    else if(job.version!==order.version) row.append(node('strong','Bản cũ · Không dùng để thu tiền','print-warning'));
    row.append(simulation(job));
  }
  return row;
}
// Theo dõi lệnh gốc. Windows nhận lệnh vẫn chưa chứng minh giấy đã ra.
function watch(api,jobs,load,round) {
  if(jobs.some(pending)) api.poll(()=>load(round+1),round<5?750:3000);
  else if(round<10 && jobs.some(j=>j.state==='sent')) api.poll(()=>load(round+1),3000);
}
export function orderPrints(api,order) {
  const {roomId,customer}=order;
  const draft=order.status==='draft';
  const box=status('print-status');
  const actions=block('manage-tags');
  const bar=block('bill-controls',box,actions);
  api.body.querySelector('.order-intro').after(bar);
  const valid=order.status==='confirmed' && !order.stale;
  if(valid) actions.append(button('Xem bill',()=>api.page('bill')));
  const reprint=control(button('In lại',()=>api.page('reprint',latest)),'reprint-open');
  reprint.hidden=true;
  actions.append(reprint,setupButton(api));
  const history=control(node('details'),'print-history');
  const log=node('div');
  const reload=button('Cập nhật trạng thái',()=>load());
  history.append(node('summary','Lịch sử in'),log,reload);
  let latest,turn=0;
  async function load(round=0) {
    const current=++turn;
    const reply=await api.request(draft?{op:'printer'}:{op:'prints',roomId,customer});
    if(!reply || current!==turn || !bar.isConnected) return;
    if(!reply.ok) {
      latest=null;
      delete box.dataset.auto;
      box.dataset.state='review';
      box.replaceChildren(node('strong','Chưa đọc được trạng thái in'),hint(reply.message),button('Thử lại',()=>load()));
      reprint.hidden=true;
      return;
    }
    latest=reply.result;
    delete box.dataset.state;
    if(draft) {
      autoStatus(box,latest);
      if(!enabled(latest)) box.append(hint('Sau khi xác nhận, chọn Xem bill để in hoặc lưu PDF.'));
      return;
    }
    const {jobs}=latest;
    reprint.hidden=!valid || !enabled(latest);
    reprint.disabled=jobs.some(pending);
    if(!jobs.length) {
      autoStatus(box,latest);
      box.dataset.state='none';
      box.append(hint('Đơn này chưa có lệnh in.'));
      return;
    }
    const first=jobs[0];
    jobStatus(box,first);
    box.append(hint((first.origin==='auto'?'Tự in':'In lại')+' · V'+first.version+' · '+destination(first)));
    if(first.version!==order.version) box.append(hint('Đơn hiện tại là V'+order.version+'.'));
    if(!history.isConnected) bar.append(history);
    for(const job of jobs) api.observed(job);
    log.replaceChildren(...jobs.map(job=>historyRow(job,order)));
    watch(api,jobs,load,round);
  }
  let reading;
  function refresh() {
    reading=load();
    return reading;
  }
  refresh();
  return {refresh,async direct(){
    if(!draft)return false;
    // Kiểm tra lại nếu lỡ thông báo hoặc worker vừa tự tạm dừng máy.
    let request=refresh();
    while(true) {
      await request;
      if(request===reading)break;
      request=reading;
    }
    return latest && {enabled:enabled(latest),revision:latest.config?.revision??0};
  }};
}

export function reprintForm(api,order,{config,jobs,practice,hardware}) {
  const {roomId,customer,version}=order;
  const reason=control(input('text','',''),'reprint-reason');
  reason.maxLength=160;
  reason.autocomplete='off';
  reason.placeholder='Ví dụ, bản trước bị mờ';
  const checked=control(input('checkbox','',''),'reprint-checked');
  const submit=control(button('Xác nhận in lại',send,'small accent'),'reprint-submit');
  const panel=block('manage-panel',node('h3','In lại bill · '+order.code+'-V'+version),
    node('p',destination(config)));
  if(practice && hardware) panel.append(node('strong','Bản này sẽ gửi tới máy in thật.','print-warning'));
  if(jobs.length) {
    const last=status('previous-print');
    jobStatus(last,jobs[0]);
    panel.append(last);
  }
  panel.append(node('p','Bill dùng số tiền hiện tại và có dòng “BẢN IN LẠI”.'),
    field('Lý do in lại',reason),hint('Không nhập thông tin riêng tư của khách.'),
    check(checked,config.simulated?'Tôi đã kiểm tra lịch sử in':'Tôi đã kiểm tra giấy và hàng đợi Windows'));
  api.body.append(header(order),panel);
  api.foot.append(submit);
  async function send() {
    const value=reason.value.trim();
    if(!value) {
      reason.focus();
      return api.warn('Ghi lý do in lại trước khi gửi.');
    }
    if(!checked.checked) return api.warn('Kiểm tra lần in trước để tránh in trùng.');
    const reply=await api.printAction({op:'reprint',roomId,customer,version,
      action:{reason:value,checked:true,revision:config.revision}});
    if(!reply) return;
    if(!reply.ok) return api.warn(reply.message);
    api.detail(roomId,customer,'Đã ghi nhận yêu cầu in lại '+order.code);
  }
}

export function printerSettings(api) {
  const summary=status('printer-summary');
  const refresh=control(button('Làm mới',load),'printer-refresh');
  const pause=control(button('Tạm dừng tự in',stop,'small danger'),'printer-pause');
  const info=node('div');
  const form=block('manage-panel');
  const sample=block('manage-panel printer-sample');
  const verification=block('manage-panel');
  const columns=block('printer-columns',form,sample,verification);
  const device=control(node('select'),'printer-device');
  const paper=control(node('select'),'printer-paper');
  option(paper,'Chọn khổ','');
  option(paper,'80 mm','80');
  option(paper,'58 mm','58');
  const driver=node('div');
  const test=control(button('In thử',sendTest),'printer-test');
  const result=status('printer-status');
  const printout=node('div');
  const verified=control(input('checkbox','',''),'printer-verified');
  const proof=node('span');
  const proofLabel=check(verified,proof);
  const auto=control(input('checkbox','',''),'printer-auto');
  const save=control(button('Lưu cài đặt',enable,'small accent'),'printer-save');
  let mode,turn=0;
  const selected=()=>mode.devices.find(d=>d.id===device.value);
  const available=d=>d && !d.blocked && canUse(d,mode);
  const sameDevice=d=>d && d.id===mode.config?.id && d.driver===mode.config.driver && d.name===mode.config.name;
  const ready=d=>available(d) && !['offline','paper','error'].includes(d.status)
    && paper.value && (!d.paper || d.paper===+paper.value);

  pause.hidden=true;
  api.body.append(block('manage-row',node('h3','Cài đặt · Máy in bill'),refresh),
    block('bill-controls',summary,pause),info,columns);
  form.append(node('h3','1. Chọn máy và in thử'),field('Máy in',device),driver,
    block('manage-row',field('Khổ giấy',paper),test));
  verification.append(node('h3','2. Kiểm tra bản thử'),proofLabel,check(auto,'Tự in khi xác nhận'),save);
  sample.append(node('h3','Tờ thử'),result,printout);
  device.onchange=pick;
  paper.onchange=()=>update(true);
  verified.onchange=auto.onchange=()=>update(false);
  load();

  async function load() {
    const current=++turn;
    refresh.disabled=true;
    columns.hidden=pause.hidden=true;
    info.replaceChildren(hint('Đang tìm máy in trên máy chạy ứng dụng…'));
    const reply=await api.request({op:'printers'});
    if(!reply || current!==turn) return;
    refresh.disabled=false;
    if(!reply.ok) {
      summary.textContent='Chưa đọc được cài đặt máy in.';
      info.replaceChildren(node('p',reply.message,'print-warning'));
      return;
    }
    mode=reply.result;
    api.warn();
    info.replaceChildren();
    if(mode.message) info.append(node('p',mode.message));
    if(mode.operations)info.append(node('strong','Một bill gồm tên, điện thoại và địa chỉ giao hàng. Tắt tự in trên FLive trước khi bật ở đây.','print-warning'));
    if(mode.hardware) {
      info.append(node('strong',mode.practice?'Thử thiết bị · Máy thật sẽ in một tờ mẫu':'In thử gửi một tờ dữ liệu mẫu tới máy đã chọn.','print-warning'));
      info.append(hint('Kiểm tra máy tại Printers & scanners trên máy chạy ứng dụng và in trang thử Windows. Nếu máy nối USB với máy khác, chạy ứng dụng ở đó hoặc dùng hàng đợi mạng được cấp quyền.'));
    } else if(mode.practice) info.append(hint('Chưa kiểm chứng máy thật. Chỉ mô phỏng trong phiên này.'));
    proof.textContent=mode.hardware?'Đã nhận tờ thử và kiểm tra dấu tiếng Việt, số tiền, hai mép':'Đã kiểm tra dấu tiếng Việt, số tiền và hai mép trên bản mô phỏng';
    device.replaceChildren();
    option(device,'Chọn máy in','');
    for(const d of mode.devices) {
      option(device,d.name+' · '+(d.blocked?'Không hỗ trợ':devices[d.status]),d.id);
      device.lastElementChild.disabled=!available(d);
    }
    const saved=mode.devices.find(d=>sameDevice(d) && available(d));
    if(saved) device.value=saved.id;
    else if(mode.config) info.append(node('p','Không tìm thấy máy đã lưu hoặc trình điều khiển đã đổi. Kiểm tra lại và in thử trước khi thiết lập máy khác.','print-warning'));
    columns.hidden=false;
    pick();
    follow();
  }

  function pick() {
    const d=selected();
    paper.value=String((sameDevice(d)?mode.config.paper:d?.paper)??(d?.simulated?80:''));
    update(true);
  }
  function update(reset) {
    const d=selected(),job=mode.test;
    const current=sameDevice(d) && enabled(mode) && mode.config.paper===+paper.value;
    const matches=d && job?.deviceId===d.id && job.paper===+paper.value;
    const passed=matches && ready(d) && !job.code && (d.simulated?job.state==='simulated':job.state==='sent');
    if(reset || !passed) verified.checked=false;
    if(!verified.checked) auto.checked=!!current;
    autoStatus(summary,mode);
    pause.hidden=!mode.config?.enabled;
    if(!pause.hidden && mode.hardware) summary.append(hint('Tạm dừng không thu hồi lệnh đã giao cho Windows.'));
    driver.replaceChildren();
    if(d) {
      driver.append(node('strong',d.name),hint('Trình điều khiển · '+d.driver+' · '+devices[d.status]));
      if(d.paper) driver.append(hint('Khổ giấy Windows nhận diện · '+d.paper+' mm'));
      if(!d.paper && !d.simulated) driver.append(hint('Windows chưa báo khổ. Xem thông số trên cuộn giấy hoặc trong tùy chọn máy in.'));
      if(d.paper && d.paper!==+paper.value) driver.append(node('p','Chọn đúng khổ giấy đã cài cho máy in.','print-warning'));
    }
    device.disabled=pending(job) || !mode.devices.some(available);
    paper.disabled=!d || pending(job);
    test.disabled=!ready(d) || pending(job);
    proofLabel.hidden=save.hidden=!!current;
    verified.disabled=!passed || current;
    auto.disabled=!verified.checked || current;
    save.disabled=!verified.checked || !auto.checked || !passed || current;
    if(matches || pending(job) || job?.code && !d) {
      jobStatus(result,job);
      if(job.rows && printout.dataset.job!==job.id) {
        printout.dataset.job=job.id;
        printout.replaceChildren(simulation(job));
      }
    } else {
      delete result.dataset.state;
      result.textContent='Chọn máy và khổ giấy, rồi bấm In thử.';
    }
    printout.hidden=!matches || !job?.rows;
  }

  function follow(round=0) {
    const job=mode.test;
    if(!job) return;
    api.observed(job);
    const current=turn;
    watch(api,[job],async next=>{
      if(current!==turn) return;
      const reply=await api.request({op:'printer'});
      if(!reply || current!==turn) return;
      if(!reply.ok) return api.warn(reply.message,load);
      if(reply.result.test?.id!==job.id || mode.config?.revision!==reply.result.config?.revision) {
        await load();
        if(columns.isConnected && !columns.hidden) api.warn('Cài đặt hoặc tờ thử đã thay đổi. Kiểm tra lại trước khi lưu.');
        return;
      }
      mode.test=reply.result.test;
      update(false);
      follow(next);
    },round);
  }
  async function sendTest() {
    const d=selected();
    if(!ready(d) || test.disabled) return;
    ++turn;
    test.disabled=true;
    const reply=await api.printAction({op:'printerTest',action:{deviceId:d.id,paper:+paper.value}});
    if(!reply) return;
    if(reply.ok) {
      api.warn();
      mode.test=reply.result;
    } else api.warn(reply.message);
    update(true);
    follow();
  }
  async function enable() {
    if(save.disabled) return;
    const reply=await api.printAction({op:'printerSave',action:{deviceId:device.value,paper:+paper.value,
      enabled:true,verified:true,testId:mode.test.id,revision:mode.config?.revision??0}});
    if(!reply) return;
    if(!reply.ok) return api.warn(reply.message,load);
    mode.config=reply.result;
    update(true);
    api.warn('Đã bật tự in cho các đơn xác nhận tiếp theo.',null,true);
    api.body.scrollTop=0;
  }
  async function stop() {
    const reply=await api.printAction({op:'printerPause',action:{revision:mode.config.revision}});
    if(!reply) return;
    if(!reply.ok) return api.warn(reply.message,load);
    mode.config=reply.result;
    update(true);
    api.warn('Đã tạm dừng tự in.'+(mode.hardware?' Kiểm tra các lệnh đã gửi trong hàng đợi Windows.':''),null,true);
  }
}
