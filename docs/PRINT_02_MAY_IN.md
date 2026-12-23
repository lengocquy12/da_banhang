# PRINT-02 · Thử máy in bill tại shop

**Chưa kiểm chứng máy thật.** Chỉ dùng đơn giả. Đừng bật tự in cùng giao dịch ở cả FLive và ứng dụng này.

## Kiểm tra tại máy chạy ứng dụng

Giải nén `Kiem-tra-may-in.zip` rồi nhấp đúp **Check-Printer.cmd** bên cạnh **Check-Printer.exe**. Tiện ích chỉ đọc, không cần dự án hay Node, không in thử. Nếu Windows chặn, giữ nguyên chính sách. Mở **Settings → Printers & scanners**, xem đúng máy, driver, khổ giấy và trạng thái. Kiểm tra **Print Spooler** trong Services. Khi cần, chủ động in trang thử Windows trên đúng máy.

- USB, LAN, Wi-Fi và Bluetooth đều cần hàng đợi Windows mà tài khoản chạy Node nhìn thấy. Nếu USB ở máy khác, chạy ứng dụng ở đó hoặc dùng hàng đợi được chia sẻ và cấp quyền. Không mở PostgreSQL hay máy in ra Internet.
- Nếu chỉ dùng qua điện thoại hoặc chưa rõ khổ giấy, xem tem máy, trang tự kiểm tra hoặc tài liệu hãng. Driver cần nhận khổ cuộn 58 hoặc 80 mm, chiều dài tùy chỉnh và một bản sao. Nếu báo A4, không chọn máy thay thế để thử.

## Một lần nghiệm thu trên giấy

Tại máy đã có dự án, Node 24, .NET Framework 4.x và DB thử riêng, mở PowerShell trong thư mục dự án. Dùng đúng DB thử đã chuẩn bị, khác `PGDATABASE`. Trên máy bàn giao dùng các lệnh dưới đây.

```powershell
$env:PGTESTDATABASE = 'da_banhang_print02_test'
$env:PRACTICE_PORT = '3009'
npm.cmd run db:check -- --test --practice
npm.cmd run printer:build
npm.cmd run printer:doctor
```

Chỉ tiếp tục nếu kiểm tra đạt 005, build thành công và có đúng máy. Chạy `npm.cmd run practice -- --test-printer`. Mở [trang thử thiết bị](http://127.0.0.1:3009/). **Chế độ này có thể ra giấy thật.** Chạy `npm.cmd run practice` không kèm cờ để chỉ mô phỏng.

1. Vào **Quản lý đơn → Cài đặt → Máy in bill → Làm mới**. Chọn máy và khổ cuộn, bấm **In thử** một lần. Kiểm tra tờ **IN THỬ**, dấu tiếng Việt, 130.000đ và hai mép. Đánh dấu đã kiểm tra, bật **Tự in khi xác nhận** và **Lưu cài đặt**.
2. Đóng bảng quản lý. Chọn **Thử xác nhận và cọc**, mở đơn 3 món và lưu liên hệ giả. Kiểm tra nhãn **THỰC HÀNH**. Chỉ bấm **Xác nhận đơn** một lần. Phải có đúng một bill, không có hộp thoại, tổng 240.000đ, đã nhận 0đ, còn thu 240.000đ.
3. Tải lại trang, ghi cọc giả 50.000đ. Phải còn thu 190.000đ, không ra thêm tờ. Xem **Lịch sử in**. Chọn **Tạm dừng tự in** trong **Máy in bill**, nhấn **Ctrl+C** ở cửa sổ thử thiết bị. Cấu hình thực hành tách riêng với bán hàng.

## Nếu không thấy giấy

Đừng xác nhận đơn lần nữa. Mở **Printers & scanners → máy đã chọn → Open print queue** và đối chiếu mã lệnh trong **Lịch sử in**. **Đã gửi tới Windows** chỉ cho biết Windows nhận lệnh. Khi hết giấy hoặc mất kết nối, khôi phục máy để Windows tiếp tục lệnh gốc. Tạm dừng tự in không thu hồi lệnh đã gửi.

Nếu **Chưa rõ kết quả** hoặc **Cần kiểm tra**, đối chiếu giấy, hàng đợi và phiên bản đơn. Máy mất hoặc đổi driver cần chọn đúng máy và thử lại. Chỉ khi chắc chắn cần thêm bản, chọn **In lại**, ghi lý do và xác nhận đã kiểm tra. Bill mới mang chữ **BẢN IN LẠI**.
