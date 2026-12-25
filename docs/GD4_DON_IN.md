# Đầu ca, nhận đơn và in bill

## Trước khi nhận đơn

1. Đọc nhãn ở đầu trang và kiểm tra đúng tài khoản, shop. Trong **Nghiệm thu · Dữ liệu giả**, chỉ nhập thông tin giả. Bình luận LIVE, thanh toán và máy in đều được mô phỏng. Không gửi liên kết thử cho khách.
2. Vào **Đầu ca**. Bấm **Chờ xác nhận**, **Chờ soạn** hoặc **Sẵn sàng giao** để mở danh sách tương ứng. **Hàng sắp hết** liệt kê từng SKU còn tối đa 3 món có thể bán sau khi trừ phần đã giữ. **Kiểm tra in** liệt kê các lệnh cần đối chiếu.
3. Xem **Kết nối tại shop**. Chủ shop vào **Vận hành** để kiểm tra lại máy và bản sao lưu. Nếu chưa mở kho, phải kiểm đếm và xác nhận tồn trước khi chốt. Chỉ chủ shop xem được vốn, công nợ và tiền COD chưa về. Tiền COD đang chờ chưa thể dùng để chi.

## Nhận và chốt

- **Website** — Khi mở đầu ca hoặc danh sách đơn, dữ liệu được đọc lại khoảng 5 giây một lần và khi nối mạng lại. Có thể bấm **Làm mới**. Lọc theo kênh, trạng thái, phiên LIVE hoặc gõ mã đơn, người nhận, tên sản phẩm hay SKU. Đơn mới có màu nền riêng. Thanh tìm kiếm và vị trí cuộn được giữ khi mở đơn rồi trở về danh sách trong cùng trang.
- **Zalo** — Chọn **Tạo đơn Zalo**, bổ sung từng món, số lượng và liên hệ. **Sao chép liên kết giỏ** chỉ sao chép giỏ. Nhân viên tự quyết định có gửi cho khách hay không. Liên kết tại máy chỉ dùng được tại máy. Vẫn nhập được đơn Zalo khi đóng nhận giỏ website.
- **TikTok LIVE** — Chủ shop bấm **Kết nối**. Kênh ngoài shop chỉ dùng để xem. Với tin nhiều món, mở **Xem phiếu** để bổ sung phần thiếu hoặc chọn **Tạo đơn nháp** khi các dòng đã đúng. Kiểm tra mua thêm khi khách lặp nội dung. Cùng ID tin đã lưu không tạo đơn mới. Đơn vẫn ở trạng thái nháp cho tới khi người bán xác nhận.
- **Chốt** — Đọc kỹ tên người nhận, số điện thoại, địa chỉ, từng màu, size, số lượng và giá. Bấm **Lưu liên hệ** nếu có sửa. Nếu tồn hoặc giá đã đổi, kiểm tra dòng bị báo lỗi và trao đổi lại với khách. Chỉ bấm **Xác nhận đơn** một lần. Khi thành công, mọi SKU được giữ cùng lúc và chỉ có một lệnh in cho cả đơn nếu tự in đang bật. Thiếu một món thì cả đơn vẫn là nháp, chưa giữ món nào.
- **Soạn và giao** — Bấm **Bắt đầu soạn**, kiểm đủ từng dòng rồi bấm **Sẵn sàng giao**. Chủ shop vào **Vận đơn, QR và COD** để ghi hãng, mã vận đơn và số cần thu sau cọc. Mở lại chi tiết, kiểm tra chứng từ rồi **Ghi bàn giao**. Chỉ **Ghi giao thành công** khi khách đã nhận toàn bộ phần đang giao. Giao một phần hoặc trả hàng cần xử lý từng dòng trong **Xử lý đơn, giao và in**. Sau khi tiền về, đối chiếu **Thanh toán → Đối soát COD** với tiền thực nhận và phí hãng.

## Máy in và sự cố

**Tắt tự in của FLive trước khi bật tự in tại đây.** Mẫu bill vận hành có tên, điện thoại và địa chỉ giao. Chọn lại máy và xác nhận tờ thử một lần cho mẫu mới, kể cả khi trước đây đã cấu hình bill khác. Giữ phiếu ngoài tầm nhìn của khách khác. Chỉ chủ shop đổi máy và in lại.

1. Tại máy Windows chạy ứng dụng, dùng `npm.cmd run printer:build`, sau đó `npm.cmd run printer:doctor` để kiểm tra hàng đợi và driver. Nếu không thấy thiết bị, kiểm tra cáp hoặc kết nối mạng, quyền của tài khoản Windows, **Printers & scanners** và dịch vụ **Print Spooler**. Chưa có máy thì tiếp tục dùng mô phỏng. Không chọn một máy mặc định khác để thay thế.
2. Khi được phép thử giấy thật, xem [hướng dẫn máy in](PRINT_02_MAY_IN.md). Chọn đúng máy và khổ 58 hoặc 80 mm trong **Máy in bill**, bấm **In thử**. Sau khi kiểm tra dấu tiếng Việt, hai mép và độ rõ, đánh dấu xác nhận, bật **Tự in khi xác nhận** và **Lưu cài đặt**. Khi đổi máy, driver hoặc khổ giấy, kiểm tra lại bằng tờ thử mới.
3. **Windows đã nhận** chỉ xác nhận hàng đợi nhận lệnh. Kiểm tra giấy tại máy. Hết giấy hoặc mất điện thì xử lý thiết bị rồi xem lại lệnh gốc. **Tạm dừng tự in** không thu hồi lệnh Windows đã nhận. Hủy đơn còn chờ gửi sẽ ngăn phát bill cho đơn đó. Nếu đơn đổi nội dung, tiền hoặc liên hệ trước lúc gửi, đối chiếu bản hiện tại với lệnh cũ.
4. Nếu trạng thái **Chưa rõ kết quả**, so sánh mã đơn, phiên bản, giấy đã ra và hàng đợi Windows với **Lịch sử in**. Ứng dụng không tự gửi lại khi chưa chắc kết quả. Chỉ dùng **In lại** khi đã kiểm tra và ghi lý do. Tờ mới có nhãn **BẢN IN LẠI**. Ghi cọc, vận đơn hoặc nhận giao dịch tự động không tạo thêm bill.
5. Nếu mất mạng sau khi bấm ghi, giữ nguyên nội dung, chờ nối lại rồi đọc trạng thái đơn, hàng giữ và lịch sử in. Đơn đã chốt thì không tạo bản mới. Nếu một tab vừa ghi, đọc bản mới và đối chiếu phần đang nhập trước khi lưu tiếp. Đừng ghi tiền chỉ dựa vào ảnh chụp từ khách.

Cuối ngày, kiểm tra đơn chưa giao, tiền hãng chưa chuyển, mọi khoản **Cần đối chiếu**, lệnh in chưa rõ và hàng hoàn trước khi chốt sổ. Kiểm tra bản sao lưu và thời điểm thử phục hồi gần nhất trong **Vận hành**. Nếu cần phục hồi, giữ riêng chứng từ mới phát sinh để đối chiếu. Không ghi đè dữ liệu đang bán bằng bản cũ.

## Kiểm tra kỹ thuật

Chạy `node --test tests/phase4/orders.test.js` với Node 24 và PGlite mặc định. Các ca 02, 03 và phần in của 09 dùng dữ liệu giả, máy in mô phỏng và hai bên cùng tranh món cuối. Bộ kiểm thử PostgreSQL chung sử dụng hai kết nối đến schema kiểm thử. Đặt `GD4_SHOTS=1` khi cần lưu ảnh Chrome 375 px và 1366 px tại `test-results/gd4`. Kết quả mô phỏng không xác minh được máy FLive thật hay giấy đã ra.
