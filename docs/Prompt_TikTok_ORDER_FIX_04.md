# ORDER FIX-04 · Chống ghi trùng tiền cọc và chốt thiếu món

**Giao việc cho agent trên máy shop** — Sửa bốn vấn đề đã tái hiện trên [lengocquy12/da_banhang · ba32aad](https://github.com/lengocquy12/da_banhang/commit/ba32aad64e7d9899a335677c1df60bc827e17b01), chạy lại kiểm thử, cập nhật nhật ký và bàn giao bản thực hành. Phạm vi gồm ORDER-01 và ORDER-02 hiện có. Dừng trước STOCK-01.

## 1. Bằng chứng trước khi sửa

Ngày 22/12/2026. Đã chạy Node.js 24.24.0, Chromium, PostgreSQL 17.9 trên hai cụm riêng cùng encoding UTF8, migration 002. Dùng TikTok mô phỏng, web thật và dữ liệu giả trong DB thử. Chưa xác định locale máy shop. Chưa kiểm chứng phiên bán thật, máy in vật lý hay giao dịch ngân hàng.

| Bộ kiểm tra | Kết quả tại ba32aad |
|---|---|
| npm test của repo | 114/114 đạt, 0 bỏ qua |
| npm run test:pg của repo với C.utf8 | 50/50 đạt |
| npm run test:pg của repo với C | 49/50 đạt. Ca trùng mã chuyển khoản thất bại tại tests/managed.test.js dòng 33 |
| tests/order-fix04.test.js kèm theo | C.utf8 đạt 3/8, C đạt 2/8. Các ca thất bại là ca tái hiện cần sửa. Không cộng các bộ vì có phần trùng nhau |

Các luồng cũ cần giữ gồm một lần chốt A01 hồng 90 + N01 ra 100.000đ, chỉ hỏi size A01 khi nhập A01 x2 + N01 x3 ra 235.000đ, chốt ba dòng A01 hồng 90 + N01 + A01 hồng 100 ra 165.000đ, giữ nón ở giữa. Nhận bình luận hoặc xem phiếu không tự ghi đơn.

Đọc README, hướng dẫn repo, docs/ROADMAP_Shop_Tre_Em.md, các prompt FIX-03, ORDER-02 và tài liệu kiểm thử liên quan. Kiểm tra HEAD, git status và diff. Tích hợp phần còn thiếu, không reset hay ghi đè thay đổi của chủ shop. Nếu có file test kèm theo, đặt đúng đường dẫn tests/order-fix04.test.js. Nếu chỉ nhận prompt, tự dựng đủ các ca bên dưới. Giữ thay đổi trong repo local, không tự push, không can thiệp cổng đang bán hoặc mở DB ra mạng.

## 2. Ưu tiên cao nhất · Cùng một khoản cọc được ghi hai lần

**Tái hiện.** Dùng hai đơn đã xác nhận trong cùng kênh, hai mã yêu cầu khác nhau, cùng số tiền 50.000đ, phương thức chuyển khoản, mã TX-123 và “ tx-123 ”. Nhập tên tài khoản lần lượt “Quỹ A” và “QUỸ A”. Trong PostgreSQL 17.9 với datctype C, cả hai lần thành công, ghi hai giao dịch cho hai đơn với tổng 100.000đ. Với C.utf8 chỉ một lần thành công. Đây là lỗi ghi nhận thủ công trong phần mềm, không có giao dịch ngân hàng thật.

**Kiểm tra an toàn.** Có thể đọc cấu hình bằng câu lệnh dưới trên DB thử. Không cần đổi locale của máy khách.

```sql
SELECT datname, datctype, datcollate,
       upper('Quỹ A') AS first_name, upper('QUỸ A') AS second_name
FROM pg_database
WHERE datname = current_database();
```

Tại hai cụm đã thử, C cho “QUỹ A” và “QUỸ A”, C.utf8 cho cùng “QUỸ A”. Xem migrations/002_managed.sql phần managed_transfer, lib/orders/receipts.js phần referenceKey và pay, lib/orders/managed.js phần fingerprint. Hiện JavaScript chuẩn hóa tên quỹ khi đối chiếu yêu cầu, còn chỉ mục DB tính upper theo locale. Hai lớp có thể đưa ra hai khóa khác nhau.

- Dùng một quy tắc xác định khóa ổn định cho tên tài khoản và mã tham chiếu. Ưu tiên ID tài khoản ổn định nếu đã có. Với tên nhập tay, tạo khóa Unicode chuẩn hóa đồng nhất, xử lý khoảng trắng, dạng ký tự tổ hợp, chữ hoa thường và giữ dấu tiếng Việt. Giữ tên hiển thị. Không coi các quỹ khác nhau là một chỉ vì bỏ dấu.
- Dùng cùng khóa cho chặn trùng, so sánh yêu cầu và ghi dữ liệu. Đặt ràng buộc duy nhất ở PostgreSQL cho chuyển khoản theo shop, chiều tiền, khóa tài khoản và mã giao dịch chuẩn. Phải chịu được hai yêu cầu đồng thời. Không chỉ tra cứu trước INSERT, không chỉ chuẩn hóa khi hiển thị, không yêu cầu chủ shop đổi locale.
- Nếu thay đổi DB, thêm migration tăng dần tiếp theo. Dùng cùng quy tắc cho cả bản ghi cũ và mới. Rà soát trước các nhóm có khả năng trùng. Nếu có xung đột, báo mã nội bộ để đối chiếu, dừng phần nâng cấp liên quan an toàn và không tự gộp, đổi số, xóa hoặc ghi bút toán đảo. Bảo toàn lịch sử bất biến, quyền role ứng dụng, khóa yêu cầu đã lưu và đường nâng cấp từ 001, 002. Thử chạy setup hai lần và rollback trên DB thử. Không sửa trực tiếp dữ liệu bán thật.
- Nghiệm thu ca 04.8 và ca 05,13 sẵn có. Cùng khoản chỉ được ghi một lần, lần còn lại báo TRANSFER. Gửi lại đúng ID phải trả kết quả cũ. Cùng mã ở quỹ hoặc kênh khác hợp lệ theo phạm vi đã quy định. Hai khoản khác mã cùng số tiền vẫn hợp lệ. Kiểm tra cả chiều hoàn, giữ liên kết khoản thu gốc. Nếu máy chỉ có một locale, thêm ca chứng minh khóa đã lưu đúng Unicode độc lập với upper của C và báo rõ phạm vi chưa chạy.

## 3. Gán nhầm số lượng cho món trước

Đã bấm chốt nhanh và đọc lại PostgreSQL. A01 hồng 90 giá 65.000đ, N01 giá 35.000đ.

| Bình luận | Đã lưu ở bản push | Kết quả mong muốn |
|---|---|---|
| N01 cho chị 2 bộ A01 hồng 90 | 2 nón + 1 bộ, 135.000đ | 1 nón + 2 bộ, 165.000đ |
| A01 hồng 90 lấy 2 cái nón mây | 2 bộ + 1 nón, 165.000đ | 1 bộ + 2 nón, 135.000đ |
| N01 + 2 bộ A01 hồng 90 | 1 nón + 2 bộ, 165.000đ | Giữ nguyên |

Trong public/groups.js, clusters đang nhận phần trước mã mới chủ yếu qua dấu phân cách. Khi thiếu dấu cộng, cụm “cho chị 2 bộ” hoặc “lấy 2 cái” rơi vào món trước. Xét động từ, số lượng, đơn vị và vị trí mã hoặc tên tiếp theo trước khi chốt phạm vi. Giữ chính xác chỉ số trong chuỗi gốc. Không chuyển mọi số đứng giữa hai mã sang món sau. Giữ số lượng viết sau SKU như A01 hồng 90 x2 N01 x3. Nếu có hai cách hiểu hợp lý, giữ SKU, khóa chốt nhanh, chỉ yêu cầu xác minh số lượng bị mơ hồ. Không cho một chạm ghi sai.

Kiểm tra cùng thuật toán ở client và server. Bổ sung ca trình duyệt và lớp lưu, bảo đảm payload theo cách gán sai cũ bị từ chối ở đường chốt nhanh. Không hardcode câu ví dụ.

## 4. Làm rơi phụ kiện chưa biết khi tên chứa màu

- Với “N01 + nơ hồng”, web chỉ hiện một dòng N01 và vẫn cho bấm lưu 35.000đ. Sau sửa phải giữ N01 và có dòng riêng “nơ hồng” cần chọn mã. Chưa được lưu cả nhóm khi còn dòng chưa xử lý.
- Với “A01 hồng 90 + N01 + túi xanh”, web chỉ hiện hai dòng và gộp “N01 + túi xanh”. Phải giữ A01-H-90 và N01, phần “túi xanh” là dòng thứ ba. Tổng tạm tính phần đã rõ 100.000đ.
- Đối chứng “N01 + Z99 x2” phải tiếp tục nhận hai dòng và số lượng 2 của mã lạ. “A01 hồng 90 và 100 + N01” phải giữ hai size và một nón.

Xem continuation, clusters và nhánh parts.length < 2 trong public/groups.js. Một đoạn có chữ “hồng” hoặc “xanh” chưa đủ để kết luận đó là biến thể của món trước. Chỉ tiếp tục mẫu trước khi giải thích được cụm thuộc tính. Nếu còn danh từ chỉ sản phẩm, giữ đoạn gốc thành dòng cần xác minh. Đảm bảo web và server kiểm tra trọn nhóm. Chỉ bỏ món khi người bán chủ động xác nhận. Thử chọn SKU, tạo hàng tạm hợp lệ và bỏ món có xác nhận. Giữ dữ liệu của các dòng khác.

## 5. Bình luận nhiều món sau khi đã xác nhận đơn

**Tái hiện.** Khách đã có A01 hồng 100 giá 65.000đ, nhân viên xác nhận đơn. Vẫn trong LIVE, khách đó bình luận “A01 hồng 90 + N01”. Chọn Quản lý đơn → Thêm món từ bình luận. Hiện chỉ có một ô SKU trống. Khi chọn A01 hồng 90 rồi lưu, tổng là 130.000đ. Không còn nút thêm nón từ cùng nguồn. Gửi lại qua lớp lưu bị báo SOURCE. Nếu lấy đủ hai món, tổng phải là 165.000đ.

- Xem public/managed-view.js phần editForm đang dùng một dòng và lines[0], lib/orders/managed.js nhánh add chỉ push một dòng. Tận dụng bộ phân tích, giao diện phiếu nhóm và kiểm tra quyết định từng dòng của FIX-03. Xác minh rõ tệp được phục vụ qua lib/server.js, đặc biệt client/orders.js và client/group-editor.js.
- Chỉ mở luồng khi đã xác nhận, đang đúng phiên bán, đúng khách và còn quyền. Hiển thị sẵn cả nhóm, chỉ hỏi dữ liệu thiếu. Cho xem tổng trước/sau, đã thu và còn phải thu hoặc cần hoàn. Giữ bước xác nhận điều chỉnh và lý do. Đơn đã hủy, sai khách, tin đã dùng hoặc phiên hết quyền vẫn bị chặn.
- Gửi cả nhóm trong một yêu cầu. Một nguồn được liên kết nhiều dòng trong cùng phiên bản. Ghi nguyên tử, một lần tăng version, giữ nguyên phiếu cũ, cọc, khoản hoàn, liên kết nguồn và lịch sử. Không nới chặn SOURCE cho phép dùng lại cùng nguồn để ghi nhiều lần. Thử mất ACK, hai tab, lỗi dòng thứ hai, SKU lặp, thiếu size và nguồn mới sau xác nhận. Kiểm tra trường hợp cọc trước 50.000đ, sau bổ sung tổng 165.000đ, còn thu 115.000đ.
- Ca 04.7 sử dụng selector, nhãn nút tại ba32aad. Nếu tái sử dụng bộ điều khiển nhóm khác, điều chỉnh selector theo giao diện mới và giữ điều kiện hai SKU điền sẵn, chưa ghi khi mở, đúng ba dòng và tổng sau khi lưu.

## 6. Chạy thử và bàn giao

Trong thư mục repo với Node 24, Chromium hoặc Edge và cấu hình DB local sẵn có. File đính kèm chứa các ca mong đợi sau sửa nên sẽ có lỗi khi chạy trên ba32aad.

```powershell
node --version
git status --short
node --test tests/order-fix04.test.js
npm.cmd run db:check -- --test
```

Chỉ tiếp tục chạy tích hợp khi đúng PGTESTDATABASE tách khỏi bán thật, schema shop_tests và đúng migration. Nếu cần nâng DB thử, dùng setup chỉ định đích --test. Thực hành thủ công dùng shop_practice. Không chạy fixture vào shop_live. Không in mật khẩu hoặc thông tin khách.

```powershell
$old = $env:ORDER_PG_TEST
try {
    $env:ORDER_PG_TEST = '1'
    node --test tests/order-fix04.test.js
} finally {
    $env:ORDER_PG_TEST = $old
}
npm.cmd test
npm.cmd run test:pg
git diff --check
```

Kiểm tra mã thoát từng lệnh, bổ sung file mới vào danh sách test:pg trong scripts/test-postgres.js hoặc tích hợp vào các bộ đã chạy. Ghi rõ kết quả từng môi trường, ca bỏ qua, lỗi chưa xử lý. Kiểm tra web 375 px và laptop. Cập nhật README, tài liệu kiểm thử và docs/ROADMAP_Shop_Tre_Em.md. Bàn giao URL thực hành chạy thật trên máy shop. Không tự chạy migration ở DB bán đang hoạt động. Dừng sau FIX-04.
