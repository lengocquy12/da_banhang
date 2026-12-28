# Giai đoạn 4 · FIX-01 QR sau khi nhập tay chuyển khoản

**28/12/2026** · Nhánh `integration/shop-phase-4` tại [2907dd9](https://github.com/lengocquy12/da_banhang/commit/2907dd91f601d39dffcc732b69e63f3ec630f59e) · [Gói yêu cầu và bản vá](Shop_GD4_FIX_01_QR.zip) · [Nhật ký](ROADMAP_Shop_Tre_Em.md#gd4-fix-01-qr) · [Hướng dẫn nhận tiền](GD4_TIEN.md).

## Tái hiện và sửa lỗi

Trên mã gốc, cả PGlite và PostgreSQL đều đạt 1/3 ca trong gói. Hai ca trả về `invalid` thay vì `paid` dù khách đã trả đủ. Khi gặp biên nhận có sẵn, `applyVerified` trả về `duplicate` nhưng để yêu cầu QR ở `review`. Biên nhận nhập tay đã tăng phiên bản đơn nên lúc đọc lại, QR bị đánh giá là hết hiệu lực. Cảnh báo thiếu webhook có thể còn mở.

Đã kiểm tra `git apply --stat`, `git apply --check`, áp dụng `GD4_FIX_01_QR.patch` và rà soát phần thay đổi. Ba ca gốc sau vá đạt 3/3 trên từng hệ quản trị. Kiểm tra thêm trên Chrome phát hiện hai lỗi hiển thị khi giữ nguyên màn hình đang mở. Trang khách ngừng cập nhật khi mã bị ẩn và số cảnh báo của quản lý vẫn là 1 dù chi tiết đã báo nhận tiền.

- [Xử lý QR](../lib/pay/qr.js) giữ bước xác minh nguồn, liên kết, tài khoản, VND, số tiền và thời điểm. Trong giao dịch khóa shop, chỉ nối khi có đúng một biên nhận ngân hàng đến đúng đơn, quỹ, tham chiếu chuẩn hóa, số tiền và thời hạn. Đơn còn giữ hàng, số còn thu bằng 0đ, phiên bản kho giữ nguyên và biên nhận là thay đổi duy nhất từ lúc cấp QR. QR chuyển thành `paid`, sự kiện vẫn là `duplicate`. Chỉ đóng cảnh báo thiếu webhook của đúng kênh, nguồn, mã yêu cầu và tham chiếu tương ứng.
- [Trang khách](../storefront-preview/guest.js) tiếp tục kiểm tra mỗi 15 giây trong hạn gốc khi chờ, đang đối chiếu hoặc mã đã bị ẩn. Có thể bấm **Xem trạng thái**. Khi đã nhận, trang dừng tự kiểm tra và không hiện mã hay nút thanh toán.
- [Trang quản lý](../public/pay/index.js) đồng bộ số cảnh báo và danh sách khi **Xem yêu cầu** phát hiện đổi trạng thái. Nếu bấm sao chép một liên kết vừa được thanh toán, hệ thống thông báo đã nhận tiền và không sao chép lại.

## Đối chiếu bằng giao dịch giả

| Tình huống | Kết quả quan sát |
|---|---|
| Đơn 240.000đ, đã cọc 50.000đ, cấp QR phần còn lại, nhập tay 190.000đ rồi webhook đến | Khách và quản lý đều thấy đã nhận. Tổng đã thu 240.000đ, không thêm biên nhận khi phát lại. |
| Đơn 240.000đ, mất webhook, đã ghi tay cùng mã, tra lại đồng thời hai lần | Một biên nhận, một bill tự động mô phỏng. Cảnh báo tương ứng được đóng. Không thay đổi phiên bản đơn, tồn, số còn thu, số tiền, tổng tài chính và lượt in sau khi đối chiếu. |
| Tham chiếu `CK 240 01` và `ck24001`, hai webhook đến đồng thời | Một lần phát lại. Cảnh báo của đơn khác trùng tham chiếu và cảnh báo sai số tiền cùng đơn vẫn mở. |
| Khác quỹ, khác đơn, lệch 1đ, biên nhận có trước QR, sửa đơn, hủy, hoàn hoặc quá hạn | Không tự xác nhận đã nhận tiền. Mã không dùng được. Các trường hợp thiếu căn cứ vẫn cần đối chiếu. |

### Kiểm tra trên Chrome

1. Dùng đơn giả đã xác nhận và giữ hàng. Cấp QR 240.000đ rồi mở cả tra đơn lẫn liên kết riêng ở 375 × 812 px. Quản lý giữ trang **Chuyển khoản & QR** ở 1366 px.
2. Mô phỏng **Có tiền nhưng thiếu webhook**, ghi tay vào **Ngân hàng mô phỏng** với cùng tham chiếu. Xác nhận 1 cảnh báo và ẩn QR trước khi đối chiếu. Chưa có bằng chứng từ cổng thì không suy ra đã thanh toán từ số dư hoặc địa chỉ trang.
3. Tra lại đồng thời và gửi lại sự kiện. Tiến đồng hồ của hai trang khách thêm 16 giây. Cả hai trang đang mở và khi mở lại đều hiện **Shop đã nhận tiền. Cảm ơn bạn!**, không còn số tiền phải trả, QR, đường dẫn hay nút thanh toán. Không tràn ngang.
4. Quản lý bấm **Xem yêu cầu** thấy **Đã nhận**, số cần kiểm tra từ 1 về 0 trong ca này. Mục **Cần đối chiếu** lưu dấu vết biên nhận đã khớp. Số liệu và lệnh in được so sánh trước và sau cả hai lần kiểm tra.

[Ảnh tra đơn 375 px đã che mã](anh_giai_doan_4/qr-fix-order-375.png) · [Ảnh liên kết riêng 375 px](anh_giai_doan_4/qr-fix-link-375.png) · [Kiểm thử nghiệp vụ](../tests/pay/pay.test.js) · [Kiểm thử trình duyệt](../tests/phase4/orders.test.js).

## Môi trường và lệnh chạy

Windows, Node.js 24.24.0, Chrome, PGlite và PostgreSQL 17.9 cục bộ. `db:check` xác nhận migration 012 cho `shop_tests`, `shop_practice` trong DB thử và `shop_acceptance` trong DB QA riêng. Giữ nguyên schema. Tất cả tài khoản, giao dịch, LIVE và máy in đều dùng dữ liệu thử hoặc mô phỏng.

```powershell
$env:PGTESTDATABASE = 'da_banhang_phase4_test'
$env:PGACCEPTDATABASE = 'da_banhang_phase4_qa_acceptance'
$env:NO_PROXY = '127.0.0.1,127.0.0.2,localhost,shop.example.test,::1'
npm.cmd run db:check -- --test --practice --acceptance
$env:ORDER_PG_TEST = '0'
node --test --test-name-pattern="GD4 QR" tests/pay/pay.test.js
$env:ORDER_PG_TEST = '1'
node --test --test-name-pattern="GD4 QR" tests/pay/pay.test.js
node --test --test-name-pattern="GD4 QR" tests/phase4/orders.test.js
$env:ORDER_PG_TEST = '0'
npm.cmd run test:pg
npm.cmd test
npm.cmd run test:trial
npm.cmd run test:recovery
```

## Kết quả kiểm thử sau sửa

Các bộ có ca trùng nhau nên báo cáo riêng từng lượt.

| Bộ kiểm thử | Đạt | Lỗi | Bỏ qua | Hủy |
|---|---:|---:|---:|---:|
| GD4 QR nghiệp vụ trên PGlite | 5 | 0 | 0 | 0 |
| GD4 QR nghiệp vụ trên PostgreSQL | 5 | 0 | 0 | 0 |
| GD4 QR trên Chrome và PostgreSQL | 1 | 0 | 0 | 0 |
| `npm.cmd run test:pg` | 238 | 0 | 0 | 0 |
| `npm.cmd test` | 319 | 0 | 0 | 0 |
| `npm.cmd run test:trial` | 1 | 0 | 0 | 0 |
| `npm.cmd run test:recovery` | 1 | 0 | 0 | 0 |

**Nghiệm thu QA.** Hai tab quản lý và trang khách xử lý đơn 120.000đ, phí 10.000đ, tiền tăng 110.000đ, lãi tăng 50.000đ. Sau khi khởi động lại vẫn chỉ có một bill mô phỏng và một phân bổ COD.

**Phục hồi QA.** Kiểm tra bản sao thứ hai, từ chối tệp bị sửa, đích bán và DB đã tồn tại. Khôi phục vào DB mới riêng. Đối chiếu khớp 49 bảng, 8 đơn và 6 phân bổ trong bộ dữ liệu QA. Bước phục hồi mất 3.284 ms, nguồn không thay đổi. Đây là phép thử trên DB QA, cần sao lưu và thử phục hồi riêng trước khi chuyển đổi DB bán.

## Giới hạn và nghiệm thu

Bản sửa áp dụng cho sự kiện mới. Sự kiện đã lưu dấu chống lặp trước khi vá có thể trả lại kết quả cũ. Giữ lịch sử và đối chiếu từng giao dịch còn treo với chứng từ gốc. Không cập nhật hàng loạt hoặc xóa dấu chống trùng.

**Đạt nghiệm thu kỹ thuật.** Khuyến nghị gộp `integration/shop-phase-4` vào `main` theo fast-forward khi đầu nhánh vẫn cho phép. Không cần gộp các nhánh thử nghiệm hoặc giai đoạn 3 lần nữa.

Trong bước kiểm thử, giữ nguyên DB bán, DB nghiệm thu của chủ shop và cấu hình `.env`. Không công khai website, đăng ký webhook hay chuyển tiền thật. Trạng thái vận hành **Chờ kiểm chứng thực tế** cho payOS, webhook, ngân hàng, máy in FLive và kênh LIVE thật.
