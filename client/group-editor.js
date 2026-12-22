import {button,field,input,node,option} from './ui.js';
import {describe,fold,money,shopPrice,searchCatalog} from './rules.js';
import {availability} from './stock.js';
import {warning} from './groups.js';

function checkBox(text,cls) {
  const box=input('checkbox','',cls);
  const label=node('label','','check');
  label.append(box,text);
  return {label,box};
}
const valid=(value,max)=>Number.isSafeInteger(+value) && +value>0 && +value<=max;
const signature=v=>v && [v.sku,v.name,v.code,v.color,v.size,v.active,shopPrice(v)];

// Phiếu chỉ dựng một lần. Các cập nhật sau đó thay lựa chọn tại dòng liên quan,
// không thay các input đã nhập hoặc thay kết quả của một dòng khác.
export function groupEditor({lines,addButton,submit,guest,customer,initial,state,missingUser,onTotals}) {
  const omitted=[];
  const total=node('div','','group-total');
  total.setAttribute('aria-live','polite');
  addButton.after(total);
  let catalog=state.catalog;
  let previous=customer();
  let structureChanged=false;
  const rows=()=>[...lines.children];
  function update() {
    const list=rows();
    const seen=new Set((previous?.lines||[]).filter(l=>l.active!==false).map(l=>l.sku||'t:'+l.name));
    let amount=0, count=0, pending=0;
    for (const row of list) {
      const result=row.validate(seen);
      if (!result) pending++;
      else {
        count+=result.quantity;
        amount+=result.price*result.quantity;
      }
    }
    const limit=list.length>20;
    total.classList.toggle('pending',!!pending || limit || !list.length || structureChanged);
    total.textContent=structureChanged?'Cụm sản phẩm đã thay đổi. Kiểm tra lại bình luận trước khi mở phiếu mới.':
      limit?'Tối đa 20 dòng hàng. Bỏ bớt món trước khi lưu.':
      !list.length?'Phiếu cần ít nhất 1 món.':
      pending?'Tạm tính các món đã rõ · '+(count?money(amount):'—')+' · Còn '+pending+' dòng chưa xử lý':
      list.length+' dòng · '+count+' món · '+(previous?.total?'Tăng thêm ':'Tổng ')+money(amount);
    submit.disabled=structureChanged || !!pending || limit || !list.length || (missingUser && !guest.value);
    if (onTotals) onTotals(amount,!submit.disabled);
    else submit.textContent=previous?.total?'Thêm vào đơn':'Tạo đơn nháp';
    addButton.disabled=list.length>=20;
  }

  function create(source) {
    const extra=!source;
    let editing=extra;
    let stale=false;
    let oldRepeat='';
    const row=node('section','','line-block group-line');
    const head=node('div','','group-head');
    const name=node('strong'), code=node('small'), amount=node('div','','group-amount');
    const hint=node('div','','attention');
    const meaning=node('select','','line-meaning');
    const search=input('search','','line-search');
    search.placeholder='Tìm mã, tên hoặc bí danh';
    const sku=node('select','','line-sku');
    const temporary=input('text','','temp-name');
    temporary.maxLength=120;
    temporary.placeholder='Tên hàng tạm, màu và size';
    const qty=input('number',source?.quantity??1,'line-quantity');
    qty.max=999;
    const price=input('number',source?.shopPrice??'','line-price');
    if (onTotals) {
      sku.classList.add('manage-sku');
      qty.classList.add('manage-qty');
      price.classList.add('manage-price');
    }
    price.max=100000000;
    const priceLabel=field('Đơn giá (đ)',price),qtyLabel=field('Số lượng',qty);
    const pair=node('div','','pair');
    pair.append(qtyLabel,priceLabel);
    const reason=input('text','','price-reason');
    reason.placeholder='Lý do điều chỉnh giá';
    reason.maxLength=160;
    const adjust=checkBox('Xác nhận đổi giá','confirm-price');
    const difference=node('div','','adjustment');
    difference.append(reason,adjust.label);
    const accept=checkBox('Đã đối chiếu giá khách','accept-price');
    const verify=checkBox('Đã kiểm tra thông tin món này','accept-note');
    const repeat=node('div','','group-repeat');
    const more=checkBox('Mua thêm','line-more');
    const changed=button('Kiểm tra thay đổi',()=>{
      stale=false;
      const v=current();
      if (v && !price.dataset.custom) price.value=shopPrice(v);
      if (!v && sku.value && !editing && source?.choice) {
        fill(source.choice.sku);
        price.value=shopPrice(source.choice);
      } else if (!v && sku.value) sku.value='?';
      accept.box.checked=adjust.box.checked=verify.box.checked=false;
      fill(sku.value);
      update();
    },'small refresh-line');
    function remove() {
      if (!confirm('Bỏ món này khỏi phiếu sau khi đã xác minh?')) return;
      if (!extra) omitted.push({slot:source.slot,confirmed:true});
      row.remove();
      update();
    }
    const edit=button('Sửa',()=>{
      editing=true;
      fill(sku.value);
      update();
      sku.focus();
    },'small edit-group');
    head.append(name,edit,button('Bỏ món',remove,'inline-action discard-line'));
    repeat.append(node('b','Nghi lặp'),more.label,button('Bỏ qua',remove,'small skip-line'));
    row.append(head,code,amount,hint,changed,meaning,search,sku,temporary,pair,difference,accept.label,verify.label,repeat);
    lines.append(row);
    function candidates() {
      const all=editing || source.unknown || !source.matches.length;
      const list=all?catalog:source.matches;
      return list.filter(v=>v.active && (editing || meaning.value!=='size' || v.size===source.sizeToken));
    }
    const current=()=>catalog.find(v=>v.active && v.sku===sku.value);
    function fill(selected) {
      const items=candidates();
      const broad=editing || source.unknown;
      const singleAttr=!broad && source.missing.length===1 && source.missing[0];
      const attr=singleAttr==='size'?'size':singleAttr==='color'?'màu':'mẫu và biến thể';
      sku.ariaLabel='Chọn '+attr;
      sku.replaceChildren();
      option(sku,'Chọn '+attr+'…','?');
      if (!onTotals && (extra || source.unknown)) option(sku,'Hàng tạm · Chưa gắn SKU','');
      if (attr==='size') items.sort((a,b)=>a.size.localeCompare(b.size,'vi',{numeric:true}));
      const filtered=new Set(searchCatalog(items,search.value));
      for(const v of items) {
        if (v.sku!==selected && !filtered.has(v)) continue;
        const label=attr==='size'?v.size:attr==='màu'?v.color:describe(v)+' · '+money(shopPrice(v));
        option(sku,v.inventory?label+' · '+availability(v):label,v.sku);
      }
      sku.value=[...sku.options].some(o=>o.value===selected)?selected:'?';
    }
    function pick() {
      price.value=current()?shopPrice(current()):'';
      delete price.dataset.custom;
      accept.box.checked=adjust.box.checked=more.box.checked=false;
      reason.value='';
      update();
    }
    function meanings() {
      const before=meaning.value;
      meaning.replaceChildren();
      meaning.hidden=!source?.ambiguous;
      if (source?.ambiguous) {
        option(meaning,'Chọn cách hiểu…','');
        option(meaning,'Size '+source.sizeToken,'size');
        option(meaning,'Giá '+money(source.alternative),'price');
        meaning.value=before;
      }
    }
    meanings();
    fill(source?.choice?.sku??'?');
    meaning.onchange=()=>{
      const list=candidates();
      fill(list.length===1?list[0].sku:'?');
      pick();
    };
    sku.onchange=pick;
    search.oninput=()=>fill(sku.value);
    price.oninput=()=>{price.dataset.custom='yes';adjust.box.checked=false;};
    row.addEventListener('input',e=>{ if (e.target!==sku && e.target!==meaning && e.target!==search) update(); });
    row.addEventListener('change',update);
    row.validate=seen=>{
      const v=current(), temp=sku.value==='';
      const base=v?shopPrice(v):null;
      const quantity=Number(qty.value), unit=Number(price.value);
      const quantityOk=valid(quantity,999), priceOk=valid(unit,100000000);
      const key=v?.sku || (temp && temporary.value.trim()?'t:'+temporary.value.trim():'');
      const duplicate=!!key && seen.has(key);
      if (key) seen.add(key);
      if (oldRepeat!==(duplicate?key:'')) more.box.checked=false;
      oldRepeat=duplicate?key:'';
      repeat.hidden=!duplicate;
      const unsure=!!source?.ambiguous && !meaning.value && !editing;
      const offered=meaning.value==='price'?source.alternative:source?.price;
      const conflict=!!v && offered!=null && offered!==base;
      const custom=!!v && unit!==base;
      const needNote=!!source?.note && !source.unknown && !editing;
      const known=source?.choice && !editing;
      const open=editing || !known && !unsure;
      const noMatch=source && !source.matches.length && !source.unknown;
      const unresolved=!key || (noMatch && !editing);
      edit.hidden=editing;
      name.textContent=v?v.name:temp?'Hàng tạm':source?.matches[0]?.name||source?.raw||'Thêm món';
      code.textContent=v?[v.sku,v.color,v.size && 'Size '+v.size,availability(v)].filter(Boolean).join(' · '):
        [source?.code,source?.color,source?.size && 'Size '+source.size,quantityOk && 'Số lượng '+quantity].filter(Boolean).join(' · ');
      code.hidden=!code.textContent;
      amount.hidden=!priceOk || !quantityOk || !key;
      amount.textContent=amount.hidden?'':quantity+' × '+money(unit)+' = '+money(unit*quantity);
      hint.textContent=stale?'Danh mục hoặc giá đã thay đổi.':
        !quantityOk && source?.unclearQuantity?'Xác minh số lượng của món này.':
        !quantityOk?'Số lượng phải từ 1 đến 999.':
        conflict?'Khách ghi '+money(offered)+' · Giá shop '+money(base):
        unresolved && !editing?warning(source):needNote?source.note:'';
      hint.hidden=!hint.textContent;
      changed.hidden=!stale;
      meaning.hidden=!source?.ambiguous || editing;
      sku.hidden=!open || (noMatch && !editing);
      search.hidden=sku.hidden || !(editing || source.unknown);
      temporary.hidden=!temp;
      qtyLabel.hidden=!editing && !source.missing.includes('quantity');
      priceLabel.hidden=!editing && !temp;
      pair.hidden=qtyLabel.hidden && priceLabel.hidden;
      difference.hidden=!custom || stale;
      accept.label.hidden=!conflict;
      verify.label.hidden=!needNote || noMatch;
      const blocked=stale || unresolved || unsure || !quantityOk || !priceOk || (duplicate && !more.box.checked)
        || (conflict && !accept.box.checked) || (needNote && !verify.box.checked)
        || (custom && (!editing || !adjust.box.checked || !reason.value.trim()));
      row.classList.toggle('needs-review',blocked);
      if (blocked) return null;
      return {quantity,price:unit};
    };
    row.read=()=>{
      if (row.classList.contains('needs-review')) throw new Error('Xử lý các dòng còn thiếu trước khi lưu.');
      return {slot:source?.slot,action:extra?'add':editing?'edit':'keep',confirmed:editing,
        ...(sku.value?{sku:sku.value}:{name:temporary.value.trim()}),quantity:Number(qty.value),price:Number(price.value),
        confirmPrice:adjust.box.checked,reason:reason.value.trim(),acceptPrice:accept.box.checked,
        acceptNote:verify.box.checked,more:more.box.checked,interpretation:meaning.value};
    };
    row.refresh=(fresh,oldCatalog)=>{
      const selected=sku.value;
      const fingerprint=(line,items)=>JSON.stringify([line?.matches.map(v=>selected==='?'?signature(v):v.sku),line?.missing,line?.note,line?.price,
        line?.quantity,line?.ambiguous,signature(items.find(v=>v.sku===selected))]);
      if (fingerprint(source,oldCatalog)!==fingerprint(fresh,catalog)) {
        stale=true;
        const v=current();
        changed.textContent=v?'Kiểm tra lại · '+v.sku+' · '+money(shopPrice(v)):'Kiểm tra lại mẫu';
      }
      source=fresh;
      meanings();
      fill(selected);
    };
    row.focusMissing=()=>{
      const controls=[changed,meaning,sku,qty,price,temporary,accept.box,verify.box,more.box,edit];
      controls.find(el=>!el.closest('[hidden]'))?.focus({preventScroll:true});
      row.scrollIntoView({block:'nearest'});
    };
    return row;
  }
  for (const source of initial.lines) create(source);
  addButton.onclick=()=>{
    if (rows().length>=20) return;
    const row=create(null);
    update();
    row.focusMissing();
  };
  if (guest) guest.onchange=()=>{previous=customer();update();};
  update();
  if (missingUser) guest.focus();
  else rows().find(row=>row.classList.contains('needs-review'))?.focusMissing();
  return {omitted,refresh(snapshot,fresh) {
    previous=customer();
    if (catalog!==snapshot.catalog || state.thousands!==snapshot.thousands) {
      const old=catalog;
      catalog=snapshot.catalog;
      state=snapshot;
      structureChanged=!fresh.group || fresh.lines.length!==initial.lines.length ||
        fresh.lines.some((line,i)=>line.slot!==initial.lines[i].slot);
      if (!structureChanged) {
        const kept=fresh.lines.filter(line=>!omitted.some(o=>o.slot===line.slot));
        rows().forEach((row,i)=>row.refresh(kept[i]??null,old));
      }
    }
    update();
  }};
}
