# WEB-01 · Cửa hàng và đơn Zalo

**Giai đoạn 4.** Xem [hướng dẫn dùng trên điện thoại, proxy HTTPS và cách tạm dừng](../docs/GD4_WEB.md). Chạy `npm.cmd run shop:trial` với cấu hình nghiệm thu riêng để thử quản lý và cửa hàng trên cùng máy. Cửa hàng lấy đúng shop từ máy chủ và không nhận `trial` ở bản nghiệm thu hoặc bán.

Giao diện tái dùng mã và hình minh họa từ [parallel/web-preview tại b8d4028](https://github.com/lengocquy12/da_banhang/tree/b8d4028830948ad60e5e3aff177fdc7c2245d3a3/storefront-preview). Mây Nhỏ là tên shop trong bài thực hành. Chủ shop có thể đặt tên khác, dùng ảnh của mình và chọn từng SKU mở bán.

## Bản thực hành chung

Sau khi chuẩn bị database thử theo [hướng dẫn dự án](../README.md), chạy `npm.cmd run practice:shop` ở thư mục dự án với Node 24. Vào [quản lý local](http://127.0.0.1:3012/), mở bài thực hành có hàng mẫu rồi bấm **Xem cửa hàng**. Link khách mặc định dùng cổng 3013 và chứa mã phiên thử. Giữ đúng phiên đang chọn ở quản lý. Hai cổng riêng giúp tách trang khách khỏi dịch vụ quản lý. Không mở ra Internet.

1. Chọn **Cửa hàng** để sửa tên, liên hệ, chính sách, bật hoặc tắt nhận đơn, chọn mẫu từ danh mục chung, nhập nhóm, mô tả và bảng size. Mỗi lần lưu cập nhật thiết lập shop và mẫu đang chọn. Ảnh JPG, PNG hoặc WebP tối đa 24 MB được thu nhỏ tại máy. Bấm vào ảnh để xem trước khi lưu.
2. Chọn ô mở bán cạnh mỗi SKU. Để trống giá web nếu dùng giá danh mục. Giá khuyến mãi trong một phiên LIVE không thay đổi giá web. Màu và size thuộc danh mục chung, khoảng cân nặng theo từng SKU. Hết hàng hoặc chưa kiểm kê thì khách không thể đặt mã đó.
3. Mở cửa hàng, chọn màu và size, thêm vào giỏ, điền liên hệ giả và gửi. Tiền hàng tính lại tại máy chủ. Phí giao chưa xác định được ghi riêng để shop báo sau. Khi giá đổi, phải duyệt giá mới. Nếu mất phản hồi thì giữ nguyên tab và bấm **Gửi lại cùng yêu cầu**. Nội dung đang gửi cùng mã yêu cầu được giữ trong phiên của tab, kể cả sau khi tải lại nếu trình duyệt cho phép lưu.
4. Shop nhận đơn ở trạng thái **Chờ shop xác nhận**. Chỉ thao tác xác nhận ở quản lý mới kiểm tra và giữ hàng lần cuối, sau đó có thể in theo cài đặt. Mỗi lần gửi mới tạo đơn riêng. Mã tra cứu ngẫu nhiên gắn với đúng đơn và shop. Lưu liên kết riêng để xem trạng thái, tránh chuyển cho người ngoài. Trang khách không tra cứu theo số DH tuần tự.
5. Chọn **Tạo đơn Zalo** khi nhân viên nhập từ tin nhắn, chọn từng SKU, sửa số lượng và điền liên hệ. Có thể sao chép đường dẫn sản phẩm hoặc giỏ đã mở bán. Ngoài mã phiên thử, đường dẫn sản phẩm chỉ mang mã mẫu, đường dẫn giỏ chỉ mang mã SKU và số lượng. Mở lại không tự đặt. Đơn nhân viên nhập mang nguồn Zalo, đơn khách tự gửi từ web mang nguồn Web kể cả khi mở giỏ qua liên kết Zalo. Ứng dụng không tự gửi tin. Địa chỉ local chỉ dùng trên chính máy chạy thử.

## Điểm nối

- [API công khai](../lib/web/routes.js) chỉ phục vụ các tài nguyên được liệt kê. `/shop/api.js` ánh xạ tới [remote.js](./remote.js). Dữ liệu lấy từ `GET /shop/api/catalog` và các lệnh JSON `POST /shop/api/cart`, `POST /shop/api/order`, `POST /shop/api/status` và `POST /shop/api/payment`. Link tra đơn và link thanh toán dùng hai mã riêng trong phần sau dấu #. Trình duyệt bỏ mã khỏi thanh địa chỉ rồi gửi trong thân POST. Chỉ mở payOS sau khi kiểm tra lại liên kết còn hiệu lực.
- [Dịch vụ web](../lib/web/service.js) kiểm tra quyền nhân viên hoặc chủ shop, giá và tồn. Bảng `web_requests` khóa theo shop, nguồn và UUID, ghi cùng giao dịch với [đơn chung](../lib/phase3/orders.js). Cùng khóa và nội dung trả lại kết quả cũ, đổi nội dung bị từ chối. Gửi giỏ không tự giữ hàng, thu tiền hoặc phát bill.
- [Migration 008](../migrations/008_web.sql) thêm `web_settings`, `web_listings` và `web_requests`. [Migration 011](../migrations/011_web_shop.sql) thêm chính sách của shop. Mặc định cửa hàng chưa bật. SKU chưa được chọn không hiển thị trên web. Tắt nhận đơn trong giao diện vẫn cho tra cứu đơn cũ.
- [Bảng quản lý](../public/web/index.js) cho phép chủ sửa thiết lập. Nhân viên chỉ có quyền đọc lựa chọn để nhập Zalo và tạo đơn. Hai loại tài khoản đều phải có quyền ở máy chủ.

## Kiểm thử

Tại thư mục dự án dùng Node 24, Chrome và các gói đã cài. Các ca tích hợp dùng PostgreSQL trong RAM qua PGlite, không kết nối DB đang bán.

```powershell
node --test --test-concurrency=1 tests/web/*.test.js storefront-preview/*.test.js
```

Bộ thử gồm 13 ca gốc và 10 ca tích hợp. Trên Chrome 375 và 1366 px thử duyệt giá, đứt phản hồi sau khi lưu, tải lại, gửi cùng yêu cầu và tra cứu. Có thêm ca thu nhỏ, xem ảnh, sao chép giỏ và tạo đơn Zalo ở 375 px. Kiểm thử máy chủ bao phủ tồn chưa kiểm, trùng SKU, mã yêu cầu, xung đột nội dung, phân quyền, tách shop, ngắt giao dịch và giới hạn tần suất. Ca HTTPS dùng chứng thư tạm trong RAM do PowerShell 7 hoặc OpenSSL tạo, kiểm tra QR và trang quay lại trên loopback. Đặt biến `WEB_SHOTS=1` khi cần ảnh ở `test-results/web/`.

Các tệp `server.js`, `api.js` và các ảnh trong `screenshots/` thuộc [bản thử độc lập cũ](https://github.com/lengocquy12/da_banhang/tree/b8d4028830948ad60e5e3aff177fdc7c2245d3a3/storefront-preview), được bảo toàn để kiểm thử giao diện với dữ liệu trong RAM. Đường này không chạy từ `practice:shop`. Ảnh kiểm thử lại của bản độc lập nằm tại `test-results/preview/`.
