# Tiem Sua Kid · Kiểm kê, nhận tiền và chốt ngày

UX-01 dùng [migration 013](../migrations/013_deposits.sql), giữ lịch sử 012 và yêu cầu thu cũ. Chỉ chủ shop được ghi tiền, thay đổi mức cọc, miễn cọc có lý do và mở sổ. Bản nghiệm thu chỉ dùng QR mô phỏng. Không chuyển tiền thật.

**Cài đặt → Cọc và thanh toán** · Chọn số đồng nguyên dương, kiểm tra ví dụ, xác minh tài khoản của shop và kênh nhận. Bật tự tạo yêu cầu trước khi chốt. Mỗi đơn giữ mức cọc tại thời điểm giữ hàng. Tạm dừng cấp mới khi cần, tiếp tục xử lý giao dịch đã phát hành. Đọc [điều kiện của từng kênh](../lib/pay/README.md).

## Trước đơn đầu tiên

1. Chốt tồn theo từng SKU, kể cả hàng đã bàn giao còn thuộc shop. Đối chiếu vốn nhập và công nợ. Giữ giá vốn chưa biết ở trạng thái chưa rõ.
2. Vào **Tài chính → Kiểm kê đầu kỳ**. Chọn giờ Việt Nam sau chứng từ mới nhất đã tính. Đếm tiền mặt và từng tài khoản. Khi kê khai từng tài khoản, số ngân hàng lấy từ tổng các dòng đó.
3. Đối chiếu các mã đơn, tiền khách ứng, tiền phải hoàn, COD, nợ nhà cung cấp và các khoản khác. Nhập riêng vốn gốc, tổng đã góp thêm và tổng đã rút. Mốc 10 triệu chỉ phục vụ tính lãi tích lũy. Không cộng mốc này lần nữa vào tiền thực.
4. Dùng **Xem trước** để kiểm tra tài sản ròng, dữ liệu thiếu và danh sách chứng từ đã gồm trong số kiểm kê. Ghi chú chênh lệch. Nếu có giao dịch mới, cập nhật số đếm rồi xem lại. Chỉ xác nhận một lần. Sổ loại trừ các khóa chứng từ đã tính, kể cả cùng giây với một phiếu mới.
5. Trong **Quỹ**, chủ shop nhập ngân sách và tỷ lệ đủ 100% cho năm quỹ, dự phòng và khoản sắp chi. Chưa đủ căn cứ thì để trống hạn mức. COD đang chờ không tăng tiền khả dụng. Rút vốn làm giảm quỹ và tài sản ròng, giữ nguyên lãi kỳ.

## Nhận tiền

- **Tự động** · Web, LIVE, Zalo và đơn nhập tay dùng chung công thức. QR chỉ thu phần cọc thiếu. Đơn 240.000đ đã cọc 50.000đ còn 190.000đ giao hãng thu. Thêm món 60.000đ trước giao thì thu hộ 250.000đ. Sửa cả vận đơn hãng nếu đã phát hành. Không ghi tiền lại ở sổ khi đã có chứng từ.
- **Chuyển khoản thủ công** · Mở đúng đơn và phần **Đã nhận chuyển khoản · Ghi tay**. Kiểm tra sao kê, tài khoản, số thực nhận, mã, giờ và xác nhận một lần. Ảnh QR đã lưu có thể còn dùng được. Nếu sai, thiếu hoặc nhiều giao dịch, mở **Cần đối chiếu** trước khi tiếp tục. Đánh dấu đã kiểm tra không sinh biên nhận.
- **Trả trước thêm** · Một lần chuyển là một giao dịch. Sửa số điền sẵn thành số đã về tài khoản. Sau đủ cọc, trước giao, dùng **Khác → Ghi khoản khách chuyển thêm**. Xem số COD mới và sửa ở hãng lẫn trên đơn, kể cả 0đ. Khoản vượt nợ lưu để kiểm tra riêng, không tách tiền, không tự hoàn.
- **Qua hạn cũ** · Nếu đã đủ cọc, vẫn giữ đủ hàng và hết cảnh báo, chủ shop vẫn ghi được lần chuyển mới trước bàn giao. Kiểm tra bill cũ với COD mới. Hệ thống không tự in lại.
- **Nhiều báo có** · Đối chiếu từng mã theo sao kê. Mở **Xác minh khoản chuyển này** cho từng khoản. Sau hạn, khi còn một khoản, mở **Tiếp tục đơn**. Kiểm tra số tiền, tài khoản, giờ thực nhận và hàng giữ. Xác nhận riêng từng khoản muộn. Chỉ chọn **Khoản này không thuộc đơn** khi đã xác minh và có lý do. Đợi hết cảnh báo trước khi soạn, không nhắc khách chuyển thêm trong lúc đối chiếu.
- **Một mã payOS có nhiều lần chuyển** · Bấm **Tra lại mã cũ trên payOS** nếu còn cảnh báo. Với GD-A 20.000đ và GD-B 30.000đ, so từng dòng với sao kê. Nếu đã ghi tay GD-A, xác minh lại đúng mã để nối biên nhận cũ. Chỉ ghi GD-B một lần. Không nhập thêm tổng 50.000đ. Đơn 240.000đ còn thu hộ 190.000đ.
- **Chưa tách được từng khoản** · Nếu chữ ký, tài khoản, số tiền, mã hoặc giờ nhận chưa khớp, dừng giao và tra lại yêu cầu gốc. Đừng chọn “không thuộc đơn” để bỏ qua cảnh báo tổng. Khi tra được đủ chứng từ, kiểm tra từng mã ngay trong đơn. Nếu kho đã nhả, kiểm tra thực tế trước khi xử lý riêng. [Tình huống và ảnh thử](PAYOS_NHIEU_KHOAN_KIEM_THU.md)
- **Đối chiếu tại đơn** · So đúng tài khoản, mã, giờ và số thực nhận. Chọn **Xác minh khoản chuyển thuộc đơn** nếu khớp. Hệ thống liên kết biên nhận đã có hoặc ghi một lần. Chỉ chọn **Khoản này không thuộc đơn** sau khi xác minh và ghi rõ căn cứ. Nhập ghi chú riêng vẫn giữ cảnh báo.
- **Hết hạn cọc dở** · Vào **Tổng quan → Cần đối chiếu** và mở đơn. Kiểm hàng còn giữ. **Tiếp tục đơn** cho phép ghi theo giờ thực nhận, ghi lý do và xác nhận riêng nếu tiền về sau hạn. Nếu chưa nhận nốt, chỉ giữ tiếp khi chắc chắn mã cũ đã dừng. Mã mới chỉ thu phần thiếu. Ảnh VietQR đã lưu có thể vẫn dùng được. Nếu chưa rõ kết quả payOS, tra lại mã cũ trước. Khi không tiếp tục, hủy đơn và ghi hoàn theo biên nhận gốc sau khi thực trả.
- **Ghi tay trước webhook** · Hệ thống chỉ tự nối khi cùng đơn, tài khoản, mã, số tiền, thời gian, lượt giữ và thay đổi duy nhất là biên nhận hợp lệ. Đủ cọc nhưng còn COD vẫn được công nhận. Chỉ đóng cảnh báo thiếu webhook tương ứng. Không dùng trang quay về làm căn cứ nhận tiền.
- **Khách** · Khi đủ cọc, trang ẩn QR và tiếp tục cập nhật số cần trả nếu còn COD. Khi đang đối chiếu, khách thấy hướng dẫn dừng chuyển tiền. Sau khi giữ tiếp, chỉ trang tra đơn nhận mã mới. Liên kết QR cũ không chuyển hướng. Nếu mở trang lâu, bấm **Xem trạng thái**. Chỉ chủ shop có thể chia sẻ tin cọc riêng. Mã số dư GD4 cũ được đối chiếu theo quy tắc gốc.
- **Mất phản hồi.** Mở lại yêu cầu cũ và chọn **Tra lại từ payOS**. Chỉ một giao dịch khớp toàn bộ mới có thể tạo biên nhận. Nếu tạo mã gặp sự cố, hệ thống tra theo mã đã lưu và chỉ hủy liên kết chưa thu đã đối chiếu. Chưa xác minh được thì không tạo mã mới. Đơn, cọc hoặc lượt giữ thay đổi sẽ khóa mã trong ứng dụng. Người đã giữ ảnh cũ vẫn có thể chuyển tiền. Đối chiếu kỹ tiền muộn.
- **Cần đối chiếu.** So mã đơn, mã giao dịch, tài khoản nhận, số tiền, thời điểm và chứng từ gốc. Nếu đã ghi, lưu kết quả kiểm tra kèm tham chiếu. Nếu chưa có, ghi một lần tại nguồn tương ứng. Đánh dấu đã kiểm tra không tự tăng tiền. Khi mất mạng hoặc máy tắt, sau khi khởi động lại cần tra từng yêu cầu chưa xong trước khi cấp mã mới.
- **COD.** Lưu hãng và vận đơn trước khi giao. Đối soát theo gốc trước phí, phí từng đơn và tiền ròng thực nhận. Xem từng dòng cả số dư hiện tại lẫn mức tối đa tại giây muốn ghi. Nếu một dòng vượt, cả đợt bị chặn. Kiểm tra ngày giờ giao, cọc, các lần thu, hàng trả và khoản hoàn. Trong **Lịch sử nhận COD**, nút xuất danh sách cần rà soát chỉ đọc dữ liệu. Những dòng cùng giây có thể cùng được liệt kê khi vượt hạn mức lũy kế. Không tự sửa ngày cũ.
- **Tự thử không dùng tiền thật.** Tạo mã trên bản nghiệm thu, chọn tình huống **Có tiền nhưng thiếu webhook**. Mở lại yêu cầu và tra từ cổng mô phỏng. Tra lại hoặc gửi lại cùng tham chiếu và kiểm tra đơn chỉ có một biên nhận.

## Cuối ngày

Mở **Tài chính → Chốt ngày**, chọn ngày Việt Nam và đối chiếu từng quỹ theo số đầu ngày, thu, chi, chuyển quỹ, hoàn, tiền chủ rút và số theo sổ. Nhập số thực đếm và ghi chú nếu lệch. Mở từng chứng từ, kiểm tra COD, hàng đang giao, đơn chưa xong và khoản chờ đối chiếu. Các mục ghi *hiện tại* phản ánh tình trạng lúc xem, tách khỏi số cuối ngày đã chọn.

**Lưu kiểm đếm** chỉ thêm một lần kiểm đếm vào nhật ký. Không có khoản thu chi bù tự động. Nếu phát sinh chứng từ ghi muộn, xem lại cảnh báo và mã nguồn bổ sung rồi lưu lần đếm mới. Bảng CSV có thể xuất trước khi lưu hoặc xuất lại từ từng lần đếm. Giữ tệp ở nơi riêng của chủ shop.

## Điều kiện bật payOS thật

Dùng đúng kênh thanh toán, quỹ nhận và HTTPS công khai đã kiểm tra. Cấu hình riêng ở máy chủ theo [biến môi trường](../lib/pay/README.md). Địa chỉ gốc `PAYOS_PUBLIC_URL` phải khớp `SHOP_PUBLIC_URL`. Chỉ chuyển tiếp `POST /payos/webhook` và `GET /payos/return/:token` ngoài các đường cửa hàng đã duyệt. Không ghi log đường dẫn chứa token, nội dung webhook hoặc khóa. Không tự đăng ký webhook. Xem chẩn đoán sau mỗi lần khởi động.

| Cấp mới | Nhận và tra lại | Cấu hình |
| --- | --- | --- |
| Tắt | Tắt | `PAYOS_ENABLED=0`, `PAYOS_RECONCILE=0` |
| Tắt | Bật | `PAYOS_ENABLED=0`, `PAYOS_RECONCILE=1`, giữ nguyên cấu hình kênh và HTTPS |
| Bật | Bật | `PAYOS_ENABLED=1`, `SHOP_WEB_ENABLED=1`, đủ khóa và đúng shop |

Khi dừng cấp mới, yêu cầu đã phát hành có thể vẫn còn hiệu lực. Đối chiếu hết các khoản treo trước khi tắt tiếp nhận. Kênh web tắt cũng chặn cấp mới. Kiểm chứng với webhook, một giao dịch có phép và sao kê ngân hàng trước khi cho khách dùng. Chưa có xác nhận này thì tiếp tục COD hoặc chuyển khoản thủ công.

Đối chiếu kỹ thuật với [SDK Node.js của payOS](https://payos.vn/docs/sdks/back-end/node/) và [API yêu cầu, hủy, tra cứu, webhook](https://payos.vn/docs/api/). Bản tích hợp dùng SDK 2.0.6 kiểm tra chữ ký cả webhook lẫn phản hồi API. Tra cứu chỉ kế thừa VND từ liên kết đã xác minh khi tạo, yêu cầu khớp mã liên kết, tài khoản và một dòng giao dịch đủ tiền. Dữ liệu mẫu kiểm tra webhook và tham số trang quay về không tạo biên nhận. Chưa thử chuyển tiền qua dịch vụ thật.
