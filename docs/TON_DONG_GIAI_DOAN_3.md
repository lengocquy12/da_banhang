# Giai đoạn 3 · Việc còn lại khi dùng thử

**25/12/2026** — [Bản giai đoạn 4](KIEM_THU_GIAI_DOAN_4.md) đã bổ sung hạn mức COD theo giờ, tự cập nhật Đầu ca và danh sách đơn, xem trước và giảm dung lượng ảnh. Tổng quan vẫn có thể cần mở lại sau khi ghi từ tab khác. Bảng dưới giữ nguyên kết quả tại thời điểm giai đoạn 3.

Cập nhật ngày 24/12/2026. Các ghi nhận sau áp dụng cho [bản thực hành](./KIEM_THU_GIAI_DOAN_3.md). Chỉ dùng dữ liệu giả. Đơn, tồn hoặc tiền sai phải dừng thao tác liên quan và đối chiếu chứng từ ngay.

## PAY-01 · COD FIX-01 đã sửa trong bản thực hành

Khi nhập bù trước lần giao cuối, ứng dụng kiểm tra số còn thu ở giây thực nhận và ở từng đợt đối soát sau đó. Số gốc trước phí đã phân bổ được trừ đúng một lần. Nếu một dòng vượt hạn mức, cả đợt bị chặn. Gửi lại chứng từ hợp lệ giữ nguyên quỹ và số dư.

Trước khi chạy hồi quy, đã rà soát chỉ đọc 44 dòng phân bổ ở `shop_tests` và 1 dòng ở `shop_practice` trong `da_banhang_phase3_test`. Không phát hiện mã chứng từ cũ cần đối chiếu về mốc nhận COD. Bản vá áp dụng cho yêu cầu mới. Không thay đổi ngày, xóa hoặc bù chứng từ cũ. Chưa kiểm tra dữ liệu bán.

## Tiện ích cần cải thiện

| Tái hiện | Ảnh hưởng | Cách dùng hiện tại | Phụ trách |
|---|---|---|---|
| Chọn giờ nhận trước chuyến giao cuối rồi nhập số COD vượt hạn mức tại giờ đó | Thấp. Cảnh báo chỉ ra đơn và mốc cần kiểm tra. Số còn thu trên vận đơn là số hiện tại, chưa hiển thị riêng mức tối đa ở giây đã chọn | Mở Lịch sử nhận COD, so lại giờ giao, cọc và gốc từng đợt. Căn cứ chứng từ để sửa giờ hoặc số tiền rồi xem trước lại | D · Thanh toán |
| Giữ trang Đơn hàng hoặc Tổng quan mở rồi gửi một giỏ mới từ tab khách | Thấp. Danh sách đã mở có thể vẫn đang hiển thị lần đọc trước | Bấm Làm mới hoặc mở lại mục. Tra yêu cầu cũ trước khi bấm gửi lần nữa | A · Quản lý |
| Tạo nhiều vòng vốn rồi vào Thực hành | Thấp. Danh sách shop dài, chưa đặt tên tùy chọn hay ẩn bài cũ | Phân biệt bằng thời điểm và mã phiên, lưu đường dẫn cần giữ | A · Thực hành |
| Lọc bán chậm ngay sau khi nhập mẫu mới | Thấp. Mẫu vừa nhập cũng có thể hiện ở đây do chưa có nhiều lượt giao | Kiểm tra ngày nhập và số giao 30 ngày. Ngưỡng hiện tại là tối đa 2 món giao, sắp hết là còn tối đa 3 món bán được | D · Báo cáo |
| Chọn ảnh lớn cho sản phẩm hoặc ảnh có nhiều chi tiết | Thấp. Trình duyệt có thể yêu cầu giảm ảnh để lưu | Cắt gọn ảnh, dùng JPG, PNG hoặc WebP dưới 8 MB và kiểm tra sau khi lưu | C · Website |
| Xem hạn mức ngay khi chưa khai báo quỹ | Cần cấu hình của chủ shop. Hạn mức chưa có căn cứ | Vào Tài chính → Quỹ, nhập số đầu kỳ, dự phòng và tỷ lệ đủ 100%, xem trước rồi lưu | B · Tài chính và chủ shop |

## Điều kiện trước khi chuyển sang bán

- **Máy in và LIVE.** Cần thử máy thật theo [hướng dẫn PRINT](./PRINT_02_MAY_IN.md), kiểm tra đúng máy, khổ giấy, một lần in cho mỗi xác nhận và thời gian nhận bình luận của kênh thật. Nhóm A phụ trách cùng shop.
- **Website và Zalo.** Cổng khách hiện chỉ dùng trên máy phát triển, liên kết chưa mở được trên điện thoại khác. Cần địa chỉ HTTPS, triển khai riêng dịch vụ khách và rà chính sách quản lý dữ liệu khách trước khi chia sẻ. Web không tự gửi tin Zalo. Nhóm C phụ trách.
- **Thanh toán.** Bản thực hành vô hiệu hóa webhook thật. Cần kênh payOS được phép dùng, địa chỉ HTTPS và quy trình đối chiếu ngân hàng để kiểm chứng. Chưa có kết nối tự động với hãng vận chuyển. Chủ shop và nhóm D xác nhận dịch vụ, kiểm tra thủ công từng đợt trước khi ghi.
- **Vận hành.** Quyền thiết bị hiện dành cho máy local, chủ shop cần quản lý người có quyền dùng PowerShell và thư mục dự án. Tài khoản, định tuyến công khai và bản chạy bán đa kênh cần được duyệt và cấu hình riêng. Không dùng dữ liệu hoặc quyền thiết bị thực hành cho bán thật. Chủ shop và A/B phải đối chiếu kiểm kê, sao lưu và thử phục hồi trước khi chuyển.
