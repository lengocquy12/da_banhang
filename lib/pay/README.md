# Thanh toán, vận chuyển và báo cáo

Từ migration **013**, mỗi đơn mới giữ một mức cọc của shop. Máy chủ tính số phải cọc tối đa bằng tổng đơn, trừ tiền đã nhận hợp lệ. Hãng thu phần còn lại khi giao. Đơn cũ và yêu cầu thu số dư của migration 012 vẫn theo quy tắc ban đầu. Nâng cấp không tự giữ hàng, in, tạo mã hoặc ghi tiền cho đơn cũ.

## Thiết lập và sử dụng

Chủ shop mở **Cài đặt → Cọc và thanh toán**, nhập mức cọc nguyên dương theo đồng, kiểm tra kênh và tài khoản nhận, xem trước số tiền trên đơn mẫu rồi bật **Tự động tạo yêu cầu cọc cho đơn mới**. Bấm **Lưu chính sách**. Giá trị mới chỉ áp dụng khi bắt đầu giữ hàng cho đơn mới. Nếu chưa cấu hình trên máy bán, có thể chuẩn bị nháp.

| Kênh | Cách dùng |
| --- | --- |
| Thực hành và nghiệm thu | Chỉ dùng dữ liệu giả. QR chứa văn bản cảnh báo, không mang thông tin chuyển khoản thật. Chủ shop mở **Cài đặt → Mô phỏng thanh toán**, chọn yêu cầu và dùng **Mô phỏng webhook**. Không gửi liên kết thử cho khách. |
| Chuyển khoản tại shop | Trên máy bán đã được phép, chủ shop xác minh tên chủ tài khoản, mã BIN ngân hàng 6 chữ số và số tài khoản 6–19 chữ số, giữ cả số 0 ở đầu. Máy tạo VietQR tại chỗ. Chỉ ghi cọc trong đơn sau khi kiểm tra báo có, số tiền, tài khoản, mã giao dịch và giờ thực nhận. |
| payOS | Cần thông tin máy chủ ở phần dưới và chọn đúng kênh trong cài đặt. Tự nhận hoặc nối với biên nhận tay nếu đầy đủ bằng chứng. Mọi trường hợp lệch được giữ để kiểm tra. |

1. Từ đơn chat, bấm **Xác nhận đơn** sau khi kiểm tra thông tin. Khi mã sẵn sàng, chủ shop có thể **Sao chép tin cọc** và gửi riêng cho đúng khách. Nếu không có HTTPS công khai, dùng **Lưu ảnh QR** hoặc thông tin chuyển khoản đã xác minh của chế độ tại shop. Đơn web tự hiện mã sau khi giữ đủ hàng. Khách chỉ mở liên kết riêng hoặc tra đơn của mình.
2. Trong **Vận đơn**, nhập hãng, mã theo dõi, kiểm tra số cần thu hộ sau khi trừ cọc, rồi lưu. Nếu đơn hoặc tiền cọc thay đổi trước khi gửi thì cập nhật vận đơn và báo cho hãng. Khi bàn giao, nên dùng chính mã vận đơn làm mã phiếu. Mở đơn để soạn, xuất hàng và xác nhận số lượng giao thành công, giao thất bại, trả và kiểm hàng.
3. Trong **Đối soát COD**, chọn một hay nhiều đơn, điền gốc và phí từng dòng. Có thể chia một đơn thành nhiều đợt. Mỗi đợt cần chứng từ riêng. Đối chiếu số ròng, ngày, quỹ và mã thực nhận. Bấm **Xem trước đối soát**. Chỉ khi đã thấy tiền vào tài khoản mới xác nhận ghi. Không ghi lại khoản này ở sổ thu chi hoặc cọc.
4. Với đơn 240.000đ, đã cọc 50.000đ, gốc hãng thu là 190.000đ. Nếu phí 20.000đ thì nhận 170.000đ vào ngân hàng. Cả hai lần thu tăng quỹ 220.000đ. Đối soát không tạo thêm doanh thu bán hàng.
5. Khoản lệch có thể lưu vào **Cần đối chiếu**. Xác minh với hãng hoặc ngân hàng. Nếu đã có chứng từ thì tham chiếu lại, nếu chưa có thì ghi tại nguồn đúng. Nút đánh dấu đã kiểm tra lưu quyết định và người làm, không tự tạo chứng từ tiền. Xem **Lịch sử nhận COD** để kiểm tra các đợt đã ghi.

## Tạm dừng, đối chiếu và khởi động lại

UX-01 FIX-02 giữ schema 013. Các lệnh dưới đây dùng chung khóa shop và khóa yêu cầu của `pay_actions`. Mọi dòng thu vẫn đi qua `makeReceipt` vào `managed_payments`. Cảnh báo và quyết định không phải dòng tiền.

- `manual` gợi ý cọc còn thiếu. Chủ shop xác minh và ghi đúng một giao dịch đến số còn nợ. Sau đủ cọc dùng `additional` trước khi giao. Số vượt nợ vào `pay_events` với số chênh, không cộng sổ.
- `reviewReceipt` xác minh đúng cảnh báo, số tiền và tham chiếu. Kết quả lưu ở `detail.outcome` và `detail.receipt` trong cùng giao dịch. `resolve` với `decision=unrelated` cần xác minh, phiên bản đơn và lý do. Chỉ gửi ghi chú về báo có thì vẫn giữ cảnh báo.
- `continueOrder` cần phiên bản đơn, phiên bản kho, lý do và xác minh. Giờ nhận sau hạn cần `acceptLate`. Chọn `renew` khi chưa nhận nốt chỉ đổi hạn trên lượt giữ sẵn có, lấy số phút theo kho, tối đa 15 phút. Chỉ cấp một yêu cầu cho phần thiếu nếu mã cũ đã dừng. Nhật ký giữ thời điểm ghi tách biệt với lúc tiền về.

### Mốc giữ hàng và báo có

- `ready` cho biết đã đáp ứng chính sách cọc. `review` còn bật khi bất kỳ báo có nào chưa xác minh, kể cả thiếu webhook. Khi đã qua hạn và còn cảnh báo, dùng `continueOrder` với từng `eventId`, kể cả khi `missing=0`. Khi còn hạn, dùng `reviewReceipt`. Tab chủ shop theo dõi `pendingCount` để nhận biết báo có mới khi phiên bản đơn chưa đổi.
- Trong giao dịch có khóa, `finishDeposit` gỡ hạn cho đơn đã xác nhận, còn giữ hàng, đã thực nộp đủ cọc và hết đối chiếu. Đơn web tạm chỉ chuyển sang đã xác nhận và xếp in một lần. Hạn kho đang lưu được ưu tiên. Nếu đã gỡ hạn và có cảnh báo đến sau, so giờ nhận với `pay_qr.snapshot.holdEnd` của yêu cầu cọc gần nhất. Hạn QR chỉ giới hạn thời gian dùng mã.
- Đơn cũ còn hạn quá khứ chỉ được ghi thêm khi đã đủ cọc từ trước lệnh, đơn còn giữ đủ từng SKU và không vướng chứng từ hoàn, giao hay đối chiếu. Miễn cọc không chứng minh đã nộp đủ. Đọc báo cáo và xem đơn giữ nguyên dữ liệu. Sau khi đổi số nợ, kiểm tra cả phiên bản lẫn số thu hộ trên vận đơn trước khi giao. [Ca kiểm thử và bằng chứng](../../docs/UX_01_FIX_02_KIEM_THU.md)

- Để dừng cấp mới, tắt **Tự động tạo yêu cầu cọc cho đơn mới** rồi lưu chính sách. Giữ kết nối đối chiếu cho các mã đã phát. Nếu đổi ngân hàng hoặc kênh, kiểm tra toàn bộ mã tồn trước khi chuyển. Không dùng một kênh khác để thu khi yêu cầu đầu còn chưa rõ.
- Hệ thống ghi yêu cầu `deposit` trong `pay_qr` cùng giao dịch giữ hàng. Tiến trình cấp mã chạy sau khi lưu. Mỗi yêu cầu gắn với số đã nhận, số cọc, chính sách, đơn, lượt giữ, tài khoản và hạn gốc. Mở lại trang không phát mã. QR hết hạn sau tối đa 15 phút và không vượt hạn giữ. Sửa liên hệ đơn thuần vẫn giữ mã nếu các điều kiện thu còn khớp.
- Khi khởi động lại, việc chưa gọi cổng được lấy tiếp. Sau khi đã nhận việc payOS, tiến trình chỉ tra định danh cũ. Khi mất kết nối, thời gian chờ tăng dần, tối đa 7 lượt tra liên tiếp chưa rõ trước khi cần chủ shop kiểm tra. Chỉ tự ghi khi kết quả có chữ ký khớp mã liên kết, số tiền, tài khoản, thời gian và duy nhất một giao dịch VND hợp lệ. Trạng thái PAID, URL trở về hoặc ảnh giao dịch riêng lẻ không đủ chứng minh đã nhận tiền.
- Khi một lần tra cọc payOS trả nhiều dòng, cả thao tác tra tay và tác vụ nền đều chuyển sang đối chiếu. Kiểm tra trạng thái, liên kết, tài khoản, tiền VND, mã và giờ nhận từng dòng. Tổng phải bằng số đã trả và số cọc trên yêu cầu, số còn lại trên yêu cầu bằng 0. Nếu dữ liệu thiếu hoặc mâu thuẫn, giữ cảnh báo và ẩn QR. Chữ ký sai cũng khóa yêu cầu ngay khi tra nền.
- Mỗi dòng đủ bằng chứng có một sự kiện chờ xác minh. Định danh dùng kênh, nguồn, yêu cầu, mã chuẩn hóa bằng `managed_transfer_key`, số tiền và giờ nhận tới giây. Giờ gốc được giữ trong nhật ký. Phản hồi đảo thứ tự hay webhook lặp khớp cùng dòng. Thay cảnh báo tổng cũ có lưu người xử lý, thời điểm và liên kết đến các dòng mới. Chủ shop vẫn phải kiểm tra từng khoản khi ghi hoặc nối biên nhận. [Báo cáo và cách thử](../../docs/PAYOS_NHIEU_KHOAN_KIEM_THU.md)
- Chỉ cấp lại trên lượt giữ còn hợp lệ khi chắc chắn mã trước đã đóng và chưa thu. Mỗi lượt giữ với cùng số đã nhận có tối đa 3 lần cấp. Mã thử đã hết hạn không chuyển được tiền nên đơn chat còn đủ điều kiện có thể nhận mã thử mới. Với payOS cần kết quả xác nhận hủy hoặc hết hạn, số đã thu bằng 0 và danh sách giao dịch trống. Tác vụ cấp mã không tự gia hạn giữ, không đổi số tiền hoặc chuyển hướng liên kết cũ sang mã mới.
- **Ảnh VietQR khách đã lưu có thể vẫn chuyển được tiền** dù shop ẩn ảnh, hết hạn hoặc sửa đơn. Không tự cấp ảnh khác khi chưa rõ. Đối chiếu sao kê và liên hệ khách. Việc đánh dấu đã kiểm tra không ghi tiền. Khi có báo có thật, chủ shop ghi biên nhận tại đơn. Trường hợp đã hủy, nhả hàng, hoàn hoặc thừa tiền cần kiểm tra riêng, không tự lấy hàng lại.
- Nếu đã ghi tay, chỉ tự nối báo có vào biên nhận duy nhất đúng tài khoản, tham chiếu chuẩn hóa, số tiền và thời hạn, cùng lượt giữ và chỉ tăng một phiên bản do lần thu đó. Với cọc payOS, giờ tiền về trên biên nhận và thời điểm cổng báo chênh tối đa 60 giây. Sau khi đã cọc đủ, đơn vẫn có thể còn COD. Không yêu cầu khách chuyển thêm theo QR.
- Với DB phục hồi, giữ các yêu cầu chưa rõ ở trạng thái kiểm tra và không chạy tiến trình bán. So chứng từ từ thời điểm bắt đầu sao lưu đến khi dừng máy, kể cả giao dịch đến trễ. Xem [hướng dẫn phục hồi](../../docs/GD4_VAN_HANH.md).

## Kiểm chứng VietQR

Mã chuyển đến tài khoản trong [vietqr.js](vietqr.js) dùng trường 38 cho ngân hàng và tài khoản, trường 53 cho VND, trường 54 cho số tiền và 62/08 cho nội dung riêng từng yêu cầu. [Bộ thử](../../tests/pay/ux-qr.test.js) đối chiếu mẫu động mục 6.3.3 của [NAPAS QR Switching 1.5.2](https://www.kiemtrabank.com/documents/QR_Format_T%26C_v1.5.2_EN_102022.pdf#page=36), đọc lại PNG bằng `jsqr`, giải trường và kiểm CRC độc lập. Không gửi dữ liệu nhận tiền ra dịch vụ tạo ảnh. Đây là kiểm thử định dạng tại máy. Chưa xác minh với ngân hàng, ứng dụng khách hoặc giao dịch thật. Chủ shop cần xác nhận đúng người nhận với ngân hàng trước khi dùng. Tham khảo [dịch vụ NAPAS 247](https://napas.com.vn/dich-vu-chuyen-tien-nhanh-napas-247).

## Đọc trang Tổng quan

- **Tài sản ròng**, quỹ, tiền khả dụng, vốn trong hàng, hạn mức và công nợ là số hiện tại của toàn shop. Vốn đang giao là một phần của tổng vốn hàng. Biểu đồ phân bổ tài sản thể hiện giá trị trước khi trừ nghĩa vụ. Nếu chưa kiểm kê hoặc cấu hình quỹ, kiểm tra **Tài chính** trước khi dùng số liệu.
- **Kết quả kinh doanh** lọc theo ngày, tuần từ thứ Hai, tháng hoặc khoảng ngày theo `Asia/Ho_Chi_Minh`, kênh và phiên. Doanh số đã chốt lấy giá trị hiện tại của những đơn xác nhận trong kỳ và chưa hủy. Doanh thu lấy giá trị giao thành công trừ hàng trả đã duyệt. Thực thu bán hàng lấy tiền trực tiếp và COD ròng sau phí, trừ tiền đã hoàn. Lãi trong kỳ do FIN tính sau vốn đã bán và chi phí.
- Nhấn vào chỉ tiêu để mở danh sách cấu thành rồi xem chứng từ hoặc đơn. Khi lọc riêng từng kênh, đối chiếu thêm dòng **Chưa phân bổ** khi so với tổng. Số chưa biết hiển thị riêng. Dòng hiệu quả có thể báo lãi trước khi hãng chuyển tiền.
- Cảnh báo sắp hết dùng ngưỡng còn bán được tối đa ba món. Danh sách bán chậm chọn SKU còn hàng có tối đa hai món giao thành công trong 30 ngày gần nhất, gồm cả mẫu mới. SKU chưa kiểm kê hiển thị riêng.

## Đường kết nối payOS trên máy chủ

SDK chính thức [@payos/node](https://payos.vn/docs/sdks/back-end/node/) 2.0.6. Tham chiếu [API tạo yêu cầu và trạng thái](https://payos.vn/docs/api/) và [xác minh chữ ký](https://payos.vn/docs/tich-hop-webhook/kiem-tra-du-lieu-voi-signature/). Chưa kiểm chứng dịch vụ thật. Không có bước tự đăng ký webhook hay tự mở cổng.

Theo mặc định, luồng thật bị khóa. Chỉ sau khi chủ shop đã có kênh thanh toán, máy chủ HTTPS được phê duyệt và xác nhận webhook bên nhà cung cấp mới cấu hình các biến môi trường riêng của tiến trình máy chủ. Không đưa giá trị vào Git, trình duyệt, ảnh chụp hoặc log.

| Tên biến | Ý nghĩa |
| --- | --- |
| `PAYOS_ENABLED` | Đặt `1` để cấp mới và tiếp nhận trên đúng DB bán và đúng shop. Khi tắt kênh khách, không cấp mới |
| `PAYOS_RECONCILE` | Đặt `1` để vẫn cho tra cứu, hủy yêu cầu cũ và tiếp nhận webhook khi dừng cấp mới |
| `PAYOS_CHANNEL` | Định danh shop nội bộ, độc lập với kênh nhận đơn |
| `PAYOS_CLIENT_ID`, `PAYOS_API_KEY`, `PAYOS_CHECKSUM_KEY` | Thông tin kênh thanh toán do nhà cung cấp cấp cho máy chủ |
| `PAYOS_ACCOUNT`, `PAYOS_ACCOUNT_NUMBER` | Tên quỹ ngân hàng và số tài khoản để đối chiếu yêu cầu và webhook |
| `PAYOS_PUBLIC_URL` | Địa chỉ gốc HTTPS trùng `SHOP_PUBLIC_URL`, không kèm đường dẫn |

Chỉ định tuyến `POST /payos/webhook` và `GET /payos/return/:token` trên dịch vụ khách nếu sau này được phép triển khai. Không công khai cổng quản lý, Socket.IO hay PostgreSQL. Trang quay lại chỉ tra token ngẫu nhiên phía máy chủ và bỏ qua trạng thái trên URL. Giao dịch có chữ ký hợp lệ nhưng sai nội dung, sai định danh, đến muộn hoặc sau khi đổi tiền, hàng hay lượt giữ cần đối chiếu.

Để chỉ đối chiếu qua payOS, đặt `PAYOS_ENABLED=0` và `PAYOS_RECONCILE=1` ở tiến trình dịch vụ rồi khởi động lại có kiểm soát. Giữ đúng thông tin kết nối trước đó. Dùng **Tra lại từ payOS** cho yêu cầu chưa rõ. Xem [quy trình nhận tiền, đối soát và chốt ngày](../../docs/GD4_TIEN.md).

## Kiểm thử

Chạy `node --test tests/pay/pay.test.js tests/pay/ux-qr.test.js tests/report/report.test.js` trên Node 24 sau khi đã tích hợp đủ migration đến 013. Mặc định dùng dữ liệu giả trong RAM. Kiểm thử HTTP dùng SDK ký và xác minh cục bộ trên cổng loopback ngẫu nhiên. Kiểm thử sự cố cấp mã, tra và hủy dùng phản hồi giả tại máy. Dùng lệnh kiểm thử PostgreSQL theo README của dự án để đối chiếu lại trên `shop_tests` riêng.
