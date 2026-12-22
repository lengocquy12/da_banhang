# ORDER-01 · Chốt đơn nháp từ bình luận TikTok LIVE

**Quyết định triển khai hiện tại** — Dùng PostgreSQL cài sẵn trên cùng máy Windows với ứng dụng, mặc định `localhost:5432`. Xem cấu hình ở mục 5.2. Giữ web tại `http://127.0.0.1:3000`. Không triển khai hạ tầng từ xa và không thay đổi cấu hình mạng. Nếu đã triển khai một phần ORDER-01, rà soát và bổ sung phần thiếu trên mã hiện tại.

**Nhiệm vụ lần này** — Kiểm tra hiện tượng bình luận xuất hiện hai lần trong LIVE-01, sửa lỗi nếu tái hiện được, sau đó triển khai ORDER-01 cho cả bốn cách chốt A, B, C và D trên cùng một màn hình. Chủ shop đã chọn phương án E. Thực hiện trực tiếp trong repo hiện có, chạy ứng dụng, kiểm thử, sửa lỗi và bàn giao để tôi dùng thử trên Windows 11.

Repo đích là [lengocquy12/da_banhang](https://github.com/lengocquy12/da_banhang). Lưu bản prompt này trong thư mục `docs/` nếu nó chưa nằm ở đó. Đọc hướng dẫn của repo, [docs/ROADMAP_Shop_Tre_Em.md](./ROADMAP_Shop_Tre_Em.md), [docs/Prompt_TikTok_LIVE_01.md](./Prompt_TikTok_LIVE_01.md) và nhật ký gần nhất. Nếu thư mục có thay đổi cục bộ, giữ nguyên công việc của tôi. Yêu cầu này cho phép đi tiếp từ LIVE-01 sang ORDER-01. Giữ các chức năng LIVE-01 và thay thế điểm dừng cũ bằng điểm dừng sau ORDER-01. Chưa làm ORDER-02.

## 1. Bối cảnh và phạm vi

- Shop quần áo, phụ kiện trẻ em đang bán qua TikTok LIVE không gắn giỏ hàng. Tôi đã dùng web trên laptop để xem một phòng LIVE công khai của shop khác. Ảnh cho thấy trạng thái đã kết nối và 7 dòng bình luận. Agent trước báo 25/25 test đạt. Đây là mốc đối chiếu ban đầu. Hãy chạy lại trên repo hiện tại.
- Ảnh bàn giao cho thấy Node.js 24.24.0 dùng riêng cho dự án và tiktok-live-connector 2.6.0. Kiểm tra lại runtime thực sự chạy, package-lock và gói đã cài. Giữ môi trường Node riêng, lệnh chạy hiện tại, giao diện tiếng Việt, Socket.IO và cổng 3000 nếu phù hợp. Không thay Node mặc định của Windows hay nâng connector chỉ để thử vận may.
- Mục tiêu thao tác khi bán hàng là đọc bình luận, chọn khách, kiểm tra sản phẩm, giá và số lượng, rồi thêm vào đúng đơn nháp bằng một lần bấm khi đã đủ dữ liệu. Tên hành động phải phản ánh kết quả. Dùng **Tạo đơn nháp** cho khách mới, **Thêm vào đơn** cho khách đã có đơn.
- Giữ tính năng xem kênh công khai. Chỉ cho xử lý đơn thật trong chế độ bán hàng của kênh shop đã cấu hình ở server. Không lấy người xem của shop khác làm dữ liệu khách hàng. Chuẩn bị cách chạy thử toàn bộ quy trình bằng dữ liệu tự tạo, ngay cả khi tôi chưa tự livestream.

## 2. Kiểm tra bình luận trùng trước khi gắn nút chốt

### Kết quả kiểm tra ban đầu trên đúng repo

Đã đối chiếu [commit 6d64596](https://github.com/lengocquy12/da_banhang/commit/6d64596766cbeeda3592c4df27f454a47bbc270f) của nhánh main. Agent cần kiểm tra các thay đổi mới hơn trong working tree. Kết quả dưới đây là mốc kiểm thử trên bản sao tạm, không có thay đổi nào đã được đẩy lên GitHub trong đợt kiểm tra này.

- `lib/chat.js` lấy `common.msgId` và `common.roomId`, dự phòng bằng phòng của kết nối. `preciseId` đã loại số JS không an toàn. `receivedAt` là giờ nhận ở server. `public/feed.js` hiển thị tới giây nên sáu dòng cùng một giây chưa chứng minh gửi cùng thời điểm.
- `public/channel.js` có `RecentIds` giữ 2.048 khóa `roomId:messageId`. Nếu thiếu một trong hai ID, hàm cho tin đi qua. Hai lớp lọc nằm ở `deliver` trong `lib/session.js` và `receive` trong `public/feed.js`. Chẩn đoán đã có trường **Thiếu ID để lọc trùng**. Trường này là số tổng, chưa thể chỉ ra dòng nào thiếu ID. Mở rộng phần đó, không tạo thêm bộ lọc theo nội dung.
- `lib/connector.js` đã đặt `processInitialData: false`. `lib/server.js` tạo một LiveSession cho mỗi socket. Giữ cô lập giữa các kênh xem thử. Khi bán hàng, đồng bộ trạng thái đơn qua phòng Socket.IO do server quản lý theo kênh và phiên đã xác thực. Không dùng ID tăng dần của tab làm khóa phòng nghiệp vụ. Với tin không có ID nguồn, hai phiên thu độc lập không bảo đảm đồng nhất, nên dùng chung luồng nhận của phòng bán hoặc buộc kiểm tra tay trước khi lưu.
- Server dùng `maxHttpBufferSize: 2048`. Với phiếu nhiều món, cân nhắc API HTTP giới hạn kích thước hợp lý trước middleware 404 và chỉ gửi thay đổi trạng thái qua Socket.IO. Giữ kiểm tra Host, Origin và giới hạn loopback. Không gửi toàn bộ payload TikTok từ web về server.

**Kiểm chứng trên Node 24.24.0 và Chromium** — Đã chạy 25/25 test gốc thành công và 8 biến thể cục bộ qua nguồn giả của `tests/fixture.js`, server thật, Socket.IO và DOM thật. Trong 6 biến thể đầu, phát 7 sự kiện với cặp nghi trùng ở vị trí 3 và 5, cùng khách và cùng nội dung. Hai biến thể cuối là bộ ở mục 2.3.

| Dữ liệu cặp 3 và 5 trong test | Số dòng web | Thiếu ID | Nhận xét |
|---|---:|---:|---|
| Cùng ID, cùng phòng 101 | 6 | 0 | Đã lọc bản phát lại |
| Hai ID chuỗi khác nhau, cùng phòng | 7 | 0 | Giữ cả hai |
| Cả hai thiếu ID | 7 | 2 | Giữ cả hai để tránh mất tin |
| Chỉ dòng 5 thiếu ID | 7 | 1 | Không thể chứng minh trùng |
| Cả hai ID đã bị ép thành số không an toàn | 7 | 2 | Được coi là thiếu ID |
| Cùng ID, gói thứ 5 khai phòng 202 trên kết nối phòng 101 | 7 | 0 | Lỗi cần sửa. Sau khi chặn gói sai phòng chỉ còn 6 dòng |

### Lỗi đã tái hiện cần sửa trong lần chạy này

Trên kết nối đang hoạt động của phòng 101, gói mang `common.roomId = "202"` vẫn đi qua vì `chat.roomId ??= roomId` chỉ bổ sung giá trị thiếu. Client cũng chỉ kiểm tra mã lần kết nối và không từ chối phòng khác khi đã có phòng hiện tại. Đây là lỗi kiểm tra phòng khi nhận gói bất nhất. Chưa có bằng chứng nó gây ra hai dòng trong ảnh thật.

- Viết test hồi quy trước khi sửa. Trong `tests/session.test.js`, dùng helper `setup(t)`, gọi `source.ready("101")`, chờ `tick()`, phát lần lượt `source.chat("7001", "Dọn 10", user, "101")`, một tin của khách khác, rồi `source.chat("7001", "Dọn 10", user, "202")`. Kỳ vọng chỉ hai tin hợp lệ. Thử thêm ID hoàn toàn mới ở phòng sai để chứng minh đang kiểm tra phòng, không phải xóa trùng theo ID. Thử cả gói chờ trước khi connect hoàn tất.
- Trong `lib/session.js`, sau khi có phòng của kết nối và trước `seen.accept`, nếu cả hai ID phòng hợp lệ mà không khớp thì bỏ gói, tăng số đếm sai phòng và không cho phép tạo đơn. Thiếu ID phòng trên tin thì dùng phòng đã xác định của kết nối. Khi connector chưa trả phòng, có thể dùng phòng hợp lệ đầu tiên làm mốc tạm cho chế độ xem, không cho ghi đơn tới khi xác minh đúng phòng bán.
- Trong `public/app.js`, kiểm tra thêm phòng khi nhận `live:chat` trước khi chuyển cho `receive`. Vẫn cho đổi phòng thật khi trạng thái kết nối mới đã xác nhận. Không tiếp tục dùng mốc phòng cũ khi chuyển kênh. Kiểm thử qua `tests/browser.test.js` rằng tin sai phòng không lọt vào DOM, số đếm hay đơn.
- Trên bản sao tạm đã thử thêm kiểm tra ID phòng ở server và client. Ca sai phòng giảm từ 7 xuống 6 dòng, 7 biến thể khác giữ nguyên và 25/25 test gốc vẫn đạt. Agent cần áp dụng vào repo hiện tại, thêm test hồi quy lâu dài, chạy lại và báo kết quả. Không coi đây là bản sửa đã triển khai.

### 2.1. Trường hợp cần điều tra

Trong ảnh LIVE-01, dòng 3 và dòng 5 cùng tài khoản, cùng nội dung “Dọn 10”, cùng hiển thị 10:50:19. Xen giữa là bình luận của người khác. Nhiều người cũng gửi nội dung tương tự. Ảnh không có ID sự kiện, nên chưa biết đây là hai tin thật, một sự kiện bị phát lại hay một dòng bị vẽ hai lần.

1. Tìm mã xử lý CHAT, hàm chuẩn hóa, bộ lọc trùng, điểm phát Socket.IO, nơi đăng ký listener phía trình duyệt, hàng đợi hiển thị và bộ đếm. Đọc type hoặc mã giải mã của đúng phiên bản cài đặt để biết đường dẫn ID thực tế. Đối chiếu [tài liệu connector](https://github.com/zerodytrash/TikTok-Live-Connector) khi cần. Không mặc định mọi phiên bản đều có cùng trường.
2. Nếu còn log kỹ thuật hợp lệ của phiên cũ, đối chiếu hai sự kiện. Nếu không, ghi rõ **Không đủ dữ liệu để kết luận về hai dòng trong ảnh**. Dựng lại các trường hợp ở mục 2.3 bằng test cục bộ. Tiếp tục làm ORDER-01, không chờ tôi tự phát LIVE.
3. Kiểm tra riêng việc nạp lại dữ liệu lúc kết nối, tùy chọn `processInitialData`, callback đăng ký nhiều lần, listener tồn tại sau reconnect, hai đường phát cùng một event, lịch sử đè lên luồng mới, client append hai lần và sự kiện muộn từ phòng trước. Dọn đúng handler của phiên, không xóa listener của phiên khác. Không dùng tùy chọn tắt lịch sử làm biện pháp chống trùng duy nhất.
4. Mở rộng mục **Chẩn đoán** bằng chế độ theo dõi cục bộ, mặc định tắt. Đếm riêng số sự kiện CHAT đầu vào, số bỏ qua do trùng, số thiếu ID, số chấp nhận, số phát tới từng tab, số trình duyệt nhận và số lần thêm dòng mới. Tách số dòng đang hiển thị khỏi tổng số đã nhận. Khi cần so sánh hai dòng, hiện mã tham chiếu ngắn do server gán, trạng thái ID nguồn, mã phòng rút gọn, thời điểm nhận tới mili giây và lớp nào phát hiện lặp. Chỉ giữ lịch sử ngắn trong RAM. Không ghi bình luận, tên, ID khách thô, cookie hay token vào log. Không dùng mã rút gọn làm khóa.
5. Với một tab, nếu cùng ID nguồn tới hai lần ở connector, kiểm tra bộ lọc trước khi phát. Nếu server nhận một sự kiện nhưng một tab nhận hai lần, kiểm tra đường phát và listener. Nếu tab nhận một nhưng vẽ hai, sửa phía giao diện. Hai tab mỗi tab nhận một lần là bình thường. Nếu tìm ra lỗi, viết test tái hiện trước, lưu kết quả trước và sau sửa, rồi chạy lại toàn bộ test.

### 2.2. Quy tắc giữ hoặc loại sự kiện

| Bằng chứng | Xử lý trên web | Xử lý khi chốt |
|---|---|---|
| Cùng kênh, cùng phòng, cùng ID tin đáng tin cậy | Chỉ thêm một dòng, tăng bộ đếm một lần trong cửa sổ chống trùng | Một bình luận chỉ được ghi nhận một lần, kể cả sau khi tải lại |
| Cùng người, cùng chữ, cùng giây nhưng ID khác nhau | Giữ cả hai. Có thể gắn nhãn “Có thể khách nhắc lại” | Nếu mặt hàng tương tự đã được chốt, cho xem dòng cũ và chọn “Mua thêm” hoặc “Bỏ qua” |
| Khác khách cùng gửi một câu | Giữ riêng, không dùng nội dung làm khóa | Không gộp khách |
| Thiếu ID, ID bằng 0, rỗng, không hợp lệ hoặc đã mất độ chính xác | Giữ tin, chỉ báo nghi lặp nếu có căn cứ | Cần kiểm tra thủ công, không chốt nhanh. Khóa thao tác theo mã dòng nội bộ ổn định |
| Hai phòng khác nhau trùng ID tin | Phân biệt theo phòng, chặn sự kiện cũ khi đổi kênh | Hai phiên độc lập |

- Dùng khóa có phạm vi nguồn, kênh, phòng và ID sự kiện. Chuẩn hóa các ID 64-bit thành chuỗi từ dữ liệu còn chính xác. Không ép qua Number. Nếu đã nhận số không an toàn, đổi lại thành chuỗi cũng không khôi phục được dữ liệu. Ghi nhận là ID yếu và tìm đường đọc đúng từ kiểu gốc.
- Dùng bộ nhớ đệm có giới hạn cho luồng hiển thị. Duy trì qua reconnect cùng phòng, độc lập với danh sách 500 dòng. Phân biệt phiên LIVE thật với từng lần kết nối socket. Kiểm tra lại mã phiên ở callback cũ. Không đặt khóa chung làm tab thứ hai mất bình luận.
- Khi thiếu ID, cấp mã nội bộ một lần tại điểm nhận để các tab cùng luồng thống nhất tham chiếu. Nếu không chứng minh được hai bản tin là một, không tự loại. Ghi rõ giới hạn sau reconnect. Không dùng riêng tên khách, thời gian, nội dung đã bỏ dấu hoặc mã giả sinh lại mỗi lần nhận để kết luận trùng.

### 2.3. Bộ dữ liệu tái hiện bắt buộc

Dùng tài khoản giả U1, U2, U3, cùng phòng R1. Sáu sự kiện đầu có cùng giờ hiển thị tới giây. Cột ID bên dưới là chuỗi. Lặp lại cùng thứ tự qua adapter thử nghiệm, rồi kiểm thử tới DOM.

| Lượt | Khách | ID tin | Nội dung | Kết quả |
|---|---|---|---|---|
| 1 | U1 | 7300000000000000001 | Dọn 10 | Hiện |
| 2 | U2 | 8201 | Dọn 10 | Hiện riêng |
| 3 | U1 | 7300000000000000001 | Dọn 10 | Bỏ đúng bản phát lại dù không liền nhau |
| 4 | U1 | 7300000000000000002 | Dọn 10 | Hiện, ID khác lượt 1 |
| 5 | U3 | thiếu | Dọn 10 | Hiện, thiếu ID |
| 6 | U3 | thiếu | Dọn 10 | Hiện, nghi lặp |
| 7 | U2 | 8202 | Đã săn | Hiện |

Mong đợi ở một tab là **7 sự kiện vào, 1 bản phát lại bị loại, 2 tin thiếu ID và 6 dòng hiển thị**. Chạy thêm biến thể đổi ID lượt 3 thành ID mới, phải hiện đủ 7. Hai số dài ở lượt 1 và 4 sẽ trùng nếu ép sang Number trong JavaScript. Đây là dữ liệu test độc lập, không dùng nó để kết luận ảnh thật có 6 hay 7 tin hợp lệ.

## 3. Bốn cách chốt trên cùng một màn hình

### 3.1. Danh mục tối thiểu

Tạo giao diện thêm và sửa nhanh mã mẫu, tên, tên gọi khi LIVE, mã SKU theo màu và size, giá bán VND, trạng thái đang bán. Cho tìm theo mã, tên hoặc bí danh. Một mẫu có thể có nhiều biến thể. Hỗ trợ phụ kiện không yêu cầu size. Chưa có số liệu kho nên không gắn nhãn “Còn hàng”.

Hỗ trợ giá mặc định theo SKU và giá LIVE do shop thiết lập cho phiên. Cho phép nhân viên nhập giá thủ công, hiển thị rõ chênh lệch và yêu cầu xác nhận nếu khác giá shop. Ghi lại giá gốc, giá áp dụng, lý do điều chỉnh và thời điểm. Bình luận của khách chỉ gợi ý, không được tự thay giá của shop.

### 3.2. Cách nhận diện

Không bắt người bán chọn trước A, B, C hoặc D. Phân tích tự động bằng quy tắc xác định được, cho sửa kết quả bằng tay. Giữ nguyên câu gốc để đối chiếu. Ưu tiên ý định hỏi, đổi, hủy trước khi nhận diện mua. Chuẩn hóa khoảng trắng, chữ hoa thường và từ viết tắt. Dùng đối sánh không dấu để tìm gợi ý khi tên không mơ hồ.

| Cách | Bình luận mẫu | Hành vi cần có |
|---|---|---|
| A · Mã và giá | A01 65 | Tìm A01, đề xuất 65.000đ nếu quy ước nghìn đồng đang bật và dữ liệu khớp. Yêu cầu chọn biến thể còn thiếu |
| B · Mã, màu, size | A01 hồng 90 x2 | Tìm đúng SKU, size 90, số lượng 2, lấy giá phiên hoặc giá danh mục |
| C · Tên gọi và giá | Gấu 65, gau 65k | Tra bí danh Gấu. Nếu nhiều mẫu hoặc thiếu màu, size thì mở danh sách để nhân viên chọn |
| D · Tự do | Chị lấy bộ bên trái cho bé 12kg | Mở phiếu thao tác tay gắn với khách và tin nguồn. Chọn mẫu, biến thể, giá, số lượng hoặc nhập nhanh tên hàng nếu chưa có mã |

- Cho cấu hình qua giao diện quy ước số trần theo nghìn đồng. Ban đầu chỉ gợi ý khi khớp giá, còn mơ hồ thì hỏi nhân viên. Nhận `65k`, `65.000đ`, `65000`, `x2`, `2 bộ`, `size 90`, `12kg`. Không coi số nằm trong mã A01 là số lượng. Không suy ra size bắt buộc từ cân nặng.
- Nếu `A01 90` vừa khớp size 90 vừa có thể là 90.000đ, hiển thị hai lựa chọn rõ nghĩa. Không ghi đơn cho tới khi người bán giải quyết phần mơ hồ. `Dọn 10`, `don10` hoặc `Đã săn` không mặc nhiên là giá hay số lượng. Chỉ dùng quy ước đã cấu hình theo phiên, nếu không thì cho chốt tay.
- `A01 còn không?`, `A01 giá bao nhiêu?`, `hủy A01`, `đổi sang 100` phải gắn nhãn tương ứng. Không tạo, sửa hoặc hủy đơn tự động. Nhân viên chủ động chọn dòng cần xử lý và xác nhận. Nếu một câu chứa nhiều món, mở phiếu cho phép chọn nhiều dòng, lưu nguyên nhóm trong một thao tác.
- Chốt tay được phép dùng dòng hàng tạm với tên, đơn giá, số lượng và thông tin biến thể cần thiết nếu chưa có SKU. Đánh dấu **Chưa gắn SKU**, cho phép gắn sau mà giữ nguyên số tiền đã nhập. Không tự tạo SKU hoặc bỏ qua biến thể bắt buộc của mẫu đã nhận diện.

## 4. Thao tác của người bán

- **Máy tính** — Giữ danh sách bình luận làm vùng chính. Đặt đơn nháp của khách đang chọn ở cạnh phải. Thanh trên cùng gọn, hiển thị kênh, chế độ, trạng thái kết nối, số khách có đơn, số món và tổng giá trị nháp. Không che nội dung bằng bảng thống kê lớn.
- **Điện thoại** — Một cột ở 375 px. Chạm vào bình luận để mở bảng chốt từ dưới lên, có nút lưu dễ bấm. Khi đóng, quay lại đúng vị trí. Bình luận mới không được làm đổi khách hoặc sản phẩm đang sửa.
- Mỗi dòng có giờ, ảnh nếu có, tên, username, nội dung, gợi ý sản phẩm và hành động. Khi đủ dữ liệu và không có cảnh báo, bấm một lần để lưu. Chỉ tô xanh và ghi **Đã chốt nháp** khi server xác nhận đã ghi DB. Bấm lại để mở đơn liên quan. Nếu lưu lỗi, giữ nguyên dữ liệu để thử lại an toàn.
- Lọc nhanh Tất cả, Chưa xử lý, Cần tư vấn, Nghi lặp, Đã chốt. Tìm theo mã khách, tên, username hoặc nội dung. Gán mã khách ngắn duy nhất trong phiên như #001. Chạm vào khách để xem các bình luận còn trong bộ nhớ phiên, các món đã lưu và tổng tiền.
- Cho đổi số lượng, sửa giá, thêm món và bỏ dòng nháp sau xác nhận. Ghi lịch sử thay đổi. Khi hết dòng đang tính tiền, loại đơn khỏi tổng. Nếu muốn khôi phục dòng từ bình luận cũ, dùng thao tác khôi phục có xác nhận, không tạo trùng.
- Cập nhật trạng thái cho các tab cùng phiên sau khi ghi thành công. Giữ neo cuộn, thông báo tin mới và giới hạn 500 dòng của LIVE-01. Không tự chọn khách khác khi có tin mới. Giữ thông tin nguồn của dòng đang soạn dù nó vừa ra khỏi danh sách 500 dòng.

## 5. Lưu nháp, gom khách và chống chốt trùng tại server

### 5.1. Phạm vi dữ liệu

- **Xem thử** là mặc định cho mọi kênh công khai. Không lưu hồ sơ khách, lịch sử chat hoặc đơn từ kênh này. Server từ chối thao tác ghi dù client tự gửi lệnh chốt.
- **Bán hàng** chỉ bật trên kênh shop đã cấu hình phía server, đối chiếu với kênh và phòng mà connector đang nhận. Ưu tiên ID chủ kênh ổn định khi có. Không tự đưa username vừa nhập vào cấu hình. Khi đổi kênh, mất xác nhận phiên hoặc có callback từ phòng cũ, không ghi nhầm vào phiên mới.
- **Thực hành cục bộ** cho phép tôi bấm thử ngay khi chưa mở LIVE. Chỉ bật bằng lệnh chủ động như `npm run practice`, có nhãn rõ “THỰC HÀNH · Dữ liệu giả”, phòng và dữ liệu thử tách khỏi DB bán hàng. Có nút phát lại bộ kiểm tra ở mục 2.3 và các tình huống A–D. Không chạy connector thật ở chế độ này, không dùng dữ liệu khách thật và không bao giờ tự chuyển sang thực hành khi LIVE lỗi. Giữ `npm start` hoạt động như trước.
- Tiếp tục giới hạn ứng dụng trên loopback. Xác thực phạm vi phòng, quyền thao tác, nguồn sự kiện, giá, số lượng và phiên bản đơn ở server. Không tin cậy ID khách, quyền bán, tổng tiền hay trạng thái “đã xử lý” do trình duyệt tự khai. Không hiển thị HTML từ bình luận.

### 5.2. PostgreSQL local trên máy chủ shop

Dùng dịch vụ PostgreSQL trên máy Windows đang chạy ứng dụng. Kiểm tra phiên bản thực tế, ưu tiên tương thích PostgreSQL 17. Không cài thêm một instance nếu máy đã có dịch vụ phù hợp. Không yêu cầu Docker, dịch vụ cloud, tên miền, VPN hoặc tunnel. Không mở cổng ra LAN hay Internet. Không thay đổi firewall, quyền truy cập mạng, `postgresql.conf` hoặc `pg_hba.conf`.

**Chuẩn bị database một lần**

1. Dùng kết nối local của dự án. Tên hiển thị `postgres 2` trong DBeaver là nhãn kết nối, chưa xác định tên database hay tài khoản. Không đọc mật khẩu từ DBeaver. Không dùng các kết nối công việc khác. Nếu đã có database của shop thì xác minh cấu hình và schema, giữ dữ liệu và migration hiện hữu.
2. Nếu tạo mới, mặc định dùng `da_banhang` cho đơn của shop và `da_banhang_test` cho test, thực hành. Cả hai nằm trên một PostgreSQL local. Tách thực hành và test tự động bằng schema riêng để việc chạy test không xóa các đơn đang tập chốt. Không dùng DB `postgres` để lưu dữ liệu ứng dụng. Những tên này là giá trị đề xuất, không ghi đè tên hợp lệ đã cấu hình.
3. Với dự án Node.js hiện tại, dùng `pg` và pool ở backend. Nếu repo đã bổ sung thư viện PostgreSQL tương đương, tận dụng thư viện đó. Dùng truy vấn tham số hóa. Mỗi transaction phải dùng cùng một kết nối từ đầu đến cuối, rollback khi lỗi và trả kết nối về pool.
4. Nếu đã có quyền tạo DB tại máy local, chỉ khởi tạo những tài nguyên của dự án còn thiếu. Nếu thiếu quyền, bàn giao script SQL riêng có hướng dẫn chạy trong DBeaver và tiếp tục làm các phần độc lập. Chỉ dùng tài khoản đủ quyền cho bước khởi tạo hoặc migration. Ứng dụng chạy với tài khoản riêng có quyền cần thiết cho dữ liệu shop, không dùng superuser. Không đặt lại mật khẩu hoặc xóa DB có sẵn.
5. Thêm cấu hình mẫu không chứa bí mật vào `config/local.env.example`. Giữ file `.env` thật ở gốc dự án ngoài Git và ngoài `public/`. Nạp ở backend trước khi tạo pool, không đổi giá trị môi trường đã được người dùng khai báo. Tên biến dưới đây dùng cho dự án mới. Nếu repo đang dùng tên khác, giữ một cách cấu hình nhất quán và ghi rõ cách đối chiếu trong README.

```dotenv
PGHOST=localhost
PGPORT=5432
PGDATABASE=da_banhang
PGUSER=shop_app
PGPASSWORD=
PGTESTDATABASE=da_banhang_test
```

Để trống mật khẩu trong mẫu. Chủ shop tự điền trên máy của mình nếu cần. `PGTESTDATABASE` là biến của ứng dụng, phải ánh xạ rõ ràng sang tùy chọn `database` của pool khi test hoặc thực hành. Kiểm tra đích thực tế trước mọi thao tác ghi. Không dùng biến kết nối cloud còn lưu trong môi trường, không tự chuyển sang DB bán hàng nếu thiếu DB thử. Không ghi mật khẩu hoặc chuỗi kết nối đầy đủ vào log.

**Kiểm tra và migration**

- Bổ sung lệnh `npm run db:check` để kiểm tra kết nối, hiển thị host, port, database, role, phiên bản server và trạng thái migration. Hỗ trợ kiểm tra riêng đích thử. Có thể đối chiếu bằng truy vấn sau trên DBeaver.

```sql
SELECT current_database() AS database_name,
       current_user AS role_name,
       inet_server_addr() AS server_ip,
       inet_server_port() AS server_port,
       current_setting('server_version') AS pg_version;
```

- Tạo migration có phiên bản, chạy lại không tạo trùng và không xóa dữ liệu cũ. Tách đích thật và đích thử tường minh trong lệnh hoặc tham số. Không tự nạp dữ liệu minh họa vào `da_banhang`. Test phải từ chối chạy nếu DB thử trùng DB bán hàng. Không chạy lệnh dọn dữ liệu ngoài phạm vi schema test do bộ kiểm thử tạo.
- Nếu PostgreSQL chưa chạy, sai thông tin đăng nhập hoặc thiếu bảng, vẫn cho phép LIVE-01 xem bình luận. Hiện lỗi kết nối đã lọc, chặn ghi đơn và giữ nội dung đang soạn. Khi DB trở lại, cho thử lưu lại bằng khóa yêu cầu cũ. Không báo lưu thành công trước khi commit và không lưu tạm đơn bán hàng vào RAM như thể đã ghi DB.

### 5.3. Dữ liệu và tính nhất quán

Thiết kế tối thiểu gồm phiên LIVE, khách theo phiên, mẫu và biến thể, bí danh, giá phiên, đơn nháp, dòng hàng, liên kết sự kiện được chốt và lịch sử thao tác. Chỉ lưu thông tin tối thiểu của tin được chọn để tạo đơn. Không lưu toàn bộ luồng chat.

1. **Gom khách.** Một đơn nháp đang mở cho mỗi tổ hợp kênh bán, phiên LIVE và định danh khách ổn định. Dùng ràng buộc duy nhất phù hợp tại DB. Tải lại web, bật tab thứ hai hoặc reconnect cùng phòng phải tìm lại đúng đơn và mã khách. Cùng tên nhưng khác ID là hai khách. Thiếu định danh thì yêu cầu chọn khách hoặc tạo khách tạm riêng, không gộp tất cả giá trị rỗng.
2. **Giữ đúng nguồn.** Một khóa duy nhất ở bảng ghi nhận bình luận cho mỗi sự kiện nguồn đáng tin trong kênh và phòng. Mỗi bản ghi liên kết được một hoặc nhiều dòng trong cùng lần chốt. Không đặt ràng buộc làm một bình luận nhiều món chỉ lưu được món đầu. Không dùng số thứ tự hiển thị hoặc socket ID làm định danh sự kiện.
3. **Chống lặp thao tác.** Mỗi lần người bán chủ động lưu có khóa yêu cầu ổn định khi gửi lại. Bảo vệ cả trường hợp hai tab tạo hai khóa yêu cầu khác nhau nhưng chốt cùng một sự kiện. Chạy tìm hoặc tạo khách, đơn, ghi nhận sự kiện, thêm dòng và lịch sử trong một transaction. Khi yêu cầu đã thành công nhưng mất phản hồi, trả lại kết quả cũ. Nếu cùng khóa mà nội dung yêu cầu khác, báo xung đột để nhân viên kiểm tra, không cộng thêm.
4. **Sửa đồng thời.** Dùng phiên bản đơn hoặc cơ chế tương đương. Hai nhân viên thao tác cùng lúc không được làm mất dòng hoặc ghi đè thay đổi chưa xem. Sau commit, đồng bộ trạng thái theo phòng. Khi reconnect, truy vấn lại trạng thái chốt từ DB để phục hồi màu và đơn. Khóa giao diện chỉ hỗ trợ thao tác, không thay được transaction và ràng buộc DB.
5. **Tính tiền.** Đơn giá là VND nguyên, số lượng nguyên dương có giới hạn hợp lý. Lưu giá tại thời điểm chốt, không đổi theo giá danh mục sửa sau đó. Tổng đơn bằng tổng số lượng nhân đơn giá của các dòng còn hiệu lực. Tách số khách, số đơn và số món. Dùng nhãn **Tổng giá trị đơn nháp**, không ghi nhận doanh thu, tiền cọc, tiền thực thu hoặc xuất kho.

## 6. Kiểm thử bắt buộc

Dùng test tự động cho quy tắc, test tích hợp với DB thử riêng cho transaction và kiểm tra trình duyệt cho thao tác thực tế. Không chạy thử phá dữ liệu bán hàng. Dùng dữ liệu sau trong test hoặc lệnh thực hành.

- A01, bí danh Gấu, màu hồng, size 90 và 100, giá 65.000đ. A01 có nhiều biến thể nên phải chọn đúng size.
- N01, bí danh Nón mây, một biến thể, không yêu cầu size, giá 35.000đ.
- U1 và U2 có cùng tên hiển thị nhưng khác định danh. Chỉ dùng tên và ID giả trong fixture.

| Ca | Thao tác | Kết quả cần đạt |
|---|---|---|
| 01 | Chạy lại test gốc và hai biến thể mục 2.3 | Không mất chức năng xem. Đếm đúng 6 rồi 7 dòng, không xóa tin thật |
| 02 | Ngắt, nối lại cùng phòng 5 lần, phát một sự kiện mới | Mỗi tab thấy đúng một dòng, không tăng số listener qua từng lần nối |
| 03 | Chuyển A sang B khi A trả sự kiện muộn. Thử một ID giống nhau ở hai phòng | Không lẫn dữ liệu, không lọc nhầm tin B |
| 04 | U1 gửi A01 65, Gấu 65 và tin tự do có 12kg | Có gợi ý, cho chọn size hoặc nhập tay. Chưa bấm lưu thì DB chưa có đơn |
| 05 | U1 gửi A01 hồng 90 x2, bấm lưu. U1 gửi N01 35k, bấm thêm | Một đơn, hai dòng, ba món, 165.000đ. Sau khi đổi số lượng bộ từ hai xuống một còn 100.000đ |
| 06 | U2 trùng tên U1 mua N01. U1 quay lại ở phiên LIVE khác | Đơn và mã khách được phân biệt theo đúng phiên, không gộp do trùng tên |
| 07 | Hỏi giá, đổi, hủy, giá mâu thuẫn, hai bí danh trùng, size và giá đều có thể là 90 | Không tự ghi đơn hoặc đổi giá. Người bán xử lý được bằng tay |
| 08 | Hai tab bấm cùng tin gần như đồng thời với khóa yêu cầu khác nhau. Gửi lại sau mất ACK | Một lần ghi nhận, một nhóm dòng, đúng tổng tiền. Hai tab cùng thấy trạng thái đã chốt |
| 09 | Hai tin khác ID cùng khách cùng nội dung, hoặc tin thiếu ID | Không mất tin. Cho người bán so sánh, bỏ qua hoặc xác nhận mua thêm |
| 10 | Hai tab đồng thời thêm hai tin khác nhau của U1 vào đơn mới | Một đơn nháp đang mở, đủ hai nguồn sau xử lý, không mất dòng |
| 11 | Một tin có hai món. Gây lỗi giữa lúc lưu, thử lại, hủy rồi khôi phục | Lỗi giữa chừng không để đơn dở. Thử lại đúng hai món, không tạo dòng thừa |
| 12 | Khởi động lại server, mở lại phiên, sửa giá danh mục | Khôi phục đúng đơn, giá cũ, lịch sử và trạng thái đã chốt |
| 13 | Kênh xem thử gửi yêu cầu tạo đơn, đổi phòng giữa lúc soạn, DB mất kết nối | Server từ chối ghi sai phạm vi, không có trạng thái xanh giả. Luồng xem vẫn chạy |
| 14 | Mở chế độ thực hành, thử chốt tự do, sửa, bỏ dòng cuối và lọc đơn | Không tác động DB thật, không lẫn phòng, tổng tiền và số đơn nháp cập nhật đúng |
| 15 | Màn hình 375 px và laptop, 1.000 bình luận trong test | Giữ 500 dòng, bộ đếm đúng, không nhảy khách đang sửa, không nhân listener hoặc tràn ngang |
| 16 | Chạy kiểm tra kết nối, migration hai lần trên DB thử, lưu đơn, khởi động lại | Đúng PostgreSQL local, dữ liệu còn nguyên và không tạo trùng |
| 17 | Cố tình để thiếu đích thử hoặc cấu hình trùng đích bán hàng | Dừng trước khi ghi, không nạp mẫu hoặc xóa dữ liệu. Thực hành và test không ảnh hưởng nhau |

Kiểm tra transaction trên PostgreSQL local bằng DB thử riêng. Không dừng dịch vụ PostgreSQL dùng chung trên máy để giả lập mất kết nối. Có thể cấu hình riêng tiến trình thử trỏ vào một cổng local không phục vụ. Khi môi trường thiếu điều kiện, vẫn chạy các test độc lập, báo đúng test bị chặn kèm nguyên nhân. Không lấy test mô phỏng để kết luận đã kiểm chứng giao dịch đồng thời trên PostgreSQL hay nhận tin thật từ TikTok.

## 7. Bàn giao và điểm dừng

- Giữ `start-live.cmd` và cập nhật README với lệnh PowerShell có thể sao chép để khởi động LIVE-01, cấu hình kênh bán, tạo DB và chạy migration, chạy test, bật thực hành và mở URL. Nếu cần hai tab để thử đồng thời, ghi rõ cách đưa hai tab vào cùng phiên thử.
- Hướng dẫn tôi kiểm tra nhanh theo trình tự mở thực hành → phát bộ tin lặp → xem mục Chẩn đoán → chốt hai bộ và một nón → đối chiếu 165.000đ → thử nhấn chốt lại từ tab khác → tải lại. Hướng dẫn riêng cách kiểm tra trên kênh thật của tôi khi có LIVE. Không gửi tin thử vào kênh khác.
- Cập nhật bảng tiến độ và nhật ký ngay trong `docs/ROADMAP_Shop_Tre_Em.md`, không tạo bản khác ở thư mục gốc. LIVE-01 đã có bằng chứng người dùng nhận được bình luận, nhưng chưa đủ để xác nhận tỷ lệ thiếu, trùng hay độ ổn định dài hạn. Ghi ORDER-01 theo đúng mức kiểm chứng và ghi rõ quyết định hiện tại là PostgreSQL local. Giữ nguyên nhật ký của các lần trước.
- Phần đầu báo cáo trả lời thẳng **Có lỗi trùng ở đâu?** Ghi riêng kết luận cho hai dòng trong ảnh, kết luận từ mã nguồn, kết quả tái hiện và kết quả kiểm tra sau sửa. Nếu không đủ ID, nêu giới hạn và cách xem lần sau. Nêu tệp hoặc hàm đã sửa và test chứng minh. Không gán nguyên nhân lịch sử từ một ca mô phỏng.
- Báo số test đạt, lỗi, bỏ qua theo nhóm, bằng chứng cho hai tab và DB, URL dùng thử, giới hạn còn lại. Nếu máy cho phép, để web chạy cục bộ và ghi rõ chế độ nào đang mở. Không tự triển khai lên Internet.
- Dừng sau ORDER-01. Chưa thu cọc, xác nhận bán chính thức, in bill, tạo vận đơn, tự động nhắn khách, kết nối AI trả phí, trừ kho hay ghi sổ tài chính.
