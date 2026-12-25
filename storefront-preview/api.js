// Dữ liệu minh họa độc lập của từng tab. Mỗi khoảng cân nặng thuộc một SKU cụ thể.
function variant(sku, price, stock, color = '', size = '', min, max) {
  return { sku, price, stock, color, size, min, max };
}

const catalog = [
  {
    code: 'A01', name: 'Bộ Gấu hồng', group: 'Đồ bộ', tone: 'rose',
    detail: 'Áo thun tay ngắn in gấu con, đi cùng quần đùi lưng thun. Cotton mềm, thoáng mát.',
    variants: [
      variant('A01-H-90', 65000, 1, 'Hồng', '90', 10, 12),
      variant('A01-H-100', 65000, 2, 'Hồng', '100', 13, 15),
      variant('A01-H-110', 65000, 0, 'Hồng', '110', 16, 18)
    ]
  },
  {
    code: 'N01', name: 'Nón mây', group: 'Phụ kiện', tone: 'butter',
    detail: 'Nón đan vành tròn, thắt nơ vải. Một cỡ, vòng đầu tham khảo 48–50 cm.',
    variants: [variant('N01', 35000, 3)]
  },
  {
    code: 'Y01', name: 'Yếm Vịt con', group: 'Váy & yếm', tone: 'sky',
    detail: 'Yếm đùi denim nhẹ có túi thêu vịt nhỏ và hai nấc cài quai.',
    variants: [
      variant('Y01-X-80', 89000, 2, 'Xanh', '80', 8, 10),
      variant('Y01-X-90', 89000, 4, 'Xanh', '90', 11, 13),
      variant('Y01-X-100', 89000, null, 'Xanh', '100', 14, 16)
    ]
  },
  {
    code: 'V01', name: 'Váy Cúc họa mi', group: 'Váy & yếm', tone: 'mint',
    detail: 'Váy xòe tay bồng, in bông cúc trắng trên vải đũi. Có lớp lót mỏng.',
    variants: [
      variant('V01-V-90', 95000, 3, 'Vàng', '90', 10, 13),
      variant('V01-V-100', 95000, 1, 'Vàng', '100', 14, 17),
      variant('V01-H-90', 95000, 2, 'Hồng', '90', 10, 13),
      variant('V01-H-100', 95000, 0, 'Hồng', '100', 14, 17)
    ]
  },
  {
    code: 'A02', name: 'Bộ Sọc thủy thủ', group: 'Đồ bộ', tone: 'sky',
    detail: 'Áo thun sọc phối quần đùi, cổ bo co giãn nhẹ. Dễ thay đồ cho bé.',
    variants: [
      variant('A02-X-90', 74000, 4, 'Xanh', '90', 9, 11),
      variant('A02-X-100', 74000, 2, 'Xanh', '100', 12, 14),
      variant('A02-X-110', 74000, 1, 'Xanh', '110', 15, 17)
    ]
  },
  {
    code: 'T01', name: 'Túi Cáo nhỏ', group: 'Phụ kiện', tone: 'mint',
    detail: 'Túi đeo chéo vải nhung, dây đeo điều chỉnh. Kích thước túi 15 × 13 cm.',
    variants: [variant('T01', 49000, 2)]
  },
  {
    code: 'V02', name: 'Váy Dâu sữa', group: 'Váy & yếm', tone: 'rose',
    detail: 'Đầm vải thô mềm in dâu nhỏ. Hàng cúc sau lưng và tay áo bo nhẹ.',
    variants: [
      variant('V02-K-80', 99000, 2, 'Kem', '80', 8, 10),
      variant('V02-K-90', 99000, null, 'Kem', '90', 11, 12)
    ]
  },
  {
    code: 'A03', name: 'Bộ Cỏ non', group: 'Đồ bộ', tone: 'butter',
    detail: 'Bộ cotton gân màu xanh dịu phối túi thêu hoa, quần lưng thun.',
    variants: [
      variant('A03-L-100', 69000, 2, 'Xanh lá', '100', 13, 16),
      variant('A03-L-110', 69000, 2, 'Xanh lá', '110', 17, 20)
    ]
  }
];

export function matchesSize(product, size, weight) {
  if (!size && !weight) return true;
  return product.variants.some(v => v.stock > 0 && (!size || v.size === size)
    && (!weight || (weight >= v.min && weight <= v.max)));
}

export function makeLink(base, lines) {
  return new URL(base).origin + '/?zalo=' + lines.map(({ sku, qty }) => sku + ':' + qty).join(',');
}

export function readLink(url, products) {
  const params = new URL(url).searchParams;
  const value = params.get('zalo');
  if (!value || params.size !== 1) throw new Error('Liên kết không hợp lệ.');
  const seen = new Set();
  const variants = products.flatMap(p => p.variants);
  return value.split(',').map(item => {
    const [sku, amount, ...extra] = item.split(':');
    const v = variants.find(v => v.sku === sku);
    const qty = Number(amount);
    if (!v || seen.has(sku) || extra.length || !/^[1-9]\d{0,2}$/.test(amount) || !(v.stock >= qty)) {
      throw new Error('Liên kết có mã hàng hoặc số lượng không hợp lệ.');
    }
    seen.add(sku);
    return { sku, qty, price: v.price };
  });
}

export function createShop() {
  const products = structuredClone(catalog);
  const bySku = new Map(products.flatMap(p => p.variants.map(v => [v.sku, v])));
  const submitted = new Map();

  function review(lines) {
    const seen = new Set();
    const issues = [];
    let total = 0;
    if (!lines.length) issues.push({ type: 'empty' });
    for (const { sku, qty, price } of lines) {
      const v = bySku.get(sku);
      if (!v || seen.has(sku) || !Number.isSafeInteger(qty) || qty < 1) {
        issues.push({ sku, type: 'invalid' });
        continue;
      }
      seen.add(sku);
      if (v.stock === null) issues.push({ sku, type: 'unknown' });
      else if (qty > v.stock) issues.push({ sku, type: 'stock', stock: v.stock });
      else if (v.price !== price) issues.push({ sku, type: 'price', price: v.price });
      if (qty <= v.stock) total += qty * v.price;
    }
    return { issues, total };
  }

  async function sendOrder(request, scenario = '') {
    const { key, lines, recipient, source } = request;
    if (!key || !recipient?.name?.trim() || !recipient.address?.trim() || !/^0\d{9}$/.test(recipient.phone)) {
      throw new Error('Kiểm tra lại yêu cầu và thông tin người nhận giả.');
    }
    const signature = JSON.stringify([source, recipient.name, recipient.phone, recipient.address,
      lines.map(l => [l.sku, l.qty, l.price])]);
    const previous = submitted.get(key);
    if (previous) {
      if (signature !== previous.signature) throw new Error('Trùng khóa với nội dung khác.');
      return structuredClone(previous.result);
    }
    if (scenario === 'offline') throw new Error('Mất kết nối trước khi gửi. Giỏ hàng vẫn được giữ.');
    const first = bySku.get(lines[0]?.sku);
    if (first && scenario === 'price') first.price += 5000;
    if (first && scenario === 'held') first.stock = 0;

    // Kiểm lại khi gửi kể cả khi bước xem giỏ vừa hợp lệ.
    const result = review(lines);
    if (result.issues.length) return result;
    result.id = 'THU-' + String(submitted.size + 1).padStart(4, '0');
    submitted.set(key, { signature, result });
    if (scenario === 'lost') throw new Error('Chưa nhận được phản hồi. Gửi lại cùng yêu cầu để kiểm tra đơn.');
    return structuredClone(result);
  }

  return {
    sampleCart:'/?zalo=A01-H-90:1,N01:2',
    scenario:sku=>`<label class="scenario">Tình huống thử<select id="scenario">
      <option value="">Bình thường</option>
      <option value="held">Khách khác vừa giữ ${sku}</option>
      <option value="price">${sku} tăng 5.000đ</option>
      <option value="offline">Mất mạng trước khi gửi</option>
      <option value="lost">Mất phản hồi sau khi gửi</option>
    </select></label>`,
    readCatalog: async () => structuredClone(products),
    checkCart: async lines => review(lines),
    sendOrder
  };
}
