import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {dayInShop,filters,summarize,report} from '../../lib/report/service.js';
import {finance} from '../../lib/finance/service.js';
import {testDatabase} from '../engine.js';
import {postgresDatabase} from '../../lib/orders/database.js';

test('REPORT • mốc nửa đêm Việt Nam, tuần thứ Hai đến Chủ nhật, tháng nhuận, khoảng tùy chọn',()=>{
  assert.equal(dayInShop('2024-02-29T16:59:59.999Z'),'2024-02-29');
  assert.equal(dayInShop('2024-02-29T17:00:00.000Z'),'2024-03-01');
  for(const [period,day,a,b] of [['week','2024-03-03','2024-02-26','2024-03-03'],
    ['month','2024-02-03','2024-02-01','2024-02-29'],['day','2024-01-01','2024-01-01','2024-01-01']]) {
    const {from,to}=filters({period,day});
    assert.deepEqual([from,to],[a,b]);
  }
  assert.throws(()=>filters({period:'custom',from:'2024-02-30',to:'2024-03-01'}));
  assert.throws(()=>filters({source:'web',roomId:'200'}));
});
const line=(key,type,source,revenue,profit,other={})=>({
  source:{key,type,source,roomId:source==='tiktok_live'?'55':null,at:'2024-05-01T00:15:00+07:00'},
  changes:{money:'0',revenue,cogs:'0',expenses:'0',profit,...other}
});
test('REPORT • nguồn + chi phí chung bằng tổng, tách lãi, tiền thực nhận, phiên, không đổi null thành 0',()=>{
  const fin={opened:true,opening:{asOf:'2024-04-01T00:00:00Z'},journal:[
    line('D1','delivered','tiktok_live','240000','120000',{cogs:'120000'}),
    line('S1','settlement','tiktok_live','0','-20000',{expenses:'20000',money:'220000'}),
    line('D2','delivered','web','100000','20000',{cogs:'80000'}),
    line('D3','delivered','zalo','60000','30000',{cogs:'30000'}),
    line('F1','expense',null,'0','-40000',{expenses:'40000',money:'-40000'})]};
  const all=opts=>summarize(fin,[{id:3,at:'2024-05-01T00:00:00+07:00',amount:'700000',source:'web'}],
    filters({period:'day',day:'2024-05-01',...opts}));
  const {performance:p,sales,unallocated}=all();
  assert.deepEqual(p,{confirmed:'700000',received:'220000',revenue:'400000',cogs:'230000',expenses:'60000',profit:'110000'});
  assert.equal(sales.reduce((n,row)=>n+BigInt(row.profit),0n),BigInt(p.profit));
  assert.equal(unallocated,'40000');
  assert.equal(all({source:'web'}).performance.profit,'20000');
  assert.equal(all({roomId:'55'}).performance.profit,'100000');
  assert.equal(all({roomId:'66'}).performance.profit,'0');
  assert.equal(all({day:'2024-05-02'}).performance.revenue,'0');
  fin.journal.push(line('D4','delivered','zalo','60000',null,{cogs:null}));
  assert.equal(all().performance.profit,null);
  assert.equal(all({source:'web'}).performance.profit,'20000');
});
test('REPORT • chưa mở sổ, phân quyền, đọc lại chứng từ tài chính cùng snapshot',async t=>{
  const db=process.env.ORDER_PG_TEST==='1'?postgresDatabase('test'):await testDatabase();
  t.after(()=>db.close());
  if(db.target)assert.equal((await db.check()).schema,'shop_tests');
  const ctx={db,channel:'rep'+uuid().slice(0,8),role:'owner',actor:'Thử báo cáo',practice:true};
  const read=()=>report(ctx,'snapshot',{});
  await assert.rejects(report({...ctx,role:'staff'},'snapshot'),{code:'DENIED'});
  await assert.rejects(report(ctx,'snapshot',{channel:'other'}),{code:'DENIED'});
  await assert.rejects(report(ctx,'snapshot',{roomId:'99'}),{code:'ROOM'});
  assert.equal((await read()).performance.profit,null);
  await finance({...ctx,requestId:uuid()},'open',{version:0,cash:10000000,bank:0,initialCapital:10000000,
    contributed:0,withdrawn:0,otherAssets:0,otherPayables:0,otherReceivables:0});
  await finance({...ctx,requestId:uuid()},'entry',{version:1,type:'expense',category:'advertising',party:'Đơn vị quảng cáo',
    amount:100000,account:'cash',reference:'QC20'});
  const view=await read(),ledger=await finance(ctx,'snapshot',{});
  assert.equal(view.total.money,'9900000');
  assert.equal(view.performance.profit,'-100000');
  assert.deepEqual(view.total,ledger.totals);
  assert.equal(view.documents[0].source.reference,'QC20');
  assert.equal(view.unallocated,'100000');
  assert.equal((await read()).performance.profit,'-100000');
});
