# UX-01 FIX-01 · Ghi đúng tiền khách đã chuyển và xử lý cọc dở khi hết hạn

**Lệnh cho agent triển khai** · Tiem Sua Kid · 29/12/2026  
Dự án [lengocquy12/da_banhang](https://github.com/lengocquy12/da_banhang) · Bản đã kiểm tra [ux/UX-01 @ 8bc64aa](https://github.com/lengocquy12/da_banhang/commit/8bc64aa28eb38f8f1894585af62c37fa48879f06) · Nền `main @ cb2ea5d`

Hãy trực tiếp tái hiện, sửa cả hai lỗi, chạy kiểm thử và bàn giao trên nhánh có UX-01. Giữ nguyên thao tác bán thường ngày. Chỉ hiện cách xử lý đặc biệt cho chủ shop khi cần. Không dừng ở phân tích hoặc sửa riêng giao diện.

## 1. Giữ đúng cách shop bán hàng

- Chủ shop đặt một mức cọc cố định mỗi đơn. Khách chỉ thấy QR cho số cọc còn thiếu và số dự kiến trả khi nhận. Không thêm lựa chọn thanh toán cho khách. Không tạo QR cho phần COD, kể cả khi khách đã tự chuyển thêm.
- Chuyển nhiều hơn mức cọc và chuyển vượt tổng đơn là hai tình huống khác nhau. Ví dụ, đơn 240.000đ cọc 50.000đ mà khách chuyển 80.000đ thì 30.000đ là phần khách trả trước thêm. Khi chủ shop đã kiểm chứng và ghi nhận đủ 80.000đ, hãng chỉ thu 160.000đ.
- Web chưa đủ cọc không in, khi đủ điều kiện thì tự in một lần nếu đã bật. Đơn LIVE, Zalo và nhập tay do người bán chốt vẫn in một lần khi **Xác nhận đơn**. Không thêm bước tạo QR, xác nhận lại hay in lại trong luồng chuẩn.
- Đọc hướng dẫn repo, `docs/Prompt_Tiem_Sua_Kid_UX-01.md` nếu có, `docs/UX_01_KIEM_THU.md`, `docs/UX_01_BAN_HANG_NHANH.md`, tài liệu GD4 về tiền và in, cùng roadmap. Kiểm tra nhánh, SHA, `git status` và diff. Tiếp tục `ux/UX-01` hoặc nhánh sửa tách từ bản đã có UX-01. Nếu có commit mới, tái hiện trên bản mới, giữ lại các sửa đổi đúng. Không reset, ép chuyển nhánh, push, merge hay triển khai.
- Chỉ dùng dữ liệu giả trên PGlite và PostgreSQL 17 thử nghiệm, máy in mô phỏng, VietQR với thông tin giả và payOS giả lập. Không chạm DB bán, khóa thật, cổng thật hay gửi tin. Không xóa dữ liệu để xử lý lỗi.

## 2. Lỗi 1 · Chủ shop đã kiểm tra báo có nhưng không ghi được số thực nhận

**Đã tái hiện trên đơn web và qua chế độ VietQR local với đơn chốt từ bình luận.** Cọc cố định 50.000đ, hai món 120.000đ. Sau khi cấp QR, chủ shop nhập số tiền, đúng tài khoản, mã giao dịch mới, thời điểm hợp lệ và đã xác minh.

| Tình huống trước bàn giao | Bản 8bc64aa | Đích sau khi xác minh và ghi nhận |
|---|---|---|
| Chuyển 50.000đ | Đúng | Ghi 50.000đ, COD 190.000đ |
| Chuyển một lần 80.000đ | Từ chối `DEPOSIT`, đã ghi 0đ, web vẫn hiện QR 50.000đ | Ghi một biên nhận 80.000đ, COD 160.000đ |
| Chuyển một lần 240.000đ | Từ chối `DEPOSIT`, đã ghi 0đ | Ghi 240.000đ, COD 0đ |
| Chuyển 20.000đ rồi 30.000đ khi còn hạn | Đúng | Hai biên nhận, đủ cọc, COD 190.000đ |
| Đã đủ 50.000đ rồi tự chuyển tiếp 190.000đ | Mất ô ghi tiền, gọi nghiệp vụ cũng bị từ chối | Ghi tiếp đúng giao dịch thứ hai, COD 0đ |
| Báo có 50.001đ cho QR 50.000đ | Tự động đưa vào đối chiếu là đúng. Sau quyết định đối chiếu vẫn không ghi tay được 50.001đ | Không tự khớp. Nếu xác minh đúng tiền của đơn và không có biên nhận trùng, ghi 50.001đ, COD 189.999đ |

**Nơi cần đọc.** `public/desk/handling.js` dòng 46–53 ẩn biểu mẫu khi hết thiếu cọc và chặn trên bằng `d.missing`. `lib/pay/cod.js` dòng 143–174 yêu cầu `d.missing > 0` và `data.amount <= d.missing`. `lib/orders/managed.js` dòng 257–258 chặn đường thu trực tiếp cho đơn có cọc. `lib/pay/deposit.js` đã tính đúng khi truyền vào số đã thu. Bài đầu trong `tests/phase4/ux-orders.test.js` chỉ kiểm tra phép tính này, không kiểm chứng khả năng ghi biên nhận các mức đó.

### Yêu cầu sửa

1. Giữ tiền điền sẵn ở mức còn thiếu. Trong đơn cho chủ shop xử lý **Khác → Ghi khoản khách chuyển thêm** hoặc mở rộng chính biểu mẫu hiện có theo ngữ cảnh. Có cách ghi một lần đủ 80.000đ với một mã giao dịch. Sau đủ cọc vẫn xử lý được khoản chuyển thêm trước bàn giao. Xem trước số đã nhận, lần này, COD mới. Không yêu cầu chia giả một giao dịch thành hai. Không biến thành lựa chọn trên trang khách.
2. Dùng nghiệp vụ ghi biên nhận chung. Kiểm tra ở máy chủ quyền, phiên bản, shop và đơn, tài khoản, thời điểm thực nhận, mã tham chiếu chuẩn hóa, xác minh báo có, điều kiện giữ hàng và số còn phải thu. Chỉ cho ghi số nguyên dương hợp lệ đến số còn nợ trước giao. Áp dụng quy trình kiểm tra riêng với tiền vượt nợ, sau hủy, giao, hoàn hoặc còn tranh chấp. Không tự cắt số tiền, tự hoàn, sửa sổ cũ hoặc đưa vào thu ngoài đơn.
3. Giữ kiểm tra chữ ký, đúng số tiền QR và các điều kiện khớp tự động của payOS. Lệch 1đ vẫn phải đối chiếu. Lệnh `resolve` hoặc nhập lý do đơn thuần không chứng minh đã nhận tiền. Nếu xác nhận tiền thuộc đơn, lưu quyết định và liên kết biên nhận đã có hoặc mới một cách nhất quán. Tránh khoảng trống khiến QR xuất hiện lại, đơn được giao hoặc bị nhả trong khi đang đối chiếu. Cho phép kết luận khoản không thuộc đơn với lý do và nhật ký riêng.
4. Khóa và đọc lại số dư trong giao dịch ghi. Gửi lại yêu cầu, hai tab, nhân viên thao tác cùng lúc, webhook tới muộn hoặc tra lại giao dịch phải chống ghi trùng. Giữ quy tắc một mã giao dịch không thể ghi cho hai đơn. Không mở đường thu tiền chung bỏ qua xác minh.
5. Đồng bộ trang khách, QR cũ, tin sao chép, đơn, vận đơn, bill, sổ và báo cáo. Chỉ tính từ biên nhận hợp lệ. Nếu đã có vận đơn chưa bàn giao và COD đổi, chặn giao theo số cũ đến khi cập nhật đúng. Lưu ý trường hợp COD 0đ. Nếu bill đã in, báo chênh lệch cho người soạn, không tự in thêm.

## 3. Lỗi 2 · Đơn web đã nhận một phần cọc, hết hạn vẫn giữ kho nhưng không thể thu nốt

**Tái hiện bằng fixture của repo.** Tạo đơn web 240.000đ, nhận 20.000đ khi còn hạn. Cho thời điểm hết giữ và QR trôi qua rồi quét kho. Kết quả đã quan sát là `held`, `overdue=true`, giữ 2 sản phẩm, `temporary=true`, thiếu 30.000đ, `review=false`. Khách thấy “Chờ cọc” nhưng QR đã vô hiệu. Thu tiếp 30.000đ bị `DEPOSIT` ngay cả khi báo có thực tế trước hạn và shop ghi muộn. Miễn cọc cũng bị chặn. Đường hủy đơn hiện có vẫn hoạt động và xác định cần hoàn 20.000đ.

Đọc `lib/stock/orders.js` dòng 70–91 và 193–199, `lib/phase3/orders.js` dòng 218–219, `lib/pay/cod.js`, `lib/pay/deposit.js`, `lib/pay/queue.js` và `lib/web/service.js`. Tác vụ hết hạn tránh nhả đơn có tiền là hợp lý. Vấn đề nằm ở chỗ thiếu cách tiếp tục an toàn và thông báo chưa đúng tình trạng.

### Yêu cầu sửa

- Khi hết giữ mà đã nhận một phần hoặc còn tín hiệu tiền chưa rõ, đưa đơn vào **Cần đối chiếu** trên Tổng quan và chi tiết, kèm đã nhận, còn thiếu, thời điểm hết hạn và hàng đang giữ. Trang khách hiện **Shop đang kiểm tra khoản chuyển. Vui lòng không chuyển thêm.** Ẩn QR, khóa nhắc thu, soạn và giao. Không gia hạn tự động hoặc tự nhả hàng đã nhận tiền.
- Nếu hàng vẫn được giữ, cho chủ shop xác minh và chọn **Tiếp tục đơn** tại chỗ. Kiểm tra lại tồn, phiên bản, các giao dịch, QR cũ và thời điểm chuyển thực tế. Bắt buộc ghi lý do, người, giờ và kết quả. Nếu đã nhận nốt thì ghi đúng biên nhận cùng đơn, tránh cấp mã trung gian. Phân biệt giờ tiền về và giờ nhập sổ. Tiền tới sau hạn cần chủ shop quyết định riêng.
- Nếu chưa nhận nốt và chủ shop quyết định giữ tiếp, đặt hạn mới hữu hạn theo chính sách. Khi chắc chắn mã trước đã dừng và không có giao dịch chưa rõ, tự tạo tối đa một QR cho phần còn thiếu 30.000đ. Sau đủ 50.000đ giao COD 190.000đ. Không nhân giữ kho, không tăng số đơn, không nhân bill. Nếu nhà cung cấp chưa rõ kết quả, giữ đối chiếu.
- Nếu không tiếp tục, giữ quy trình hủy, nhả đúng lượng một lần, ghi nghĩa vụ hoàn phần đã nhận theo chứng từ gốc. Chỉ ghi đã hoàn khi có chứng từ thực tế. Đơn không có tiền và không vướng đối chiếu vẫn tự nhả đúng một lần. Đã nhả rồi mới báo có thì không lấy lại hàng từ đơn khác.
- Thử thêm tình huống báo có lệch → qua hạn → chủ shop bắt đầu đối chiếu → tác vụ nhả hàng chạy xen giữa. Không đóng cờ cảnh báo sớm khi chủ shop còn phải nhập biên nhận liên quan. Phân biệt quyết định không thuộc đơn và quyết định đã xác thực thuộc đơn.

## 4. Viết ca thất bại trước khi sửa

Dùng `tests/phase4/ux-fixture.js` cho web, `shop('local')` trong `tests/pay/ux-qr.test.js` cho VietQR thử với đơn từ bình luận. Sau đây là đoạn khởi đầu cho một tệp kiểm thử mới trong `tests/phase4/`. Chạy trên bản cũ để chứng minh lỗ hổng. Nếu thiết kế thêm lệnh ngoại lệ riêng, đổi đúng lời gọi theo hợp đồng mới và giữ nguyên kết quả cần kiểm chứng.

```js
import test from 'node:test'
import assert from 'node:assert/strict'
import { fixture } from './ux-fixture.js'
import { pay } from '../../lib/pay/service.js'
import { status } from '../../lib/web/service.js'

async function receive(a, id, amount, reference, occurredAt = new Date().toISOString()) {
  const o = await a.detail(id)
  return pay(a.ctx(), 'manual', {
    orderId: id, version: o.version, account: o.deposit.account,
    verified: true, amount, reference, occurredAt
  })
}

for (const amount of [80000, 240000]) {
  test('Chủ shop xác minh khoản ' + amount, async t => {
    const a = await fixture(t)
    const {orderId: id, token} = await a.place()
    await a.run()
    await receive(a, id, amount, 'UX01-' + amount)
    const o = await a.detail(id)
    assert.equal(o.net, amount)
    assert.equal(o.due, 240000 - amount)
    assert.equal(o.deposit.cod, o.due)
    assert.equal(o.payments.length, 1)
    assert.equal((await status(a.ctx('guest'), {token})).payment.image, null)
    assert.equal((await a.jobs()).length, 1)
  })
}
```

Cho ca hết hạn, dùng fixture mới riêng với duy nhất một đơn. Sau `await receive(a, id, 20000, 'UX01-A')` và `await a.run()`, mô phỏng thời gian như bài hết hạn sẵn có. Chỉ thay thời điểm trong DB test của fixture, không chỉnh trạng thái hoặc số dư bằng SQL.

```js
await a.sql("UPDATE stock_orders SET expires_at=clock_timestamp()-interval '1 second' WHERE channel=$1 AND order_id=$2", [id])
await a.sql("UPDATE pay_qr SET expires_at=clock_timestamp()-interval '1 second' WHERE channel=$1 AND order_id=$2", [id])
await a.store.stockSweep(a.channel)
await a.run()
```

Kiểm tra trạng thái chờ đối chiếu, lệnh thu thường bị chặn, rồi chạy lệnh có quyền để tiếp tục đơn và xác nhận số tiền, trạng thái, tồn, sổ và bill. Thêm ca riêng dùng đồng hồ kiểm soát được cho báo có trước hạn nhưng nhập sau hạn, và ca đối chứng chuyển sau hạn. Không sửa bài cũ để chấp nhận kết quả sai.

## 5. Điều kiện bàn giao

- Chạy hết các dòng bảng ở mục 2 qua dịch vụ thật trên DB thử. Kiểm tra cả đơn 35.000đ với mức cọc 50.000đ chỉ tạo QR 35.000đ, nhận đủ thì COD 0đ. Khoản chuyển 50.000đ cho đơn này phải được đưa vào đối chiếu. Không tự động ghi thừa hoặc mất dấu số chênh.
- Kiểm thử chủ shop, nhân viên, khách, hai tab, mã giao dịch lặp, lệnh cũ, webhook muộn, hết hạn đồng thời, khởi động lại, giữ SKU cuối và liên kết QR đã lưu. Chụp màn hình thử 375 px và 1366 px cho hai ngoại lệ, che mã, đường dẫn riêng và dữ liệu nhạy cảm.
- Đối soát đơn mẫu 240.000đ. Nhận trước 80.000đ, hãng thu 160.000đ, phí 20.000đ, hãng trả 140.000đ. Sổ tăng 220.000đ. Với cọc chuẩn 50.000đ, hãng trả 170.000đ, sổ cũng tăng 220.000đ. Đây là dòng tiền, chưa phải lãi. Không cộng lại COD hoặc ghi phí hai lần.
- Chạy hồi quy UX-01, thanh toán, COD, kho, in, sổ và web. Từ môi trường thử đã kiểm tra đích chạy `npm test`, `npm run test:pg`, `npm run test:trial`, `npm run test:recovery` theo tài liệu dự án. Windows có thể dùng `npm.cmd`. Nếu cần migration, bổ sung sau 013, kiểm tra nâng cấp và đọc đơn cũ, không sửa migration đã phát hành.
- Chạy nguyên bản `node --test tests/web/edge.test.js` trên máy có Chrome hoặc Edge. Lần rà soát độc lập ghi nhận `ERR_EMPTY_RESPONSE` tại `page.goto` trên tên miền thử `shop.example.test`. Trong bản kiểm chứng riêng, khi yêu cầu cùng nguồn đi qua Node tới máy chủ HTTPS thử tại loopback và kiểm đúng chứng thư, cả hai bài đạt. Chưa xác nhận nguyên nhân trên máy shop. Không hạ kiểm tra HTTPS, không sửa bài gốc cho qua.
- Cập nhật tài liệu sử dụng nhanh, kiểm thử và nhật ký roadmap. Báo đường dẫn thay đổi, nguyên nhân, kết quả trước và sau từng ca, lệnh đã chạy, số đạt, lỗi, bỏ qua và phần chưa thử với thiết bị thật. Tách rõ kết quả mô phỏng và kết quả thực tế. Không tự gộp vào `main`.

**Chỉ đề nghị gộp khi** cả hai tình huống đã xử lý được tại đơn, bằng chứng tiền và tồn khớp, các kiểm thử liên quan đạt và luồng thường vẫn không phát sinh thêm thao tác.

