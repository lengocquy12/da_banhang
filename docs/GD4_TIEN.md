# Góc Shop · Kiểm kê, nhận tiền và chốt ngày

Áp dụng từ migration [012](../migrations/012_pay_fin.sql). Chỉ tài khoản chủ shop được ghi tiền và mở sổ. Kiểm tra nhãn môi trường. Mọi mã QR trên bản thực hành và nghiệm thu đều là mô phỏng. Không chuyển khoản theo mã thử.

## Trước đơn đầu tiên

1. Chốt tồn theo từng SKU, kể cả hàng đã bàn giao còn thuộc shop. Đối chiếu vốn nhập và công nợ. Giữ giá vốn chưa biết ở trạng thái chưa rõ.
2. Vào **Tài chính → Kiểm kê đầu kỳ**. Chọn giờ Việt Nam sau chứng từ mới nhất đã tính. Đếm tiền mặt và từng tài khoản. Khi kê khai từng tài khoản, số ngân hàng lấy từ tổng các dòng đó.
3. Đối chiếu các mã đơn, tiền khách ứng, tiền phải hoàn, COD, nợ nhà cung cấp và các khoản khác. Nhập riêng vốn gốc, tổng đã góp thêm và tổng đã rút. Mốc 10 triệu chỉ phục vụ tính lãi tích lũy. Không cộng mốc này lần nữa vào tiền thực.
4. Dùng **Xem trước** để kiểm tra tài sản ròng, dữ liệu thiếu và danh sách chứng từ đã gồm trong số kiểm kê. Ghi chú chênh lệch. Nếu có giao dịch mới, cập nhật số đếm rồi xem lại. Chỉ xác nhận một lần. Sổ loại trừ các khóa chứng từ đã tính, kể cả cùng giây với một phiếu mới.
5. Trong **Quỹ**, chủ shop nhập ngân sách và tỷ lệ đủ 100% cho năm quỹ, dự phòng và khoản sắp chi. Chưa đủ căn cứ thì để trống hạn mức. COD đang chờ không tăng tiền khả dụng. Rút vốn làm giảm quỹ và tài sản ròng, giữ nguyên lãi kỳ.

## Nhận tiền

- **Chuyển khoản thủ công.** Khi ngân hàng đã báo có, ghi đúng đơn, quỹ, giờ và mã giao dịch. Không ghi thêm trong sổ thu chi. Nếu mã thanh toán đã được cấp, kiểm tra trạng thái trước khi ghi tay.
- **Đã nhập tay sau khi cấp QR.** Khi webhook hoặc kết quả tra lại khớp duy nhất một biên nhận đúng đơn, quỹ, mã giao dịch, số tiền và thời hạn, hệ thống dùng lại biên nhận đó nếu đơn vẫn giữ hàng, đã đủ tiền và chỉ thay đổi do lần thu này. Mở **Xem yêu cầu** hoặc **Làm mới** để kiểm tra **Đã nhận**. Chỉ cảnh báo thiếu webhook tương ứng được đóng. Nếu còn cảnh báo, đối chiếu chứng từ gốc trước khi xử lý. Không ghi thêm, yêu cầu khách chuyển lại hoặc xác nhận chỉ vì số còn thu bằng 0đ hay khách đã quay về từ trang thanh toán.
- **Trên máy khách.** Trang tra đơn và liên kết QR riêng kiểm tra lại mỗi 15 giây khi đang mở và còn trong thời hạn gốc. Khách có thể bấm **Xem trạng thái**. Khi hiện **Shop đã nhận tiền**, mã và nút thanh toán đã được ẩn. [Xem tình huống thử và ảnh minh họa](KIEM_THU_GD4_FIX_01_QR.md). Khi thử, dùng quỹ **Ngân hàng mô phỏng** và cùng mã giao dịch ở hai bước.
- **QR.** Chọn đơn xác nhận đang giữ hàng, mở **Thanh toán → Chuyển khoản & QR → Tạo QR**. Số cần thu tính sau cọc. Bấm **Sao chép liên kết** và gửi riêng cho khách. Khách đặt qua web cũng có thể mở từ tra cứu đơn. Không đưa mã, đường dẫn, sao kê hay ảnh QR lên trang công khai.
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
