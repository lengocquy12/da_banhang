// Cùng một phép phân tích cho dòng chat, phiếu và giao dịch ghi đơn.
// Chỉ mục gắn với ảnh chụp danh mục, không giữ nội dung tin hay định danh khách.
import { analyze as single, fold, shopPrice, money } from './rules.js';

const indexes = new WeakMap();
const words = /[\p{L}\p{M}\p{N}]+(?:[_.-][\p{L}\p{M}\p{N}]+)*/gu;
const codes = /^(?!x-?\d|s(?:ize|z)\d+$)[a-z]+[._-]*\d[\w.-]*$/;
const qtyPattern = /\bx\s*(\d+)\b|\b(\d+)\s*(?:bo|cai|chiec|san pham)\b/g;
const colors = /\b(?:hong|den|trang|xanh|vang|do|tim|cam|nau|xam|beige)\b/g;
const unique = values => [...new Set(values)];
const common = values => values.length && unique(values).length === 1 ? values[0] : '';

function indexOf(catalog) {
  if (indexes.has(catalog)) return indexes.get(catalog);
  const index = new Map();
  for (const v of catalog) {
    for (const [term,rank] of [[v.sku,3],[v.code,2],[v.name,1],...v.aliases.map(a=>[a,1])]) {
      const name=fold(term);
      if (!name || rank===1 && /^(?:bo|ao|quan|non|mu|vay|dam)$/.test(name)) continue;
      const first=name.split(' ')[0];
      if (!index.has(first)) index.set(first,new Map());
      const list=index.get(first);
      if (!list.has(name) || list.get(name).rank < rank) list.set(name,{name,rank,length:name.match(words)?.length??1,items:new Set()});
      const entry=list.get(name);
      if (entry.rank===rank) entry.items.add(v);
    }
  }
  const sorted=new Map([...index].map(([key,list])=>[key,[...list.values()].sort((a,b)=>b.name.length-a.name.length)]));
  indexes.set(catalog,sorted);
  return sorted;
}

const separators=/[+,;\n]|(?<![\p{L}\p{M}\d])(?:và|va|với|voi)(?![\p{L}\p{M}\d])/giu;
const prefixWords=/^(?:(?:x\s*\d+|\d+\s*(?:bo|cai|chiec|san pham)|lay|cho|chi|em|minh|mua|them|chot|dat|giup|dum)\s*)*$/;
function continuation(part,mark) {
  // Chỉ nối khi giải thích được toàn bộ đoạn. Sau khi tách "hồng",
  // danh từ "nơ" vẫn còn, vì vậy đây là một dòng riêng.
  if (!part) return true;
  let rest=' '+part.replace(/\bmoi (?:loai|mau|size|sz|thu)\s+\d+\b(?:\s*(?:bo|cai|chiec))?/g,' ')
    .replace(qtyPattern,' ').replace(/\b(?:size|sz)\s*[a-z0-9]+\b/g,' ')
    .replace(/\b\d+(?:\.\d{3})*(?:\s*(?:kg|k|d))?\b/g,' ').replace(/[!?？.]/g,' ')+' ';
  for (const v of mark.items) for (const term of [v.color,v.size]) {
    if (term) rest=rest.replaceAll(' '+fold(term)+' ',' ');
  }
  rest=rest.replace(colors,' ').replace(/\b(?:mau|gia|con|hang|ko|khong|k|bo|lay|giup|nha|nhe|chi|em|a|mua|them|cho|minh|hoac|hay)\b/g,' ');
  return !rest.trim();
}

// Tìm cụm dẫn ngay trước tên/mã tiếp theo theo từ, nhưng cắt bằng chỉ số gốc.
// "x2" đơn độc vẫn là hậu tố. "2 cái" đứng giữa hai mã có thể thuộc cả hai.
function quantityBoundary(gap,previous,next) {
  const last=[...gap.matchAll(separators)].at(-1);
  const start=last?last.index+last[0].length:0;
  const tail=gap.slice(start);
  if (last && prefixWords.test(fold(tail))) return null;
  const tokens=[...tail.matchAll(words)];
  const phrase=tokens.map(m=>fold(m[0])).join(' ');
  const quantity=phrase.match(/(?:^| )(\d+ ?(?:bo|cai|chiec|san pham)|x ?\d+|\d+)$/)?.[1];
  if (!quantity) return null;
  const bare=/^\d+$/.test(quantity);
  const count=quantity.split(' ').length;
  let index=tokens.length-count;
  let startVerb=-1;
  while (index>0) {
    const word=fold(tokens[--index][0]);
    if (/^(cho|lay|mua|them|chot|dat|gui)$/.test(word)) startVerb=index;
    else if (!/^(chi|em|minh|toi|me|be|giup|dum)$/.test(word)) break;
  }
  if (startVerb>=0) return {start:start+tokens[startVerb].index,countPrefix:bare};
  if (bare) {
    if (!next.unit || /\b(size|sz|gia) \d+$/.test(phrase)) return null;
    const offset=tokens.at(-1).index;
    if (last && prefixWords.test(fold(tail.slice(0,offset)))) return {start:start+offset};
    // "90 Bộ mèo" có thể kết thúc size của món trước. Không lấy giá hay
    // số chưa rõ nghĩa làm số lượng lớn chỉ vì tên kế tiếp bắt đầu bằng Bộ.
    if (previous.items.some(v=>v.size===quantity)) return null;
    return {start:start+offset,ambiguous:true};
  }
  if (quantity.startsWith('x') || /\bmoi (?:loai|mau|size|sz|thu)\b/.test(phrase)) return null;
  return {ambiguous:true};
}

// So khớp tên dài trước khi đọc từ nối. Các mốc luôn tính trên chuỗi chưa chuẩn hóa.
function clusters(text,catalog) {
  const index=indexOf(catalog);
  const markers=[];
  const tokens=[...text.matchAll(words)].map(m=>({start:m.index,end:m.index+m[0].length,word:fold(m[0])}));
  for (let i=0;i<tokens.length;i++) {
    const {word,start,end}=tokens[i];
    const hit=index.get(word)?.find(e=>{
      const last=tokens[i+e.length-1];
      return last && fold(text.slice(start,last.end))===e.name;
    });
    if (!hit && !codes.test(word)) continue;
    if (hit) i+=hit.length-1;
    const unit=hit?.name.match(/^(bo|cai|chiec|san pham) /)?.[1];
    markers.push({start,end:hit?tokens[i].end:end,items:[...hit?.items??[]],unit});
  }
  if (!markers.some(m=>m.items.length)) return [];
  const out=[];
  const chunk=(start,end,mark)=>{
    while(start<end && /\s/.test(text[start])) start++;
    while(end>start && /\s/.test(text[end-1])) end--;
    if(start<end) out.push({start,end,raw:text.slice(start,end),mark});
  };
  let begin=0;
  for (const sep of text.slice(0,markers[0].start).matchAll(separators)) {
    const intro=fold(text.slice(begin,sep.index));
    if (!prefixWords.test(intro)) chunk(begin,sep.index,null);
    begin=sep.index+sep[0].length;
  }
  for (let i=0;i<markers.length;i++) {
    const mark=markers[i], next=markers[i+1];
    const between=text.slice(mark.end,next?.start);
    const boundary=next && quantityBoundary(between,mark,next);
    if (boundary?.countPrefix) next.countPrefix=true;
    if (boundary?.ambiguous) {
      mark.unclearAfter=true;
      next.unclearBefore=true;
    }
    const gap=between.slice(0,boundary?.start);
    const end=mark.end+gap.length;
    // Một size/màu kế tiếp vẫn thuộc mẫu trước. Phần lạ sau dấu nối cần dòng riêng.
    const sep=[...gap.matchAll(separators)];
    let current=mark, prefixStart=end;
    for (let j=0;j<sep.length;j++) {
      const from=sep[j].index+sep[j][0].length;
      const part=fold(gap.slice(from,sep[j+1]?.index));
      const prefix=next && j===sep.length-1 && prefixWords.test(part);
      if (!prefix && continuation(part,mark)) continue;
      chunk(begin,mark.end+sep[j].index,current);
      current=null;
      begin=mark.end+from;
      if (prefix) prefixStart=begin;
    }
    chunk(begin,prefixStart,current);
    begin=prefixStart;
  }
  return out;
}

function unknown(part,reason='Chưa tìm thấy mã') {
  const qty=[...fold(part.raw).matchAll(qtyPattern)];
  const value=qty.length>1?'':qty.length?Number(qty[0][1]??qty[0][2]):1;
  return {choice:null,code:'',size:'',color:'',matches:[],quantity:value,shopPrice:null,price:null,conflict:false,
    missing:['product'],unknown:!part.mark?.items.length,note:reason};
}

// Khi có nhiều biến thể, bộ nhận diện cũ có thể trả dòng trước bước
// kiểm tra phần chữ thừa. Chỉ cho chốt nếu giải thích được trọn cụm.
function leftover(text,items) {
  let rest=' '+text.replace(/\bmoi (?:loai|mau|size|sz|thu)\s+\d+\b(?:\s*(?:bo|cai|chiec))?/g,' ')
    .replace(qtyPattern,' ').replace(/\b(?:size|sz)\s*([a-z0-9]+)\b/g,' $1 ')
    .replace(/[+,;!?]/g,' ').replace(/\b(?:spfix|va|voi|mau|lay|mua|chot|cho|minh|chi|em|nha|nhe|giup|dum)\b/g,' ')+' ';
  for(const v of items) for(const term of [v.color,v.size]) {
    if (term) rest=rest.replaceAll(' '+fold(term)+' ',' ');
  }
  return rest.trim();
}

function variants(part,thousands) {
  const {mark,raw,start}=part;
  if (!mark?.items.length) return [unknown(part)];
  const active=mark.items.filter(v=>v.active);
  if (!active.length) return [unknown(part,'SKU ngừng bán')];
  // Không đưa các chữ số, màu hay từ nối bên trong tên/SKU vào phân tích thuộc tính.
  const prefix=raw.slice(0,mark.start-start);
  // Trong “2 Bộ Gấu”, chữ Bộ vừa là đơn vị vừa thuộc tên đã khớp.
  const unit=mark.countPrefix?'cai':mark.unit && /\d\s*$/.test(prefix) && !/\bx\s*\d+\s*$/i.test(prefix)?mark.unit:'';
  const detail=prefix+' '+unit+' spfix '+raw.slice(mark.end-start);
  const text=fold(detail);
  const alternative=/\b(?:hoac|hay)\b|\//.test(text);
  const clean=text.replace(/\bmoi size\b/g,'moi loai').replace(/\bthem (?=\d)/g,'')
    .replace(/(\d)(bo|cai|chiec)\b/g,'$1 $2').replace(/(\d+)\s+bo\b/g,'$1 bộ').replace(/[?？/]/g,' ').replace(/\b(?:hoac|hay)\b/g,' va ')
    .replace(/\b(?:huy|doi|con khong|con ko|khong lay|bo giup chi)\b/g,' ');
  const catalog=active.map(v=>({...v,aliases:['spfix']}));
  let parsed=single(clean,{catalog,thousands});
  // Ý định vẫn được kiểm tra trên câu gốc. Chốt tay giữ các thuộc tính chắc chắn.
  if (parsed.reviewOnly) {
    const details=clean.replace(/\b(?:bo|gia|a|nha|nhe|khong|ko|con|chot|lay|giup|chi|em|thoi|nua|duoc|mua|kh|k)\b/g,' ');
    parsed=single(details,{catalog,thousands});
    if (parsed.reviewOnly) parsed=single('spfix',{catalog,thousands});
  }
  const matches=parsed.matches.map(v=>active.find(item=>item.sku===v.sku));
  const hits=parsed.lines.length?parsed.lines:[parsed];
  const multiple=hits.length>1;
  const bareColor=(text.match(colors)??[]).find(c=>!active.some(v=>fold(v.color).split(' ').includes(c)));
  const explicit=text.replace(/\bmoi size\b/g,'moi loai').match(/\b(?:size|sz)\s*([a-z0-9]+)\b/)?.[1];
  const wrongSize=explicit && !active.some(v=>fold(v.size)===explicit);
  const values=multiple && alternative ? [{choice:null,quantity:1}] : hits;
  const unread=multiple && !alternative && leftover(text,active);
  const counts=[...text.matchAll(qtyPattern)];
  return values.map((value,i)=>{
    let choice=active.find(v=>v.sku===value.choice?.sku)??null;
    let candidates=choice?[choice]:matches;
    let note='';
    if (multiple && alternative) {
      const allowed=hits.map(h=>h.choice?.sku);
      candidates=active.filter(v=>allowed.includes(v.sku));
      if (!candidates.length) candidates=active;
    } else if (multiple ? !choice : (bareColor || wrongSize || parsed.note==='Kiểm tra biến thể')) {
      choice=null;
      candidates=[];
      note='Không có biến thể phù hợp';
    } else if (!multiple && ['Kiểm tra ý mua','Kiểm tra các con số','Cần tư vấn size','Kiểm tra con số'].includes(parsed.note)) {
      note=parsed.note;
    }
    if (unread && choice && hits.every(hit=>hit.choice)) note='Kiểm tra giá và biến thể';
    const distinct=unique(candidates.map(v=>v.code));
    const code=common(candidates.map(v=>v.code))||common(active.map(v=>v.code));
    const missing=[];
    if (!choice) {
      if (parsed.ambiguous) missing.push('interpretation');
      else if (distinct.length!==1) missing.push('product');
      else {
        for (const attr of ['color','size']) if (unique(candidates.map(v=>v[attr])).length>1) missing.push(attr);
        if (!missing.length) missing.push('variant');
      }
    }
    let quantity=value.quantity;
    if (/\bx\s*(?:-\s*\d|\d+[.,]\d)/.test(text)) quantity='';
    else if (!multiple && counts.length===1) quantity=Number(counts[0][1]??counts[0][2]);
    const unclearQuantity=!!((mark.unclearAfter && i===values.length-1) || (mark.unclearBefore && i===0 && (!counts.length || unit)));
    if (unclearQuantity) quantity='';
    const price=parsed.price;
    const conflict=price!==null && !candidates.some(v=>shopPrice(v)===price);
    if (conflict) missing.push('price');
    return {code,matches:candidates,choice,color:common(candidates.map(v=>v.color)),size:common(candidates.map(v=>v.size)),
      quantity,unclearQuantity,shopPrice:choice?shopPrice(choice):null,price,conflict,missing,note,unknown:false,
      ambiguous:parsed.ambiguous,alternative:parsed.alternative,sizeToken:parsed.size};
  });
}

export function warning(line) {
  if (line.unclearQuantity) return 'Xác minh số lượng '+line.code;
  if (line.missing.includes('quantity')) return 'Số lượng phải từ 1 đến 999';
  if (line.note) return line.note;
  if (line.ambiguous) return 'Size hay giá?';
  if (line.conflict) return 'Giá khách khác giá shop';
  if (line.repeat) return 'Nghi lặp '+line.code;
  if (line.missing.length) return 'Còn thiếu '+({color:'màu',size:'size',product:'mẫu'}[line.missing[0]]||'biến thể')+' '+line.code;
  return '';
}

export function analyze(original,{catalog=[],thousands=true}={},forAddition=false) {
  const parts=clusters(original,catalog);
  if (!parts.length || (parts.length===1 && !forAddition)) return single(original,{catalog,thousands});
  const intent=[original,...parts.map(p=>p.raw)].map(t=>single(t)).find(s=>s.reviewOnly)?.intent ||
    (original.includes('/')?'Lựa chọn':'');
  const seen=new Set();
  const lines=parts.flatMap(p=>variants(p,thousands).map((line,index)=>{
    const sku=line.choice?.sku;
    if (!(Number.isSafeInteger(line.quantity) && line.quantity>0 && line.quantity<=999)) line.missing.push('quantity');
    line.repeat=!!sku && seen.has(sku);
    if (sku) seen.add(sku);
    return {...line,slot:p.start+'-'+p.end+'-'+index,raw:p.raw,start:p.start,end:p.end};
  }));
  const matches=unique(lines.flatMap(l=>l.matches));
  const note=intent || (lines.length>20?'Tối đa 20 dòng hàng':lines.map(warning).find(Boolean)) || '';
  const quick=!note && lines.every(l=>l.choice && l.shopPrice>0) && new Set(lines.map(l=>l.code)).size>1;
  return {group:true,original,lines,quick,matches,choice:null,quantity:1,price:null,conflict:lines.some(l=>l.conflict),
    intent:intent||'Nhiều món',reviewOnly:!!intent,note};
}

export function summary(lines,adding=false) {
  const names=lines.map(l=>l.code?[l.code,l.color,l.size,'×',l.quantity||'?'].filter(Boolean).join(' '):l.raw);
  const known=lines.filter(l=>l.choice && !l.missing.includes('quantity'));
  const total=known.reduce((sum,l)=>sum+l.shopPrice*l.quantity,0);
  const count=known.reduce((sum,l)=>sum+l.quantity,0);
  const value=known.length===lines.length?(adding?'+':'')+money(total)+' · '+count+' món':
    (known.length?'Tạm tính '+money(total):'Chưa đủ thông tin');
  return names.join(' + ')+' · '+value+' · '+lines.length+' dòng';
}

export const quickLines=s=>s.group?s.lines.map(l=>({sku:l.choice.sku,quantity:l.quantity,price:l.shopPrice})):
  [{sku:s.choice.sku,price:shopPrice(s.choice),quantity:s.quantity}];
