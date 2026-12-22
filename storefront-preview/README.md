# Mây Nhỏ · Bản thử mua đồ trẻ em

Phiên C chuẩn bị WEB-01. Tên cửa hàng, hình vẽ, danh mục, tồn kho, khoảng cân nặng và người nhận đều là ví dụ. Chủ shop chưa nghiệm thu WEB-01.

- [Vào cửa hàng trên máy này](http://127.0.0.1:3011/)
- [Mở giỏ Zalo mẫu có một bộ Gấu hồng size 90 và hai nón mây](http://127.0.0.1:3011/?zalo=A01-H-90:1,N01:2)

## Chạy trên Windows

Worktree `D:\da_banhang\.runtime\worktrees\web-preview` dùng nhánh `parallel/web-preview` từ `4d716795c5db68038763a3190283c02054a8f0a7`. Mọi tệp mới của phiên C nằm trong `storefront-preview/`. Trang dùng HTML, CSS và JavaScript thuần cho bản thử. Framework khi triển khai sẽ do shop quyết định sau.

Mở liên kết nếu máy chủ đã chạy. Chỉ khi cần khởi động lại, dùng PowerShell và giữ cửa sổ mở. Máy chủ chỉ nghe trên `127.0.0.1` và chỉ phục vụ danh sách tệp giao diện trong `server.js`. Dừng tiến trình vừa chạy ở cửa sổ đó bằng Ctrl+C. Nếu cổng bận, dùng số cổng trống thay `3011` và sửa cổng trong liên kết.

```powershell
Set-Location 'D:\da_banhang\.runtime\worktrees\web-preview\storefront-preview'
$node = 'D:\da_banhang\.runtime\node-v24.24.0-win-x64\node.exe'
& $node server.js 3011
```

Chạy lại kiểm thử trong cửa sổ PowerShell khác. Bài kiểm tra Chrome dùng `playwright-core` có sẵn ở dự án cha, tự mở cổng trống ở loopback và chụp lại ảnh trong `screenshots/`.

```powershell
Set-Location 'D:\da_banhang\.runtime\worktrees\web-preview\storefront-preview'
$node = 'D:\da_banhang\.runtime\node-v24.24.0-win-x64\node.exe'
& $node --test api.test.js browser.test.js
```

## Thử như khách mua

1. Mở **Bộ Gấu hồng** và bấm **Bảng size**. Size 90 còn 1, size 100 còn 2, cùng giá 65.000đ. Size 110 hết. Mẫu **Yếm Vịt con** size 100 chưa kiểm kho. Các lựa chọn này bị khóa khi hết hoặc chưa kiểm. Với **Váy Cúc họa mi**, chọn màu rồi chọn size.
2. Thêm bộ A01 size 90, bấm **Mua thêm**, chọn **Nón mây**. Nón N01 một cỡ, còn 3, giá 35.000đ. Thêm hai nón. Tổng tiền là **135.000đ**. Có thể tăng, giảm, đổi size, xóa hoặc bấm **Liên kết Zalo** để lấy đường dẫn cục bộ cho giỏ này. Đường dẫn chỉ ghi SKU và số lượng.
3. Bấm **Tiếp tục đặt hàng** rồi **Điền thông tin mẫu**. Chỉ dùng dữ liệu giả. Bấm **Đặt đơn thử** và xem mã thử, nguồn đơn, danh sách món, tổng tiền. Không thu tiền, tạo đơn thật hay giao hàng.
4. Mở lại liên kết Zalo mẫu và chọn **Tình huống thử** trong màn hình điền người nhận. Mỗi lần mở đường dẫn sẽ dựng một giỏ theo đúng lựa chọn, không cộng dồn và không tự gửi đơn.

| Tình huống | Kết quả cần thấy |
| --- | --- |
| Khách khác vừa giữ A01-H-90 | Giỏ giữ đủ hai dòng. Cảnh báo ghi đúng SKU, khóa bước đặt hàng cho đến khi sửa sang size 100 hoặc xóa món hết. |
| Tăng giá món đầu thêm 5.000đ | Khách phải bấm **Xác nhận giá mới**. Tổng giỏ mẫu đổi thành 140.000đ. Sửa số lượng của cùng SKU vẫn phải duyệt giá mới. |
| Mất mạng trước khi gửi | Giữ giỏ và thông tin mẫu, cho gửi lại. |
| Mất phản hồi sau khi gửi | Khóa nội dung đã gửi. Bấm **Gửi lại cùng yêu cầu** nhận lại cùng mã thử. |
| Nhấn đặt nhanh hai lần | Khóa nút trong lúc gửi. Trình mô phỏng nhận lại cùng khóa và nội dung sẽ trả cùng mã. Cùng khóa mà đổi nội dung sẽ báo lỗi. |

## Kiểm thử và ảnh bàn giao

Ngày 22/12/2026, **13/13 ca đạt, 0 lỗi, 0 bỏ qua** trên Windows với Node 24.24.0 và Chrome 159.0.8154.108. Có 7 ca Node kiểm tra dữ liệu, liên kết và máy chủ, 6 ca Chrome kiểm tra hai kích thước, các thao tác trong giỏ, chọn màu, đổi giá, hết hàng, gửi lại và bấm lặp. Bộ kiểm thử chặn yêu cầu trang gửi ra ngoài máy chủ cục bộ và kiểm tra lỗi JavaScript, lỗi console và tràn chiều ngang ở các ảnh chụp.

| Màn hình | 375 × 812 | 1366 × 768 |
| --- | --- | --- |
| Trang đầu | [Điện thoại](screenshots/shop-375.png) | [Máy tính](screenshots/shop-1366.png) |
| Danh mục cuộn hết trang | [Điện thoại](screenshots/catalog-375.png) | [Máy tính](screenshots/catalog-1366.png) |
| Bảng size | [Điện thoại](screenshots/size-375.png) | [Máy tính](screenshots/size-1366.png) |
| Giỏ 135.000đ | [Điện thoại](screenshots/cart-375.png) | [Máy tính](screenshots/cart-1366.png) |
| SKU vừa hết | [Điện thoại](screenshots/held-375.png) | [Máy tính](screenshots/held-1366.png) |
| Người nhận giả | [Điện thoại](screenshots/checkout-375.png) | [Máy tính](screenshots/checkout-1366.png) |
| Xác nhận đơn thử | [Điện thoại](screenshots/order-375.png) | [Máy tính](screenshots/order-1366.png) |

## Dữ liệu cần từ backend khi được giao tích hợp

`index.html`, `app.js` và `style.css` dựng trải nghiệm mua. `cloud.svg`, `sky.svg` và `art.js` chứa hình tự vẽ. `api.js` tách các hàm dữ liệu khỏi giao diện. Chưa có API công khai hoặc dữ liệu thật.

| Hàm | Đầu vào và dữ liệu trả về cần thống nhất |
| --- | --- |
| `readCatalog()` | Mã mẫu, tên, nhóm, mô tả, hình và màu. Mỗi SKU cần mã ổn định, màu, size hoặc một cỡ, khoảng cân nặng và bảng số đo của đúng mẫu, giá bán VND nguyên, trạng thái đang bán, số khả dụng do kho cung cấp. Tách chưa kiểm kho khỏi còn 0. |
| `checkCart(lines)` | Mỗi dòng có SKU, số lượng và giá khách đã duyệt. Cần tổng tính lại, trạng thái và lý do từ chối theo SKU, giá mới, số còn mua được, phiên bản báo giá nếu có. |
| `sendOrder(request)` | Khóa yêu cầu, nguồn web hoặc Zalo, dòng hàng và giá đã duyệt, tên, điện thoại, địa chỉ nhận qua kênh riêng. Phản hồi cần mã tra cứu giới hạn theo khách, trạng thái, dòng hàng, tổng tiền hoặc lỗi theo SKU. Khi tích hợp, máy chủ kiểm lại giá, tồn và tạo đơn kèm giữ hàng nguyên tử bằng nghiệp vụ chung với LIVE. Cần lưu khóa gửi lại bền vững và phát hiện xung đột nội dung. |

Không đưa giá vốn, sổ quỹ, dữ liệu người bán hoặc đơn khách khác vào giao diện. Không đặt thông tin người nhận vào URL. Bản thử chỉ lưu trạng thái trong bộ nhớ của trang. Tải lại sẽ xóa trạng thái, trừ việc dựng lại lựa chọn từ liên kết. Tình huống giữ hàng và đổi giá thay đổi dữ liệu mô phỏng trong tab, có thể mở lại trang để thử từ đầu. Chưa xác minh trên điện thoại vật lý, giữa nhiều tab, sau khởi động lại, khi tranh món cuối với LIVE, hay với hệ thống ngoài. Không kết nối DB, Zalo, kho thật, thanh toán hay vận chuyển.
