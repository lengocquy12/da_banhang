import {amount,signed,when,local,el,box,row,grid,stack,card,title,text,notice,strong,
  heading,field,metric,pair,detail,button,input,moneyField,orderCode,types} from './ui.js';

function exportDay(report,values) {
  const table=[['Ngày Việt Nam',report.day],['Tài khoản','Đầu ngày','Thu','Chi','Chuyển quỹ','Hoàn khách',
    'Chủ rút','Theo sổ','Thực đếm','Lệch']];
  for(const a of report.accounts) {
    const actual=values[a.key];
    table.push([a.name,a.opening,a.received,a.spent,a.transfer,a.refund,a.withdraw,a.expected,
      actual,actual===''?'':String(BigInt(actual)-BigInt(a.expected))]);
  }
  table.push([],['COD cuối ngày',report.cod],['Vốn đang giao',report.transit],
    ['Đơn chưa xong lúc xem',report.orders.length],['Cần đối chiếu lúc xem',report.payments.length+report.review.length],
    [],['Mã nguồn','Chứng từ','Loại','Tham chiếu','Ngày phát sinh','Ngày ghi sổ','Tiền thực']);
  for(const d of report.documents)table.push([d.key,d.document,types[d.type],d.reference,when(d.at),when(d.recordedAt),d.amount]);
  const safe=v=>{
    const s=String(v??'');
    return '"'+(/^\s*[=+@-]/.test(s) && !/^-?\d+$/.test(s)?"'":'')+s.replaceAll('"','""')+'"';
  };
  const blob=new Blob(['\ufeff'+table.map(cols=>cols.map(safe).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});
  const link=el('a');
  link.href=URL.createObjectURL(blob);
  link.download='kiem-dem-'+report.day+'.csv';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
}

export function daily({model,show,api,read,guard,message},params) {
  const today=local().slice(0,10),day=input('day',params.day??today,'date');
  day.min=local(model.opening.asOf).slice(0,10);day.max=today;
  const content=stack(text('Đang đọc sổ…'));
  const controls=card(heading('Đối chiếu cuối ngày',button('Làm mới',()=>show('day',{day:day.value}),'fn-sub')),
    field('Ngày kiểm đếm theo giờ Việt Nam',day),
    text('Đối chiếu theo ngày phát sinh. Chi, hoàn và rút mang dấu trừ. Kiểm đếm không tạo thu chi.'));
  let idempotent;
  const load=guard(async()=>{
    const selected=day.value;
    const data=await read('day',{day:selected});
    if(!content.isConnected || selected!==day.value)return;
    const inputs=new Map(),form=stack(),history=data.history,latest=history[0];
    if(data.reopened)form.append(notice('Sổ đã thay đổi sau lần đếm '+data.revision+
      '. Có '+data.added.length+' chứng từ bổ sung. Kiểm tra lại cả số đầu ngày. Không ghi đè lần đếm cũ.'));
    const values=()=>Object.fromEntries([...inputs].map(([key,field])=>[key,field.value]));
    for(const a of data.accounts) {
      const actual=moneyField('actual',!data.reopened?latest?.report.counts.find(c=>c.key===a.key)?.actual:'','Chưa đếm');
      const difference=box('fn-note');
      inputs.set(a.key,actual);
      actual.oninput=()=>{
        const valid=actual.value!=='' && /^\d+$/.test(actual.value) && actual.validity.valid;
        const delta=valid?BigInt(actual.value)-BigInt(a.expected):null;
        difference.className=delta?'fn-notice':'fn-note';
        difference.textContent=!valid?'Nhập số thực đếm theo đồng.':delta?'Lệch '+signed(delta):'Khớp sổ';
      };
      actual.oninput();
      form.append(card(heading(a.name,strong('Theo sổ '+amount(a.expected))),
        grid(metric('Đầu ngày',a.opening),metric('Thu',a.received),metric('Chi',a.spent),
          metric('Chuyển quỹ',a.transfer),metric('Hoàn khách',a.refund),metric('Chủ rút',a.withdraw)),
        field('Thực đếm '+a.name+' (đ)',actual),difference));
    }
    const note=input('countNote','','text','Chứng từ, nguyên nhân chênh lệch hoặc việc cần làm');
    note.maxLength=500;
    const save=guard(async()=>{
      const actual=values();
      const fields={day:selected,stamp:data.stamp,revision:data.revision,actual,note:note.value};
      const body=JSON.stringify(fields);
      if(idempotent?.body!==body)idempotent={body,id:crypto.randomUUID()};
      form.inert=true;
      try {
        const out=await api.call('finance','count',fields,idempotent.id);
        await load();
        message('Đã lưu lần kiểm đếm '+out.revision+'. Tiền trong sổ giữ nguyên.');
      } finally {form.inert=false;}
    });
    const exportCurrent=guard(async()=>{
      if([...inputs.values()].some(i=>i.value!=='' && (!/^\d+$/.test(i.value) || !i.validity.valid)))
        throw new Error('Kiểm tra số đếm trước khi xuất.');
      exportDay(data,values());
    });
    form.append(card(field('Ghi chú khi có chênh lệch',note),row(button('Lưu kiểm đếm',save,'fn-primary'),
      button('Xuất bảng đối chiếu',exportCurrent))));
    const docs=entries=>entries.map(d=>button([d.document||d.key,d.reference,d.order&&orderCode(d.order),
      when(d.at),d.late&&'Ghi muộn'].filter(Boolean).join(' · '),()=>api.go('finance',{tab:'ledger',key:d.key}),'fn-sub'));
    const checks=card(heading('Cần theo dõi'),grid(metric('COD cuối ngày',data.cod),metric('Vốn đang giao cuối ngày',data.transit)),
      text('Tình trạng hiện tại, kể cả nghiệp vụ sau ngày đang xem'),
      pair('COD chưa nhận',amount(data.codNow)),pair('Hàng đang giao',amount(data.transitNow)),
      detail('Đơn chưa xong · '+data.orders.length,...data.orders.map(o=>button(orderCode(o.id),
        ()=>api.go('order',{id:o.id}),'fn-sub'))),
      detail('Cần đối chiếu · '+(data.payments.length+data.review.length),...data.payments.map(p=>button(p.reason,
        ()=>api.go('pay',{tab:'review'}),'fn-sub')),...data.review.map(r=>button(r.message,
        ()=>show('debts',{key:r.key}),'fn-sub'))),...data.missing.map(text));
    const historyPanel=card(title('Nhật ký kiểm đếm'),
      history.length?null:text('Chưa có lần kiểm đếm nào.'),
      ...history.map(h=>detail('Lần '+h.revision+' · '+when(h.recordedAt)+' · '+h.actor,
        ...h.report.accounts.map(a=>{
          const c=h.report.counts.find(c=>c.key===a.key);
          return pair(a.name+' · Đếm '+amount(c.actual),'Sổ '+amount(a.expected)+' · Lệch '+signed(c.difference));
        }),text(h.report.note),button('Xuất lần '+h.revision,()=>exportDay(h.report,
          Object.fromEntries(h.report.counts.map(c=>[c.key,c.actual]))),'fn-sub'))));
    content.replaceChildren(form,checks,card(title('Chứng từ trong ngày'),
      data.added.length?detail('Bổ sung sau khi đếm · '+data.added.length,...docs(data.added)):null,
      detail('Tất cả · '+data.documents.length,...docs(data.documents))),historyPanel);
  });
  day.onchange=()=>{content.replaceChildren();load();};
  load();
  return stack(controls,content);
}
