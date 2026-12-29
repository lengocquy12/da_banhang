# UX-01 FIX-02 · Đối chiếu cọc và COD sau hạn giữ hàng

**Tiem Sua Kid · 29/12/2026** · [Yêu cầu và bản vá thử](Prompt_Tiem_Sua_Kid_UX-01_FIX-02.md) · [Nhật ký](ROADMAP_Shop_Tre_Em.md#ux-01-fix-02) · [Hướng dẫn một trang](UX_01_BAN_HANG_NHANH.pdf)

Phạm vi là nhánh `ux/UX-01` tại [6a3e91bb7876e111bf328a5526afae15249ad41e](https://github.com/lengocquy12/da_banhang/commit/6a3e91bb7876e111bf328a5526afae15249ad41e). Dùng Node 24.24.0, PGlite, PostgreSQL 17.9 cục bộ và Chrome 159. Tài khoản, giao dịch, dữ liệu kho và máy in đều dùng cho kiểm thử. Giữ nguyên migration 013.

## Thử lại tại quầy

Trên bản thử đã nạp FIX-02, dùng đơn 240.000đ, cọc cố định 50.000đ, giữ hàng một phút, in mô phỏng. Dùng từng mã giao dịch mới. Không điều chỉnh chính sách tại shop bán.

**Đơn Zalo**

1. Chốt đơn, ghi cọc 50.000đ trước hạn. Kiểm hàng, bấm **Đã soạn đủ** và lưu vận đơn 190.000đ.
2. Qua mốc giữ cũ, chủ shop vào **Khác → Ghi khoản khách chuyển thêm**. Ghi 190.000đ sau khi so tài khoản, mã và giờ tiền về. Sổ thu tăng tổng cộng 240.000đ. Có hai biên nhận, số nợ và COD cùng về 0đ.
3. Kiểm tra cảnh báo tiền trên bill cũ. Sửa tại hãng và lưu vận đơn 0đ mới được ghi bàn giao. Thử lại trên đơn khác với lần chuyển thứ hai 30.000đ thì COD còn 160.000đ.

**Đơn web**

1. Đặt đơn, tạo hai báo có mô phỏng lệch 1đ với hai mã W1 và W2. Mỗi khoản 50.001đ. Chờ qua hạn. Khách thấy thông báo shop đang kiểm tra, không có QR mới.
2. Mở đơn. Đối chiếu W2 trước qua **Xác minh khoản chuyển này**. Sau khi ghi, đơn vẫn giữ đủ hàng, còn một khoản cần kiểm tra. Chưa thể soạn, in tự động hoặc giao.
3. Mở **Tiếp tục đơn** cho W1. Kiểm tra đúng giờ thực nhận. Chỉ xác nhận riêng tiền về muộn khi đúng thực tế. Sau khi hoàn tất, sổ và trang khách cùng ghi nhận 100.002đ, COD 139.998đ. Có hai biên nhận và một bill.
4. Trên đơn khác, nếu chỉ W1 thuộc đơn, chủ shop kết luận riêng W2 với lý do và xác minh. Đơn nhận đúng 50.001đ, COD 189.999đ. Ghi chú đơn thuần không kết thúc đối chiếu.

| Ảnh chụp vùng thao tác, đã che tài khoản và mã giao dịch | 375 px | 1366 px |
|---|---|---|
| Đối chiếu khoản còn lại, xác nhận tiền muộn | [Điện thoại](anh_ux_01/fix02-doi-chieu-375.png) | [Máy tính](anh_ux_01/fix02-doi-chieu-1366.png) |
| Khách thấy số đã nhận và COD | [Điện thoại](anh_ux_01/fix02-khach-375.png) | [Máy tính](anh_ux_01/fix02-khach-1366.png) |
| Vận đơn cũ không được bàn giao | [Điện thoại](anh_ux_01/fix02-van-don-375.png) | [Máy tính](anh_ux_01/fix02-van-don-1366.png) |

## Tái hiện và đối chiếu với bản thử

| Mốc | Quan sát |
|---|---|
| Nền 6a3e91b | Trên mỗi hệ dữ liệu, 0/4 ca theo prompt đạt. Zalo, nhập tay, bình luận VietQR và web hai khoản đều gặp `DEPOSIT`. Chờ một phút theo đồng hồ thật cũng tái hiện trên Zalo và web. |
| Mở rộng trước sửa | 1/10 ca đạt trên mỗi hệ. Đơn cũ đủ cọc còn mốc quá khứ vẫn từ chối ghi thêm. Sau báo có đầu, đơn web không còn thiếu cọc nhưng vẫn có cảnh báo nên cả hai cách ghi đều bị khóa. |
| Áp dụng riêng diff trong prompt | Đã kiểm tra bằng `git apply --check`, áp dụng và chạy lại. 9/10 ca đạt trên mỗi hệ. Khi khoản thứ hai còn thiếu webhook, việc đủ mức cọc đã che mất cảnh báo. Thử thêm thấy cần loại trừ đơn miễn cọc và giữ mốc đối chiếu khi báo có đến sau lúc gỡ hạn. |
| Tab chủ shop | Trên Chrome ở cả hai chiều rộng, khi W2 đến sau W1 trong lúc đang mở đơn, phiên bản đơn và cờ đối chiếu chưa thay đổi. Tab chưa hiển thị W2. Sau sửa, tab tự cập nhật theo số cảnh báo còn mở. |

## Phạm vi sửa và ràng buộc

- [Tiền cọc](../lib/pay/deposit.js) tách số tiền đã đủ khỏi tình trạng còn chứng từ phải kiểm tra. Đơn đã xác nhận được gỡ hạn trong giao dịch có khóa khi đạt điều kiện. Đơn web tạm chỉ xác nhận và xếp in một lần. Các lần đọc danh sách, báo cáo, chi tiết không đổi hạn.
- [Ghi tiền](../lib/pay/transfers.js) kiểm tra điều kiện của đơn **trước** lần nhận thêm. Đơn cũ phải còn giữ đủ từng SKU, đã nộp đủ cọc và không vướng đối chiếu. Giữ kiểm tra phiên bản, mã giao dịch, tài khoản và chứng từ hoàn. Lệnh nhận thêm không được dùng để tự làm đủ cọc cho đơn đã quá hạn.
- Vẫn giữ mốc kho để so giờ nhận khi còn cảnh báo. Nếu đã gỡ hạn và báo có đến sau, lấy mốc giữ đã lưu cùng yêu cầu cọc gần nhất. Thời điểm trên báo có và giờ người bán khai đều được kiểm tra. [Đối chiếu kỹ thuật](../lib/pay/reconcile.js) chỉ kết thúc đúng cảnh báo cấp mã khi có bằng chứng. Đóng cảnh báo không tự ghi tiền.
- [Trang xử lý đơn](../public/desk/handling.js) chọn thao tác theo tình trạng máy chủ. Khi có giờ báo có, biểu mẫu gợi ý giờ Việt Nam để đối chiếu. Người bán tự xác minh và đánh dấu khoản muộn. Luồng chuẩn vẫn một mức cọc, QR phần thiếu và COD phần còn lại.

## Đối chứng an toàn

| Tình huống | Kết quả |
|---|---|
| Hai tab, cùng yêu cầu gửi lại, mã phát lại khác chữ hoa hay khoảng trắng | Chỉ một lần ghi cho cùng giao dịch. Nối đúng biên nhận, giữ riêng W1 và W2. Không nhân bill. |
| Một khoản thuộc đơn, một khoản chưa rõ hoặc thiếu webhook | Giữ hàng khi quét kho. Mở lại đơn, ghi chú và đọc báo cáo không tạo biên nhận. Chặn soạn, vận đơn, bàn giao và nhắc chuyển trong lúc chờ. |
| Nhận muộn, nhập giờ chưa khớp, sai tài khoản, sai phiên bản, không đủ quyền | Không tự tính tiền. Chủ shop phải đối chiếu từng khoản. Nhân viên không có nút ghi tiền, khách không nhận thông tin nội bộ. |
| Chưa cọc, cọc dở 20.000đ, miễn cọc, có hoàn | Đơn trống nhả đúng một lần. Cọc dở vẫn giữ, cần xác minh 30.000đ còn thiếu. Không tự gia hạn, không hồi sinh QR, không coi miễn phần thiếu hoặc hoàn một phần là quyền vượt hạn. |
| Vận đơn 190.000đ sau lần trả nốt | Kiểm tra cả giao diện, lệnh nghiệp vụ và Socket.IO. Chặn COD sai, chặn cả phiên bản cũ sau khi sửa. Lưu 0đ và dùng đúng phiên bản mới bàn giao. Sổ thu 240.000đ, giữ một bill và cảnh báo nhân viên so lại. |
| Bán bình thường | Chốt đơn chat như cũ. Web chỉ xếp in sau khi đủ cọc và hết đối chiếu. Khách không phải chọn phương thức, chủ shop không có bước mới cho đơn bình thường. |

## Kết quả cuối

Chạy trên Windows với Node 24.24.0, PostgreSQL 17.9 tại loopback cổng 55481. Các bộ mặc định và PostgreSQL đều gồm 15 ca FIX-02 mới. Các dòng chạy riêng dưới đây có phần trùng với hai bộ chính, không cộng dồn.

| Lệnh hoặc phạm vi | Đạt | Ghi chú |
|---|---:|---|
| `npm.cmd run db:check -- --test --practice --acceptance` | 3/3 | `shop_tests`, `shop_practice`, `shop_acceptance` trên đích QA, migration 013, kiểm tra trước và sau |
| Bốn ca theo prompt sau sửa | 4/4 mỗi hệ | Zalo, nhập tay, web hai giao dịch và bình luận VietQR local |
| `node --test --test-concurrency=2 tests/phase4/ux-fix02.test.js tests/pay/ux-qr.test.js tests/phase4/ux-fix01.test.js` | 57/57 mỗi hệ | Quy tắc cọc, xác minh và hồi quy FIX-01 |
| `node --test tests/phase4/ux-fix02.clock.js` | 4/4 mỗi hệ | Một bài ngoài và ba tình huống con. Chờ thực một phút, không sửa giờ bằng SQL. PGlite 66,1 giây, PostgreSQL 63,9 giây |
| `node --test --test-name-pattern="UX-01 FIX-02" tests/phase4/ux-desk.test.js` | 2/2 | Chạy riêng trên PostgreSQL, thêm kiểm tra trong cả hai bộ chính. Chrome 375 và 1366 px, chủ shop, nhân viên, khách, Socket.IO |
| `node --test tests/web/edge.test.js` | 2/2 | Bài HTTPS nguyên bản, không thay xác minh TLS, 9,8 giây |
| `npm.cmd test` | **399/399** | 459,9 giây |
| `npm.cmd run test:pg` | **318/318** | 336,9 giây |
| `npm.cmd run test:trial` | **1/1** | 49,5 giây. Hai tab, đơn 120.000đ, phí 10.000đ, tăng quỹ 110.000đ. Khởi động lại vẫn một bill và một phân bổ |
| `npm.cmd run test:recovery` | **1/1** | 7,9 giây. Phục hồi vào DB riêng, khớp 51 bảng, 8 đơn và 5 phân bổ. Từ chối tệp hỏng và ghi đè |

Các lượt cuối không lỗi, không hủy, không bỏ qua. Đã chạy `node --check` trên 8 tệp JavaScript thay đổi và `git diff --check`. Đã xem 6 ảnh chụp và kiểm tra PDF vẫn một trang A4.

Để chạy lại các bài đơn lẻ trên máy QA, dùng `ORDER_PG_TEST=0` cho PGlite và `ORDER_PG_TEST=1` cho PostgreSQL. Chỉ dùng cấu hình thử đã kiểm tra đúng đích. Dữ liệu thử nằm trong `da_banhang_ux01_test`, phần nghiệm thu và sao lưu dùng `da_banhang_phase4_qa_acceptance`. Mỗi fixture nghiệp vụ có kênh riêng, các lệnh rút ngắn thời gian chỉ tác động đúng đơn thử. Chạy `test:trial` trước `test:recovery`.

## Kết luận bàn giao

**Đạt điều kiện kỹ thuật để đề nghị gộp** sau khi rà soát và commit thay đổi trên `ux/UX-01`. Tại thời điểm kiểm tra, `main` cục bộ ở `cb2ea5d` là tổ tiên của `6a3e91b`. Kiểm tra lại lịch sử trước khi gộp nếu có commit mới. Bản sửa vẫn ở worktree riêng, chưa commit, push, gộp hoặc triển khai. Không áp dụng lại diff trên worktree đã có bản sửa.

**Giới hạn** · Chưa dùng tài khoản và giao dịch thật, webhook công khai, máy in giấy, thiết bị di động vật lý, kết nối TikTok LIVE, Zalo hoặc hãng giao hàng thực. Không sửa cấu hình, migration, dữ liệu bán hoặc khởi động lại phiên nghiệm thu cũ. Việc lưu số thu hộ trong ứng dụng không tự sửa vận đơn tại hãng.
