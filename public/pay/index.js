const batches=new Map();
const tabs={shipments:'Vận đơn',cod:'Đối soát COD',qr:'Chuyển khoản & QR',history:'Lịch sử nhận COD',review:'Cần đối chiếu'};
const stages={held:'Đã giữ hàng',released:'Đã nhả hàng',cancelled:'Đã hủy',shipped:'Đã bàn giao',closed:'Đã đóng'};
const qrLabels={pending:'Chờ thanh toán',creating:'Đang tạo',invalid:'Hết hiệu lực',review:'Cần đối chiếu',paid:'Đã nhận'};
const sources={web:'Web',zalo:'Zalo',manual:'Nhập tay',tiktok_live:'TikTok LIVE'};
const e=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const button=(title,action,value='',cls='')=>`<button type="button" class="${cls}" data-${action}="${e(value)}">${e(title)}</button>`;
const field=(label,name,value='',opts='')=>`<label>${e(label)}<input name="${e(name)}" required value="${e(value)}" ${opts}></label>`;
const cash=(label,name,value='',zero=false)=>field(label,name,value,`type="number" step="1" inputmode="numeric" min="${zero?0:1}" max="9007199254740991"`);
const dateInput=()=>field('Lúc thực nhận','at',new Date(Date.now()+7*3600000).toISOString().slice(0,19),'type="datetime-local" step="1"');
const stamp=at=>new Date(at).toLocaleString('vi-VN',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Ho_Chi_Minh'});
const dateValue=at=>at+'+07:00';
const bank=()=>field('Tài khoản nhận','account','','maxlength="80" placeholder="Tên quỹ ngân hàng"')+field('Mã giao dịch','reference','','maxlength="100" autocomplete="off"')+dateInput();
const verified=()=>'<label class="py-check"><input type="checkbox" name="verified" required>Đã đối chiếu và thực nhận tiền trong tài khoản</label>';
const paycode=id=>'DH'+String(id).padStart(6,'0');
function selector(rows,row) {
  return `<label class="py-order">Đơn hàng<select data-choose>${rows.map(o=>`<option value="${o.orderId}" ${o===row?'selected':''}>${o.code} · ${sources[o.source]} · ${e(o.tracking||stages[o.stock]||'Chưa giữ')}</option>`).join('')}</select></label>`;
}
const empty=msg=>`<div class="py-card py-empty"><h2>${e(msg)}</h2>${button('Mở danh sách đơn →','go','orders')}</div>`;
function details(o,m) {
  return `<aside class="py-card py-facts">
    <div class="py-line"><h2>${o.code}</h2>${button('Xem đơn →','order',o.orderId)}</div>
    <p>${e(sources[o.source])} · ${e(stages[o.stock]??'Chưa giữ hàng')}</p>
    ${Object.entries({'Tiền hàng':o.total,'Tiền khách chuyển ròng':o.direct,'Giá trị đã giao':o.delivered,
      'Trả được duyệt':o.approved,'COD đã đối soát':o.gross,'Đã hoàn từ COD':o.refunded,'COD chờ về':o.cod}).map(([k,n])=>
      `<div class="py-line"><span>${k}</span><b>${m(n)}</b></div>`).join('')}
    <div class="py-line py-remaining"><span>Còn phải thu</span><strong>${m(o.due)}</strong></div>
    ${o.parcels.map(p=>`<p><b>${e(p.sku)}</b> · Đang giao ${p.transit} · Đã giao ${p.delivered} · Đang hoàn ${p.returning} · Chờ kiểm ${p.pending} · Đạt ${p.passed} · Lỗi ${p.bad}</p>`).join('')}
    ${o.tracking && o.held && o.requested!==o.due?'<p class="py-warn">Tiền đã thay đổi. Lưu lại vận đơn trước khi giao hãng.</p>':''}
    </aside>`;
}
function shipping(data,row,m) {
  if(!row)return empty('Chưa có đơn xác nhận');
  if(row.deposit)return `<article class="py-card">${selector(data.orders,row)}<h2>Giao hàng</h2>
    <p>${row.deposit.ready&&!row.deposit.review?'Kiểm tra vận đơn và tiền thu hộ ngay trong chi tiết đơn.':'Kiểm tra tình trạng cọc trước khi giao.'}</p>
    ${button('Mở '+row.code,'order',row.orderId,'py-primary')}</article>`;
  const editable=row.held || row.stock==='shipped'&&!row.tracking;
  return `<div class="py-grid"><div class="py-card">
    ${selector(data.orders,row)}
    <form data-form="shipment">
      <h2>Thông tin giao hàng</h2>
      ${editable?`<div class="py-fields">
        ${field('Hãng vận chuyển','carrier',row.carrier,'maxlength="80" placeholder="Tên hãng"')}
        ${field('Mã vận đơn','tracking',row.tracking||row.dispatch,'maxlength="100" placeholder="Mã bàn giao"')}</div>
        <div class="py-line py-remaining"><span>Hãng cần thu hộ</span><strong>${m(row.due)}</strong></div>
        <p>Đã trừ phần khách trả trước. Vận đơn không tự xuất kho hoặc ghi tiền.</p>
        <button class="py-primary">Lưu vận đơn</button>`:
        row.tracking?`<p>${e(row.carrier)} · ${e(row.tracking)}</p><p>Đã cọc khi giao ${m(row.advance)} · Giao hãng thu ${m(row.requested)}</p>`:
        '<p>Đơn chưa giữ đủ hàng hoặc đã hủy. Kiểm tra trong chi tiết đơn trước khi tạo vận đơn.</p>'}
      <div>${button('Giao, nhận hoặc trả hàng →','order',row.orderId)}</div>
    </form></div>${details(row,m)}</div>
    <article class="py-card"><h2>Vận đơn đã lưu</h2>
      ${data.orders.filter(o=>o.tracking).map(o=>`<div class="py-record">
        <span>${button(o.code,'chooseId',o.orderId)} · ${e(o.carrier)} · ${e(o.tracking)}</span>
        <span>${e(stages[o.stock])} · Chờ ${m(o.cod)}</span></div>`).join('')||'<p>Chưa có vận đơn.</p>'}</article>`;
}
function cod(data,id,m) {
  const orders=data.orders.filter(o=>o.tracking && o.status==='confirmed');
  if(!orders.length)return empty('Cần có vận đơn để đối soát')+button('Tạo vận đơn','tab','shipments','py-primary');
  const selectedCarrier=orders.find(o=>o.orderId===id)?.carrier;
  const sorted=orders.sort((a,b)=>Number(b.carrier===selectedCarrier)-Number(a.carrier===selectedCarrier)||
    a.carrier.localeCompare(b.carrier,'vi')||Number(b.orderId===id)-Number(a.orderId===id)||b.cod-a.cod);
  return `<form class="py-card" data-form="preview"><h2>Đợt nhận tiền từ hãng</h2>
    <p>Chọn một hoặc nhiều đơn. Có thể chia một đơn thành nhiều đợt. Phí trừ vào tiền về từng đơn.</p>
    <div class="py-wrap">${sorted.map((o,i)=>`${o.carrier!==sorted[i-1]?.carrier?`<div class="py-line py-carrier">
      <h3>${e(o.carrier)}</h3>${button('Chọn đơn chờ tiền', 'carrier',o.carrier)}</div>`:''}
    <div class="py-batch" data-line="${o.orderId}" data-group="${e(o.carrier)}" data-due="${o.cod}">
      <div><label class="py-check"><input type="checkbox" name="pick" value="${o.orderId}" ${id===o.orderId && o.cod>0?'checked':''}>${o.code} · ${e(o.carrier)}</label>
        <p>${e(o.tracking)} · Còn ${m(o.cod)}</p></div>
      ${cash('Gốc thu hộ','amount',o.cod,true)}${cash('Phí giữ lại','fee',0,true)}
    </div>`).join('')}</div>
    <output class="py-line py-remaining" data-expected></output>
    <small data-kept></small>
    <div class="py-fields py-bank">${bank()}${cash('Thực nhận cả đợt','net','',true)}</div>
    <button class="py-primary">Xem trước đối soát</button></form>
    <div class="py-result"></div>`;
}
function readBatch(form) {
  const values=new FormData(form);
  const items=[...form.querySelectorAll('[data-line]')].filter(l=>l.querySelector('[name=pick]').checked).map(l=>({
    orderId:Number(l.dataset.line),amount:Number(l.querySelector('[name=amount]').value),fee:Number(l.querySelector('[name=fee]').value)}));
  return {items,reference:values.get('reference'),account:values.get('account'),occurredAt:dateValue(values.get('at')),net:Number(values.get('net'))};
}
function preview(p,m) {
  return `<article class="py-card"><h2>Đối chiếu trước khi ghi</h2>
    <div class="py-record"><span>Gốc ${m(p.gross)} · Phí ${m(p.fees)}</span><strong>Dự kiến ${m(p.expected)} · Đã về ${m(p.net)}</strong></div>
    ${p.orders.map(o=>`<section class="py-limit${o.excess?' py-warn':''}">
      <div class="py-record"><strong>${e(o.code)} · ${e(o.tracking)}</strong>
        <b>${o.excess?'Vượt '+m(o.excess):'Sau đợt này còn '+m(o.after)}</b></div>
      <div class="py-line">COD còn thu hiện tại <b>${m(o.before)}</b></div>
      <div class="py-line">Tối đa được ghi tại thời điểm đã chọn <b>${m(o.maximum)}</b></div>
    </section>`).join('')}
    ${p.issues.map(s=>`<p class="py-warn">${e(s)}</p>`).join('')}
    ${p.issues.length?'':`<form data-form="settle">${verified()}<button class="py-primary">Ghi tiền đã nhận</button></form>`}
    <form data-form="flag">${field('Lý do nếu cần kiểm tra thêm','reason',p.issues.length?'Sai lệch khi đối soát':'','maxlength="240"')}
      <button>Đưa vào cần đối chiếu, chưa ghi tiền</button></form>
  </article>`;
}

function qrArea(data,row,m) {
  if(!row)return empty('Chưa có đơn xác nhận');
  const requests=data.requests.filter(r=>r.orderId===row.orderId);
  const current=requests.find(r=>r.state==='pending');
  return `<div class="py-grid"><article class="py-card">
    ${selector(data.orders,row)}
    ${row.deposit?`<h2>Yêu cầu cọc</h2><p>${e(row.deposit.ready&&!row.deposit.review?'Đã đủ điều kiện cọc':'Theo dõi và ghi nhận chuyển khoản tại đơn.')}</p>
      ${button('Mở '+row.code,'order',row.orderId)}`:`<h2>Chuyển khoản thủ công</h2>
    ${row.due>0 && (!row.tracking||row.stock==='held')?
      `<form data-form="manual"><div class="py-fields">${cash('Số tiền', 'amount',row.due)}${bank()}</div>
      ${verified()}<button class="py-primary">Ghi nhận chuyển khoản</button></form>`:
      `<p>${row.due?'Đã bàn giao COD. Kiểm tra trước khi ghi nhận từ đơn gốc.':'Không còn khoản phải thu.'}</p>`}
    <hr><h2>Mã QR theo đơn</h2>
    <p>${e(data.payment.reason)}</p>
    ${data.payment.issuing && row.held && row.due>0 && !current?button('Tạo QR · '+m(row.due),'issue','','py-primary'):''}
    ${!row.held?'<p>Cần giữ hàng để tạo QR.</p>':''}
    `}
    ${requests.map(q=>`<div class="py-record"><span>${m(q.amount)} · ${e(qrLabels[q.state])}</span>
      ${button('Xem yêu cầu','request',q.requestId)}</div>`).join('')}
    <div class="py-result"></div>
    </article>${details(row,m)}</div>`;
}
function showQR(result,m) {
  const sim=result.provider==='practice',local=result.provider==='local';
  const share=result.shareUrl?.startsWith('https://')?result.shareUrl:null;
  return `<section class="py-qr"><h3>${sim?'Mô phỏng':local?'Tại shop':'payOS'} · ${m(result.amount)}</h3>
    <p>${qrLabels[result.state]} · Hạn ${stamp(result.expiresAt)}</p>
    ${result.image?`<img width="220" height="220" alt="${sim?'QR thực hành, không thể thanh toán':'QR payOS'}" src="${e(result.image)}">`:''}
    ${result.checkout?`<a href="${e(result.checkout)}" rel="noopener noreferrer" target="_blank">Mở trang payOS</a>`:''}
    ${share?`<label>Liên kết riêng cho khách<input readonly name="share" autocomplete="off" value="${e(share)}"></label>
      ${button('Sao chép liên kết','copy','','py-primary')}<p>Chỉ gửi cho người đặt đơn. Mã sẽ khóa khi đơn, cọc hoặc lượt giữ thay đổi.</p>`:''}
    ${!local&&result.state!=='paid'?button(sim?'Tra lại từ cổng mô phỏng':'Tra lại từ payOS','sync',result.requestId):''}
    ${sim?`<details open class="py-history"><summary>Công cụ thử · Không chuyển tiền thật</summary><form data-form="simulate"><label>Tình huống thử<select name="kind">
      <option value="ok">Thành công hoặc gửi lại</option><option value="amount">Lệch số tiền</option>
      <option value="signature">Sai chữ ký</option><option value="order">Sai đơn</option>
      <option value="currency">Sai đơn vị tiền</option><option value="status">Chưa thành công</option>
      <option value="link">Sai mã thanh toán</option><option value="missing">Có tiền nhưng thiếu webhook</option></select></label>
      ${field('Tham chiếu mô phỏng','reference','TH-'+result.orderCode,'maxlength="100"')}
      <button class="py-primary">Mô phỏng webhook</button>
      <p>Chọn lại một yêu cầu cũ để thử giao dịch đến muộn. Cùng tham chiếu sẽ không cộng tiền lần hai.</p>
      </form></details>`:''}
    </section>`;
}
function history(data,m) {
  return `<article class="py-card"><h2>Lịch sử đối soát COD</h2><p>Tiền chuyển khoản riêng của khách nằm trong chi tiết đơn.</p>
    ${button('Xuất danh sách cần rà soát thời gian COD','audit')}
    ${data.batches.map(b=>`<details class="py-history"><summary>${e(b.reference)} · ${m(b.net)} · ${stamp(b.occurredAt)}</summary>
      <p>${e(b.account)} · ${e(b.actor)} ghi lúc ${stamp(b.recordedAt)}</p>
      ${b.items.map(i=>`<div class="py-record">${button(paycode(i.orderId),'order',i.orderId)}<span>Gốc ${m(i.amount)} · Phí ${m(i.fee)}</span></div>`).join('')}
      ${button('Mở sổ tài chính →','go','finance')}</details>`).join('')||'<p>Chưa có đợt nhận COD.</p>'}</article>`;
}

function exportAudit(rows) {
  const safe=v=>'"'+String(v).replace(/^[\s]*[=+@-]/u,s=>"'"+s).replaceAll('"','""')+'"';
  const table=[['Mã đợt','Mã đơn','Vận đơn','Thực nhận (giờ Việt Nam)','Vượt lũy kế tại mốc (đ)'],
    ...rows.map(r=>[r.reference,paycode(r.orderId),r.tracking,
      new Date(r.occurredAt).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}),r.excess])];
  const blob=new Blob(['\ufeff'+table.map(cols=>cols.map(safe).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});
  const a=document.createElement('a');
  a.href=URL.createObjectURL(blob);a.download='ra-soat-COD.csv';a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
function reviews(data,m) {
  return `<article class="py-card"><h2>Giao dịch cần đối chiếu</h2>
    <p>Ghi nhận kết quả kiểm tra ở đây không đổi tiền hoặc tự giao hàng. Nếu xác minh có tiền về, ghi đúng ở đơn hoặc đợt COD.</p>
    ${data.reviews.map(v=>`<section class="py-history"><div class="py-record"><strong>${e(v.reference)} · ${v.amount==null?'Chưa rõ số tiền':m(v.amount)}</strong>
      <span>${e(({practice:'Thử nghiệm',payos:'payOS',local:'Chuyển khoản tại shop',cod:'COD'})[v.source])} · ${stamp(v.at)}</span></div>
      <p>${e(v.reason)}</p>
      ${v.orderId?button('Mở '+paycode(v.orderId),'order',v.orderId):''}
      ${v.detail.items?.map(i=>`<div>${button(paycode(i.orderId),'order',i.orderId)} · ${m(i.amount)} · Phí ${m(i.fee)}</div>`).join('')||''}
      ${v.state==='review'&&v.source!=='cod'&&data.orders.some(o=>o.orderId===v.orderId&&o.deposit)?
        '<p>Mở đơn để đối chiếu báo có. Chỉ ghi tiền khi khớp chứng từ.</p>':
        v.state==='review'?`<form data-form="resolve" data-id="${e(v.id)}">${field('Kết quả đối chiếu và chứng từ liên quan','reason','','maxlength="240"')}
        <button>Đánh dấu đã kiểm tra</button></form>`:`<p>Đã kiểm tra · ${e(v.actor)} · ${e(v.decision)}</p>`}
    </section>`).join('')||'<p>Chưa có giao dịch cần kiểm tra.</p>'}</article>`;
}

export async function render(root,api,onFinanceTab) {
  const host=document.createElement('div');host.className='py-pay';root.replaceChildren(host);
  const m=n=>api.money(n);
  let active=Object.hasOwn(tabs,api.params?.tab)?api.params.tab:'shipments',selection=Number(api.params?.orderId);
  let data,row,plan,request,busy=false;
  const keys=new Map();
  const batchKey=JSON.stringify([api.shop,api.room,api.actor]);
  const info=msg=>{const s=host.querySelector('[role=status]');s.textContent=msg;s.scrollIntoView({block:'nearest'});};
  async function act(fn) {
    if(busy)return;
    busy=true;host.setAttribute('aria-busy','true');host.inert=true;
    try {await fn();}
    catch(error) {info(error.message||'Chưa thể lưu. Kiểm tra kết nối rồi gửi lại.');}
    finally {busy=false;host.inert=false;host.removeAttribute('aria-busy');}
  }
  async function write(op,obj) {
    const key=JSON.stringify([op,obj]);
    if(!keys.has(key))keys.set(key,crypto.randomUUID());
    const result=await api.call('pay',op,obj,keys.get(key));
    keys.delete(key);return result;
  }
  function paint(message) {
    row=data.orders.find(o=>o.orderId===selection)??data.orders.find(o=>o.status==='confirmed')??data.orders[0];
    const pending=data.reviews.filter(v=>v.state==='review').length;
    const count=data.orders.filter(o=>o.cod>0).length;
    plan=request=null;
    host.innerHTML=`<div class="py-head"><div><b>${count} vận đơn chờ tiền</b> · ${pending} cần kiểm tra</div>${button('Làm mới','reload')}</div>
      <nav aria-label="Thanh toán">${Object.entries(tabs).filter(([k])=>!onFinanceTab || !['cod','review'].includes(k))
        .map(([k,v])=>button(v,'tab',k,k===active?'py-selected':'')).join('')}</nav>
      <p role="status"></p>${active==='shipments'?shipping(data,row,m):active==='cod'?cod(data,selection,m):
        active==='qr'?qrArea(data,row,m):active==='history'?history(data,m):reviews(data,m)}`;
    onFinanceTab?.(active,tabs[active],selection);
    const form=host.querySelector('[data-form=preview]');
    if(form){
      const draft=batches.get(batchKey);
      if(draft){
        const chosen=form.querySelector('[name=pick]:checked');
        if(!chosen||draft.items.some(line=>line.id===chosen.value&&line.pick)){
          let changed=false;
          for(const item of draft.items){
            const line=form.querySelector('[data-line="'+item.id+'"]');
            if(!line||line.dataset.due!==item.due){
              changed=true;
              if(line)line.querySelector('[name=pick]').checked=false;
              continue;
            }
            line.querySelector('[name=pick]').checked=item.pick;
            line.querySelector('[name=amount]').value=item.amount;
            line.querySelector('[name=fee]').value=item.fee;
          }
          for(const [key,value] of Object.entries(draft.fields))form.elements[key].value=value;
          form.querySelector('[data-kept]').textContent=changed?'Số dư đã đổi. Kiểm tra lại từng dòng trước khi ghi.':'Đã mở nháp trong tab này. Chưa ghi sổ.';
        }
      }
      updateExpected();
    }
    if(message)info(message);
  }
  async function load(message) {
    data=await api.call('pay','snapshot');paint(message);
  }
  function result(html) {
    const box=host.querySelector('.py-result');box.innerHTML=html;
    box.scrollIntoView({behavior:'smooth',block:'nearest'});
  }
  host.onchange=ev=>{
    if(ev.target.matches('[data-choose]')) {selection=Number(ev.target.value);paint();}
  };
  function updateExpected(remember=false){
    const form=host.querySelector('[data-form=preview]');
    if(!form)return;
    const {items}=readBatch(form);
    const gross=items.reduce((n,l)=>n+l.amount,0),fees=items.reduce((n,l)=>n+l.fee,0);
    const net=gross-fees;
    if(remember){
      const lines=[...form.querySelectorAll('[data-line]')].map(line=>({
        id:line.dataset.line,due:line.dataset.due,pick:line.querySelector('[name=pick]').checked,
        amount:line.querySelector('[name=amount]').value,fee:line.querySelector('[name=fee]').value}));
      const fields=Object.fromEntries(['account','at','net','reference'].map(k=>[k,form.elements[k].value]));
      batches.set(batchKey,{items:lines,fields});
      form.querySelector('[data-kept]').textContent='Đã giữ nháp trong tab này. Chưa ghi sổ.';
    }
    if(![gross,fees,net].every(Number.isSafeInteger)){
      form.querySelector('[data-expected]').textContent='Kiểm tra số tiền nguyên đồng của từng vận đơn.';
      return;
    }
    form.querySelector('[data-expected]').textContent=items.length+' đơn · Gốc '+m(gross)+' · Phí '+m(fees)+' · Ròng dự kiến '+m(net);
    form.elements.net.placeholder=m(net);
  }
  host.oninput=ev=>{
    if(ev.target.closest('[data-form=preview]'))updateExpected(true);
    if(ev.target.closest('[data-form=preview]') && plan){plan=null;result('');}
  };
  host.onclick=ev=>{
    const btn=ev.target.closest('button[type=button]');if(!btn)return;
    const d=btn.dataset;
    act(async()=>{
      if(d.carrier){
        const picks=[...host.querySelectorAll('[data-line]')].filter(l=>l.dataset.group===d.carrier&&+l.dataset.due>0)
          .map(l=>l.querySelector('[name=pick]'));
        if(!picks.length)return info('Hãng này chưa có khoản chờ đối soát.');
        const selected=picks.every(p=>p.checked);
        for(const input of picks)input.checked=!selected;
        btn.textContent=selected?'Chọn đơn chờ tiền':'Bỏ chọn các đơn của hãng';
        if(plan){plan=null;result('');}
        updateExpected(true);
      }
      if(d.tab){active=d.tab;if(row)selection=row.orderId;paint();}
      if(d.order)api.go('order',{id:Number(d.order)});
      if(d.go)api.go(d.go);
      if(d.chooseId){selection=Number(d.chooseId);paint();host.scrollIntoView({block:'start'});}
      if(d.reload!=null)await load();
      if(d.audit!=null) {
        const rows=await api.call('pay','codAudit',{});
        if(rows.length)exportAudit(rows);
        info(rows.length?'Đã xuất '+rows.length+' dòng cần đối chiếu. Không thay đổi chứng từ.':'Không có đợt COD vượt hạn mức tại lúc ghi.');
      }
      if(d.copy!=null) {
        const latest=await api.call('pay','qrView',{requestId:request});
        if(!latest.shareUrl?.startsWith('https://')){
          await load(latest.state==='paid'?'Đã nhận tiền. Không cần gửi lại liên kết.':'Yêu cầu đã hết hiệu lực.');
          return;
        }
        try {await navigator.clipboard.writeText(latest.shareUrl);info('Đã sao chép liên kết riêng cho khách.');}
        catch {host.querySelector('[name=share]').select();info('Chọn sao chép trên thiết bị của bạn.');}
      }
      if(d.sync) {
        const status=await write('reconcile',{requestId:d.sync});
        await load(status.reason);
      }
      if(d.issue!=null || d.request) {
        const qr=d.request?await api.call('pay','qrView',{requestId:d.request}):
          await write('qr',{orderId:row.orderId,version:row.version});
        // Sau webhook ở tab khác, cập nhật cả số cảnh báo và dòng yêu cầu cùng chi tiết.
        if(d.issue!=null || data.requests.find(r=>r.requestId===d.request)?.state!==qr.state)await load();
        request=qr.requestId;result(showQR(qr,m));
      }
    });
  };
  host.onsubmit=ev=>{
    ev.preventDefault();
    const form=ev.target,op=form.dataset.form,values=Object.fromEntries(new FormData(form));
    act(async()=>{
      if(op==='shipment') {
        await write(op,{...values,amount:row.due,orderId:row.orderId,version:row.shipmentVersion??0,orderVersion:row.version});
        await load('Đã lưu vận đơn. Khi bàn giao hãy dùng đúng mã vận đơn trên phiếu kho.');
      }
      if(op==='preview') {
        const draft=readBatch(form);
        const response=await api.call('pay',op,draft);
        plan={...draft,revision:response.revision};result(preview(response,m));
      }
      if(op==='settle'||op==='flag') {
        if(!plan)throw new Error('Hãy xem trước đợt đối soát.');
        const res=await write(op,op==='flag'?{...plan,reason:values.reason}:plan);
        batches.delete(batchKey);
        active=op==='flag'?'review':'history';
        await load(op==='flag'?'Đã đưa vào cần đối chiếu. Chưa ghi tiền.':res.replayed?'Đợt này đã ghi trước đó.':'Đã ghi nhận tiền về.');
      }
      if(op==='resolve') {
        await write(op,{eventId:form.dataset.id,reason:values.reason});await load('Đã lưu kết quả kiểm tra.');
      }
      if(op==='manual') {
        await write(op,{orderId:row.orderId,version:row.version,account:values.account,reference:values.reference,
          amount:Number(values.amount),verified:!!values.verified,occurredAt:dateValue(values.at)});
        await load('Đã ghi biên nhận vào đơn và sổ quỹ.');
      }
      if(op==='simulate') {
        const res=await write(op,{...values,requestId:request});
        await load(res.replayed?'Đã nhận sự kiện này. Không ghi thêm.':res.reason);
      }
    });
  };
  await load();
  if(active==='qr'&&selection&&row?.deposit){
    const current=data.requests.find(r=>r.orderId===selection&&r.purpose==='deposit');
    if(current){
      request=current.requestId;
      result(showQR(await api.call('pay','qrView',{requestId:request}),m));
    }
  }
}
