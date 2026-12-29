import {io} from '/socket-client.js';
import {date,esc,send} from './ui.js';
import {money,describe,shopPrice} from '../rules.js';
import {packable,held,needsReview} from './deposit.js';

// Các lệnh tác động lên kho và điều chỉnh dùng lại giao thức của màn hình LIVE.
// Chỉ kết nối khi chủ shop bấm ghi. Không tham gia phòng hay mở nguồn bình luận.
export function command(api,o,op,data){
  const call=async(group,op,data,id)=>{
    const auth=api.practice?{room:api.room,device:localStorage.getItem('shop.device')}:{csrf:api.csrf};
    const socket=io({transports:['websocket'],forceNew:true,autoConnect:false,reconnection:false,auth});
    try{
      const token=await new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>reject(Error('Chưa kết nối được. Giữ nguyên phiếu để thử lại.')),9000);
        socket.once('manager:access',access=>{
          clearTimeout(timer);
          if(!access.token||group==='stock'&&!access.inventory)reject(Error('Cần quyền chủ shop.'));
          else resolve(access.token);
        });
        socket.once('connect_error',()=>{clearTimeout(timer);reject(Error('Kiểm tra kết nối và phiên đăng nhập.'));});
        socket.connect();
      });
      const payload=group==='stock'?{action:{id,op,data}}:{roomId:o.roomId,customer:o.customer,
        action:{id,op,data,version:o.version,draftVersion:o.draftVersion}};
      const result=await socket.timeout(12000).emitWithAck(group+':request',{token,op:'write',...payload})
        .catch(()=>{throw Error('Chưa nhận phản hồi. Giữ nguyên phiếu và thử lại để đối chiếu.');});
      if(!result?.ok)throw Object.assign(Error(result?.message||'Không ghi được phiếu.'),{code:result?.code});
      return result.result;
    }finally{socket.disconnect();}
  };
  return send({...api,actor:JSON.stringify([api.actor,o.roomId,o.customer,o.version,o.draftVersion]),call},
    op==='delivery'?'stock':'manager',op,data);
}

const field=(label,name,value='',attrs='')=>`<label>${label}<input name="${name}" value="${esc(value)}" required ${attrs}></label>`;
const check=label=>`<label class="ds-check"><input type="checkbox" name="verified" required>${label}</label>`;
const reason=title=>field(title,'reason','','maxlength="240"');
const moment=(title,at='')=>field(title+' · Giờ Việt Nam','at',at,'type="datetime-local" step="1"');
const sum=(label,n,max)=>field(label,'amount',n,`type="number" min="1" step="1" max="${max}" inputmode="numeric"`);
const ref=()=>field('Mã giao dịch','reference','','maxlength="100" autocomplete="off"');
const carrierKey=api=>'desk.carrier.'+JSON.stringify([api.shop,api.room,api.actor]);
const form=(name,fields,label,primary=false)=>`<form autocomplete="off" class="ds-form" data-command="${name}">
  ${fields}<button class="ds-btn${primary?' ds-primary':''}">${label}</button></form>`;
const more=(title,content,open=false)=>`<details class="ds-more" ${open?'open':''}><summary>${title}</summary>${content}</details>`;

function transferForm(o,op,label,signal,index){
  const d=o.deposit;
  const resume=op==='continueOrder',review=op==='reviewReceipt';
  const n=signal?.amount??(d.missing||'');
  // Gợi ý giờ trên báo có để chủ shop so với sao kê. Không dùng giờ mở đơn.
  const at=signal&&!signal.missing?Date.parse(signal.occurredAt):NaN;
  const local=Number.isFinite(at)?new Date(at+7*3600000).toISOString().slice(0,19):'';
  const cash=sum('Số tiền thực nhận (đ)',n,Number.MAX_SAFE_INTEGER);
  const late=resume?`<label hidden class="ds-check ds-full" data-late><input name="acceptLate" type="checkbox">
    Tiền về sau hạn. Tôi đồng ý tiếp tục đơn với khoản chuyển muộn này.</label>`:'';
  const key=index==null?op:op+'-'+index;
  return form(key,cash+field('Tài khoản nhận','account',d.account,'readonly')+
    field('Mã giao dịch','reference',signal?.reference,'maxlength="100" autocomplete="off"')+
    moment('Lúc thực nhận',local)+'<output class="ds-full" data-transfer-preview></output>'+
    (resume||review?reason('Lý do xác nhận'):'')+late+
    check(resume?'Đã kiểm hàng giữ và đối chiếu báo có':'Đã đối chiếu báo có, tài khoản và số thực nhận'),label);
}

function reconcilePanel(o){
  const d=o.deposit,signals=o.signals??[];
  const canMatch=v=>!v.excess&&!v.issuance&&v.amount>0&&v.reference!=='Chưa rõ'&&(v.requestId||v.missing);
  const blocked=signals.some(s=>s.lookupIssue||s.source==='payos'&&s.issuance);
  const cards=signals.map((v,i)=>{
    if(v.lookupIssue)return `<p class="ds-warn">${esc(v.reason)} Tra lại mã payOS. Không ghi theo tổng.</p>`;
    const issue=v.issuance&&v.source==='payos';
    const excess=v.excess?'<p class="ds-warn">Vượt nợ '+money(Number(v.excess))+'. Chưa ghi tiền hay tự hoàn.</p>':'';
    const warning=`<p><b>${esc(v.reference)} · ${v.amount?money(v.amount):'Cần xác minh số tiền'}</b><br>${esc(v.reason)}</p>`;
    const unrelated=v.issuance?'Đã kiểm tra mã cũ':'Khoản này không thuộc đơn';
    const match=signals.length>1&&held(o)&&!o.refund&&!blocked&&canMatch(v)?
      more('Xác minh khoản chuyển này',transferForm(o,d.expiredHold?'continueOrder':'reviewReceipt','Xác nhận khoản thuộc đơn',v,i)):'';
    return warning+excess+match+(v.note?'<small>'+esc(v.note)+'</small>':'')+
      (issue?'<p>Tra lại yêu cầu tại cổng trước khi tiếp tục.</p>':
        more(unrelated,form('resolve-'+i,reason('Lý do và chứng từ')+check(v.issuance?
          'Đã kiểm tra mã cũ và sao kê':'Đã xác minh khoản này không thuộc đơn'),unrelated)));
  });
  const [v]=signals;
  const remaining=signals.filter(canMatch).length;
  const batch=signals.filter(s=>s.batch).length;
  if(batch>1)cards.unshift(`<p><b>${batch} khoản payOS</b> · So từng mã với sao kê. Không ghi thêm khoản tổng.</p>`);
  if(d.ready&&!d.waived&&remaining)cards.unshift(`<p>Đã đủ cọc. Còn ${remaining} khoản cần đối chiếu trước khi soạn hoặc giao.</p>`);
  if(d.mode==='payos'&&d.requestId)cards.push(form('lookup','','Tra lại mã cũ trên payOS'));
  if(held(o)&&!o.refund&&(signals.length===1&&canMatch(v)||!signals.length&&d.expiredHold&&d.received)){
    if(d.expiredHold){
      const renew=d.mode==='local'?'<small>Ảnh VietQR đã lưu vẫn có thể chuyển tiền. Kiểm tra sao kê trước khi ghi nhận. Không cấp thêm ảnh.</small>':
        !signals.length?more('Chưa nhận nốt · Giữ hàng thêm',form('renew',
        reason('Lý do giữ tiếp')+check('Đã kiểm hàng, sao kê và xác minh mã trước đã dừng'),
        'Giữ tiếp và tạo mã '+money(d.missing))):'';
      cards.push(more('Tiếp tục đơn','<p>Đối chiếu theo giờ tiền về trên sao kê. Không dùng giờ nhập sổ.</p>'+
        transferForm(o,'continueOrder','Xác nhận và tiếp tục đơn',v)+renew));
    }else{
      cards.push(more('Xác minh khoản chuyển thuộc đơn',
        '<p>Đối chiếu sao kê. Nếu đã có biên nhận khớp, hệ thống chỉ liên kết chứng từ.</p>'+
        transferForm(o,'reviewReceipt','Xác nhận khoản thuộc đơn',v)));
    }
  }
  return cards.join('');
}

export function receiving(o){
  const d=o.deposit;
  if(!d)return '';
  if(d.review)return reconcilePanel(o);
  if(!held(o)||!d.missing||d.waived||o.refund>0||d.expiredHold)return '';
  return more('Đã nhận chuyển khoản · Ghi tay',transferForm(o,'manual','Ghi nhận chuyển khoản')+
    '<small>Kiểm tra sao kê trên tài khoản của shop. Ảnh chụp từ khách chưa đủ để ghi tiền.</small>');
}

function shipment(o,api) {
  const s=o.stock,p=o.shipment;
  if(!s||o.status!=='confirmed'||!['held','shipped'].includes(s.state))return '';
  const ready=packable(o)&&o.stage==='ready';
  const moved=s.state==='shipped',editing=ready||moved&&!p;
  const outOfDate=!!p&&!moved&&Number(p.amount)!==o.due;
  const tasks=[];
  if(p)tasks.push(`<p>${esc(p.carrier)} · ${esc(p.tracking)} · Thu hộ ${money(p.amount)}</p>`);
  if(outOfDate)tasks.push(`<p class="ds-warn">Số thu hộ đã đổi thành ${money(o.due)}. Sửa tại hãng và cập nhật vận đơn trước khi bàn giao.</p>`);
  if(editing){
    const inputs=field('Hãng vận chuyển','carrier',p?.carrier||sessionStorage.getItem(carrierKey(api))||'','maxlength="80"')+
      field('Mã vận đơn','tracking',p?.tracking||s.dispatch,'maxlength="100" placeholder="Dán hoặc quét mã"')+
      `<b class="ds-full">Hãng thu hộ ${money(o.due)}</b>`;
    const edit=form('shipment',inputs,'Lưu vận đơn',!p||outOfDate);
    tasks.push(!p||outOfDate?edit:more('Sửa vận đơn',edit));
  }
  if(p&&ready&&!outOfDate)tasks.push(form('ship',
    field('Mã bàn giao','source',p.tracking,'maxlength="100"')+check('Đã giao hàng cho hãng'),'Ghi bàn giao',true));
  if(moved&&s.parcels.some(p=>p.transit))tasks.push(form('deliver',
    field('Mã chứng từ giao thành công','source','','maxlength="100"')+
    check('Khách đã nhận toàn bộ phần đang giao'),'Ghi giao thành công',true));
  if(p&&moved&&o.due>0&&s.parcels.some(p=>p.delivered))tasks.push(
    '<p>Đã giao. Đối soát tiền hãng theo bảng kê khi tài khoản đã báo có.</p><button class="ds-btn" data-cod>Đối soát COD</button>');
  return tasks.length?`<section class="ds-card"><h2>Giao hàng</h2>${tasks.join('')}</section>`:'';
}

const parcelSteps={deliver:['transit','Giao một phần'],fail:['transit','Giao thất bại'],return:['delivered','Khách trả hàng'],
  receive:['returning','Đã nhận kiện hoàn'],inspect:['pending','Kiểm hàng hoàn']};
function returns(o) {
  const panels=[];
  for(const p of o.stock?.parcels||[]){
    const actions=[];
    for(const [op,[from,title]] of Object.entries(parcelSteps)){
      if(!p[from])continue;
      const max=p[from],qual=op==='inspect';
      const fields=qual?field('Đạt','good',0,`type="number" min="0" max="${max}"`)+field('Lỗi','bad',0,`type="number" min="0" max="${max}"`):
        field('Số lượng','quantity',max,`type="number" min="1" max="${max}"`);
      const details=fields+field('Mã chứng từ','source','','maxlength="100"')+
        (['return','fail'].includes(op)?reason('Lý do trả'):'')+check('Đã kiểm tra thực tế và đối chiếu chứng từ');
      actions.push(more(title,form('parcel-'+op+'-'+p.id,details,'Xác nhận '+title.toLowerCase())));
    }
    panels.push(`<div class="ds-parcel"><h3>${esc(p.sku)} · Dòng ${p.position}</h3>
      <p>Đang giao ${p.transit} · Đã giao ${p.delivered} · Đang hoàn ${p.returning} · Chờ kiểm ${p.pending} · Đạt ${p.passed} · Lỗi ${p.bad}</p>
      ${actions.join('')}</div>`);
  }
  for(const [i,r] of o.returns.entries()){
    const value=r.price*r.quantity,after=o.total-o.returned-o.net-value;
    const line=`${r.op==='fail'?'Giao thất bại':'Khách trả'} · ${esc(r.sku)} × ${r.quantity} · ${money(value)}`;
    const preview=`<p>Kho #${r.number} · ${esc(r.source)} · ${date(r.occurredAt)}</p>`;
    panels.push(r.approved?`<p>${line} · Đã duyệt</p>${preview}`:
      more('Duyệt giá trị trả · '+line,preview+
        `<p>Giảm ${money(value)} · Sau duyệt ${after<0?'cần hoàn ':'còn thu '}${money(Math.abs(after))}. Chưa trả tiền cho khách.</p>`+
        form('approve-'+i,reason('Lý do duyệt')+check('Đã kiểm tra giá trị trả'),'Xác nhận duyệt')));
  }
  if(o.refund>0){
    const sources=[...o.payments.filter(p=>p.direction==='in'&&p.remaining>0).map(p=>({...p,kind:'receipt'})),
      ...o.allocations.filter(a=>Number(a.remaining)>0).map(a=>({...a,kind:'cod'}))];
    if(sources.length){
      const fields=`<label class="ds-full">Khoản thu gốc<select name="origin">${sources.map(p=>
        `<option value="${p.kind}-${p.id}" data-limit="${p.remaining}">${p.kind==='cod'?'Đợt COD':'Biên nhận'} · ${esc(p.reference)} · ${money(p.remaining)}</option>`).join('')}</select></label>`+
        sum('Tiền đã hoàn (đ)',Math.min(o.refund,sources[0].remaining),o.refund)+field('Tài khoản chi','account','','maxlength="80"')+
        ref()+moment('Lúc thực hoàn')+reason('Lý do hoàn')+check('Đã chuyển tiền cho khách');
      panels.push(more('Ghi hoàn tiền · Còn '+money(o.refund),form('refund',fields,'Ghi khoản đã hoàn'),true));
    }
  }
  return !panels.length?'':`<section class="ds-card" data-returns><h2>Giao từng phần, trả và hoàn</h2>
    <p class="ds-muted">Nhận kiện, kiểm hàng, duyệt giá trị và ghi khoản đã hoàn là các bước riêng. Chỉ hàng đã kiểm đạt mới bán lại.</p>
    ${panels.join('')}</section>`;
}

export function other(o,api){
  const d=o.deposit;
  const actions=[];
  if(d?.ready&&!d.temporary&&held(o)&&!needsReview(o)&&o.due>0&&!(o.stock.overdue&&d.waived)&&
    !o.payments.some(p=>p.direction==='out'))actions.push(more('Ghi khoản khách chuyển thêm',
    transferForm(o,'additional','Ghi khoản chuyển thêm')));
  if(d?.missing&&held(o)&&!d.expiredHold&&!needsReview(o))actions.push(more('Miễn cọc',
    `<p>Không ghi tiền. Hãng sẽ thu ${money(o.due)}. Kiểm tra mã cũ trước khi miễn.</p>`+
    form('waive',reason('Lý do miễn cọc'),'Xác nhận miễn cọc')));
  if((!d&&o.status==='confirmed')||needsReview(o))actions.push(`<button class="ds-btn" data-pay>${d?'Cần đối chiếu':'Vận đơn, QR và COD'}</button>`);
  if(d?.requestId&&(api.practice||api.acceptance))actions.push('<button class="ds-btn" data-test-pay>Công cụ thử thanh toán</button>');
  if(o.status!=='cancelled'&&!o.stale&&!['shipped','closed'].includes(o.stock?.state))actions.push(more('Hủy đơn',
    `<p>Dừng soạn, nhả hàng đang giữ và dừng thu. Cần hoàn ${money(o.net)} theo chứng từ gốc.</p>`+
    form('cancel',reason('Lý do hủy')+check('Đã kiểm tra và đồng ý hủy đơn'),'Xác nhận hủy')));
  if(o.stock?.state==='released')actions.push(form('rehold',check('Đã kiểm tra tồn thực tế'),'Giữ lại hàng'));
  return actions.length?more('Khác',actions.join('')):'';
}

export function logistics(o,api){
  const events=[
    ...o.payments.map(p=>[p.direction==='in'?'Đã nhận':'Đã hoàn',p]),
    ...o.allocations.map(p=>['Đợt COD',p]),...o.refunds.map(p=>['Hoàn COD',p])];
  const decisions=(o.decisions??[]).map(v=>{
    const title=v.outcome==='unrelated'?'Không thuộc đơn':v.state==='renewed'?'Giữ hàng thêm':
      v.timing==='late'?'Đã nhận sau hạn':v.timing==='onTime'?'Tiền về trong hạn':
      v.state==='review'?'Đang đối chiếu':v.op==='resolve'?'Đã kiểm tra':'Đã xác minh khoản chuyển';
    return `<p><b>${title}</b> · ${esc(v.actor)} · ${date(v.at)}<br>${esc(v.reason)}</p>`;
  });
  return shipment(o,api)+returns(o)+`<section class="ds-card">
    ${decisions.length?more('Nhật ký đối chiếu',decisions.join('')):''}
    ${more('Chứng từ thanh toán',events.map(([label,p])=>`<div class="ds-line"><span>${label} · ${esc(p.reference)}
      <small>${date(p.occurredAt||p.occurred_at)}${p.fee?' · Phí '+money(p.fee):''} ${esc(p.reason)}</small></span>
      <b>${money(p.amount)}</b></div>`).join('')||'<p>Chưa có giao dịch.</p>')}
    ${more('Lịch sử đơn',o.history.map(h=>`<div class="ds-line"><span>V${h.version} · ${esc(({contact:'Lưu liên hệ',intake:'Tiếp nhận',
      confirm:'Xác nhận',cancel:'Hủy đơn',stage:'Soạn hàng',approve:'Duyệt trả',settle:'Đối soát',codRefund:'Hoàn COD',
      waive:'Miễn cọc',receive:'Nhận tiền',refund:'Hoàn tiền',edit:'Sửa đơn',add:'Thêm hàng',sync:'Cập nhật nháp'})[h.op]||h.op)}
      <small>${esc(h.reason)}</small></span>${date(h.at)}</div>`).join('')||'<p>Chưa ghi thay đổi.</p>')}
    </section>`;
}

export function bindHandling(root,api,o,save){
  for(const f of root.querySelectorAll('[data-command]')){
    const op=f.dataset.command;
    const [transfer,index='0']=op.split('-');
    const signal=o.signals?.[Number(index)];
    const controls=f.elements;
    if(f.querySelector('[data-transfer-preview]')){
      const preview=()=>{
        const amount=controls.amount.valueAsNumber;
        const output=f.querySelector('output'),d=o.deposit;
        const already=o.payments.some(p=>p.direction==='in'&&p.amount===amount&&
          p.reference.normalize('NFKC').replaceAll(/\s/g,'').toUpperCase()===controls.reference.value.normalize('NFKC').replaceAll(/\s/g,'').toUpperCase());
        const delta=already?0:amount;
        const cod=Math.max(0,o.due-Math.max(delta,d.missing));
        const over=delta>o.due;
        output.textContent=!controls.amount.validity.valid?'Nhập số tiền thực nhận.':
          `Đã nhận ${money(d.received)} · Lần này ${money(amount)} · `+
          (over?'Vượt nợ '+money(delta-o.due)+'. Chỉ đưa vào đối chiếu.':
            (already?'Trùng biên nhận, cần kiểm tra · ':'')+(delta<d.missing?'COD dự kiến ':'COD mới ')+money(cod));
        if(op==='manual'||op==='additional')f.querySelector('button').textContent=over?'Đưa vào đối chiếu':
          op==='manual'?'Ghi nhận chuyển khoản':'Ghi khoản chuyển thêm';
        const late=f.querySelector('[data-late]');
        if(late){
          const reported=signal?.occurredAt;
          const after=Date.parse(controls.at.value+'+07:00')>Date.parse(d.holdEnd) ||
            Boolean(reported&&/(?:Z|\+07:00)$/.test(reported)&&Date.parse(reported)>Date.parse(d.holdEnd));
          late.hidden=!after;
          controls.acceptLate.required=after;
          if(!after)controls.acceptLate.checked=false;
        }
      };
      preview();
      controls.amount.oninput=controls.at.oninput=controls.reference.oninput=preview;
    }
    if(op==='refund')controls.origin.onchange=()=>{
      const max=Math.min(o.refund,controls.origin.selectedOptions[0].dataset.limit);
      controls.amount.max=controls.amount.value=max;
    };
    f.onsubmit=e=>{
      e.preventDefault();
      const {reference,account,source,carrier,tracking,at,reason,origin,amount,good,bad,quantity}=Object.fromEntries(new FormData(f));
      const proof={reference,account,amount:+amount,occurredAt:at+'+07:00',verified:true};
      const id={id:o.id,version:o.version};
      const run=(fn,note)=>save(f,fn,note);
      const post=(group,op,data)=>send(api,group,op,data);
      const change=(op,data)=>command(api,o,op,data);
      const order={orderId:o.id,version:o.version,stockVersion:o.stock?.version};
      if(op==='manual'||op==='additional')return run(()=>post('pay',op,{...order,...proof}),'Đã ghi biên nhận và cập nhật sổ quỹ.');
      if(op==='lookup')return run(()=>post('pay','reconcile',{requestId:o.deposit.requestId}),'Đã tra lại yêu cầu. Kiểm tra trạng thái đơn.');
      if(transfer==='reviewReceipt'||transfer==='continueOrder')return run(()=>post('pay',transfer,
        {...order,...proof,reason,eventId:signal?.id,acceptLate:!!controls.acceptLate?.checked}),
        'Đã xác minh biên nhận. Kiểm tra số còn thu trên đơn.');
      if(op==='renew')return run(()=>post('pay','continueOrder',{...order,renew:true,reason,verified:true}),
        'Đã giữ tiếp. Chỉ chuyển phần cọc còn thiếu theo mã mới.');
      if(op.startsWith('resolve-')){
        const entry=o.signals[Number(op.slice(8))];
        return run(()=>post('pay','resolve',{...order,eventId:entry.id,reason,verified:true,
          decision:entry.issuance?undefined:'unrelated'}),'Đã lưu kết quả đối chiếu. Không ghi thêm tiền.');
      }
      if(op==='shipment')return run(async()=>{
        await post('pay',op,{carrier,tracking,amount:o.due,orderId:o.id,version:o.shipment?.version??0,orderVersion:o.version});
        sessionStorage.setItem(carrierKey(api),carrier);
      },'Đã lưu vận đơn. Chỉ ghi bàn giao khi hàng thực sự rời shop.');
      if(op==='ship'||op==='deliver')return run(()=>post('orders','write',{...id,draftVersion:o.draftVersion,op,
        action:{source,version:o.stock.version,shipmentVersion:o.shipment?.version,verified:true}}),op==='ship'?'Đã ghi bàn giao.':'Đã ghi giao thành công.');
      if(op==='waive')return run(()=>post('orders',op,{...id,reason}),'Đã miễn cọc. Không ghi nhận tiền.');
      if(op==='cancel')return run(()=>change(op,{reason,verified:true}),'Đã hủy đơn. Kiểm tra tiền cần hoàn.');
      if(op.startsWith('approve-')){
        const {number,parcelId}=o.returns[Number(op.slice(8))];
        return run(()=>post('orders','approve',{...id,number,parcelId,reason,verified:true}),'Đã duyệt giá trị trả.');
      }
      if(op==='refund')return run(()=>origin.startsWith('cod-')?
        post('orders','codRefund',{...id,...proof,reason,settlementId:origin.slice(4)}):
        change('refund',{...proof,reason,method:'bank',receiptId:Number(origin.slice(8))}),'Đã ghi hoàn tiền theo chứng từ gốc.');
      const data={orderId:o.id,version:o.stock?.version,orderVersion:o.version};
      if(op==='rehold')return run(()=>change('delivery',{...data,action:'rehold'}),'Đã giữ lại hàng.');
      if(op.startsWith('parcel-')){
        const [,action]=op.split('-');
        const id=op.slice(action.length+8);
        const counts=action==='inspect'?{good:+good,bad:+bad,quantity:+good+ +bad}:{quantity:+quantity};
        return run(()=>change('delivery',{...data,action,id,source,reason,...counts}),'Đã ghi vào kho · '+parcelSteps[action][1]);
      }
    };
  }
}

export function editLines(root,api,o,save){
  const f=root.querySelector('.ds-edit-lines');
  if(!f)return;
  const rows=f.querySelector('[data-rows]');
  const update=()=>{
    const lines=[...rows.children].map((line,i)=>{
      const [sku,quantity,price,remove]=line.querySelectorAll('select,input');
      sku.disabled=quantity.disabled=price.disabled=remove.checked;
      return {position:i+1,sku:sku.value,quantity:+quantity.value,price:+price.value,remove:remove.checked};
    });
    const total=lines.reduce((n,l)=>n+(l.remove?0:l.quantity*l.price),0),delta=total-o.total;
    const remaining=total-o.net;
    f.querySelector('output').textContent=`Chênh lệch ${delta>0?'+':''}${money(delta)} · Tổng mới ${money(total)}`+
      (o.status==='confirmed'?` · ${remaining<0?'Cần hoàn ':'Còn thu '}${money(Math.abs(remaining))}`:'');
    return lines;
  };
  function add(l={}){
    const row=document.createElement('div');
    row.className='ds-line-editor';
    row.innerHTML=`<label>Mẫu, màu và size<select name="sku" required><option value="">Chọn SKU</option>
      ${o.catalog.filter(v=>v.active||v.sku===l.sku).map(v=>
        `<option value="${esc(v.sku)}">${esc(v.sku+' · '+describe(v))}</option>`).join('')}</select></label>
      ${field('Số lượng','quantity',l.quantity??1,'type="number" min="1" max="999"')}
      ${field('Đơn giá (đ)','price',l.price,'type="number" min="1" max="100000000"')}
      <label class="ds-check"><input type="checkbox" name="remove">Bỏ dòng</label>`;
    const select=row.querySelector('select');
    select.value=l.sku||'';
    select.onchange=()=>{
      const variant=o.catalog.find(v=>v.sku===select.value);
      row.querySelector('[name=price]').value=select.value===l.sku?l.price:variant?shopPrice(variant):'';
      update();
    };
    rows.append(row);
    update();
  }
  o.lines.forEach(add);
  f.querySelector('[data-add-line]').onclick=()=>{add();rows.lastElementChild.querySelector('select').focus();};
  f.oninput=update;
  f.onsubmit=e=>{
    e.preventDefault();
    const lines=update();
    const extra=lines.splice(o.lines.length).filter(l=>!l.remove).map(({sku,price,quantity})=>({sku,price,quantity}));
    save(f,()=>command(api,o,'edit',{lines,extra,reason:f.elements.reason.value,packingNote:o.packingNote}),'Đã cập nhật dòng hàng. Kiểm tra lại số thu hộ trước khi giao.');
  };
}
