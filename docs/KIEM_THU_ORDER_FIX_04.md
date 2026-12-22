# Kiểm thử ORDER FIX-04 · 22/12/2026

Phạm vi theo [prompt FIX-04](./Prompt_TikTok_ORDER_FIX_04.md). Điểm xuất phát `ba32aad`. Giữ nguyên [bộ 8 ca đính kèm](../tests/order-fix04.test.js) và đưa vào [lệnh tích hợp](../scripts/test-postgres.js). Dữ liệu kiểm thử dùng nguồn TikTok mô phỏng, khách và chứng từ giả. Chưa triển khai STOCK-01.

## Kết quả trên máy shop

Windows, Node 24.24.0, Chrome chạy bằng Playwright, PostgreSQL 17.9 local. Các bộ có ca trùng nhau, đọc kết quả từng dòng riêng.

| Lệnh hoặc môi trường | Trước sửa | Sau sửa | Bỏ qua sau sửa |
|---|---|---|---|
| `node --test tests/order-fix04.test.js` với PGlite | 3/8 | 8/8 | 0 |
| Cùng tệp, `ORDER_PG_TEST=1` với PostgreSQL | 3/8 | 8/8 | 0 |
| `npm.cmd test` | Theo prompt 114/114 | 134/134 | 0 |
| `npm.cmd run test:pg` | Xem [kết quả trước bản vá](./Prompt_TikTok_ORDER_FIX_04.md) | 70/70 | 0 |

Trên máy shop, 04.3–04.7 thất bại trước sửa. Ca 04.8 đã đạt với locale mặc định nên được tái hiện riêng dưới đây. `git diff --check` đạt. Không còn ca kỹ thuật thất bại trong phạm vi đã chạy.

## 1. Chống ghi trùng cọc và hoàn

- Database thử dùng UTF8, `datctype` và `datcollate` đều là `English_United States.1252`. Với hai tên `Quỹ A` và `QUỸ A`, hàm `upper` mặc định cho kết quả giống nhau, còn `COLLATE "C"` cho kết quả khác nhau. Không đổi locale máy, không dựng hai cụm riêng có `datctype=C` và `C.utf8`.
- [Thử nâng cấp](../tests/upgrade.test.js) dùng bảng tạm với cột `COLLATE "C"` và chỉ mục thật của 002. Chỉ mục cũ cho ghi 2 × 50.000đ cùng giao dịch. [Migration 003](../migrations/003_transfer_keys.sql) chặn nâng cấp bằng `P0403`, chỉ báo nhóm ID thử 41,42. Sau rollback vẫn đủ 100.000đ và phiên bản 002. Thử tiếp từ mốc có một khoản, gây lỗi giữa giao dịch, rollback và chạy lại hai lần. Giá trị hiển thị cũ không thay đổi. Khóa lưu là `QUỸA` và `TX-123`. INSERT trùng trực tiếp bị chặn bằng `23505`, sổ chỉ có 50.000đ.
- PostgreSQL chuẩn hóa NFKC, bỏ khoảng trắng, viết hoa bằng collation Unicode cố định và chuẩn hóa lại. Hai cột sinh tự động dùng phép so sánh `C`. Chỉ mục duy nhất áp dụng cho chuyển khoản theo kênh, chiều tiền, khóa quỹ và khóa mã. [Lớp thu và hoàn](../lib/orders/receipts.js) gọi cùng hàm cho yêu cầu và lưu sổ. Khóa yêu cầu ghi trước 003 được đối chiếu bằng đúng thuật toán cũ.
- [Các ca 05, 13 và FIX-04](../tests/managed.test.js) thử hai yêu cầu đồng thời trên hai đơn, một thành công và một `TRANSFER`. Gửi lại cùng ID trả kết quả cũ, đổi nội dung bị từ chối. Dấu tiếng Việt vẫn phân biệt quỹ. Kiểm tra cả dạng tổ hợp, khoảng trắng, khác mã cùng số tiền, khác kênh, khác quỹ, hoàn từng phần có liên kết khoản thu gốc và chống trùng ở chiều hoàn.

## 2. Tách số lượng và phụ kiện

| Bình luận | Kết quả |
|---|---|
| `N01 cho chị 2 bộ A01 hồng 90` | Từ 135.000đ sai thành 1 nón + 2 bộ, 165.000đ |
| `A01 hồng 90 lấy 2 cái nón mây` | Từ 165.000đ sai thành 1 bộ + 2 nón, 135.000đ |
| `N01 + 2 bộ A01 hồng 90` và `A01 hồng 90 x2 N01 x3` | Giữ đúng 165.000đ và 235.000đ |
| `N01 2 cái A01 hồng 90` | Giữ hai SKU, yêu cầu xác minh số lượng, không có chốt nhanh |
| `N01 + nơ hồng` | 2 dòng, tạm tính 35.000đ, khóa lưu khi nơ chưa xử lý |
| `A01 hồng 90 + N01 + túi xanh` | 3 dòng, tạm tính 100.000đ, bỏ túi chỉ sau khi xác nhận |
| `N01 + Z99 x2` và `A01 hồng 90 và 100 + N01` | Mã lạ vẫn có số lượng 2. Câu thứ hai giữ hai size và nón |

[Bộ nhận diện](../public/groups.js) chia theo vị trí trong câu gốc, xét động từ, đơn vị và tên, chỉ nối phần thuộc tính đã giải thích được. [Kiểm thử nhận diện](../tests/group.test.js) bao gồm Unicode tổ hợp, số lượng liền đơn vị và size trước tên bắt đầu bằng “Bộ”. [Lớp lưu](../tests/store.test.js) từ chối cả hai cách gán sai cũ và phiếu làm rơi phụ kiện. Chrome kiểm tra chọn SKU, tạo hàng tạm, từ chối rồi đồng ý bỏ món và đọc lại từng dòng từ DB.

## 3. Thêm nhóm vào đơn đã xác nhận

- [Máy chủ](../lib/server.js) ưu tiên `client/`. [Bảng đơn](../client/orders.js) chuyển tin hợp lệ tới [giao diện quản lý](../client/managed-view.js), dùng lại [phiếu nhóm](../client/group-editor.js). [Xác thực từng dòng](../lib/orders/validation.js) dùng chung giữa nháp và [đơn xác nhận](../lib/orders/managed.js).
- Đơn size 100 giá 65.000đ, cọc chuyển khoản 50.000đ. Mở `A01 hồng 90 + N01` thấy sẵn cả nhóm, dự kiến tăng 100.000đ, chưa ghi. Sau xác nhận có ba dòng, tổng 165.000đ, cọc 50.000đ, còn thu 115.000đ. Hai dòng mới cùng nguồn, một lần tăng phiên bản, một phiếu mới. Phiếu cũ và giao dịch cũ còn nguyên.
- Kiểm thử lỗi ở dòng thêm thứ hai, gửi lại sau khi mất phản hồi, hai lệnh cạnh tranh, hai tab giữ bản đang nhập để đối chiếu, thiếu size, SKU đã có, bỏ dòng có xác nhận, sai khách, sai phòng, tin đã dùng, đơn hủy và kết thúc LIVE. Không dùng lại tin cũ để ghi lần hai.
- [Trình duyệt](../tests/fix-browser.test.js) chạy ở 375 × 812 và 1366 × 812, kiểm tra không tràn ngang. Ảnh cục bộ `test-results/fix04-accessory-*.png` và `test-results/fix04-confirmed-*.png`.

## 4. Dữ liệu và bàn giao

Chạy `db:setup` hai lần cho mỗi đích `--test` và `--practice`. `db:check -- --test --practice` xác nhận đúng `da_banhang_test`, role `shop_app`, hai schema đều 003. So sánh toàn bộ nội dung gốc của 18 bảng trước và sau từng đợt nâng cấp, loại hai cột sinh mới và bảng phiên bản khỏi phép đối chiếu. Kết quả khớp, gồm 68 bút toán và 152 phiếu đã có ở `shop_tests`, 4 nháp và 6 dòng tại `shop_practice`. Các lần chạy bộ tích hợp sau đó thêm dữ liệu giả theo kênh riêng vào `shop_tests`.

[Phiên thực hành FIX-04](http://127.0.0.1:3004/?phien=1797930132737) chạy riêng bằng `shop_practice`. [Các bước tự thử](../README.md#nghiệm-thu-fix-04) dùng nút **Thử FIX-04**. Giữ nguyên cổng 3000–3003 và `shop_live`. Bản bán đang chạy chưa nhận thay đổi này. Chưa kiểm chứng trên TikTok LIVE thật, chuyển tiền ngân hàng hay máy in vật lý.
