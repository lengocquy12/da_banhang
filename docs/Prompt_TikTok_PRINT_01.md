# PRINT-01 · In bill sau khi chốt đơn

**Giao agent trên máy shop** — Áp dụng mã trong PRINT-01.patch vào [da_banhang](https://github.com/lengocquy12/da_banhang) và mở bản thực hành để chủ shop thử. Mốc đã kiểm tra là [5a7b8d4 trên main](https://github.com/lengocquy12/da_banhang/commit/5a7b8d4c8be3eb299201f343fb3fa39f396e74b0). Đọc tài liệu này, README, docs/ROADMAP_Shop_Tre_Em.md và docs/KIEM_THU_STOCK_01_FIX_01.md trước khi thao tác. Phạm vi chỉ gồm in bill và các kiểm thử liên quan. Giữ nguyên nhánh FIN, WEB và database bán thật.

## 1. Chủ shop dùng như thế nào

- **Đang bán LIVE** — Mở đơn nháp của khách, bấm **Chốt và in**. Hệ thống mở đúng khách và bật in riêng cho lần này. Kiểm tra hàng, nhập và lưu thông tin nhận hàng theo quy trình cũ, rồi bấm **Xác nhận đơn**. Có thể bỏ chọn in trước khi xác nhận.
- **Muốn in các đơn tiếp theo** — Vào **Quản lý đơn**, mở một đơn nháp bình thường, bật **In bill khi xác nhận** và chọn khổ giấy. Tùy chọn được lưu theo trình duyệt, địa chỉ và chế độ bán hoặc thực hành. Mặc định tắt cho đến khi bật. Lối tắt Chốt và in chỉ áp dụng cho khách đang chọn.
- **Đã cọc hoặc sửa đơn** — Mở đơn đã xác nhận, bấm **Xem bill** hoặc **In bill**. Mỗi lượt in tải lại phiên bản hiện hành. Hủy hộp thoại hoặc in lại không tạo đơn, thu tiền hay giữ kho lần nữa.
- **Không có máy in** — Trong hộp thoại in của trình duyệt, chọn lưu PDF. Tệp mẫu trong thư mục Mau_bill dùng ba món giả có tổng 240.000đ, đã nhận 50.000đ, còn thu 190.000đ.
- **Phiếu nội bộ** — Giữ đường dẫn **Xem trước → In** hiện có cho nhân viên soạn hàng. Bill khách không kèm số điện thoại, địa chỉ, bình luận, ghi chú soạn hàng, tài khoản, mã chuyển khoản hoặc giá vốn.

Bill chỉ được yêu cầu sau khi máy chủ xác nhận giao dịch thành công. Bình luận mới, chốt nháp, lưu liên hệ, cọc, tải lại trang, đổi tab và nối lại mạng không tự in. Mặc định 80 mm, có thêm 58 mm, A5 và A4. Chức năng mở hộp thoại in để người dùng chọn máy hoặc lưu PDF. Chưa hỗ trợ tự đẩy giấy không cần xác nhận, chưa xác minh máy in vật lý. Đây là phiếu bán hàng của shop, không phát hành hóa đơn điện tử.

## 2. Áp dụng trên Windows

1. Giải nén ZIP vào thư mục riêng. Kiểm tra git status, HEAD, git worktree list, các tệp đang thay đổi và đường dẫn thực tế. Không thay đổi bản đang phục vụ LIVE. Nếu cần, tạo worktree thử riêng từ commit dự án thích hợp với tên mới, ví dụ codex/print-01. Không sao chép thông tin khách vào môi trường thử, không ghi đè mã chưa commit và không dừng các cổng đang chạy.
2. Dùng Node 24 của dự án. Thiết lập đường dẫn tới tệp patch trong PowerShell. Từ thư mục repo thực hiện các lệnh sau khi thay đường dẫn bằng vị trí giải nén thực tế.

~~~powershell
$patch = (Resolve-Path 'D:\Downloads\TikTok_PRINT_01\PRINT-01.patch').Path
git status --short
git log -1 --oneline
git apply --check "$patch"
if ($LASTEXITCODE -eq 0) {
    git apply "$patch"
    if ($LASTEXITCODE -ne 0) { throw 'Chưa áp dụng được bản vá' }
} else {
    Write-Host 'Kiểm tra bản vá đã có hoặc mã đã thay đổi trước khi tích hợp.'
}
~~~

3. Nếu kiểm tra không đạt, thử git apply --reverse --check để biết bản vá đã có chưa, không thực sự đảo bản vá. Nếu đã có một phần hoặc HEAD mới hơn, đối chiếu và tích hợp thủ công phần thiếu. Không reset, không xóa thay đổi, không ép ghi đè. Không tự merge hoặc push.
4. Bản vá thay đổi client/orders.js, public/management.js, public/print.css, lib/orders/managed-read.js, lib/orders/manager-socket.js và scripts/test-postgres.js. Hai tệp mới là public/bill.js và tests/bill.test.js. Không thay package, migration hay dữ liệu. Dùng git status để kiểm tra cả hai tệp mới.
5. Không sửa .env đang bán. Nếu worktree mới cần cấu hình, dùng cấu hình local được phép của môi trường thực hành và PGTESTDATABASE riêng đã kiểm tra. Không in mật khẩu vào báo cáo. Nếu thiếu node_modules thì cài theo lockfile tại bản thử. Dự án có sẵn thư mục .runtime trên máy shop, kiểm tra đường dẫn trước khi dùng.

## 3. Chạy kiểm thử và mở ứng dụng

Chỉ dùng database test có shop_tests và shop_practice phù hợp migration hiện hành. Tại mốc 5a7b8d4, README ghi nhận DB thử da_banhang_stockfix01_test đạt 004. Kiểm tra lại trên máy. Không chạy db:setup mặc định, không tự nâng shop_live để thử in. Chọn cổng trống, ưu tiên 3007. Nếu tên DB thực tế khác, dùng tên đã được xác minh.

~~~powershell
$nodeDir = 'D:\da_banhang\.runtime\node-v24.24.0-win-x64'
if (Test-Path -LiteralPath "$nodeDir\node.exe") {
    $env:Path = "$nodeDir;$env:Path"
}
node --version
$env:PGTESTDATABASE = 'da_banhang_stockfix01_test'
$env:PRACTICE_PORT = '3007'
npm.cmd run db:check -- --test --practice
if ($LASTEXITCODE -ne 0) { throw 'Kiểm tra lại cấu hình và schema thử' }
$env:BILL_SAMPLE = '1'
node --test tests/bill.test.js
if ($LASTEXITCODE -ne 0) { throw 'Kiểm tra lỗi in bill' }
Remove-Item Env:BILL_SAMPLE
npm.cmd test
if ($LASTEXITCODE -ne 0) { throw 'Kiểm tra lỗi hồi quy' }
npm.cmd run test:pg
if ($LASTEXITCODE -ne 0) { throw 'Kiểm tra lỗi PostgreSQL' }
git diff --check
npm.cmd run practice
~~~

Lệnh cuối giữ máy chủ hoạt động. Mở địa chỉ máy chủ trả về. Dùng **Thử xác nhận và cọc** để tạo dữ liệu giả. Không tự in lên máy vật lý hoặc gửi dữ liệu ra ngoài. Bài kiểm tra thao tác in tự động thay window.print bằng bộ đếm và xuất PDF riêng bằng Chromium. Kiểm tra thông báo thu thập được ở test-results. Khi phát sinh lỗi, chẩn đoán và sửa trong phạm vi in bill rồi chạy lại.

## 4. Nghiệm thu

- Thử **Chốt và in** trên đơn nháp, đối chiếu đúng khách và đúng phiên. Thiếu thông tin nhận hàng hoặc thiếu tồn thì từ chối xác nhận, không mở in. Chưa chốt kho đầu kỳ thì giữ luồng đơn như cũ.
- Trên hai tab cùng đơn, chỉ tab chủ động xác nhận và có bật in mới gọi hộp thoại. Hủy in rồi tải lại không tự in thêm. Nếu mất phản hồi, mở lại đúng đơn đã lưu trước khi in, không tạo đơn khác để lấy bill.
- Với hai bộ 65.000đ và một áo 110.000đ, tổng 240.000đ. Sau khi ghi cọc 50.000đ, bill mới còn 190.000đ, mã phiên bản đổi. Không in số tiền cọc hai lần. Kiểm tra tiền hoàn khi giá trị đơn giảm.
- Xác minh bản cũ, đơn hủy, đơn đã nhả, đơn có hàng hoàn không được in thành bill khách còn hiệu lực. Khi gặp trả hàng một phần phải đối chiếu khoản thu trước. Đường in phiếu soạn hàng và cảnh báo phiên bản cũ vẫn hoạt động.
- Kiểm tra dấu tiếng Việt, dòng sản phẩm dài, nhiều món, không tràn lề và không in menu ở từng khổ. Với giấy cuộn, chọn đúng khổ tương ứng trong trình điều khiển máy in, kiểm tra tỷ lệ và tắt đầu chân trang trình duyệt nếu xuất hiện. Không kết luận đã in ra giấy chỉ vì hộp thoại mở thành công.
- Cập nhật README và nhật ký ROADMAP trên nhánh được giao. Gửi chủ shop đường dẫn thực hành đang chạy, cách bật hoặc tắt in, những tệp đã thay đổi, kết quả từng bộ kiểm thử và phần còn cần thử với máy in tại shop. Dừng ở PRINT-01.

## 5. Kết quả đối chiếu trên bản sao ngày 23/12/2026

| Phạm vi | Đạt | Bỏ qua |
|---|---:|---:|
| main 5a7b8d4 trước PRINT-01, npm test | 165/165 | 0 |
| main 5a7b8d4 trước PRINT-01, test:pg | 101/101 | 0 |
| parallel/fin-calculations 8a3f253, tách riêng | 46/46 | 0 |
| main có bản vá, npm test | 169/169 | 0 |
| main có bản vá, test:pg | 105/105 | 0 |

Không cộng các bộ có ca trùng nhau. Dùng Node 24.24.0, PostgreSQL 17.9 cục bộ dành cho thử nghiệm, Chromium và nguồn LIVE giả. Bốn ca PRINT-01 kiểm tra đọc đúng phiên bản, giới hạn dữ liệu, mở in có điều kiện, hai tab, lỗi in, chốt từ đơn nháp và in lại. Các ca trình duyệt mới dùng DB thực hành trong bộ nhớ, ca đọc bill của máy chủ đã chạy cả với PostgreSQL. Bốn PDF mẫu đều một trang và có đúng số tiền. Đã kiểm tra bản vá áp dụng sạch vào các tệp gốc 5a7b8d4. Chưa triển khai lên máy Windows của shop, chưa thử máy in vật lý. FIN hiện chặn dữ liệu hoàn một phần trên luồng hoàn toàn đơn. Việc tích hợp tài chính cho hoàn từng dòng còn nằm ngoài PRINT-01.
