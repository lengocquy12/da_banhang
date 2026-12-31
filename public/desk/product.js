import {esc,icon} from './ui.js';
import {imageFile} from '../web/index.js';

const digits=/^(?:[0-9]+|[0-9]{1,3}(?:\.[0-9]{3})+)$/;
const format=n=>n.toLocaleString('vi-VN');
function number(input,max,min=0) {
  const value=input.value.trim();
  const n=Number(value.replaceAll('.',''));
  if(!digits.test(value) || !Number.isSafeInteger(n) || n<min || n>max) {
    input.setCustomValidity('Nhập số nguyên từ '+format(min)+' đến '+format(max)+'.');
    input.reportValidity();
    throw Error(input.validationMessage);
  }
  return n;
}

const photoIcon=`<svg viewBox="0 0 32 32" width="32" height="32" fill="none" stroke="currentColor"
  stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <rect x="3" y="6" width="23" height="22" rx="4"/><circle cx="10" cy="13" r="2.3"/>
  <path d="M4 24l6-5 4 3 6-7 6 7"/><path stroke="white" stroke-width="6" d="M25 3v8m-4-4h8"/>
  <path d="M25 3v8m-4-4h8"/></svg>`;

export function mount(root,api) {
  let dirty=false,saving=false,processing=false;
  const guard=e=>{if(dirty || saving){e.preventDefault();e.returnValue='';}};
  window.addEventListener('beforeunload',guard);
  const back=()=>api.go('stock');

  function start() {
    const requestId=crypto.randomUUID();
    let image='';
    root.innerHTML=`<form class="ds-card pd-form" data-product-form autocomplete="off">
      <fieldset>
        <div class="pd-main">
          <div class="pd-photo">
            <input type="file" name="image" accept="image/jpeg,image/png,image/webp" hidden>
            <button type="button" data-pick aria-label="Chọn ảnh sản phẩm">
              <span>${photoIcon}<strong>Chọn ảnh</strong><small>JPG, PNG, WebP</small></span>
              <img hidden alt="Ảnh sản phẩm đã chọn">
            </button>
            <div class="pd-photo-actions" hidden>
              <button type="button" data-change>Đổi ảnh</button>
              <button type="button" data-clear>Gỡ ảnh</button>
            </div>
            <small class="pd-image-error" role="alert" hidden></small>
          </div>
          <div class="pd-fields">
            <label>Tên sản phẩm<input name="name" maxlength="100" placeholder="Ví dụ áo thun gấu" required></label>
            <div class="pd-prices">
              <label>Giá bán (đ)<input name="price" inputmode="numeric" placeholder="120.000" required></label>
              <label>Giá vốn (đ)<input name="cost" inputmode="numeric" placeholder="65.000" required></label>
            </div>
            <small>Giá tính cho một món. Chỉ shop thấy giá vốn.</small>
          </div>
        </div>
        <section class="pd-stock">
          <div class="pd-row"><h2>Màu và size</h2><output aria-live="polite"></output></div>
          <div data-rows></div>
          <button type="button" data-add>${icon('add')} Thêm màu hoặc size</button>
          <small>Mã hàng được tạo tự động. Có thể bỏ trống màu hoặc size.</small>
          <small>Kho mới sẽ bắt đầu theo số lượng thực tế bạn nhập.</small>
        </section>
        <footer class="pd-row">
          <p class="ds-error" role="alert" hidden></p>
          <label class="pd-publish"><input type="checkbox" name="publish"><span><strong>Đăng lên web</strong>
            <small>Khách xem được ảnh, giá bán, màu và size.</small></span></label>
          <button type="button" class="ds-btn" data-back>Quay lại</button>
          <button type="submit" class="ds-btn ds-primary">Lưu sản phẩm</button></footer>
      </fieldset>
    </form>`;
    const $=s=>root.querySelector(s);
    const form=$('form'),fields=form.elements,rows=$('[data-rows]'),error=$('.ds-error');
    const imageError=$('.pd-image-error');
    const add=$('[data-add]'),submit=$('[type=submit]'),publish=fields.publish;
    const showError=message=>{error.hidden=!message;error.textContent=message;};
    const buttons=()=>{
      submit.disabled=processing || saving || !imageError.hidden;
      submit.textContent=saving?'Đang lưu…':processing?'Đang xử lý ảnh…':publish.checked?'Lưu và đăng web':'Lưu sản phẩm';
    };
    const update=()=>{
      const list=[...rows.children],multi=list.length>1;
      let total=0;
      list.forEach((row,i)=>{
        const remove=row.querySelector('button');
        remove.hidden=!multi;
        remove.setAttribute('aria-label','Xóa dòng '+(i+1));
        const value=row.querySelector('[name=quantity]').value;
        if(digits.test(value))total+=Number(value.replaceAll('.',''));
      });
      $('output').textContent='Tổng '+format(total)+' món';
      add.hidden=list.length>=100;
      buttons();
    };
    const addRow=()=>{
      const row=document.createElement('div');
      row.className='pd-variant';
      row.innerHTML=`<label>Màu<input name="color" maxlength="40" placeholder="Hồng"></label>
        <label>Size<input name="size" maxlength="24" placeholder="90"></label>
        <label>Số lượng<input name="quantity" inputmode="numeric" maxlength="9" placeholder="0" required></label>
        <button type="button" title="Xóa dòng">×</button>`;
      row.querySelector('button').onclick=()=>{row.remove();dirty=true;showError('');update();};
      rows.append(row);
      update();
      return row;
    };
    addRow();
    add.onclick=()=>{dirty=true;addRow().querySelector('input').focus();};
    $('[data-back]').onclick=back;
    form.oninput=e=>{
      dirty=true;
      e.target.setCustomValidity('');
      showError('');
      update();
    };
    for(const input of [fields.price,fields.cost]) {
      input.onblur=()=>{
        const value=input.value.trim();
        if(digits.test(value) && Number.isSafeInteger(Number(value.replaceAll('.',''))))
          input.value=format(Number(value.replaceAll('.','')));
      };
    }
    function preview(value){
      image=value;
      imageError.hidden=true;
      const img=$('.pd-photo img');
      if(value)img.src=value;
      else img.removeAttribute('src');
      img.hidden=$('.pd-photo-actions').hidden=!value;
      change.hidden=false;
      clear.textContent='Gỡ ảnh';
      $('[data-pick] span').hidden=!!value;
    }
    const pick=$('[data-pick]'),change=$('[data-change]'),clear=$('[data-clear]');
    pick.onclick=change.onclick=()=>fields.image.click();
    clear.onclick=()=>{dirty=true;preview(imageError.hidden?'':image);buttons();};
    fields.image.onchange=async()=>{
      const file=fields.image.files[0];
      fields.image.value='';
      if(!file)return;
      processing=pick.disabled=change.disabled=clear.disabled=true;
      buttons();
      try{preview(await imageFile(file));}
      catch(e){
        imageError.textContent=e.name==='InvalidStateError'?'Không đọc được ảnh. Chọn tệp khác.':e.message;
        imageError.hidden=$('.pd-photo-actions').hidden=false;
        change.hidden=true;
        clear.textContent=image?'Giữ ảnh cũ':'Tiếp tục không có ảnh';
      }
      finally{processing=pick.disabled=change.disabled=clear.disabled=false;buttons();}
    };

    form.onsubmit=async e=>{
      e.preventDefault();
      if(saving || processing || !imageError.hidden)return;
      showError('');
      try {
        const name=fields.namedItem('name').value.trim();
        if(!name)throw Error('Nhập tên sản phẩm.');
        const price=number(fields.price,100000000,1),cost=number(fields.cost,9000000000000);
        const variants=[...rows.children].map(row=>({
          color:row.querySelector('[name=color]').value.trim(),
          size:row.querySelector('[name=size]').value.trim(),
          quantity:number(row.querySelector('[name=quantity]'),1000000)
        }));
        const data={name,price,cost,image,variants,publish:publish.checked};
        saving=$('fieldset').disabled=true;
        buttons();
        const result=await api.call('web','createProduct',data,requestId);
        dirty=saving=false;
        done(result,data.publish);
      } catch(e) {
        saving=$('fieldset').disabled=false;
        buttons();
        showError(e.message);
        error.scrollIntoView({block:'nearest'});
      }
    };
  }

  function done(result,requested) {
    const {name,code,quantity,published,pending}=result;
    const url=new URL(api.shopUrl,location.href);
    url.searchParams.set('product',code);
    const status=published?'Đã đăng lên web.':requested?'Đã đánh dấu đăng. Cửa hàng hiện đang tắt.':'Chỉ hiển thị trong quản lý.';
    root.innerHTML=`<section class="ds-card pd-saved" data-product-saved>
      <div class="pd-check">${icon('check')}</div><h2 tabindex="-1">Đã thêm ${esc(name)}</h2>
      <p>${esc(code)} · ${format(quantity)} món · ${status}</p>
      ${pending?'<p>Đã lưu số lượng vào nháp đầu kỳ. Kiểm tra hàng và đơn cũ trước khi chốt kho.</p>':''}
      <div class="pd-row">
        ${pending?'<button class="ds-btn" data-opening>Kiểm tra đầu kỳ</button>':''}
        ${published?`<a class="ds-btn" href="${esc(url.href)}" target="_blank" rel="noopener noreferrer">Xem trên web ${icon('external')}</a>`:''}
        <button class="ds-btn" data-back>Về sản phẩm</button>
        <button class="ds-btn ds-primary" data-more>${icon('add')} Thêm sản phẩm khác</button>
      </div></section>`;
    root.querySelector('[data-back]').onclick=back;
    root.querySelector('[data-more]').onclick=()=>{start();root.querySelector('[name=name]').focus();};
    if(pending)root.querySelector('[data-opening]').onclick=()=>api.go('stock',{tab:'opening'});
    root.querySelector('h2').focus();
    window.scrollTo(0,0);
  }
  start();
  return {
    leave:()=>!saving && !processing && (!dirty || confirm('Bỏ sản phẩm đang nhập?')),
    dispose:()=>window.removeEventListener('beforeunload',guard)
  };
}
