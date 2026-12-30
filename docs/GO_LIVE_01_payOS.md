# Tiem Sua Kid · GO-LIVE-01 · Tự nhận cọc qua payOS

**Chưa nhận cọc thật và chưa sẵn sàng gửi link cho khách.** Có thể đăng nhập [quản lý tại máy](http://127.0.0.3:3032/). Giữ đơn mới ở nháp. Không phát VietQR, nhập thu thay cho payOS, tự miễn cọc hoặc yêu cầu khách chuyển lại khi chưa rõ kết quả.

## Trạng thái bàn giao

| Hạng mục | Trạng thái | Bằng chứng |
|---|---|---|
| Bản sửa đã tích hợp | Đạt | `main` và `origin/main` ở [feb096f6956f03ab7d398bdb5dadb01881b48c76](https://github.com/lengocquy12/da_banhang/commit/feb096f6956f03ab7d398bdb5dadb01881b48c76), có [UX-01 FIX-02](UX_01_FIX_02_KIEM_THU.md) trong lịch sử. Đã đối chiếu 19 tệp thay đổi và [các bài nhiều khoản](PAYOS_NHIEU_KHOAN_KIEM_THU.md). Không cần merge hoặc push lại. |
| payOS đã cấu hình | Chưa đạt | Chủ shop xác nhận chưa có kênh thu và chưa có tên miền. Chưa có tài khoản nhận đã đối chiếu, ba khóa tích hợp, chứng thư HTTPS hay mức cọc thật. |
| Webhook đã xác minh | Chưa thử trên kênh thật | Đã kiểm tra SDK ký thử, thông báo mẫu, chữ ký sai và thông báo trùng qua HTTPS cục bộ. Chưa đăng ký URL thật. |
| Đã kiểm chứng một giao dịch thật | Chưa thử | Không tạo đơn, chuyển tiền, mở tài khoản ngân hàng hoặc gọi API thanh toán thật. Chưa có kiểm chứng bằng 4G và báo có. |
| Sẵn sàng cho khách | Chưa đạt | Còn thiếu kênh, hạ tầng, kiểm kê đầu kỳ, kiểm chứng chủ kênh LIVE và nghiệm thu tiền thật. Tự in tắt đến khi thử giấy đạt. |

## Phiên bản và dữ liệu

- Windows, Node 24.24.0 có Argon2, npm 11.21.3, PostgreSQL và công cụ sao lưu 17.9, Chrome 159. Cài riêng bằng `npm.cmd ci`. Giữ bản tương thích 012 theo [cb2ea5d](https://github.com/lengocquy12/da_banhang/commit/cb2ea5dbeb3f0d9560884e9975b7d3e9b04157cf) cùng lockfile. Đây là mốc tương thích cuối trước UX, không suy đoán SHA của tiến trình cũ đã tắt. Bản 013 có 374 tệp theo Git, khớp từng byte với bản QA trước khi thêm bài thử bổ sung. Cấu hình gốc đã được sao lưu mã hóa theo tài khoản Windows ngoài Git.
- Cơ sở dữ liệu bán `da_banhang.shop_live` đúng shop, kết nối loopback bằng role ứng dụng không có quyền quản trị. Chủ shop đã xác nhận ngừng ghi. Lúc 09:54:46 ngày 30/12/2026 giờ Việt Nam, không thấy kết nối khác vào DB shop. Có một chủ đang hoạt động, chưa có SKU, đơn, giữ hàng, bill, khoản thu, vận đơn, QR, khoản cần đối chiếu hoặc bút toán mở sổ. Công tắc nhận đơn web và tự in đều tắt.
- Bản sao 012 dạng custom 134.537 byte ở hai vị trí riêng trên C và D. Đã xác minh kích thước, SHA-256, phục hồi DB trống khác tên và so toàn bộ 49 bảng trước khi cô lập phiên. Đã diễn tập 013 trên DB phục hồi. Bảng lịch sử thêm migration 13, 48 bảng cũ còn lại giữ dữ liệu, hai bảng cọc mới trống. Không nối các DB phục hồi vào máy in hoặc cổng thu.
- `printer:build` và `printer:doctor` chạy thành công. Spooler hoạt động, hai hàng đợi Microsoft, không có máy in bill phù hợp. Cần gắn đúng máy FLive, xác minh driver, cổng, khổ giấy 58 hoặc 80 mm và thử giấy khi có người tại máy. Chỉ bật tự in tại một ứng dụng sau khi kiểm tiếng Việt, hai mép và đúng một bản.
- PostgreSQL bán đang dùng `listen_addresses=*`. Kết nối của ứng dụng đi qua loopback. Các dòng host trong tệp HBA mặc định đã kiểm tra chỉ cho loopback. Cổng 5432 đang lắng nghe trên mọi địa chỉ IPv4 và IPv6. Điều này chưa chứng minh có thể truy cập từ Internet. Không sửa cấu hình chung, DNS hay tường lửa, không mở cổng. Trước khi công khai, quản trị máy cần rà cấu hình hiệu lực và giới hạn địa chỉ lắng nghe trong cửa sổ bảo trì có xét các DB khác. Xem [địa chỉ lắng nghe](https://www.postgresql.org/docs/17/runtime-config-connection.html) và [quy tắc truy cập PostgreSQL](https://www.postgresql.org/docs/17/auth-pg-hba-conf.html).
- Lúc 10:06:48 ngày 30/12/2026 giờ Việt Nam, sau khi kiểm lại SHA, kết quả QA, hai bản sao, trạng thái ngừng ghi và kết quả diễn tập, chạy `npm.cmd run db:setup -- --live` và `npm.cmd run db:check -- --live`. Cả hai trả mã 0. Đã đối chiếu đủ 48 bảng cũ ngoài lịch sử migration. Hai bảng mới `deposit_policies` và `order_deposits` trống. Không thêm chủ shop, đổi mật khẩu, mở sổ hay ghi số đầu kỳ.
- Sao lưu 013 lúc 10:06:57 bằng `shop:backup -- --live`. Cả hai bản C và D cùng 142.248 byte, khớp SHA-256. Dùng đúng dump và manifest với `shop:restore -- --live --file … --to …` trên DB mới. Lúc 10:07:00 khớp 51/51 bảng, nguồn không đổi. Giữ riêng hai DB phục hồi của dự án, vô hiệu hóa phiên đăng nhập trong bản phục hồi. Các tệp trên hai ổ của máy chưa thay thế bản sao ngoài máy.
- `shop:doctor -- --live` xác nhận đúng shop, quyền, tài khoản chủ và sao lưu đã phục hồi. Một tiến trình `shop:start` phục vụ [quản lý tại máy](http://127.0.0.3:3032/) trên loopback. Trang chính trả 200, phiên ẩn danh báo `practice=false` và `acceptance=false`. Cổng khách nội bộ 3033 trả 503 cho trang và danh mục, 404 cho API phiên quản lý. Kiểm tra lại sau khởi động không có đơn, QR, quỹ phát sinh hoặc lệnh in. Không dùng mật khẩu chủ shop để đăng nhập.
- Để mở lại, chạy `Mo-Quan-Ly.cmd` trong `%LOCALAPPDATA%\GocShop\Releases\GO-LIVE-01-feb096f`. Bộ khởi chạy này chỉ dành cho quản lý nội bộ, dùng Node 24 và cấu hình tại máy, không truyền quyền quản trị vào ứng dụng. Nếu 3032 đã có tiến trình thì không khởi chạy bản thứ hai. Giữ nguyên `.env` gốc. Các cờ `SHOP_WEB_ENABLED`, `PAYOS_ENABLED`, `PAYOS_RECONCILE` đều bằng 0, không có chính sách cọc thủ công. Chưa cấp link, chưa đăng ký webhook, chưa mở proxy, chưa kết nối TikTok LIVE. Giữ nháp kể cả khi màn hình chẩn đoán chung gợi ý phương thức khác.

## Kiểm thử tách biệt

Đã fetch lại và xác minh `main`, `origin/main`, `ls-remote` và bản cài khớp nhau. QA dùng bản sạch theo SHA đã nêu, cụm PostgreSQL 17 độc lập trên loopback 55492 và đích bán giả. Chạy tuần tự với dữ liệu mẫu, SDK payOS thực cùng thông điệp ký thử và máy in mô phỏng. Đã dừng riêng cụm thử sau khi hoàn tất.

| Phép thử | Kết quả cuối |
|---|---|
| `db:setup` và `db:check` chỉ định test, practice, acceptance | Cả ba schema 013, đúng role QA |
| `npm.cmd test` | 417/417, trong đó 18/18 ca nhiều khoản |
| `npm.cmd run test:pg` | 336/336, trong đó 18/18 ca nhiều khoản |
| `node --test tests/phase4/ux-fix02.clock.js` | 4/4 trên mỗi hệ, chờ quá hạn thật hơn một phút |
| `npm.cmd run test:trial` | 1/1, khởi động lại vẫn đúng một bill và một phân bổ |
| `npm.cmd run test:recovery` | 1/1, 51 bảng, 4 đơn và 2 phân bổ của QA |
| Bài bổ sung HTTPS, khóa đặt hàng web và cọc riêng | 1/1 trên mỗi hệ với Chrome 375 px và 1366 px |

Các lệnh cuối đều trả mã 0, không có ca lỗi, hủy hoặc bỏ qua. Lượt PostgreSQL đầu dùng trùng tên nhật ký của máy chủ nên đã chạy lại đầy đủ từ `test:pg` với tệp riêng. Bài HTTPS bổ sung ban đầu thiếu trường `desc` của thông báo giả. Đã sửa dữ liệu mô phỏng, giữ nguyên kỳ vọng và mã ứng dụng. Bài bổ sung nằm trong thư mục QA trên máy tại `.runtime/go-live-01-feb096f/qa/tests/web/go-live-01.extra.mjs`.

| Tình huống trên dữ liệu giả | Kết quả |
|---|---|
| Zalo hai SKU, tổng 240.000đ, xác nhận đồng thời rồi thử lại | Một đơn, mỗi SKU giữ đúng một chiếc, một yêu cầu 50.000đ, một bill. Số thu ban đầu bằng 0. |
| Hai cửa sổ khách, tải lại, webhook gửi trùng | Một biên nhận, quỹ tăng 50.000đ, COD 190.000đ. Trang khách tự cập nhật và ẩn QR. Không in thêm. |
| Nhập tay 35.000đ, cọc chuẩn 50.000đ, mất kết nối rồi khôi phục | Chỉ yêu cầu 35.000đ. Đóng các tab khách, chạy tác vụ đồng bộ với cùng yêu cầu. Khi kết nối lại ghi một lần, COD 0đ. Webhook đến sau không cộng lại. |
| Hai giao dịch 20.000đ và 30.000đ | Hai khoản riêng trong **Cần đối chiếu**. Thử đảo thứ tự, hai tab, ghi nhận một phần từ trước và qua hạn. Khi khớp đủ mới có hai biên nhận, tổng 50.000đ, COD 190.000đ. Đơn web chỉ in một lần. |
| Chữ ký sai, thông báo mẫu, URL thành công | Không ghi tiền, không thêm bill. Sai mã, sai liên kết, dư, thiếu, muộn hoặc mâu thuẫn cần xử lý riêng. |
| Khách trả thêm 30.000đ hoặc 190.000đ sau hạn cũ khi đã đủ cọc và còn giữ hàng | COD lần lượt còn 160.000đ hoặc 0đ. Vận đơn chưa sửa bị chặn giao, không tự in lần hai. |
| HTTPS tạm tại máy, có trang cọc, tắt nhận đơn web | Thử `--check`, catalog đóng, gửi đơn bị chặn 409, mã truy cập sai bị chặn 404, không trả thông tin liên hệ. Đường quản lý và Socket.IO không đi qua proxy. Không có kiểm tra Internet hoặc điện thoại 4G thật. |

## Điều kiện mở thanh toán

1. **Tạo kênh thu.** Chủ shop đăng nhập [my.payos.vn](https://my.payos.vn/), xác thực tổ chức của shop theo loại tài khoản, liên kết tài khoản ngân hàng nhận tiền. Chọn **Kênh thanh toán → Tạo kênh thanh toán**, đặt tên Tiem Sua Kid, thêm logo và chọn ngân hàng chính theo [hướng dẫn của payOS](https://payos.vn/docs/huong-dan-su-dung/kenh-thu/tao-kenh-thanh-toan/). Kiểm tra ngân hàng và chủ tài khoản. Giữ ba khóa trên máy chủ, không gửi qua chat, ảnh chụp hoặc Git.
2. **Điền tại máy.** Mở thư mục `%LOCALAPPDATA%\GocShop\Releases\GO-LIVE-01-feb096f`. Đọc `Huong-dan.txt` tại đây. Mẫu đã chừa trống tên miền và hai đường dẫn chứng thư, khóa TLS để điền sau. Trong `Kenh-thu.env`, điền tên quỹ, số tài khoản dạng chuỗi giữ số 0 đầu, ba khóa và ID số TikTok đã kiểm chứng. `PAYOS_CHANNEL` là `tiemnhasuaday`. Trong `HTTPS.env`, điền tên miền HTTPS gốc duy nhất và hai đường dẫn PEM ngoài Git. Proxy chỉ nhận cấu hình HTTPS. Không chép khóa payOS hoặc biến PostgreSQL vào đó. Hai tệp là bản chuẩn bị riêng, không tự ghi đè cấu hình đang bán.
3. **Kiểm tra HTTPS.** Chạy `Kiem-tra-payOS.cmd`. Đã thử ở trạng thái chưa điền. Lệnh dừng và báo tên chín trường còn thiếu, không hiển thị giá trị. Công cụ chỉ xác minh thông tin bắt buộc và thử nạp chứng thư tại máy bằng `node deploy/guest-https.js --check`. Mẫu dùng proxy cùng máy, `SHOP_TRUSTED_PROXY=127.0.0.1`, `SHOP_PORT=3033`, `SHOP_PAYMENT_ROUTES=1`, `SHOP_TLS_BIND=127.0.0.1`. Địa chỉ bind này dành cho kiểm tra nội bộ. Khi đã được phép, xác minh IP, đường mạng và chứng thư cho tên miền thật theo [hướng dẫn HTTPS](GD4_WEB.md). Chỉ cho phép tài nguyên khách cần thiết, đọc catalog đóng, `POST /shop/api/payment`, `POST /payos/webhook` và `GET /payos/return/:token`. Phần `#pay=…` của link nằm ở trình duyệt. Không công khai quản lý, Socket.IO, 3032, 3033 hoặc 5432.
4. **Nhận thử trước khi cấp.** Bước này cần triển khai cấu hình mới cho tiến trình shop và proxy sau khi kiểm tra hạ tầng. Bản khởi chạy quản lý nội bộ ở trên chủ động từ chối bật thu tiền. Đừng chạy song song hai phiên quản lý. Dùng cùng gốc HTTPS cho `SHOP_PUBLIC_URL` và `PAYOS_PUBLIC_URL`. Tắt nhận đơn tại **Cài đặt → Cửa hàng**, kiểm kê mã cũ, chỉ nhận và tra với `PAYOS_ENABLED=0`, `PAYOS_RECONCILE=1`. Nạp lại đúng một tiến trình. Chủ shop kiểm tra URL cũ trước khi đăng ký đường dẫn `/payos/webhook`. Xác minh [thông báo mẫu có chữ ký](https://payos.vn/docs/du-lieu-tra-ve/webhook/) nhận 2xx và không sinh tiền, đơn hoặc bill. [API xác nhận webhook](https://payos.vn/docs/api/) không chứng minh đã thu tiền.
5. **Kiểm kê trước khi thử đơn.** Đếm tồn, vốn và giá vốn từng SKU, kiểm tiền mặt, ngân hàng, hàng đang giao, tiền ứng, cọc, COD, nợ, vốn góp và tiền rút theo thực tế. Xem trước rồi chủ shop xác nhận mở kho và sổ một lần. Không tự cộng lại vốn lịch sử.
6. **Thử một giao dịch do chủ shop quyết định.** Chỉ sau khi đạt các bước trước, đặt `SHOP_WEB_ENABLED=1`, `PAYOS_ENABLED=1`, `PAYOS_RECONCILE=1`, kiểm tra lại cửa hàng vẫn đóng nhận đơn. Khởi động lại theo cấu hình được duyệt. Chủ shop đặt mức cọc thật, xác minh tài khoản tại **Cài đặt → Cọc và thanh toán → payOS · Tự đối chiếu**, bật **Tự động tạo yêu cầu cọc cho đơn mới** và lưu. Tải lại, sao lưu và thử phục hồi sau thay đổi. Dùng một đơn đã được đồng ý, mở link riêng bằng 4G. Kiểm tra đúng người nhận, đúng cọc, không truy cập đơn khác, không đặt được đơn web mới. Chủ shop thực hiện và đối chiếu với ngân hàng. Phải tự có đúng một biên nhận, một lần tăng quỹ, đúng COD, một lần giữ kho, không in trùng, khách thấy trạng thái mới và QR biến mất.
7. **Theo dõi bán đầu kỳ.** Khi giao dịch thật đã đạt, theo dõi 5–10 đơn đầu. Ví dụ thu cọc 50.000đ, hãng thu 190.000đ trừ phí 20.000đ thì nhận thêm 170.000đ, tổng tiền về 220.000đ. Khi COD thay đổi, cập nhật cả vận đơn ở hãng lẫn đơn trên hệ thống trước khi giao, kể cả khi bên vận chuyển không cần thu tiền nữa. Không ghi doanh thu hai lần hoặc coi toàn bộ tiền về là lãi.

### Khi có sự cố

Khi đã bật tiếp nhận payOS, máy chủ tra lúc khởi động và theo chu kỳ 60 giây, có thời gian chờ tăng dần, tối đa bảy lượt cho yêu cầu chưa rõ. Máy, PostgreSQL, mạng và proxy phải hoạt động. Chưa rõ tiền thì giữ mã, dừng giao, tra cùng yêu cầu. Không đổi sang mã khác. Khi cần ngừng cấp mới, giữ kênh, tài khoản, URL và webhook, đặt `PAYOS_ENABLED=0`, `PAYOS_RECONCILE=1` rồi khởi động lại có kiểm soát. Nếu phải quay lại, dừng ghi, sao lưu hiện trạng, thử bản cũ trên bản sao tương thích độc lập. Không hạ phiên bản hoặc phục hồi đè DB bán.

### Năm thao tác tại quầy khi đã nghiệm thu thật

1. Mở quản lý, kiểm tra đúng shop và trạng thái kết nối.
2. Rà hàng, địa chỉ rồi bấm **Xác nhận đơn** một lần.
3. **Sao chép tin cọc** và tự gửi riêng cho đúng khách.
4. Xem **Cần đối chiếu**. Chỉ soạn khi đủ hàng, đủ cọc, hết cảnh báo và khớp COD với hãng.
5. **Tài chính → Chốt ngày**, kiểm quỹ, đơn dở, COD, phí và sao lưu.
