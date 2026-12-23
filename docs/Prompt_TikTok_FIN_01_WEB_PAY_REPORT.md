# Giai đoạn 3 · Hoàn thiện bản dùng thử cho shop trẻ em

**Nhiệm vụ của agent** — Trực tiếp triển khai trong [da_banhang](https://github.com/lengocquy12/da_banhang), bắt đầu từ **FIN-01** và làm tiếp **WEB-01, PAY-01, REPORT-01** trong cùng đợt. Chủ shop muốn sớm dùng được các phần còn thiếu để lấy phản hồi. Tự viết mã, tích hợp, kiểm thử, mở bản thực hành và cập nhật tiến độ. Không dừng sau khi lên kế hoạch hay sau từng mốc để hỏi có làm tiếp hay không.

**Đích bàn giao** — Chủ shop có thể mở một ứng dụng quản lý, biết 10 triệu vốn đang nằm ở đâu, nhập hàng, nhận đơn từ TikTok, web và Zalo, chốt và in một bill, giao hàng, thu tiền hoặc đối soát COD, xem lãi và lần ngược tới từng chứng từ. Dữ liệu đi qua PostgreSQL và vẫn còn khi khởi động lại. Bản thử chạy local, tách khỏi dữ liệu đang bán.

## 1. Điểm xuất phát và cách tiết kiệm thời gian

Đọc hướng dẫn trong repo, README, `docs/ROADMAP_Shop_Tre_Em.md`, `docs/KIEM_THU_STOCK_01_FIX_01.md`, `docs/KIEM_THU_PRINT_02.md` và tài liệu của hai nhánh dưới. Xem `git status --short`, `git worktree list`, `git branch -avv`, lấy thông tin mới từ origin nếu truy cập được. Bảo toàn thay đổi của người khác. Nếu có phiên bản mới hơn, đối chiếu trước khi dùng. Đây là chỉ định mới để tiếp tục sau PRINT, kể cả khi nhật ký cũ ghi dừng ở PRINT.

| Nguồn đã kiểm tra | Dùng lại | Phần phải hoàn thiện |
| --- | --- | --- |
| [main · 102173f](https://github.com/lengocquy12/da_banhang/commit/102173f745207a9e2c97fc78a66564440bd2694d) | Node 24, ESM, Express, Socket.IO, PostgreSQL, migration 005, LIVE, ORDER, STOCK, PRINT-02 FIX-01 | Giữ nguyên cách đồng bộ máy in giữa các tab. Không áp lại PRINT-01 hoặc bản vá cũ. |
| [parallel/fin-calculations · 8a3f253](https://github.com/lengocquy12/da_banhang/commit/8a3f253722ac602cf6e5022d7f207ee16abbe6da) | `lib/finance/`, `tests/finance/`, hàm `calculateFinance`, 46 ca mẫu | Nối dữ liệu gốc, lưu sổ, hỗ trợ giao và trả từng dòng, cọc dư, giao diện và kiểm soát quyền. |
| [parallel/web-preview · b8d4028](https://github.com/lengocquy12/da_banhang/commit/b8d4028830948ad60e5e3aff177fdc7c2245d3a3) | `storefront-preview/`, giao diện điện thoại, giỏ hàng, liên kết Zalo, 13 ca mẫu | Thay API giả và dữ liệu mẫu bằng API của shop. Mây Nhỏ chỉ là tên mẫu. |

Tạo nhánh tích hợp riêng từ bản chính đã có FIX-01, ví dụ `integration/shop-phase-3`. So sánh với từng nhánh thử bằng `git diff --stat HEAD...origin/parallel/fin-calculations` và tương tự cho web. Đưa đúng thư mục cần dùng vào nhánh tích hợp, bảo toàn kiểm thử và ghi nguồn. Không lấy cây mã cũ của nhánh thử đè lên main. Nếu đã tích hợp, chỉ bổ sung phần thiếu. Không tự push, merge vào main, thay đổi cấu hình bán thật, dừng tiến trình khác hay mở dịch vụ lên Internet.

**Thứ tự triển khai**

1. Trong lần chạy đầu, thống nhất định danh shop, nguồn đơn, SKU, trạng thái, khóa chống trùng, tiền VND và nguồn ghi sổ. Viết ngắn gọn trong `docs/PHASE_3_CONTRACTS.md` rồi bắt tay vào code ngay.
2. Nếu hỗ trợ nhiều agent, chia việc đồng thời theo bảng. Mỗi nhánh có thư mục làm việc và DB thử riêng. Nếu chỉ một agent, làm vòng đầu từ trên xuống rồi nối từng phần. Không chờ khóa sổ FIN mới bắt đầu thử web.
3. Ghép sớm luồng đầu tiên gồm nhập một SKU → một đơn web → shop xác nhận → giữ hàng và in → giao → COD → lãi. Chạy lại sau mỗi lần ghép. Sau đó hoàn thiện các luồng còn lại. Cuối đợt phải có một bản chung chạy được.
4. Nếu bị chặn bởi máy in, tài khoản thanh toán hay tên miền, dùng mô phỏng có nhãn rõ cho đúng điểm đó và tiếp tục các phần khác. Ghi lỗi nhỏ vào danh sách để chủ shop thử rồi xử lý theo phản hồi.

| Phụ trách | Có thể làm ngay | Quyền sửa chính |
| --- | --- | --- |
| A · Tích hợp | Hợp đồng dữ liệu, hạ tầng, luồng đơn dùng chung, phân quyền và kiểm thử xuyên suốt | A hợp nhất migration, quyền DB, server, menu, ORDER/STOCK/PRINT, scripts và ROADMAP. |
| B · FIN-01 | Sổ quỹ, vốn, công nợ, ngân sách và bộ đối chiếu | Phần tài chính, màn hình và kiểm thử tương ứng. |
| C · WEB-01 | Danh mục, giỏ hàng, nhận đơn web và tạo đơn Zalo | Cửa hàng, API dành cho khách, kiểm thử trên điện thoại. |
| D · PAY-01 và REPORT-01 | Đối soát COD, QR thử, trang tổng quan và bộ lọc | Thanh toán, vận chuyển và báo cáo. Dùng hợp đồng của A/B, không lập một sổ tiền riêng. |

Đầu mỗi lượt ghép, A rà thay đổi dùng chung, phân số migration và kiểm thử tích hợp. Nếu hết phiên làm việc, lưu trạng thái chạy được, commit cục bộ theo chức năng nếu phù hợp quy ước repo, ghi rõ việc đang làm và lệnh tiếp tục. Không dành cả lượt chỉ để làm tài liệu hoặc sửa giao diện phụ.

## 2. Quy ước dùng chung

- `channel` hiện đóng vai trò xác định shop trong nhiều bảng. Giữ một shop, một danh mục, một kho và một sổ. Tách nguồn bán `tiktok_live`, `web`, `zalo` khỏi định danh shop. Chỉ đơn LIVE có phiên TikTok thật. Định danh đơn phải cho phép một người đặt nhiều đơn độc lập.
- Đọc các ràng buộc của `draft_rooms`, `draft_orders`, `managed_orders` và `managed_lines`. Đặc biệt chú ý khóa duy nhất `(scope, customer)` và các khóa ngoại tới nháp. Thiết kế lớp nhận đơn có nguồn rõ ràng, tái sử dụng nghiệp vụ chốt hiện có. Không tạo bình luận giả, không ép mọi đơn web của một khách vào cùng một đơn, không cấp token quản lý cho khách.
- Mặc định khách gửi web hoặc nhân viên nhập từ Zalo tạo **Chờ shop xác nhận**. Khi gửi, server tính lại giá, kiểm tra thông tin và tồn. Không hứa giữ hàng khi mới nhận yêu cầu. Khi nhân viên bấm **Xác nhận đơn**, kiểm tra và giữ nguyên tử lần cuối qua cơ chế STOCK-01. Nếu hết hàng thì chỉ rõ dòng cần đổi, giữ thông tin khách. Một đơn xác nhận thành công chỉ tạo một lệnh in tự động nếu được bật.
- Mỗi lần ghi có mã yêu cầu ổn định, ràng buộc duy nhất trong DB theo phạm vi shop và nguồn, kiểm tra nội dung, phiên bản và quyền. Gửi lại cùng yêu cầu trả kết quả cũ. Cùng mã khác nội dung báo xung đột. Không thực hiện gọi mạng hoặc máy in trong giao dịch.
- Dùng `lib/orders/managed.js`, `receipts.js`, `lib/stock/{orders,ledger,supply,sources,cost}.js` và `lib/print/` làm điểm nối. Dữ liệu tiền từ ORDER, PAY hoặc sổ nhập tay đi qua một đường ghi có đối chiếu. Một giao dịch kinh tế chỉ thay đổi số dư một lần dù nhận từ nhiều nguồn. Dùng giao dịch chung hoặc bản ghi chờ xử lý bền vững cùng giao dịch, có thể khôi phục sau khi mất kết nối.
- Dùng số tiền VND nguyên, kiểm soát giới hạn an toàn. Bộ tính FIN trả BigInt, chuyển qua JSON bằng chuỗi thập phân nhất quán. Lưu giờ có múi giờ, lọc và chốt ngày theo `Asia/Ho_Chi_Minh`. Phân biệt thời điểm phát sinh và thời điểm ghi nhận. Không biến giá trị chưa biết thành 0.
- Thêm migration tuần tự sau bản hiện có, ví dụ 006 trở đi nếu còn trống. Cập nhật `lib/orders/migrations.js`, kiểm tra nâng cấp, layout, quyền tối thiểu và chỉ mục. Không sửa migration đã phát hành. Chạy được từ DB mới và bản 005 có dữ liệu. Chạy lại không phát sinh bút toán hoặc bill cũ.
- Phân quyền tại server. Chủ shop xem giá vốn, tiền và sửa thiết lập. Nhân viên xử lý đơn trong phạm vi được cấp. Khách chỉ thấy sản phẩm được bán và đơn được phép tra cứu. Tách API khách khỏi quản trị và Socket.IO nội bộ. Không truy cập dữ liệu shop khác, không dựa vào ẩn nút. Giữ địa chỉ quản trị local.

## 3. FIN-01 · Làm trước để nhìn thấy vốn ngay

### Mở sổ và quản lý hằng ngày

Tạo menu **Tài chính** với Tổng quan, Kiểm kê đầu kỳ, Sổ thu chi, Công nợ và Quỹ. Lần đầu có hướng dẫn ngắn cho chủ shop, cho lưu nháp, kiểm tra chênh lệch, xem trước và xác nhận một lần. Cho dùng từ ngày kiểm kê dù thiếu lịch sử cũ.

- **10.000.000đ là mốc vốn lịch sử.** Hiển thị để chủ shop xác nhận. Không tự ghi thêm 10 triệu vào tiền mặt nếu đã có số dư thực tế. Nhập tiền mặt, từng tài khoản, COD theo đơn, cọc và khoản phải hoàn, công nợ nhà cung cấp theo chứng từ, góp thêm, đã rút, tài sản và nghĩa vụ khác.
- Lấy tồn và giá trị từ STOCK theo SKU. Hàng đang giữ nằm trong hàng tốt. Hàng đang giao, đang hoàn, chờ kiểm và hàng lỗi chỉ tính phần thuộc shop, mỗi phần đúng một lần. Thiếu giá vốn hoặc thiếu lịch sử thì chỉ ra phần cần bổ sung và chỉ tiêu chưa thể tính. Không báo lãi ước đoán như số đã chốt.
- Lưu mốc dữ liệu và danh sách tham chiếu đã bao gồm trong kiểm kê. Phân biệt chứng từ ghi muộn thuộc ngày cũ. Nếu chưa rõ đã nằm trong số đầu kỳ hay chưa, đưa vào **Cần đối chiếu**. Không tự cộng lại cọc, nhập kho, COD hoặc khoản nợ cũ. Không bỏ sót giao dịch cùng giây với mốc chốt.
- Nhập thu, chi, góp và rút vốn, chuyển giữa tiền mặt và ngân hàng, trả nợ nhà cung cấp, thu hồi công nợ. Có số tiền, quỹ, ngày, loại, đối tượng, chứng từ, ghi chú, người thao tác. Chuyển quỹ có hai vế, không thay đổi tổng tiền hay lợi nhuận. Sửa bằng điều chỉnh có tham chiếu và lý do. Lọc theo ngày, nguồn và loại, bấm vào từng khoản về giao dịch gốc.

### Kết nối sổ với đơn và kho

| Nghiệp vụ | Quy tắc bắt buộc |
| --- | --- |
| Nhập hàng | Chỉ phiếu đã ghi kho. Dùng tiền phải trả, đã trả, nguồn trả và phí đã phân bổ. Không tính lại phí mua vào chi phí kỳ. Trường hợp `opening.kind = late` đối chiếu nguồn đầu kỳ để tránh ghi nợ hai lần. |
| Nhận cọc hoặc thanh toán | Dùng ID `managed_payments` và chứng từ gốc. Tăng tiền thực nhận. Trước giao ghi nhận ứng trước. Không tính cọc thành doanh thu. Không tự thu tiền khi xác nhận hoặc in. |
| Giữ, nhả và bàn giao | Không phát sinh doanh thu. Theo dõi vốn hàng đang giao, giữ liên kết phiên bản và dòng xuất. Không tính lại vốn cũ theo lô mới. |
| Giao thành công | Theo `stock_documents`, `stock_movements` và `stock_parcels`, ghi đúng số lượng và giá vốn đã giao. Phân bổ ứng trước, còn thiếu ghi đúng đối tượng phải thu. Tách khách còn nợ với hãng đã thu hộ. |
| Giao thất bại, trả hàng | Phân biệt luân chuyển vật lý, chấp thuận giá trị trả, nghĩa vụ hoàn và tiền hoàn thực chi. Đảo doanh thu và vốn đúng dòng theo quy tắc đã duyệt. Trừ phần COD chưa thu trước khi xác định số phải hoàn. Chỉ hàng kiểm đạt mới tăng tồn bán được. |
| Đối soát | Tách tiền gốc, phí và số ròng vào quỹ. Giảm đúng khoản phải thu, không tạo thêm doanh thu. Giữ liên kết khi một đợt gồm nhiều đơn hoặc một đơn về tiền nhiều lần. |

Bộ tính trên nhánh FIN ban đầu chỉ xử lý một số nghiệp vụ toàn đơn. Mở rộng theo dòng có ID ổn định, kiểm soát số lượng và số vốn còn có thể đảo. Giữ kiểm tra F1/F2. Không đưa một lần trả một món vào luồng trả toàn đơn. Nếu thiếu chứng từ, cho theo dõi khoản treo, không tự ý điều chỉnh tiền. Trường hợp đơn đã thu 90.000đ rồi giảm từ 100.000đ xuống 65.000đ phải cho ghi hoàn 25.000đ gắn biên nhận gốc, đơn vẫn xác nhận.

### Các số chủ shop cần xem

- **Tài sản ròng** bằng tiền thực, hàng thuộc shop, phải thu và tài sản khác trừ nợ cùng các nghĩa vụ với khách. Tách tiền đang có, vốn nằm trong hàng và COD đang chờ.
- **Lãi kỳ này** bằng doanh thu thuần trừ vốn đã bán và chi phí kỳ. Đối chiếu lãi tích lũy với tài sản ròng, vốn gốc, tiền góp và tiền rút khi đủ thông tin. Nêu rõ chi phí, nghĩa vụ hoặc lịch sử chưa cập nhật.
- **Tiền có thể dùng** trừ phần sắp phải trả, hoàn và dự phòng khỏi tiền hiện có, loại trừ các khoản trùng. Không tính COD đang chờ hoặc tồn kho thành tiền sẵn dùng. Nếu âm hiển thị thiếu bao nhiêu.
- **Quỹ nhập hàng, vận hành, marketing, dự phòng và cá nhân** do chủ shop cấu hình, tỷ lệ tổng 100%. Chỉ phân bổ lợi nhuận có thể phân bổ đã thu. Không tự chuyển tiền. Cho xem trước và chỉnh kế hoạch. Hai hạn mức nhập và rút dùng chung trần tiền khả dụng, thay đổi một khoản phải cập nhật khoản còn lại. Không áp tỷ lệ mẫu vào dữ liệu thật.

## 4. WEB-01 · Cửa hàng và đơn Zalo

- Dùng lại bản web đã thử trên 375 và 1366 px, giữ công nghệ hiện tại nếu giúp ra bản dùng sớm. Cho cấu hình tên shop, ảnh sản phẩm, mô tả, bật bán, giá web riêng khi cần, màu, size, khoảng cân nặng và bảng size từng mẫu. Giá theo phiên LIVE không tự ghi đè giá web. Có danh mục, lọc, tìm kiếm, chi tiết và giỏ hàng. SKU hết hoặc chưa kiểm kho không được đặt.
- Đặt hàng không cần tài khoản. Kiểm tra liên hệ và địa chỉ, hiển thị đủ tổng hàng, phí đã biết, số còn phải trả. Khi giá đổi yêu cầu duyệt lại giá mới. Khi mạng đứt giữ nội dung đang nhập, gửi lại với khóa cũ. Khách chỉ tra cứu được trạng thái đơn của mình bằng cơ chế phù hợp, tránh lộ dữ liệu qua mã đơn tuần tự.
- Nhân viên có thể nhập đơn từ tin nhắn Zalo, sao chép đường dẫn sản phẩm hoặc giỏ chỉ chứa mã hàng và số lượng, không chứa thông tin khách. Mở liên kết nhiều lần không tự tạo đơn. Nếu chỉ chạy localhost, ghi rõ đường dẫn thử chưa dùng được trên điện thoại bên ngoài. Không tự gửi Zalo.
- Giao diện quản lý chung có bộ lọc TikTok, Zalo, Web, phiên LIVE, chờ xác nhận, đã chốt, đang giao, cần đối chiếu. Từ đơn mở được trạng thái in, kho, cọc, vận đơn và chứng từ mà quyền người dùng cho phép. Tên nguồn hiển thị đúng trên bill của từng kênh.

## 5. PAY-01 · Bán COD trước, nối QR sau

1. Hoàn thành COD thủ công ngay. Lưu hãng, mã vận đơn, khoản đã cọc, số cần thu hộ, tình trạng giao và hoàn theo dòng, phí thực tế, ngày nhận và đợt đối soát. Cho nhập từng đơn và nhiều đơn, xem trước sai lệch, kiểm tra tổng, chống nhập trùng. Chỉ ghi vào quỹ khi thực nhận. Phần chưa khớp có màn hình xử lý.
2. Hỗ trợ chuyển khoản xác nhận thủ công có mã tham chiếu, dùng kiểm tra trùng đã có. Thêm mô-đun QR theo số còn thiếu của đơn đã được giữ hàng. Nếu đơn sửa, hủy hoặc hết hạn thì vô hiệu yêu cầu cũ trong app, theo dõi giao dịch đến muộn để đối chiếu. Không tự phục hồi giữ kho hoặc tự giao chỉ vì có tiền đến.
3. Triển khai đường kết nối payOS phía server theo [SDK Node.js](https://payos.vn/docs/sdks/back-end/node/), [API](https://payos.vn/docs/api/) và [xác minh webhook](https://payos.vn/docs/tich-hop-webhook/kiem-tra-du-lieu-voi-signature/). Kiểm tra phiên bản khi thực hiện. Dùng SDK chính thức, cấu hình khóa bằng biến môi trường riêng. Không ghi khóa vào repo, trang web, log hay tệp bàn giao.
4. Xác minh chữ ký, trạng thái thành công, shop, mã yêu cầu thanh toán, số tiền, đơn vị tiền, mã giao dịch và trạng thái đơn. Ràng buộc duy nhất trong DB. Phối hợp với khoản đã nhập thủ công để không thu hai lần. Trang quay lại đọc kết quả từ server. Sai số tiền, trùng tham chiếu có nội dung khác, webhook đến muộn hoặc giao dịch chưa rõ đưa vào danh sách đối chiếu.
5. Khi chưa có cấu hình hoặc endpoint có thể nhận webhook, chạy kiểm thử cục bộ với dữ liệu giả và nút mô phỏng chỉ có trong thực hành. Tách đường mô phỏng khỏi đường nhận tiền thật. Cho chạy COD và ghi nhận thủ công bình thường. Không tự tạo thanh toán thật, đăng ký tài khoản, công khai webhook hoặc mở cổng DB.

## 6. REPORT-01 · Trang chủ quản lý

Khi mở ứng dụng, chủ shop đọc được ngay tiền mặt, ngân hàng, giá vốn tồn, đang giao, COD chờ, phải trả, cọc khách, tài sản ròng, lãi kỳ này, khả năng nhập và rút. Phân biệt doanh số đã chốt, doanh thu đã giao, tiền thực nhận và lợi nhuận. Có bảng SKU bán chậm, hàng sắp hết và giao dịch cần đối chiếu. Tránh lấp số 0 vào chỉ tiêu thiếu dữ liệu.

Lọc ngày, tuần, tháng, khoảng tùy chọn, nguồn bán và phiên LIVE. Bấm số để xem danh sách cấu thành rồi mở chứng từ. Dùng chung phép tính với FIN, không tự tính lại trên trình duyệt. Tách chi phí chưa phân bổ khi so sánh kênh. Thể hiện ví dụ shop có lãi nhưng chưa có tiền vì COD còn treo. Nếu có dữ liệu giả, luôn gắn nhãn thực hành.

## 7. Kiểm tra nhanh bằng số liệu có đáp án

Tạo nút **Thử một vòng vốn 10 triệu** chỉ trong bản thực hành. Cho tạo phiên thử độc lập, đi từng bước bằng các lệnh nghiệp vụ thật của ứng dụng và hiển thị dự kiến so với kết quả. Không chèn trực tiếp số tổng vào dashboard. Dùng dữ liệu giả, không có nghĩa vụ hoặc chi phí khác trong bài này.

| Bước | Tiền thực có | Giá vốn hàng còn thuộc shop | COD phải thu | Tài sản ròng | Lãi lũy kế |
| --- | ---: | ---: | ---: | ---: | ---: |
| Kiểm kê có 10 triệu, vốn gốc 10 triệu | 10.000.000 | 0 | 0 | 10.000.000 | 0 |
| Nhập 100 bộ × 60.000đ, trả ngay | 4.000.000 | 6.000.000 | 0 | 10.000.000 | 0 |
| Bán 2 bộ × 120.000đ, đã giao thành công, hãng giữ COD | 4.000.000 | 5.880.000 | 240.000 | 10.120.000 | 120.000 |
| Đối soát 240.000đ, trừ phí lần đầu 20.000đ, thực nhận 220.000đ | 4.220.000 | 5.880.000 | 0 | 10.100.000 | 100.000 |
| Nhận lại đúng đợt đối soát trên | 4.220.000 | 5.880.000 | 0 | 10.100.000 | 100.000 |
| Chủ shop rút 20.000đ | 4.200.000 | 5.880.000 | 0 | 10.080.000 | 100.000 |

**Các ca không được bỏ qua trước khi cho dùng chức năng liên quan**

1. Khởi tạo giữa nhiều vòng nhập bán. Đã kiểm 4 triệu tiền và 6 triệu hàng, vốn gốc 10 triệu, không nợ. Chỉ có 10 triệu tài sản ròng. Cọc đã có trong tiền kiểm kê không tăng thêm quỹ lần nữa. Thiếu giá vốn hoặc lịch sử góp rút thì báo đúng phần thiếu.
2. Đơn 240.000đ nhận trước 50.000đ, còn 190.000đ. Giao thành công, hãng thu đúng phần còn thiếu, trừ phí 20.000đ và chuyển 170.000đ. Tổng tiền thực tăng 220.000đ. Ghi lại cùng đợt không phát sinh dòng tiền mới. Cọc không tự in lần hai.
3. Đơn 100.000đ, đã nhận 90.000đ, giảm xuống 65.000đ rồi hoàn 25.000đ. Số dư nhận ròng đúng 65.000đ, không hủy đơn. Đơn riêng đã thu đủ 100.000đ, giá vốn 80.000đ, duyệt trả duy nhất món 35.000đ có vốn 20.000đ. Khi hàng đã kiểm đạt và đã hoàn đủ, còn doanh thu 65.000đ, giá vốn đã bán 60.000đ, lãi 5.000đ trước chi phí khác.
4. Nhập chịu, trả nhà cung cấp hai lần theo hai chứng từ. Kiểm tra còn nợ và không tính phí nhập hai lần. Giao thất bại rồi hoàn kho không tạo doanh thu. Sản phẩm lỗi không tăng tồn bán được.
5. Một SKU chỉ còn một bộ. Hai kết nối độc lập xác nhận đồng thời đơn web và TikTok. Chỉ một đơn giữ được hàng. Thử tiếp với Zalo, hủy, hết hạn và nhận cọc muộn. Gửi yêu cầu hai lần và mất phản hồi không sinh đơn, thu, xuất kho hoặc bill trùng.
6. Hai tab bật, tạm dừng in, lỡ sự kiện, giữ địa chỉ đang nhập. Kiểm tra luồng xác nhận không mở hộp thoại in khi bật. Web chỉ mới gửi yêu cầu không được kích hoạt máy in. Tự in, in lại và trả hàng không làm thay đổi quỹ ngoài nghiệp vụ gốc.
7. Webhook giả lập đúng, lặp, sai chữ ký, sai số tiền, sai đơn, tiền về sau hủy và đã ghi tay. Kiểm tra cả quyền xem đơn người khác, giá vốn và sổ quỹ. Dữ liệu mô phỏng không thể tác động shop thật.
8. So tổng trên báo cáo với sổ và chứng từ sau khởi động lại. Lọc từng kênh và phiên, kiểm tra mốc nửa đêm Việt Nam. Tổng theo nguồn khớp tổng chung sau khi tách chi phí chung.

## 8. Cách chạy nhanh và bàn giao

- Xác minh Node 24 theo runtime dự án, PostgreSQL local và tên DB. Dùng DB thử mới kết thúc bằng `_test`, khác `PGDATABASE`, ví dụ `da_banhang_phase3_test`. Chỉ chuẩn bị `shop_tests` và `shop_practice`. Không sửa `.env` đang bán, không chạy setup thiếu cờ hoặc với `--live`. Giữ nguyên bản thử 3010 và bản web 3011 nếu đang mở.
- Trong quá trình làm, chạy nhóm test liên quan ngay khi ghép từng phần. Sau khi ghép chung mới chạy một lượt đầy đủ. Đăng ký rõ các tệp test dưới thư mục con, tránh bỏ sót `tests/finance/*.test.js` vì bộ gốc chỉ quét một cấp. Kiểm tra danh sách tường minh trong `scripts/test-postgres.js`. Thử bằng trình duyệt ở 375 và 1366 px, dùng thêm PostgreSQL thật với dữ liệu giả cho luồng xuyên suốt.
- Tạo lệnh khởi động bản thực hành dùng chung. Có thể phục vụ cửa hàng local ở đường dẫn riêng như `/shop` trên cùng cổng với API khách tách biệt. Ghi URL thực tế, cách tạo phiên mẫu và đường quay về màn hình quản lý. Lệnh dưới là khung PowerShell, kiểm tra mã thoát từng lệnh và điều chỉnh theo repo hiện hành.

~~~powershell
node --version
$env:PGTESTDATABASE = 'da_banhang_phase3_test'
$env:PRACTICE_PORT = '3012'
npm.cmd run db:setup -- --test --practice
npm.cmd run db:setup -- --test --practice
npm.cmd run db:check -- --test --practice
npm.cmd test
npm.cmd run test:pg
git diff --check
npm.cmd run practice
~~~

**Cách xử lý lỗi theo ưu tiên của shop**

- Sửa ngay lỗi làm mất hoặc nhân đôi đơn, thu sai tiền, lệch tồn, sai lãi, lộ dữ liệu hay không thể hoàn thành thao tác chính. Nếu một tích hợp chưa an toàn, khóa riêng đường ghi đó, báo rõ trên màn hình và bàn giao các phần dùng được còn lại.
- Đưa chỉnh sửa màu sắc, khoảng cách, bộ lọc phụ, báo cáo nâng cao và tiện ích chưa ảnh hưởng nghiệp vụ vào `docs/TON_DONG_GIAI_DOAN_3.md`. Ghi cách tái hiện, mức ảnh hưởng, cách tạm dùng và người phụ trách. Không chặn bản dùng thử vì các việc này.
- Chuẩn bị hướng dẫn chạy thử giới hạn cho một phiên bán gồm sao lưu và thử phục hồi, đối chiếu tồn và quỹ đầu ngày, một đơn nhỏ mỗi kênh đã sẵn sàng, so tiền và tồn cuối ngày, cách tạm dừng từng phần, cách quay lại phiên bản cũ mà không mất giao dịch mới. Không tự thao tác trên đơn, tài khoản thanh toán hoặc DB đang bán.

**Bàn giao cuối đợt** — Ghi tiến độ từng mốc trong ROADMAP, danh sách thay đổi và cách chạy. Báo riêng phần đã nối dữ liệu thật trong DB thử, phần còn giả lập, phần cần thiết bị hoặc quyền dịch vụ và lỗi còn tồn. Kèm ảnh giao diện, số liệu sáu bước, kết quả chống trùng và URL bản chạy local. Chưa được gọi là đã nghiệm thu máy in hay thanh toán thật nếu mới mô phỏng. Hoàn thành mọi phần độc lập có thể làm được trước khi trả kết quả.
