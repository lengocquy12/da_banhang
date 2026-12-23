// Bản thử FIN. Không DB và không tổ chức thu, hoàn hay chuyển tiền.
// Hai điều kiện bảo vệ đầu vào trước tích hợp. Đây là các ca mới ngoài bộ 32 ca cũ.
import test from 'node:test';
import assert from 'node:assert/strict';
import {calculateFinance} from '../../lib/finance/index.js';
import {opening,event,cycle} from './fixtures.js';

test('F1 • Không thể coi hai lần bàn giao 60.000đ là hợp lệ nếu tổng hàng thuộc shop chỉ 60.000đ',()=>{
  const state={...opening,bank:9940000,inventory:60000};
  const one=event(1,'PX1','handover',{order:'D1',cost:60000});
  const two=event(2,'PX2','handover',{order:'D2',cost:60000});
  const r=calculateFinance({opening:state,events:[one,one]});
  assert.equal(r.totals.inventory,60000n);
  assert.equal(r.totals.profit,0n);
  assert.throws(()=>calculateFinance({opening:state,events:[one,two]}),/vốn|tồn|vượt|hàng|inventory/i);
});

const base={...opening,bank:9920000,inventory:80000};
const delivered=[
  event(1,'CK1','deposit',{order:'D1',amount:100000,account:'bank'}),
  event(2,'PX1','handover',{order:'D1',cost:80000}),
  event(3,'GH1','delivered',{order:'D1',amount:100000})
];

test('F2 • Hợp đồng trả toàn đơn không được âm thầm đảo cả đơn khi nhận dữ liệu trả một phần',()=>{
  const partial=event(4,'TL1','return',{order:'D1',delivery:'GH1',amount:35000,cost:20000});
  // Phiên B chỉ có hợp đồng trả toàn đơn. Không đủ định danh dòng để phân bổ.
  assert.throws(()=>calculateFinance({opening:base,events:[...delivered,partial]}),
    /trả|phần|dòng|hỗ trợ|hợp lệ|trường|return|toàn đơn/i);
});

test('Đối chứng • Trả nguyên đơn theo hợp đồng B vẫn đảo đúng một lần',()=>{
  const full=event(4,'TL1','return',{order:'D1',delivery:'GH1'});
  const {totals:t}=calculateFinance({opening:base,events:[...delivered,full,full]});
  assert.deepEqual([t.inventory,t.revenue,t.advances,t.profit],[80000n,0n,100000n,0n]);
});

test('Đối chứng • Bộ số vốn 10 triệu giữ kết quả gốc',()=>{
  const {totals:t}=calculateFinance({opening,events:cycle});
  assert.deepEqual([t.money,t.inventory,t.cod,t.netAssets,t.profit],[4200000n,5880000n,0n,10080000n,100000n]);
});
