# LIVE-01 · Xem bình luận TikTok LIVE

Mở [http://127.0.0.1:3000](http://127.0.0.1:3000) trên **máy chạy ứng dụng**. Nhập `@ten_shop` hoặc `ten_shop` rồi nhấn **Enter** hoặc **Kết nối**. Dùng username của một kênh đang LIVE công khai mà bạn được phép xem. Bạn có thể thử với shop khác ngay cả khi shop của mình chưa phát.

**Chờ kiểm chứng thực tế.** Đã kiểm tra cục bộ trên Windows và Chrome. **Chưa kiểm chứng LIVE thật** vì chưa có kênh cụ thể do chủ shop cung cấp. Cần đối chiếu trực tiếp để xác nhận web nhận được bình luận từ TikTok, đếm thiếu hoặc trùng và đo độ trễ quan sát được.

## Chạy trên Windows 11

### Trên máy đã bàn giao

Nếu trang mở được, dùng ngay. Nếu máy chủ đã tắt, chạy trong PowerShell và giữ cửa sổ này mở.

```powershell
Set-Location 'D:\da_banhang'
.\start-live.cmd
```

File này ưu tiên Node 24 trong `.runtime`, chạy `npm ci` nếu thiếu connector rồi gọi `npm start`. Node mặc định trên máy khi bàn giao là 16.20.2. Bản chạy riêng không thay đổi NVM hoặc PATH hệ thống.

### Cài mới và kiểm thử từ lockfile

1. Nếu chưa có Node phù hợp, cài [Node.js 24 LTS cho Windows x64](https://nodejs.org/en/download) kèm npm rồi mở PowerShell mới. Nếu đã có NVM, có thể chọn bản ghi ở `.nvmrc`. Trên máy bàn giao, thư mục `.runtime` đã có bản giải nén từ [Node 24.24.0](https://nodejs.org/dist/v24.24.0/). Thư mục này chỉ dùng cục bộ và được Git bỏ qua.
2. Khi cài lại, hãy dừng máy chủ đang chạy cho dự án này trước. Chạy các lệnh sau trong cùng một cửa sổ. Nếu giải nén ở nơi khác, sửa đường dẫn đầu tiên.

```powershell
Set-Location 'D:\da_banhang'
$nodeDir = Join-Path $PWD '.runtime\node-v24.24.0-win-x64'
if (Test-Path -LiteralPath "$nodeDir\node.exe") {
    $env:Path = "$nodeDir;$env:Path"
}
node --version
npm.cmd --version
npm.cmd ci
npm.cmd test
npm.cmd start
```

3. Mở URL mà server in ra, mặc định là [http://127.0.0.1:3000](http://127.0.0.1:3000). Dùng **Ctrl+C** trong cửa sổ chạy server để tắt. Nút **Ngắt** chỉ ngắt LIVE của tab đó. Với bản chạy nền, bấm Ngắt trước, sau đó có thể dừng đúng tiến trình `node.exe` của dự án trong Task Manager. Đối chiếu PID và đường dẫn bằng PowerShell.

```powershell
$listener = Get-NetTCPConnection -LocalAddress 127.0.0.1 -LocalPort 3000 -State Listen
Get-Process -Id $listener.OwningProcess | Select-Object Id, Path
```

Để dùng cổng khác, đặt `$env:PORT = '3001'` trước khi chạy `.\start-live.cmd` rồi mở `http://127.0.0.1:3001`. Chỉ mở trên máy cục bộ, không dùng địa chỉ IP mạng LAN. Giao diện 375 px dùng được trong chế độ mô phỏng điện thoại trên máy đó.

**Môi trường đã chạy** gồm Node.js 24.24.0 LTS (Krypton), npm 11.21.3, `tiktok-live-connector` 2.6.0, Express 5.3.0 và Socket.IO 4.8.4. Bản connector yêu cầu Node ≥20, phụ thuộc `got` 15.1.0 yêu cầu ≥22. Dự án dùng Node từ 24, khóa gói bằng `package-lock.json`. Không cần build, DB, Docker, .NET hoặc gói npm global.

## Thử chính với LIVE công khai của shop khác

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

Ứng dụng thử kết nối không cần cấu hình. [Gói npm](https://www.npmjs.com/package/tiktok-live-connector/v/2.6.0) là thư viện không chính thức, có thể phụ thuộc dịch vụ ký Euler Stream. Nếu đã có khóa hợp lệ, có thể đặt biến môi trường **`EULER_API_KEY`** riêng cho tiến trình server trước khi khởi động lại. Thư viện cũng hỗ trợ `SIGN_API_KEY`. Không nhập khóa trên web, không đưa vào tệp dự án hay lịch sử lệnh. Không có chế độ dữ liệu mẫu hoặc cơ chế vượt giới hạn truy cập.

## Cấu trúc và kiểm thử

- `server.js` và `lib/server.js` phục vụ trang và Socket.IO trong cùng tiến trình trên loopback. WebSocket chỉ nhận đúng nguồn. Mỗi tab có một phiên riêng.
- `lib/connector.js` bọc `TikTokLiveConnection` từ export chính ESM. Bản 2.6.0 dùng `WebcastEvent.CHAT`, `content`, `user.displayId`, `user.id`, `common.msgId`, `common.roomId` và `common.createTime` theo protobuf v3. Đăng ký sự kiện trước `connect()`, dùng `processInitialData: false` để hạn chế phát lại và gọi `disconnect()` khi dừng. Lần thử mới luôn dò phòng bằng username.
- `lib/session.js`, `lib/chat.js` và `lib/errors.js` quản lý phiên, lọc trường và phân loại lỗi. `public/` hiển thị nội dung dạng văn bản và avatar HTTPS. Không lưu lịch sử vào DB, file hay bộ nhớ lâu dài trên trình duyệt. Đóng hoặc tải lại tab sẽ mất danh sách.
- Chỉ giữ 500 dòng mới nhất và tổng đếm của phiên. Khi đổi kênh hoặc xác định được phòng LIVE mới, bắt đầu lại. Bộ lọc ghi nhớ tối đa 2.048 cặp Room ID và mã tin gần đây. Không loại tin chỉ vì trùng nội dung. Thiếu ID thì giữ và đếm riêng trong chẩn đoán. **Khoảng gián đoạn có thể thiếu bình luận** và tin cũ ngoài giới hạn bộ lọc có thể xuất hiện lại.
- `npm test` chạy kiểm thử Node và trình duyệt trong `tests/`. Nguồn giả chỉ nằm trong test tự động, không kết nối TikTok. Chrome hoặc Edge cài sẵn được chạy bằng `playwright-core`. Nếu trình duyệt nằm ở chỗ khác, đặt `$env:CHROME_PATH` tới tệp thực thi rồi chạy lại. Khi thiếu trình duyệt, các bài giao diện được đánh dấu bỏ qua.
- Xem [bảng tiến độ và nhật ký](docs/ROADMAP_Shop_Tre_Em.md) cùng [tiêu chí LIVE-01](docs/Prompt_TikTok_LIVE_01.md).
