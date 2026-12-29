# UX-01 · Nghiệm thu Tiem Sua Kid

> **Cập nhật 29/12/2026** · [UX-01 FIX-01 · Ghi đúng tiền thực nhận và xử lý cọc dở khi hết hạn](UX_01_FIX_01_KIEM_THU.md) có hướng dẫn thử, ảnh và kết quả mới. Các số liệu bên dưới ghi nhận lần nghiệm thu UX-01 ban đầu. Bản sửa đang ở worktree riêng, chưa nạp vào phiên nghiệm thu đang mở.

**29/12/2026 · Chờ chủ shop kiểm tra thực tế** · Nhánh `ux/UX-01`, nền [cb2ea5dbeb3f0d9560884e9975b7d3e9b04157cf](https://github.com/lengocquy12/da_banhang/commit/cb2ea5dbeb3f0d9560884e9975b7d3e9b04157cf). Thay đổi trong worktree riêng. Chưa commit, đẩy, gộp nhánh hoặc triển khai bán. [Hướng dẫn tại quầy](UX_01_BAN_HANG_NHANH.md) · [Bản in một trang](UX_01_BAN_HANG_NHANH.pdf) · [Yêu cầu UX-01](Prompt_Tiem_Sua_Kid_UX-01.md).

## Thử hai đơn trong 5 phút

Mở [Quản lý](http://127.0.0.2:3122/) và [Cửa hàng](http://localhost:3123/shop/) trên máy đã chuẩn bị. Nếu đã tắt, bấm đúp [Thu-Goc-Shop.cmd](../Thu-Goc-Shop.cmd) trong thư mục UX-01. Dùng tài khoản thử `chushop`. Mật khẩu khởi tạo chỉ nằm ở `.runtime/gd4/dang-nhap-thu.txt` của worktree này. Đổi tại **Cài đặt → Tài khoản** rồi xóa tệp tạm. Kiểm tra nhãn **Nghiệm thu · Dữ liệu giả** và cọc mô phỏng 50.000đ.

| Thời gian | Thao tác | Kiểm tra |
|---|---|---|
| 0–1 phút | **Tạo đơn nhanh → Zalo → Điền liên hệ mẫu**. Tìm `A01-H-90` và thêm hai lần. | 2 bộ, 240.000đ. Số cọc chỉ tính một lần. |
| 1–2 phút | **Xác nhận đơn** một lần. Khi mã hiện, bấm **Sao chép tin cọc**. Chỉ xem, không gửi. | Giữ 2 bộ, QR 50.000đ, 190.000đ dự kiến thu khi giao. Một bill mô phỏng. |
| 2–3 phút | Trên tab khách, chọn **Bộ Gấu → Size 100 → Thêm vào giỏ**, tăng lên 2. **Tiếp tục đặt hàng → Điền thông tin mẫu → Đặt hàng và cọc 50.000đ**. | Mã mới tự hiện. **Web chờ cọc** có hạn giữ, chưa in. Để nguyên trang khách. |
| 3–4 phút | Trong **Đơn hàng** mở đúng mã web. Chọn **Khác → Công cụ thử thanh toán**. Nếu chưa hiện mẫu thử, chọn **Xem yêu cầu**. Bấm **Mô phỏng webhook** ở tình huống khớp. | Tab khách mất QR và hiện **Đã nhận cọc 50.000đ · Trả 190.000đ khi nhận hàng**. Đơn tự vào hàng cần soạn và có một bill. |
| 4–5 phút | Làm tương tự với mã Zalo. Xem lại **Việc hôm nay → Cần soạn**. | Hai đơn riêng, mỗi đơn một biên nhận, một bill, không có QR đòi chuyển thêm phần COD. |

Có thể thử bằng **Cài đặt → Mô phỏng thanh toán** ở tab khác. Giữ đúng đơn và đúng mã yêu cầu. Hai nháp Mẹ Na và Mẹ Bông có sẵn giúp thử quy trình chốt nháp cũ. Dữ liệu thử được giữ qua các lần khởi động. Cổng thử chỉ truy cập trên máy này. Không sử dụng số tài khoản, thông tin khách hay tiền thật.

![Việc hôm nay trên máy nghiệm thu, sáu mục điều hướng](anh_ux_01/viec-hom-nay-1366.png)

## Mức giảm thao tác

Mốc so sánh là bản gốc và worktree UX-01 trên PGlite với hai trang Chrome riêng. Bắt đầu khi giỏ hai bộ `A01-H-100` × 120.000đ, liên hệ và địa chỉ đã điền đủ, người bán đã đăng nhập tại đầu ca. Kết thúc khi khách **nhìn thấy QR**. Cùng dữ liệu, điều kiện thanh toán thay đổi theo yêu cầu. Bản gốc sinh QR số dư 240.000đ. UX-01 chỉ yêu cầu cọc 50.000đ.

| Vai trò | Trước | Sau | Trường cần nhập thêm | Chuyển màn hình |
|---|---|---|---|---|
| Khách | Gửi đơn, xem trạng thái, tra lại khi có mã. 3 lần bấm. | Đặt hàng. 1 lần bấm. Giảm 2/3. | 0 → 0 | Từ trang kết quả sang tra đơn 1 → 0 |
| Shop | Lọc chờ xác nhận, mở đơn, xác nhận, mở thanh toán, chọn QR, tạo mã. 6 lần bấm. | 0 lần bấm. Giảm 6/6. | 0 → 0 | Đầu ca → danh sách → chi tiết → thanh toán 3 → 0. Đổi tab QR tính là một lần bấm. |
| Cả hai | 9 lần kích hoạt | 1 lần kích hoạt, giảm 8/9, tương đương 88,9% | Liên hệ đã nhập ở cả hai lượt | Khách đều thấy trang kết quả sau khi gửi |

Một lượt chạy có đo thời gian, bỏ các thao tác chụp ảnh, tìm kiếm tùy chọn và làm mới thủ công của shop. Từ khi bấm đặt đến QR trên thiết bị khách, bản gốc mất **5,274 giây**, trong đó đến lúc đơn hiện ở đầu ca là 4,548 giây. Bản UX-01 mất **1,976 giây**. Trình duyệt tự bấm ngay khi nút sẵn sàng. Đây là thời gian quan sát cục bộ của một lượt, phụ thuộc nhịp cập nhật và tải máy. Chưa đo thời gian thao tác của người thật hay ngân hàng. Không lấy 137 bước của sổ tay làm mẫu số.

| Việc, mốc bắt đầu | Luồng cũ | UX-01 đã kiểm tra |
|---|---|---|
| Zalo đã điền đủ, tới khi sẵn sàng chép tin | Tạo đơn, mở đơn, chốt, sang thanh toán, chọn QR, tạo QR | 1 xác nhận, 0 trường tiền, tự mở đúng chi tiết. Thêm 1 lần sao chép khi gửi. |
| LIVE đã có nháp và vừa điền liên hệ | Lưu liên hệ, xác nhận, chuyển qua công cụ thanh toán để cấp mã | 1 xác nhận, 0 lần rời LIVE, tối đa 1 lần chép. Chọn nháp và sửa dòng mơ hồ là việc trước mốc đo. |
| Báo có khớp | Webhook hợp lệ đã có thể tự ghi tiền sau khi shop cấp mã | 0 lần ghi, nhập sổ, làm mới hay sửa COD. Đã kiểm tra bằng mô phỏng và phản hồi có chữ ký thử. |
| Báo có ghi tay | Mở thanh toán, chọn khoản, kiểm chứng từ và ghi | 1 biểu mẫu tại đơn, tiền và tài khoản điền sẵn, điền mã và giờ, tích xác nhận, bấm ghi 1 lần. |
| Đủ cọc → bàn giao | Bắt đầu soạn, sẵn sàng giao, mở vận đơn, lưu, về đơn, tích xác nhận, ghi bàn giao | 4 lần kích hoạt gồm đã soạn đủ, lưu vận đơn, tích xác nhận và ghi bàn giao. 2 trường hãng và mã, hãng cũ được gợi ý. Không gõ lại tiền. |
| Đối soát | Chọn vận đơn và đối chiếu bảng kê trước khi ghi | Chọn theo hãng, xem trước, kiểm số gốc, phí, số thực nhận, tài khoản, mã và giờ. Tích xác nhận, ghi một lần cho đợt hợp lệ. |

Việc gửi tin ở ứng dụng chat, kiểm báo có, kiểm hàng, giao thật và bấm công cụ mô phỏng không nằm trong phép đo thời gian cấp QR. Các dòng ngoài website là đối chiếu đường thao tác và kiểm thử chức năng, chưa đo thời gian trước và sau.

## Ảnh kiểm tra trình duyệt

Ảnh từ Chrome với dữ liệu giả. Các ô liên hệ, đường dẫn riêng và tham chiếu được che khi cần. Mã QR trong ảnh chỉ mang thông điệp thực hành. Các bài dùng shop thử riêng nên mã đơn có thể trùng giữa các ảnh.

| Nghiệp vụ | 375 px | 1366 px |
|---|---|---|
| Bán và phân quyền | [Đơn nhập tay](anh_ux_01/don-nhanh-375.png) · [Nhân viên](anh_ux_01/don-nhan-vien-375.png) | [Cấu hình cọc](anh_ux_01/cai-dat-1366.png) · [LIVE](anh_ux_01/live-1366.png) |
| Xem và thu cọc | [Chủ shop](anh_ux_01/cho-coc-375.png) | [Danh sách cạnh chi tiết](anh_ux_01/cho-coc-1366.png) |
| Khách | [Tổng và cọc](anh_ux_01/web-375.png) · [QR](anh_ux_01/coc-375.png) · [Đã nhận](anh_ux_01/da-coc-375.png) | [Tra cứu tại thiết bị khác](anh_ux_01/coc-1366.png) |
| Kho, tiền và báo cáo | [Ma trận màu × size](anh_ux_01/ux-matrix-375.png) | [Phiếu nhập](anh_ux_01/ux-receipt-1366.png) · [COD](anh_ux_01/doi-soat-1366.png) · [Sổ](anh_ux_01/ux-finance-1366.png) · [Báo cáo](anh_ux_01/ux-report-1366.png) |

## Kết quả kỹ thuật

Windows · Node 24.24.0 · npm 11.21.3 · Chrome 159 chạy bằng Playwright · PostgreSQL 17.9 cổng 55481 chỉ nghe loopback · PGlite 0.6.4. Tạo cụm PostgreSQL mới riêng trong worktree, tách `shop_tests`, `shop_practice`, `shop_acceptance`. QA hồi quy GD4 dùng DB riêng với quy tắc cũ, tách khỏi bản nghiệm thu UX-01. Cấu hình bán thật được giữ nguyên. Không trỏ bộ kiểm thử vào DB bán.

| Lệnh | Kết quả |
|---|---|
| `npm.cmd ci` | Đã cài bộ phụ thuộc và khóa phiên bản hai thư viện kiểm thử giải mã ảnh QR. |
| `npm.cmd run db:setup -- --test --practice --acceptance` | Nâng 012 → 013 trên cụm thử. Khởi tạo và kiểm tra riêng DB QA. |
| `npm.cmd run db:check -- --test --practice --acceptance` | Cả ba đích đúng phiên bản, quyền và phép đọc ICU với `pg_catalog."unicode"`. |
| `npm.cmd test` | 354/354, gồm 33 bài UX-01. Không lỗi, bỏ qua hoặc hủy. |
| `npm.cmd run test:pg` | 273/273, gồm 33 bài UX-01. Không lỗi, bỏ qua hoặc hủy. |
| `npm.cmd run test:trial` | 1/1. Hai tab, LIVE, web, giao hàng, COD và mở lại, giữ một bill và một phân bổ trên dữ liệu GD4 cũ. |
| `npm.cmd run test:recovery` | 1/1. Đối chiếu 51 bảng, từ chối tệp hỏng, đích cũ và ghi đè. Bản phục hồi khóa phiên, dừng tạo QR và in. |
| `npm.cmd run shop:trial` | Mở 3122 và 3123. Đã đăng nhập, kiểm tra đúng 6 mục và mức mô phỏng, xem giá giỏ hai bộ mà không gửi đơn vào DB trải nghiệm. |
| `shop:backup`, `shop:restore`, `shop:doctor` với `--acceptance` | Thử thêm bản sao của chính bản nghiệm thu. Phục hồi 51 bảng vào DB mới. Tám mục chẩn đoán tại máy đều hợp lệ. |

Các bộ có ca trùng nên giữ kết quả riêng. Kiểm tra bổ sung sau khi tăng yêu cầu của bài thử Socket.IO và migration cũng đạt trên cả PGlite và PostgreSQL. Hai bài nâng cấp và bốn bài giao diện trên PostgreSQL đạt 6/6. Báo cáo chỉ xác nhận kết quả trên dữ liệu thử. Lần chạy trọn bộ cuối đo từ lúc gửi đến khi thấy QR ở 375 px là 2,043 giây trên PGlite và 3,312 giây trên PostgreSQL.

### Các tình huống đã kiểm

1. [Đơn và cọc](../tests/phase4/ux-orders.test.js) kiểm 8 dòng công thức, tổng thấp, trả thừa, miễn cọc, đổi mức, thay giá và nhiều dòng hàng. Đơn đã cọc 50.000đ mua thêm 60.000đ có COD 250.000đ, không cọc hay in lại.
2. Tranh tồn cuối, một dòng thiếu, bấm lặp, mã gửi lại khác dữ liệu, đổi nguồn, tắt website nhưng vẫn nhận Zalo. Hết giữ web chỉ nhả một lần. Tách lỗi cấp mã khỏi tín hiệu tiền chưa khớp.
3. [Bàn bán hàng](../tests/phase4/ux-desk.test.js) kiểm nháp LIVE, Zalo, nhập tay, liên hệ, bàn phím, hai tab, quyền, sửa đơn, giao, trả, duyệt và hoàn từ biên nhận. Bộ LIVE cũ kiểm kênh chỉ xem, ID khách, trùng bình luận, món thiếu và câu hỏi.
4. [Trang khách](../tests/web/ux-checkout.test.js) đi từ chưa có mã đến khi có QR, tải lại, tra ở thiết bị khác và link thanh toán. Khi nhận cọc, cả ba trang tự bỏ mã. Giới hạn payload, token và shop được kiểm tra cùng hồi quy WEB.
5. [Cổng thu](../tests/pay/ux-qr.test.js) kiểm webhook lặp, trước và sau ghi tay, hai luồng đồng thời, chữ ký, mã, tiền lệch, tài khoản, nhiều dòng, báo muộn, đối chiếu và mất ACK. Chỉ khớp chính xác mới ghi. Ghi một phần 20.000đ thì chỉ thu thêm 30.000đ khi an toàn.
6. Dừng cấp mới vẫn tiếp nhận chứng từ cũ hợp lệ. Khi mất mạng hoặc dừng giữa chừng, tra lại định danh trước, có giới hạn. VietQR cục bộ được giải mã độc lập từ PNG và so mẫu NAPAS. Chế độ local cần chủ shop so báo có. [Điều kiện kỹ thuật và nguồn tham khảo](../lib/pay/README.md).
7. Web chưa cọc 0 bill, đủ cọc 1. Chat 1 bill khi chốt. Cọc đến trước lúc lấy lệnh thì cập nhật cùng lệnh. Thay địa chỉ, lỗi máy, in lại và lệnh chưa rõ cần kiểm tra. Mô phỏng Windows 58/80 mm có tiếng Việt.
8. Chặn soạn và giao thiếu cọc tại nghiệp vụ dùng chung. Thử gửi trực tiếp lệnh soạn và bàn giao qua hai sự kiện Socket.IO với phiên chủ hợp lệ cũng bị từ chối và vẫn giữ đúng hàng. Khi đủ cọc, bài 240.000đ ghi 50.000đ từ khách và 170.000đ từ hãng sau phí 20.000đ. Tăng tiền **220.000đ**. Khoản này là dòng tiền. Không ghi thêm 190.000đ. Hồi quy gồm giao một phần, COD nhiều đợt, hoàn, phí sai và nhập bù.
9. [Kho và tài chính](../tests/phase4/ux-stock.test.js) kiểm 6 bộ × 60.000đ cộng 4 bộ × 60.000đ và phí 20.000đ. Tồn 10 bộ, vốn 620.000đ, bình quân 62.000đ. Đã trả nhà cung cấp 100.000đ và trả phí riêng, còn nợ 140.000đ. Thực chi 120.000đ. Vốn gốc không cộng thêm. Có kiểm quỹ, đếm ngày, nguồn báo cáo và hàng web tạm giữ.
10. [Nâng cấp](../tests/upgrade.test.js) giữ đơn, tiền và QR cũ, chạy lại an toàn. So trước và sau trên QA 012, các trường gốc của 2 đơn, 3 dòng nhật ký, 0 khoản tiền, 1 dòng giữ, 1 trạng thái kho, 1 tác vụ tiền, 1 mã QR và 2 lệnh in không đổi. Không tạo chính sách cho đơn lịch sử. [Phục hồi](../tests/phase4/recovery.pg.js) với hai yêu cầu đang tạo hoặc chờ và một bill chưa gửi, không chạy lại tác vụ.

### Lỗi đã xử lý trong quá trình kiểm tra

- Khôi phục kiểm tra quyền sát thời điểm ghi sau khi dùng chung đường chốt. Mất quyền giữa giao dịch phải trả về nháp và không để lại bill.
- Thu gọn trang kết quả để thấy trọn QR ở 375 px. Sửa đường phục vụ tệp trong thư mục worktree ẩn. Giữ các đường mở cũ và cập nhật selector khi menu hoặc bố cục đã đổi.
- Sửa bộ mô phỏng Windows để chạy trong đúng thư mục biên dịch. Cập nhật mốc schema của kiểm thử. Đợi mở đúng đơn trước khi đọc mã và đợi danh mục có dữ liệu trước khi kiểm giao diện.

## Thiết lập, giới hạn và xử lý ngoại lệ

- **Chủ shop** vào **Cài đặt → Cọc và thanh toán**. Trên bản bán chưa có chính sách chỉ chuẩn bị nháp. Cần xác minh đúng kênh, tài khoản và mức cọc. Chỉ chủ shop có thể miễn trước giao, phải nhập lý do. Mã cũ không tự chuyển sang số tiền mới.
- **Đối chiếu** số báo có, thời điểm, mã, tài khoản và đơn. Không bấm ghi tay chỉ dựa vào ảnh chụp. Tiền về sau nhả tồn, hủy hoặc đang có báo lệch cần xử lý riêng. Mã VietQR khách đã lưu vẫn có thể dùng được. Không gửi lại khi chưa rõ.
- **Nháp** được giữ khi chuyển mục trong tab theo từng biểu mẫu. Phần chưa lưu lên máy chủ có thể mất khi tải lại, đóng tab hoặc hết phiên. Dùng Lưu nháp khi cần giữ lâu. Trước khi in lại, kiểm giấy và hàng đợi Windows, ghi lý do. Chỉ xác nhận giao, kiểm hàng và hoàn tiền khi đã thực hiện.
- **Chưa kiểm chứng** kết nối TikTok thật, ngân hàng và payOS thật, FLive và giấy in vật lý, chứng từ hãng thật, tên miền, HTTPS công khai và truy cập ngoài máy. Hai kích thước màn hình là Chrome mô phỏng. Chưa thử bàn phím mềm trên điện thoại thật. Không tự gửi tin, tự chuyển tiền hoặc tự đánh dấu giao hàng từ việc lưu vận đơn.

## Nâng cấp hoặc dừng an toàn

1. Đây là bản nghiệm thu. Giữ riêng môi trường bán. Nếu sau này được phép chuyển bản, ngừng ghi, tắt tự in và nhận giỏ mới, ghi lại số tiền, đơn, kho, QR và lệnh in còn dở. Sao lưu bằng công cụ tương ứng phiên bản nguồn. Thử phục hồi sang đích trống và đối chiếu trước khi nâng.
2. Xác nhận đúng đích, quyền và ICU. Chỉ nâng bằng migration bổ sung 013. Kiểm lại số dư và dữ liệu cũ. Cấu hình riêng mức cọc và tài khoản. Tắt tự in của FLive trước khi thử máy. Xem [quy trình vận hành](GD4_VAN_HANH.md).
3. Nếu có sự cố, tạm dừng tự tạo yêu cầu trong cài đặt, ngừng nhận đơn web và tự in. Với payOS giữ khả năng nhận, tra giao dịch cũ. Cô lập các tác vụ chưa rõ. Không cấp lại theo suy đoán.
4. Không hạ schema hoặc ghi đè DB bán. Giữ nguyên bản gặp sự cố, sao lưu và đối chiếu chứng từ phát sinh sau mốc sao lưu. Chỉ chạy phiên bản cũ với bản phục hồi tương thích ở đích mới sau khi đã đối chiếu và được phép. Không khởi động worker, in hoặc webhook trên bản phục hồi để kiểm tra.
