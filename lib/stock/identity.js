import {check} from '../orders/validation.js';
import {code} from './ledger.js';

// Dòng từ 001–004 lưu mã mẫu ở đầu nhãn, màu và size ở cuối.
// Tên thương mại và đơn giá được phép thay đổi độc lập với danh tính.
export const sameVariant=(a,b)=>a.sku===b.sku && a.code===b.code && a.color===b.color && a.size===b.size;
function savedVariant(line) {
  const [model,name,...parts]=line.name?.split(' · ')??[];
  if(!model || !name || typeof line.color!=='string' || typeof line.size!=='string')return null;
  const suffix=[line.color,line.size && 'size '+line.size].filter(Boolean);
  if(parts.length!==suffix.length || parts.some((p,i)=>p!==suffix[i]))return null;
  return {...line,code:model};
}
const label=v=>v?[v.code,v.color,v.size && 'size '+v.size].filter(Boolean).join(' · '):'thiếu căn cứ';
export function variantIssues(id,lines,catalog) {
  const issues=[];
  for(const l of lines) {
    const saved=savedVariant(l),v=catalog.find(item=>item.sku===l.sku);
    if(saved && v && sameVariant(saved,v)) continue;
    const original=saved?label(saved):'thiếu căn cứ ('+[l.color,l.size && 'size '+l.size].filter(Boolean).join(' · ')+')';
    issues.push((id?code(id):'Đơn nháp')+' · SKU '+(l.sku||'chưa gắn')+' · Đơn cũ '+original+
      ' · Danh mục '+label(v)+'. Cần đối chiếu đơn và chọn đúng biến thể trước khi giữ hoặc giao.');
  }
  return issues;
}
export function verifyVariants(id,lines,catalog) {
  const issues=variantIssues(id,lines,catalog);
  check(!issues.length,'VARIANT_MISMATCH',issues.join('\n'));
}
