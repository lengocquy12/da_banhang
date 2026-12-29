// So sánh như external_key của 004. Không loại dấu tiếng Việt hay dấu gạch trên chứng từ.
export const sourceKey=s=>s.normalize('NFKC').replace(/\s+/gu,'').toUpperCase();
export const variantKey=({color,size})=>JSON.stringify([color,size].map(s=>
  s.normalize('NFKC').trim().replace(/\s+/gu,' ').toUpperCase()));
export function openingMatch(debts,supplier,external) {
  const rows=debts.filter(d=>d.supplier===supplier);
  const match=external && rows.find(d=>sourceKey(d.source)===sourceKey(external));
  // Với dữ liệu 004 chưa phân loại, chỉ nhận dạng tự động số chứng từ có cấu trúc rõ.
  const notes=rows.filter(d=>d.sourceKind==='note' || (!d.sourceKind &&
    !/^(?=.*\d)[\p{L}\d][\p{L}\d._/-]*$/u.test(d.source.trim())));
  if(match)return {exact:true,rows:[match]};
  return {exact:false,rows:external?notes:rows};
}
