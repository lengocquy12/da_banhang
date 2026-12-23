# Giai đoạn 3 · Bàn giao bản thực hành đa kênh

Ngày 23/12/2026 · Nhánh `integration/shop-phase-3` · [Yêu cầu](./Prompt_TikTok_FIN_01_WEB_PAY_REPORT.md) · [Quy ước dữ liệu](./PHASE_3_CONTRACTS.md) · [Hướng dẫn khởi động](../README.md#giai-đoạn-3--bản-thực-hành-chung)

## Nên thử gì trước

| Trang đã chuẩn bị | Trạng thái lúc bàn giao | Thao tác có thể thử |
|---|---|---|
| [Tổng quan](http://127.0.0.1:3012/?phien=1798010252214354#report) | Đã nhập hàng, giao một đơn web. Hiện có lãi, hãng chưa chuyển tiền | Bấm vào 240.000đ COD. Mở [Đối soát](http://127.0.0.1:3012/?phien=1798010252214354#pay?tab=cod&orderId=2), dùng mã tham chiếu giả mới, phí 20.000đ và thực nhận 220.000đ |
| [Cửa hàng mẫu](http://127.0.0.1:3013/shop/?trial=1798010252214354) | 8 mẫu, 10 SKU, lựa chọn size và cân nặng, ảnh minh họa | Đặt một giỏ bằng liên hệ mẫu. Giữ liên kết tra cứu riêng. Quay lại tab quản lý, làm mới danh sách và mở đúng mã đơn |
| [Đơn hàng](http://127.0.0.1:3012/?phien=1798010252214354#orders) | DH000002 đã giao, DH000003 là nháp Zalo có hai món | Kiểm tra và xác nhận DH000003, xem một bill mô phỏng. Thử ghi cọc hoặc tạo QR thử trên phần còn thiếu. Có thể chốt từ tin mẫu trong mục TikTok LIVE |
| [Sáu bước vốn](http://127.0.0.1:3012/?phien=1798010251774200#demo) | Một shop độc lập đã khớp 6/6 bước | Bấm **Thử một vòng vốn 10 triệu** để tự làm từ đầu. Muốn thử ngoài kịch bản, chọn **Tạo shop mẫu đa kênh** hoặc **Tạo shop trống** |

Các mã và số ở bảng trên ghi tại lúc bàn giao. Lần tạo sau có mã riêng. Người dùng thử có thể làm thay đổi số hiện tại. Từ màn hình đơn, kho hoặc máy in, bấm **Quản lý shop**. Từ trang khách, chuyển về tab quản lý. Không đưa đường dẫn quản lý hoặc liên kết tra đơn riêng vào tin nhắn công khai.

## Những gì đã tích hợp

- Từ [bản chính 102173f](https://github.com/lengocquy12/da_banhang/tree/102173f745207a9e2c97fc78a66564440bd2694d), ghép theo thư mục của [FIN 8a3f253](https://github.com/lengocquy12/da_banhang/tree/8a3f253722ac602cf6e5022d7f207ee16abbe6da) và [WEB b8d4028](https://github.com/lengocquy12/da_banhang/tree/b8d4028830948ad60e5e3aff177fdc7c2245d3a3). Giữ hai nhánh nguồn. Các phần được xây dựng và thử song song trước khi ghép chung.
- **A · Tích hợp.** [Dịch vụ quản lý](../lib/phase3/) và [giao diện](../public/desk/) phân quyền tại máy chủ. Chủ shop có sổ, tồn theo giá vốn, cài đặt, LIVE và thiết bị. Nhân viên dùng đúng shop được cấp, nhập Zalo, xem và xử lý đơn, không truy cập sổ, giá vốn hay Socket.IO. Trang khách chạy cổng riêng. [Migration 006](../migrations/006_channels.sql) giữ đơn cũ thuộc TikTok, tách nguồn đơn, duyệt giá trị trả theo chứng từ và dòng giao, lưu tiền hoàn COD và phiên thử.
- **B · FIN-01.** [Sổ quỹ](../lib/finance/README.md) và [007](../migrations/007_finance.sql) đọc giao dịch kho, biên nhận và đối soát gốc. Kiểm kê lưu số đã kiểm cùng tập tham chiếu. Hỗ trợ nhiều tài khoản, nợ, ghi muộn, chuyển quỹ, điều chỉnh có căn cứ và dự toán năm quỹ. Dùng số nguyên đồng, trả kết quả tính bằng chuỗi thập phân. Giá vốn thiếu, lịch sử vốn thiếu và tỷ lệ chưa khai được báo riêng.
- **C · WEB-01.** [Cửa hàng](../storefront-preview/README.md), [API](../lib/web/) và [008](../migrations/008_web.sql) cho chủ cấu hình ảnh, giá và SKU mở bán. Khách đặt không cần tài khoản. Nhân viên nhập Zalo và sao chép giỏ. Mỗi yêu cầu có khóa riêng, cùng khách có thể có nhiều đơn. Không tạo bình luận hay Room ID TikTok giả cho đơn ngoài LIVE.
- **D · PAY-01.** [Thanh toán](../lib/pay/README.md) và [009](../migrations/009_pay.sql) lưu vận đơn, tiền thu hộ sau cọc, phí, chứng từ nhiều đợt, chuyển khoản và khoản cần đối chiếu. COD ghi thực nhận khi shop xác minh. Cổng thử chỉ tạo QR mô phỏng. Dùng [SDK Node.js của payOS](https://payos.vn/docs/sdks/back-end/node/) `@payos/node` 2.0.6 để kiểm tra dữ liệu ký tại máy. Xem [API](https://payos.vn/docs/api/) và [quy tắc chữ ký](https://payos.vn/docs/tich-hop-webhook/kiem-tra-du-lieu-voi-signature/). Không đăng ký hoặc công khai webhook, không dùng tiền thật.
- **D · REPORT-01.** [Báo cáo](../lib/report/service.js) lấy số dư và biến động cùng lần đọc FIN. Bộ lọc kỳ, nguồn và phiên áp dụng cho kết quả kinh doanh. Số dư và tồn là toàn shop hiện tại. Có thể tra chứng từ, xem phí chung chưa phân bổ, SKU sắp hết và bán chậm. Ngày tính theo giờ Việt Nam.

## Kiểm thử và dữ liệu

Dùng Node 24.24.0, PostgreSQL local 17.9, Chrome 159. Chỉ dùng `da_banhang_phase3_test`. Hai schema `shop_tests` và `shop_practice` đều đạt migration 009. Chạy `npm.cmd run db:setup -- --test --practice` hai lượt và `npm.cmd run db:check -- --test --practice`. Tài khoản quản trị chỉ dùng cho setup. Không sửa `.env` hoặc truy cập database bán.

| Lệnh | Đạt | Lỗi | Bỏ qua |
|---|---:|---:|---:|
| `npm.cmd test` | 290/290 | 0 | 0 |
| `npm.cmd run test:pg` sau khi bổ sung thao tác đặt và chốt qua hai cổng | 209/209 | 0 | 0 |

[Kiểm tra nâng cấp](../tests/upgrade.test.js) dùng bảng tạm khi chạy trên PostgreSQL. Từ 005 đã có đơn xác nhận và cọc 50.000đ, nâng qua 006–009 hai lần. Giữ nguyên đơn, biên nhận, lịch sử và dữ liệu nháp. Không sinh lệnh in hoặc bút toán thu mới. Trường hợp lỗi giữa chừng cũng được thử với dữ liệu cách ly.

Bộ thường dùng PGlite và dữ liệu giả, gồm 46 ca mẫu FIN và 13 ca mẫu WEB. Lệnh PostgreSQL chạy lại một phần hồi quy, các bài tích hợp qua PostgreSQL và một số bài độc lập trong RAM. Hai tổng có ca trùng nhau. [Danh sách chạy trên PostgreSQL](../scripts/test-postgres.js) và [các lệnh kiểm thử](../package.json) khai báo rõ các thư mục con.

### Đối chiếu vòng vốn

Mỗi bước gọi dịch vụ ứng dụng. Phiên thực hành tạo lệnh kiểm kê, phiếu nhập kho đã trả, đơn web, giữ kho, in, bàn giao, giao thành công, đối soát rồi rút tiền. Số dự kiến chỉ dùng để so kết quả. Các số dưới đây là đồng.

| Bước | Tiền thực có | Vốn hàng còn thuộc shop | COD chờ về | Tài sản ròng | Lãi tích lũy |
|---|---:|---:|---:|---:|---:|
| 1. Kiểm kê | 10.000.000 | 0 | 0 | 10.000.000 | 0 |
| 2. Nhập 100 bộ, trả ngay | 4.000.000 | 6.000.000 | 0 | 10.000.000 | 0 |
| 3. Giao 2 bộ, hãng giữ COD | 4.000.000 | 5.880.000 | 240.000 | 10.120.000 | 120.000 |
| 4. Gốc 240.000, phí 20.000 | 4.220.000 | 5.880.000 | 0 | 10.100.000 | 100.000 |
| 5. Gửi lại cùng đợt | 4.220.000 | 5.880.000 | 0 | 10.100.000 | 100.000 |
| 6. Rút 20.000 | 4.200.000 | 5.880.000 | 0 | 10.080.000 | 100.000 |

Bước 3 đã bán có lãi nhưng tiền vẫn ở hãng. Bước 4 ngân hàng nhận 220.000đ. Phí trừ vào lãi một lần. Bước 6 chỉ giảm tiền và vốn của chủ. [Kiểm thử sáu bước](../tests/phase3/round.test.js) đóng kết nối, tạo lại kho dữ liệu rồi so báo cáo và sổ. Có đúng một bill tự động đã mô phỏng, một lần xuất, một đợt COD và không có sự kiện chat từ đơn web.

### Tám nhóm tình huống bắt buộc

| Nhóm | Kết quả kiểm tra | Bằng chứng |
|---|---|---|
| 1. Mở sổ giữa kỳ | Tiền 4 triệu cộng hàng 6 triệu thành 10 triệu. Cọc cũ không cộng lại. Phát sinh mới cùng giây vẫn được tính. Số thiếu căn cứ được báo thiếu hoặc chờ đối chiếu | [FIN](../tests/finance/service.test.js) |
| 2. Cọc và COD | Thu 50.000, thu hộ 190.000, phí 20.000, vào ngân hàng 170.000. Quỹ tăng tổng 220.000. Lặp chứng từ không tạo dòng mới | [PAY](../tests/pay/pay.test.js) |
| 3. Giảm đơn và trả một phần | Nhận 90.000, giảm đơn còn 65.000, hoàn 25.000, giữ xác nhận. Đơn khác đã nhận đủ, duyệt trả 35.000 và hoàn theo đợt gốc. Doanh thu còn 65.000, giá vốn 60.000, lãi 5.000 | [Sổ](../tests/finance/service.test.js) và [thao tác liên thông](../tests/phase3/flows.test.js) |
| 4. Nhập chịu và giao thất bại | Hai lần trả nợ theo chứng từ, phí nhập đã phân bổ không trừ lần hai. Duyệt riêng hai dòng cùng phiếu giao thất bại, doanh thu bằng 0. Hàng lỗi chưa bán được | [FIN](../tests/finance/service.test.js) và [kho](../tests/phase3/flows.test.js) |
| 5. Món cuối | Hai kết nối độc lập chốt web và TikTok đồng thời. Một lần giữ, đơn còn lại giữ liên hệ. Sau hủy, Zalo giữ được hàng. Sau hết hạn, cọc đến muộn không tự giữ lại hoặc in thêm. Gửi lại cùng khóa trả kết quả đã lưu | [Tranh chấp](../tests/phase3/flows.test.js) và [giỏ](../tests/web/browser.test.js) |
| 6. In và nhiều tab | Kiểm tra bật, tạm dừng, cập nhật cấu hình khi đang gõ và xác nhận khi lỡ sự kiện. Khách gửi giỏ chưa in. Một lần chốt giữ một bộ và in một bill mô phỏng, không mở hộp thoại, quỹ và lãi giữ nguyên | [In](../tests/print-browser.test.js) và [hai màn hình qua PostgreSQL](../tests/phase3/checkout.pg.js) |
| 7. Webhook và quyền | Chữ ký sai bị từ chối. Kiểm tra lặp, sai số tiền, sai đơn, loại tiền, hết hạn, sau hủy và đã ghi tay. Khách cần mã tra cứu riêng. Nhân viên không đọc sổ hoặc đổi shop bằng mã phiên | [PAY](../tests/pay/pay.test.js), [phân quyền](../tests/phase3/browser.test.js) và [WEB](../tests/web/service.test.js) |
| 8. Khớp báo cáo | Đọc lại sau khi mở kết nối mới, đối chiếu báo cáo và FIN. Kiểm tra lọc nguồn, phiên, ngày qua nửa đêm Việt Nam, tuần, tháng và chi phí chưa phân bổ | [REPORT](../tests/report/report.test.js), [vòng vốn](../tests/phase3/round.test.js) |

Đã sửa trong lúc ghép các phần. Mã bàn giao nội bộ có thể khác vận đơn của hãng. Hệ thống đối chiếu shop, đơn và số tiền trước khi giao. Khóa duyệt hàng hoàn phân biệt từng dòng của cùng chứng từ. Bài mẫu chờ tờ mô phỏng của đúng phiên bản xác nhận trước khi chuyển sang soạn hàng. Phiếu đã giao thu hộ mở thẳng đối soát COD và chặn ghi trùng từ ô nhận tiền.

## Ảnh trình duyệt

Ảnh chụp trên dữ liệu giả của các ca tự động. Mã phiên và mã đơn trong ảnh khác phiên để chủ shop trải nghiệm.

| Màn hình | Máy tính | Điện thoại |
|---|---|---|
| Tổng quan | [1366 px](./anh_giai_doan_3/report-1366.png) | [375 px](./anh_giai_doan_3/report-375.png) |
| Cửa hàng | [1366 px](./anh_giai_doan_3/store-1366.png) | [375 px](./anh_giai_doan_3/store-375.png) |
| Tài chính | [1366 px](./anh_giai_doan_3/finance-1366.png) | [375 px](./anh_giai_doan_3/finance-375.png) |
| Đơn hàng | [Chi tiết](./anh_giai_doan_3/order-1366.png) | [Danh sách](./anh_giai_doan_3/orders-375.png) |

[Cấu hình web](./anh_giai_doan_3/web-1366.png) · [Thanh toán](./anh_giai_doan_3/pay-1366.png) · [Sáu bước đã khớp](./anh_giai_doan_3/demo-1366.png)

## Chạy thử giới hạn

Quy trình dưới đây dành cho một phiên sau khi shop phê duyệt bản chạy bán. Chưa thực hiện chuyển đổi. Máy đang bàn giao chỉ chạy thử. Xem [điều kiện và việc còn lại](./TON_DONG_GIAI_DOAN_3.md).

1. Sau khi ngừng nhận đơn, ghi bản mã đang chạy, mốc giờ, đơn mở, tổng tiền từng quỹ, cọc và nghĩa vụ, COD, tồn và giá vốn theo SKU. Dùng Backup dạng Custom của DBeaver hoặc `pg_dump -Fc` cho đúng database dự án. Giữ bản sao ngoài Git, giới hạn người đọc, kiểm tra bằng `pg_restore --list`.
2. Phục hồi vào một database cách ly mới của dự án do shop quản lý. Bảo vệ dữ liệu như bản gốc. Tắt in và thanh toán, không cho khách truy cập. Đối chiếu phiên bản schema, số đơn, số dòng, vài chứng từ gốc, tồn, quỹ và khóa chống trùng. Thử nâng cấp hai lượt trên bản phục hồi. Dừng nếu số liệu lệch hoặc không thể phục hồi. Không phục hồi dữ liệu bán vào hai schema thực hành.
3. Trước phiên, chọn một hệ thống ghi chính. Kiểm quyền từng thiết bị, xác nhận đúng shop, giá và biến thể. Đối chiếu đầu ngày, duyệt kiểm kê đúng một lần. Nếu có máy thật, thử giấy trước. Mở từng kênh đã sẵn sàng với một đơn nhỏ có người giám sát. Giữ thanh toán trực tuyến tắt đến khi được kiểm chứng.
4. Với mỗi đơn, so mã, liên hệ, nguồn, một lần giữ, một bill, giá vốn xuất, cọc, tiền còn thiếu, vận đơn và chứng từ giao. Đối soát gốc, phí, tiền ròng bằng sao kê. Cuối phiên so tồn thực, tiền, hàng đi và hoàn, cọc, nợ, COD, lãi theo nguồn và chi phí chung. Mở từng khoản treo, chỉ ghi điều chỉnh khi có chứng từ.
5. Muốn tạm dừng, đóng nhận yêu cầu mới ở Cửa hàng, ngừng nhập Zalo, ngắt LIVE, chọn **Tạm dừng tự in** và kiểm tra hàng đợi. Với QR, ngừng cấp mã, lưu danh sách giao dịch chưa rõ rồi tắt tích hợp theo [hướng dẫn](../lib/pay/README.md). Dừng ghi sổ ở phần đang lệch. Vẫn đối chiếu thủ công tiền về muộn và lưu bằng chứng.
6. Nếu cần quay lại, dừng ghi, sao lưu thêm bản hiện tại và giữ nguyên dữ liệu mới. Xác định mọi thay đổi sau bản sao đầu, kể cả hoàn, tiền về trễ và bill đang gửi. Chỉ chạy bản cũ với một dữ liệu tương thích đã phục hồi và đối chiếu đầy đủ các giao dịch phát sinh. Nếu bản cũ không biểu diễn được đơn đa kênh hoặc sổ mới, giữ chúng ở hệ thống mới để tra cứu, khóa ghi và xử lý chuyển đổi có kiểm soát trước khi mở lại. Không ghi đè DB đang dùng, không phát lại lệnh in hoặc thu tiền.
