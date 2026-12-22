# TikTok LIVE và chốt đơn nháp ORDER-01

Dùng trên máy Windows chạy ứng dụng. Cả hai trang chỉ lắng nghe tại `127.0.0.1`.

| Trang | Dùng khi nào | Dữ liệu |
|---|---|---|
| [Xem LIVE](http://127.0.0.1:3000/) | Mở mặc định ở **Xem thử**. Chỉ bật **Bán hàng** trên kênh đã cấu hình. | Xem thử chỉ giữ tin trong bộ nhớ. Đơn thật ghi vào `da_banhang.shop_live` sau khi xác minh kênh và phòng. |
| [Thực hành](http://127.0.0.1:3001/?phien=101) | Học chốt đơn khi chưa phát LIVE. Có nhãn **THỰC HÀNH · Dữ liệu giả**. | `da_banhang_test.shop_practice`, chỉ dùng khách và tin giả. |

Chủ shop đã thấy bình luận trong một LIVE công khai. Ảnh bàn giao chưa cho biết tỷ lệ thiếu, trùng hoặc độ ổn định lâu dài. [Bằng chứng kiểm thử và giới hạn](docs/KIEM_THU_ORDER_01.md).

## Xem lại sau khi LIVE kết thúc

Trên phiên bản FIX-01, chọn **Phiên đã lưu** ở đầu trang sau khi LIVE kết thúc hoặc sau khi tải lại. Có thể mở danh sách ngay từ màn hình ban đầu khi máy đã cấu hình kênh shop. Chọn số phiên để xem giờ Việt Nam, khách, từng SKU, số lượng, đơn giá và giá trị nháp. Các dòng đã bỏ vẫn hiện để đối chiếu và được loại khỏi tổng. Bấm **Tất cả phiên** để quay lại.

- Cổng 3000 chỉ cho đọc phiên của kênh cấu hình tại máy. Khi đang xem một kênh công khai, tab đó không có quyền truy vấn đơn bán hàng. Cổng 3001 chỉ hiển thị phiên giả của thực hành.
- Danh sách gồm các phiên đã có dòng đơn. Nhãn **Đã kết thúc** xuất hiện khi hệ thống đã ghi nhận tín hiệu kết thúc. Phiên lưu trước FIX-01 có thể chưa có nhãn này. Mọi phiên mở từ danh sách đều chỉ đọc.
- Nút **Ngắt** chỉ ngắt kết nối của tab. Khi nhận tín hiệu kết thúc thật, server khóa ghi cho tất cả các tab của phòng đó. Trong thực hành, dùng **Kết thúc** để thử và **Phiên mới** để tiếp tục tập chốt.

## Thử các tình huống FIX-01

1. Mở [trang thực hành](http://127.0.0.1:3001/), chọn **Phiên mới** và **Thử tin khó**. Dùng cùng URL ở hai tab. Câu hỏi, từ chối, hủy, đổi hoặc hai lựa chọn nối bằng “hoặc” mở bước kiểm tra. Nếu khách xác nhận mua, bấm **Chốt tay** riêng. Với đơn đã có, chọn **Xem đơn hiện có** để đối chiếu trước khi thay đổi.
2. Mở câu có size 90 và size 100. Kiểm tra hai dòng rồi mới lưu. Với giá mẫu, mỗi dòng một bộ sẽ được **130.000đ**.
3. Cùng mở tin `A01 65` ở hai tab. Tab A chọn size 90, tab B chọn size 100. Lưu A trước. B giữ nguyên lựa chọn, báo **Đã chốt ở tab khác** và cho **Tải lại đơn gốc**. Hai tab chọn cùng size chỉ ghi nhận một lần.
4. Thử đổi SKU từng dùng trong đơn nháp. Hệ thống chặn cả khi dòng đã bỏ. Giữ mã cũ để chỉnh tên hoặc giá. Giá của các dòng đã lưu vẫn được giữ nguyên.
5. Để thử xem lại đúng tổng **165.000đ**, bắt đầu một phiên mới và thực hiện bài thử bên dưới đến hết bước thêm nón. Bấm **Kết thúc**, xác nhận, nhấn F5 rồi mở **Phiên đã lưu**.

## Thử ngay với hai tab

1. Mở [thực hành](http://127.0.0.1:3001/?phien=101) ở hai tab. Để bắt đầu với đơn trống, bấm **Phiên mới** rồi sao chép nguyên URL có `?phien=…` sang tab thứ hai. Hai tab phải cùng số phòng. Giá mặc định trong bài thử là 65.000đ một bộ và 35.000đ một nón.
2. Bấm **Phát 7 tin** rồi mở **Chẩn đoán**, bật **Theo dõi cục bộ**. Kiểm tra 7 đầu vào, 1 bản phát lại, 2 tin thiếu ID và 6 dòng. Bấm lại **Phát 7 tin** khi đã bật theo dõi để thấy dấu vết từng tin. **Đổi ID lượt 3** cho 7 dòng. Hai nút này đặt lại danh sách và bộ đếm cho các tab cùng phòng, giữ nguyên đơn đã lưu.
3. Bấm **Phát mẫu A–D**. Tìm `@u1`, cuộn tới tin **A01 hồng 90 x2** đầu tiên và bấm **Tạo đơn nháp**. Với **N01 35k** của cùng `@u1`, bấm **Thêm vào đơn**. Hai người cùng tên Mẹ Bông có mã khác nhau.
4. Đối chiếu **1 khách · 1 đơn · 3 món · 165.000đ** ở cả hai tab. Nhấn **Đã chốt nháp** ở tab kia để mở đơn. Tải lại trang và đối chiếu tổng. Bấm **Sửa** ở dòng bộ, giảm từ hai xuống một, bấm **Lưu thay đổi**. Tổng còn **100.000đ**.
5. Chọn tin `A01 65` hoặc `Gấu 65` để chọn màu và size. Với `A01 90`, xác định 90 là size hay giá. Với câu tự do có 12kg, chọn SKU hoặc nhập tên, biến thể, giá và số lượng cho hàng **Chưa gắn SKU**. Có thể gắn SKU sau, giữ giá đã lưu. Bấm **+ Thêm món** để lưu nhiều dòng cùng lúc.
6. Với tin có khả năng nhắc lại, xem đơn cũ, chọn **Mua thêm** hoặc **Bỏ qua**. Tin thiếu ID cần kiểm tra tay. Thiếu ID khách thì phải chọn khách sẵn có hoặc tạo khách tạm. Xem **Lịch sử**, thử bỏ rồi khôi phục một dòng. Bỏ hết dòng đang tính tiền sẽ đưa đơn ra khỏi tổng, vẫn có thể mở lại qua danh sách đơn.

Chỉ tin được chốt mới có liên kết nguồn trong DB. Danh sách thực hành gần đây nằm trong RAM của tiến trình. Sau khi khởi động lại, mở đúng phòng để xem các đơn và phát lại các mẫu nếu muốn xem tin. Giá LIVE và quy ước nghìn đồng áp dụng theo phòng. Danh mục dùng chung cho các phòng của một kênh trong cùng chế độ. Các đơn nháp chưa ghi nhận doanh thu, tiền cọc hay thay đổi tồn kho.

## Chạy trên Windows 11

Nếu trang đang tắt, dùng hai cửa sổ PowerShell và giữ chúng mở. Dừng từng tiến trình bằng **Ctrl+C**.

```powershell
Set-Location 'D:\da_banhang'
.\start-live.cmd
```

```powershell
Set-Location 'D:\da_banhang'
.\start-practice.cmd
```

Cả hai lệnh ưu tiên Node 24 riêng trong `.runtime`. Chúng gọi `npm start` và `npm run practice`. Nút **Ngắt** chỉ ngắt LIVE của tab đó. Nếu chạy nền, xác định đúng PID và đường dẫn dự án trước khi dừng tiến trình bằng Task Manager.

```powershell
Get-NetTCPConnection -LocalAddress 127.0.0.1 -LocalPort 3000,3001 -State Listen |
    Select-Object LocalPort,OwningProcess
```

### Cài mới hoặc chạy lệnh npm trực tiếp

Môi trường đã kiểm tra gồm Node.js 24.24.0, npm 11.21.3, `tiktok-live-connector` 2.6.0, Express 5.3.0, Socket.IO 4.8.4 và `pg` 8.23.1. Cài [Node.js 24 LTS](https://nodejs.org/en/download) nếu máy mới chưa có. Trên máy bàn giao, lệnh sau dùng bản Node riêng trong cửa sổ PowerShell hiện tại. Node mặc định của Windows vẫn giữ nguyên.

```powershell
Set-Location 'D:\da_banhang'
$nodeDir = Join-Path $PWD '.runtime\node-v24.24.0-win-x64'
if (Test-Path -LiteralPath "$nodeDir\node.exe") {
    $env:Path = "$nodeDir;$env:Path"
}
node --version
npm.cmd --version
# Chỉ chạy ci khi cài mới hoặc cài lại, sau khi dừng ứng dụng.
npm.cmd ci
npm.cmd test
```

### PostgreSQL local và DBeaver

Máy bàn giao đã khởi tạo PostgreSQL 17.9. Chỉ cần `npm.cmd run db:check` để kiểm tra lại. LIVE-01 xem thử hoạt động cả khi PostgreSQL tắt. Không cần Docker hoặc mở cổng mạng.

Khi thiết lập máy mới, dùng [mẫu cấu hình](config/local.env.example) và lưu `.env` ở gốc. Chỉ tạo file khi chưa tồn tại. Chỉnh bằng trình soạn thảo tại máy, không đưa mật khẩu vào lệnh, Git hay thư mục `public`.

```powershell
if (-not (Test-Path -LiteralPath .env)) {
    Copy-Item -LiteralPath .\config\local.env.example -Destination .env
}
notepad.exe .env
```

- `PGHOST=localhost` và `PGPORT=5432` là mặc định. Chỉ nhận địa chỉ loopback. Biến đã đặt trong môi trường được ưu tiên. Chương trình không dùng `DATABASE_URL`.
- `PGADMIN_DATABASE`, `PGADMIN_USER` và `PGADMIN_PASSWORD` chỉ dùng khi chạy `db:setup`. Database quản trị thường là `postgres`. Chọn mật khẩu mới riêng cho `PGPASSWORD` nếu tạo role ứng dụng. Với role đã có, điền đúng mật khẩu hiện tại. Nếu mật khẩu chứa dấu `#` hoặc khoảng trắng, đặt giá trị trong dấu nháy.
- `PGUSER=shop_app` và `PGPASSWORD` dùng cho ứng dụng, kiểm tra và test. `PGDATABASE=da_banhang` dành cho đơn của shop. `PGTESTDATABASE=da_banhang_test` phải khác đích thật. Bộ test PostgreSQL dùng schema `shop_tests` và tên kênh ngẫu nhiên, tách khỏi `shop_practice`. Không có bước dọn DB.
- Để bật bán hàng, đặt `SHOP_TIKTOK_ID` thành username của chính shop. Nên điền `SHOP_OWNER_ID` nếu có ID số ổn định của chủ kênh. Khi đã cấu hình, thiếu hoặc sai ID chủ kênh sẽ chặn bán. Để trống `SHOP_TIKTOK_ID` nếu máy chỉ dùng xem thử. Khởi động lại web sau khi sửa.

```powershell
npm.cmd run db:setup
npm.cmd run db:check
npm.cmd run db:check -- --test --practice
npm.cmd run test:pg
```

Chạy riêng bộ hồi quy bằng `node --test tests/order01-fix01.test.js`. Lệnh `npm.cmd test` đã gồm các ca đó. Lệnh `npm.cmd run test:pg` dùng PostgreSQL thật với kênh và tin giả trong `shop_tests`. FIX-01 tiếp tục dùng migration 001.

`db:setup` tạo role ứng dụng nếu thiếu, giữ mật khẩu đã có, tạo hai database, ba schema và chạy [migration 001](migrations/001_drafts.sql) theo giao dịch cho từng schema. Có thể chạy lại và chọn đích bằng `-- --live`, `-- --practice` hoặc `-- --test`. Role ứng dụng chỉ cần quyền dùng schema, bảng và sequence tương ứng. `db:check` hiển thị máy, cổng, database, role, phiên bản và migration. Trong DBeaver, chọn đúng database rồi xem schema tương ứng và chạy truy vấn sau để đối chiếu.

```sql
SELECT current_database(), current_user, inet_server_addr(),
       inet_server_port(), current_setting('server_version');
```

Trong hai cửa sổ PowerShell đã chọn Node 24, chạy lần lượt `npm.cmd start` và `npm.cmd run practice`. Cổng có thể đổi bằng `PORT` và `PRACTICE_PORT`. Từ cửa sổ khác có thể mở trình duyệt bằng các lệnh sau.

```powershell
Start-Process 'http://127.0.0.1:3000/'
Start-Process 'http://127.0.0.1:3001/?phien=101'
```

## Chốt trên kênh thật của shop

Khi shop đang LIVE, mở cổng 3000, nhập đúng TikTok ID đã cấu hình, đánh dấu **Bán hàng trên kênh đã cấu hình**, bấm **Kết nối**. Nếu đang xem cùng kênh thì bấm **Đổi chế độ**. Chỉ tiếp tục khi nhãn **Bán hàng** và phòng đã đúng. Vào **Danh mục** để tạo từng SKU, đặt bí danh, màu, size, giá, trạng thái đang bán và giá LIVE nếu cần. Không có sản phẩm mẫu trong DB bán hàng. Khi sửa giá cho từng dòng khác giá shop, xem chênh lệch, ghi lý do và xác nhận. Dùng thực hành để thử trọn quy trình trước khi chốt đơn thật.

Khi DB hoặc mạng lỗi, giữ nguyên phiếu. Kết nối lại đúng phòng, bấm **Tải lại đơn** nếu cần và thử lưu lại với cùng dữ liệu. Chỉ coi là đã chốt khi có xác nhận. Không tải lại tab khi còn phiếu chưa lưu. Đơn đã ghi được khôi phục từ DB sau khi kết nối lại đúng phòng.

## Xem thử LIVE công khai của shop khác

1. Mở TikTok ở cửa sổ khác, chọn LIVE công khai được phép xem, ưu tiên phòng có bình luận đều đặn. Với URL `https://www.tiktok.com/@ten_shop/live`, chỉ nhập `ten_shop` hoặc `@ten_shop`. Đây là ví dụ. Không nhập tên hiển thị, cả URL hay Room ID.
2. Bấm **Kết nối**. Kiểm tra username hiển thị cạnh trạng thái. **Đã kết nối web** cho biết trình duyệt liên lạc được với máy chủ cục bộ. **Đã kết nối LIVE** chỉ hiện sau khi connector thành công. **Đang chờ bình luận mới** nghĩa là chưa có bình luận để đối chiếu. Mở **Chẩn đoán** để xem Room ID nếu nguồn có cung cấp.
3. Đặt hai cửa sổ cạnh nhau. Chỉ so sánh bình luận mới sau khi kết nối. Quan sát khoảng 10 bình luận hoặc 2 phút nếu phòng thưa. So sánh nội dung, thứ tự, thiếu, trùng và chênh lệch thời điểm nhìn thấy cùng một tin. **Không gửi tin thử vào phòng của shop khác.** Chỉ ghi số liệu tổng hợp, không lưu nội dung hay hồ sơ người xem.
4. Nếu cả hai màn hình im lặng thì chưa đủ dữ liệu kết luận. Nếu TikTok có tin mới còn web trống, kiểm tra đúng kênh, trạng thái LIVE, bộ đếm sự kiện CHAT đã nhận, giờ gần nhất và mã lỗi trong **Chẩn đoán**. Màn hình TikTok của từng người xem có thể hiển thị tập bình luận khác nhau.
5. Cuộn lên để đọc. Khi có tin mới, bấm **Có N bình luận mới** để về cuối. Gõ ID shop B nhưng chưa nhấn Enter, kiểm tra tiêu đề và bình luận vẫn thuộc A. Bấm **Chuyển kênh** hoặc Enter. Bình luận, bộ đếm, giờ gần nhất và Room ID của A phải được xóa ngay. Thử thêm B ngoại tuyến hoặc bị giới hạn, kiểm tra không quay lại A.
6. Bấm **Ngắt** rồi **Kết nối** lại. Các dòng cũ của cùng phòng được giữ để so sánh. Quan sát xem lịch sử có bị tính lại hay không. Khi gặp lỗi, đọc lý do trước khi bấm **Thử lại**.

| Dữ liệu tổng hợp cần ghi | Kết quả |
|---|---|
| Giờ bắt đầu, thời lượng, kết nối LIVE thành công, đã thấy CHAT mới | … |
| Số tin nhìn thấy trên TikTok / trên web / khớp nhau | … |
| Số thiếu / trùng / khác thứ tự / chênh lệch ước tính theo giây | … |
| Chuyển kênh, ngắt, kết nối lại, khoảng gián đoạn và mã lỗi | … |

### Thử bổ sung trên kênh của mình

Phát LIVE công khai từ điện thoại, kết nối web trên laptop. Dùng tài khoản xem khác của bạn gửi lần lượt **TEST-01** đến **TEST-10** kèm tiếng Việt và emoji, chẳng hạn `TEST-01 Áo xanh 💙`. So sánh với các tin thực sự xuất hiện trên màn hình chủ LIVE. Đếm thiếu, trùng, lệch thứ tự và độ trễ nhìn thấy. Thử ngắt, kết nối lại và quan sát thêm một phiên dài nếu có điều kiện.

**Mốc giờ trên web là lúc server nhận tin**, hiển thị theo `Asia/Ho_Chi_Minh`. Trường thời gian nguồn nếu có được giữ riêng. Không suy ra giờ khách gửi hay độ trễ đường truyền từ giờ nhận.

## Chẩn đoán và giới hạn

| Trạng thái hoặc mã đã lọc | Cách xử lý |
|---|---|
| Mất kết nối web | Kiểm tra tiến trình và URL cục bộ. Khi Socket.IO nối lại, tab yêu cầu đúng kênh đã xác nhận một lần nếu chưa bấm Ngắt. |
| `INVALID_ID`, `NOT_FOUND` | Dùng username sau dấu @. Ứng dụng nhận 1–24 ký tự chữ Latin không dấu, số, dấu gạch dưới và dấu chấm, không kết thúc bằng chấm. |
| `OFFLINE`, LIVE đã kết thúc | Kiểm tra phòng trên TikTok và kết nối lại khi kênh đang phát công khai. |
| `ACCESS_DENIED` | Kiểm tra quyền xem. Dừng nếu TikTok yêu cầu quyền bổ sung. |
| `RATE_LIMIT` | Chờ khôi phục hạn mức. Nếu dịch vụ trả thời gian chờ, làm theo thông báo. |
| `SIGN_ACCESS`, `SIGN_SERVICE` | Kiểm tra quyền và tình trạng [Euler Stream](https://www.eulerstream.com/). Xem hướng dẫn ký kết nối trong [tài liệu của connector](https://github.com/zerodytrash/TikTok-Live-Connector#signing-configuration). |
| `NETWORK`, `TIMEOUT` | Kiểm tra Internet. Mỗi lần kết nối có tối đa 30 giây. Lỗi mạng tạm thời được thử lại tối đa 5 lần sau 2, 5, 10, 20 và 30 giây. |
| `UNKNOWN` | Nguồn chưa đủ bằng chứng để xác định LIVE. Xác nhận username, xem trạng thái trên TikTok rồi thử lại sau. |

Khi báo lỗi, gửi phiên bản Node và connector, giờ Việt Nam, các bước tái hiện và các mục trong **Chẩn đoán** gồm trạng thái web và LIVE, Room ID nếu được phép, số lần thử lại, giờ kết nối, số bình luận, giờ nhận gần nhất, số tin thiếu ID và lỗi đã lọc. Tách kết quả kiểm thử tự động, kết nối TikTok thật và việc nhận được bình luận thật. Không gửi khóa, cookie, URL ký, phản hồi thô hoặc ảnh có thông tin người xem.

Ứng dụng thử kết nối không cần cấu hình. [Gói npm](https://www.npmjs.com/package/tiktok-live-connector/v/2.6.0) là thư viện không chính thức, có thể phụ thuộc dịch vụ ký Euler Stream. Nếu đã có khóa hợp lệ, có thể đặt biến môi trường **`EULER_API_KEY`** riêng cho tiến trình server trước khi khởi động lại. Thư viện cũng hỗ trợ `SIGN_API_KEY`. Không nhập khóa trên web, không đưa vào tệp dự án hay lịch sử lệnh. Trang xem LIVE không tự chuyển sang dữ liệu giả khi kết nối lỗi. Chỉ lệnh thực hành mới bật nguồn mẫu trên web.

## Cấu trúc và kiểm thử

- `server.js` và `lib/server.js` phục vụ trang và Socket.IO trong cùng tiến trình trên loopback. WebSocket chỉ nhận đúng nguồn. Mỗi tab có một phiên riêng.
- `lib/connector.js` bọc `TikTokLiveConnection` từ export chính ESM. Bản 2.6.0 dùng `WebcastEvent.CHAT`, `content`, `user.displayId`, `user.id`, `common.msgId`, `common.roomId` và `common.createTime` theo protobuf v3. Đăng ký sự kiện trước `connect()`, dùng `processInitialData: false` để hạn chế phát lại và gọi `disconnect()` khi dừng. Lần thử mới luôn dò phòng bằng username.
- `lib/session.js`, `lib/chat.js` và `lib/errors.js` quản lý phiên, lọc trường và phân loại lỗi. `public/` hiển thị nội dung dạng văn bản và avatar HTTPS. Khi xem thử, đóng hoặc tải lại tab sẽ mất danh sách. Chế độ bán chỉ ghi tin được chọn, đơn, giá và lịch sử liên quan.
- Chỉ giữ 500 dòng mới nhất và tổng đếm của phiên. Khi đổi kênh hoặc xác định được phòng LIVE mới, bắt đầu lại. Bộ lọc ghi nhớ tối đa 2.048 cặp Room ID và mã tin gần đây. Không loại tin chỉ vì trùng nội dung. Thiếu ID thì giữ và đếm riêng trong chẩn đoán. **Khoảng gián đoạn có thể thiếu bình luận** và tin cũ ngoài giới hạn bộ lọc có thể xuất hiện lại.
- `npm test` chạy kiểm thử Node và trình duyệt trong `tests/`. Các bài độc lập dùng nguồn giả và PGlite trong bộ nhớ. `npm run test:pg` kiểm tra thêm với PostgreSQL local, kể cả hai tab Chrome và thao tác ghi cạnh tranh. Chrome hoặc Edge cài sẵn được chạy bằng `playwright-core`. Nếu trình duyệt nằm ở chỗ khác, đặt `$env:CHROME_PATH` tới tệp thực thi rồi chạy lại. Khi thiếu trình duyệt, các bài giao diện được đánh dấu bỏ qua.
- Xem [bảng tiến độ và nhật ký](docs/ROADMAP_Shop_Tre_Em.md), [tiêu chí LIVE-01](docs/Prompt_TikTok_LIVE_01.md) và [tiêu chí ORDER-01](docs/Prompt_TikTok_ORDER_01.md).
