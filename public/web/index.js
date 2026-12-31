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

export async function imageFile(file) {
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

const catalogDrafts=new Map();
function settings(root,api,model,update) {
  const {products}=model;
  const save=writer(api,'save');
  root.innerHTML=`
    <form class="web-grid">
      <fieldset class="web-card web-stack">
        <h3>Thông tin cửa hàng</h3>
        <label>Tên hiển thị<input name="name" maxlength="72" required value="${esc(model.name)}"></label>
        <label class="web-switch"><input name="enabled" type="checkbox" ${model.enabled?'checked':''} ${model.catalogOnly?'disabled':''}> Nhận đơn trên web</label>
        <p>${model.catalogOnly?'Khách chỉ xem và chọn hàng. Tích màu và size muốn hiển thị, bỏ tích để ẩn rồi bấm Lưu cài đặt.':'Khi tắt, khách vẫn tra được đơn đã gửi. Nhân viên vẫn có thể nhập đơn Zalo.'}</p>
        <details class="web-policy" ${model.needsPolicy&&!model.catalogOnly?'open':''}>
          <summary>Liên hệ và chính sách bán hàng</summary>
          <p>${model.catalogOnly?'Chính sách được lưu riêng đến khi chuyển sang nhận đơn.':'Khách xem nội dung này tại cửa hàng và khi nhập địa chỉ. Cần điền đủ trước khi mở bán qua Internet.'}</p>
          ${Object.entries(policy).map(([key,name])=>`<label>${name}<textarea name="policy-${key}" rows="2" maxlength="1000">${esc(model.policy?.[key])}</textarea></label>`).join('')}
        </details>
        <details class="web-policy"><summary>Khi khách không mở được trang</summary><p>${guidance}</p></details>
        <hr>
        <label>Chọn mẫu để cập nhật<select name="product">${products.map((p,i)=>option(i,p.code+' · '+p.name)).join('')}</select></label>
        <p>Chỉnh ảnh, mô tả, giá và size cho từng mẫu. Lưu cài đặt trước khi chọn mẫu khác.</p>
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
  const key=JSON.stringify([api.shop,api.room,api.actor]);
  const rows=()=>[...form.querySelectorAll('.web-variant')];
  const controls=()=>[...form.querySelectorAll('input:not([type=file]),textarea')];
  function remember(){
    if(!current||processing)return;
    const values=controls().map(el=>el.type==='checkbox'?el.checked:el.value);
    catalogDrafts.set(key,{version:model.version,code:current.code,photo,values,skus:current.variants.map(v=>v.sku)});
  }
  form.oninput=e=>{if(!e.target.matches('[type=file],select'))remember();};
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
    productLink.disabled=api.webEnabled===false || !current || !(model.enabled || model.catalogOnly) || !current.variants.some(v=>v.active && v.enabled);
    if (!current) {
      content.innerHTML='<h3>Chưa có sản phẩm</h3><p>Vào Sản phẩm, thêm mẫu đầu tiên và tích Đăng lên web để khách thấy mẫu này.</p>';
      if(api.view==='web'){
        const add=document.createElement('button');
        add.type='button';add.className='web-primary';add.textContent='Thêm sản phẩm';
        add.onclick=()=>api.go('product');
        content.append(add);
      }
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
      <div><h4>Màu, size và giá hiển thị trên web</h4>
        <p>Để trống giá web nếu dùng giá gốc. Giá được đặt riêng trong phiên LIVE không áp dụng tại đây.</p></div>
      <details class="web-policy" data-preview><summary>Xem trước trên web</summary><div data-summary></div></details>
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
    const draft=catalogDrafts.get(key);
    if(draft?.code===p.code){
      if(draft.version===model.version&&draft.skus.join()===p.variants.map(v=>v.sku).join()){
        photo=draft.photo;
        controls().forEach((el,i)=>{
          if(el.type==='checkbox')el.checked=!el.disabled&&draft.values[i];
          else el.value=draft.values[i]??'';
        });
        message(note,'Đã mở nháp trong tab này. Chưa đăng thay đổi.');
      }else message(note,'Mẫu đã thay đổi ở nơi khác. Kiểm tra lại trước khi sửa.',true);
    }
    $(content,'[data-preview]').ontoggle=()=>{
      const shown=rows().flatMap((row,i)=>{
        const v=p.variants[i];
        if(!v.active||!$(row,'.publish').checked)return [];
        const price=nullable($(row,'.price'))??v.basePrice;
        return [label(v)+' · '+stock(v)+' · '+(Number.isSafeInteger(price)&&price>0?api.money(price):'Kiểm tra giá')];
      });
      const preview=$(content,'[data-summary]');
      preview.replaceChildren();
      for(const line of [p.name,fields.description.value,...(shown.length?shown:['Chưa chọn SKU để đăng bán.'])]){
        const item=document.createElement('p');item.textContent=line;preview.append(item);
      }
    };
    picture();
    $(content,'[data-clear]').onclick=()=>{
      photo=''; fields.photo.value=''; picture();remember();
    };
    fields.photo.onchange=async()=>{
      const file=fields.photo.files[0];
      if (!file || processing) return;
      processing=fields.product.disabled=submit.disabled=fields.photo.disabled=$(content,'[data-clear]').disabled=true;
      message(note,'Đang thu nhỏ ảnh…');
      try { photo=await imageFile(file); picture(); message(note,''); }
      catch (error) { fields.photo.value=''; picture(); message(note,error instanceof DOMException?'Không đọc được ảnh, hãy thử tệp khác.':error.message,true); }
      finally { processing=fields.product.disabled=submit.disabled=fields.photo.disabled=false;remember(); }
    };
  }
  const requested=products.findIndex(p=>p.code===(api.params?.code||catalogDrafts.get(key)?.code));
  if(requested>=0)fields.product.value=requested;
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
      data.products.push({code:p.code,description:fields.description.value,category:fields.category.value,chart:fields.chart.value,
        image:photo,art:p.art,variants:rows().map((row,i)=>({
          sku:p.variants[i].sku,enabled:!$(row,'.publish').disabled && $(row,'.publish').checked,
          price:nullable($(row,'.price')),min:nullable($(row,'.min')),max:nullable($(row,'.max'))
        }))});
    }
    processing=submit.disabled=true;
    for (const fieldset of form.querySelectorAll('fieldset')) fieldset.disabled=true;
    message(note,'Đang lưu…');
    try {
      const result=await save(data);
      catalogDrafts.delete(key);
      model.version=result.version; model.name=data.name; model.enabled=data.enabled;
      model.policy=data.policy;
      if (p) {
        const saved=data.products[0];
        Object.assign(p,{detail:saved.description,group:saved.category,image:saved.image,chart:saved.chart});
        p.variants.forEach((v,i)=>{
          const {price,enabled,min,max}=saved.variants[i];
          Object.assign(v,{enabled,min,max,webPrice:price,price:price??v.basePrice});
        });
        productLink.disabled=api.webEnabled===false || !(model.enabled || model.catalogOnly) || !p.variants.some(v=>v.active && v.enabled);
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

// Nháp cục bộ chỉ sống trong tab này. Dữ liệu khách không nằm trong URL hay localStorage.
const drafts=new Map();
const fold=s=>s.normalize('NFD').replace(/\p{M}/gu,'').replace(/đ/gi,'d').toLowerCase().trim();
function zalo(root,api,model,policy) {
  const save=writer(api,'zalo');
  const list=()=>model.products.flatMap(p=>p.variants.filter(v=>v.active!==false).map(v=>({...v,name:p.name,
    published:api.webEnabled!==false && (v.published ?? ((model.enabled || model.catalogOnly) && v.enabled)),code:p.code})));
  let variants=list();
  const items=new Map();
  let busy=false;
  const modern=!!policy;
  const key=JSON.stringify([api.shop,api.room,api.actor,api.role]);
  const draft=drafts.get(key);
  root.innerHTML=`<form class="web-grid">
    <fieldset class="web-card web-stack">
      <h3>Người nhận</h3>
      ${modern?`<label>Nguồn đơn<select name="source"><option value="zalo">Zalo</option>
        <option value="manual">Nhập tay</option></select></label>
        <details class="web-policy"><summary>Dán liên hệ từ tin nhắn riêng</summary>
          <label>Tên, số di động, địa chỉ<textarea name="paste" rows="2" placeholder="Dán liên hệ rồi kiểm tra từng ô bên dưới"></textarea></label>
          <p data-parsed></p>
        </details>`:''}
      ${api.practice || model.acceptance?'<button type="button" data-fill>Điền liên hệ mẫu</button>':''}
      <label>Người nhận<input name="recipient" autocomplete="off" required maxlength="100"></label>
      <label>Số di động<input name="phone" type="tel" autocomplete="off" required maxlength="22" placeholder="09…"></label>
      <label>Địa chỉ giao hàng<textarea name="address" rows="3" minlength="5" maxlength="400" required></textarea></label>
      <label>Ghi chú<textarea name="note" rows="2" maxlength="300"></textarea></label>
    </fieldset>
    <fieldset class="web-card web-stack">
      <h3>Chọn sản phẩm</h3>
      <label>Tìm sản phẩm<input type="search" name="search" placeholder="SKU, tên, màu, size…" autocomplete="off"></label>
      <div class="web-hits" data-hits></div>
      <label>Mẫu, màu và size<select name="sku">${variants.map(v=>option(v.sku,
        [v.name,label(v),api.money(v.price),stock(v)].join(' · '),!v.stock)).join('')}</select></label>
      <div class="web-row">
        <button type="button" data-add>+ Thêm vào đơn</button>
        <button type="button" data-product>Sao chép liên kết sản phẩm</button>
      </div>
      <div data-cart class="web-stack"></div>
      <div class="web-row"><b>Tiền hàng</b><strong data-total></strong></div>
      <div data-deposit class="web-stack"></div>
      <details class="web-policy" ${modern?'':'open'}><summary>Gửi giỏ để khách tự đặt</summary>
        <button type="button" data-share>Sao chép liên kết giỏ</button>
        <p data-guide></p><p>Nếu khách tự đặt, dừng tại đây để tránh nhập trùng đơn.</p></details>
    </fieldset>
    <div class="web-end"><span role="status" class="web-msg" hidden></span>
      ${modern?'<button type="button" data-draft>Lưu nháp</button>':''}
      <button class="web-primary" type="submit">${modern?'Xác nhận đơn':'Tạo đơn Zalo'}</button>
    </div>
  </form>`;
  const form=$(root,'form'),fields=form.elements,note=$(form,'[role="status"]'),cart=$(form,'[data-cart]');
  const add=$(form,'[data-add]'),share=$(form,'[data-share]'),product=$(form,'[data-product]'),submit=$(form,'[type="submit"]');
  const contactKeys=['recipient','phone','address','note'];
  const currentContact=()=>Object.fromEntries(contactKeys.map(k=>[k,fields[k].value.trim()]));
  const draftButton=$(form,'[data-draft]');
  function remember(){
    if(!modern||busy)return;
    drafts.set(key,{contact:currentContact(),source:fields.source.value,search:fields.search.value,revision:policy.revision,
      amount:policy.amount,lines:[...items.values()].map(({v,input})=>({sku:v.sku,quantity:input.value,price:v.price}))});
  }
  function finder() {
    const target=$(root,'[data-hits]'),words=fold(fields.search.value).split(/\s+/);
    target.replaceChildren();
    if(!words[0])return;
    const matches=variants.filter(v=>words.every(w=>fold([v.code,v.name,label(v)].join(' ')).includes(w)));
    if(!matches.length)target.textContent='Chưa tìm thấy mã phù hợp.';
    for(const v of matches.slice(0,8)){
      const b=document.createElement('button');
      b.type='button';b.disabled=!v.stock;
      b.textContent='+ '+v.name+' · '+v.sku+' · '+stock(v)+' · '+api.money(v.price);
      b.onclick=()=>{fields.sku.value=v.sku;append(v);fields.search.focus();fields.search.select();};
      target.append(b);
    }
  }
  fields.search.oninput=finder;
  if(modern){
    fields.source.value=api.params?.source||draft?.source||'zalo';
    fields.paste.oninput=()=>{
      const text=fields.paste.value.trim();
      const phone=text.match(/(?:\+84|0)[35789](?:[\s.()-]*\d){8}(?!\d)/);
      const pieces=phone?[text.slice(0,phone.index),text.slice(phone.index+phone[0].length)]:[];
      const [name,address]=pieces.map(s=>s.replace(/^[\s,;:–-]+|[\s,;:–-]+$/gu,'')
        .replace(/^(?:địa chỉ|đc|tên|người nhận)\s*[:\-]?\s*/iu,'').replace(/(?:sđt|điện thoại)\s*:?$/iu,'').trim());
      if(phone&&!fields.phone.value)fields.phone.value=phone[0].replace(/[ .()\s-]/g,'');
      if(name&&!fields.recipient.value)fields.recipient.value=name.slice(0,100);
      if(address&&!fields.address.value)fields.address.value=address.slice(0,400);
      const missing=contactKeys.slice(0,3).map(k=>fields[k]).find(el=>!el.value.trim());
      $(form,'[data-parsed]').textContent='Kiểm tra lại các ô vừa điền. Chỉ điền vào ô trống.';
      if(missing&&text.length>15)missing.focus();
    };
    form.addEventListener('input',remember);
  }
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
    const blocked=busy || invalid || !rows.length;
    submit.disabled=blocked || (modern && !policy.ready && (policy.required||policy.configured));
    if(draftButton)draftButton.disabled=blocked;
    share.disabled=blocked || unavailable;
    if(modern) {
      const box=$(form,'[data-deposit]');
      box.innerHTML=policy.ready && policy.amount && !invalid?
        `<div class="web-row"><span>Cọc ${api.money(Math.min(total,policy.amount))}</span>
        <b>COD dự kiến ${api.money(Math.max(0,total-policy.amount))}</b></div>`:'';
      const status=document.createElement('p');
      status.textContent=(policy.printer?.enabled?'Tự in một bill'+(policy.printer.simulated?' · Mô phỏng':''):'Tự in đang tắt')+
        (policy.ready?' · Chỉ tính tiền hàng.':' · '+(policy.reason||'Chưa thiết lập mức cọc.'));
      box.append(status);
    }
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
      $(line,'button').onclick=()=>{items.delete(sku);display();remember();};
      cart.append(line);
    }
    totals();
  }
  fields.sku.onchange=totals;
  if(draft){
    for(const k of contactKeys)fields[k].value=draft.contact[k];
    fields.search.value=draft.search;
    finder();
    const changes=[];
    for(const line of draft.lines) {
      const v=variants.find(v=>v.sku===line.sku);
      if(v?.price!==line.price)changes.push(line.sku+' · '+api.money(line.price)+' → '+(v?api.money(v.price):'Đã ngừng bán'));
      items.set(line.sku,{v:v||{...line,name:'Đã ngừng bán',stock:null},input:{value:line.quantity}});
    }
    if(policy.revision!==draft.revision)changes.push('Cọc '+api.money(draft.amount)+' → '+api.money(policy.amount));
    message(note,changes.length?'Kiểm tra thay đổi · '+changes.join(' · '):'Đã mở nháp trong tab này. Chưa ghi đơn.',!!changes.length);
  }
  display();
  if ($(root,'[data-fill]')) $(root,'[data-fill]').onclick=()=>{
    fields.recipient.value='Khách Zalo mẫu'; fields.phone.value='0900000022'; fields.address.value='Đường thử số 2, phường Mây';remember();
  };
  add.onclick=()=>append(current());
  function append(v){
    if(!v||!v.stock||items.size>=50&&!items.has(v.sku))return;
    const row=items.get(v.sku);
    if (row) {
      if (row.input.valueAsNumber>=Math.min(v.stock,999)) return message(note,'Đã chọn hết số lượng khả dụng.',true);
      row.input.stepUp();
    } else items.set(v.sku,{v});
    message(note,''); display(); remember();
  }
  product.onclick=()=>copy(root.parentElement,link(api,'product',current().code));
  share.onclick=()=>copy(root.parentElement,link(api,'zalo',[...items].map(([sku,row])=>sku+':'+row.input.valueAsNumber).join(',')));
  form.onsubmit=event=>{event.preventDefault();submitOrder(true);};
  if(draftButton)draftButton.onclick=()=>submitOrder(false);
  async function submitOrder(confirm){
    if (busy || !items.size || (confirm?submit:draftButton).disabled) return;
    const contact=currentContact();
    const lines=[...items.values()].map(({v,input})=>({sku:v.sku,quantity:input.valueAsNumber,price:v.price}));
    busy=submit.disabled=true;
    for (const fieldset of form.querySelectorAll('fieldset')) fieldset.disabled=true;
    message(note,'Đang kiểm tra giá và tồn…');
    try {
      const result=await save({contact,lines,...(modern?{source:fields.source.value,confirm,
        printerRevision:policy.printer?.revision,policyRevision:policy.revision}:{})});
      drafts.delete(key);
      form.reset(); items.clear(); display();
      if(modern) {
        if(root.isConnected)api.go('order',{id:result.orderId});
        return;
      }
      message(note,'Đã tạo '+result.code+' · Chờ shop xác nhận.');
      const view=document.createElement('button');
      view.type='button'; view.textContent='Mở đơn';
      view.onclick=()=>api.go('order',{id:result.orderId});
      note.append(' ',view);
    } catch (error) {
      message(note,error.message,true);
      if(modern&&['WEB_REVIEW','PRICE','POLICY_CHANGED','PRINTER_CHANGED','STALE','POLICY'].includes(error.code)){
        const compare=document.createElement('button');
        compare.type='button';compare.textContent='Xem thay đổi';compare.onclick=()=>api.refresh();
        note.append(' ',compare);
      }
    }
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
  const sales=api.view==='sales';
  const [model,policy]=await Promise.all([api.call('web',owner&&!sales?'catalog':'options'),sales?api.call('orders','policy'):null]);
  const container=document.createElement('div');
  container.className='web-admin';
  container.innerHTML=`
    <header class="web-head" ${sales?'hidden':''}><div><h2></h2><p></p></div>
      <div class="web-row" ${api.webEnabled===false?'hidden':''}><button type="button" data-copy-shop>Sao chép link</button>
        <a href="${esc(link(api))}" target="_blank" rel="noopener">Mở cửa hàng ↗</a></div>
    </header>
    ${sales?`<div class="web-row"><h3>Đơn mới</h3>${owner?'<button type="button" data-live>TikTok LIVE</button>':''}</div>`:''}
    <div class="web-tabs" ${owner&&!api.view?'':'hidden'}>${owner?'<button type="button" data-settings>Cấu hình cửa hàng</button>':''}
      <button type="button" data-zalo>Nhập đơn từ Zalo</button></div>
    <div class="web-share" hidden><label>${local(api)?'Liên kết trên máy này':'Liên kết khách hàng'}<input data-url readonly></label><p data-copy></p></div>
    <div class="web-config"></div><div class="web-zalo"></div>`;
  root.replaceChildren(container);
  const config=$(container,'.web-config'),entry=$(container,'.web-zalo');
  const settingsButton=$(container,'[data-settings]'),zaloButton=$(container,'[data-zalo]');
  const update=()=>{
    $(container,'h2').textContent=api.view==='web'?'Nội dung hiển thị trên web':model.name;
    $(container,'header p').textContent=api.webEnabled===false?'Cổng khách đang tắt. Vẫn nhập đơn từ Zalo được.':
      (model.catalogOnly?'Chỉ xem sản phẩm · Chưa nhận đơn':model.enabled?'Đang nhận đơn web':'Đang tạm dừng web')+
      (local(api)?' · Chỉ mở trên máy này':' · '+new URL(api.shopUrl).host+' · Thử qua 4G trước khi chia sẻ');
  };
  let refreshOrderForm;
  function show(orders) {
    config.hidden=orders; entry.hidden=!orders;
    if (settingsButton) settingsButton.setAttribute('aria-pressed',String(!orders));
    zaloButton.setAttribute('aria-pressed',String(orders));
    if (orders && !refreshOrderForm) refreshOrderForm=zalo(entry,api,model,policy);
    $(container,'.web-share').hidden=true;
  }
  if(sales&&owner)$(container,'[data-live]').onclick=()=>api.go('live');
  if (owner&&!sales) {
    settings(config,api,model,()=>{
      update();
      refreshOrderForm?.();
    });
    settingsButton.onclick=()=>show(false);
  }
  zaloButton.onclick=()=>api.view?api.go('sales'):show(true);
  $(container,'[data-copy-shop]').onclick=()=>copy(container,link(api));
  update(); show(!owner || api.params?.tab==='zalo');
}
