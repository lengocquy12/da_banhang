# Góc Shop · Hướng dẫn vận hành

## Thử một đơn trong 10 phút

Bấm đúp **Thu-Goc-Shop.cmd** hoặc chạy `npm.cmd run shop:trial` ở gốc dự án. Giữ cửa sổ chạy ứng dụng. Nếu đã mở, dùng [Quản lý](http://127.0.0.2:3022/) và [Cửa hàng](http://localhost:3023/shop/). Đây là hai địa chỉ trên cùng máy, cùng shop `shop_nghiemthu`. Đọc nhãn **Nghiệm thu · Dữ liệu giả** trước khi thao tác. Chỉ nhập thông tin giả. KHÔNG chuyển tiền hay gửi liên kết cho khách.

| Thời gian | Cách làm | Dấu hiệu đúng |
|---|---|---|
| Phút 0–2 | Đăng nhập quản lý. Lần mở đầu tự tạo chủ thử `chushop`. Mở tệp riêng `.runtime/gd4/dang-nhap-thu.txt` tại máy, đổi mật khẩu trong **Tài khoản**, đăng nhập lại rồi xóa tệp tạm. | **Đầu ca** có nháp web của Mẹ Bông, nháp Zalo của Mẹ Na và hàng sắp hết. **Vận hành** cho biết đúng DB, shop, máy in và dịch vụ mô phỏng. |
| Phút 2–3 | Để nguyên tab này. Ở cửa hàng, chọn **Bộ Gấu → Size 100 → Thêm vào giỏ → Tiếp tục đặt hàng → Điền thông tin mẫu → Gửi đơn cho shop**. Lưu mã đơn. | Giỏ 120.000đ chờ duyệt, chưa giữ hàng. Sau khoảng 5 giây, mã mới xuất hiện ở quản lý. |
| Phút 3–5 | Mở đúng mã ở **Đầu ca**. Kiểm tra liên hệ và SKU rồi bấm **Xác nhận đơn**. Xem lại đơn ở tab thứ hai. | Giữ một `A01-H-100`, đúng một bill **Đã mô phỏng**. Bấm **Bắt đầu soạn → Sẵn sàng giao**. |
| Phút 5–7 | Mở **Vận đơn, QR và COD**. Điền hãng giả và mã mới, lưu vận đơn. Chọn **Giao, nhận hoặc trả hàng**, xác nhận bàn giao, sau đó nhập mã giao thành công mới và xác nhận khách đã nhận toàn bộ. | Có chứng từ giao hàng. Hãng còn phải chuyển 120.000đ. |
| Phút 7–9 | **Đối soát COD**, chỉ chọn vận đơn trên. Điền phí 10.000đ, Ngân hàng, mã nhận mới, thực nhận 110.000đ, thời điểm sau giao. **Xem trước đối soát**, xác nhận và **Ghi tiền đã nhận**. | Tiền tăng 110.000đ, lãi tăng 50.000đ với giá vốn 60.000đ. COD đơn này về 0đ. Mở **Tổng quan** rồi bấm chỉ tiêu để tra nguồn. Không in thêm bill. |
| Phút 9–10 | Mở nháp Zalo hai món. Ở **TikTok LIVE** bấm **Kết nối**, chọn tin “A01 hồng 90 x2 + N01”. Thử cả tin “A01 + N01” còn thiếu size. | Nhận dòng đã đủ thông tin, bổ sung phần thiếu, tự quyết định tạo nháp. Chưa chốt thì chưa giữ hàng. |

Dữ liệu thử được giữ qua các lần khởi động. Nếu đơn mẫu đã được xử lý, hãy đặt một giỏ mới. Để thử QR, dùng một đơn khác vừa chốt, còn giữ hàng. Xem [quy trình đơn, LIVE và in](GD4_DON_IN.md), [cửa hàng trên điện thoại](GD4_WEB.md) và [tài chính, thanh toán, chốt ngày](GD4_TIEN.md).

## Làm việc theo ca

**Điều hướng trong trang quản lý.** Mở **Kho hàng** hoặc **Máy in bill** trực tiếp từ menu bên trái. Trên điện thoại, dùng nút **Mở trình đơn**. Khi kho chưa khởi tạo, trang mở ở **Đầu kỳ**. Nếu chưa có biến thể, vào **Tồn kho → + Thêm SKU** rồi trở lại **Đầu kỳ**. Nhấn **Lưu nháp** để giữ số đếm trước khi chuyển mục.

Trong **Đơn hàng**, chọn một đơn rồi bấm **Kiểm tra và xác nhận** hoặc **Xử lý đơn, giao và in**. Nút **×** ở phiếu xử lý đưa bạn về chi tiết đơn. Chỉ mục **TikTok LIVE** mở màn hình bình luận. Khi đang LIVE, các cửa sổ kho, quản lý đơn và máy in vẫn mở trên phiên LIVE.

- **Đầu ca**. Xác minh nhãn, tài khoản và kênh. Xem **Vận hành**, kiểm tra bản sao gần nhất và lệnh in cần xem. Đối chiếu số dư, tồn, hàng đang giao và đơn chuyển ca. Chủ shop quản lý tài khoản, phân quyền và khóa nhân viên ở **Tài khoản**. Mỗi nhân viên dùng một tài khoản riêng để có nhật ký.
- **Trong ca**. Tìm đơn theo mã, tên, SKU, kênh hoặc trạng thái. Dùng đúng thao tác trên đơn đã có. Nhân viên có thể tạo nháp Zalo, lưu liên hệ, chốt và soạn. Chủ shop quản lý kho, giao, thu tiền, cài đặt máy, báo cáo và LIVE. Chỉ kết nối kênh đã kiểm tra quyền sở hữu để chốt. Zalo chỉ sao chép giỏ, người bán tự gửi.
- **Mất mạng**. Giữ tab đang nhập, nối lại rồi tra mã đơn, trạng thái kho, lệnh in và giao dịch. Dùng lại yêu cầu cũ. Tránh nhập lại thành đơn hay khoản tiền mới. Máy tắt, ngủ hoặc mất mạng sẽ gián đoạn website tại shop và có thể làm webhook đến muộn.
- **Lỗi in**. Tạm dừng tự in. So sánh lịch sử với hàng đợi Windows và giấy thực tế. Chỉ in lại khi đã rõ kết quả, ghi lý do và kiểm tra nhãn **BẢN IN LẠI**. Không bật tự in trên cả FLive và Góc Shop cho cùng đơn.
- **Tiền chưa khớp**. Mở **Cần đối chiếu**, tra lại mã gốc, số tiền, tài khoản, giờ và sao kê. Chưa có tiền thì chưa ghi. Không ghi bù để ép cân và không coi ảnh chụp là giao dịch. Nếu tạm dừng cấp mã mới, giữ nhận và tra giao dịch treo theo [hướng dẫn thanh toán](GD4_TIEN.md).
- **Cuối ngày**. Mở **Tài chính → Chốt ngày**, đếm từng quỹ, rà soát COD và phiếu ghi muộn. Ghi chênh lệch, lưu kiểm đếm và xuất bảng. Rà hàng hoàn, đơn dở và lệnh in chưa rõ. Sao lưu, kiểm tra kết quả và đăng xuất.

## Khởi tạo trên máy thử

Cần Node 24 có Argon2 (đã thử 24.24.0), PostgreSQL 17, Chrome hoặc Edge và cấu hình riêng của máy. Dùng `npm.cmd ci` với bản mới tải. Đối chiếu [mẫu trống](../deploy/shop.env.example), chỉ điền dòng còn thiếu vào `.env` tại máy. Không chép đè tệp cũ. Tách PGADMIN khỏi tài khoản ứng dụng, bảo vệ thư mục Windows và không chia sẻ thông tin đăng nhập. Chạy từng lệnh trong PowerShell. Dừng khi có mã thoát khác 0.

```powershell
$env:PGTESTDATABASE = 'da_banhang_phase4_test'
$env:PGACCEPTDATABASE = 'da_banhang_phase4_acceptance'
$env:PRACTICE_PORT = '3022'
$env:SHOP_PORT = '3023'
npm.cmd run db:setup -- --test --practice --acceptance
if ($LASTEXITCODE -ne 0) { throw 'Kiểm tra đích thử' }
npm.cmd run db:check -- --test --practice --acceptance
if ($LASTEXITCODE -ne 0) { throw 'Chưa đủ quyền hoặc sai phiên bản' }
npm.cmd run shop:trial
```

Trên máy thử trắng, có thể tự chọn tên chủ bằng `npm.cmd run shop:owner -- --acceptance` trước lần đầu chạy. Khi đó không có tệp mật khẩu tạm. Dùng cửa sổ khác cùng biến môi trường để chạy `npm.cmd run shop:doctor -- --acceptance`. Nếu quên mật khẩu chủ thử, dùng `npm.cmd run shop:owner -- --acceptance --reset`. Lệnh yêu cầu xác nhận lại tên, nhập mật khẩu ẩn và đóng các phiên cũ. Mật khẩu từ 12 ký tự. Khóa hoặc đổi quyền cũng đóng phiên. Phiên hết hạn sau 60 phút không thao tác hoặc tối đa 12 giờ.

Cơ chế xác thực dùng [Argon2id của Node](https://nodejs.org/docs/latest-v24.x/api/crypto.html) với salt ngẫu nhiên, bộ nhớ 32 MiB, 3 lượt, một luồng. Tham khảo [hướng dẫn OWASP về mật khẩu](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html). Mã phiên ngẫu nhiên được lưu dạng băm trên máy chủ. Cookie quản lý HttpOnly, SameSite Strict, Secure khi dùng HTTPS. Quản lý hiện chỉ dùng HTTP trên loopback riêng. Máy chủ kiểm tra Host, Origin, CSRF và quyền của shop khi ghi, gồm cả Socket.IO. Xem [hướng dẫn quản lý phiên](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html). Không chuyển tiếp cổng quản lý, Socket.IO, PostgreSQL hoặc máy in ra ngoài máy.

## Sao lưu và diễn tập phục hồi

Thử trước với **nghiệm thu**, trong cửa sổ PowerShell khác ở gốc dự án, sau khi đã có dữ liệu. Dùng đúng cặp tệp `.dump` và `.dump.json` do ứng dụng tạo từ nguồn tin cậy. Mặc định bản thử nằm ở `.runtime/backups/acceptance`. Nếu đặt `SHOP_BACKUP_DIR`, thay đường dẫn ví dụ bằng thư mục đã chọn.

```powershell
npm.cmd run shop:backup -- --acceptance
if ($LASTEXITCODE -ne 0) { throw 'Chưa có bản sao đạt' }
$dir = '.runtime/backups/acceptance'
$info = Get-Content -Raw -LiteralPath (Join-Path $dir 'latest.json') | ConvertFrom-Json
npm.cmd run shop:restore -- --acceptance --file (Join-Path $dir $info.file)
if ($LASTEXITCODE -ne 0) { throw 'Chưa đối chiếu được bản phục hồi' }
npm.cmd run shop:backup -- --acceptance --review
```

- Dùng [pg_dump 17](https://www.postgresql.org/docs/17/app-pgdump.html) dạng custom với cùng snapshot kiểm kê. Đặt `PG_BIN` nếu công cụ ở vị trí khác thư mục PostgreSQL 17 mặc định. Bản sao chứa dữ liệu nhạy cảm. Giữ ở nơi mã hóa, giới hạn quyền đọc. Hồ sơ ghi phiên bản, thời điểm UTC, kích thước, SHA-256, số dư và tồn từng SKU. Bản lỗi có dấu hiệu `.failed.json` khi ghi được và không thay lần thành công gần nhất. Giữ lịch sử theo `SHOP_BACKUP_DAYS` (mặc định 30 ngày). `--review` chỉ liệt kê, không tự xóa.
- Ảnh trong `web_listings`, người dùng, quyền trong shop, đơn, sổ, lịch sử và cấu hình in nằm trong DB. Giữ riêng bản mã, lockfile, phiên bản Node, PostgreSQL và driver, quyền Windows và role PostgreSQL, tên kênh, cấu hình proxy, lịch sao lưu. Tách `.env`, TLS và khóa payOS vào kho bí mật riêng. Giữ bản thứ hai tại ổ khác đã cấp quyền bằng `SHOP_BACKUP_COPY_DIR`. Không dùng dịch vụ ngoài tự động. Checksum kiểm tra toàn vẹn, không xác thực nguồn gốc tệp.
- [pg_restore 17](https://www.postgresql.org/docs/17/app-pgrestore.html) chạy bằng role tạm chỉ trên DB mới dạng `da_banhang_restore_…`. Tài khoản quản trị dùng để khởi tạo đích và khóa role tạm sau đó. Kiểm tra lại role ứng dụng, migration, từng bảng, ảnh, đơn, liên kết, kho, COD, quỹ và lãi. Khi khớp, đóng phiên, tắt tự in và chuyển lệnh in/QR còn treo sang kiểm tra. Không khởi động máy chủ, LIVE hay webhook trên DB này. Giữ DB phục hồi để kiểm tra riêng. Nếu lỗi, giữ nguyên nguồn và tạo đích mới cho lần sau.
- Đối chiếu từ thời điểm **bắt đầu** sao lưu gần nhất đến khi dừng bán, kể cả khoản báo chậm sau khi mở lại. Thu thập sao kê, giao dịch payOS, mã giao hàng, phiếu nhập, đơn, bill đã ra và hàng đang giữ. So từng mã trước khi cho phép ghi tiếp. Không phát lại hàng loạt.

### Lịch trên Windows

Chỉ sau khi chủ shop duyệt, đã thử sao lưu bán thủ công thành công và đã kiểm tra phục hồi. Đặt `SHOP_BACKUP_DIR` là đường dẫn tuyệt đối bảo mật ngoài repo. Lệnh đầu chỉ xem trước. Hai lệnh có dấu # là lựa chọn sau khi duyệt.

```powershell
.\deploy\backup-task.ps1
# .\deploy\backup-task.ps1 -Enable -At '21:30'
# .\deploy\backup-task.ps1 -Disable
```

Tác vụ **GocShop-Backup-Live** chạy mỗi ngày theo giờ Windows bằng tài khoản hiện đăng nhập, quyền thông thường, không ghi mật khẩu vào đối số. Máy và ổ lưu phải hoạt động, tài khoản phải đăng nhập. Bật lại một lịch đã tắt sẽ giữ nguyên giờ cũ. Kiểm tra **Last Run Result** trong Task Scheduler, sau đó kiểm tra lần sao lưu ở **Vận hành**. Nếu lỡ lịch, sao lưu thủ công.

## Chuyển phiên bản bán và quay lại khi có sự cố

Chưa thực hiện trên máy bán. Đây là các bước cho đợt được chủ shop cho phép, trong cửa sổ riêng đã bỏ các biến thử. Mở bán cần chủ shop xác nhận điều kiện ở cuối [báo cáo nghiệm thu](KIEM_THU_GIAI_DOAN_4.md).

1. Xác nhận tên DB trên máy, kênh, người chịu trách nhiệm và khoảng ngừng ghi. Tạm ngừng nhận đơn, chốt giao dịch đang dở, tắt tự in, ghi mốc sổ, đóng kết nối LIVE và đối chiếu mã QR. Lưu mã nguồn đúng phiên bản cũ, cấu hình và bí mật riêng.
2. **Trước khi thay đổi** phải có bản sao nhất quán đã thử khôi phục. Với DB 009, dùng công cụ cùng phiên bản cũ hoặc chức năng Backup dạng Custom của DBeaver với PostgreSQL 17, thử khôi phục trên DB trống riêng, đối chiếu số liệu, quyền và tệp ảnh. Công cụ của bản 012 chỉ nhận bản 012. Nếu chưa khớp, giữ nguyên bản cũ.
3. Xác nhận `PGDATABASE` trùng `SHOP_SALES_DATABASE`, khác các DB thử. Cấu hình kênh, thư mục lưu, tắt web và payOS khi chưa được duyệt. Chạy riêng `npm.cmd run db:setup -- --live` và `npm.cmd run db:check -- --live`. Migration thêm 010 tài khoản, 011 chính sách và 012 thanh toán, chốt ngày. Nếu phát hiện mã chuyển khoản trùng, dừng và đối chiếu chứng từ, không xóa hay sửa lịch sử để lách kiểm tra.
4. Chạy `npm.cmd run shop:owner -- --live` một lần trên máy quản lý, nhập tên và mật khẩu ẩn. Khi cần cứu quyền chủ, dùng `npm.cmd run shop:owner -- --live --reset` ngay trên máy. Chạy `npm.cmd run shop:doctor -- --live`. Đối chiếu đúng shop, tài khoản và quyền trước khi mở **Mo-Goc-Shop.cmd** hoặc `npm.cmd run shop:start`. Mặc định quản lý ở `127.0.0.3:3032`, khách trên `localhost:3033` chỉ khi đã bật web.
5. Kiểm kê từng SKU và số thực tế từng tài khoản, COD, tài sản đang giao, tiền ứng, nợ, vốn góp và đã rút. Nếu đã có số đầu kỳ thì so chứng từ, không mở lại. Xem trước rồi chủ shop xác nhận. Không cộng lại vốn lịch sử 10 triệu. Chạy `npm.cmd run shop:backup -- --live`, thử `npm.cmd run shop:restore -- --live --file "đường-dẫn-tệp.dump"` trên DB mới cô lập. Chỉ thử một đơn được phép sau khi kiểm tra số liệu.
6. Nếu cần quay lại, ngừng ghi và chụp thêm bản hiện tại. Khi chưa nâng schema, có thể mở lại đúng mã và cấu hình tương thích. Nếu đã nâng, giữ DB mới nguyên vẹn. Thử bản cũ trên **bản sao tương thích riêng**. Nếu phát sinh giao dịch, so sánh và bảo toàn toàn bộ phần ghi mới trước khi duyệt chuyển đích. Không chạy mã cũ trên schema mới, hạ migration tự động hoặc dùng bản sao cũ ghi đè. Mở lại lần lượt sau khi đối chiếu sổ, kho, QR và hàng đợi. Xem [cách dừng HTTPS](GD4_WEB.md) và [dừng cấp QR](GD4_TIEN.md).
