# Cửa hàng trên điện thoại

## Chủ shop dùng thử

1. Mở **Cửa hàng** trong bản quản lý. Trên bản nghiệm thu cô lập, cửa hàng ở [localhost cổng 3023](http://localhost:3023/shop/). Cổng này tách khỏi quản lý ở [127.0.0.2 cổng 3022](http://127.0.0.2:3022/). Kiểm tra nhãn dữ liệu giả trước khi dùng. Khi dùng hai địa chỉ này, cả hai trang chỉ mở được tại máy.
2. Tại **Cấu hình cửa hàng**, kiểm tra tên shop và bốn nội dung trong **Liên hệ và chính sách bán hàng**. Chủ shop tự nhập thông tin liên hệ, giao hàng, đổi trả và cách dùng thông tin khách. Khi chuyển sang bán qua HTTPS mà còn thiếu một nội dung, trang khách tạm dừng nhận đơn mới.
3. Chọn mẫu từ danh mục chung. Nhập ảnh JPG, PNG hoặc WebP tối đa 24 MB. Trình duyệt thu nhỏ, mã hóa lại và báo kích thước. Bấm ảnh để xem trước khi lưu. Ảnh cùng mô tả, bảng size và giá theo SKU lưu trong PostgreSQL. Tồn khả dụng lấy từ kho sau khi trừ phần đang giữ. Để trống giá web để dùng giá danh mục. Chọn từng màu và size được đăng, bật **Nhận đơn trên web** rồi bấm **Lưu cài đặt**. Mỗi lần lưu thay đổi một mẫu. Bản bán chỉ hiển thị ảnh shop đã nhập hoặc báo chưa có ảnh.
4. Mở **Xem cửa hàng**, chọn màu, size, thêm hai sản phẩm, nhập liên hệ giả và gửi. Yêu cầu mới chờ shop kiểm tra. Khi shop chốt mới giữ kho và xếp lệnh in theo cài đặt. Nếu tồn hoặc giá đổi, sửa dòng được báo trong giỏ. Mất phản hồi thì giữ tab, nối lại mạng rồi bấm **Gửi lại cùng yêu cầu**. Nếu đã đóng tab khi chưa rõ kết quả, hỏi shop trước khi đặt lại.
5. Khách lưu **Liên kết tra cứu riêng**. Chủ shop có thể cấp QR sau khi xác nhận đơn và giữ hàng. Lúc đó khách mở liên kết tra đơn hoặc liên kết thanh toán riêng, kiểm tra số tiền và hạn theo giờ Việt Nam. Bản nghiệm thu chỉ có QR mô phỏng. Bản thật có nút mở payOS trên điện thoại nếu yêu cầu còn hiệu lực. Khi đã chuyển mà chưa được báo nhận, liên hệ shop để đối chiếu trước khi chuyển tiếp.
6. **Tạo đơn Zalo** vẫn dùng được khi tạm dừng web. Có thể nhập trực tiếp hoặc sao chép giỏ cho khách tự đặt. Chọn một cách cho mỗi đơn để tránh tạo hai yêu cầu khác nhau. Link giỏ chỉ mang SKU và số lượng. Không gửi link thanh toán hoặc tra đơn lên nhóm công khai. Bất kỳ người nào giữ link riêng đều có thể xem trạng thái tương ứng.

## Khi chưa có tên miền

Chạy bộ kiểm tra bằng Node 24, Chrome hoặc Edge và PowerShell 7 hoặc OpenSSL. Lệnh này dùng dữ liệu giả trong RAM, cổng ngẫu nhiên trên loopback và chứng thư chỉ phục vụ bài thử. Không cài chứng thư lên máy, không gọi payOS, không thay đổi DNS.

```powershell
node --test tests/web/edge.test.js
```

Bài thử mô phỏng tên miền `shop.example.test` trong trình duyệt, kiểm tra HTTPS cục bộ, đường tra đơn, callback, chặn truy cập quản lý và phân giới hạn theo IP. Đây chưa phải kiểm chứng bằng mạng 4G.

## Cấu hình khi đã được cấp quyền công khai

Chỉ làm phần này sau khi chủ shop duyệt. Cần tên miền HTTPS của khách riêng, chứng thư đúng tên miền, máy và đường truyền đã được phép dùng. Giữ ứng dụng trên loopback và để **một** máy chủ chuyển tiếp HTTPS ở cùng máy. Ví dụ dưới đây dùng [bộ chuyển tiếp Node](../deploy/guest-https.js) trong repo. Có thể dùng bộ chuyển tiếp sẵn có nếu đáp ứng cùng hợp đồng ở dưới.

1. Lưu bản cấu hình cũ ngoài repo, giới hạn quyền đọc cho người quản lý máy. Trong cấu hình ứng dụng bán, đặt `SHOP_WEB_ENABLED=1`, `SHOP_PORT=3033` hoặc cổng khách nội bộ đã chọn, `SHOP_PUBLIC_URL=https://shop.example.com` thay bằng tên miền được cấp và `SHOP_TRUSTED_PROXY=127.0.0.1`. Địa chỉ gốc không có đường dẫn, tài khoản hay chuỗi truy vấn. Nếu dùng payOS, `PAYOS_PUBLIC_URL` phải cùng địa chỉ gốc. Chạy `npm.cmd run shop:doctor` trước khi khởi động bán. Nghiệm thu dùng biến riêng `TRIAL_PUBLIC_URL`, `TRIAL_TRUSTED_PROXY`, `TRIAL_WEB_ENABLED` và cổng khách mặc định 3023. Không công khai bản nghiệm thu.
2. Sao chép [mẫu cấu hình riêng của bộ chuyển tiếp](../deploy/guest.env.example) ra ngoài repo, ví dụ `D:\shop-private\guest.env`. Điền `SHOP_PUBLIC_URL`, `SHOP_TRUSTED_PROXY` và `SHOP_PORT` trùng tiến trình ứng dụng. Điền đường dẫn tệp PEM chứa chuỗi chứng thư vào `SHOP_TLS_CERT` và đường dẫn khóa riêng vào `SHOP_TLS_KEY`. Chỉ cho tiến trình này đọc tệp TLS. Giữ `SHOP_TLS_BIND=127.0.0.1` để kiểm tra tại máy. Đừng chép biến quản trị, PostgreSQL hoặc khóa payOS sang tệp này. Mặc định `SHOP_PAYMENT_ROUTES=0`. Chỉ đặt 1 khi cần định tuyến callback đã được duyệt, kể cả lúc dừng cấp QR mới mà còn giao dịch treo.
3. Dùng cửa sổ PowerShell riêng tại gốc dự án. Câu lệnh đầu kiểm tra cặp khóa, tên miền và thời hạn chứng thư, chưa chạy cổng. Lệnh thứ hai chạy HTTPS tại địa chỉ bind, dùng cổng ghi trên URL hoặc 443. Cần mở ứng dụng bán đúng cấu hình trước khi thử trang khách. Nếu cổng đã có dịch vụ, dùng dịch vụ đã được cấp quyền hoặc chọn cổng khác, giữ nguyên tiến trình có sẵn.

```powershell
node --env-file="D:\shop-private\guest.env" deploy/guest-https.js --check
if ($LASTEXITCODE -ne 0) { throw 'Kiểm tra lại cấu hình HTTPS' }
node --env-file="D:\shop-private\guest.env" deploy/guest-https.js
```

4. Kiểm tra trên máy bằng tên thật thay cho tên ví dụ. Với chứng thư hợp lệ và cấu hình cổng 443, trang khách phải trả 200 và đường quản lý phải trả 404. Không bỏ kiểm tra chứng thư.

```powershell
curl.exe --resolve shop.example.com:443:127.0.0.1 -sS -o NUL -w "%{http_code}" https://shop.example.com/shop/
curl.exe --resolve shop.example.com:443:127.0.0.1 -sS -o NUL -w "%{http_code}" https://shop.example.com/desk/
```

5. Chỉ sau khi duyệt đường mạng, cấu hình `SHOP_TLS_BIND` thành IP đã được cấp cho máy chủ HTTPS và kiểm tra lại. Chỉ cho phép HTTPS khách từ ngoài. Giữ cổng nội bộ 3032, 3033, Socket.IO, PostgreSQL, máy in và quản lý đóng với Internet. Tắt Wi-Fi điện thoại, mở địa chỉ khách bằng 4G, đối chiếu tên miền và chứng thư, xem giỏ, thử đơn được phép và liên kết tra cứu trên chính điện thoại. Kiểm tra máy quản lý nhận đúng một yêu cầu. Nếu triển khai thanh toán, làm riêng từng bước đã duyệt trong [hướng dẫn payOS](../lib/pay/README.md).

### Hợp đồng định tuyến

- Bộ chuyển tiếp chỉ nhận đúng Host và tên miền TLS. Xóa thông tin xác thực và tiêu đề chuyển tiếp do khách gửi. Ghi đè `Host` và `X-Forwarded-Host` bằng tên khách kèm cổng nếu có, `X-Forwarded-Proto` bằng `https`, `X-Forwarded-For` bằng **một** IP kết nối thật. Giữ `Origin` và `Sec-Fetch-Site`. Không tin chuỗi proxy ngoài cấu hình. Xem [Express khi đặt sau proxy](https://expressjs.com/en/guide/behind-proxies/).
- Chỉ mở GET cho `/shop`, `/shop/`, `/shop/api/catalog` và các tệp `index.html`, `app.js`, `api.js`, `guest.js`, `style.css`, `cloud.svg`, `sky.svg` dưới `/shop/`. Hình minh họa `art.js` chỉ phục vụ ở môi trường thử. POST cùng nguồn, dạng JSON, chỉ cho `/shop/api/cart`, `/shop/api/order`, `/shop/api/status` và `/shop/api/payment`. Mỗi IP tối đa 240 lượt API và 30 lần gửi đơn trong một phút. Bản bán không nhận `trial`.
- Khi được phép mới chuyển POST `/payos/webhook` và GET `/payos/return/:token`. Không chuyển chuỗi truy vấn vào trang quay lại. Trạng thái phải lấy từ máy chủ. Từ chối các đường còn lại. Không bật log URL, nội dung yêu cầu, cookie, QR, token hoặc mã thanh toán. Không gắn dịch vụ theo dõi vào trang tra cứu. Tham khảo [quản lý phiên của OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html).

## Tạm dừng và hoàn tác

Khi máy ngủ, tắt hoặc mất mạng, khách không đặt được và thông báo thanh toán có thể đến trễ. Mở lại ứng dụng, kiểm tra **Vận hành**, làm mới danh sách đơn, mở **Thanh toán → Cần đối chiếu** và tra trạng thái với nhà cung cấp. Kiểm tra giao dịch đã về và hàng đợi in trước khi tạo lại bất kỳ chứng từ nào.

- Muốn dừng nhận đơn mới, bỏ chọn **Nhận đơn trên web** rồi lưu. Vẫn tra được đơn cũ. Đặt `SHOP_WEB_ENABLED=0` rồi khởi động lại ứng dụng nếu cần dừng cả trang khách. Duy trì callback cần thiết cho các giao dịch còn treo.
- Khi đã đối chiếu hết giao dịch và được phép tắt HTTPS, bấm Ctrl+C trong đúng cửa sổ chạy bộ chuyển tiếp. Khôi phục cấu hình cũ của ứng dụng. Để trống cả `SHOP_PUBLIC_URL` và `SHOP_TRUSTED_PROXY` nếu quay về loopback. Kiểm tra lại địa chỉ khách và hàng đợi trước khi bán tiếp. Không phục hồi đè database để hoàn tác thay đổi định tuyến.
