# Phân công song song khi triển khai STOCK-01

Dự án [da_banhang](https://github.com/lengocquy12/da_banhang) · Đối chiếu [lộ trình tại 4d71679](https://github.com/lengocquy12/da_banhang/blob/4d716795c5db68038763a3190283c02054a8f0a7/docs/ROADMAP_Shop_Tre_Em.md)

## Cách giao việc

Giữ nguyên phiên đang làm STOCK-01. Nếu chỉ mở thêm một phiên, chọn **B** để sớm kiểm tra bài toán vốn 10 triệu. Nếu muốn xem trước trải nghiệm mua hàng, mở thêm **C**. Gửi tệp này cho mỗi phiên mới và dùng đúng một dòng dưới đây cho mỗi phiên.

- **Phiên B** — Đọc tệp phân công, thực hiện quy tắc chung và chỉ triển khai mục B. Tự kiểm thử và bàn giao độc lập. Dừng trước khi kết nối dữ liệu thật.
- **Phiên C** — Đọc tệp phân công, thực hiện quy tắc chung và chỉ triển khai mục C. Tự chạy bản xem thử và bàn giao đường dẫn cục bộ. Dừng trước khi kết nối dữ liệu thật.

| Phiên | Kết quả bàn giao ngay | Phần chờ tích hợp |
|---|---|---|
| A · STOCK-01 | Kho theo SKU, phiếu nhập, giữ, xuất, hoàn, giá vốn và 20 ca nghiệm thu theo prompt hiện có | Đối chiếu số đếm với chủ shop trước khi bật kho bán thật |
| B · Chuẩn bị FIN-01 | Mã tính vốn, thu chi, công nợ và bộ kiểm thử với dữ liệu giả | Nối phiếu kho, đơn, cọc, sổ giao dịch và số dư đầu kỳ |
| C · Chuẩn bị WEB-01 | Giao diện chọn đồ, giỏ hàng và tạo đơn thử trên điện thoại | Xác thực giá, tồn, tạo đơn và giữ hàng cùng hệ thống LIVE |

## Quy tắc chung cho B và C

1. Đọc hướng dẫn trong repo và phần liên quan của docs/ROADMAP_Shop_Tre_Em.md. Kiểm tra git status, nhánh, commit và git worktree list. Nếu nhiệm vụ đã chạy trong một worktree riêng thì dùng luôn. Nếu đang chung thư mục với A, tự tạo worktree riêng từ cùng commit nền đã có đủ FIX-04. Có thể dùng git worktree add -b với nhánh và thư mục mới. Không đổi nhánh, di chuyển tệp, stash, reset hay dừng tiến trình của A. Nếu tên đã có, kiểm tra mục đích và chọn tên khác khi cần.
2. Chỉ ghi vào vùng được giao. Giữ nguyên package.json, lockfile, README và ROADMAP chung, .env, migrations, lib/orders, lib/server.js, client, public và các bộ test đang có. Không chạy db:setup, test:pg hoặc truy cập bất kỳ DB nào. Đổi cổng web vẫn có thể dùng chung PostgreSQL. Không sao chép bí mật từ phiên A.
3. Dùng Node 24 và công cụ sẵn có. Chỉ dùng ví dụ giả. Không gọi dịch vụ ngoài, đăng công khai, gửi tin Zalo, mua dịch vụ, tạo đơn thật hoặc chuyển tiền. Không tự merge hay push. Không tự triển khai các mốc tiếp theo.
4. Khi xong, trả về đường dẫn worktree, nhánh, commit nền, tệp thay đổi, lệnh chạy lại, kết quả và phần chưa kiểm chứng. Lưu hướng dẫn trong phạm vi của mình. Giữ nguyên worktree để có thể xem và tích hợp sau. Chưa đánh dấu FIN-01 hay WEB-01 đã nghiệm thu.

## A · Giữ nguyên prompt STOCK-01

Phiên A tiếp tục theo Prompt_TikTok_STOCK_01.md đã giao. Chỉ A được thay đổi giao dịch xác nhận đơn, cọc, phiếu kho, migration, máy chủ và tài liệu chung trong đợt này. B và C không cần đợi A hoàn tất.

Khi bàn giao, A ghi rõ cách tra cứu SKU, giá bán, số khả dụng và các mốc giữ, xuất, giao thành công, hoàn, kiểm hàng. Mỗi nghiệp vụ cần truy ra định danh ổn định, mã đơn hoặc dòng gốc, thời điểm, số lượng và giá vốn liên quan nếu có. Phân biệt giá vốn chưa biết với giá vốn bằng 0. Không thêm API công khai chỉ để phục vụ bản thử.

## B · Bộ tính vốn và dòng tiền của FIN-01

**Phạm vi ghi** — Chỉ tạo lib/finance/ và tests/finance/ trong worktree riêng. Gợi ý nhánh parallel/fin-calculations. Viết module JavaScript ESM có thể dùng lại và kiểm thử bằng node:test. Đặt hướng dẫn cùng ví dụ vào lib/finance/README.md. Chạy node --test tests/finance/*.test.js hoặc liệt kê tệp test cụ thể nếu shell không nhận ký tự đại diện.

**Đầu ra cần dùng được** — Từ số dư đầu kỳ và danh sách nghiệp vụ mẫu, tính được tiền thực có, giá trị hàng thuộc shop, khoản COD chờ thu, tiền ứng trước của khách, nợ nhà cung cấp, tài sản ròng, lãi kỳ này và số tiền còn có thể sử dụng sau dự phòng. Trả về diễn giải để lần ngược từ một chỉ tiêu đến giao dịch. Không tự dựng thêm một hệ thống quản lý kho.

- Đầu vào là dữ liệu trong bộ nhớ. Định nghĩa ví dụ cho từng nghiệp vụ và cách phân biệt cùng sự kiện gửi lại với hai sự kiện khác nhau. Cùng khóa và nội dung chỉ tính một lần. Cùng khóa nhưng khác số tiền phải báo xung đột. Dùng VND nguyên và phép tính chính xác.
- Giá vốn tại lúc bàn giao do kho cung cấp. Hàng đang giao còn thuộc shop theo quy ước quản trị trong lộ trình. Chỉ ghi doanh thu và giá vốn hàng bán khi giao thành công. Cọc trước giao làm tăng tiền và nghĩa vụ với khách. Khi giao, trừ phần đã cọc khỏi số còn phải thu. Không ghi doanh thu lần hai khi nhận COD.
- Phân biệt vốn góp, rút vốn, chuyển quỹ, chi phí và trả nợ. Chỉ tính hạn mức nhập hoặc rút khi có đủ số dư và cấu hình. Không phân bổ một khoản hai lần. Không coi lợi nhuận chưa thu là tiền sẵn dùng.
- Nếu số dư đã kiểm kê sau nhiều vòng bán, 10 triệu chỉ là mốc lịch sử. Không cộng lại tiền cọc, vốn góp hoặc phiếu mua đã nằm trong số dư đầu kỳ. Thiếu giá vốn hay lịch sử thì chỉ rõ khoản thiếu và chặn kết luận nào phụ thuộc khoản đó.

**Kiểm thử bắt buộc** — Dùng bộ số liệu độc lập của lộ trình, chưa có nợ hay chi phí khác.

| Bước | Tiền | Hàng theo vốn | COD phải thu | Tài sản ròng |
|---|---:|---:|---:|---:|
| Bắt đầu | 10.000.000 | 0 | 0 | 10.000.000 |
| Mua 100 bộ × 60.000đ trả ngay | 4.000.000 | 6.000.000 | 0 | 10.000.000 |
| Giao hãng 2 bộ, chưa giao thành công | 4.000.000 | 6.000.000 | 0 | 10.000.000 |
| Giao thành công 2 bộ × 120.000đ | 4.000.000 | 5.880.000 | 240.000 | 10.120.000 |
| Nhận 220.000đ và ghi 20.000đ phí một lần | 4.220.000 | 5.880.000 | 0 | 10.100.000 |
| Chủ rút thêm 20.000đ | 4.200.000 | 5.880.000 | 0 | 10.080.000 |

Lãi sau phí giữ nguyên 100.000đ khi chủ rút tiền. Gửi lại bản đối soát không đổi số dư. Thử thêm một đơn riêng 165.000đ đã cọc 50.000đ, còn thu 115.000đ. Thử hủy có hoàn cọc, mua chịu rồi trả nợ, thiếu giá vốn, thiếu lịch sử góp rút và thiếu tiền sau dự phòng. Báo rõ dữ liệu mẫu nào cần đối chiếu với STOCK-01 trước khi nối thật.

## C · Bản xem thử khách mua hàng của WEB-01

**Phạm vi ghi** — Chỉ tạo storefront-preview/ trong worktree riêng. Gợi ý nhánh parallel/web-preview. Dùng giao diện web độc lập, không thay cấu hình dự án chính hay quyết định thay shop về framework triển khai cuối cùng. Tách truy cập dữ liệu mẫu khỏi giao diện. Ghi hướng dẫn và lệnh chạy trong storefront-preview/README.md.

**Đầu ra cần dùng được** — Chạy cục bộ trên 127.0.0.1, ưu tiên cổng 3011 nếu trống. Chỉ phục vụ nội dung trong thư mục bản thử. Hiện nhãn “Bản thử · Không tạo đơn thật” và trả đường dẫn để chủ shop thao tác.

1. Dựng danh mục quần áo và phụ kiện trẻ em. Dùng ảnh mẫu có sẵn phù hợp hoặc minh họa tự tạo, ghi rõ dữ liệu minh họa. Có lọc theo size, cân nặng và bảng size riêng cho từng mẫu. Không tự chọn thay khách khi còn nhiều biến thể.
2. Tạo A01 hồng size 90 còn 1, size 100 còn 2, giá 65.000đ. N01 nón mây không cần size, còn 3, giá 35.000đ. Thêm biến thể hết hàng và một trường hợp chưa kiểm kho. Chỉ đưa vào giỏ khi chọn đủ thông tin. Cho sửa, xóa và hiển thị tổng tiền.
3. Cho đi hết luồng đặt không cần tài khoản với người nhận giả. Có màn hình xác nhận **đơn thử**. Mô phỏng tạo giỏ từ Zalo bằng liên kết cục bộ chỉ chứa lựa chọn sản phẩm và số lượng. Không đưa thông tin liên hệ, giá vốn hoặc dữ liệu người bán vào liên kết.
4. Tách thao tác đọc danh mục, kiểm tra lại giỏ và gửi đơn thành các hàm thay được bằng API sau này. Mô phỏng giá đổi, SKU vừa hết, lỗi mạng, bấm hai lần và gửi lại cùng yêu cầu. Khi có lỗi, giữ giỏ, nêu đúng món cần sửa và yêu cầu khách xác nhận lại giá. Không mô phỏng thành công thanh toán.
5. Kiểm tra trên trình duyệt ở 375 px và 1366 px. Một bộ A01 và hai nón N01 phải ra 135.000đ. Thử khi khách khác vừa giữ bộ cuối, bấm đặt hai lần và truy cập lại liên kết Zalo. Bàn giao ảnh giao diện, kết quả thực tế và danh sách trường cần từ backend. Không kết luận đã chống bán vượt trên hệ thống thật chỉ từ thử nghiệm giao diện.

## Khi ghép vào hệ thống

Chỉ thực hiện khi được giao tích hợp. Giữ một người hoặc một phiên phụ trách ghép thay đổi và cập nhật tiến độ chung.

1. Nghiệm thu STOCK-01 trước. Xác minh hai phiên cùng giữ món cuối chỉ một đơn thành công, xuất đúng một lần và nhận hoàn chưa kiểm không tăng số bán được. Kiểm tra các ca FIX-04.
2. Đối chiếu dữ liệu mẫu của B với chứng từ đã có. Nối FIN-01, chạy lại từng bước của bảng trên và đối chiếu đơn cọc thật trong môi trường thử. Chỉ một nguồn ghi nhận mỗi giao dịch.
3. Nối WEB-01 sau khi kho và tài chính đủ dữ liệu. Máy chủ tính lại giá và giữ kho bằng cùng nghiệp vụ với LIVE. Thử đồng thời một đơn web và một đơn LIVE tranh SKU cuối. Thử gửi lại khi mất phản hồi. Không để khách đọc giá vốn, quỹ hoặc đơn của người khác.
4. PAY-01 chờ WEB-01 và FIN-01. REPORT-01 chờ PAY-01 theo lộ trình. Chưa tự mở thanh toán hay công bố số liệu lợi nhuận từ dữ liệu giả.
