const esc=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  .replaceAll('"','&quot;').replaceAll("'",'&#39;');
const stock=v=>!v.active && v.active!==undefined?'Đã ngừng bán':v.stock===null?'Chưa kiểm kho':v.stock===0?'Hết hàng':'Còn '+v.stock;
const option=(value,title,disabled=false)=>`<option value="${esc(value)}"${disabled?' disabled':''}>${esc(title)}</option>`;
const label=v=>[v.sku,v.color,v.size?'Size '+v.size:'Một cỡ'].filter(Boolean).join(' · ');
const nullable=input=>input.value===''?null:input.valueAsNumber;
const $=(root,selector)=>root.querySelector(selector);
const local=api=>new URL(api.shopUrl,location.href).protocol!=='https:';
const policy={contact:'Liên hệ shop',delivery:'Giao hàng và phí vận chuyển',returns:'Đổi trả',privacy:'Sử dụng thông tin khách'};
const guidance='Khi máy tắt, ngủ hoặc mất mạng, khách không đặt được và thông báo thanh toán có thể đến trễ. '+
  'Mở lại ứng dụng, kiểm tra địa chỉ khách, đơn mới và các giao dịch cần đối chiếu trước khi tiếp tục.';
const link=(api,key,value)=>{
  const source=new URL(api.shopUrl,location.href);
  const target=new URL('/shop/',source.origin);
  if (source.searchParams.has('trial')) target.searchParams.set('trial',source.searchParams.get('trial'));
  if (key) target.searchParams.set(key,value);
  return target.href;
};

async function copy(root,url) {
  const field=$(root,'[data-url]');
  field.value=url;
  field.closest('div').hidden=false;
  field.select();
  try {
    await navigator.clipboard.writeText(url);
    $(root,'[data-copy]').textContent=new URL(url).protocol==='https:'?'Đã sao chép địa chỉ cửa hàng. Kiểm tra bằng 4G trước khi chia sẻ.':'Đã sao chép. Chỉ mở được trên máy này.';
  } catch { $(root,'[data-copy]').textContent='Nhấn Ctrl+C để sao chép liên kết đang chọn.'; }
}

// Keep the UUID even across a reload after an ambiguous network failure.
// The database will reject the key if the request was already saved with different content.
function writer(api,op) {
  const storage='store:'+api.role+':'+api.shopUrl+':'+op;
  let key=null;
  return async data=>{
    try { key??=sessionStorage.getItem(storage); } catch {}
    key??=crypto.randomUUID();
    try { sessionStorage.setItem(storage,key); } catch {}
    const result=await api.call('web',op,data,key);
    key=null;
    try { sessionStorage.removeItem(storage); } catch {}
    return result;
  };
}
function message(target,text,error=false) {
  target.hidden=!text;
  target.classList.toggle('err',error);
  target.textContent=text;
}

async function imageFile(file) {
  if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size>24*1024*1024)
    throw new Error('Chọn ảnh JPG, PNG hoặc WebP tối đa 24 MB.');
  const bitmap=await createImageBitmap(file);
  try {
    for (const [size,quality] of [[960,.84],[768,.8],[640,.76],[520,.72],[410,.67],[310,.62],[220,.58]]) {
      const scale=Math.min(1,size/Math.max(bitmap.width,bitmap.height));
      const canvas=document.createElement('canvas');
      canvas.width=Math.max(1,Math.round(bitmap.width*scale));
      canvas.height=Math.max(1,Math.round(bitmap.height*scale));
      const ctx=canvas.getContext('2d');
      ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
      let value=canvas.toDataURL('image/webp',quality);
      if (!value.startsWith('data:image/webp;')) value=canvas.toDataURL('image/jpeg',quality);
      if (value.length<=92160) return value;
    }
    throw new Error('Ảnh còn quá lớn. Hãy cắt lại phần sản phẩm.');
  } finally { bitmap.close(); }
}

function settings(root,api,model,update) {
  const {products}=model;
  const save=writer(api,'save');
  root.innerHTML=`
    <form class="web-grid">
      <fieldset class="web-card web-stack">
        <h3>Thông tin cửa hàng</h3>
        <label>Tên hiển thị<input name="name" maxlength="72" required value="${esc(model.name)}"></label>
        <label class="web-switch"><input name="enabled" type="checkbox" ${model.enabled?'checked':''}> Nhận đơn trên web</label>
        <p>Khi tắt, khách vẫn tra được đơn đã gửi. Nhân viên vẫn có thể nhập đơn Zalo.</p>
        <details class="web-policy" ${model.needsPolicy?'open':''}>
          <summary>Liên hệ và chính sách bán hàng</summary>
          <p>Khách xem nội dung này tại cửa hàng và khi nhập địa chỉ. Cần điền đủ trước khi mở bán qua Internet.</p>
          ${Object.entries(policy).map(([key,name])=>`<label>${name}<textarea name="policy-${key}" rows="2" maxlength="1000">${esc(model.policy?.[key])}</textarea></label>`).join('')}
        </details>
        <details class="web-policy"><summary>Khi khách không mở được trang</summary><p>${guidance}</p></details>
        <hr>
        <label>Chọn mẫu để cập nhật<select name="product">${products.map((p,i)=>option(i,p.code+' · '+p.name)).join('')}</select></label>
        <p>Thêm mã, màu hoặc size trong Danh mục dùng chung. Chỉ mẫu đang chọn được cập nhật khi bấm lưu.</p>
        <button type="button" data-product-link>Sao chép liên kết sản phẩm</button>
      </fieldset>
      <fieldset class="web-card web-stack" data-product></fieldset>
      <div class="web-end"><span role="status" hidden class="web-msg"></span>
        <button class="web-primary" type="submit">Lưu cài đặt</button>
      </div>
    </form>`;
  const form=$(root,'form'),fields=form.elements,content=$(root,'[data-product]');
  const note=$(root,'[role="status"]'),submit=$(form,'[type="submit"]');
  const productLink=$(form,'[data-product-link]');
  let current=null,photo='',processing=false;
  function picture() {
    const box=$(content,'[data-image]');
    box.innerHTML=photo?`<button type="button" aria-label="Xem trước ảnh sản phẩm"><img src="${esc(photo)}" alt="Ảnh mẫu đang chọn"></button>`:'<span>Chưa có ảnh</span>';
    if (photo) $(box,'button').onclick=()=>{
      const preview=document.createElement('dialog');
      preview.className='web-preview';
      preview.innerHTML=`<img src="${esc(photo)}" alt="Ảnh xem trước"><button type="button">Đóng ảnh</button>`;
      preview.onclose=()=>preview.remove();
      $(preview,'button').onclick=()=>preview.close();
      root.append(preview);
      preview.showModal();
    };
    $(content,'[data-clear]').disabled=!photo;
    $(content,'[data-photo-size]').textContent=photo?'Ảnh đã thu nhỏ · '+Math.ceil(photo.length*.75/1024)+' KB. Bấm ảnh để xem trước.':'Chọn JPG, PNG hoặc WebP tối đa 24 MB. Ảnh được thu nhỏ trên máy này.';
  }
  function select() {
    current=products[Number(fields.product.value)];
    message(note,'');
    productLink.disabled=api.webEnabled===false || !current || !model.enabled || !current.variants.some(v=>v.active && v.enabled);
    if (!current) {
      content.innerHTML='<h3>Chưa có sản phẩm</h3><p>Thêm mẫu trong Danh mục, nhập kho và mở bán SKU trước khi gửi giỏ cho khách.</p>';
      return;
    }
    const p=current;
    photo=p.image;
    content.innerHTML=`
      <div class="web-row"><h3>${esc(p.name)}</h3><span class="web-pill">${esc(p.code)}</span></div>
      <div class="web-media">
        <div data-image></div>
        <div><label>Ảnh sản phẩm<input name="photo" type="file" accept="image/png,image/jpeg,image/webp"></label>
          <button type="button" data-clear>Xóa ảnh</button></div>
      </div>
      <small data-photo-size></small>
      <label>Nhóm sản phẩm<input name="category" maxlength="40" value="${esc(p.group)}"></label>
      <label>Mô tả<textarea name="description" rows="2" maxlength="1200">${esc(p.detail)}</textarea></label>
      <label>Bảng size riêng của mẫu<textarea name="chart" rows="2" maxlength="1400" placeholder="Thêm số đo, lưu ý chọn size…">${esc(p.chart)}</textarea></label>
      <div><h4>Giá và size theo SKU</h4>
        <p>Để trống giá web nếu dùng giá gốc. Giá được đặt riêng trong phiên LIVE không áp dụng tại đây.</p></div>
      ${p.variants.map(v=>`
        <div class="web-variant">
          <div class="web-row"><label class="web-switch">
            <input class="publish" type="checkbox" ${v.enabled?'checked':''} ${!v.active?'disabled':''}>${esc(label(v))}
          </label><span class="web-pill ${!v.stock || !v.active?'muted':''}">${esc(stock(v))}</span></div>
          <div class="web-prices">
            <label>Giá web (đ)<input class="price" type="number" min="1" max="100000000" step="1"
              placeholder="${esc(api.money(v.basePrice))}" value="${esc(v.webPrice)}"></label>
            <label>Từ (kg)<input class="min" type="number" min="0.5" max="120" step="0.1" value="${esc(v.min)}"></label>
            <label>Đến (kg)<input class="max" type="number" min="0.5" max="120" step="0.1" value="${esc(v.max)}"></label>
          </div>
        </div>`).join('')}`;
    picture();
    $(content,'[data-clear]').onclick=()=>{
      photo=''; fields.photo.value=''; picture();
    };
    fields.photo.onchange=async()=>{
      const file=fields.photo.files[0];
      if (!file || processing) return;
      processing=fields.product.disabled=submit.disabled=fields.photo.disabled=$(content,'[data-clear]').disabled=true;
      message(note,'Đang thu nhỏ ảnh…');
      try { photo=await imageFile(file); picture(); message(note,''); }
      catch (error) { fields.photo.value=''; picture(); message(note,error instanceof DOMException?'Không đọc được ảnh, hãy thử tệp khác.':error.message,true); }
      finally { processing=fields.product.disabled=submit.disabled=fields.photo.disabled=false; }
    };
  }
  fields.product.onchange=select;
  select();
  productLink.onclick=()=>copy(root.parentElement,link(api,'product',current.code));
  form.onsubmit=async event=>{
    event.preventDefault();
    if (processing) return;
    const rules=Object.fromEntries(Object.keys(policy).map(k=>[k,fields['policy-'+k].value.trim()]));
    if (fields.enabled.checked && model.policyRequired && Object.values(rules).some(v=>!v)) {
      $(root,'.web-policy').open=true;
      $(form,'[name="policy-'+Object.keys(rules).find(k=>!rules[k])+'"]').focus();
      return message(note,'Nhập đủ chính sách trước khi nhận đơn trên Internet.',true);
    }
    const data={version:model.version,name:fields.name.value.trim(),enabled:fields.enabled.checked,policy:rules,products:[]};
    const p=current;
    if (p) {
      const rows=[...content.querySelectorAll('.web-variant')];
      data.products.push({code:p.code,description:fields.description.value,category:fields.category.value,chart:fields.chart.value,
        image:photo,art:p.art,variants:rows.map((row,i)=>({
          sku:p.variants[i].sku,enabled:!$(row,'.publish').disabled && $(row,'.publish').checked,
          price:nullable($(row,'.price')),min:nullable($(row,'.min')),max:nullable($(row,'.max'))
        }))});
    }
    processing=submit.disabled=true;
    for (const fieldset of form.querySelectorAll('fieldset')) fieldset.disabled=true;
    message(note,'Đang lưu…');
    try {
      const result=await save(data);
      model.version=result.version; model.name=data.name; model.enabled=data.enabled;
      model.policy=data.policy;
      if (p) {
        const saved=data.products[0];
        Object.assign(p,{detail:saved.description,group:saved.category,image:saved.image,chart:saved.chart});
        p.variants.forEach((v,i)=>{
          const {price,enabled,min,max}=saved.variants[i];
          Object.assign(v,{enabled,min,max,webPrice:price,price:price??v.basePrice});
        });
        productLink.disabled=api.webEnabled===false || !model.enabled || !p.variants.some(v=>v.active && v.enabled);
      }
      update();
      message(note,'Đã lưu cài đặt. Tải lại trang khách để xem thay đổi.');
    } catch (error) { message(note,error.message,true); }
    finally {
      processing=submit.disabled=false;
      for (const fieldset of form.querySelectorAll('fieldset')) fieldset.disabled=false;
    }
  };
}

function zalo(root,api,model) {
  const save=writer(api,'zalo');
  const list=()=>model.products.flatMap(p=>p.variants.filter(v=>v.active!==false).map(v=>({...v,name:p.name,
    published:api.webEnabled!==false && (v.published ?? (model.enabled && v.enabled)),code:p.code})));
  let variants=list();
  const items=new Map();
  let busy=false;
  root.innerHTML=`<form class="web-grid">
    <fieldset class="web-card web-stack">
      <h3>Thông tin từ tin nhắn</h3>
      ${api.practice || model.acceptance?'<button type="button" data-fill>Điền liên hệ mẫu</button>':''}
      <label>Người nhận<input name="recipient" autocomplete="off" required maxlength="100"></label>
      <label>Số di động<input name="phone" type="tel" autocomplete="off" required maxlength="22" placeholder="09…"></label>
      <label>Địa chỉ giao hàng<textarea name="address" rows="3" minlength="5" maxlength="400" required></textarea></label>
      <label>Ghi chú<textarea name="note" rows="2" maxlength="300"></textarea></label>
    </fieldset>
    <fieldset class="web-card web-stack">
      <h3>Chọn sản phẩm</h3>
      <label>Mẫu, màu và size<select name="sku">${variants.map(v=>option(v.sku,
        [v.name,label(v),api.money(v.price),stock(v)].join(' · '),!v.stock)).join('')}</select></label>
      <div class="web-row">
        <button type="button" data-add>+ Thêm vào đơn</button>
        <button type="button" data-product>Sao chép liên kết sản phẩm</button>
      </div>
      <div data-cart class="web-stack"></div>
      <div class="web-row"><b>Tiền hàng</b><strong data-total></strong></div>
      <button type="button" data-share>Sao chép liên kết giỏ</button>
      <p data-guide></p><p>Đơn sẽ chờ shop xác nhận. Khi xác nhận mới kiểm tra và giữ hàng lần cuối.</p>
    </fieldset>
    <div class="web-end"><span role="status" class="web-msg" hidden></span>
      <button class="web-primary" type="submit">Tạo đơn Zalo</button>
    </div>
  </form>`;
  const form=$(root,'form'),fields=form.elements,note=$(form,'[role="status"]'),cart=$(form,'[data-cart]');
  const add=$(form,'[data-add]'),share=$(form,'[data-share]'),product=$(form,'[data-product]'),submit=$(form,'[type="submit"]');
  const current=()=>variants.find(v=>v.sku===fields.sku.value);
  function totals() {
    const rows=[...items.values()];
    let total=0,invalid=false;
    for (const {v,input} of rows) {
      if (!input.validity.valid || v.stock===null || input.valueAsNumber>v.stock) invalid=true;
      total+=Number(input.value)*v.price;
    }
    $(root,'[data-total]').textContent=invalid?'Kiểm tra số lượng':api.money(total);
    const unavailable=rows.some(row=>!row.v.published);
    submit.disabled=busy || invalid || !rows.length;
    share.disabled=submit.disabled || unavailable;
    $(root,'[data-guide]').textContent=unavailable?'Giỏ có mã chưa mở bán trên web, chỉ nhập trực tiếp được.':
      'Liên kết không có thông tin khách. Không tự gửi Zalo.'+(local(api)?' Chỉ mở được trên máy này.':'');
    product.disabled=!current()?.published;
    add.disabled=!current()?.stock || rows.length>=50;
  }
  function display() {
    cart.replaceChildren();
    if (!items.size) cart.textContent='Chưa thêm món nào.';
    for (const [sku,row] of items) {
      const {v}=row;
      const line=document.createElement('div');
      line.className='web-item';
      line.innerHTML=`<div><b>${esc(v.name)}</b><p>${esc(label(v))} · ${esc(api.money(v.price))}</p></div>
        <input aria-label="Số lượng ${esc(sku)}" type="number" min="1" max="${Math.min(999,v.stock)}" step="1" required>
        <button type="button" aria-label="Bỏ ${esc(sku)}">Bỏ</button>`;
      const input=$(line,'input');
      input.value=row.input?.value ?? '1';
      row.input=input;
      input.oninput=totals;
      $(line,'button').onclick=()=>{items.delete(sku);display();};
      cart.append(line);
    }
    totals();
  }
  fields.sku.onchange=totals;
  display();
  if ($(root,'[data-fill]')) $(root,'[data-fill]').onclick=()=>{
    fields.recipient.value='Khách Zalo mẫu'; fields.phone.value='0900000022'; fields.address.value='Đường thử số 2, phường Mây';
  };
  add.onclick=()=>{
    const v=current(),row=items.get(v.sku);
    if (row) {
      if (row.input.valueAsNumber>=Math.min(v.stock,999)) return message(note,'Đã chọn hết số lượng khả dụng.',true);
      row.input.stepUp();
    } else items.set(v.sku,{v});
    message(note,''); display();
  };
  product.onclick=()=>copy(root.parentElement,link(api,'product',current().code));
  share.onclick=()=>copy(root.parentElement,link(api,'zalo',[...items].map(([sku,row])=>sku+':'+row.input.valueAsNumber).join(',')));
  form.onsubmit=async event=>{
    event.preventDefault();
    if (busy || !items.size || submit.disabled) return;
    const contact=Object.fromEntries(['recipient','phone','address','note'].map(key=>[key,fields[key].value]));
    const lines=[...items.values()].map(({v,input})=>({sku:v.sku,quantity:input.valueAsNumber,price:v.price}));
    busy=submit.disabled=true;
    for (const fieldset of form.querySelectorAll('fieldset')) fieldset.disabled=true;
    message(note,'Đang kiểm tra giá và tồn…');
    try {
      const result=await save({contact,lines});
      form.reset(); items.clear(); display();
      message(note,'Đã tạo '+result.code+' · Chờ shop xác nhận.');
      const view=document.createElement('button');
      view.type='button'; view.textContent='Mở đơn';
      view.onclick=()=>api.go('order',{id:result.orderId});
      note.append(' ',view);
    } catch (error) { message(note,error.message,true); }
    finally {
      busy=false;
      for (const fieldset of form.querySelectorAll('fieldset')) fieldset.disabled=false;
      totals();
    }
  };
  return ()=>{
    const next=list(),previous=fields.sku.value;
    variants=next;
    fields.sku.innerHTML=variants.map(v=>option(v.sku,[v.name,label(v),api.money(v.price),stock(v)].join(' · '),!v.stock)).join('');
    if (variants.some(v=>v.sku===previous && v.stock)) fields.sku.value=previous;
    for (const [sku,row] of items) row.v=variants.find(v=>v.sku===sku) ?? {...row.v,stock:null,published:false};
    display();
    message(note,items.size?'Giá hoặc trạng thái web có thể đã đổi. Đối chiếu lại giỏ trước khi gửi.':'',!!items.size);
  };
}

export async function render(root,api) {
  const owner=api.role==='owner';
  const model=await api.call('web',owner?'catalog':'options');
  const container=document.createElement('div');
  container.className='web-admin';
  container.innerHTML=`
    <header class="web-head"><div><h2></h2><p></p></div>
      <div class="web-row" ${api.webEnabled===false?'hidden':''}><button type="button" data-copy-shop>Sao chép link</button>
        <a href="${esc(link(api))}" target="_blank" rel="noopener">Mở cửa hàng ↗</a></div>
    </header>
    <div class="web-tabs" ${owner?'':'hidden'}>${owner?'<button type="button" data-settings>Cấu hình cửa hàng</button>':''}
      <button type="button" data-zalo>Nhập đơn từ Zalo</button></div>
    <div class="web-share" hidden><label>${local(api)?'Liên kết trên máy này':'Liên kết khách hàng'}<input data-url readonly></label><p data-copy></p></div>
    <div class="web-config"></div><div class="web-zalo"></div>`;
  root.replaceChildren(container);
  const config=$(container,'.web-config'),entry=$(container,'.web-zalo');
  const settingsButton=$(container,'[data-settings]'),zaloButton=$(container,'[data-zalo]');
  const update=()=>{
    $(container,'h2').textContent=model.name;
    $(container,'header p').textContent=api.webEnabled===false?'Cổng khách đang tắt. Vẫn nhập đơn từ Zalo được.':
      (model.enabled?'Đang nhận đơn web':'Đang tạm dừng web')+
      (local(api)?' · Chỉ mở trên máy này':' · '+new URL(api.shopUrl).host+' · Thử qua 4G trước khi chia sẻ');
  };
  let refreshOrderForm;
  function show(orders) {
    config.hidden=orders; entry.hidden=!orders;
    if (settingsButton) settingsButton.setAttribute('aria-pressed',String(!orders));
    zaloButton.setAttribute('aria-pressed',String(orders));
    if (orders && !refreshOrderForm) refreshOrderForm=zalo(entry,api,model);
    $(container,'.web-share').hidden=true;
  }
  if (owner) {
    settings(config,api,model,()=>{
      update();
      refreshOrderForm?.();
    });
    settingsButton.onclick=()=>show(false);
  }
  zaloButton.onclick=()=>show(true);
  $(container,'[data-copy-shop]').onclick=()=>copy(container,link(api));
  update(); show(!owner || api.params?.tab==='zalo');
}
