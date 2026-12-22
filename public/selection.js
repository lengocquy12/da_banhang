// So sánh nội dung chốt, độc lập với thứ tự dòng, mã thao tác và cờ giao diện.
export function sameSelection(left, right) {
  if (!Array.isArray(left) || !Array.isArray(right) || !left.length || left.length !== right.length) return false;
  const keys = lines => lines.map(line => JSON.stringify([
    line?.sku ? 'sku' : 'temp', line?.sku ? String(line.sku).trim().toUpperCase() :
      String(line?.name ?? '').normalize('NFC').trim().replace(/\s+/g,' '),
    line?.quantity, line?.price
  ])).sort();
  const a = keys(left), b = keys(right);
  return a.every((key,i) => key === b[i]);
}
