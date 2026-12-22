import test from 'node:test';
import assert from 'node:assert/strict';
import { searchCatalog } from '../public/rules.js';
import { analyze } from '../public/groups.js';

const catalog = [
  ...['90','100'].map(size => ({ code: 'A01', name: 'Bộ đẹp', aliases: ['Gấu'], color: 'Hồng', size,
    sku: 'A-' + size, price: 65000, active: true })),
  { code: 'N01', name: 'Mũ', aliases: ['Nón mây'], color: '', size: '', sku: 'N', price: 35000, active: true }
];
const read = (text, options = {}) => analyze(text, { catalog, thousands: true, ...options });
test('A và C • mã, tên và giá gợi ý được cả hai size, chưa cho lưu nhanh', () => {
  for (const text of ['A01 65', 'Gấu 65', 'gau 65k', 'gẤU 65.000đ', 'a01 65000']) {
    const suggestion = read(text);
    assert.equal(suggestion.price, 65000);
    assert.equal(suggestion.quick, false);
    assert.deepEqual(suggestion.matches.map(p => p.size), ['90','100']);
    assert.equal(suggestion.quantity, 1);
  }
  assert.equal(read('N01 35', { thousands: false }).quick, false);
  assert.equal(searchCatalog(catalog, 'non may')[0].sku, 'N');
});
test('B • mã, màu, size, số lượng, giá theo phiên và phụ kiện', () => {
  for (const text of ['A01 hồng 90 x2', 'a01 hong size 90 2 bộ']) {
    const suggestion = read(text);
    assert.ok(suggestion.quick);
    assert.equal(suggestion.choice.sku, 'A-90');
    assert.equal(suggestion.quantity, 2);
  }
  assert.ok(read('N01 35k').quick);
  assert.equal(read('N01 35k', { catalog: [{ ...catalog.at(-1), livePrice: 49000 }] }).quick, false);
  assert.equal(read('N01 45k').conflict, true);
  assert.equal(read('N01 0 bộ').quick, false);
});
test('D • câu tự do, mã săn, hỏi, hủy, đổi và nhiều món đủ thông tin', () => {
  for (const text of ['Dọn 10','don10','Đã săn','Chị lấy bộ bên trái cho bé 12kg']) {
    const suggestion = read(text);
    assert.equal(suggestion.quick, false);
    assert.equal(suggestion.price, null);
    assert.equal(suggestion.quantity, 1);
    assert.equal(suggestion.choice, null);
  }
  for (const [text, kind] of [['A01 còn không?', 'Hỏi'], ['N01 giá bao nhiêu?', 'Hỏi'],
    ['hủy A01','Hủy'], ['đổi sang 100','Đổi']]) {
    assert.equal(read(text).intent, kind);
    assert.equal(read(text).quick, false);
  }
  const group=read('A01 hồng 90 + N01');
  assert.equal(group.intent,'Nhiều món');
  assert.equal(group.quick,true);
  assert.deepEqual(group.lines.map(l=>l.choice.sku),['A-90','N']);
  assert.equal(read('A01 hồng 12kg').choice, null);
  assert.equal(read('N01 35k?', {}).quick, false);
});
test('Mơ hồ giữa giá và size, bí danh trùng hoặc biến thể ngừng bán', () => {
  assert.equal(read('A01 90').ambiguous, true);
  assert.ok(read('A01 size 90').quick);
  assert.equal(read('Gấu 65k', { catalog: [...catalog, { ...catalog[2], aliases: ['gau'] }] }).quick, false);
  assert.equal(read('N01', { catalog: [{ ...catalog[2], active: false }] }).quick, false);
  assert.equal(read('A01 xanh 90').quick, false);
});

test('Tách giá sau size và phân biệt hai tên hàng với một bí danh trùng', () => {
  const conflict = read('A01 hồng 90 x2 70k');
  assert.equal(conflict.price,70000);
  assert.equal(conflict.quick,false);
  assert.equal(read('Gấu 65 và Nón mây 35').intent,'Nhiều món');
  assert.equal(read('N01 x2 x3').quick,false);
});

test('FIX • nhận diện từ chối, hủy, đổi, hỏi và từ viết tắt không dấu', () => {
  for (const text of ['N01, K lay nua!','n01 khỏi lấy','N01 KHÔNG mua đâu','ko chot N01 nha']) {
    assert.equal(read(text).intent,'Từ chối',text);
    assert.equal(read(text).quick,false);
  }
  for (const text of ['N01 gia nhieu','N01 bao tien','A01 hong 90 con hang k','N01 có màu đen không','N01 còn ko ạ']) {
    assert.equal(read(text).intent,'Hỏi',text);
    assert.equal(read(text).quick,false);
  }
  assert.equal(read('N01 không lấy nữa đổi A01').quick,false);
  assert.equal(read('A01 hồng 90 hoặc 100').intent,'Lựa chọn');
  assert.equal(read('A01 hồng 90 hoặc 100').lines.length,0);
  assert.equal(read('A01 hồng size 90 hay size 100').quick,false);
  assert.ok(read('Lấy N01 35k nhé').quick);
  assert.equal(read('N01 đang cân nhắc').quick,false);
});

test('FIX • thu thập nhiều màu, size và số lượng, không tự nhân các phương án lựa chọn', () => {
  for (const text of ['A01 hồng size 90 và size 100','A01 hồng mình lấy size 90, size 100','A01 hong 90 va 100']) {
    const s = read(text);
    assert.equal(s.intent,'Nhiều món',text);
    assert.deepEqual(s.lines.map(l => [l.choice.sku,l.quantity]),[['A-90',1],['A-100',1]]);
  }
  const extra = {catalog:[...catalog,{...catalog[0],color:'Đen',sku:'A-D90'}]};
  const colors = read('A01 hồng và đen size 90 mỗi loại 2 bộ',extra);
  assert.deepEqual(colors.lines.map(l => [l.choice.sku,l.quantity]),[['A-90',2],['A-D90',2]]);
  assert.equal(read('A01 Hồng hoặc đen 90',extra).intent,'Lựa chọn');
  assert.deepEqual(read('A01 hồng sz90 x2, sz100 x3').lines.map(l=>l.quantity),[2,3]);
  assert.equal(read('A01 hồng và xanh 90').quick,false);
});

test('FIX • giữ số lượng theo từng size, phân biệt màu hồng với phủ định', () => {
  assert.equal(read('A01 hồng lấy size 90').quick,true);
  assert.deepEqual(read('A01 hồng 90 x2, 100').lines.map(l=>l.quantity),[2,1]);
  assert.deepEqual(read('A01 hồng 90 và 100 mỗi loại 2').lines.map(l=>l.quantity),[2,2]);
  assert.deepEqual(read('A01 hồng 90 và 100 mỗi loại 2 bộ').lines.map(l=>l.quantity),[2,2]);
  assert.equal(read('A01 hồng 90, đen 100 hoặc 120').intent,'Lựa chọn');
});

test('FIX-02 • hỏi giá ngắn không có dấu hỏi vẫn phải xem lại', () => {
  for (const s of ['N01 giá ạ','N01 giá','N01 gia shop','N01 giá giúp em','A01 hồng 90 giá shop']) {
    const a = read(s);
    assert.equal(a.quick,false,s);
    assert.equal(a.reviewOnly,true,s);
  }
  for (const s of ['N01 35k','N01 giá 35k','A01 hồng 90 x2']) assert.ok(read(s).quick,s);
});

test('FIX-02 • phân biệt bỏ món và đơn vị bộ trước khi bỏ dấu', () => {
  for (const s of ['N01 bỏ nha','N01 bỏ giúp chị','N01 bỏ đi','N01 bo nha','BỎ N01','A01 hồng 90 bỏ giúp em'.normalize('NFD')]) {
    const a = read(s);
    assert.equal(a.quick,false,s);
    assert.equal(a.reviewOnly,true,s);
  }
  for (const s of ['A01 hồng size 90 2 bộ nha','A01 hong size 90 2 bo nha']) {
    assert.ok(read(s).quick,s);
    assert.equal(read(s).quantity,2,s);
  }
});

test('FIX-02 • ghép số bộ đứng trước hoặc sau từng size, không ghi đè số lượng', () => {
  for (const s of ['A01 hồng size 90 2 bộ, size 100 3 bộ','A01 hồng 90 2 bộ 100 3 bộ',
    'A01 hồng 2 bộ size 90, 3 bộ size 100','A01 hồng size 90 x2, size 100 x3',
    'A01 hồng size 90 2 bộ và size 100 3 bộ','A01 hồng 2 bộ size 90, size 100 3 bộ']) {
    const a = read(s);
    assert.equal(a.quick,false,s);
    assert.deepEqual(a.lines.map(l => [l.choice?.size,l.quantity]),[['90',2],['100',3]],s);
  }
  const qty = s => read('A01 hồng '+s).lines.map(l => l.quantity);
  assert.deepEqual(qty('size 90 2 bộ, size 100'),[2,1]);
  assert.deepEqual(qty('size 90, 2 bộ size 100'),[1,2]);
  assert.deepEqual(qty('size 90 x2 x3, size 100'),['',1]);
  assert.deepEqual(qty('90 x2, 100 x3'),[2,3]);
  assert.equal(read('A01 hồng size 90 x2 x3').quantity,'');
  assert.equal(read('A01 hong size 90 bo nha').quick,false);
});
