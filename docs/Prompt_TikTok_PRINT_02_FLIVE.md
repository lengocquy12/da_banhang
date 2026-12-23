# PRINT-02 · Tự in một bill khi xác nhận đơn

Bạn là agent phụ trách triển khai trực tiếp trong [da_banhang](https://github.com/lengocquy12/da_banhang). Hãy sửa mã, chạy kiểm thử, sửa lỗi, mở bản thực hành và bàn giao cách dùng cho shop. Hoàn thành cả phần gửi lệnh in thật qua Windows ngay cả khi máy phát triển chưa gắn máy in. Ghi rõ phần nào còn chờ kiểm tra trên thiết bị.

## 1. Trải nghiệm chủ shop đã chốt

**Sau khi thiết lập một lần, nhân viên chỉ bấm “Xác nhận đơn”.** Khi máy chủ lưu đơn và xử lý kho thành công, máy in đã chọn tự nhận **một bản phiếu bán hàng đầy đủ cho toàn đơn**. Nhân viên tiếp tục xử lý khách kế tiếp ngay. Không có bước bấm In, chọn máy, tích ô, xem trước, chọn tệp PDF hoặc xác nhận thêm trên từng đơn.

- Chỉ kích hoạt lúc chuyển từ `draft` sang `confirmed` bằng `op === 'confirm'`. Một đơn nhiều bình luận, nhiều mã hàng, nhiều size vẫn chỉ ra một bill.
- Bình luận đến, nhận diện cú pháp, chốt nhanh vào nháp, lưu địa chỉ, đồng bộ nháp, sửa đơn, cọc, thu tiền, hoàn tiền, đổi trạng thái giao hàng hay tải lại trang đều không tự in. Phiếu soạn hàng nội bộ giữ luồng riêng.
- Nếu máy chưa sẵn sàng, vẫn cho bán. Nêu riêng tình trạng đơn và tình trạng in. Ví dụ **“Đã xác nhận DH000123 · Máy in đang ngoại tuyến”**. Không yêu cầu xác nhận lại đơn để lấy bill.
- Mục tiêu tương tự FLive ở thao tác tự ra giấy. Shop chưa biết model, khổ giấy hoặc kiểu kết nối và máy in có thể ở máy tính khác. Chủ động kiểm tra môi trường, không bắt chủ shop đoán thông số và không yêu cầu tài khoản FLive.

## 2. Đọc mã trước khi sửa

Mốc tham chiếu là [main 5a7b8d4, STOCK-01 FIX-01](https://github.com/lengocquy12/da_banhang/commit/5a7b8d4c8be3eb299201f343fb3fa39f396e74b0). Theo mã thực tế mới nhất trên máy. Kiểm tra `git status --short`, `git log -1 --oneline`, `git worktree list`, AGENTS.md nếu có, README, `docs/ROADMAP_Shop_Tre_Em.md`, tài liệu ORDER-02 và STOCK-01 FIX-01. Bảo toàn mã đang sửa, tách bản thử nếu cần. Không reset, đổi nhánh đang bán, dừng tiến trình khác, tự merge hoặc push.

| Điểm cần đối chiếu | Việc cần làm |
| --- | --- |
| `lib/orders/manager-socket.js` | Theo `manager:request` → `write` → `store.manage`. Giữ kiểm tra token, quyền, phiên và danh sách trường được chấp nhận. |
| `lib/orders/managed.js` | Theo đường ghi mới qua `change`, `persist`, `syncOrder`, `verify` và giao dịch PostgreSQL. Phân biệt nhánh trả kết quả cũ từ `managed_journal`. |
| `lib/orders/managed-read.js` và `lib/stock/orders.js` | Tái sử dụng quy tắc đọc đơn, kiểm tra tồn và bản chụp `managed_slips`. |
| `client/orders.js`, `client/managed-view.js`, `public/management.js`, `public/packing.js` | Kiểm tra đường đi thật từ nút xác nhận. Phân biệt chốt nháp, xác nhận, in cho khách và in soạn hàng. |
| `lib/server.js`, `server.js` và cấu hình database | Gắn bộ xử lý hàng đợi vào tiến trình cục bộ đúng môi trường, khởi động và dừng có kiểm soát. |

**Tương thích PRINT-01.** Kiểm tra `public/bill.js`, `public/print.css`, `tests/bill.test.js` và nhánh `op === 'bill'`. Nếu đã có, tái sử dụng dữ liệu và mẫu. Trong chế độ in trực tiếp, vô hiệu đường tự gọi `window.print()` kể cả khi trình duyệt còn lưu tùy chọn cũ hoặc người dùng đi từ “Chốt và in”. Hiển thị rõ “Tự in khi xác nhận” thay cho ô chọn từng lần. Chỉ giữ xem trước, in trình duyệt hoặc lưu PDF khi người dùng chủ động chọn. Nếu PRINT-01 chưa có, triển khai phần đọc bill an toàn và bố cục ở mục 5 ngay trong PRINT-02. File này đủ để làm việc độc lập. Không phụ thuộc bản vá cũ hoặc file mẫu có mặt trong repo.

## 3. Nhận diện và thiết lập một lần trên máy shop

**Đích ưu tiên** là máy Windows chạy Node.js của shop, có thể nhìn thấy máy in qua trình điều khiển Windows bằng đúng tài khoản chạy ứng dụng. Nếu chỉ trình duyệt ở máy có USB còn Node chạy ở máy khác, tiến trình Node không tự nhìn thấy USB đó. Hướng dẫn chạy ứng dụng local tại máy in hoặc dùng hàng đợi mạng đã được cấp quyền và nhìn thấy từ máy chạy Node. Không mở PostgreSQL hay cổng máy in ra Internet.

1. Tạo lệnh `npm.cmd run printer:doctor` và kèm một tiện ích chẩn đoán chỉ đọc chạy được trên máy shop chưa cài dự án, ví dụ `tools/print/Check-Printer.ps1` cùng tệp `.cmd` gọi nó. Dùng chung logic. Không cần đặc quyền quản trị cho thao tác thông thường. Nếu chính sách máy chặn script thì chỉ dẫn cách kiểm tra bằng Windows Settings, không thay đổi chính sách.
2. Trên Windows có quyền truy cập, kiểm tra cục bộ bằng các lệnh dưới đây hoặc API tương đương. Xử lý trường hợp thiếu module, Spooler dừng, driver không trả khổ cuộn hoặc không có máy. Không xuất nội dung tài liệu đang in, tài khoản Windows, IP đầy đủ hay bí mật vào báo cáo chia sẻ.

~~~powershell
Get-Service -Name Spooler
Get-Printer | Select-Object Name, DriverName, PortName, PrinterStatus
Get-PrinterDriver | Select-Object Name, Manufacturer
Get-PrinterPort | Select-Object Name, Description
# Chỉ sau khi đã có đúng tên hàng đợi trong $printerName
Get-PrintConfiguration -PrinterName $printerName
Get-PrintJob -PrinterName $printerName | Select-Object ID, JobStatus
~~~

3. Thêm **Cài đặt → Máy in bill** trong phần quản lý. Hiển thị tên máy, driver, trạng thái, khổ 58/80 mm, nút làm mới, **In thử** và **Tự in khi xác nhận**. Mặc định tắt in trực tiếp khi chưa thiết lập. Chỉ gợi ý máy phù hợp, để người vận hành chọn đúng máy một lần. Không gửi thử để dò máy. Chặn máy ảo PDF, XPS, Fax, OneNote, FILE và các hàng đợi buộc nhập tên tệp. Không tự đổi máy mặc định của Windows.
4. Tờ thử dùng dữ liệu giả, có chữ **IN THỬ**, dấu tiếng Việt, số tiền, đường kiểm tra hai mép và khổ giấy. Chỉ gửi một tờ khi người vận hành chủ động chọn In thử trên máy được phép. Khi đã kiểm tra giấy, bật và lưu cấu hình theo máy chủ, shop và môi trường. Sau khi mở lại app không phải chọn lại. Nếu hàng đợi biến mất, thay driver hoặc đổi máy, cảnh báo và yêu cầu kiểm tra lại, tuyệt đối không chuyển sang máy khác ngầm.
5. USB, LAN, Wi-Fi hay Bluetooth đều ưu tiên hàng đợi Windows đã cài đúng driver. Nếu chưa thấy, hướng dẫn kiểm tra tại **Printers & scanners** và in trang thử của Windows. Nếu máy chỉ ghép với điện thoại hoặc phụ thuộc ứng dụng riêng, ghi rõ cần xem tem model, trang self-test hoặc tài liệu hãng để chọn đường kết nối. Không mặc định dùng ESC/POS, TCP 9100, mã UTF-8 thô, lệnh cắt giấy hay dịch vụ FLive. Không quét mạng hoặc tự cài driver chưa xác định.
6. Khi đang phát triển ở máy khác, hoàn thiện cả bản Windows và bộ mô phỏng. Giao tiện ích kiểm tra cùng hướng dẫn một trang để người ở shop có thể chạy tại chỗ. Nếu chưa rõ phần cứng, để trạng thái **Chưa kiểm chứng máy thật**. Khi không thấy máy in, giao diện vẫn cho xem kết quả mô phỏng của đơn thực hành và ghi rõ “Mô phỏng · Chưa gửi máy in”.

## 4. Hàng đợi và in trực tiếp

### Ghi đúng một yêu cầu tự in

- Khi bật tự in, ghi một bản ghi chờ in trong cùng giao dịch với thao tác xác nhận mới, sau khi `persist` và `syncOrder` thành công. Dùng `order.id` và `answer.version` vừa lưu. Giữ kiểm tra `verify()` sát cuối giao dịch. Nếu xác nhận bị từ chối hoặc giao dịch rollback thì không được có lệnh in. Không gọi máy in, subprocess hoặc mạng trong giao dịch.
- Dùng bảng PostgreSQL có khóa duy nhất cho **một lần tự in bill bán hàng của mỗi đơn trong shop**. Ví dụ dùng chỉ mục duy nhất có điều kiện trên `(channel, order_id, document_kind)` với `origin = 'auto'` trong schema hiện tại. Lưu phiên bản snapshot, request ID gốc, đích in đã chọn, trạng thái, số lần thử, thời gian, mã lỗi an toàn và mã job Windows nếu có. Không dùng riêng version hoặc request ID làm khóa chống trùng. Không sao chép thông tin liên hệ vào hàng đợi.
- Không tạo thêm job khi nhận lại cùng yêu cầu, hai tab cùng xác nhận, trình duyệt mất ACK, socket nối lại, phát sự kiện cập nhật hoặc worker khởi động lại. Không quét đơn cũ để in bù khi bật tính năng. Không lấy `localStorage` làm nguồn quyết định in.
- Dùng migration bổ sung, ví dụ `005_print.sql` nếu 005 còn trống. Cập nhật `lib/orders/migrations.js`, phiên bản trước đó, layout, quyền tối thiểu, khóa và kiểm tra migration. Chạy lại được trên DB thử đã có dữ liệu. Không sửa migration đã phát hành. Không yêu cầu quyền quản trị cho worker.
- Lỗi thiết bị xảy ra ngoài giao dịch và không thể hủy đơn đã lưu. Nếu chính giao dịch DB thất bại, báo đúng trạng thái lưu, không giả định đã chốt. Khi mất phản hồi, tra cứu theo yêu cầu cũ trước khi cho thao tác tiếp.

### Gửi tới đúng máy Windows

- Worker chạy sau commit, tự thức dậy khi có việc và định kỳ kiểm tra để phục hồi khi mất tín hiệu. Chỉ cần chạy app shop một lần. Không phụ thuộc trình duyệt còn mở. Xử lý tuần tự theo máy, dùng giao dịch ngắn để nhận việc, chẳng hạn `FOR UPDATE SKIP LOCKED` kết hợp khóa theo đích in khi có nhiều worker. Không giữ khóa đơn trong lúc driver xử lý.
- Tách bộ gửi lệnh thật và bộ giả lập có thể đếm lượt, gây lỗi, mô phỏng mất phản hồi. Đường thật ưu tiên helper Windows C#/.NET cục bộ gọi GDI qua driver đã chọn. Ví dụ tạo printer DC đúng tên, `StartDocW` với đầu ra tệp để trống, `StartPage`, vẽ, `EndPage`, `EndDoc`. Lấy job ID từ `StartDocW`, kiểm tra mọi kết quả, giải phóng tài nguyên và xử lý lỗi giữa chừng. Chỉ một bản sao, một job cho cả đơn. Tài liệu spool chỉ đặt mã kỹ thuật để đối chiếu.
- Chạy helper bằng đường dẫn cố định, không qua shell, truyền JSON đã giới hạn qua stdin, có timeout và kết quả theo cấu trúc rõ ràng. Giao mã nguồn, lệnh build, kiểm tra runtime và gói chạy được trên Windows nếu môi trường cho phép. Không dùng hộp thoại trình duyệt, kiosk, SendKeys, mở ứng dụng đọc PDF hoặc thao tác tự bấm nút.
- Giao diện chỉ gửi ID đơn và thao tác cho phép. Máy chủ tự dựng bill, kiểm tra quyền theo shop và phiên, chỉ nhận đích in từ danh sách cục bộ trong bước cấu hình. Không tạo API cho phép gửi văn bản tùy ý, dữ liệu RAW, lệnh hệ thống, URL, tên tệp hay địa chỉ máy in tùy ý. Giới hạn tần suất in thử và in lại.

### Ngăn in trùng khi lỗi

| Tình huống | Cách xử lý |
| --- | --- |
| Chắc chắn chưa gọi in và chưa giao cho Windows | Có thể thử lại có giới hạn, ví dụ sau 2, 5 và 15 giây. Quá giới hạn thì báo cần kiểm tra. |
| Chuẩn bị gọi helper | Ghi bền trạng thái đang gửi và mã lượt gửi trước thao tác có thể ra giấy. Chặn worker khác nhận lại. |
| Windows nhận job, máy hết giấy hoặc đang offline | Lưu job ID, theo dõi job nếu có thể. Để Windows tiếp tục job gốc khi máy sẵn sàng. Không tự gửi thêm bản. |
| Mất điện, timeout hoặc lỗi sau khi có thể đã gửi | Đối chiếu mã lượt gửi, job ID và hàng đợi. Nếu chưa kết luận được, đánh dấu **Chưa rõ kết quả**, không tự gửi lại kể cả khi job đã biến mất khỏi danh sách. |
| Đơn thay đổi, hủy, nhả kho, có hàng hoàn hoặc job tồn quá lâu trước khi gửi | Tạm dừng bản cũ, báo lý do, cho kiểm tra bản hiện hành. Không âm thầm thay phiên bản và không xả hàng loạt job cũ khi khởi động. |

Trước khi gửi, kiểm tra lại đúng phiên bản, đúng shop, đúng đích in, chế độ tự in và điều kiện in hiện tại. Với kho chưa kích hoạt, giữ nguyên luồng xác nhận cũ. Với kho đã kích hoạt, chặn in khi chưa giữ được hàng, đã nhả hàng, quá hạn chưa thu hoặc có hàng hoàn cần đối chiếu. Nếu tắt tự in, tạm dừng các job tự động chưa gửi và chỉ cho xử lý lại sau khi kiểm tra. Nếu đã giao cho Windows thì hiển thị trạng thái thực tế, không hứa thu hồi được tờ đã in. Phân biệt **Đang chờ**, **Đang gửi**, **Đã gửi tới Windows**, **Cần kiểm tra**. Không coi Windows nhận lệnh là bằng chứng giấy đã ra. Có nút **In lại** trong chi tiết đơn cho ngoại lệ. Khi chưa rõ job trước, nhắc kiểm tra giấy và hàng đợi trước khi chủ động in lại. Bản in lại dùng phiên bản hiện hành hợp lệ, có dòng **BẢN IN LẠI**, lưu lý do, thời gian và ID thao tác riêng để chống bấm đôi. Không thay đổi đơn, tồn kho hoặc công nợ.

## 5. Bill giao khách

Bám bố cục `Bill_mau_80mm.pdf` nếu có. Mẫu giấy 80 mm chỉ là tham chiếu. Đo vùng in hữu dụng và DPI theo driver, hỗ trợ cả 58 mm. In chữ đen rõ, canh phải số tiền, xuống dòng theo độ rộng thực, giữ cụm size và dòng tiền dễ đọc. Dùng font Unicode có dấu tiếng Việt hoặc vẽ ảnh đơn sắc qua driver. Xử lý bill dài mà không cắt mất dòng, thừa trang trắng hoặc đẩy giấy như A4. Chỉ cắt cuối bill nếu thiết bị hỗ trợ.

1. Dòng đầu ghi **THỰC HÀNH · DỮ LIỆU GIẢ** khi chạy thử. Tiếp theo là @shop, **PHIẾU BÁN HÀNG**, mã đơn kèm phiên bản, số khách trong phiên, giờ Việt Nam từ thời điểm bản chụp.
2. Mỗi dòng hàng có mã, tên, màu, size nếu có, SKU, số lượng × đơn giá và thành tiền. Tránh lặp thông tin nếu tên đã chứa màu hoặc size.
3. Tổng số món tính theo tổng số lượng, tổng tiền, đã nhận ròng, **Còn thu** hoặc **Cần hoàn**. Dùng số tiền nguyên VND từ nghiệp vụ đã lưu. Kết thúc bằng lời cảm ơn và “Phiếu bán hàng · Không phải hóa đơn”.
4. Dựng dữ liệu theo danh sách trường cho phép từ `managed_slips`. Loại bỏ ghi chú đóng gói, điện thoại, địa chỉ, bình luận, giá vốn, tài khoản, tham chiếu chuyển tiền và ký tự điều khiển. Áp dụng cả cho đường in lại, log và file mô phỏng. Giữ nguyên các điều kiện kiểm tra kho của PRINT-01 nếu có.

**Ca đối chiếu mẫu** dùng 2 Bộ Gấu hồng size 90 × 65.000đ và 1 Áo khoác kem size 100 × 110.000đ. Tổng 3 món, 240.000đ. Nếu lúc xác nhận chưa thu tiền, tờ tự in ghi đã nhận 0đ, còn thu 240.000đ. Sau khi cọc 50.000đ, số bill tự in vẫn là một. Khi chủ động in lại mới thấy đã nhận 50.000đ và còn thu 190.000đ như PDF. Không mã hóa cứng mã đơn, phiên bản, số tiền hay ngày giờ mẫu.

## 6. Kiểm thử và nghiệm thu

Dùng Node 24 theo dự án. Chỉ dùng database thử riêng đã kiểm tra, `PGTESTDATABASE` khác `PGDATABASE`, với schema `shop_tests` và `shop_practice`. Không sửa `.env` bán thật, không chạy `db:setup` thiếu cờ và không thay đổi `shop_live`. Cấu hình máy in thật tách biệt hoàn toàn. Test tự động luôn dùng bộ giả lập. Thực hành mặc định dùng giả lập, chỉ mở chế độ kiểm tra thiết bị cho đúng máy đã được chọn rõ ràng tại shop.

Chạy các lệnh sau khi kiểm tra đích kết nối. Kiểm tra kết quả từng bước, sửa lỗi trong phạm vi rồi chạy lại. Đăng ký test PostgreSQL mới trong `scripts/test-postgres.js` nếu danh sách tệp được khai báo tường minh. Chọn cổng trống thay cho 3008 nếu cần.

~~~powershell
node --version
npm.cmd run printer:doctor
npm.cmd run db:setup -- --test --practice
npm.cmd run db:setup -- --test --practice
npm.cmd run db:check -- --test --practice
npm.cmd test
npm.cmd run test:pg
git diff --check
$env:PRACTICE_PORT = '3008'
npm.cmd run practice
~~~

| Ca bắt buộc | Kết quả cần chứng minh |
| --- | --- |
| Xác nhận đơn nhiều món trên giao diện, đóng tab sau commit | Một job tự động, một lần gọi bộ gửi, đúng máy, đúng dữ liệu, không có hộp thoại và không cần thao tác tiếp theo. |
| Hai tab, bấm đôi, cùng request ID, request ID khác, mất ACK, hai worker | Một lần xác nhận thành công, một lần giữ hàng theo nghiệp vụ và một job tự động. Có bằng chứng bằng bộ đếm cùng truy vấn DB. |
| Sai phiên bản, thiếu địa chỉ, thiếu tồn khi đang quản lý kho, rollback sau ghi job | Không có job đã commit, không gọi máy in. |
| Chốt nháp, thu cọc, sửa, giao, hủy, hoàn, đồng bộ, tải lại, bật tính năng khi có đơn cũ | Không tạo job tự động mới. Bản cũ chờ gửi được kiểm tra lại. |
| Mất máy, hết giấy, tắt Spooler, crash trước và sau khi giao job, khởi động lại | Đơn đã chốt giữ nguyên. Không in lặp khi trạng thái chưa rõ. Có đường phục hồi rõ ràng. |
| Thử cấu hình sai, máy ảo, sai shop, sai token, đầu vào giả mạo, thực hành và bán thật | Không rò dữ liệu và không gửi lệnh trái phép. |
| PRINT-01 đã bật trước đó, in lại, phiếu nội bộ, tên dài, nhiều hàng, tiếng Việt, 58 và 80 mm | Đếm số lần gọi `window.print` trên luồng tự động bằng 0. Kiểm tra ảnh kết quả từ cùng bộ dàn trang và đối chiếu số tiền. |

## 7. Bàn giao để người ở shop tự kiểm tra được

- Cập nhật README, nhật ký ROADMAP và hướng dẫn ngắn `docs/PRINT_02_MAY_IN.md`. Nêu cách chạy app, chọn máy một lần, in thử, bật/tạm dừng tự in, xử lý hết giấy và kiểm tra job Windows. Nhắc tránh để ứng dụng FLive gốc cũng tự in cùng giao dịch nếu đang dùng song song.
- Cung cấp tiện ích chẩn đoán, gói hoặc lệnh build helper Windows, URL bản thực hành đang chạy, bill mô phỏng hai khổ và danh sách file đã đổi. Nếu máy phát triển không phải Windows, nêu chính xác phần nào đã build và chạy được, phần nào phải kiểm tra tại shop.
- Tại máy shop có quyền thao tác, kiểm tra một tờ thử, sau đó dùng một đơn thực hành nhiều sản phẩm trong chế độ kiểm tra thiết bị. Chỉ bấm **Xác nhận đơn**. Quan sát đúng một tờ, không hiện hộp thoại, đúng chữ và số tiền. Tải lại trang, ghi cọc và xác minh không ra thêm tờ. Tắt chế độ kiểm tra thiết bị sau nghiệm thu.
- Báo cáo riêng kết quả kiểm thử logic, gửi lệnh qua Windows và quan sát giấy thật. Không ghi đạt phần cứng chỉ dựa trên mock, PDF hoặc job ID. Nếu máy của người khác chưa có mặt, giao đầy đủ phần mềm và hướng dẫn, liệt kê đúng một bước tiếp theo cần thực hiện ở shop. Không tự triển khai vào môi trường bán thật.

**Tài liệu tham chiếu** · [FLive và các kiểu kết nối](https://flive.vn/cau-hoi-thuong-gap/) · [FLive trên máy tính](https://flive.vn/huong-dan/bat-dau-nhanh/su-dung-web-desktop/) · [Microsoft StartDocW](https://learn.microsoft.com/en-us/windows/win32/api/wingdi/nf-wingdi-startdocw) · [Microsoft Get-PrintJob](https://learn.microsoft.com/en-us/powershell/module/printmanagement/get-printjob)
