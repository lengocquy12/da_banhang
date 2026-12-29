# UX-01 FIX-02 · Giữ đúng tiền và COD sau khi hết hạn giữ hàng

**Tiem Sua Kid · 29/12/2026**  
[Repo](https://github.com/lengocquy12/da_banhang) · [Bản đã kiểm tra 6a3e91b](https://github.com/lengocquy12/da_banhang/commit/6a3e91bb7876e111bf328a5526afae15249ad41e) · Nhánh `ux/UX-01`

Hãy trực tiếp sửa hai tình huống dưới đây, thêm kiểm thử và bàn giao bản có thể nghiệm thu. Ưu tiên tránh thu trùng tiền khách. Không mở rộng sang tính năng mới. Hai lỗi gốc của FIX-01 đã đạt ở các tình huống chuẩn. Giữ nguyên các kết quả đó.

## 1. Làm việc đúng bản

- Đọc hướng dẫn repo, `docs/Prompt_Tiem_Sua_Kid_UX-01_FIX-01.md`, `docs/UX_01_FIX_01_KIEM_THU.md`, `docs/UX_01_BAN_HANG_NHANH.md`, `lib/pay/README.md` và roadmap. Kiểm tra nhánh, SHA, thay đổi chưa commit. Tiếp tục trên `ux/UX-01` hoặc nhánh sửa có commit trên. Nếu đã có thay đổi mới thì tái hiện lại, chỉ sửa phần còn sai.
- Dùng Node 24, PGlite và PostgreSQL 17 local trong đích kiểm thử. Bảo toàn dữ liệu, tệp cấu hình và thay đổi riêng. Không truy cập DB bán, không gửi tin, không dùng giao dịch, máy in hoặc webhooks thật. Không reset, tự push, merge hay triển khai.
- Luồng chuẩn vẫn là cọc cố định một lần mỗi đơn, tự tạo QR số cọc thiếu, COD phần còn lại. Giữ nguyên việc khách không chọn phương thức. Với người bán, không thêm bước cho đơn bình thường.

## 2. Hai tình huống đã tái hiện

| Đường đi | Hiện tượng trên 6a3e91b | Kết quả cần đạt |
|---|---|---|
| Đơn Zalo, nhập tay hoặc từ bình luận TikTok, có hạn giữ hữu hạn | Đã ghi cọc đủ trước hạn. Sau khi qua hạn cũ, chủ shop ghi khoản chuyển thêm thì gặp `DEPOSIT`. Hệ thống vẫn cho lập vận đơn theo số nợ cũ. | Ghi đúng khoản đã xác minh trước bàn giao. Tính lại COD ngay. Chặn giao theo vận đơn cũ khi COD thay đổi. |
| Đơn web có hai giao dịch khác nhau cùng cần xác minh khi quá hạn | Ghi xong khoản đầu thì khoản thứ hai bị cả hai lệnh từ chối. Đơn vẫn giữ kho và chờ đối chiếu. | Cho chủ shop xử lý hết từng cảnh báo trên cùng đơn. Chỉ chuyển soạn và in khi đã đủ cọc và không còn việc cần đối chiếu. |

### A. Đã đủ cọc, khách chuyển thêm sau hạn giữ cũ

Đặt chính sách kho giữ 1 phút. Chốt đơn Zalo 240.000đ. Ghi cọc 50.000đ trước hạn. Chờ qua một phút rồi quét kho. Khi khách đã chuyển nốt 190.000đ, dùng **Khác → Ghi khoản khách chuyển thêm** với mã giao dịch khác và thời điểm thực nhận.

Trên bản gốc, `additional` trả lỗi “Đã hết giữ”. Thử `continueOrder` cũng bị từ chối. Đã kiểm chứng khi để đồng hồ chạy tự nhiên trên PGlite, hệ thống vẫn chấp nhận soạn, tạo vận đơn và ghi bàn giao COD 190.000đ. Đây là nguy cơ thu trùng nếu nhân viên tiếp tục giao. Chưa có khoản thu thật. Các thử nghiệm rút ngắn thời gian trên PostgreSQL 17.9 cho cùng kết quả từ chối ghi, kể cả đơn từ bình luận dùng VietQR local.

**Đích** với khoản 190.000đ đã được chủ shop xác minh là thu trực tiếp 240.000đ, nợ 0đ, COD 0đ, hai biên nhận, một bill tự động. Thử thêm khoản 30.000đ thay cho 190.000đ, COD phải là 160.000đ. Giao dịch chưa được xác minh không được tính là tiền về.

### B. Hai khoản cần đối chiếu, cửa sổ giữ hàng đã hết

Đơn web cùng tổng và chính sách cọc. Mô phỏng hai giao dịch riêng `W1` và `W2`, mỗi giao dịch 50.001đ, lệch 1đ so với QR. Đợi hết hạn rồi chủ shop kiểm tra từng giao dịch. Cả hai đều thuộc đơn. Trong lần thử để đồng hồ chạy thật, hai khoản đã báo trước hạn, thời điểm ghi sau hạn.

- Sau khoản đầu, `net = 50001`, `missing = 0`, `stock.overdue = true`, `deposit.expiredHold = false`, `review = true` và còn một cảnh báo. Không in lúc này là đúng.
- Ghi tiếp qua `reviewReceipt` bị chặn do quá hạn. Dùng `continueOrder` lại bị chặn vì `expiredHold` đã bằng false. Kiểm chứng đối chứng khi còn hạn thì hai khoản đều ghi được.
- Sau khi xác minh đủ hai khoản, cần đúng 100.002đ đã nhận, COD 139.998đ, hai biên nhận, một bill. Trang khách không hiện QR hay mời chuyển thêm. Nếu khoản thứ hai được xác minh không thuộc đơn, phải kết luận riêng có lý do và COD là 189.999đ.

## 3. Điểm cần sửa

1. Đọc `lib/pay/deposit.js` dòng 113–128 và 160–171. `expiredHold` hiện phụ thuộc `raw.missing > 0`. `finishDeposit` chỉ xóa hạn trong nhánh web tạm. Với đơn do người bán xác nhận, hàng có tiền vẫn được giữ nhưng mốc cũ còn tác dụng ở lệnh ghi tiền.
2. Đọc `lib/pay/transfers.js` dòng 129–155 và 190–205. Đối chiếu kiểm tra lúc vào và sau khi ghi. `reviewReceipt` và `additional` chặn `row.overdue`, còn `continueOrder` yêu cầu `d.expiredHold`. Tách điều kiện đủ cọc, tình trạng giữ hàng thực tế, thời điểm hết hạn gốc và cảnh báo chưa xong. Không bỏ kiểm tra hạn trên toàn hệ thống.
3. Với đơn đã đủ cọc, đã xác nhận, không vướng đối chiếu và vẫn giữ đủ hàng trước bàn giao, đừng để hạn cũ chặn khoản chuyển thêm hợp lệ. Xử lý cả đơn đã có trước khi nâng cấp vẫn lưu thời điểm cũ. Chỉ xử lý hạn trong giao dịch nghiệp vụ có khóa. Đọc danh sách hoặc báo cáo không được làm thay đổi dữ liệu.
4. Với đơn còn cảnh báo cần kiểm chứng, duy trì khả năng xác minh từng giao dịch sau hạn dù đã đủ mức cọc. Giữ mốc hạn để phân biệt tiền về trước và sau hạn. Tiền đến muộn cần chủ shop xác nhận riêng. Ghi chú, đóng cảnh báo kỹ thuật hoặc tải lại trang không tự ghi biên nhận. Không gán nhầm “Không thuộc đơn” chỉ để thoát lỗi.
5. Kiểm tra `lib/pay/shared.js`, `lib/stock/orders.js`, `lib/pay/cod.js`, `public/desk/handling.js`, `public/desk/deposit.js` và các đường API, Socket.IO. Giao diện phải chọn được lệnh hợp lệ từ trạng thái máy chủ. Nếu đang đối chiếu thì chặn giao và nhắc chuyển. Nếu thay đổi COD sau khi đã lưu vận đơn, từ chối bàn giao bản cũ, kể cả khi số mới là 0đ. Với bill đã in, chỉ cảnh báo so lại số tiền.
6. Bảo toàn khóa phiên bản, phân quyền, xác minh tài khoản, mã tham chiếu chống trùng, kiểm tra đủ SKU và chữ ký cổng. Không tự ghi dựa trên ảnh, không nhân biên nhận khi hai tab thao tác hoặc webhook đến muộn. Không mở lại đơn đã nhả, hủy, giao hay hoàn. Không gia hạn hoặc tạo QR thu phần COD. Không chỉnh hạn toàn kho để che lỗi.

## 4. Kiểm thử tái hiện

Đặt đoạn dưới vào `tests/phase4/ux-fix02.test.js`. Đã chạy độc lập và cả ba ca đều thất bại đúng ở `DEPOSIT` trên 6a3e91b. Nếu thay đổi cách chọn lệnh, cập nhật lời gọi cho khớp với UI thật và giữ nguyên các kết quả cần kiểm chứng. SQL chỉ mô phỏng đồng hồ của đúng đơn thử. Thực hiện cả một lượt qua hạn tự nhiên.

```js
import test from 'node:test'
import assert from 'node:assert/strict'
import { fixture, act } from './ux-fixture.js'
import { pay } from '../../lib/pay/service.js'
import { status } from '../../lib/web/service.js'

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
  test('Đủ cọc, quá mốc giữ cũ, trả nốt trước giao ' + source, async t => {
    const a = await fixture(t)
    const {version} = await a.store.stockView(a.channel)
    await a.store.stockWrite(a.channel, act('policy',{minutes:15,version}))
    const {orderId:id} = await a.chat({source})
    await a.run()
    assert.ok((await a.detail(id)).stock.expiresAt)
    await receipt(a,id,'manual',50000,'CK-1')
    await expire(a,id)
    await receipt(a,id,'additional',190000,'CK-2')
    const o = await a.detail(id)
    assert.deepEqual([o.net,o.due,o.deposit.cod,o.payments.length],[240000,0,0,2])
    assert.equal((await a.jobs()).length,1)
  })
}

test('Web có hai khoản riêng, cùng cần đối chiếu sau hạn', async t => {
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
```

Thêm ca thứ tư vào `tests/pay/ux-qr.test.js` để dùng lại `shop`, `cmd` và `now` của tệp. Cấu hình `local` tại đây dùng kho dữ liệu thử và thông tin ngân hàng giả.

```js
test('VietQR local comment', async()=>{
 const s=await shop('local');
 await s.ctx.store.stockWrite(s.ctx.channel,cmd('policy',{minutes:15,version:(await s.ctx.store.stockView(s.ctx.channel)).version}));
 const o=await s.order(); await s.queue(); await o.manual('C1',50000,'SHOP THU');
 const d=await o.detail();
 if(d.stock.expiresAt)await s.sql("UPDATE stock_orders SET expires_at=clock_timestamp()-interval '1 second' WHERE channel=$1");
 await s.ctx.store.stockSweep(s.ctx.channel);
 await s.run('additional',{orderId:d.id,version:d.version,stockVersion:d.stock.version,account:'SHOP THU',reference:'C2',amount:190000,verified:true,occurredAt:now()});
 assert.equal((await o.detail()).due,0)
});
```

## 5. Bản sửa thử để đối chiếu

Đây là diff trên bản sao riêng của `6a3e91b`. Trên bản gốc, cả bốn ca bổ sung đều gặp `DEPOSIT` trên PostgreSQL 17.9 và PGlite. Trên bản sao có diff, 48/48 ca chọn lọc trên PGlite đạt, gồm bốn ca trên cùng các ca trong `ux-fix01.test.js` và `ux-qr.test.js`. Một ca bổ sung mô phỏng dữ liệu cũ có mốc hạn sót lại cũng đạt. Diff chưa được đưa vào GitHub.

Dùng làm điểm bắt đầu, đối chiếu ngữ cảnh và hoàn thiện trong repo. Kiểm tra kỹ các đường gọi `finishDeposit`, các cảnh báo đang chờ chứng từ, lịch sử hạn giữ, trường hợp miễn cọc, một phần hoàn và đơn đã lập vận đơn. Không bỏ qua điều kiện bảo vệ vì bản thử đã qua vài nhóm test. Nếu trạng thái nào không đủ điều kiện, giữ khóa đúng phạm vi và cung cấp lối xử lý cho chủ shop.

```diff
--- a/lib/pay/deposit.js
+++ b/lib/pay/deposit.js
@@ -114,8 +114,8 @@
     const raw=calculateDeposit(r.answer.total,r.fixed,Number(r.direct),!!r.waived_at,r.answer.due);
     const terminal=r.status==='cancelled'||r.held==='released'||r.held==='closed';
     const shipped=r.held==='shipped',expired=r.expires_at && Date.parse(r.expires_at)<=Date.now();
-    const expiredHold=r.held==='held' && r.overdue && !terminal && raw.missing>0;
-    const partialExpired=expiredHold && raw.received>0;
+    const expiredHold=r.held==='held' && r.overdue && !terminal && (raw.missing>0 || r.disputed);
+    const partialExpired=expiredHold && raw.missing>0 && raw.received>0;
     const review=!!(r.disputed||raw.excess||r.answer.refund||partialExpired||
       raw.missing && (r.awaiting||r.qr_state==='review'));
     // Đủ số tiền cọc và đã đối chiếu xong là hai điều kiện độc lập.
@@ -159,7 +159,11 @@
 // Lệnh in do worker lấy sau commit. Không gọi máy in, mạng hoặc mở giao dịch lồng.
 export async function finishDeposit(q,channel,id,printing){
   const d=await depositFor(q,channel,id);
-  if(!d?.ready || d.review || !d.temporary)return false;
+  if(!d?.ready || d.review)return false;
+  if(!d.temporary){
+    if (d.received>=d.target && d.received>0) await q("UPDATE stock_orders SET expires_at=NULL WHERE channel=$1 AND order_id=$2 AND state='held' AND expires_at IS NOT NULL",[channel,id]);
+    return false;
+  }
   const [row]=await q(`UPDATE order_deposits d SET temporary=false,confirmed_at=clock_timestamp()
     FROM managed_orders m JOIN stock_orders h ON h.channel=m.channel AND h.order_id=m.id
     WHERE d.channel=$1 AND d.order_id=$2 AND d.temporary AND m.channel=d.channel AND m.id=d.order_id
--- a/lib/pay/transfers.js
+++ b/lib/pay/transfers.js
@@ -133,6 +133,7 @@
   check(row.status==='confirmed','DUE','Kiểm tra trạng thái và chứng từ đơn gốc.');
   check(!row.tracking || row.stock==='held','COD','Đã giao hãng. Đối chiếu khoản thu hộ và ghi tại đơn gốc.');
   const resume=op==='continueOrder',review=op==='reviewReceipt';
+  const paidBefore=op==='additional' && row.stock==='held' && d?.ready && !d.temporary && !d.review && d.received>0 && d.received>=d.target;
   if(!d){
     check(op==='manual','DEPOSIT','Đơn không áp dụng cọc cố định.');
     check(amount(data.amount)<=row.due,'DUE','Khoản chuyển vượt số còn phải thu.');
@@ -151,7 +152,7 @@
       return renew(ctx,q,row,reason);
     }
   } else {
-    check(!d.expiredHold && !row.overdue,'DEPOSIT','Đã hết giữ. Đối chiếu tại đơn trước khi tiếp tục.');
+    check(!d.expiredHold && (!row.overdue || paidBefore),'DEPOSIT','Đã hết giữ. Đối chiếu tại đơn trước khi tiếp tục.');
   }
   const when=instant(data.occurredAt),paid=amount(data.amount),reference=word(data.reference);
   check(word(data.account,80)===d.account && Date.parse(when)>=new Date(d.startedAt).getTime()-2000,
@@ -200,7 +201,7 @@
   if(signal)await conclude(ctx,q,signal,reason,'receipt',result.paymentId);
   // Nếu hết hạn ngay lúc ghi, rollback cả biên nhận và biến động kho của lệnh này.
   const fresh=await orderFor(q,channel,row.orderId);
-  check(fresh.stock==='held' && fresh.fullyHeld && (resume || !fresh.overdue),'HOLD','Hạn giữ đã đổi. Mở lại đơn để kiểm tra.');
+  check(fresh.stock==='held' && fresh.fullyHeld && (resume || !fresh.overdue || paidBefore),'HOLD','Hạn giữ đã đổi. Mở lại đơn để kiểm tra.');
   await enqueue(q,channel,row.orderId);
   await finishDeposit(q,channel,row.orderId,ctx.store?.printing);
   return {...result,orderId:row.orderId,...(reason?{reason,eventId:signal?.request_id??null}:{}),
```

## 6. Nghiệm thu và bàn giao

- Chạy các ca mới trước và sau sửa, cả PGlite và PostgreSQL 17. Dùng schema `shop_tests`, máy in mô phỏng và tài khoản giả. Với dữ liệu cũ, cho fixture dựng một đơn đã đủ cọc và còn mốc giữ quá khứ trên `stock_orders`. Kiểm tra vẫn nhận thêm được 30.000đ trên đơn, COD 160.000đ, không nhân bill.
- Bổ sung ca web có hai giao dịch báo trước hạn nhưng xử lý sau hạn, thứ tự ngược, một giao dịch đến muộn, lặp webhook và hai tab. Phân biệt hai mã giao dịch thật với một mã phát lại. Không cho một biên nhận cộng hai lần. Không nhả hàng khi đang chờ đối chiếu.
- Chạy trọn luồng đơn Zalo có vận đơn COD 190.000đ đã lưu trước lần chuyển thêm. Xác nhận nhận thêm 190.000đ. Kiểm tra không thể giao theo vận đơn cũ, lưu lại COD 0đ rồi mới bàn giao được. Sổ thu trực tiếp đúng 240.000đ. Nếu đã in, giữ một lần tự in và cảnh báo nhân viên so lại số thu.
- Đối chứng đơn chưa cọc và không có báo có vẫn tự nhả đúng một lần. Cọc dở 20.000đ vẫn phải xác minh phần còn thiếu sau hạn, không tự gia hạn và không tự ghi tiền. Hết hạn QR không làm QR sống lại. Kiểm tra chủ shop, nhân viên, khách, hai kích thước 375 px và 1366 px.
- Kiểm tra `npm run db:check -- --test --practice --acceptance` trên đích thử. Chạy `npm test`, `npm run test:pg`, `npm run test:trial` và `npm run test:recovery`. Trên Windows có thể thay `npm` bằng `npm.cmd`. Chạy cả bài HTTPS gốc. Nếu có proxy, bảo đảm các địa chỉ loopback thử và `shop.example.test` được ánh xạ về đúng máy chủ kiểm thử. Không hạ xác minh TLS hoặc bỏ qua ca lỗi.
- Đối chiếu kết quả giữa giao diện, biên nhận, COD, tồn, sổ và hàng đợi in. Cập nhật nhật ký roadmap, tài liệu kiểm thử và hướng dẫn ngắn nếu cần. Bàn giao SHA nền, diff, kết quả từng bộ, phần chưa thử thật và kết luận có thể gộp hay chưa. Không tự gộp.

**Điều kiện đề nghị merge** là các tình huống trên đã xử lý được tại đơn, không có đường giao sai COD khi thông tin giao dịch đã được ghi nhận hoặc đang chờ xác minh, không cộng trùng tiền hay in thêm và luồng bán thông thường không thêm thao tác.

