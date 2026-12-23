# Bàn giao PRINT-02 · 23/12/2026

**Chờ kiểm chứng máy thật.** Bản phát triển trên Windows, nền mã `main 5a7b8d4`. Đã tích hợp phần bill khách của PRINT-01 trực tiếp vào [PRINT-02](./Prompt_TikTok_PRINT_02_FLIVE.md). Không cần áp lại bản vá PRINT-01.

## PRINT-02 FIX-01 · Thử trên hai tab

Mở [phiên thực hành mới](http://127.0.0.1:3010/?phien=1798000696588366) **hai lần trên cùng cổng 3010**. Đơn `DH000003` gồm 3 món, tổng 240.000đ và có sẵn liên hệ giả. Khi chuẩn bị phiên này, máy mô phỏng 80 mm đang tạm dừng. Giữ nguyên lựa chọn đã lưu. Nếu đơn đã được xác nhận, tạo nháp bằng **Thử xác nhận và cọc** rồi mở URL mới ở cả hai tab.

1. Ở A mở **Quản lý đơn**, chọn nháp, gõ dở địa chỉ. Ở B vào **Quản lý đơn → Máy in bill**. Chọn máy mô phỏng nếu cần, chọn khổ, bấm **In thử**, kiểm tra hai mép, đánh dấu xác minh, bật **Tự in khi xác nhận** và **Lưu cài đặt**.
2. A hiện đúng máy và khổ, giữ địa chỉ đang nhập. Bấm **Xác nhận đơn** khi còn thông tin chưa lưu phải thấy lời nhắc lưu. Tại B chọn **Tạm dừng tự in**. A cập nhật ngay. Nếu A đang ở màn hình cài đặt hoặc in lại, làm theo cảnh báo để đối chiếu cấu hình mới.
3. Lưu thông tin ở A rồi chốt. Khi đang tạm dừng, chỉ có hộp xác nhận đơn thông thường và không có bill tự động. Dùng nháp mới để chốt khi đã bật. Một lần bấm phải tạo đúng một bill. Không tự mở hộp thoại in ở cả hai chế độ. Tạm dừng không thu hồi lệnh đã giao cho Windows.

[Gói prompt và bản vá](./TikTok_PRINT_02_FIX_01.zip) · [Kết quả FIX-01](#kiểm-thử-print-02-fix-01) · [Hướng dẫn kiểm chứng phần cứng](./PRINT_02_MAY_IN.md)

## PRINT-02 gốc · Phiên đối chiếu trên cổng 3008

Mở [phiên của DH000002](http://127.0.0.1:3008/?phien=1797995214620975) → **Quản lý đơn** → **DH000002**. Đơn đã lưu liên hệ giả. Ở lần bàn giao bản gốc, máy mô phỏng 80 mm đã bật. Cấu hình có thể thay đổi sau khi dùng thử. Chỉ bấm **Xác nhận đơn**, sau đó mở **Lịch sử in**. Ở shop mới, tự in mặc định tắt.

| Thao tác | Kết quả cần thấy |
|---|---|
| Xác nhận 2 Bộ Gấu hồng size 90 và 1 Áo khoác kem size 100 | Một bill cho 3 món. Tổng 240.000đ, đã nhận 0đ, còn thu 240.000đ. Không có hộp thoại in. |
| Tải lại, mở đơn, chọn **Ghi nhận tiền đã nhận** và lưu cọc giả 50.000đ | Đơn còn thu 190.000đ. Lịch sử vẫn có đúng một lần tự in và giữ số tiền ban đầu. |
| Chọn **In lại**, ghi lý do, đánh dấu đã kiểm tra và bấm **Xác nhận in lại** | Thêm một bản **BẢN IN LẠI** với 50.000đ đã nhận và 190.000đ còn thu. Không ghi cọc hoặc giữ hàng lần nữa. |

Đã thực hiện đủ chuỗi trên bằng Socket.IO của cổng 3008 tại [phiên đối chiếu DH000001](http://127.0.0.1:3008/?phien=1797995213746100). Đọc trực tiếp `shop_practice.print_jobs` sau thao tác cho kết quả một `auto` V2 và một `reprint` V3, mỗi lệnh có `attempts = 1`, `state = simulated` và không có mã Windows. Khi bàn giao, DH000002 còn là nháp V1, chưa có lệnh in. **Thử xác nhận và cọc** tạo một phiên khác nếu cần thử tiếp.

| Khổ | Kiểm tra hai mép | Khi xác nhận | In lại sau cọc |
|---|---|---|---|
| 58 mm | [Tờ thử](./Mau_bill_PRINT_02/test-58.png) | [Còn thu 240.000đ](./Mau_bill_PRINT_02/auto-58.png) | [Còn thu 190.000đ](./Mau_bill_PRINT_02/reprint-58.png) |
| 80 mm | [Tờ thử](./Mau_bill_PRINT_02/test-80.png) | [Còn thu 240.000đ](./Mau_bill_PRINT_02/auto-80.png) | [Còn thu 190.000đ](./Mau_bill_PRINT_02/reprint-80.png) |

Các PNG dùng cùng bộ dàn trang C# với đường in qua driver. `npm.cmd run printer:samples` tạo lại từ một đơn mới trong RAM. Phiên bản, mã đơn, giờ Việt Nam và tiền lấy từ bản chụp. Mẫu trên web cho xem lại các dòng theo đúng lần gửi. Vùng in thực tế còn tùy máy.

## Môi trường và dữ liệu

- Node 24.24.0, PostgreSQL 17.9 local, Chrome và .NET Framework 4.x. Dùng riêng `PGTESTDATABASE=da_banhang_print02_test` ở cấp tiến trình. Chỉ `shop_tests` và `shop_practice`, không đổi `.env`, DB bán, các DB thử cũ hay máy chủ cổng 3006.
- Nạp dữ liệu giả trên 004, nâng bằng `npm.cmd run db:setup -- --test --practice` hai lần, sau đó `npm.cmd run db:check -- --test --practice`. Cả hai schema đạt 005. Mã băm 28 bảng nghiệp vụ trước và sau nâng giống nhau trên 852 dòng, gồm 20 đơn, 45 phiếu và 21 khoản thu/hoàn. Giữ nguyên 001–004.
- Tài khoản quản trị chỉ dùng để khởi tạo. Tài khoản ứng dụng không được xóa lệnh hay sửa tham chiếu bản chụp. Quyền cập nhật lệnh chỉ gồm các cột theo dõi gửi.
- Xem [hướng dẫn chạy lại](../README.md#chuẩn-bị-postgresql-cho-print-02--migration-005). Có thể đặt `$env:LIVE_TEST_SCREENSHOTS = '1'` trước kiểm thử để tạo ảnh và PDF trong `test-results/`. Những tệp tạm này và thư mục `.runtime/` không đưa lên Git.

## Kết quả kiểm thử PRINT-02 gốc

| Lệnh | Đạt | Bỏ qua |
|---|---|---|
| `npm.cmd test` | 191/191 | 0 |
| `npm.cmd run test:pg` | 122/122 | 0 |

Hai bộ có ca chung nên không cộng dồn. Có 15 ca hàng đợi chạy cả trong RAM lẫn PostgreSQL. Bài giao diện PRINT dùng Chrome, nguồn giả và PGlite ở cả hai lệnh. Đã kiểm tra thêm bằng máy chủ PostgreSQL thực hành trên 3008. Năm ca Windows dùng bộ gửi giả, kiểm tra giao thức và chạy mã dàn trang thật trên Windows. `git diff --check` đạt.

### Lỗi tìm thấy và cách xử lý

- Hủy đơn có thời hạn giữ từng vi phạm ràng buộc kho. Chỉ lưu thời hạn khi trạng thái còn giữ hàng. Giữ nguyên ràng buộc và các migration cũ.
- Khi mất máy hoặc thay driver, tạm dừng cấu hình và những lệnh đang đợi, yêu cầu in thử lại. Với lỗi sau khi có mã Windows, vẫn đối chiếu đúng lượt gửi. Ca bổ sung từng dừng ở `unknown` dù đã tìm thấy lệnh tương ứng. Sau sửa, nhận đúng mã, cập nhật trạng thái và giữ số lần gửi là một.
- Trong lần chạy PostgreSQL đầu sau khi bổ sung ca trên, tiêu chí 04.8 ghi đúng một khoản 50.000đ nhưng một yêu cầu bị từ chối thiếu mã `TRANSFER`. Chưa xác định chắc nguyên nhân của lần đó. Chạy riêng đạt 5 lần liên tiếp. Giảm số tệp chạy cùng lúc từ 3 xuống 2 để giảm tải khi nhiều phiên Chrome mở cùng lúc. Giữ các thao tác tranh chấp trong từng ca, không sửa quy tắc thu hoặc tiêu chí kiểm thử. Cả hai bộ chạy lại đều đạt.

- Trong lượt 191/191, quá trình kết thúc ca hai tab phải đóng riêng tiến trình Chrome thử đang giữ kết nối. Đã sửa trình tự dọn tài nguyên trong `tests/print-browser.test.js` để đóng trình duyệt trước máy chủ và luôn đóng DB thử. Sau thay đổi chỉ ở tệp thử này, chạy riêng `node --test tests/print-browser.test.js` đạt 4/4 và tự thoát.

Đối chiếu chỉ đọc cuối cùng cho thấy 68 lệnh tự in trên các đơn thử tích lũy trong `shop_tests`, không có nhóm trùng theo shop, đơn và loại chứng từ. Lúc chuẩn bị bàn giao, `shop_practice` có một tờ thử, một bản tự in và một bản in lại. Cả ba đều mô phỏng.

## Đối chiếu tiêu chí

| Tình huống | Bằng chứng |
|---|---|
| Hai tab, bấm đôi, cùng mã thao tác, mã khác nhau, mất phản hồi, hai bộ xử lý | Kiểm tra dữ liệu PostgreSQL, các lượng giữ và bộ đếm mô phỏng. Một yêu cầu tự in cho một đơn, tổng giữ 3 món. Bộ gửi nhận đúng một bill ngoài tờ thử. Không gọi `window.print()`. |
| Sai phiên bản, thiếu địa chỉ, thiếu tồn hoặc bị thu hồi quyền trước commit | Không có lệnh tự in đã lưu, không gửi bill. Khi mất phản hồi, giao diện đối chiếu mã xác nhận trong nhật ký. |
| Chốt nháp, chỉnh sửa, đồng bộ, thanh toán, hủy, thay đổi giao nhận, nhả hàng và hoàn | Không tự sinh thêm bill. Trước khi gửi phải đúng phiên bản, trạng thái đơn và lượng giữ. Dừng lệnh cũ khi hàng hoàn, quá hạn chưa thu, cấu hình đổi, tạm dừng hoặc chờ quá 2 phút. |
| Bật tự in sau khi đã có đơn | Không in bù. Cấu hình phân biệt máy chủ, shop, mô phỏng, thử thiết bị và bán. Không gửi sang máy mặc định khi mất đích. |
| Lỗi máy, mất điện, hết giấy, Spooler dừng, treo khi gửi | Chỉ thử lại sau 2, 5 và 15 giây nếu chắc chắn chưa gửi. Lệnh đang gửi quá 75 giây được đối chiếu theo mã lượt và mã Windows. Nếu không kết luận được thì chuyển **Chưa rõ kết quả**, không tự phát lại. |
| Máy ảo, đích tùy ý, sai quyền, dữ liệu thừa | Chặn ở máy chủ và kiểm tra lại đích ở helper. Giới hạn 5 lần in thử và 12 lần in lại mỗi phút, chặn bấm lặp nhanh. Không nhận nội dung in, đường dẫn hoặc lệnh từ trình duyệt. |
| PRINT-01, hai cỡ màn hình, tên dài và 20 dòng | Chrome 375 và 1366 px, tùy chọn tự in trình duyệt cũ không kích hoạt. Đóng tab sau commit vẫn có bill. Kiểm tra SKU cuối, tiếng Việt, tách phiếu soạn hàng. Mỗi PDF mẫu 58/80 mm, A5, A4 có một trang, đúng 240.000đ, 50.000đ và 190.000đ. |

## Windows và giấy thật

- **Đã build và chạy tại Windows** bằng `npm.cmd run printer:build` và `npm.cmd run printer:doctor`. Spooler đang chạy, có 2 hàng đợi Microsoft bị chặn, 0 máy đủ điều kiện. Tiện ích độc lập chỉ đọc cho cùng kết quả. Không đổi driver, chính sách hoặc máy mặc định.
- **Đã mô phỏng gửi** bằng 28 tình huống GDI, mỗi khổ 14 tình huống. Kiểm tra từ chối khổ không đúng, một bản sao, một lệnh nhiều trang, lỗi trước và sau `StartDocW`, giới hạn chiều dài, thiếu dòng, mất phản hồi và mã lệnh bị tái sử dụng. Không gửi lệnh thật đến Windows. Không dùng RAW hay lệnh cắt.
- **Chưa kiểm chứng trên giấy**. Cần driver nhận khổ cuộn và chiều dài tùy chỉnh. Chưa kết luận về độ nét, lề, chiều dài giấy, cơ chế cắt hoặc hành vi driver trên máy của shop. Mã lệnh chỉ cho biết Windows đã nhận.
- **Một bước tại shop** — thực hiện [lượt nghiệm thu trên giấy](./PRINT_02_MAY_IN.pdf) bằng đúng máy và một đơn thực hành. Có [bản hướng dẫn chữ](./PRINT_02_MAY_IN.md). Gói cục bộ `.runtime/print/Kiem-tra-may-in.zip` có hai tệp `Check-Printer` và hai bản hướng dẫn. Bộ gửi `.runtime/print/BillPrinter.exe` thuộc ứng dụng, tách khỏi gói chỉ đọc.

## Tệp thay đổi

| Phần | Đường dẫn |
|---|---|
| Cấu hình và khởi động | `package.json`, `server.js`, `lib/server.js`, `scripts/test-postgres.js` |
| Đơn, kho và PostgreSQL | `migrations/005_print.sql`, `lib/orders/{migrations,store,practice,managed,managed-read,manager-socket}.js`, `lib/stock/orders.js` |
| Dựng bill và xử lý lệnh | `lib/print/{bill,jobs,service,worker,simulator,windows}.js` |
| Giao diện | `client/orders.js`, `public/{managed-view,management,bill,printer}.js`, `public/print.css` |
| Tiện ích Windows và ảnh | `tools/print/{build,doctor,samples}.js`, `tools/print/{Doctor,Gdi,Layout,Printer,Program,Queues}.cs`, `tools/print/Check-Printer.cmd`, `tools/print/tests/Offline.cs` |
| Kiểm thử | `tests/{bill,print,print-browser,print-windows,gateway,stock,store,upgrade}.test.js`, `tests/integration.pg.js` |
| Tài liệu | `README.md`, `docs/ROADMAP_Shop_Tre_Em.md`, `docs/KIEM_THU_PRINT_02.md`, `docs/PRINT_02_MAY_IN.md`, `docs/PRINT_02_MAY_IN.pdf` và 6 ảnh `docs/Mau_bill_PRINT_02/` |

## Kiểm thử PRINT-02 FIX-01

Ngày 23/12/2026, trên Windows, Node 24.24.0, Chrome và PostgreSQL 17.9. Mốc gốc `main 1a796f0` đã gồm PRINT-01. Giải nén [gói FIX-01](./TikTok_PRINT_02_FIX_01.zip) riêng, kiểm tra bằng `git apply --check`. Áp dụng phần kiểm thử trước rồi ba tệp ứng dụng. Đối chiếu bằng `git apply --reverse --check` trên toàn bộ bản vá. Không áp lại PRINT-01, không có migration mới.

| Tình huống tại cùng shop | Trước sửa | Sau sửa |
|---|---|---|
| B tạm dừng, A đang mở nháp | A vẫn báo bật | A báo tạm dừng. Một hộp xác nhận đơn thông thường, không có lệnh tự in. |
| B bật sau tờ thử, A đang mở nháp | A vẫn báo tắt | A thấy máy mô phỏng 80 mm, chốt một lần, tạo một lệnh tự in. Không có hộp thoại xác nhận thêm. |
| Mất thông báo tạm dừng khi chốt | Thiếu hộp xác nhận đơn, đếm được 0 thay vì 1 | Đọc lại cấu hình khi bấm chốt. Một hộp xác nhận đơn, không tạo lệnh tự in. |

Cả ba ca không gọi `window.print()`. Hai chiều bật và tạm dừng đều giữ nội dung liên hệ đang gõ, nhắc lưu khi bấm xác nhận sớm và lưu đúng địa chỉ sau khi người bán chọn lưu. Tờ thử được đếm tách biệt với bill bán hàng.

### Phạm vi và cách chạy lại

- `lib/orders/manager-socket.js` phát `manager:printer` không kèm dữ liệu máy sau khi lưu hoặc tạm dừng thành công. Chỉ gửi cho các kết nối quản lý khác trong cùng nhóm shop trên tiến trình phục vụ.
- `public/management.js` chỉ làm mới khu vực in trong danh sách và chi tiết. Khi đang chỉnh cấu hình hoặc chuẩn bị in lại, cảnh báo để người bán kiểm tra.
- `public/printer.js` đọc lại bằng token hiện tại, bỏ phản hồi cũ và chờ lượt đọc mới nhất trước khi quyết định có cần hỏi xác nhận. Máy chủ quyết định ghi lệnh in trong giao dịch chốt. Việc đồng bộ giao diện không thay quy tắc giữ hàng, thu tiền hoặc khóa chống trùng.
- `tests/print-browser.test.js` bổ sung ba ca trình duyệt trên 375 và 1366 px. Cập nhật cách dùng trong `README.md`, hồ sơ này và `docs/ROADMAP_Shop_Tre_Em.md`. Gói ZIP gốc được giữ nguyên.

```powershell
$env:PGTESTDATABASE = 'da_banhang_print02_test'
node --version
npm.cmd run db:check -- --test --practice
npm.cmd run printer:build
node --test tests/print-windows.test.js
node --test --test-name-pattern="đổi tự in|đọc lại trước khi chốt" tests/print-browser.test.js
npm.cmd test
npm.cmd run test:pg
git diff --check
```

Nếu bản FIX-01 chưa chạy, đặt `$env:PRACTICE_PORT = '3010'` trong cùng cửa sổ rồi chạy `npm.cmd run practice`. Hai tab dùng cùng URL trên cùng cổng. Bản 3008 thuộc tiến trình cũ. Cấu hình mô phỏng của cùng shop trong cùng DB có thể được lưu chung, thông báo trực tiếp chỉ đi giữa các tab nối cùng máy chủ Socket.IO.

### Kết quả trên máy phát triển

- Cả `shop_tests` và `shop_practice` đạt migration 005 trong DB thử riêng. Không chạy setup, không đổi `.env`, không kết nối `shop_live`. Bản thực hành dùng đơn giả.
- Ba ca mới từ 0/3 lên 3/3. Bộ gửi Windows build thành công, 5/5 ca kiểm thử Windows đạt, gồm mô phỏng GDI ở cả hai khổ.
- Kiểm tra thêm bằng 4 kết nối Socket.IO trên 2 shop giả trong `shop_tests`. Tab cùng shop nhận đúng 2 thông báo không có dữ liệu đính kèm. Tab gửi, shop khác và kết nối chưa có yêu cầu quản lý hợp lệ nhận 0. Sai token, thiếu xác minh hoặc sai phiên bản không phát thông báo.
- `npm.cmd test` lần đầu đạt 193/194. Một ca FIX-03 hết thời gian 5.500 ms tại `page.check('#sale')` trong `tests/fix-browser.test.js` khi chờ ô Bán hàng hiển thị, trước thao tác chọn màu. Giữ nguyên mã và giới hạn chờ, chạy lại toàn bộ đạt **194/194**. `npm.cmd run test:pg` đạt **125/125**. Không có ca bị bỏ qua. Hai bộ có ca chung, không cộng dồn.
- Trong hai lệnh trên, các ca màn hình PRINT dùng PGlite. Bổ sung một lượt Chrome với PostgreSQL 17.9 thật trên `shop_tests` bằng bộ chạy tạm và shop giả riêng cho từng ca. **5/5** đạt, gồm bật, tạm dừng, mất thông báo, hai tab chốt rồi cọc và in lại, cùng tình huống giữ phản hồi cũ đến sau khi nhận trạng thái tạm dừng mới. Trạng thái mới được giữ. Không tự in khi tạm dừng, không có hộp thoại in trình duyệt.
- Với đơn bật in, hai tab chỉ ghi một lần xác nhận và một bill tự động 240.000đ. Cọc 50.000đ không sinh thêm lệnh. Bản chủ động in lại ghi **BẢN IN LẠI**, còn thu 190.000đ.
- **Chưa kiểm chứng máy thật.** Không dùng cờ thử thiết bị, không gửi lệnh in vật lý, không đổi cài đặt máy in Windows. Khi có máy tại shop, thực hiện [lượt kiểm tra trên giấy](./PRINT_02_MAY_IN.md) trước khi đánh dấu nghiệm thu.
