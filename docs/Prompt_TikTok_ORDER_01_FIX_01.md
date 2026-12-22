# ORDER-01 · Sửa lỗi chốt nháp trước khi triển khai ORDER-02

**Repo** — [lengocquy12/da_banhang](https://github.com/lengocquy12/da_banhang)  
**Bản đã kiểm tra** — [01c9a1f](https://github.com/lengocquy12/da_banhang/commit/01c9a1f67961ccf470ab99046f0ec03e50e9908d)  
**Mục tiêu** — Không chốt nhầm câu hỏi hoặc lời từ chối, không bỏ sót size và không âm thầm bỏ qua thay đổi của nhân viên khác. Bảo toàn dữ liệu khi cập nhật mã hàng.

Hãy triển khai và kiểm thử ngay trong repo hiện có. Đọc hướng dẫn của repo, `docs/ROADMAP_Shop_Tre_Em.md`, `docs/Prompt_TikTok_ORDER_01.md` và `docs/KIEM_THU_ORDER_01.md`. So sánh với phiên bản mới trên máy trước khi sửa. Giữ các thay đổi cục bộ của tôi và giữ PostgreSQL local. Dừng ở ORDER-01. Chưa triển khai cọc, in phiếu, xuất kho hoặc thanh toán.

## 1. Bằng chứng và cách chạy lại

Trên bản sao của commit trên, người kiểm tra dùng Node 24.24.0, Chromium và PostgreSQL 17.9 riêng trên loopback. Đã chạy thành công `db:setup` hai lần, `db:check` xác nhận migration 001 ở ba schema. Bộ gốc đạt 54/54 và bộ PostgreSQL đạt 9/9. Ca gói phòng 202 đi vào phiên 101 đã bị chặn. Không thay thuật toán bằng cách lọc theo nội dung và giờ hiển thị.

Gói kiểm tra đi kèm có ảnh `docs/ORDER_01_chot_nham.png` và tệp `tests/order01-fix01.test.js`. Đặt chúng đúng đường dẫn trong repo, không chép đè tệp có thay đổi riêng. Ảnh được chụp từ web thật với nguồn TikTok mô phỏng. Bộ bổ sung độc lập dùng PGlite trong RAM. Trước khi sửa, 3/12 ca đạt và 9/12 ca chưa đạt. Nhiều ca cùng kiểm tra một nguyên nhân, không quy đổi thành chín lỗi độc lập. Nếu chỉ có bản Markdown, tự dựng những ca dưới đây.

Dùng PowerShell tại thư mục dự án và Node 24 đang có. Lệnh sau giả định đã cài các dependency.

```powershell
$nodeDir = Join-Path $PWD '.runtime\\node-v24.24.0-win-x64'
if (Test-Path -LiteralPath "$nodeDir\\node.exe") {
    $env:Path = "$nodeDir;$env:Path"
}
node --version
node --test tests/order01-fix01.test.js
npm.cmd test
npm.cmd run db:check -- --test
npm.cmd run test:pg
```

Sau khi thêm file kiểm tra, `npm test` đã bao gồm các bài mới. Đừng tính hai lần. Dùng `da_banhang_test.shop_tests` cho kiểm thử tích hợp. Không chạy fixture vào schema bán hàng. Không lấy dữ liệu người xem thật. Không in thông tin đăng nhập. Nếu có migration mới, cập nhật lệnh setup và check để kiểm tra đúng phiên bản, chạy trên DB thử trước.

## 2. Ba nhóm lỗi ưu tiên cao

### A. Câu không nên chốt nhanh

Vị trí cần xem gồm `public/rules.js` trong `analyze`, `public/orders.js` trong `info`, `decorate`, `compose` và `lib/orders/store.js` trong `record`. SKU đúng chưa đủ để suy ra khách muốn mua. Hiện giao diện đưa nút “Tạo đơn nháp” cho các tin trong bảng. Việc ghi chỉ phát sinh khi nhân viên bấm nút.

| Bình luận | Hiện tại | Sau sửa |
|---|---|---|
| N01 không lấy nữa | Chốt nhanh 1 nón, 35.000đ | Dừng chốt nhanh, mở phiếu xử lý từ chối hoặc hủy |
| N01 ko chốt nha | Chốt nhanh 1 nón | Mở phiếu, giữ nguyên đơn cũ |
| N01 giá nhiêu | Chốt nhanh 1 nón | Hỏi giá, không thêm món |
| A01 hồng 90 còn hàng ko | Chốt nhanh 1 bộ, 65.000đ | Hỏi tồn, không thêm món |
| A01 hồng size 90 và size 100 | Chỉ chọn size 90 | Phát hiện hai biến thể, mở phiếu hai dòng để nhân viên xác nhận |
| A01 hồng mình lấy size 90, size 100 | Chỉ chọn size 90 | Giữ đủ cả hai size, không chốt một lần theo size đầu |
| A01 hồng 90 x2 | Đúng | Giữ thao tác một lần, hai bộ tổng 130.000đ |
| N01 35k | Đúng | Giữ thao tác một lần, một nón 35.000đ |

- Tách nhận diện ý định khỏi nhận diện sản phẩm. Cho phép chốt nhanh khi rõ ý mua hoặc đúng cú pháp bán đã cấu hình, có một biến thể duy nhất và không còn mâu thuẫn. Phân biệt “không lấy nữa” với “có màu đen không”, tránh chỉ kiểm tra một chữ “không”. Xử lý chữ thường, không dấu, ko, k và dấu câu. Không hardcode nguyên câu test.
- Thu thập toàn bộ cụm size, màu và số lượng. Nhận diện rõ “và”, “mỗi loại”, “hoặc”. Trường hợp lựa chọn như “90 hoặc 100” thì hỏi lại, không tăng thành hai món. Nếu khách gọi hai size, mỗi size một bộ giá 65.000đ, sau xác nhận phải có một nguồn, hai dòng và tổng 130.000đ. Không sửa hoặc hủy đơn đã có chỉ vì một bình luận.
- Đồng bộ điều kiện trên client và server. Server phải từ chối chốt nhanh khi cần xem lại. Với từ chối, hủy, đổi, ưu tiên mở dòng đã lưu để nhân viên xác nhận. Với câu hỏi, không mặc định trỏ hành động chính vào thêm hàng. Nếu cần chốt tay, yêu cầu thao tác riêng có chủ đích.

### B. Hai nhân viên chọn khác size trên cùng một bình luận

Mở hai tab cùng phòng, nhận cùng ID cho tin “A01 65”. Tab A chọn size 90, tab B chọn 100. Giữ cả hai phiếu mở rồi lưu ở A. Đã tái hiện trên Chromium và PostgreSQL bằng nguồn giả. Phiếu B tự đóng, lựa chọn 100 bị thay bằng đơn có size 90, không hiện cảnh báo. Ở lớp lưu, gửi lần lượt hai lựa chọn khác nhau cho cùng nguồn cũng chỉ nhận `duplicate: true` ở lần sau.

- Trong `public/orders.js`, `update()` hiện gọi `showOrder()` khi nguồn vừa xuất hiện trên tab khác. Nếu phiếu đang sửa có nội dung khác, giữ lựa chọn và hiển thị rõ “Đã chốt ở tab khác”. Cho xem hai kết quả và tải lại đơn gốc. Không tự thêm dòng hoặc tự ghi đè.
- Trong `lib/orders/store.js`, `record()` cần phân biệt một thao tác giống nhau được gửi lại với hai ý định khác nhau trên cùng nguồn. So sánh nội dung nghiệp vụ đã chuẩn hóa, gồm khách, mã hàng, số lượng và đơn giá, không dựa vào request ID hay thứ tự khóa JSON. Nếu nội dung khác, trả mã xung đột rõ ràng như `SOURCE_CONFLICT`. Nếu giống, tiếp tục trả kết quả cũ. Giữ tính nguyên tử của giao dịch và kiểm tra phiên bản khi sửa.
- Bổ sung kiểm thử hai tab. Khi A và B cùng chọn size 90, hệ thống giữ đúng một dòng. Khi chọn hai size khác nhau, giữ nguyên dòng đã lưu trước, thông báo cho tab còn lại. Nếu mất ACK rồi gửi lại cùng yêu cầu, không tạo thêm đơn hoặc thông báo xung đột giả.

### C. Đổi SKU có thể bỏ qua cảnh báo mua lặp

Đã kiểm tra trên PostgreSQL. Chốt N01 cho một khách với giá 35.000đ rồi đổi mã SKU từ N01 sang N01-MOI trong khi giữ mã mẫu N01. Danh mục dùng mã mới, dòng cũ vẫn chứa N01. Khi cùng khách gửi lại và nhân viên chọn mã mới, phần lưu cho tăng tổng lên 70.000đ mà không cần xác nhận mua thêm.

- Xem `changeCatalog`, `addLines` trong `lib/orders/store.js` và `public/catalog.js`. Với mốc này ưu tiên chặn đổi mã đã phát sinh dòng đơn, kể cả dòng đã bỏ có thể khôi phục. Báo lỗi rõ trong giao diện, giữ thay đổi tên và giá nếu SKU không đổi. Kiểm tra trong transaction và theo đúng kênh.
- Nếu repo đã có khóa biến thể ổn định, có thể dùng khóa đó để đối chiếu thay vì khóa theo chuỗi SKU. Giữ lịch sử mã hàng, tên và giá đã bán. Không tự sửa nội dung chứng từ cũ. Kiểm tra tên mới có trùng với mã hàng đã tồn tại khi hai tab cùng cập nhật.
- Chạy lại tình huống trên. Khi khách chưa xác nhận mua thêm, tổng vẫn 35.000đ. Khi chủ động chọn mua thêm một nón nữa, tổng mới lên 70.000đ.

## 3. Khoảng trống sau khi kết thúc LIVE

Khi nhận STREAM_END, tab hiện tại giữ được đơn đã tải nhưng dừng ghi. Sau F5, ở bản đã kiểm tra, danh sách đơn ẩn dù PostgreSQL vẫn giữ đơn. Đây là khoảng trống thao tác sau phiên, chưa có bằng chứng mất dữ liệu.

Trong mốc này, nếu chưa có đường mở lại, bổ sung danh sách phiên đã lưu của đúng kênh shop ở chế độ quản trị cục bộ. Cho xem lại ở chế độ chỉ đọc khi đã ngừng LIVE. Hiện mã phiên, ngày giờ Việt Nam, khách, giá trị nháp và chi tiết từng dòng. Phân tách hoàn toàn môi trường thực hành, chế độ xem kênh khác và shop đã cấu hình. Server tự giới hạn đúng shop. Không mở quyền ghi đơn sau phiên và không mở cổng mạng.

Kiểm thử bằng nguồn giả và DB thử. Lưu ba món tổng 165.000đ, kết thúc phiên, tải lại và mở lịch sử. Mở phiên mới không được trộn đơn cũ. Kênh xem thử không được đọc dữ liệu bán hàng.

## 4. Bàn giao

Cập nhật tài liệu và nhật ký trong repo. Ghi kết quả trước và sau theo từng nhóm, đường dẫn đã sửa, cách chạy thực hành và phần chưa kiểm chứng với LIVE thật. Bổ sung kiểm thử trong trình duyệt cho hai tab và sau khi kết thúc LIVE. Kiểm tra lại màn hình 375 px. Không hạ điều kiện test để đạt số lượng. Nếu thay đổi hợp đồng trả về có lý do chính đáng, điều chỉnh assertion theo hợp đồng mới và giữ kỳ vọng nghiệp vụ. Không tự chuyển sang ORDER-02.
