# Đầu ca, nhận đơn và in bill

## Trước khi nhận đơn

1. Đọc nhãn ở đầu trang và kiểm tra đúng tài khoản, shop. Trong **Nghiệm thu · Dữ liệu giả**, chỉ nhập thông tin giả. Bình luận LIVE, thanh toán và máy in đều được mô phỏng. Không gửi liên kết thử cho khách.
2. Vào **Tổng quan → Việc hôm nay**. Chọn số đơn cần xử lý, chờ cọc, cần soạn hoặc bàn giao. Mở cảnh báo để xem đúng đơn. Lượng còn bán đã trừ hàng giữ. Kiểm tra lệnh in cần đối chiếu trước khi in lại.
3. Xem **Kết nối tại shop**. Chủ shop vào **Cài đặt → Vận hành** để kiểm tra lại máy và bản sao lưu. Nếu chưa mở kho, phải kiểm đếm và xác nhận tồn trước khi chốt. Chỉ chủ shop xem được vốn, công nợ và tiền COD chưa về. Tiền COD đang chờ chưa thể dùng để chi.

## Nhận và chốt

- **Website** · Đặt hàng thành công tự giữ toàn bộ giỏ tối đa 15 phút và cấp QR cọc. Thời gian giữ có thể ngắn hơn theo cấu hình kho. Web chờ cọc chưa in và chưa được soạn. Có báo có đã xác minh hoặc miễn cọc hợp lệ, hệ thống mới xác nhận một lần. Hết hạn chưa có tiền hoặc tín hiệu chuyển, hệ thống nhả hàng.
- **Zalo và nhập tay** · Vào **Bán hàng**, chọn nguồn và tìm món. Dán liên hệ từ tin riêng rồi rà soát. Dùng **Lưu nháp** nếu chưa đủ địa chỉ. **Sao chép liên kết giỏ** chỉ dành cho khách muốn tự đặt. Tránh vừa chốt tại shop vừa gửi giỏ cho cùng một yêu cầu. Zalo vẫn dùng được khi tạm dừng nhận giỏ web.
- **TikTok LIVE** — Chủ shop bấm **Kết nối**. Kênh ngoài shop chỉ dùng để xem. Với tin nhiều món, mở **Xem phiếu** để bổ sung phần thiếu hoặc chọn **Tạo đơn nháp** khi các dòng đã đúng. Kiểm tra mua thêm khi khách lặp nội dung. Cùng ID tin đã lưu không tạo đơn mới. Đơn vẫn ở trạng thái nháp cho tới khi người bán xác nhận.
- **Chốt** · Kiểm tra người nhận, điện thoại, địa chỉ, từng màu, size, số lượng và giá. Bấm **Xác nhận đơn** để lưu liên hệ, giữ hàng, chuẩn bị QR và xếp một bill nếu bật tự in. Nếu giá hoặc mức cọc đổi, so lại trước khi gửi. Không giữ một phần khi thiếu hàng. Chủ shop dùng **Sao chép tin cọc** rồi gửi đúng người. Tìm lại đơn theo mã, tên, điện thoại, SKU hoặc vận đơn.
- **Soạn và giao** · Đủ cọc mới soạn. Sau kiểm hàng bấm **Đã soạn đủ**, điền hãng và quét mã ngay tại đơn, đối chiếu số phải thu. Dùng **Ghi bàn giao** lúc giao thật, **Ghi giao thành công** khi có bằng chứng khách nhận. Với giao một phần hoặc trả hàng, thao tác từng dòng. Giữ riêng lúc nhận kiện, kiểm tốt hoặc lỗi, duyệt số tiền và hoàn từ chứng từ gốc. Chỉ đối soát COD khi đã thực nhận từ hãng.
- **Bill** · Vào **Cài đặt → Máy in bill**. Tiền cọc đến khi lệnh còn chờ có thể cập nhật đúng lệnh đó. Khi đã gửi, chưa rõ kết quả hoặc có thay đổi khác, kiểm tra thủ công. Bill trước cọc có nhãn **Chờ cọc**. Số tiền trên vận đơn đã kiểm tra tại thời điểm giao mới là số cần thu.
- **Tiền đổi sau khi gửi bill** · Người soạn xem cảnh báo tại đơn, so với biên nhận và sửa thu hộ ở hãng. Chủ shop lưu lại vận đơn đúng số, kể cả 0đ, trước khi bàn giao. Ghi thêm tiền hoặc tiếp tục đơn cọc dở không tạo bill thứ hai.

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
