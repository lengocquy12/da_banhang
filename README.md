# Tiem Sua Kid · Bán hàng đa kênh và quản lý vốn

## Hướng dẫn sử dụng cho shop

[Sổ tay 15 trang có mục lục và ảnh minh họa](docs/HUONG_DAN_TIEM_SUA_KID.pdf) · [Bản HTML cho điện thoại và máy tính](docs/HUONG_DAN_TIEM_SUA_KID.html)

Chủ shop mở **Cửa hàng** ngay dưới **Sản phẩm** để chỉnh nội dung hiển thị trên web. Nút **Xem cửa hàng** mở trang khách. Trong **Tài chính**, chọn **Đối soát COD** hoặc **Cần đối chiếu** ngay trên thanh tab. Bấm **Tổng quan** trên cùng thanh để xem lại số liệu chung. Nếu chưa mở sổ, mỗi tab giải thích việc cần chuẩn bị. Chuyển tab không tự chốt kiểm kê hoặc ghi tiền.

## Cho khách xem sản phẩm trước khi nhận đơn

[Hướng dẫn đăng mẫu đầu tiên](docs/DANG_SAN_PHAM_DAU_TIEN.md) có ví dụ tạo nhiều size, chọn ảnh và kiểm tra sản phẩm trên trang khách.

Khi website ở chế độ **Chỉ xem sản phẩm**, khách xem giá, lọc size, thích mẫu và chọn đồ vào giỏ. Giỏ không giữ hàng, không hỏi địa chỉ và không tạo đơn hay yêu cầu thanh toán. Nếu chưa có sản phẩm, trang hiện mẹo chọn đồ cho bé.

Chủ shop vào **Sản phẩm → Thêm sản phẩm**, chọn ảnh, nhập tên, giá bán, giá vốn mỗi món và số lượng từng màu, size. Tích **Đăng lên web** rồi bấm **Lưu và đăng web**. Mã hàng được tạo tự động. Bỏ chọn để lưu nội bộ. Nếu cần sửa ảnh, mô tả, nhóm hàng, bảng size hoặc ẩn một số màu, vào **Cửa hàng → Chọn mẫu để cập nhật**.

Số lượng là hàng tốt thực tế tại shop. Với kho hoàn toàn mới, lần lưu đầu tiên bắt đầu quản lý tồn. Nếu kho chưa chốt và đã có hàng, đơn cần đối chiếu hoặc nháp kiểm kê, số lượng được thêm vào nháp đầu kỳ để chủ shop kiểm tra. Với kho đang hoạt động, hệ thống ghi lần đếm đầu cho từng mã mới. Thao tác này không tạo phiếu chi hay công nợ. Dùng **Nhập hàng** khi nhận thêm một lô hàng.

Trên VPS, chế độ này dùng `SHOP_WEB_ENABLED=1`, `SHOP_CATALOG_ONLY=1`, `PAYOS_ENABLED=0` và `PAYOS_RECONCILE=0`. [Cấu hình Caddy dành cho trang chỉ xem](deploy/catalog-only.Caddyfile) chỉ chuyển các tệp giao diện, danh mục và yêu cầu kiểm tra giỏ đến cổng khách. Khi muốn nhận đơn, cần kiểm tra chính sách, tồn kho, luồng thu tiền và cấu hình HTTPS trước khi chuyển chế độ.

## UX-01 · Bản nghiệm thu tại máy

**Tra cọc payOS** · Khi cùng một mã có nhiều giao dịch, chủ shop đối chiếu từng khoản với sao kê ngay tại đơn. Giao dịch đã ghi tay có thể nối lại biên nhận. Không nhập thêm khoản tổng. [Hướng dẫn nhận tiền](docs/GD4_TIEN.md#nhận-tiền) · [Kiểm thử nhiều giao dịch](docs/PAYOS_NHIEU_KHOAN_KIEM_THU.md)

Bấm đúp [Thu-Goc-Shop.cmd](Thu-Goc-Shop.cmd) trong thư mục UX-01 đã chuẩn bị. Có thể chạy `npm.cmd run shop:trial` với PostgreSQL thử đang bật. Mở [Quản lý](http://127.0.0.2:3122/) và [Cửa hàng](http://localhost:3123/shop/). Đây là hai cổng riêng của máy nghiệm thu UX-01. Máy mới xem địa chỉ in ra lúc khởi động. Kiểm tra nhãn **Nghiệm thu · Dữ liệu giả**. Tài khoản thử `chushop` có mật khẩu ngẫu nhiên trong tệp riêng `.runtime/gd4/dang-nhap-thu.txt`. Sau khi đổi mật khẩu ở **Cài đặt → Tài khoản**, bỏ tệp tạm. Không chuyển tiền hay gửi liên kết cho khách.

[Hướng dẫn bán hàng một trang](docs/UX_01_BAN_HANG_NHANH.md) · [Bản PDF A4](docs/UX_01_BAN_HANG_NHANH.pdf) · [Thử hai đơn trong 5 phút](docs/UX_01_KIEM_THU.md) · [FIX-02 · Cọc, báo có và COD sau hạn](docs/UX_01_FIX_02_KIEM_THU.md) · [FIX-01](docs/UX_01_FIX_01_KIEM_THU.md) · [Quy tắc cọc](lib/pay/README.md)

Từ migration [013](migrations/013_deposits.sql), chính sách cọc áp dụng khi giữ hàng. **Cài đặt → Cọc và thanh toán** dành cho chủ shop. Bản nghiệm thu khởi tạo 50.000đ mô phỏng. Máy bán cần cấu hình riêng trước khi chốt. Giữ chứng từ cũ theo chính sách cũ. Tự in khi chốt đơn chat hoặc khi web đủ cọc và hết vướng đối chiếu. Đối soát phí và tiền về theo đợt.

Trên nhánh `ux/UX-01` có FIX-01, chủ shop ghi đúng số tiền trên từng báo có. Nếu đã đủ cọc và khách còn chuyển thêm trước giao, vào **Đơn hàng → Khác → Ghi khoản khách chuyển thêm**. Nếu hết hạn khi mới nhận một phần, mở **Cần đối chiếu → Tiếp tục đơn**. Hãng chỉ thu số còn nợ. Khách vẫn chỉ thấy QR cho phần thiếu của mức cọc.

[Thử đơn, cài đặt, sao lưu và quay lại phiên bản cũ](docs/GD4_VAN_HANH.md) · [Đơn và bill](docs/GD4_DON_IN.md) · [Website và HTTPS](docs/GD4_WEB.md) · [Thanh toán và chốt ngày](docs/GD4_TIEN.md) · [Kết quả và ảnh](docs/KIEM_THU_GIAI_DOAN_4.md) · [ROADMAP](docs/ROADMAP_Shop_Tre_Em.md)

| Môi trường | Lệnh chạy | Nơi lưu và giới hạn |
|---|---|---|
| Nghiệm thu cô lập | `npm.cmd run shop:trial` | `PGACCEPTDATABASE.shop_acceptance`, đăng nhập, giao dịch giả, hai địa chỉ trên máy |
| Thực hành | `npm.cmd run practice:shop` | `PGTESTDATABASE.shop_practice`, mã thiết bị và nhiều shop mẫu. Đặt cổng 3024 và 3025 nếu muốn chạy cạnh bản cũ |
| Hồi quy | `npm.cmd run test:pg` | `PGTESTDATABASE.shop_tests`, bộ kiểm thử ghi dữ liệu giả |
| Bán hàng khi được phép | `npm.cmd run shop:start` hoặc [Mo-Goc-Shop.cmd](Mo-Goc-Shop.cmd) | `PGDATABASE.shop_live`, mặc định quản lý trên `127.0.0.3:3032`, cổng khách 3033. Tắt web và payOS mặc định |

**Cài bản thử trên máy mới** — Cần Node 24 có Argon2 (đã thử 24.24.0), PostgreSQL 17, Chrome hoặc Edge. Nếu dùng Node kèm máy, chạy `$env:Path="$PWD\.runtime\node-v24.24.0-win-x64;$env:Path"`. Chạy `npm.cmd ci` trên bản mới tải và đối chiếu [mẫu .env trống](deploy/shop.env.example). Không đưa bí mật vào Git. Dùng PowerShell ở thư mục gốc. Luôn chỉ rõ đích thử vì lệnh DB không tham số có cả đích bán.

```powershell
$env:PGTESTDATABASE = 'da_banhang_phase4_test'
$env:PGACCEPTDATABASE = 'da_banhang_phase4_acceptance'
$env:PRACTICE_PORT = '3022'
$env:SHOP_PORT = '3023'
npm.cmd run db:setup -- --test --practice --acceptance
if ($LASTEXITCODE -ne 0) { throw 'Dừng khởi tạo' }
npm.cmd run db:check -- --test --practice --acceptance
if ($LASTEXITCODE -ne 0) { throw 'Kiểm tra lại đích thử, phiên bản và quyền' }
npm.cmd run shop:trial
```

Trong cửa sổ riêng sau lần chạy đầu, dùng `npm.cmd run shop:doctor -- --acceptance` để chẩn đoán. Kiểm thử bằng `npm.cmd test`, `npm.cmd run test:pg` và hai lệnh QA độc lập [theo hướng dẫn](docs/KIEM_THU_GIAI_DOAN_4.md). Khi muốn chạy thực hành song song, đặt biến cổng riêng trong cửa sổ đó và giữ `PGTESTDATABASE=da_banhang_phase4_test`.

**Trước khi dùng thật** — Đọc [quy trình chuyển phiên bản](docs/GD4_VAN_HANH.md). Nâng từ 012 lên 013 chỉ sau khi đã duyệt và thử phục hồi. Khi chưa có tài khoản, tạo chủ tại máy bằng `npm.cmd run shop:owner -- --live`, nhập mật khẩu ẩn. Chạy `npm.cmd run shop:doctor -- --live`. Kiểm kê, sao lưu, phục hồi và đối chiếu trước khi mở bán. Không mở cổng quản lý, PostgreSQL, Socket.IO hoặc máy in ra Internet. Nếu có `SHOP_TIKTOK_ID`, lệnh cũ `npm.cmd start` cũng yêu cầu đăng nhập quản lý tại `127.0.0.3` với `PORT` mặc định 3000. Khi không cấu hình kênh, cổng cũ chỉ để xem LIVE.

Các mục dưới ghi cách chạy của các mốc trước. Giữ nguyên phiên cũ ở 3012/3013. Không chạy lệnh nâng DB bên dưới trên phiên đang hoạt động.

## Giai đoạn 3 · Bản thực hành chung

Mở [Tổng quan trên 3012](http://127.0.0.1:3012/?phien=1798010252214354#report) và [Cửa hàng trên 3013](http://127.0.0.1:3013/shop/?trial=1798010252214354). Hai tab đọc cùng shop thực hành. Dữ liệu được lưu trong PostgreSQL local `da_banhang_phase3_test.shop_practice`. Đăng nhập quản lý chỉ có hiệu lực trên cổng quản lý. Chỉ dùng tên, địa chỉ và giao dịch giả.

1. **Xem vốn.** Shop mẫu có 4.000.000đ tiền mặt, 5.880.000đ hàng và 240.000đ hãng chưa chuyển. Bấm một chỉ tiêu để xem các chứng từ. Tại **Tài chính → Đối soát COD**, chọn DH000002, nhập gốc 240.000đ, phí 20.000đ và thực nhận 220.000đ. Đối chiếu trước khi ghi. Về **Tổng quan** kiểm tra lãi còn 100.000đ.
2. **Thử bán.** Tại cửa hàng, chọn màu, size và đặt bằng liên hệ giả. Quay lại **Đơn hàng → Làm mới → Website**. Yêu cầu đang chờ, chưa giữ kho. Mở đơn, bấm **Kiểm tra và xác nhận**, kiểm tra số lượng rồi chốt. Có thể thử với nháp Zalo DH000003 hoặc vào **TikTok LIVE** để chốt từ bình luận mẫu. Xem lịch sử in, ghi cọc, tạo vận đơn, soạn và giao. Nút **Quản lý shop** đưa về bàn quản lý.
3. **Thử lại độc lập.** Mở [kết quả sáu bước](http://127.0.0.1:3012/?phien=1798010251774200#demo) hoặc bấm **Thực hành → Thử một vòng vốn 10 triệu**. Đi lần lượt sáu bước và so hai dòng số ở mỗi ô. **Tạo shop mẫu đa kênh** tạo lại 8 mẫu và hai đơn thử. **Tạo shop trống** dành cho kiểm kê, tạo danh mục và nhập số tự chọn. Mỗi lần tạo có đường dẫn riêng, không xóa lần trước.
4. **Mở sổ riêng.** Kiểm kê kho theo SKU trước. Vào **Tài chính → Kiểm kê đầu kỳ**, xác nhận số thật sự đã đếm trong bài, tiền ứng trước, COD, nợ và lịch sử góp rút. Lưu nháp, xem trước rồi chốt một lần. Mốc vốn gốc không tự cộng vào tiền mặt. Khai báo năm quỹ và tỷ lệ trong **Quỹ** nếu cần hạn mức nhập và rút.

### Chạy lại trên Windows

Dùng Node 24, PostgreSQL local và thông tin kết nối dự án trong `.env`. Trong PowerShell ở gốc dự án, nếu máy dùng runtime kèm theo thì thêm `$env:Path="$PWD\.runtime\node-v24.24.0-win-x64;$env:Path"`. Cài phụ thuộc bằng `npm.cmd ci` trên bản mới tải. Chỉ khởi tạo hai schema thử. Dừng nếu lệnh bất kỳ báo lỗi.

```powershell
node --version
$env:PGTESTDATABASE = 'da_banhang_phase3_test'
$env:PRACTICE_PORT = '3012'
$env:SHOP_PORT = '3013'
npm.cmd run db:setup -- --test --practice
if ($LASTEXITCODE -ne 0) { throw 'Dừng khởi tạo DB thử' }
npm.cmd run db:check -- --test --practice
if ($LASTEXITCODE -ne 0) { throw 'Kiểm tra lại DB thử' }
npm.cmd run practice:shop
```

Khi đã có dịch vụ, mở [quản lý](http://127.0.0.1:3012/) rồi chọn **Thực hành**. Trên máy chưa cấp quyền, mở đúng địa chỉ shop cần thử và đối chiếu mã 10 ký tự với trang quản lý. Trong cửa sổ PowerShell thứ hai tại gốc repo, dùng `npm.cmd run shop:allow -- MA_TREN_MAN_HINH owner` cho chủ shop hoặc thay `owner` bằng `staff` cho nhân viên của shop đó. Mã yêu cầu có hiệu lực 10 phút. Quyền thực hành lưu theo trình duyệt tối đa 30 ngày, thu hồi bằng **Ngắt thiết bị**. Khách đặt hàng qua **Xem cửa hàng** không cần mã quản lý. Giữ đúng tham số `trial` khi chia sẻ giỏ giữa các tab trên máy này.

Chạy `npm.cmd test` và `npm.cmd run test:pg` với cùng biến `PGTESTDATABASE` để kiểm tra toàn bộ. Bộ PostgreSQL ghi dữ liệu giả trong `shop_tests`. Phiên 3012 và 3013 chỉ lắng nghe trên `127.0.0.1`. In, LIVE và QR ở đây dùng mô phỏng. COD và chuyển khoản là chứng từ người dùng nhập thủ công. Chưa công khai cửa hàng, tự gửi tin Zalo hay đánh giá máy in và thanh toán thật.

[Kiểm thử, ảnh và hướng dẫn thử một phiên](docs/KIEM_THU_GIAI_DOAN_3.md) · [Tài chính](lib/finance/README.md) · [Thanh toán và báo cáo](lib/pay/README.md) · [Việc còn lại](docs/TON_DONG_GIAI_DOAN_3.md) · [ROADMAP](docs/ROADMAP_Shop_Tre_Em.md)

## Các bản LIVE, kho và in đã bàn giao

Mở [PRINT-02 FIX-01 trên cổng 3010](http://127.0.0.1:3010/?phien=1798000696588366) để kiểm tra đồng bộ máy in giữa hai tab với đơn giả. Dòng **Mô phỏng · Chưa gửi máy in** xác nhận ứng dụng đang dùng máy giả lập. [Bản thử kho 3006](http://127.0.0.1:3006/) chạy riêng. Các trang chỉ lắng nghe tại `127.0.0.1`. Các liên kết cũ cần đúng bản đang chạy. Bảng dưới ghi các cổng mặc định.

| Trang | Dùng khi nào | Dữ liệu |
|---|---|---|
| [Xem LIVE](http://127.0.0.1:3000/) | Mở mặc định ở **Xem thử**. Chỉ bật **Bán hàng** trên kênh đã cấu hình. | Xem thử chỉ giữ tin trong bộ nhớ. Đơn thật ghi vào `da_banhang.shop_live` sau khi xác minh kênh và phòng. |
| [Thực hành](http://127.0.0.1:3001/?phien=101) | Học chốt đơn khi chưa phát LIVE. Có nhãn **THỰC HÀNH · Dữ liệu giả**. | `da_banhang_test.shop_practice`, chỉ dùng khách và tin giả. |

Chủ shop đã thấy bình luận trong một LIVE công khai. Ảnh bàn giao chưa cho biết tỷ lệ thiếu, trùng hoặc độ ổn định lâu dài. [Bằng chứng kiểm thử và giới hạn](docs/KIEM_THU_ORDER_01.md).

## PRINT-02 · Một bill cho cả đơn

**Thử đồng bộ giữa hai tab.** Mở [cùng phiên thực hành](http://127.0.0.1:3010/?phien=1798000696588366) hai lần trên cổng 3010. Ở tab A chọn **Quản lý đơn → DH000003** rồi gõ thêm vài chữ vào địa chỉ. Ở tab B chọn **Quản lý đơn → Máy in bill** để bật hoặc tạm dừng. Trạng thái ở A cập nhật mà không cần tải lại. Địa chỉ đang gõ vẫn còn, cần lưu trước khi chốt. Khi cả hai tab cùng mở phần cài đặt, bấm **Làm mới** nếu thấy cảnh báo thay đổi.

Khi tự in tạm dừng, chốt đơn cần xác nhận thông thường và không có lệnh in. Khi bật, chốt trong một lần và chỉ có một bill. Cả hai chế độ đều không tự mở hộp thoại in của trình duyệt. Nếu đã dùng nháp mẫu, chọn **Thử xác nhận và cọc** rồi mở cùng đường dẫn mới ở tab thứ hai.

1. Mở **Quản lý đơn → Cài đặt → Máy in bill**. Nếu chưa bật, chọn máy mô phỏng và khổ 58 hoặc 80 mm. Bấm **In thử**, kiểm tra chữ và hai mép, đánh dấu đã kiểm tra, bật **Tự in khi xác nhận** rồi **Lưu cài đặt**. Cấu hình lưu theo máy chủ, shop và môi trường.
2. Mở đơn nháp mẫu hoặc bấm **Thử xác nhận và cọc** để tạo phiên khác. Lưu liên hệ giả nếu thiếu. Khi tự in đã bật, chỉ bấm **Xác nhận đơn**. Trong **Lịch sử in**, kiểm tra một bill 3 món, đã nhận 0đ, còn thu 240.000đ. Tải lại trang và ghi cọc 50.000đ. Bản tự in giữ nguyên số tiền lúc xác nhận.
3. Cần thêm bản mới thì chọn **In lại**, ghi lý do và xác nhận đã kiểm tra bản trước. Bill mang chữ **BẢN IN LẠI**, đã nhận ròng 50.000đ, còn thu 190.000đ. Để dừng các lệnh chưa gửi, chọn **Tạm dừng tự in** trong **Máy in bill**.

**Chốt và in** mở luồng xử lý đơn, không in từ nháp. **Xem bill → In bill** dành cho in thủ công hoặc lưu PDF 58 mm, 80 mm, A5, A4. Phiếu soạn hàng nội bộ vẫn ở **Xem trước**. Ứng dụng chỉ mở hộp thoại in khi người dùng chọn in thủ công. Nếu chưa thiết lập máy hoặc máy lỗi, vẫn bán được. Khi mất phản hồi, tra cứu đơn và lịch sử trước khi in lại.

Xem [mẫu 58 mm](docs/Mau_bill_PRINT_02/auto-58.png), [mẫu 80 mm sau cọc](docs/Mau_bill_PRINT_02/reprint-80.png), [hướng dẫn máy Windows](docs/PRINT_02_MAY_IN.md) và [kết quả kiểm thử](docs/KIEM_THU_PRINT_02.md). **Chưa kiểm chứng máy thật.** Không bật tự in cho cùng giao dịch trong cả FLive và ứng dụng này.

## STOCK-01 FIX-01 · Những điểm cần kiểm tra

Mỗi ví dụ nên dùng một shop mới qua **Thử quản lý kho**. Khi cần hai tab, sao chép cả URL có `?phien=`.

- **Đúng size đã chốt.** Sau khi chốt nháp một bộ hồng 90, thử đổi size của cùng SKU thành 110. Danh mục phải chặn. Muốn đổi mẫu, màu hoặc size, tạo SKU mới và ngừng bán SKU cũ. Vẫn có thể sửa tên, giá bán. Đơn 65.000đ giữ nguyên giá khi danh mục lên 75.000đ. Nếu đơn cũ và danh mục lệch, xem mã đơn, SKU và hai phiên bản rồi đối chiếu trước khi giữ hoặc giao.
- **Tránh nhập hai lần.** Thêm nhà cung cấp `NCC1` trước khi kiểm kê. Đếm 10 bộ, khai nợ `PN-001` phải trả 600.000đ, đã trả 0đ. Sau khi chốt đầu kỳ, thử tạo phiếu nhập cùng nhà cung cấp với mã ` pn- 001 `. Khi thấy cảnh báo, dừng nếu đã đếm lô này. Vẫn lưu được nháp. Chỉ chọn **Hàng về sau** nếu đã xác minh hàng chưa tính ở mốc, ghi căn cứ và đặt cả hai ô tiền trên phiếu mới bằng 0. Nếu nguồn cũ chỉ là ghi chú, đối chiếu cả hàng và nợ trước khi xác nhận là lô khác.
- **Hàng chờ kiểm.** Khai 1 tốt, 1 chờ thường giá vốn 60.000đ mỗi bộ và một lô đang hoàn 1 bộ cùng SKU chưa rõ vốn. Nhận lô hoàn, kiểm đạt riêng bộ thường. Trong chi tiết SKU phải thấy 2 tốt trị giá 120.000đ và 1 hoàn chờ kiểm chưa rõ vốn. Để trống giá vốn chưa biết.
- **Khách chuyển tiền muộn.** Đặt hạn giữ 1 phút và tồn 1 bộ. Xác nhận đơn chưa thu, chờ hết hạn rồi cho khách thứ hai giữ. Ghi 50.000đ ở đơn cũ. Vào **Quản lý đơn → Cần xử lý** để xem cảnh báo và đối chiếu. Đơn cũ chưa thể giao. Chỉ **Giữ lại hàng** khi còn đủ số khả dụng.

## STOCK-01 · Thử kho trong 5 phút

Mở [thực hành kho 3006](http://127.0.0.1:3006/), bấm **Thử quản lý kho**. Mỗi lần bấm tạo shop thử riêng với 3 SKU, 4 tin mẫu, không tạo đơn hoặc thu tiền. **Phiên mới** thông thường của cùng shop vẫn dùng chung kho. Chỉ dùng dữ liệu giả.

1. Vào **Kho hàng → Đầu kỳ**. Điền số tốt cho `A01-H-90` là **1**, `A01-H-100` là **2**, `N01` là **3**. Bỏ trống vốn nếu chưa biết. Chọn **Xem đối chiếu → Chốt đầu kỳ**. Kiểm tra khả dụng lần lượt 1, 2 và 3. Chốt chỉ một lần, có thể **Lưu nháp** trước khi chốt.
2. Đóng kho và chốt nháp hai tin **A01 hồng 90** của hai khách đầu. Mở hai tab cùng URL. Vào **Quản lý đơn**, mỗi tab chọn một khách. Nhập tên giả, điện thoại `0900000011` và địa chỉ mẫu rồi **Lưu thông tin**. Cùng bấm **Xác nhận đơn**. Một đơn giữ bộ cuối, đơn kia báo thiếu 1 và còn nguyên nháp. Hủy đơn được giữ, nhập lý do, xác nhận lại đơn kia. Cọc, in và soạn đều không xuất hàng.
3. **Bắt đầu soạn → Sẵn sàng giao → Bàn giao hãng**. Nhập mã riêng cho từng bước, chẳng hạn `VD1`, `GH1`, `NH1`, `KT1`. Thử **Giao thất bại → Nhận hàng hoàn → Kiểm hàng hoàn** với 1 đạt, 0 lỗi. Chỉ sau khi kiểm đạt mới bán thêm được 1 bộ. Vào **Kho hàng → Tồn kho**, chọn SKU xem phát sinh. Vào **Thiết lập → Đối chiếu số dư** để kiểm tra.
4. Bấm lại **Thử quản lý kho** cho ví dụ nhập. Chốt đầu kỳ **0** cho cả ba SKU. Vào **Nhà cung cấp → + Thêm** lưu `NCC1`. Trong **Nhập hàng → + Tạo phiếu**, chọn nhà cung cấp và `A01-H-90`, bấm **+ Thêm dòng**. Thực nhận 10, giá mua 60.000đ, **Xem phân bổ → Xác nhận thực nhận**. Lặp lại với phiếu khác 10 × 80.000đ. Bình quân đạt 70.000đ. Sửa số lượng dòng nháp thành 2, xác nhận và bàn giao. Vốn xuất 140.000đ. Nhập thêm 2 × 100.000đ sẽ còn 20 bộ, bình quân 73.000đ. Nếu hoàn một bộ đạt, còn 21 bộ trị giá 1.530.000đ.
5. Thử phân bổ riêng với hai dòng 10 × 60.000đ và 4 × 100.000đ. Đặt phí mua 100.001đ, phải trả 1.000.000đ, đã trả 500.000đ. Phí chia 60.001đ và 40.000đ, nợ 500.000đ. Thử phân một món vào **Lỗi** và chỉnh số tốt cho khớp. Hàng lỗi không tăng khả dụng. Chi phí giao cho khách ghi riêng ngoài phí mua. Kho chưa ghi sổ quỹ.

**Tin cần xem lại.** Với “2 nón mây + A01 hồng 90”, số 2 có thể bị hiểu là giá 2.000đ. Bấm vào tin, **Sửa** dòng nón, nhập lượng 2, giữ giá 35.000đ và đánh dấu đã đối chiếu. Tổng đúng 135.000đ. Cú pháp rõ hơn là “N01 x2 + A01 hồng 90”. Chỉ dữ liệu người bán xác nhận mới giữ kho.

### Kiểm kê đầu kỳ và vận hành

- Trước khi chốt kho, ORDER-02 hoạt động như cũ. Ghi mốc theo giờ Việt Nam, tạm dừng phát sinh lúc đếm. Đếm **cả phần đã giữ và soạn còn tại shop** trong hàng tốt. Tách chờ kiểm và lỗi. Với từng đơn cũ, chọn đúng trạng thái. Hàng đã bàn giao hoặc đang hoàn ghi ngoài shop, mỗi nguồn một lần. Chỉ thêm lô ngoài khi chưa đối chiếu bằng đơn. Ghi nợ theo chứng từ. Hàng đã đếm ở mốc không nhập lại bằng phiếu mua cũ.
- Số thực tế = tốt + chờ kiểm + lỗi. Khả dụng = tốt − giữ. Trống là chưa kiểm, **0** là đã đếm hết. Vốn trống là chưa rõ, vốn 0 chỉ dành cho trường hợp đã xác minh. Không suy tồn hay tiền từ 10 triệu ban đầu. SKU mới cần **Xử lý → Kiểm đếm hàng tốt** trước khi nhận lô đầu tiên. Nếu chưa có hàng, nhập 0 và lý do.
- Tìm theo mã, tên, màu, size, bí danh hoặc **Màu × size**. Sắp hết là còn 1–2. Ngừng bán SKU cũ nếu đổi biến thể. Sau khi có phát sinh, giữ nguyên mã và thuộc tính. Phiếu đã nhập được điều chỉnh có lý do từ chính phiếu, giữ lịch sử và vốn xuất.
- Mặc định không tự nhả. **Thiết lập** cho đặt hạn với lượt giữ mới. Đơn quá hạn chưa bàn giao, không có cọc ròng, được nhả khi khởi động, theo chu kỳ 30 giây hoặc lúc thao tác. Chọn **Giữ lại hàng** trước khi soạn hoặc giao. Người bán xử lý đơn đã cọc. Hủy không tự hoàn tiền. Đã giao thành công thì dùng **Khách trả hàng** theo dòng xuất. Mỗi lần nhận hoặc kiểm một phần dùng mã sự kiện riêng.
- Xem [báo cáo STOCK-01](docs/KIEM_THU_STOCK_01.md) để đối chiếu 20 tình huống, kiểm tra DB và các bước phục hồi. Bản thử kho 3006 có trước khi tích hợp đối soát COD và FIN-01.

## Nghiệm thu FIX-04

Mở [bản thực hành 3004](http://127.0.0.1:3004/). Chọn **Phiên mới** rồi bấm **Thử FIX-04** một lần. Sáu bình luận của năm khách giả xuất hiện. Chưa có đơn hay khoản thu nào được tạo. Nếu phiên bàn giao đã có sáu tin, thử ngay ở các tin đó.

| Khách | Kiểm tra với danh mục mẫu | Kết quả cần thấy |
|---|---|---|
| Thử đơn 01 | `N01 cho chị 2 bộ A01 hồng 90` | 1 nón và 2 bộ, tổng 165.000đ |
| Thử đơn 02 | `A01 hồng 90 lấy 2 cái nón mây` | 1 bộ và 2 nón, tổng 135.000đ |
| Thử đơn 03 | `N01 + nơ hồng` | Giữ nón, tạm tính 35.000đ và hỏi riêng nơ hồng |
| Thử đơn 04 | `A01 hồng 90 + N01 + túi xanh` | Giữ bộ và nón, tạm tính 100.000đ. Túi xanh nằm ở dòng thứ ba |
| Thử đơn 05 | Chốt tin `A01 hồng 100` trước, xác nhận đơn rồi thêm hai món từ tin còn lại | Ba dòng, tổng 165.000đ. Nếu đã cọc 50.000đ thì còn thu 115.000đ |

Với tin 03 hoặc 04, thử chọn SKU, nhập hàng tạm có tên và giá, hoặc **Bỏ món** rồi xác nhận. Phiếu khóa lưu khi còn dòng chưa xử lý. Khi cách hiểu số lượng chưa rõ, kiểm tra từng ô số lượng. SKU đã nhận diện được giữ sẵn.

**Thử cọc và thêm món cho khách 05**

1. Chốt nháp bộ size 100 giá 65.000đ. Vào **Quản lý đơn**, chọn đơn này, nhập thông tin giao hàng giả, **Lưu thông tin** rồi **Xác nhận đơn**.
2. Chọn **Ghi nhận tiền đã nhận**, nhập 50000, chọn chuyển khoản, nhập `Quỹ A` và một mã thử chưa dùng. Chỉ trong phiên giả, đánh dấu xác nhận rồi bấm **Lưu khoản thu**. Kiểm tra còn thu 15.000đ.
3. Đóng cửa sổ quản lý. Ngay tại tin `A01 hồng 90 + N01` của khách 05, chọn **Quản lý đơn** → **Thêm món từ bình luận**. Kiểm tra hai SKU, tổng cũ, tiền đã nhận và số còn thu dự kiến. Điền lý do, bấm **Lưu món mới** rồi xác nhận. Mở lại kiểm tra một lần cọc, ba dòng hàng và phiên bản phiếu mới.
4. Để thử chặn trùng, xác nhận thêm đơn của khách 01. Thử ghi 50.000đ với cùng mã vừa dùng, thêm khoảng trắng, đổi kiểu chữ và gõ `QUỸ A`. Lần thứ hai phải bị từ chối. Mã đã dùng vẫn bị chặn trong các phiên mới của cùng shop và quỹ. Dùng mã mới khi làm lại bài thử.

Đơn đã xác nhận chỉ nhận SKU đang bán. Dòng trùng cần chọn **Mua thêm**. Một bình luận chỉ được dùng một lần. Xem [báo cáo FIX-04](docs/KIEM_THU_ORDER_FIX_04.md) để đối chiếu trường hợp mất phản hồi, hai tab và lỗi giữa lần lưu.

## Thử chốt nhiều món trong một bình luận

Trên [trang thực hành](http://127.0.0.1:3004/), bấm **Phiên mới** rồi **Thử nhiều món** một lần. Web phát 9 tin của 9 khách giả. Nhận tin, bấm vào nội dung hoặc **Xem phiếu** đều giữ 0 đơn cho đến khi bạn bấm lưu. Mỗi dòng dưới đây ghi số tiền riêng của một khách, còn thanh đầu trang cộng cả phiên.

| Khách thử | Thao tác | Kết quả với danh mục gốc |
|---|---|---|
| 01 | Bấm **Tạo đơn nháp** ngay tại `A01 hồng 90 + N01` | Một đơn, hai dòng A01-H-90 và N01, tổng 100.000đ |
| 02 | Kiểm tra số lượng của từng món rồi chốt | 2 bộ và 3 nón, tổng 235.000đ |
| 04, 05 | Mở phiếu, chọn size 100 cho 04 hoặc 90 cho 05 rồi lưu | Giữ màu hồng, số lượng và giá. Đơn 04 là 100.000đ, đơn 05 là 235.000đ |
| 06 | Mở phiếu có ba món xen kẽ | A01-H-90, N01, A01-H-100 theo thứ tự khách viết, tổng 165.000đ |
| 13 | Xử lý riêng `Z99 x2` | N01 tạm tính 35.000đ. Tìm mẫu hoặc nhập tên và giá hàng tạm, vẫn giữ số lượng 2 |
| 14 | Đối chiếu giá 40k khách ghi cho nón | Giá shop vẫn là 35.000đ. Muốn thay giá, bấm **Sửa**, ghi lý do và xác nhận |
| 17 | Bấm **Xem yêu cầu**, hỏi lại rồi mới **Chốt tay** | Chọn một size cho A01, N01 vẫn có sẵn |
| 19 | Xác minh nón được nhắc lại | Chọn **Mua thêm** hoặc **Bỏ qua** ngay trên dòng lặp |

Nếu khách đã có nháp trong phiên, **Thêm vào đơn** ghi cả nhóm vào nháp và hiển thị tiền tăng thêm. Bấm **Sửa** để đổi một dòng, **Bỏ món** để bỏ có xác nhận hoặc **+ Thêm món** để bổ sung. Một lần lưu có 1–20 dòng, 1–999 sản phẩm mỗi dòng. Chưa đủ thông tin thì chỉ tính các món đã rõ. Sau khi kết thúc, bấm **Phiên đã lưu** để xem lại.

Khi tab khác thay đổi giá, kiểm tra dòng được đánh dấu. Nếu hai tab chọn khác nhau cho cùng nguồn, đối chiếu phiếu đang nhập với bản đã lưu. Khi mất phản hồi, giữ nguyên phiếu rồi thử lại. Những câu hỏi, đổi, bỏ, hủy hoặc lựa chọn cần người bán xác minh. Với tên lạ hoặc lời nhắn tự do, luôn đối chiếu bình luận gốc.

## Thử ORDER-02 sau LIVE

Bản 3004 giữ nút **Thử xác nhận và cọc** của [bản ORDER-02 trên cổng 3002](http://127.0.0.1:3002/). Cổng mặc định của bản thực hành vẫn là 3001. Dùng dữ liệu giả, không nhập thông tin người mua thật ở trang thực hành.

1. Bấm **Thử xác nhận và cọc**. Web tạo phiên mới có một nháp, hai dòng gồm 2 × 65.000đ và 1 × 110.000đ. Kiểm tra 3 món, tổng 240.000đ, chưa có cọc.
2. Bấm **Kết thúc**, xác nhận rồi F5. **Phiên đã lưu** chỉ hiển thị nháp gốc. Bấm **Quản lý đơn phiên này** hoặc **Quản lý đơn** ở đầu trang. Chọn đúng phiên và khách. Khi chưa LIVE, có thể vào thẳng màn hình quản lý của kênh cấu hình trên máy.
3. Điền tên người nhận giả, số di động Việt Nam giả đủ 10 chữ số và địa chỉ thử. **Lưu thông tin** rồi **Xác nhận đơn**. Có thể lưu dở trước khi xác nhận. Mốc này dùng giao tận nơi. Điện thoại lưu dạng chuỗi, hỗ trợ đầu 0 hoặc +84. Chỉ nhập dữ liệu khách cung cấp riêng khi bán thật.
4. Bấm **Ghi nhận tiền đã nhận**, nhập `50000`, thời điểm thực nhận theo giờ Việt Nam và tên quỹ. Với tiền mặt, hệ thống tạo mã biên nhận. Nếu chọn chuyển khoản, nhập mã giao dịch mẫu mới. Trong thực hành đánh dấu xác nhận mô phỏng, bấm **Lưu khoản thu**. Danh sách, chi tiết và phiếu đều phải hiện **Còn thu 190.000đ**.
5. Bấm **Xem trước**, chọn 80 mm hoặc A4, sau đó **In** và **In lại**. Có thể dùng Lưu thành PDF hoặc hủy hộp thoại. Chỉ chọn in thông tin giao hàng nếu thực sự cần. Phiếu nội bộ dùng mã đơn kèm phiên bản. Bản cũ được đánh dấu và yêu cầu xác nhận khi in. Việc mở hộp thoại không xác nhận máy in đã in.
6. Bấm **Về đơn**, cuộn xuống **Hủy đơn**, nhập lý do và xác nhận. Đơn giữ giá gốc, còn thu 0đ, cần hoàn 50.000đ. **Ghi nhận hoàn tiền** hai lần với 20.000đ rồi 30.000đ trên cùng khoản thu. Kiểm tra số cần hoàn còn 30.000đ rồi 0đ. Đơn hủy dừng soạn và không có phiếu hiệu lực.

### Quy tắc xử lý đơn

- **Sửa hàng** hiển thị giá trước, giá mới và chênh lệch. Gắn SKU cho hàng tạm trước khi xác nhận. Khi nháp thay đổi trong lúc xử lý, kiểm tra cả hai bản rồi bấm **Cập nhật từ nháp** để thay toàn bộ dòng quản lý bằng nháp mới. Liên hệ đã lưu được giữ lại. Nháp và tổng xác nhận tách riêng.
- Sau xác nhận, điều chỉnh phải có lý do. Đổi hàng đưa đơn về bước chờ soạn. Với bình luận mới của cùng khách trong LIVE, bấm **Quản lý đơn** ngay tại tin, chọn **Thêm món từ bình luận** và xác nhận thay đổi. Đơn cũ, phiếu đã lập và nguồn ban đầu vẫn tra được. Không mở lại đường ghi nháp sau khi kết thúc.
- Không cộng bù số còn thu với số cần hoàn của khách khác. Có thể thu nhiều lần và hoàn từng phần theo khoản gốc. Mã chuyển khoản được kiểm tra theo shop, tài khoản và chiều giao dịch. Khi thấy cảnh báo tiền mặt trùng, chỉ xác nhận nếu đó là lần nhận hoặc chi khác. Nếu mất phản hồi, giữ phiếu đang nhập và thử lại cùng thao tác.
- Chỉ ghi nhận tiền đã thực nhận hoặc thực hoàn. Không ghi đè, xóa hoặc dùng hoàn tiền để chữa lỗi nhập liệu. Bản này chưa có bút toán đảo sai sổ. Khi nhập sai, dừng xử lý đơn, giữ chứng từ và đối chiếu. Không có giao dịch ngân hàng, thu hộ, ghi nhận doanh thu, thay đổi vốn hay xuất kho.
- Mọi tab cục bộ hợp lệ trên máy shop dùng chung quyền, chưa có tài khoản riêng từng nhân viên. Khóa máy khi rời quầy và giữ kín tệp PDF, bản sao lưu. Danh sách chỉ hiện phần cuối số điện thoại. Không ghi thông tin riêng vào lý do chỉnh giá, ghi chú soạn hàng hoặc bình luận. Khi chuyển sang xem kênh khác, máy chủ thu hồi quyền của kết nối đó.

Xem [kết quả ORDER-02](docs/KIEM_THU_ORDER_02.md), [báo cáo FIX-02](docs/KIEM_THU_ORDER_01_FIX_02.md) và [nhật ký dự án](docs/ROADMAP_Shop_Tre_Em.md).

## Xem lại sau khi LIVE kết thúc

Chọn **Phiên đã lưu** ở đầu trang sau khi LIVE kết thúc hoặc sau khi tải lại. Có thể mở danh sách ngay từ màn hình ban đầu khi máy đã cấu hình kênh shop. Chọn số phiên để xem giờ Việt Nam, khách, từng SKU, số lượng, đơn giá và giá trị nháp. Các dòng đã bỏ vẫn hiện để đối chiếu và được loại khỏi tổng. Bấm **Tất cả phiên** để quay lại.

- Cổng 3000 chỉ cho đọc phiên của kênh cấu hình tại máy. Khi đang xem một kênh công khai, tab đó không có quyền truy vấn đơn bán hàng. Cổng 3001 chỉ hiển thị phiên giả của thực hành.
- Danh sách gồm các phiên đã có dòng đơn. Nhãn **Đã kết thúc** xuất hiện khi hệ thống đã ghi nhận tín hiệu kết thúc. Phiên lưu trước FIX-01 có thể chưa có nhãn này. Mọi phiên mở từ danh sách đều chỉ đọc.
- Nút **Ngắt** chỉ ngắt kết nối của tab. Khi nhận tín hiệu kết thúc thật, server khóa ghi cho tất cả các tab của phòng đó. Trong thực hành, dùng **Kết thúc** để thử và **Phiên mới** để tiếp tục tập chốt.

## Thử các tình huống FIX-01

1. Mở [trang thực hành](http://127.0.0.1:3001/), chọn **Phiên mới** và **Thử tin khó**. Dùng cùng URL ở hai tab. Câu hỏi, từ chối, hủy, đổi hoặc hai lựa chọn nối bằng “hoặc” mở bước kiểm tra. Nếu khách xác nhận mua, bấm **Chốt tay** riêng. Với đơn đã có, chọn **Xem đơn hiện có** để đối chiếu trước khi thay đổi.
2. Mở câu có size 90 và size 100. Kiểm tra hai dòng rồi mới lưu. Với giá mẫu, mỗi dòng một bộ sẽ được **130.000đ**.
3. Cùng mở tin `A01 65` ở hai tab. Tab A chọn size 90, tab B chọn size 100. Lưu A trước. B giữ nguyên lựa chọn, báo **Đã chốt ở tab khác** và cho **Tải lại đơn gốc**. Hai tab chọn cùng size chỉ ghi nhận một lần.
4. Thử đổi SKU từng dùng trong đơn nháp. Hệ thống chặn cả khi dòng đã bỏ. Giữ mã cũ để chỉnh tên hoặc giá. Giá của các dòng đã lưu vẫn được giữ nguyên.
5. Để thử xem lại đúng tổng **165.000đ**, bắt đầu một phiên mới và thực hiện bài thử bên dưới đến hết bước thêm nón. Bấm **Kết thúc**, xác nhận, nhấn F5 rồi mở **Phiên đã lưu**.

## Thử ngay với hai tab

1. Mở [thực hành](http://127.0.0.1:3001/?phien=101) ở hai tab. Để bắt đầu với đơn trống, bấm **Phiên mới** rồi sao chép nguyên URL có `?phien=…` sang tab thứ hai. Hai tab phải cùng số phòng. Giá mặc định trong bài thử là 65.000đ một bộ và 35.000đ một nón.
2. Bấm **Phát 7 tin** rồi mở **Chẩn đoán**, bật **Theo dõi cục bộ**. Kiểm tra 7 đầu vào, 1 bản phát lại, 2 tin thiếu ID và 6 dòng. Bấm lại **Phát 7 tin** khi đã bật theo dõi để thấy dấu vết từng tin. **Đổi ID lượt 3** cho 7 dòng. Hai nút này đặt lại danh sách và bộ đếm cho các tab cùng phòng, giữ nguyên đơn đã lưu.
3. Bấm **Phát mẫu A–D**. Tìm `@u1`, cuộn tới tin **A01 hồng 90 x2** đầu tiên và bấm **Tạo đơn nháp**. Với **N01 35k** của cùng `@u1`, bấm **Thêm vào đơn**. Hai người cùng tên Mẹ Bông có mã khác nhau.
4. Đối chiếu **1 khách · 1 đơn · 3 món · 165.000đ** ở cả hai tab. Nhấn **Đã chốt nháp** ở tab kia để mở đơn. Tải lại trang và đối chiếu tổng. Bấm **Sửa** ở dòng bộ, giảm từ hai xuống một, bấm **Lưu thay đổi**. Tổng còn **100.000đ**.
5. Chọn tin `A01 65` hoặc `Gấu 65` để chọn màu và size. Với `A01 90`, xác định 90 là size hay giá. Với câu tự do có 12kg, chọn SKU hoặc nhập tên, biến thể, giá và số lượng cho hàng **Chưa gắn SKU**. Có thể gắn SKU sau, giữ giá đã lưu. Bấm **+ Thêm món** để lưu nhiều dòng cùng lúc.
6. Với tin có khả năng nhắc lại, xem đơn cũ, chọn **Mua thêm** hoặc **Bỏ qua**. Tin thiếu ID cần kiểm tra tay. Thiếu ID khách thì phải chọn khách sẵn có hoặc tạo khách tạm. Xem **Lịch sử**, thử bỏ rồi khôi phục một dòng. Bỏ hết dòng đang tính tiền sẽ đưa đơn ra khỏi tổng, vẫn có thể mở lại qua danh sách đơn.

Chỉ tin được chốt mới có liên kết nguồn trong DB. Danh sách thực hành gần đây nằm trong RAM của tiến trình. Sau khi khởi động lại, mở đúng phòng để xem các đơn và phát lại các mẫu nếu muốn xem tin. Giá LIVE và quy ước nghìn đồng áp dụng theo phòng. Danh mục dùng chung cho các phòng của một kênh trong cùng chế độ. Các đơn nháp chưa ghi nhận doanh thu, tiền cọc hay thay đổi tồn kho.

## Chạy trên Windows 11 sau khi đã chuẩn bị đúng schema

Nếu trang đang tắt, dùng hai cửa sổ PowerShell và giữ chúng mở. Dừng từng tiến trình bằng **Ctrl+C**.

```powershell
Set-Location 'D:\da_banhang'
.\start-live.cmd
```

```powershell
Set-Location 'D:\da_banhang'
.\start-practice.cmd
```

Cả hai lệnh ưu tiên Node 24 riêng trong `.runtime`. Chúng gọi `npm start` và `npm run practice`. Nút **Ngắt** chỉ ngắt LIVE của tab đó. Nếu chạy nền, xác định đúng PID và đường dẫn dự án trước khi dừng tiến trình bằng Task Manager.

```powershell
Get-NetTCPConnection -LocalAddress 127.0.0.1 -LocalPort 3000,3001 -State Listen |
    Select-Object LocalPort,OwningProcess
```

### Cài mới hoặc chạy lệnh npm trực tiếp

Môi trường đã kiểm tra gồm Node.js 24.24.0, npm 11.21.3, `tiktok-live-connector` 2.6.0, Express 5.3.0, Socket.IO 4.8.4 và `pg` 8.23.1. Cài [Node.js 24 LTS](https://nodejs.org/en/download) nếu máy mới chưa có. Trên máy bàn giao, lệnh sau dùng bản Node riêng trong cửa sổ PowerShell hiện tại. Node mặc định của Windows vẫn giữ nguyên.

```powershell
Set-Location 'D:\da_banhang'
$nodeDir = Join-Path $PWD '.runtime\node-v24.24.0-win-x64'
if (Test-Path -LiteralPath "$nodeDir\node.exe") {
    $env:Path = "$nodeDir;$env:Path"
}
node --version
npm.cmd --version
# Chỉ chạy ci khi cài mới hoặc cài lại, sau khi dừng ứng dụng.
npm.cmd ci
npm.cmd test
```

### PostgreSQL local và DBeaver

Máy bàn giao dùng PostgreSQL 17.9. Kiểm tra đích thử bằng `npm.cmd run db:check -- --test --practice`. LIVE-01 xem thử hoạt động cả khi PostgreSQL tắt. Không cần Docker hoặc mở cổng mạng.

Khi thiết lập máy mới, dùng [mẫu cấu hình](config/local.env.example) và lưu `.env` ở gốc. Chỉ tạo file khi chưa tồn tại. Chỉnh bằng trình soạn thảo tại máy, không đưa mật khẩu vào lệnh, Git hay thư mục `public`.

```powershell
if (-not (Test-Path -LiteralPath .env)) {
    Copy-Item -LiteralPath .\config\local.env.example -Destination .env
}
notepad.exe .env
```

- `PGHOST=localhost` và `PGPORT=5432` là mặc định. Chỉ nhận địa chỉ loopback. Biến đã đặt trong môi trường được ưu tiên. Chương trình không dùng `DATABASE_URL`.
- `PGADMIN_DATABASE`, `PGADMIN_USER` và `PGADMIN_PASSWORD` chỉ dùng khi chạy `db:setup`. Database quản trị thường là `postgres`. Chọn mật khẩu mới riêng cho `PGPASSWORD` nếu tạo role ứng dụng. Với role đã có, điền đúng mật khẩu hiện tại. Nếu mật khẩu chứa dấu `#` hoặc khoảng trắng, đặt giá trị trong dấu nháy.
- `PGUSER=shop_app` và `PGPASSWORD` dùng cho ứng dụng, kiểm tra và test. `PGDATABASE=da_banhang` dành cho đơn của shop. `PGTESTDATABASE=da_banhang_test` phải khác đích thật. Bộ test PostgreSQL dùng schema `shop_tests` và tên kênh ngẫu nhiên, tách khỏi `shop_practice`. Không có bước dọn DB.
- Để bật bán hàng, đặt `SHOP_TIKTOK_ID` thành username của chính shop. Nên điền `SHOP_OWNER_ID` nếu có ID số ổn định của chủ kênh. Khi đã cấu hình, thiếu hoặc sai ID chủ kênh sẽ chặn bán. Để trống `SHOP_TIKTOK_ID` nếu máy chỉ dùng xem thử. Khởi động lại web sau khi sửa.

### Môi trường cũ của PRINT-02 · Migration 005

Hướng dẫn dưới đây chỉ áp dụng cho mã PRINT-02 FIX-01 tại `102173f`. Nhánh tích hợp hiện tại dùng 009 với hướng dẫn ở đầu trang. Bản thử PRINT-02 dùng riêng `da_banhang_print02_test`. Giữ nguyên các DB thực hành cũ và DB bán. Chạy trong một cửa sổ PowerShell có Node 24. Biến dưới đây chỉ áp dụng cho cửa sổ này, không sửa `.env`. **Không chạy setup mặc định** vì lệnh không chọn đích sẽ xử lý cả ba schema. Chỉ bước setup dùng tài khoản quản trị.

```powershell
$env:PGTESTDATABASE = 'da_banhang_print02_test'
npm.cmd run printer:build
npm.cmd run printer:doctor
npm.cmd run db:setup -- --test --practice
npm.cmd run db:setup -- --test --practice
npm.cmd run db:check -- --test --practice
if ($LASTEXITCODE -ne 0) { throw 'Dừng vì DB thử chưa sẵn sàng' }
npm.cmd run printer:samples
npm.cmd test
npm.cmd run test:pg
$env:PRACTICE_PORT = '3010'
npm.cmd run practice
```

Nếu 3010 đã mở bản FIX-01 thì dùng trang đang chạy. Mở hai tab trên cùng máy chủ và cùng cổng. Bản gốc ở 3008 dùng tiến trình khác. Lệnh `printer:build` tạo bộ gửi và tiện ích chẩn đoán trong `.runtime/print/` bằng .NET Framework 4.x. `printer:doctor` chỉ đọc. `printer:samples` dùng đơn trong RAM để tạo lại 6 ảnh. Mô phỏng trên web không cần máy in hay helper. Chỉ dùng `--test-printer` tại máy có thiết bị theo [hướng dẫn](docs/PRINT_02_MAY_IN.md). Không mở PostgreSQL hoặc máy in ra Internet.

**Chỉ khi shop chủ động chuyển bản bán sau nghiệm thu, ngoài phạm vi lần bàn giao này**

1. Dừng ghi sau khi kết thúc LIVE và đóng đúng tiến trình web bán cũ. Giữ PostgreSQL chạy. Ghi lại phiên bản mã nguồn cũ và số nháp, dòng, SKU, lịch sử, tổng giá trị đang hiệu lực. Trong DBeaver, kiểm tra đúng kết nối local và database theo `PGDATABASE`.
2. Sao lưu database dự án bằng chức năng Backup của DBeaver với PostgreSQL dạng Custom hoặc `pg_dump -Fc`. Lưu ngoài repo ở thư mục được giới hạn quyền, bảo vệ cả cấu hình cục bộ. Kiểm tra danh sách bằng `pg_restore --list`. Xác minh khả năng phục hồi trong môi trường sao lưu riêng của shop. Giữ dữ liệu bán thật ngoài hệ thống thử.
3. Kiểm tra phiên bản đích theo đợt được duyệt, quyền ứng dụng và số liệu trước và sau trên bản phục hồi. Khi thử giai đoạn 3, xem [quy trình một phiên giới hạn](docs/KIEM_THU_GIAI_DOAN_3.md#chạy-thử-giới-hạn). Lệnh bán cũ chỉ phục vụ LIVE, chưa mở cổng quản trị đa kênh.
4. Nếu migration lỗi, giao dịch của schema đó được rollback. Kiểm tra phiên bản thực trước khi mở lại bằng mã cũ. Nếu đã nâng và phát hiện lỗi, dừng ghi, sao lưu tiếp bản hiện tại. Phục hồi bản Custom vào một database phục hồi riêng thuộc dự án, giữ nguyên bản gốc, xác minh quyền, đối chiếu mọi thay đổi sau thời điểm sao lưu, nhất là thu và hoàn. Chỉ chuyển cấu hình và mã nguồn sang bản đã đối chiếu. Không hạ phiên bản bằng cách xóa bảng hoặc ghi đè DB đang dùng.

[Migration 005](migrations/005_print.sql) thêm cài đặt máy in và lịch sử lệnh. Nâng cấp không bật in, không in bù đơn cũ. Cần chọn máy, in thử và xác minh riêng trong môi trường bán.

[Migration 004](migrations/004_stock.sql) thêm kho, kiểm tra liên kết đơn và quyền ứng dụng. Nâng cấp chưa tự bật kho. Sau khi đối chiếu số liệu bán, mở **Kho hàng** trước khi kết nối LIVE để kiểm kê đầu kỳ. Tránh chạy đồng thời bản cũ và mới trên cùng schema.

[Migration 003](migrations/003_transfer_keys.sql) chuẩn hóa tên quỹ và mã giao dịch bằng Unicode trên PostgreSQL UTF8 có collation `pg_catalog."unicode"`. Máy thử dùng PostgreSQL 17.9. Khóa bỏ khoảng trắng, đồng nhất chữ hoa thường và dạng gõ tổ hợp, giữ dấu tiếng Việt. Tên quỹ vẫn hiển thị riêng. Chỉ mục duy nhất chặn trùng theo shop, chiều thu hoặc hoàn, khóa quỹ và khóa mã chuyển khoản.

Nếu nâng cấp báo trùng, ghi lại **các nhóm ID nội bộ** được báo để đối chiếu trong `managed_payments`. Giao dịch nâng cấp dừng ở schema đó. Giữ nguyên nhật ký và chứng từ. Không gộp, xóa, sửa mã hay tự ghi hoàn. Chưa chuyển máy chủ bán sang bản mới khi chưa xử lý xong xung đột.

[Migration 001](migrations/001_drafts.sql) được giữ nguyên. [Migration 002](migrations/002_managed.sql) thêm đơn, nguồn, dòng theo phiên bản, liên hệ, khoản thu và hoàn, phiếu và nhật ký. Không tự chuyển nháp cũ thành đơn xác nhận. `db:check` kiểm tra phiên bản, cột, khóa, chỉ mục, khóa ghi nháp và quyền bảng, sequence. Bộ tích hợp chỉ ghi dữ liệu giả vào `shop_tests` với kênh riêng. Không dọn dữ liệu cũ. Trong DBeaver có thể xác minh kết nối bằng truy vấn sau.

```sql
SELECT current_database(), current_user, inet_server_addr(),
       inet_server_port(), current_setting('server_version');
```

Trong hai cửa sổ PowerShell đã chọn Node 24, chạy lần lượt `npm.cmd start` và `npm.cmd run practice`. Cổng có thể đổi bằng `PORT` và `PRACTICE_PORT`. Từ cửa sổ khác có thể mở trình duyệt bằng các lệnh sau.

```powershell
Start-Process 'http://127.0.0.1:3000/'
Start-Process 'http://127.0.0.1:3001/?phien=101'
```

## Chốt trên kênh thật của shop

Khi shop đang LIVE, mở cổng 3000, nhập đúng TikTok ID đã cấu hình, đánh dấu **Bán hàng trên kênh đã cấu hình**, bấm **Kết nối**. Nếu đang xem cùng kênh thì bấm **Đổi chế độ**. Chỉ tiếp tục khi nhãn **Bán hàng** và phòng đã đúng. Vào **Danh mục** để tạo từng SKU, đặt bí danh, màu, size, giá, trạng thái đang bán và giá LIVE nếu cần. Không có sản phẩm mẫu trong DB bán hàng. Khi sửa giá cho từng dòng khác giá shop, xem chênh lệch, ghi lý do và xác nhận. Dùng thực hành để thử trọn quy trình trước khi chốt đơn thật.

Khi DB hoặc mạng lỗi, giữ nguyên phiếu. Kết nối lại đúng phòng, bấm **Tải lại đơn** nếu cần và thử lưu lại với cùng dữ liệu. Chỉ coi là đã chốt khi có xác nhận. Không tải lại tab khi còn phiếu chưa lưu. Đơn đã ghi được khôi phục từ DB sau khi kết nối lại đúng phòng.

## Xem thử LIVE công khai của shop khác

1. Mở TikTok ở cửa sổ khác, chọn LIVE công khai được phép xem, ưu tiên phòng có bình luận đều đặn. Với URL `https://www.tiktok.com/@ten_shop/live`, chỉ nhập `ten_shop` hoặc `@ten_shop`. Đây là ví dụ. Không nhập tên hiển thị, cả URL hay Room ID.
2. Bấm **Kết nối**. Kiểm tra username hiển thị cạnh trạng thái. **Đã kết nối web** cho biết trình duyệt liên lạc được với máy chủ cục bộ. **Đã kết nối LIVE** chỉ hiện sau khi connector thành công. **Đang chờ bình luận mới** nghĩa là chưa có bình luận để đối chiếu. Mở **Chẩn đoán** để xem Room ID nếu nguồn có cung cấp.
3. Đặt hai cửa sổ cạnh nhau. Chỉ so sánh bình luận mới sau khi kết nối. Quan sát khoảng 10 bình luận hoặc 2 phút nếu phòng thưa. So sánh nội dung, thứ tự, thiếu, trùng và chênh lệch thời điểm nhìn thấy cùng một tin. **Không gửi tin thử vào phòng của shop khác.** Chỉ ghi số liệu tổng hợp, không lưu nội dung hay hồ sơ người xem.
4. Nếu cả hai màn hình im lặng thì chưa đủ dữ liệu kết luận. Nếu TikTok có tin mới còn web trống, kiểm tra đúng kênh, trạng thái LIVE, bộ đếm sự kiện CHAT đã nhận, giờ gần nhất và mã lỗi trong **Chẩn đoán**. Màn hình TikTok của từng người xem có thể hiển thị tập bình luận khác nhau.
5. Cuộn lên để đọc. Khi có tin mới, bấm **Có N bình luận mới** để về cuối. Gõ ID shop B nhưng chưa nhấn Enter, kiểm tra tiêu đề và bình luận vẫn thuộc A. Bấm **Chuyển kênh** hoặc Enter. Bình luận, bộ đếm, giờ gần nhất và Room ID của A phải được xóa ngay. Thử thêm B ngoại tuyến hoặc bị giới hạn, kiểm tra không quay lại A.
6. Bấm **Ngắt** rồi **Kết nối** lại. Các dòng cũ của cùng phòng được giữ để so sánh. Quan sát xem lịch sử có bị tính lại hay không. Khi gặp lỗi, đọc lý do trước khi bấm **Thử lại**.

| Dữ liệu tổng hợp cần ghi | Kết quả |
|---|---|
| Giờ bắt đầu, thời lượng, kết nối LIVE thành công, đã thấy CHAT mới | … |
| Số tin nhìn thấy trên TikTok / trên web / khớp nhau | … |
| Số thiếu / trùng / khác thứ tự / chênh lệch ước tính theo giây | … |
| Chuyển kênh, ngắt, kết nối lại, khoảng gián đoạn và mã lỗi | … |

### Thử bổ sung trên kênh của mình

Phát LIVE công khai từ điện thoại, kết nối web trên laptop. Dùng tài khoản xem khác của bạn gửi lần lượt **TEST-01** đến **TEST-10** kèm tiếng Việt và emoji, chẳng hạn `TEST-01 Áo xanh 💙`. So sánh với các tin thực sự xuất hiện trên màn hình chủ LIVE. Đếm thiếu, trùng, lệch thứ tự và độ trễ nhìn thấy. Thử ngắt, kết nối lại và quan sát thêm một phiên dài nếu có điều kiện.

**Mốc giờ trên web là lúc server nhận tin**, hiển thị theo `Asia/Ho_Chi_Minh`. Trường thời gian nguồn nếu có được giữ riêng. Không suy ra giờ khách gửi hay độ trễ đường truyền từ giờ nhận.

## Chẩn đoán và giới hạn

| Trạng thái hoặc mã đã lọc | Cách xử lý |
|---|---|
| Mất kết nối web | Kiểm tra tiến trình và URL cục bộ. Khi Socket.IO nối lại, tab yêu cầu đúng kênh đã xác nhận một lần nếu chưa bấm Ngắt. |
| `INVALID_ID`, `NOT_FOUND` | Dùng username sau dấu @. Ứng dụng nhận 1–24 ký tự chữ Latin không dấu, số, dấu gạch dưới và dấu chấm, không kết thúc bằng chấm. |
| `OFFLINE`, LIVE đã kết thúc | Kiểm tra phòng trên TikTok và kết nối lại khi kênh đang phát công khai. |
| `ACCESS_DENIED` | Kiểm tra quyền xem. Dừng nếu TikTok yêu cầu quyền bổ sung. |
| `RATE_LIMIT` | Chờ khôi phục hạn mức. Nếu dịch vụ trả thời gian chờ, làm theo thông báo. |
| `SIGN_ACCESS`, `SIGN_SERVICE` | Kiểm tra quyền và tình trạng [Euler Stream](https://www.eulerstream.com/). Xem hướng dẫn ký kết nối trong [tài liệu của connector](https://github.com/zerodytrash/TikTok-Live-Connector#signing-configuration). |
| `NETWORK`, `TIMEOUT` | Kiểm tra Internet. Mỗi lần kết nối có tối đa 30 giây. Lỗi mạng tạm thời được thử lại tối đa 5 lần sau 2, 5, 10, 20 và 30 giây. |
| `UNKNOWN` | Nguồn chưa đủ bằng chứng để xác định LIVE. Xác nhận username, xem trạng thái trên TikTok rồi thử lại sau. |

Khi báo lỗi, gửi phiên bản Node và connector, giờ Việt Nam, các bước tái hiện và các mục trong **Chẩn đoán** gồm trạng thái web và LIVE, Room ID nếu được phép, số lần thử lại, giờ kết nối, số bình luận, giờ nhận gần nhất, số tin thiếu ID và lỗi đã lọc. Tách kết quả kiểm thử tự động, kết nối TikTok thật và việc nhận được bình luận thật. Không gửi khóa, cookie, URL ký, phản hồi thô hoặc ảnh có thông tin người xem.

Ứng dụng thử kết nối không cần cấu hình. [Gói npm](https://www.npmjs.com/package/tiktok-live-connector/v/2.6.0) là thư viện không chính thức, có thể phụ thuộc dịch vụ ký Euler Stream. Nếu đã có khóa hợp lệ, có thể đặt biến môi trường **`EULER_API_KEY`** riêng cho tiến trình server trước khi khởi động lại. Thư viện cũng hỗ trợ `SIGN_API_KEY`. Không nhập khóa trên web, không đưa vào tệp dự án hay lịch sử lệnh. Trang xem LIVE không tự chuyển sang dữ liệu giả khi kết nối lỗi. Chỉ lệnh thực hành mới bật nguồn mẫu trên web.

## Cấu trúc và kiểm thử

- [Kho](lib/stock/) tính giá, khóa số dư, giữ, xuất và kiểm hoàn. [Bảng kho](client/stock-desk.js) dùng chung quyền quản lý đơn, [bảng giao nhận](client/stock.js) gắn với từng đơn. Kiểm thử nằm trong [stock.test.js](tests/stock.test.js) và [stock-browser.test.js](tests/stock-browser.test.js).

- [Bộ nhận diện nhóm](public/groups.js) dùng chung cho trình duyệt và [lớp lưu PostgreSQL](lib/orders/store.js). Bộ này dùng lại quy tắc một món trong `public/rules.js`. [Máy chủ mới](lib/server.js) ưu tiên `client/` trước `public/` để nạp [bảng đơn](client/orders.js), [phiếu nhóm](client/group-editor.js) và [phiếu bổ sung sau xác nhận](client/managed-view.js). Giao diện quản lý gốc được dùng lại qua `/managed-base.js`. Đưa cả hai thư mục khi sao chép dự án. Các tiến trình cũ tiếp tục dùng `public/orders.js` như trước.
- [Bằng chứng FIX-03](docs/KIEM_THU_ORDER_01.md#order-01-fix-03) ghi các ca nhận diện, kiểm thử giao dịch, hai tab và màn hình nhỏ. Đặt `$env:LIVE_TEST_SCREENSHOTS = '1'` trước khi chạy `npm.cmd test` để lưu ảnh minh họa trong `test-results/` trên máy.

- `server.js` và `lib/server.js` phục vụ trang và Socket.IO trong cùng tiến trình trên loopback. WebSocket chỉ nhận đúng nguồn. Mỗi tab có một phiên riêng.
- `lib/connector.js` bọc `TikTokLiveConnection` từ export chính ESM. Bản 2.6.0 dùng `WebcastEvent.CHAT`, `content`, `user.displayId`, `user.id`, `common.msgId`, `common.roomId` và `common.createTime` theo protobuf v3. Đăng ký sự kiện trước `connect()`, dùng `processInitialData: false` để hạn chế phát lại và gọi `disconnect()` khi dừng. Lần thử mới luôn dò phòng bằng username.
- `lib/session.js`, `lib/chat.js` và `lib/errors.js` quản lý phiên, lọc trường và phân loại lỗi. `public/` hiển thị nội dung dạng văn bản và avatar HTTPS. Khi xem thử, đóng hoặc tải lại tab sẽ mất danh sách. Chế độ bán chỉ ghi tin được chọn, đơn, giá và lịch sử liên quan.
- Chỉ giữ 500 dòng mới nhất và tổng đếm của phiên. Khi đổi kênh hoặc xác định được phòng LIVE mới, bắt đầu lại. Bộ lọc ghi nhớ tối đa 2.048 cặp Room ID và mã tin gần đây. Không loại tin chỉ vì trùng nội dung. Thiếu ID thì giữ và đếm riêng trong chẩn đoán. **Khoảng gián đoạn có thể thiếu bình luận** và tin cũ ngoài giới hạn bộ lọc có thể xuất hiện lại.
- `npm test` chạy kiểm thử Node và trình duyệt trong `tests/`. Các bài độc lập dùng nguồn giả và PGlite trong bộ nhớ. `npm run test:pg` kiểm tra thêm với PostgreSQL local, kể cả hai tab Chrome và thao tác ghi cạnh tranh. Chrome hoặc Edge cài sẵn được chạy bằng `playwright-core`. Nếu trình duyệt nằm ở chỗ khác, đặt `$env:CHROME_PATH` tới tệp thực thi rồi chạy lại. Khi thiếu trình duyệt, các bài giao diện được đánh dấu bỏ qua.
- Xem [bảng tiến độ và nhật ký](docs/ROADMAP_Shop_Tre_Em.md), [tiêu chí LIVE-01](docs/Prompt_TikTok_LIVE_01.md) và [tiêu chí ORDER-01](docs/Prompt_TikTok_ORDER_01.md).
