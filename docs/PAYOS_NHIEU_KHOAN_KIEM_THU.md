# payOS · Đối chiếu nhiều giao dịch trong một lần tra cọc

**Tiem Sua Kid · 29/12/2026** · [Yêu cầu](Prompt_Tiem_Sua_Kid_PAYOS_Doi_Chieu_Nhieu_Khoan.md) · [Nhật ký](ROADMAP_Shop_Tre_Em.md#payos-nhieu-khoan) · [Hướng dẫn tại quầy](GD4_TIEN.md#nhận-tiền)

Bản nền [main tại 0d42ea0](https://github.com/lengocquy12/da_banhang/commit/0d42ea042186fdd1cf83df420c95337d3f236185) đã gồm UX-01 FIX-02. Thử bằng Node 24.24.0, Chrome, PGlite và PostgreSQL 17.9. SDK payOS ký và xác minh dữ liệu giả tại máy. Các lời gọi tạo mã và tra cứu nhận phản hồi mô phỏng ngay trong tiến trình. Webhook thử gửi qua HTTP trên loopback. Không dùng tài khoản hoặc giao dịch thật.

## Quy trình tại đơn

1. Mở đơn web 240.000đ có yêu cầu cọc 50.000đ. Khi còn cảnh báo, chủ shop có thể **Tra lại mã cũ trên payOS**. Tác vụ nền và thao tác tra tay dùng chung cách đối chiếu.
2. Nếu cùng một lần tra có GD-A 20.000đ và GD-B 30.000đ, so từng mã, tài khoản, giờ và số tiền với sao kê. Chọn **Xác minh khoản chuyển này**. Nếu GD-A đã ghi tay, kiểm tra đúng mã và giờ để nối với biên nhận cũ.
3. Sau GD-A, còn GD-B phải xác minh. Shop vẫn giữ đủ hàng, chưa soạn, giao hay in tự động. Khách không thấy QR, chứng từ hoặc lời mời chuyển thêm.
4. Khi còn một khoản, mở **Xác minh khoản chuyển thuộc đơn** hoặc **Tiếp tục đơn** nếu đã qua hạn. Dùng giờ tiền về, kể cả khi nhập sổ sau hạn. Chủ shop phải đồng ý riêng với khoản đến muộn.
5. Khi đã xác minh đủ hai khoản, đã nhận **50.000đ**, hãng thu **190.000đ**. Có hai biên nhận và một lệnh in tự động nếu đã bật. Không nhập thêm biên nhận theo số tổng. Nếu đã lập vận đơn, so lại số thu hộ và sửa ở hãng lẫn trên đơn trước khi bàn giao.

Khi thông tin không khớp, tra lại đúng yêu cầu. Chỉ chọn **Khoản này không thuộc đơn** cho từng giao dịch đã xác minh và có lý do. Ghi chú không kết thúc đối chiếu. Đơn đã nhả hàng không tự mở lại.

## Tái hiện trước sửa

Trên cả PGlite và PostgreSQL, chạy bài mẫu hai lần tra chỉ thấy một cảnh báo 50.000đ mang mã yêu cầu. Hai mã GD-A và GD-B đều vắng mặt. Số ghi thu vẫn là 0đ. Nhánh tra cứu cũ chỉ đọc chi tiết khi mảng có đúng một dòng. Cơ chế xử lý hai webhook riêng của FIX-02 không thể suy ra hai chứng từ từ một dòng tổng.

Bài mẫu và chín ca nghiệp vụ mở rộng đều thất bại trên bản nền ở cả hai hệ. Trong quá trình sửa, thử thêm các trường hợp sau.

- Thay số tiền hai dòng giữa các lần tra nhưng giữ nguyên tổng có thể sinh thêm việc đối chiếu. Bản sửa giữ dòng gốc, báo sai khác và chặn xác nhận từ biểu mẫu mở trước đó.
- Tra nền gặp chữ ký không hợp lệ từng chờ như khi mất mạng. Nay hệ thống ẩn QR ngay và yêu cầu tra lại trước khi nhận từng khoản.
- Hai bài thử bổ sung trên PostgreSQL phát hiện lỗi khi dữ liệu thay đổi giữa các lượt tra. Lỗi tài khoản hoặc chữ ký tái diễn sau một lần tra đúng từng bị coi là đã xử lý. Khi webhook đến trước, lần tra sau từng có thể đổi mã GD-A thành GD-C và tạo thêm dòng thứ ba. Nay mỗi đợt lỗi có một cảnh báo độc lập và các mã trong bảng kê đã xác thực được giữ nguyên, kể cả mã đi từ webhook. Cả hai bài đã đạt trên hai hệ.
- Một bài thử đã quét nhả hàng trước khi nhận bất kỳ tín hiệu nào. Tách riêng trường hợp này với đơn còn giữ khi báo có đến. Bài chờ một phút dùng cả phần mili giây của thời hạn, kiểm tra trạng thái kho và đơn trước lần ghi thứ hai.

## Đối chiếu kết quả

| Tình huống đã thử | Kết quả |
|---|---|
| Hai lần tra, tra nền, đảo thứ tự và đổi chữ hoa, khoảng trắng | Chỉ hai mã cần xử lý, không tự ghi biên nhận hoặc nhận theo tổng. |
| Xác minh 20.000đ rồi chờ hết hạn thật và xác minh 30.000đ | Vẫn giữ hàng. Đơn hết đối chiếu với COD 190.000đ, hai biên nhận, một bill. Chỉ một yêu cầu QR. |
| Hai khoản về trước hạn, xác minh ngược sau hạn | Cả hai quyết định đều ghi đúng hạn theo giờ tiền về. |
| GD-B về muộn | Ghi chú và điền giờ sớm hơn không thay thế xác nhận riêng. |
| Đã ghi tay GD-A rồi nhận webhook và tra lại | Nối đúng mã biên nhận cũ. Chỉ GD-B làm tăng số tiền đã ghi thêm 30.000đ. |
| Hai tab, webhook trước và sau lần tra, gửi lại cùng lệnh, ba giao dịch | Không nhân biên nhận hoặc bill. Ba khoản 20.000đ, 18.000đ và 12.000đ cho ba biên nhận. |
| Cùng lỗi lặp lại trước và sau một lượt tra đúng | Không nhân cảnh báo trong cùng đợt. Đợt mới chặn biểu mẫu cũ. Nhật ký giữ cả bốn lần xử lý riêng. |
| Thiếu hoặc trùng mã, sai liên kết, tài khoản, thời điểm, đơn vị tiền, trạng thái, số tiền, tổng hoặc chữ ký | Không ghi theo tổng hay tách một phần phản hồi sai. Chờ đủ bằng chứng rồi mới thay cảnh báo tổng cùng yêu cầu. Giữ lịch sử và cảnh báo khác. |
| Vượt số nợ, không thuộc đơn, đã nhả hàng | Giữ cảnh báo vượt nợ, không tự hoàn. Kết luận không thuộc đơn đòi hỏi xác minh và lý do. Đơn đã nhả vẫn bị khóa. |
| Đã có vận đơn thu 190.000đ, phát sinh thêm 50.000đ | Chặn giao khi còn đối chiếu. Sau đó vẫn phải lưu COD mới 140.000đ đúng phiên bản trước khi giao. |
| Chủ shop, nhân viên, khách | Chỉ chủ shop được tra và ghi. Nhân viên không xem chứng từ và chỉ được soạn khi đã đủ điều kiện. Trang khách không trả mã giao dịch hoặc thông tin nội bộ. |

### Bằng chứng trên Chrome

Các ảnh là vùng thao tác ở kích thước cửa sổ tương ứng. Tài khoản nhận đã được che, mã GD-A là dữ liệu giả.

| Vai trò | 375 px | 1366 px |
|---|---|---|
| Chủ shop đối chiếu GD-A | [Điện thoại](anh_payos_nhieu_khoan/doi-chieu-375.png) | [Máy tính](anh_payos_nhieu_khoan/doi-chieu-1366.png) |
| Nhân viên sau khi đã đủ cọc | [Điện thoại](anh_payos_nhieu_khoan/nhan-vien-375.png) | [Máy tính](anh_payos_nhieu_khoan/nhan-vien-1366.png) |
| Khách thấy số đã cọc và số trả khi nhận hàng | [Điện thoại](anh_payos_nhieu_khoan/khach-375.png) | [Máy tính](anh_payos_nhieu_khoan/khach-1366.png) |

## Phạm vi mã nguồn

| Tệp | Thay đổi |
|---|---|
| [lib/pay/lookup.js](../lib/pay/lookup.js) | Kiểm tra toàn bộ phản hồi trước khi tách dòng. Chuẩn hóa mã như chỉ mục biên nhận, kiểm tra thay đổi giữa các lần tra, lưu từng khoản và thay cảnh báo tổng có nhật ký. |
| [lib/pay/reconcile.js](../lib/pay/reconcile.js) | Dùng cùng nhánh xử lý cho tra tay và nền sau khi kiểm tra chữ ký. Giữ lệnh gọi cổng bên ngoài giao dịch, ghi dưới khóa shop. |
| [lib/pay/qr.js](../lib/pay/qr.js) | Với báo có payOS đã xác thực, dùng chung định danh giao dịch với lần tra, tránh mở lại cảnh báo khi nhận webhook muộn. |
| [lib/pay/transfers.js](../lib/pay/transfers.js) | Chặn ghi thay bằng tổng hoặc đóng cảnh báo tổng như một khoản không thuộc đơn. Giữ kiểm tra quyền, chứng từ và giờ nhận trước khi ghi hoặc nối. |
| [lib/phase3/orders.js](../lib/phase3/orders.js) và [public/desk/handling.js](../public/desk/handling.js) | Phân biệt cảnh báo cần tra lại với khoản có thể xác minh. Chỉ hiện chứng từ cho chủ shop, hướng dẫn so từng mã. |
| [tests/pay/ux-qr.test.js](../tests/pay/ux-qr.test.js) | Thêm bài theo prompt, hồi quy tiền, kho, in và Chrome. Dùng cổng giả ký cục bộ, máy in mô phỏng và từng kênh thử riêng. |
| [README](../README.md), [hướng dẫn thanh toán](../lib/pay/README.md), [hướng dẫn tại quầy](GD4_TIEN.md) và [ROADMAP](ROADMAP_Shop_Tre_Em.md) | Quy tắc đối chiếu, cách sử dụng, tiến độ và nhật ký. |

### Cách chạy lại trên môi trường thử

Dùng Node 24 và các thư viện theo `package-lock.json`. Chạy kiểm tra đích trước. Lượt này dùng PostgreSQL 17.9 tại loopback cổng 55481. Hai schema `shop_tests`, `shop_practice` nằm trên `da_banhang_ux01_test`. Nghiệm thu dùng `shop_acceptance` trên `da_banhang_phase4_qa_acceptance`. Cả ba ở migration 013. Không cần thay schema để tách khoản.

```powershell
npm.cmd run db:check -- --test --practice --acceptance
$env:ORDER_PG_TEST='0'
node --test --test-name-pattern="Một lần tra có hai giao dịch|payOS nhiều khoản" tests/pay/ux-qr.test.js
$env:ORDER_PG_TEST='1'
node --test --test-name-pattern="Một lần tra có hai giao dịch|payOS nhiều khoản" tests/pay/ux-qr.test.js
$env:PAYOS_WAIT='1'
node --test --test-name-pattern="tra nền, đảo dòng" tests/pay/ux-qr.test.js
$env:ORDER_PG_TEST='0'
node --test --test-name-pattern="tra nền, đảo dòng" tests/pay/ux-qr.test.js
Remove-Item Env:PAYOS_WAIT
node --test tests/phase4/ux-fix02.clock.js
npm.cmd test
npm.cmd run test:pg
npm.cmd run test:trial
npm.cmd run test:recovery
```

`PAYOS_WAIT=1` bật bài chờ hết một phút theo giờ thực. Khi không đặt biến này, phép thử nhanh chỉ dịch mốc của đúng đơn mẫu. Có thể đặt `UX_SHOTS=1` để lưu ảnh trình duyệt trong `test-results/payos/`. Chạy bộ đồng hồ FIX-02 riêng. Chạy nghiệm thu trước phục hồi để có dữ liệu đối chiếu.

## Kết quả kiểm thử

Các bài mới nằm trong hai bộ hồi quy. Các lượt chạy riêng giúp kiểm tra thời gian thực và thao tác giao diện, không cộng dồn để tính số bài.

| Phạm vi | Kết quả | Bằng chứng |
|---|---|---|
| Kết nối PostgreSQL 17.9 | 3/3 | Đúng ba schema thử, cùng migration 013. |
| Thử qua hạn bằng đồng hồ thật | 1/1 trên mỗi hệ | Xác minh GD-A, chờ qua mốc giữ hàng một phút, quét kho, xác minh GD-B. Hai giao dịch đều về đúng hạn. |
| Chrome 375 px và 1366 px | 3 vai trò ở cả hai kích thước | Kiểm tra phân quyền, trạng thái số tiền, nút thao tác và tràn ngang. Ngoài bộ hồi quy, đã thử bấm tra tay hai lần tại từng kích thước, 2/2 đạt. |
| `npm test` | 417/417 | Gồm 18 ca mới trên PGlite. Cả bài cũ chặn tự ghi khi có nhiều dòng và các ca VietQR local đều đạt. |
| `npm run test:pg` | 336/336 | Gồm 18 ca mới. Đạt trên PostgreSQL 17.9, không có ca bỏ qua. |
| `npm run test:trial` | 1/1 | Hai tab quản lý và trang khách trên điện thoại. Thu 120.000đ, phí 10.000đ. Sau khi mở lại có đúng một bill và một phân bổ. |
| `npm run test:recovery` | 1/1 | Phục hồi bản sao thử vào DB mới, khớp 51 bảng, 10 đơn và 7 phân bổ. Từ chối bản bị sửa và yêu cầu ghi đè. |
| `node --test tests/phase4/ux-fix02.clock.js` | 4/4 | Chạy riêng theo đồng hồ thật. Gồm bài chính và ba tình huống về Zalo, xử lý ngược và báo có sau khi bỏ hạn giữ. |

Lượt chạy mặc định đầu tiên đạt 414/415 do bản sao kiểm thử thiếu mã nguồn C# của bộ giả lập GDI. Sau khi chép đủ tệp từ `main`, bộ in Windows đạt 5/5 và lần chạy lại đạt 415/415. Hai ca lỗi lặp và thay mã sau webhook được bổ sung vào lượt hồi quy cuối. Không thay mã in hoặc hạ yêu cầu của bài thử.

## Giới hạn kiểm chứng

- Đã so sánh 257 tệp mã nguồn, cấu hình dự án, thư viện nội bộ và bài thử giữa thư mục làm việc và bản thử cuối. Bảy tệp JavaScript thay đổi đều qua `node --check`.
- Chưa xác nhận cấu trúc, tần suất thực tế của bảng kê nhiều dòng trên tài khoản payOS của shop, độ trễ thông báo qua Internet hay việc nhận tiền tại ngân hàng. Chrome mô phỏng chiều rộng điện thoại. Chưa thử trên điện thoại hoặc máy in vật lý.
- Không bật cổng, không gọi payOS thật, không đổi cấu hình hoặc dữ liệu bán. Không sửa schema, không triển khai thực tế.
