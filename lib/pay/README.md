# Thanh toán, vận chuyển và báo cáo

Từ migration 012, xem [quy trình nhận tiền, đối soát và chốt ngày](../../docs/GD4_TIEN.md). Chủ shop sao chép liên kết riêng từ yêu cầu QR. Khách dùng liên kết hoặc tra đơn đã xác nhận. Cửa hàng chỉ nhận trạng thái, số tiền, hạn và phương thức thanh toán còn hiệu lực. Khi có cọc, đổi đơn, thay đổi lượt giữ hoặc bàn giao cho hãng, kiểm tra lại trạng thái trước khi tiếp tục.

## Dùng trong bản thực hành

Cần quyền chủ shop để vào **Thanh toán** và **Tổng quan**. Kiểm tra nhãn môi trường ở thanh trên cùng trước khi thao tác. Mọi số tiền nhập là số nguyên đồng. Thời gian nhập theo giờ Việt Nam, gồm giây khi cần phân biệt hai lần ghi gần nhau.

1. Từ đơn xác nhận có giữ hàng, chọn **Vận đơn, QR và COD**. Nếu khách đã cọc, nhập đúng số đã nhận và mã giao dịch ở đơn hoặc mục **Chuyển khoản & QR**. Chỉ ghi ở một nơi.
2. Trong **Vận đơn**, nhập hãng, mã theo dõi, kiểm tra số cần thu hộ sau khi trừ cọc, rồi lưu. Nếu đơn hoặc tiền cọc thay đổi trước khi gửi thì cập nhật vận đơn và báo cho hãng. Khi bàn giao, nên dùng chính mã vận đơn làm mã phiếu. Mở đơn để soạn, xuất hàng và xác nhận số lượng giao thành công, giao thất bại, trả và kiểm hàng.
3. Trong **Đối soát COD**, chọn một hay nhiều đơn, điền gốc và phí từng dòng. Có thể chia một đơn thành nhiều đợt. Mỗi đợt cần chứng từ riêng. Đối chiếu số ròng, ngày, quỹ và mã thực nhận. Bấm **Xem trước đối soát**. Chỉ khi đã thấy tiền vào tài khoản mới xác nhận ghi. Không ghi lại khoản này ở sổ thu chi hoặc cọc.
4. Với đơn 240.000đ, đã cọc 50.000đ, gốc hãng thu là 190.000đ. Nếu phí 20.000đ thì nhận 170.000đ vào ngân hàng. Cả hai lần thu tăng quỹ 220.000đ. Đối soát không tạo thêm doanh thu bán hàng.
5. Khoản lệch có thể lưu vào **Cần đối chiếu**. Xác minh với hãng hoặc ngân hàng. Nếu đã có chứng từ thì tham chiếu lại, nếu chưa có thì ghi tại nguồn đúng. Nút đánh dấu đã kiểm tra lưu quyết định và người làm, không tự tạo chứng từ tiền. Xem **Lịch sử nhận COD** để kiểm tra các đợt đã ghi.
6. Để thử QR, chọn một đơn đang giữ hàng và còn thiếu tiền, vào **Chuyển khoản & QR** rồi tạo mã. Mã thực hành chỉ chứa văn bản thử. Dùng **Mô phỏng webhook** để thử sai số tiền, sai chữ ký, hợp lệ và gửi lại. Có thể tạo mã trước khi sửa hoặc hủy đơn, sau đó mở lại yêu cầu cũ để mô phỏng tiền đến muộn. Chỉ một sự kiện hợp lệ được tạo biên nhận. Giao dịch đã ghi tay hoặc trùng không tăng tiền lần nữa.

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

Chỉ định tuyến `POST /payos/webhook` và `GET /payos/return/:token` trên dịch vụ khách nếu sau này được phép triển khai. Không công khai cổng quản lý, Socket.IO hay PostgreSQL. Trang quay lại chỉ tra token ngẫu nhiên phía máy chủ và bỏ qua trạng thái trên URL. Giao dịch có chữ ký hợp lệ nhưng sai nội dung, sai định danh hoặc đến sau khi đơn thay đổi cần đối chiếu. Hủy hoặc sửa đơn làm vô hiệu mã trong ứng dụng. Nếu khách vẫn chuyển tiền theo mã cũ, không tự giao hoặc giữ hàng lại.

Để tạm dừng cấp mới, đặt `PAYOS_ENABLED=0` và `PAYOS_RECONCILE=1` ở tiến trình dịch vụ rồi khởi động lại có kiểm soát. Rà các yêu cầu chưa hoàn tất và lên lịch đối chiếu thủ công với ngân hàng. Nếu tạo mã mà kết quả trả về không rõ, dùng **Tra lại từ payOS** trước khi cấp mã khác. Không gửi lại yêu cầu tạo thanh toán một cách tự động. COD và chuyển khoản thủ công hoạt động độc lập.

## Kiểm thử

Chạy `node --test tests/pay/pay.test.js tests/report/report.test.js` trên Node 24 sau khi đã tích hợp đủ migration đến 012. Mặc định dùng dữ liệu giả trong RAM. Kiểm thử HTTP dùng SDK ký và xác minh cục bộ trên cổng loopback ngẫu nhiên, không gọi API bên ngoài. Dùng lệnh kiểm thử PostgreSQL theo README của dự án để đối chiếu lại trên `shop_tests` riêng.
