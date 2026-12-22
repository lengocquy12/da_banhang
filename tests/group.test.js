import {test} from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../public/groups.js';

const catalog = [
  ...['90','100'].map(size=>({code:'A01',sku:'A01-H-'+size,aliases:['Gấu'],name:'Bộ Gấu',size,color:'Hồng',price:65000,active:true})),
  {code:'N01',sku:'N01',name:'Nón mây',aliases:['Nón mây'],size:'',color:'',price:35000,active:true}
];
const read=(text,options)=>analyze(text,{catalog,...options});
const [a,b,n]=catalog;
function expectLines(text,expected,total,options) {
  const s=read(text,options);
  assert.deepEqual(s.lines.map(l=>[l.choice?.sku,l.quantity]),expected.map(([v,q])=>[v.sku,q]),text);
  assert.equal(s.lines.reduce((x,l)=>x+l.shopPrice*l.quantity,0),total,text);
  assert.equal(new Set(s.lines.map(l=>l.slot)).size,s.lines.length);
  assert.equal(s.quick,true,text+' '+s.note);
  for(const l of s.lines) assert.equal(text.slice(l.start,l.end),l.raw);
}
test('FIX-03 01–03, 06–12 • đủ SKU, đúng thứ tự, mốc chữ gốc, giá và số lượng từng cụm',()=>{
  for(const text of ['A01 hồng 90 + N01','a01 hong 90+n01',' A01   HỒNG  90    N01 ', 'Gấu hồng 90 và Nón mây',
    'A01-H-90 + N01','Bộ Gấu hồng 90 với Nón mây'.normalize('NFD'),'A01 hồng 90, N01','A01 hồng 90;N01',
    'A01 hồng 90\nN01','A01 hồng 90 65.000đ + N01 35k']) expectLines(text,[[a,1],[n,1]],100000);
  for(const text of ['A01 hồng 90 x2 + N01 x3','2 bộ A01 hồng 90 + 3 cái N01','x 2 Gấu hồng 90 với N01 3 chiếc'])
    expectLines(text,[[a,2],[n,3]],235000);
  expectLines('N01 x3 + A01 hồng 90 x2',[[n,3],[a,2]],235000);
  expectLines('A01 hồng 90 + N01 + A01 hồng 100',[[a,1],[n,1],[b,1]],165000);
  expectLines('A01 hồng 90 và 100 + N01',[[a,1],[b,1],[n,1]],165000);
  expectLines('A01 hồng size 90 2 bộ, size 100 3 bộ + N01',[[a,2],[b,3],[n,1]],360000);
  expectLines('A01 hồng 90 và 100 mỗi size 2 bộ + N01',[[a,2],[b,2],[n,1]],295000);
  expectLines('Hoa và lá + A01 hồng 90',[[n,1],[a,1]],100000,{catalog:[a,b,{...n,name:'Hoa và lá'}]});
});

test('FIX-03 04–05, 10, 20–21 • thu hẹp đúng chiều, mã lạ, ngừng bán, trùng tên',()=>{
  for(const text of ['A01 + N01','A01 x2 + N01 x3']){
    const s=read(text), [one,two]=s.lines;
    assert.deepEqual(one.missing,['size']);
    assert.equal(one.color,'Hồng');
    assert.equal(one.choice,null);
    assert.equal(two.choice.sku,'N01');
    assert.deepEqual(s.lines.map(l=>l.quantity),text.includes('x')?[2,3]:[1,1]);
    assert.equal(s.quick,false);
  }
  const black={...a,color:'Đen',sku:'A01-D-90'};
  const [line]=read('A01 size 90 + N01',{catalog:[...catalog,black]}).lines;
  assert.deepEqual(line.missing,['color']);
  assert.deepEqual(line.matches,[a,black]);
  assert.equal(line.size,'90');
  const other={...a,code:'B01',sku:'B01-H-90'};
  const alias=read('Gấu hồng 90 và Nón mây',{catalog:[...catalog,other]});
  assert.deepEqual(alias.lines[0].matches,[a,other]);
  assert.deepEqual(alias.lines[0].missing,['product']);
  for (const text of ['A010 + N01','A01-H-90 + N01','A01 xanh 90 + N01','A01 size 90 + N01','A01-X-90 + N01']) {
    const s=read(text,{catalog:[{...a,active:text.includes('xanh')},b,n]});
    assert.equal(s.quick,false,text);
    assert.equal(s.lines[0].choice,null,text);
    assert.equal(s.lines[1].choice.sku,'N01',text);
  }
});
test('FIX-03 13–16 • không bỏ cụm lạ, tách giá và tư vấn, ưu tiên giá LIVE',()=>{
  for(const part of ['Z99 x2','món bên kia x2']){
    const s=read('N01 + '+part);
    assert.equal(s.quick,false);
    assert.deepEqual(s.lines.map(l=>[l.raw,l.quantity,l.shopPrice]),[['N01',1,35000],[part,2,null]]);
  }
  const s=read('A01 hồng 90 + N01 40k');
  assert.equal(s.quick,false);
  assert.deepEqual(s.lines.map(l=>[l.conflict,l.price,l.shopPrice]),[[false,null,65000],[true,40000,35000]]);
  expectLines('A01 hồng 90 + N01',[[a,1],[n,1]],95000,{catalog:[a,b,{...n,livePrice:30000}]});
  assert.equal(read('A01 90 + N01').lines[0].ambiguous,true);
  expectLines('A01 90 + N01',[[a,1],[n,1]],100000,{thousands:false});
  for(const text of ['A01 hồng 90 90k + N01','A01 hồng 90 12kg + N01','A01 hồng 90 + N01 + túi vải']) assert.equal(read(text).quick,false,text);
});
test('FIX-03 17–19, 22 • xem lại ý định cả câu, SKU lặp và giới hạn',()=>{
  for(const phrase of ['hoặc','hay','/']){
    const s=read('A01 hồng 90 '+phrase+' 100 + N01');
    assert.equal(s.reviewOnly,true);
    assert.equal(s.lines.length,2);
    assert.equal(s.lines[0].choice,null);
    assert.equal(s.lines[1].choice.sku,'N01');
  }
  for(const text of ['A01 hồng 90 + N01 còn không?','N01 bỏ giúp chị + A01','hủy A01 + N01',
    'đổi A01 + N01','N01 giá ạ + A01 hồng 90','A01 hồng 90 còn ko + N01']){
    const s=read(text);
    assert.ok(!s.quick && s.reviewOnly,text);
  }
  const two=read('N01 + N01');
  assert.equal(two.quick,false);
  assert.equal(two.lines[1].repeat,true);
  for(const qty of ['x0','x1000','x2 x3']){
    const s=read('N01 '+qty+' + A01 hồng 90');
    assert.ok(!s.quick && s.lines[0].missing.includes('quantity'));
    assert.notEqual(s.lines[0].quantity,1);
  }
  const many=read(Array(21).fill('N01').join('+'));
  assert.equal(many.lines.length,21);
  assert.match(many.note,/20/);
  assert.equal(many.quick,false);
});

test('FIX-03 • giữ phần lạ trước/sau, nhận dấu cuối câu và chặn cụm nhiều size còn lời chưa hiểu',()=>{
  for(const phrase of ['túi bên kia x2','2 chiếc lạ']) {
    for(const text of [phrase+' + N01','N01 + '+phrase]){
      const s=read(text);
      assert.equal(s.quick,false);
      assert.equal(s.lines.length,2,text);
      assert.equal(s.lines.find(l=>l.unknown)?.quantity,2,text);
      assert.equal(s.lines.find(l=>!l.unknown)?.choice?.sku,'N01',text);
    }
  }
  for(const text of ['A01 hồng 90 và 100 bên kia + N01','A01 hồng 90 và 100 55 + N01','N01 + A01 hồng 90 x-1',
    'A01 hồng 90 + N01 x2.5','A01 hồng 90 x 2.5 + N01','A01 hồng 90 + N01 x -1']){
    assert.equal(read(text).quick,false,text);
  }
  for(const word of ['bỏ nha','giá ạ','còn không?']){
    const s=read('A01 hồng 90 + N01 '+word);
    assert.equal(s.reviewOnly,true);
    assert.equal(s.lines[1].choice?.sku,'N01');
  }
  expectLines('A01 hồng 90 + N01.',[[a,1],[n,1]],100000);
  expectLines('A01 hồng 90 và 100 + Nón mây!',[[a,1],[b,1],[n,1]],165000);
  const colors={catalog:[...catalog,{...a,sku:'A01-D-90',color:'Đen'}]};
  const s=read('A01 hồng 90 và đen 90 + N01',colors);
  assert.deepEqual(s.lines.map(l=>l.choice?.sku),['A01-H-90','A01-D-90','N01']);
  assert.equal(s.quick,true);
  const no=read('A01 hồng 90 và xanh 100 + N01');
  assert.equal(no.lines[0].choice?.sku,a.sku);
  assert.equal(no.lines[1].choice,null);
  assert.equal(no.quick,false);
});

test('FIX-04 • động từ dẫn cụm số lượng, đơn vị sau mã và vị trí nguyên văn',()=>{
  for (const text of ['N01 cho chị 2 bộ A01 hồng 90','N01 LẤY  2 bộ Gấu hồng 90'.normalize('NFD'),
    'N01 mua 2 bộ A01 hồng 90','N01 + 2 bộ A01 hồng 90']) {
    expectLines(text,[[n,1],[a,2]],165000);
    const lines=read(text).lines;
    assert.equal(lines[0].raw,'N01');
    assert.equal(lines[1].raw,text.replace(/^N01 (?:\+ )?/,''));
  }
  expectLines('A01 hồng 90 lấy 2 cái nón mây',[[a,1],[n,2]],135000);
  expectLines('A01 hồng 90 x2 N01 x3',[[a,2],[n,3]],235000);
  expectLines('N01 x3 cho em 2 bộ A01 hồng 90',[[n,3],[a,2]],235000);
  const uncertain=read('N01 2 cái A01 hồng 90');
  assert.equal(uncertain.quick,false);
  assert.deepEqual(uncertain.lines.map(l=>l.choice?.sku),['N01','A01-H-90']);
  assert.ok(uncertain.lines.every(l=>l.missing.includes('quantity') && !l.quantity));
  for (const name of ['nơ hồng','túi xanh','2 chiếc kẹp màu hồng','hồng phấn kèm túi']){
    const s=read('A01 hồng 90 + N01 + '+name);
    assert.deepEqual(s.lines.map(l=>l.choice?.sku),[a.sku,n.sku,undefined]);
    assert.equal(s.lines.at(-1).raw,name);
    assert.equal(s.quick,false);
  }
});

test('FIX-04 • phân biệt size và giá đi trước tên bắt đầu bằng đơn vị, số lượng viết liền',()=>{
  const cat={...n,sku:'B01',code:'B01',name:'Bộ mèo',aliases:[]};
  const options={catalog:[...catalog,cat]};
  expectLines('A01 hồng 90 Bộ mèo',[[a,1],[cat,1]],100000,options);
  expectLines('A01 hồng size 90 Bộ mèo',[[a,1],[cat,1]],100000,options);
  expectLines('N01 + 2 Bộ Gấu hồng 90',[[n,1],[a,2]],165000);
  expectLines('A01 hồng 90 lấy 2 nón mây',[[a,1],[n,2]],135000);
  expectLines('N01 lấy thêm 2bộ A01 hồng 90',[[n,1],[a,2]],165000);
  expectLines('N01 cho mình 2cái A01 hồng 90',[[n,1],[a,2]],165000);
  const uncertain=read('N01 35 Bộ Gấu hồng 90');
  assert.equal(uncertain.quick,false);
  assert.deepEqual(uncertain.lines.map(l=>l.choice?.sku),['N01','A01-H-90']);
  assert.equal(uncertain.lines[1].quantity,'');
});
