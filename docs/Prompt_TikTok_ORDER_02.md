# ORDER-02 · Xác nhận đơn, quản lý tiền cọc và in phiếu

**Giao việc cho agent trên máy shop** — Hãy trực tiếp triển khai, chạy thử trên PostgreSQL local, kiểm tra giao diện, sửa lỗi và cập nhật tài liệu trong [lengocquy12/da_banhang](https://github.com/lengocquy12/da_banhang). Thực hiện phần 0 trước. Chỉ chuyển sang phần 1 khi các điều kiện kỹ thuật của phần 0 đạt. Kết thúc ở ORDER-02.

Bản đối chiếu ngày 22/12/2026 là [7e01420](https://github.com/lengocquy12/da_banhang/commit/7e014203748cdf011e74cb2e31db09112e7890af). Khi bắt đầu, đọc hướng dẫn trong repo, README, docs/ROADMAP_Shop_Tre_Em.md, docs/Prompt_TikTok_ORDER_01.md, docs/Prompt_TikTok_ORDER_01_FIX_01.md và docs/KIEM_THU_ORDER_01.md. Kiểm tra git status, HEAD và diff hiện có. Giữ công việc cục bộ của chủ shop. Đặt bản prompt này trong docs nếu chưa có, không chép đè bản đã được chỉnh riêng. Không tự push, phát hành, kết nối ngân hàng hay tạo giao dịch thật.

## 0. Kiểm tra và hoàn tất ORDER-01 FIX-02

### 0.1. Bản sửa đi kèm

Trên 7e01420, bộ 12 ca FIX-01 cũ đã qua. Khi thử mở rộng trên Chromium với PostgreSQL, hai lỗi nghiệp vụ vẫn tái hiện. Gói bàn giao có ORDER_01_FIX_02.patch và KIEM_THU_ORDER_01_FIX_02.md. Bản vá thay đổi public/rules.js và bốn tệp test, không đụng cấu trúc DB.

- Tìm tệp patch trong tài liệu được giao hoặc thư mục vừa giải nén. Đọc diff. Tại gốc repo, chạy `git apply --check "<đường-dẫn-patch>"`. Nếu khớp và chưa sửa, chạy `git apply "<đường-dẫn-patch>"`, rồi kiểm tra lại diff. Nếu phiên bản mới đã sửa tương đương thì giữ mã hiện tại và bổ sung ca còn thiếu. Nếu lệch ngữ cảnh, đối chiếu thủ công, tránh xóa thay đổi của người dùng.
- Nếu chỉ có tệp prompt, tự triển khai theo bảng dưới. Giữ dùng chung analyze ở web và server. Phân biệt “bỏ” với “bộ” trước khi bỏ dấu, xử lý cả từ không dấu trong ngữ cảnh. Câu hỏi giá ngắn không có dấu hỏi vẫn cần xem lại. Giữ ranh giới cụm để ghép số lượng với đúng size, xử lý cả số lượng đứng trước lẫn sau. Với hai số lượng mâu thuẫn, buộc nhập lại. Không mã hóa cứng nguyên bình luận.
- Trong tests/browser.test.js, ca hai tab bấm cùng nguồn có thể bị timeout khi tab đầu làm mất nút ở tab kia. Đồng bộ riêng trong test để hai yêu cầu thực sự tới lớp lưu trước khi trả kết quả. Kiểm tra hai ID yêu cầu khác nhau, cùng một nguồn, một lần ghi và một kết quả trùng. Giữ kiểm tra UI, tổng tiền, chỉnh sửa và F5. Không can thiệp vào luồng chạy thật, không chữa bằng tăng timeout hay bỏ assertion.

| Tình huống thử | Điều kiện đạt |
|---|---|
| N01 giá ạ · N01 giá shop · A01 hồng 90 giá shop | Không có nút tạo nhanh. Server chặn cả khi chỉ gửi reviewed=true mà thiếu xác nhận chốt tay |
| N01 bỏ giúp chị · N01 bỏ nha · N01 bo nha | Chỉ mở xử lý, không thêm món, không tự hủy dòng đã lưu |
| N01 35k · A01 hồng 90 x2 · A01 hồng size 90 2 bộ nha | Vẫn chốt nhanh đúng số lượng |
| A01 hồng size 90 2 bộ, size 100 3 bộ | Một nguồn, hai dòng 2 và 3, giá 65.000đ, tổng 325.000đ sau xác nhận |
| A01 hồng 2 bộ size 90, 3 bộ size 100 · A01 hồng 90 x2, 100 x3 | Đúng hai biến thể và số lượng như trên |
| A01 hồng size 90 x2 x3, size 100 · A01 hồng 90 hoặc 100 | Không đoán số lượng mâu thuẫn hoặc tự nhân hai lựa chọn |
| Hai tab chọn khác size · đổi SKU cũ · mất phản hồi · kết thúc LIVE rồi F5 | Giữ lựa chọn và báo xung đột, chặn đổi SKU đã dùng, gửi lại an toàn, vẫn mở được 165.000đ chỉ đọc |

### 0.2. Chạy trên Windows

Giữ Node.js 24, Express, Socket.IO, pg, PostgreSQL 17 local, TikTok-Live-Connector và giao diện hiện có. Nếu thiếu dependency, cài theo lockfile trong môi trường thử riêng. Tránh thay node_modules mà tiến trình đang bán sử dụng. Dùng Chrome hoặc Edge có sẵn, cấu hình CHROME_PATH khi cần.

```powershell
$nodeDir = Join-Path $PWD '.runtime\node-v24.24.0-win-x64'
if (Test-Path -LiteralPath "$nodeDir\node.exe") {
    $env:Path = "$nodeDir;$env:Path"
}
node --version
git status --short
git diff --check
node --test tests/order01-fix01.test.js
npm.cmd test
npm.cmd run db:check -- --test
npm.cmd run test:pg
```

Kiểm tra mã thoát từng lệnh. Nếu chưa có schema thử, xác minh đúng PGTESTDATABASE tách khỏi PGDATABASE rồi dùng `npm.cmd run db:setup -- --test` và kiểm tra lại. Không in .env hoặc mật khẩu. Chỉ dùng shop_tests cho fixture tự động. Không được chạy lệnh setup không kèm đích trên máy đang bán vì mặc định lệnh này áp dụng cả ba schema.

Trên bản sao sạch đã áp dụng patch, mốc tham khảo là 84/84 ở npm test và 19/19 ở test:pg, không bỏ qua. 12 ca cũ đã nằm trong bộ chung. Số ca có thể tăng. Chạy riêng ca hai tab ít nhất ba lượt với `node --test --test-name-pattern="chẩn đoán mặc định" tests/browser.test.js` và xác minh từng lượt thực sự chạy. Nếu có lỗi, xác minh nguyên nhân và sửa trong phạm vi FIX-02 trước khi chạy lại. Nếu không thể kiểm chứng được luồng ghi đơn, dừng trước khi thêm nghiệp vụ tiền cọc, ghi rõ phần bị chặn. Không tự đánh dấu chủ shop đã nghiệm thu LIVE thật.

Giữ nguyên phiên bán hàng đang chạy. Theo nhật ký FIX-01, khi bàn giao chỉ tiến trình thực hành 3001 từng nạp bản mới. Kiểm tra thực tế trước khi thao tác. Nếu đang LIVE, dùng bản sao làm việc và tiến trình thử độc lập để tránh giao diện mới gọi nhầm backend cũ. Không dừng 3000 hoặc dịch vụ PostgreSQL giữa phiên.

## 1. Kết quả chủ shop cần dùng được

Trong buổi LIVE, nhân viên tiếp tục chốt nháp nhanh như ORDER-01. Sau LIVE, dù đã đóng trang, chủ shop mở lại đúng phiên, chọn khách, kiểm số lượng, sửa size, bổ sung thông tin nhận hàng do khách gửi riêng, xác nhận đơn, ghi nhận tiền cọc đã nhận và in phiếu soạn hàng. Một đơn 240.000đ đã nhận 50.000đ phải hiện nổi bật **Còn thu 190.000đ** ở màn hình đơn, danh sách theo phiên và bản in.

- Giữ web ở 127.0.0.1. Cổng bán mặc định 3000, thực hành 3001. Không dùng DB public, VPS hoặc tunnel. Không đổi công nghệ chỉ để làm mốc này.
- Giữ lại chế độ xem thử kênh công khai. Không tạo khách, không lấy số điện thoại hoặc địa chỉ từ tài khoản hay bình luận TikTok, không tự nhắn tin. Không hiện thông tin đơn của shop ở chế độ xem thử.
- Chưa triển khai STOCK-01, FIN-01, WEB-01, PAY-01 hoặc REPORT-01. Không trừ kho, tính lãi, cộng vốn 10 triệu, ghi doanh thu, gọi hãng vận chuyển, tạo link thanh toán, tự kiểm tra sao kê hoặc quyết toán COD. Cọc là khoản khách ứng trước được người bán xác nhận thủ công.

## 2. Trải nghiệm trên web

### 2.1. Từ phiên bán sang quản lý

1. Giữ **Phiên đã lưu** và API đọc lịch sử hiện có ở chế độ chỉ đọc. Thêm **Quản lý đơn** cho đúng shop cấu hình cục bộ và môi trường thực hành riêng. Mở bằng thao tác rõ ràng từ màn hình của shop hoặc từ phiên đã lưu. Sau F5 hoặc khởi động lại Node, vào lại được mà không cần TikTok đang LIVE.
2. Danh sách theo phiên hiển thị mã phiên, giờ Việt Nam, số đơn cần xử lý, khách, số món, trạng thái, tiền hàng, đã nhận ròng, còn thu và cần hoàn. Tìm theo mã đơn, mã khách hoặc tên. Lọc theo thiếu thông tin, chờ xác nhận, đã xác nhận, đã cọc, đã đủ tiền, cần hoàn, đã hủy. Một đơn chỉ được tính một lần trong tổng. Tách số liệu đơn nháp khỏi đơn xác nhận.
3. Mở một đơn để xem nguồn bình luận đã được chốt, từng dòng SKU, màu, size, số lượng, đơn giá và thành tiền. Khu vực tổng tiền và nút xử lý chính luôn dễ thấy. Tách hành động sửa hàng, xác nhận đơn, ghi nhận cọc, hoàn và in. Không đặt nút hủy sát nút xác nhận mà thiếu bước kiểm tra.
4. Dùng giao diện tiếng Việt hiện có, kiểm tra ở 375 px và 1366 px. Trên điện thoại ưu tiên từng đơn và từng dòng, không bắt kéo bảng rộng. Có trạng thái khi chưa có đơn, mất DB, đang lưu, dữ liệu thay đổi và thử lại. Giữ nội dung chưa lưu khi có xung đột.
5. Bổ sung kịch bản **Thử xác nhận và cọc** chỉ ở thực hành. Tạo một phiên giả mới, hai dòng tổng 240.000đ, cho nhân viên tự đi qua các bước. Không tự ghi cọc khi bấm tải dữ liệu. Hiện nhãn THỰC HÀNH trên web và phiếu.

### 2.2. Quyền ghi và dữ liệu riêng tư

- Đọc lib/orders/gateway.js, lib/orders/archive.js, lib/orders/store.js, public/archive.js và public/orders.js. Giữ nguyên quy tắc STREAM_END khóa đường ghi ORDER-01. Không bỏ chặn ENDED hoặc dùng lại token bán hàng hết hạn để cho sửa sau LIVE. Tách thao tác quản lý đơn khỏi ghi bình luận và đọc lịch sử.
- Server xác định kênh, môi trường và quyền quản lý từ cấu hình và phiên cục bộ. Gắn quyền vào kết nối, cấp lại đúng điều kiện khi kết nối lại. Chỉ xử lý phòng và đơn đã có thật thuộc đúng shop. Lệnh quản lý sai đích phải bị từ chối trước khi có thể tự tạo phòng. Dùng đúng thực hành khi ở cổng 3001. Chuyển sang tab xem kênh khác phải thu hồi quyền của kết nối đó, rời nhóm cập nhật và xóa dữ liệu nhạy cảm trên giao diện. Chặn cả phản hồi cũ về trễ.
- Giữ giới hạn Host, Origin và loopback. Không coi cờ do client gửi, roomId hoặc mã đơn là bằng chứng có quyền. Máy dùng chung chưa có xác thực từng nhân viên phải được ghi rõ giới hạn này. Không giả định một mã tab xác định được danh tính nhân viên.
- Chỉ nhập bằng tay thông tin khách đã tự cung cấp riêng. Cho lưu dở tên người nhận, điện thoại dạng chuỗi giữ số 0, địa chỉ và ghi chú giao. Đơn giao tận nơi cần đủ tên, điện thoại hợp lệ và địa chỉ mới xác nhận. Nếu hỗ trợ nhận tại shop, nêu rõ lựa chọn đó và bỏ yêu cầu địa chỉ giao. Chỉ hiển thị chi tiết riêng tư khi người có quyền mở đơn. Danh sách che số điện thoại. Không phát tán qua order:state, order:archive, log, URL, thông báo lỗi, bộ nhớ trình duyệt kéo dài hoặc lịch sử JSON chung. Chỉ ghi tên trường đã sửa vào nhật ký đối với dữ liệu liên hệ.

## 3. Đơn hàng, chỉnh sửa và đồng bộ

Giữ liên hệ bất biến giữa đơn và (scope, customer) của nháp. Cùng tên hiển thị hoặc cùng số thứ tự ở phiên khác vẫn là khách khác. Không tạo đơn mới khi chỉ đọc hoặc in. Một nháp chỉ có một đơn quản lý tương ứng. Mã đơn dễ đọc và duy nhất trong shop, tạo ở server, không dùng MAX + 1 thiếu khóa.

| Nhóm | Quy tắc mặc định cho mốc này |
|---|---|
| Đơn | Nháp → Đã xác nhận → Đã hủy. Có thể hủy nháp. Hủy cần xác nhận và lý do, giữ lịch sử |
| Giao nhận | Chưa chuẩn bị → Đang soạn → Sẵn sàng giao. Hủy dừng soạn. Không tự đánh dấu đã giao khi nhận cọc hoặc in |
| Thanh toán | Tính từ các khoản thực nhận và thực hoàn. Hiện chưa thu, đã cọc một phần, đã thu đủ, cần hoàn hoặc đã hoàn phù hợp từng tình huống |

- Cách triển khai ưu tiên là tạo bản chụp các dòng vào lần chuyển nháp sang quản lý có chủ đích, lưu phiên bản và ID dòng nguồn. Có thể bổ sung thông tin liên hệ khi đang chờ. Trước xác nhận phải kiểm tra nháp chưa đổi. Nếu có thêm món trong lúc xử lý, so sánh hai bản và yêu cầu cập nhật có chủ đích. Tuyệt đối không bỏ sót dòng, không dùng giá danh mục hiện tại để định giá lại dòng cũ.
- Sau xác nhận hoặc hủy, không để đường save, append, edit, attach, remove hoặc restore cũ thay đổi ngầm giá trị đơn. Nếu khách bình luận thêm trong cùng LIVE, giữ bình luận và chỉ dẫn nhân viên mở đơn để chủ động thêm món có nguồn, xử lý lại số dư và tạo phiên bản mới. Không tự cộng, không mất liên kết nguồn, không tạo đơn thứ hai do gửi lại.
- Cho đổi size/màu sang SKU hợp lệ, sửa số lượng, bỏ dòng và xem chênh tiền trước khi lưu. Chọn biến thể mới cần hiển thị rõ giá cũ, giá mới và lý do nếu ghi đè giá. Dòng cũ giữ tên, biến thể và đơn giá tại thời điểm bán. Đơn phải có ít nhất một dòng hợp lệ, số lượng dương, đủ biến thể và giá rõ ràng trước khi xác nhận. Hàng tạm phải được rà soát và gắn SKU trước khi xác nhận. Bỏ dòng cuối của đơn đã xác nhận phải qua luồng hủy.
- Sau xác nhận, thay đổi nội dung đơn phải qua thao tác điều chỉnh có lý do, hiển thị chênh lệch, kiểm tra lại tổng và nghĩa vụ hoàn, lưu phiên bản mới và lịch sử. Bản in cũ không bị thay đổi. Không cho chỉnh đơn đã hủy để mở lại thu tiền.
- Server tự tính, ghi nguyên tử và tăng phiên bản. Sau commit, chỉ đồng bộ bản tóm tắt đến các màn hình quản lý có quyền. Nếu hai tab cùng mở, tab sửa sau thấy nội dung đã thay đổi và giữ lựa chọn đang nhập để đối chiếu. Sau mất kết nối phải đồng bộ lại từ PostgreSQL.

## 4. Ghi cọc và hoàn tiền thủ công

### 4.1. Nghiệp vụ

Mặc định ghi tiền cho đơn đã xác nhận. Khi khách ứng trước toàn bộ, dùng cùng luồng ghi nhận, số còn thu bằng 0. Cho phép nhiều lần cọc khi số tiền còn thu đủ. Nếu có tình huống kinh doanh khác, ghi rõ trong tài liệu và không tự nhận tiền từ nội dung bình luận.

- Người bán chọn **Ghi nhận tiền đã nhận**. Hiển thị mã đơn, khách, số đã nhận và còn phải thu. Nhập số VND nguyên dương, thời điểm thực nhận, phương thức tiền mặt hoặc chuyển khoản, quỹ hoặc tài khoản nhận có tên gợi nhớ và mã tham chiếu. Chuyển khoản cần mã giao dịch. Tiền mặt sinh mã biên nhận nội bộ duy nhất. Xác nhận rõ đã thực nhận trước khi lưu.
- Không cộng hai lần khi bấm đúp, mất ACK hoặc gửi từ hai tab. Dùng ID thao tác ổn định khi thử lại và ràng buộc duy nhất cấp DB cho mã chuyển khoản chuẩn hóa theo shop, tài khoản và chiều giao dịch, kể cả khi nhập cùng mã ở đơn khác. Không dùng thời điểm và số tiền làm khóa duy nhất vì có thể có hai lần cọc hợp lệ cùng số tiền. Cảnh báo nếu hai khoản tiền mặt có dấu hiệu nhập lặp.
- Không nhận vượt số còn thu, số âm, số 0, số lẻ hoặc vượt miền số an toàn. Dữ liệu tiền là số nguyên VND, kiểm tra ở cả server và DB. Không tính bằng số thực. Dùng thời điểm có múi giờ, hiển thị theo Asia/Ho_Chi_Minh, phân biệt thời điểm nghiệp vụ và thời điểm ghi nhận.
- Khi hủy đơn đã cọc hoặc sửa giảm xuống dưới số đã nhận, hiển thị **Cần hoàn**. Chỉ ghi giảm tiền khi nhân viên xác nhận đã thực hoàn, nhập số, thời gian, quỹ chi, mã tham chiếu và lý do. Cho hoàn từng phần trong số cần hoàn còn lại, truy về khoản thu gốc, không vượt số thực nhận chưa hoàn. Đơn đã hủy còn nghĩa vụ hoàn vẫn mở được chức năng hoàn.
- Tách sửa sai sổ nhập liệu khỏi giao dịch hoàn thực tế. Không sửa hoặc xóa giao dịch gốc. Nếu có bút toán điều chỉnh, phải có tham chiếu, loại riêng, lý do và kiểm tra chống đảo hai lần. Không biến thao tác nhập sai thành bằng chứng chuyển tiền thật.

### 4.2. Công thức hiển thị

Trong ORDER-02, mặc định tổng hàng là tổng số lượng nhân đơn giá các dòng còn hiệu lực. Không tự thêm phí hoặc chiết khấu. Giữ nguyên giá trị đơn trước hủy để đối chiếu. Với nháp, hiển thị ước tính riêng và không tính vào số cần thu của đơn đã xác nhận.

```text
Đã nhận ròng = tổng thực nhận hợp lệ − tổng đã thực hoàn hợp lệ
Giá trị phải trả = tổng hàng đã xác nhận còn hiệu lực, bằng 0 khi hủy
Còn thu = max(giá trị phải trả − đã nhận ròng, 0)
Cần hoàn = max(đã nhận ròng − giá trị phải trả, 0)
```

Tổng hợp theo phiên bằng cách tính từng đơn rồi cộng riêng cột còn thu và cần hoàn. Không bù trừ nợ của hai khách. Không tính tiền cọc thành doanh thu hoặc cộng vào vốn ban đầu. Giữ ID nghiệp vụ ổn định để FIN-01 sau này đối chiếu từng khoản đúng một lần.

## 5. Phiếu soạn hàng và in lại

- Tạo mã phiếu ổn định cho đơn đã xác nhận. Có thể dùng mã đơn kèm phiên bản. Tạo bản chụp bất biến cho từng phiên bản trước khi in. Gồm shop, mã đơn và phiên, giờ Việt Nam, mã khách, SKU, tên, màu, size, số lượng, đơn giá, thành tiền, tổng, đã nhận ròng, số còn thu hoặc cần hoàn và ghi chú soạn hàng. Thông tin giao hàng chỉ xuất hiện trên bản thực sự cần giao, do người có quyền chọn. Không in bình luận, dữ liệu ngân hàng hoặc thông tin riêng thừa.
- Có **Xem trước**, **In** và **In lại** qua trình duyệt. Mặc định đề xuất khổ 80 mm, có bản A4 dự phòng. Tách CSS in, chữ tiếng Việt rõ, xuống dòng đúng, không cắt số tiền, không in menu. Đây là phiếu nội bộ. Chưa phát hành hóa đơn điện tử.
- Sau khi điều chỉnh đơn hoặc phát sinh cọc, hoàn, phải nhận biết phiên bản cũ. Mặc định in số liệu mới. Khi xem lại bản cũ, giữ nguyên số liệu lúc lập, đánh dấu bản cũ và cảnh báo trước khi in. Đơn hủy không được in dưới dạng phiếu còn hiệu lực. In lại cùng phiên bản giữ mã và số tiền. Hủy hộp thoại in không tạo đơn, không thu tiền, không đổi trạng thái giao. Nếu lưu lịch sử, phân biệt thao tác yêu cầu in với kết quả máy in vật lý.

## 6. Cấu trúc dữ liệu và nâng cấp an toàn

- Đọc migrations/001_drafts.sql trước khi thiết kế. Thêm migration tăng dần 002, giữ 001 và dữ liệu hiện hữu. Tổ chức bảng cho đầu đơn quản lý, dòng đơn và nguồn, thông tin giao nhận giới hạn quyền đọc, các khoản thu/hoàn, phiên bản phiếu và nhật ký nghiệp vụ. Tận dụng các khóa đã có, ràng buộc phòng, khách, dòng và đơn cùng phạm vi. Lập chỉ mục theo shop, phiên, mã đơn, trạng thái và mã giao dịch. Không tạo bản ghi tiền hoặc tự xác nhận cho nháp cũ khi migration.
- Cập nhật đồng bộ scripts/setup.js, scripts/check.js, scripts/test-postgres.js, lib/orders/database.js, lib/orders/practice.js, tests/engine.js và các test kiểm tra migration. Tìm mọi nơi đang cố định 001. Dùng cùng danh sách migration theo thứ tự cho DB thật và PGlite. Kiểm tra bảng, cột, khóa và phiên bản thực tế. Không chỉ đổi chuỗi “001” thành “002” hoặc đếm số bảng.
- scripts/setup.js hiện tìm bảng `draft_*` bằng biểu thức chính quy và chỉ cấp quyền cho một sequence. Kiểm tra quyền trên từng bảng và sequence mới. Tài khoản app không được thành quản trị. Các bản ghi tiền và lịch sử chỉ cấp quyền cần thiết để đọc và thêm. Không để lệnh setup lần hai trả lại quyền sửa/xóa ngoài ý muốn.
- Giữ đích mặc định da_banhang.shop_live, da_banhang_test.shop_practice và da_banhang_test.shop_tests tách biệt, tôn trọng .env hợp lệ trên máy. PGADMIN chỉ dùng khi khởi tạo hoặc nâng cấp. Thử DB rỗng, nâng từ 001 có dữ liệu, chạy lại lần hai và mô phỏng lỗi giữa chừng. So sánh số lượng đơn, dòng, SKU, lịch sử và tổng tiền trước/sau. Không drop, truncate, reset hay sao chép dữ liệu bán thật vào test. Chuẩn bị cách sao lưu và phục hồi trước khi áp dụng lên DB bán hàng. Không nâng DB đang phục vụ phiên LIVE. Có thể hoàn thành và bàn giao trên DB thử trước.
- Mọi thao tác ghi và kiểm tra phiên bản thực hiện cùng giao dịch. Khóa theo thứ tự nhất quán với store hiện tại. So khớp ID thao tác và nội dung chuẩn hóa trước khi báo phiên bản cũ cho lệnh thử lại. Cùng ID và nội dung trả kết quả cũ, cùng ID khác nội dung báo xung đột. Hai ID khác nhau vẫn cần khóa nghiệp vụ chống trùng. Đảm bảo lỗi giữa chừng rollback cả tiền, phiên bản và lịch sử. Không báo thành công trước commit.
- Có thể tách module quản lý đơn, tiền và phiếu. Không dồn mọi nghiệp vụ vào public/orders.js hay sửa connector ngoài phạm vi. Luôn lọc dữ liệu trả về theo quyền. Không nhét điện thoại hoặc địa chỉ vào draft_history đang có thể được phát cho nhiều màn hình.

## 7. Tiêu chí nghiệm thu bắt buộc

Dùng dữ liệu giả. Kiểm tra cả kết quả hiển thị và DB đọc lại. Bổ sung test thực thi vào các lệnh chuẩn của repo. Những ca chạm tới khóa, cạnh tranh ghi, tính duy nhất, quyền và migration phải chạy trên PostgreSQL thật ở DB thử.

| Ca | Thao tác | Kết quả phải chứng minh |
|---|---|---|
| 01 | Nháp có 2 × 65.000đ và 1 × 110.000đ. Kết thúc, F5, mở quản lý | Một đơn đúng khách, 3 món, 240.000đ. Không cần LIVE lại. Lịch sử gốc chỉ đọc |
| 02 | Thiếu địa chỉ giao hoặc còn hàng tạm, sau đó bổ sung | Lưu dở được, chưa xác nhận khi thiếu. Sau khi đủ thông tin, xác nhận đúng một đơn |
| 03 | Hai tab xác nhận cùng nháp. Tab kia vừa thêm mặt hàng | Tối đa một đơn, báo phiên bản thay đổi nếu có, không mất món. Không sửa lén từ ORDER-01 |
| 04 | Cọc 50.000đ trên đơn 240.000đ, F5 và khởi động lại | Một giao dịch, còn thu 190.000đ ở trang quản lý, tổng phiên và phiếu mới |
| 05 | Gửi lại sau mất ACK, bấm đúp, hai tab nhập cùng mã, tái dùng mã ở đơn khác | Không nhân tiền, báo đúng khoản đã lưu hoặc xung đột. Cùng ID khác dữ liệu bị chặn |
| 06 | Thêm một khoản 50.000đ có mã hợp lệ khác. Thu phần còn lại | Còn 140.000đ rồi 0đ. Đã thu đủ không tự đổi trạng thái giao |
| 07 | Đổi size, giảm số lượng, đổi giá có lý do, bỏ dòng | Tổng và chênh lệch đúng. Lưu bản trước và sau, người dùng nhìn được thay đổi |
| 08 | Đơn 240.000đ cọc 50.000đ, sau đó hủy | Còn thu 0đ, đã nhận ròng 50.000đ, cần hoàn 50.000đ. Chưa có giao dịch hoàn |
| 09 | Thực hoàn 20.000đ rồi 30.000đ trên đơn đã hủy | Cần hoàn lần lượt 30.000đ rồi 0đ. Thử lại không hoàn hai lần. Chặn hoàn vượt |
| 10 | Đơn khác đã nhận 200.000đ, sau sửa tổng còn 175.000đ | Cần hoàn 25.000đ, chưa phát sinh hoàn. Không bù trừ với nợ khách khác |
| 11 | Hai khoản đồng thời có tổng vượt số cần thu hoặc cần hoàn. Gây lỗi giữa giao dịch | Không vượt giới hạn, không có bản ghi dở dang. Số âm, 0, lẻ, tràn số bị chặn |
| 12 | Xem trước, in lại hai lần, hủy hộp thoại, đổi số tiền rồi xem phiếu cũ | Không tăng đơn hay tiền. Phiếu hiện hành đúng phiên bản, bản cũ có cảnh báo |
| 13 | Xem kênh khác, chuyển phòng, gửi mã phòng lạ, token cũ hoặc lệnh thực hành vào bán thật | Không đọc/ghi chéo, không rò thông tin nhận hàng, không tự tạo phòng |
| 14 | Cài mới, nâng 001 có nháp, chạy setup lần hai, thử rollback | Bảo toàn nháp, SKU và tiền cũ. Cả app và test xác minh đúng schema, phiên bản và quyền |
| 15 | Màn hình 375 px và laptop, hai tab, mất kết nối, in thử bằng PDF | Không tràn ngang, giữ phiếu đang nhập, đồng bộ đúng khi nối lại, tiền và chữ in rõ |

Chạy lại tối thiểu các lệnh sau khi đã cập nhật script và bảo đảm đích thử an toàn.

```powershell
npm.cmd run db:setup -- --test --practice
npm.cmd run db:setup -- --test --practice
npm.cmd run db:check -- --test --practice
npm.cmd test
npm.cmd run test:pg
git diff --check
```

## 8. Bàn giao

1. Cập nhật README, docs/KIEM_THU_ORDER_01.md cho FIX-02, tạo docs/KIEM_THU_ORDER_02.md và cập nhật đúng dòng tiến độ cùng nhật ký trong docs/ROADMAP_Shop_Tre_Em.md. Ghi migration, cách nâng cấp an toàn và cách quay lại nếu có sự cố. Không đưa dữ liệu riêng của shop vào tài liệu.
2. Cho chủ shop một đường dẫn thực hành local và kịch bản ngắn theo thứ tự tạo nháp, kết thúc, mở quản lý, xác nhận, cọc 50.000đ, kiểm tra còn 190.000đ, in lại rồi thử hủy và hoàn trên dữ liệu giả. Nếu cổng 3001 đang bận, dùng cổng thử riêng và báo đúng URL.
3. Báo riêng kết quả trước/sau FIX-02, ORDER-02, PostgreSQL, Chromium, ca bị bỏ qua, lỗi còn lại, tiến trình nào đã nạp mã mới và DB nào đã nâng cấp. Đối chiếu LIVE thật và máy in thật phải ghi **Chờ kiểm chứng thực tế** nếu chưa thử. Không tự nhận nghiệm thu thay chủ shop.
4. Dừng sau ORDER-02. Chưa chuyển sang kho, sổ quỹ hoặc thanh toán trực tuyến.
