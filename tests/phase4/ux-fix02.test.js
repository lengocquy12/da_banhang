import test from 'node:test'
import assert from 'node:assert/strict'
import { fixture, act } from './ux-fixture.js'
import { pay } from '../../lib/pay/service.js'
import { status } from '../../lib/web/service.js'
import { orders } from '../../lib/phase3/orders.js'
import { report } from '../../lib/report/service.js'
import { finance } from '../../lib/finance/service.js'

async function expire(a, id) {
  await a.sql("UPDATE stock_orders SET expires_at=clock_timestamp()-interval '1 second' WHERE channel=$1 AND order_id=$2 AND expires_at IS NOT NULL", [id])
  await a.store.stockSweep(a.channel)
  await a.run()
}
async function receipt(a, id, op, amount, reference, extra={}) {
  const o = await a.detail(id)
  return pay(a.ctx(), op, {
    orderId:id, version:o.version, stockVersion:o.stock.version,
    verified:true, account:o.deposit.account, amount, reference,
    occurredAt:new Date().toISOString(), ...extra
  })
}

for (const source of ['zalo','manual']) {
  test('UX-01 FIX-02 • Đủ cọc, quá mốc giữ cũ, trả nốt trước giao ' + source, async t => {
    const a = await fixture(t)
    const {version} = await a.store.stockView(a.channel)
    await a.store.stockWrite(a.channel, act('policy',{minutes:15,version}))
    const {orderId:id} = await a.chat({source})
    await a.run()
    const end=(await a.detail(id)).stock.expiresAt
    assert.ok(end)
    await receipt(a,id,'manual',50000,'CK-1')
    await expire(a,id)
    await receipt(a,id,'additional',190000,'CK-2')
    const o = await a.detail(id)
    assert.deepEqual([o.net,o.due,o.deposit.cod,o.payments.length],[240000,0,0,2])
    assert.equal(o.stock.expiresAt,null)
    assert.deepEqual(o.stock.holds,[{sku:'A01-H-90',quantity:2}])
    const qr=await a.sql('SELECT amount,snapshot FROM pay_qr WHERE channel=$1 AND order_id=$2',[id])
    assert.equal(qr.length,1)
    assert.equal(Number(qr[0].amount),50000)
    assert.equal(new Date(qr[0].snapshot.holdEnd).getTime(),new Date(end).getTime())
    assert.equal((await a.jobs()).length,1)
  })
}

test('UX-01 FIX-02 • Web có hai khoản riêng, cùng cần đối chiếu sau hạn', async t => {
  const a = await fixture(t)
  const {orderId:id, token} = await a.place()
  await a.run()
  const first = await a.send(id,'amount','W1')
  const second = await a.send(id,'amount','W2')
  assert.deepEqual([first.state,second.state],['review','review'])
  await expire(a,id)
  for (const [i,ev] of [first,second].entries()) {
    const o = await a.detail(id)
    const op = o.deposit.expiredHold ? 'continueOrder' : 'reviewReceipt'
    await receipt(a,id,op,50001,'W'+(i+1),{
      reason:'Đã kiểm tra từng khoản và hàng giữ', eventId:ev.eventId, acceptLate:true
    })
    if (i===0) {
      assert.equal((await a.detail(id)).deposit.review,true)
      assert.equal((await a.jobs()).length,0)
      await assert.rejects(a.write(id,'stage',{stage:'ready'}))
    }
  }
  const o = await a.detail(id)
  assert.deepEqual([o.net,o.due,o.deposit.cod,o.payments.length],[100002,139998,139998,2])
  assert.deepEqual([o.deposit.review,o.deposit.temporary,(await a.jobs()).length],[false,false,1])
  const p = (await status(a.ctx('guest'),{token})).payment
  assert.deepEqual([p.image,p.deposit.received,p.deposit.cod],[null,100002,139998])
})

const reason='Đã so từng giao dịch trên sao kê và kiểm đủ hàng'
const proof=o=>({orderId:o.id,stockVersion:o.stock.version,version:o.version,verified:true,reason})
const balance=async a=>Number((await finance(a.ctx(),'snapshot')).totals.money)
async function finite(t){
  const a=await fixture(t)
  const {version}=await a.store.stockView(a.channel)
  await a.store.stockWrite(a.channel,act('policy',{minutes:1,version}))
  return a
}

// Chỉ dịch mốc giờ của đơn fixture, kể cả đơn đã thanh toán có hạn cũ sót lại.
async function oldHold(a,id){
  await a.sql("UPDATE stock_orders SET expires_at=clock_timestamp()-interval '1 second' WHERE channel=$1 AND order_id=$2",[id])
  await a.store.stockSweep(a.channel)
  return (await a.detail(id)).stock
}

test('UX-01 FIX-02 • đơn cũ đã nhận đủ cọc, đọc không sửa hạn, hai tab ghi thêm đúng 30.000đ',async t=>{
  const a=await finite(t),{orderId:id}=await a.chat()
  await a.run()
  await receipt(a,id,'manual',50000,'D1')
  const old=await oldHold(a,id)
  assert(old.overdue)
  const o=await a.detail(id)
  await orders(a.ctx(),'list')
  await orders(a.ctx(),'shift')
  await report(a.ctx(),'snapshot',{})
  await pay(a.ctx(),'snapshot')
  assert.deepEqual((await a.detail(id)).stock,old)
  const data={...proof(o),account:o.deposit.account,amount:30000,reference:'D 2',occurredAt:new Date().toISOString()}
  for(const role of ['staff','guest'])await assert.rejects(pay(a.ctx(role),'additional',data),{code:'DENIED'})
  for(const patch of [{verified:false},{account:'Quỹ khác'},{reference:'d1'},{stockVersion:old.version-1}])
    await assert.rejects(pay(a.ctx(),'additional',{...data,...patch}))
  assert.deepEqual((await a.detail(id)).stock,old)
  const tabs=[a.ctx(),a.ctx()]
  const writes=await Promise.allSettled(tabs.map(ctx=>pay(ctx,'additional',data)))
  const ok=writes.findIndex(r=>r.status==='fulfilled')
  assert.equal(writes.filter(r=>r.status==='fulfilled').length,1)
  assert.deepEqual(await pay(tabs[ok],'additional',data),writes[ok].value)
  await assert.rejects(receipt(a,id,'additional',30000,'d2'),{code:'DUPLICATE'})
  await a.run()
  const after=await a.detail(id)
  assert.deepEqual([after.net,after.due,after.deposit.cod,after.stock.expiresAt,after.payments.length],[80000,160000,160000,null,2])
  assert.deepEqual(after.stock.holds,old.holds)
  assert.equal((await a.jobs()).length,1)
})

test('UX-01 FIX-02 • Zalo đã in, nhận nốt sau hạn, sửa COD 190.000đ về 0đ trước bàn giao',async t=>{
  const a=await finite(t),start=await balance(a),{orderId:id}=await a.chat()
  await a.run()
  await receipt(a,id,'manual',50000,'ZZ1')
  await a.store.printing.tick([a.channel])
  await a.write(id,'stage',{stage:'ready'},'staff')
  const o=await a.detail(id)
  const bill={orderId:id,orderVersion:o.version,amount:190000,tracking:'TRACK-F2',carrier:'Hãng mô phỏng'}
  await pay(a.ctx(),'shipment',bill)
  await oldHold(a,id)
  await receipt(a,id,'additional',190000,'ZZ2')
  const paid=await a.detail(id)
  assert.equal(await balance(a)-start,240000)
  assert.equal(paid.payments.length,2)
  assert.equal((await a.detail(id,'staff')).printer.job.moneyChanged,true)
  const move={source:bill.tracking,version:paid.stock.version,shipmentVersion:1,verified:true}
  await assert.rejects(a.write(id,'ship',move),{code:'COD'})
  await assert.rejects(pay(a.ctx(),'shipment',{...bill,version:1,orderVersion:paid.version}),{code:'DUE'})
  assert.equal((await a.detail(id)).stock.state,'held')
  await pay(a.ctx(),'shipment',{...bill,version:1,orderVersion:paid.version,amount:0})
  await assert.rejects(a.write(id,'ship',move),{code:'STALE'})
  await a.write(id,'ship',{...move,shipmentVersion:2})
  const moved=await a.detail(id)
  assert.deepEqual([moved.stock.state,Number(moved.shipment.amount),moved.due],['shipped',0,0])
  await assert.rejects(receipt(a,id,'additional',10000,'ZZ3'))
  await a.store.printing.tick([a.channel])
  assert.equal((await a.jobs()).length,1)
  assert.equal(await balance(a)-start,240000)
})

async function pair(t,{second='amount'}={}){
  const a=await finite(t),{orderId:id,token}=await a.place()
  await a.run()
  const w1=await a.send(id,'amount','W1')
  const w2=await a.send(id,second,'W2')
  const when=new Date().toISOString()
  await a.sql('UPDATE stock_orders SET expires_at=$3 WHERE channel=$1 AND order_id=$2',[id,new Date(when)])
  await a.store.stockSweep(a.channel)
  await a.run()
  const event=(ev,at=when)=>({reason,eventId:ev.eventId,occurredAt:at})
  const one=()=>receipt(a,id,'continueOrder',50001,'W1',event(w1))
  const two=(extra={})=>receipt(a,id,'continueOrder',second==='missing'?50000:50001,'W2',{...event(w2),...extra})
  return {a,id,w1,w2,one,two,when,token}
}

test('UX-01 FIX-02 • đối chiếu ngược, quét kho và hai tab, webhook lặp chỉ có hai biên nhận',async t=>{
  const {a,id,w1,w2,one,when,token}=await pair(t)
  const initial=await balance(a)
  const o=await a.detail(id)
  const data={...proof(o),amount:50001,account:o.deposit.account,occurredAt:when,reference:'W2',eventId:w2.eventId}
  const tabs=[a.ctx(),a.ctx()]
  const writes=await Promise.allSettled(tabs.map(ctx=>pay(ctx,'continueOrder',data)))
  assert.equal(writes.filter(r=>r.status==='fulfilled').length,1)
  const j=writes.findIndex(r=>r.status==='fulfilled')
  assert.deepEqual(await pay(tabs[j],'continueOrder',data),writes[j].value)
  await a.store.stockSweep(a.channel)
  const partial=await a.detail(id)
  assert.deepEqual([partial.net,partial.deposit.missing,partial.deposit.review,partial.deposit.expiredHold,
    partial.deposit.temporary,partial.stock.overdue,partial.signals.length],[50001,0,true,true,true,true,1])
  assert.equal(partial.signals[0].id,w1.eventId)
  assert.equal(new Date(partial.stock.expiresAt).toISOString(),when)
  assert.equal((await orders(a.ctx(),'shift')).counts.review,1)
  assert.equal((await a.jobs()).length,0)
  const p=(await status(a.ctx('guest'),{token})).payment
  assert.deepEqual([p.state,p.image,p.checkout],['review',null,null])
  await assert.rejects(pay(a.ctx(),'continueOrder',{...proof(partial),renew:true}))
  await assert.rejects(a.write(id,'stage',{stage:'ready'},'staff'))
  await assert.rejects(pay(a.ctx(),'shipment',{orderId:id,orderVersion:partial.version,carrier:'Mẫu',tracking:'W',amount:189999}))
  await Promise.all([a.store.stockSweep(a.channel),one(),a.send(id,'amount','W2')])
  await a.send(id,'amount','W1')
  await a.run()
  const after=await a.detail(id)
  assert.deepEqual([after.net,after.deposit.cod,after.deposit.review,after.stock.expiresAt],[100002,139998,false,null])
  assert.deepEqual(after.payments.map(x=>x.reference),['W2','W1'])
  assert.deepEqual(after.stock.holds,o.stock.holds)
  assert.equal((await a.jobs()).length,1)
  assert.equal(await balance(a)-initial,100002)
  assert.equal((await a.sql('SELECT * FROM pay_qr WHERE channel=$1 AND order_id=$2',[id])).length,1)
})

test('UX-01 FIX-02 • khoản thứ hai về sau hạn phải đồng ý riêng, không dùng lệnh thu thường',async t=>{
  const {a,id,one,two,w2}=await pair(t)
  assert.equal((await one()).timing,'onTime')
  const occurredAt=new Date().toISOString()
  await assert.rejects(two({occurredAt}),{code:'LATE'})
  for(const op of ['additional','manual','reviewReceipt'])
    await assert.rejects(receipt(a,id,op,50001,'W2',{eventId:w2.eventId,occurredAt,reason}))
  assert.equal((await a.detail(id)).net,50001)
  assert.equal((await a.jobs()).length,0)
  assert.equal((await two({occurredAt,acceptLate:true})).timing,'late')
  const final=await a.detail(id)
  assert.equal(final.deposit.cod,139998)
  assert.equal((await a.jobs()).length,1)
  assert.deepEqual(final.decisions.map(x=>x.timing),['late','onTime'])
})

test('UX-01 FIX-02 • W2 không thuộc đơn phải xác minh, ghi chú không đóng cảnh báo',async t=>{
  const {a,id,one,w2}=await pair(t)
  await one()
  await pay(a.ctx(),'resolve',{eventId:w2.eventId,reason})
  await a.store.stockSweep(a.channel)
  const o=await a.detail(id)
  assert.deepEqual([o.net,o.deposit.review,o.stock.state,(await a.jobs()).length],[50001,true,'held',0])
  const data={...proof(o),eventId:w2.eventId,decision:'unrelated'}
  await assert.rejects(pay(a.ctx(),'resolve',{...data,reason:''}))
  await assert.rejects(pay(a.ctx('staff'),'resolve',data),{code:'DENIED'})
  await pay(a.ctx(),'resolve',data)
  const d=await a.detail(id)
  assert.deepEqual([d.net,d.deposit.cod,d.deposit.review,d.deposit.temporary,d.payments.length],[50001,189999,false,false,1])
  assert.equal((await a.jobs()).length,1)
  assert(d.decisions.some(v=>v.outcome==='unrelated'&&v.actor==='owner'&&v.reason===reason))
})

test('UX-01 FIX-02 • thiếu webhook độc lập vẫn chặn soạn và in sau khi xác minh khoản thứ nhất',async t=>{
  const {a,id,one,two}=await pair(t,{second:'missing'})
  await one()
  const o=await a.detail(id)
  assert.deepEqual([o.deposit.review,o.deposit.expiredHold,o.signals.length,(await a.jobs()).length],[true,true,1,0])
  await assert.rejects(a.write(id,'stage',{stage:'ready'}))
  await two()
  const d=await a.detail(id)
  assert.deepEqual([d.net,d.deposit.cod,d.deposit.review,d.payments.length,(await a.jobs()).length],[100001,139999,false,2,1])
})

test('UX-01 FIX-02 • miễn cọc hoặc đã hoàn một phần không được coi là đã nộp đủ cọc để vượt hạn',async t=>{
  const a=await finite(t)
  const {orderId:id}=await a.chat()
  await a.run()
  await receipt(a,id,'manual',20000,'PART')
  await orders(a.ctx(),'waive',{id,version:(await a.detail(id)).version,reason})
  const waived=await a.detail(id)
  assert.deepEqual([waived.deposit.waived,waived.net,waived.deposit.cod,waived.stock.expiresAt],[true,20000,220000,null])
  await oldHold(a,id)
  await assert.rejects(receipt(a,id,'additional',30000,'WAIVE'),{code:'DEPOSIT'})
  assert.equal((await a.detail(id)).net,20000)

  const {orderId:other}=await a.chat()
  await a.run()
  await receipt(a,other,'manual',80000,'FULL')
  const change=async(op,data)=>{
    const o=await a.detail(other)
    return a.store.manage({channel:a.channel,roomId:o.roomId},
      {...act(op,data),customer:o.customer,version:o.version,draftVersion:o.draftVersion})
  }
  const price=n=>change('edit',{lines:[{position:1,sku:'A01-H-90',quantity:2,price:n}],reason})
  await price(30000)
  const adjusted=await a.detail(other)
  assert.equal(adjusted.refund,20000)
  await change('refund',{method:'bank',amount:20000,reference:'REFUND',verified:true,account:adjusted.deposit.account,
    receiptId:adjusted.payments[0].id,occurredAt:new Date().toISOString(),reason})
  await price(120000)
  await oldHold(a,other)
  await assert.rejects(receipt(a,other,'additional',30000,'AFTER'),{code:'HOLD'})
  const d=await a.detail(other)
  assert.deepEqual([d.net,d.payments.length,d.stock.state],[60000,2,'held'])
})

test('UX-01 FIX-02 • không cọc nhả một lần, cọc dở không tự gia hạn và không phát QR mới',async t=>{
  const a=await finite(t)
  const {orderId:empty}=await a.chat(),{orderId:part,token}=await a.place()
  await a.run()
  await receipt(a,part,'manual',20000,'A20')
  await a.run()
  const before=await a.detail(part)
  const qrs=()=>a.sql('SELECT request_id FROM pay_qr WHERE channel=$1 AND order_id=$2 ORDER BY sequence_no',[part])
  const original=await qrs()
  for(const id of [empty,part]){
    for(const table of ['stock_orders','pay_qr'])
      await a.sql("UPDATE "+table+" SET expires_at=clock_timestamp()-interval '1 second' WHERE channel=$1 AND order_id=$2",[id])
  }
  assert.deepEqual(await a.store.stockSweep(a.channel),['A01-H-90'])
  assert.deepEqual(await a.store.stockSweep(a.channel),[])
  await a.run()
  const e=await a.detail(empty),p=await a.detail(part)
  assert.deepEqual([e.stock.state,e.stock.holds.length,e.net],['released',0,0])
  await assert.rejects(receipt(a,empty,'additional',50000,'E'))
  assert.deepEqual([p.net,p.deposit.missing,p.deposit.expiredHold,p.deposit.review,p.stock.overdue],[20000,30000,true,true,true])
  assert.deepEqual(p.stock.holds,before.stock.holds)
  for(const op of ['manual','additional'])await assert.rejects(receipt(a,part,op,30000,'A30'))
  await assert.rejects(receipt(a,part,'continueOrder',30000,'A30',{reason}),{code:'LATE'})
  assert.equal((await status(a.ctx('guest'),{token})).payment.image,null)
  assert.deepEqual(await qrs(),original)
  await receipt(a,part,'continueOrder',30000,'A30',{reason,acceptLate:true})
  assert.deepEqual(await qrs(),original)
  assert.equal((await a.detail(part)).deposit.cod,190000)
})

test('UX-01 FIX-02 • giao dịch phát lại khác cách viết cùng mã chỉ nối biên nhận',async t=>{
  const a=await finite(t),{orderId:id}=await a.place()
  await a.run()
  const first=await a.send(id,'amount','W 1')
  const replay=await a.send(id,'amount','w1')
  await expire(a,id)
  for(const e of [first,replay]){
    await receipt(a,id,'continueOrder',50001,'W1',{eventId:e.eventId,reason,acceptLate:true})
  }
  const o=await a.detail(id)
  assert.deepEqual([o.net,o.due,o.payments.length,o.deposit.review,(await a.jobs()).length],[50001,189999,1,false,1])
  const events=(await pay(a.ctx(),'snapshot')).reviews
  assert.equal(events.length,2)
  assert(events.every(e=>e.detail.receipt===o.payments[0].id))
})
