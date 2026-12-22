# LIVE-01 · Xem bình luận TikTok LIVE theo thời gian thực

Bạn là agent lập trình trực tiếp trong workspace của tôi. Hãy triển khai, chạy ứng dụng, kiểm thử và sửa lỗi đến khi tôi có thể tự thử trên Windows 11. Đọc hướng dẫn trong repo trước khi sửa. Hãy tạo mã nguồn hoạt động, đừng dừng ở bản kế hoạch hoặc giao diện minh họa.

## 1. Kết quả tôi cần

**Ưu tiên kiểm thử bằng kênh của shop khác đang LIVE công khai, ngay cả khi kênh của tôi đang ngoại tuyến.** Tôi mở web trên laptop, nhập `@ten_shop` hoặc `ten_shop`, nhấn Enter hoặc **Kết nối** và xem các bình luận mới theo thời gian thực. Tôi không cần tự phát LIVE. Cùng một ô nhập cũng dùng được cho kênh bán quần áo trẻ em của tôi.

Cho phép nhập username của bất kỳ shop nào có phiên LIVE công khai mà tôi được phép truy cập để thử nghiệm. Không gắn cố định ID, không giới hạn danh sách shop và không yêu cầu quyền chủ phòng. TikTok ID ở đây là username sau dấu @, khác với tên hiển thị hoặc Room ID. Ví dụ với trang `https://www.tiktok.com/@ten_shop/live`, tôi chỉ nhập `ten_shop`. Tên này chỉ dùng minh họa, không tự kết nối khi tải trang.

Chỉ có một trường bắt buộc là TikTok ID. Không yêu cầu tôi nhập Room ID, mật khẩu, cookie, token hay API key trên web. Không cần đăng nhập vào ứng dụng. Không tự phát sinh bình luận, không hiển thị dữ liệu mẫu khi kết nối thật thất bại.

Chỉ triển khai xem bình luận ở giai đoạn này. Chưa làm AI, chốt đơn, trả lời tự động, kho, vận đơn, tài chính, thanh toán, quản lý tài khoản hay triển khai lên Internet.

## 2. Cách triển khai

- Dùng đúng gói npm `tiktok-live-connector` trên Node.js phía server. Tham khảo [repository của thư viện](https://github.com/zerodytrash/TikTok-Live-Connector) và [gói npm](https://www.npmjs.com/package/tiktok-live-connector). Đây là thư viện không chính thức, có thể phụ thuộc dịch vụ ký kết nối bên ngoài.
- Kiểm tra Node.js, npm, engines, exports và kiểu dữ liệu của phiên bản npm thực sự cài được. Chọn Node LTS tương thích, khóa phiên bản bằng lockfile. Nhánh mặc định trên GitHub có thể khác bản npm. Ghi phiên bản đã chạy vào README.
- Repo trống thì dùng Node.js, Express, Socket.IO và HTML/CSS/JavaScript thuần, một server phục vụ cả trang web lẫn sự kiện. Nếu có sẵn dự án, tận dụng cấu trúc phù hợp hoặc đặt demo độc lập trong thư mục live-01 để không ảnh hưởng ứng dụng cũ. Không yêu cầu .NET, PostgreSQL, Redis, Docker hay cài npm global cho bản thử độc lập.
- Chạy ở http://127.0.0.1:3000 theo mặc định, chỉ lắng nghe loopback, cho cấu hình PORT và in URL chính xác khi khởi động. Chỉ cho phép kết nối từ giao diện cùng nguồn. Hỗ trợ npm ci, npm start, npm test. Nếu có bước build thì tích hợp để npm start tự chuẩn bị sau npm ci.
- Ưu tiên kết nối không cần cấu hình thêm. Nếu phiên bản thực tế hỗ trợ khóa dịch vụ tùy chọn, chỉ đọc từ biến môi trường phía server, ví dụ EULER_API_KEY. Không để khóa trong giao diện, log, URL hiển thị, mã nguồn hay Git. Không tự đăng ký dịch vụ, mua gói hay đổi nhà cung cấp. Nếu bị giới hạn, hiển thị nguyên nhân và hướng xử lý hợp lệ theo tài liệu. Không tìm cách vượt kiểm soát truy cập.

## 3. Kết nối LIVE thật

1. Phía server trim khoảng trắng, bỏ một dấu @ đầu, kiểm tra tên hợp lệ, từ chối chuỗi rỗng, URL tùy ý và ký tự sai. Chỉ truyền username vào connector. Khóa nút trong lúc đang kết nối và chống nhấn Enter liên tục.
2. Tạo adapter bọc connector. Với phiên bản có API tương ứng, dùng TikTokLiveConnection, WebcastEvent.CHAT và processInitialData=false để hạn chế phát lại lịch sử. Xác minh tên sự kiện, đường dẫn trường và phương thức disconnect theo bản đã cài. Đăng ký listener trước khi gọi connect(). Ở mỗi lần kết nối mới, truyền username vừa nhập để thư viện tự tìm phòng LIVE hiện tại của đúng shop. Không dùng lại Room ID của lần trước. Nếu nguồn yêu cầu quyền truy cập bổ sung, dừng và báo lý do, không thay bằng kênh khác.
3. Phân biệt socket trình duyệt ↔ server và kết nối server ↔ TikTok. Chỉ báo **Đã kết nối LIVE** khi connector thực sự kết nối thành công. Hiện Room ID nếu có. Nếu đang kết nối mà chưa có bình luận, hiển thị “Đang chờ bình luận mới”. Không tự coi phòng im lặng là mất kết nối.
4. Chỉ chuyển sự kiện chat tới trình duyệt. Chuẩn hóa roomId, messageId, userId, username, nickname, avatarUrl, comment, receivedAt và thời gian nguồn nếu có. Giữ ID dạng chuỗi để tránh sai số số nguyên 64 bit. Chỉ chuyển các trường cần dùng. Không gửi nguyên payload hoặc BigInt qua JSON. Thiếu avatar hay nickname vẫn phải hiện được nội dung.
5. Đẩy từng bình luận ngay khi nhận qua Socket.IO. Không polling, không refresh trang. Hiển thị nội dung dưới dạng text an toàn, giữ tiếng Việt, emoji và xuống dòng. Avatar chỉ dùng URL HTTPS hợp lệ, có ảnh thay thế khi lỗi.
6. Chống phát lại theo cặp roomId và messageId thật bằng bộ nhớ đệm hữu hạn. Khi thiếu ID tin cậy, giữ bình luận và ghi nhận giới hạn. Không loại hai bình luận thật chỉ vì cùng người và cùng nội dung. Bộ đếm chỉ tăng theo bình luận được chấp nhận.
7. Mỗi tab chỉ có một kết nối LIVE đang hoạt động. Khi đổi kênh, hủy bộ hẹn giờ, tháo listener, đóng kết nối cũ và bỏ sự kiện đến muộn bằng mã phiên nội bộ. Nếu connect cũ hoàn tất muộn, đóng nó. Dọn tài nguyên khi ngắt, đóng tab hoặc tắt server. Không phát dữ liệu chung giữa các tab đang xem kênh khác nhau.
8. Đặt timeout kết nối hữu hạn. Với lỗi mạng tạm thời, thử lại có giới hạn, ví dụ sau 2, 5, 10, 20 và 30 giây. Tránh chạy hai cơ chế reconnect đồng thời. Khi trình duyệt nối lại server, khôi phục đúng kênh một lần nếu người dùng chưa bấm Ngắt. Báo rõ khoảng gián đoạn có thể thiếu bình luận. Không hứa khôi phục đủ dữ liệu đã mất.
9. Với LIVE kết thúc, người dùng chủ động ngắt, lỗi quyền hoặc giới hạn dịch vụ, dừng thử liên tục. Phân biệt kênh chưa LIVE, sai tên, không được truy cập, giới hạn yêu cầu, lỗi dịch vụ ký và lỗi mạng khi nguồn cung cấp đủ bằng chứng. Nếu chưa rõ, báo “Không xác định được trạng thái LIVE” kèm mã lỗi đã lọc. Không quy mọi lỗi thành “Shop chưa LIVE”.

## 4. Giao diện tiếng Việt

Thiết kế một màn hình dễ đọc khi đang bán hàng. Trên laptop và điện thoại, phần lớn diện tích dành cho bình luận. Tránh banner, biểu đồ, thẻ thống kê lớn và dữ liệu trang trí.

- Trên cùng là ô **TikTok ID** với gợi ý “Nhập @username của shop đang LIVE công khai”, nút Kết nối, Ngắt và Thử lại khi cần. Giữ ô nhập có thể chỉnh sửa khi đang xem. Khi nhập ID khác, hiện nút **Chuyển kênh** và hỗ trợ Enter. Chỉ đổi phiên sau khi người dùng xác nhận ID hợp lệ.
- Tách tên kênh đang xem khỏi nội dung đang gõ. Ví dụ khi đang xem A và mới gõ B, tiêu đề vẫn hiển thị A. Khi chuyển sang B, xóa bình luận, bộ đếm và Room ID của A ngay cả khi B kết nối thất bại. Có nhãn trạng thái bằng chữ, tên kênh, tổng số bình luận đã nhận trong phiên và giờ nhận gần nhất theo Asia/Ho_Chi_Minh.
- Mỗi dòng có giờ HH:mm:ss, avatar nhỏ nếu có, tên hiển thị, @username và nội dung nổi bật. Chuỗi dài tự xuống dòng. Dùng bố cục gọn, không tràn ngang ở 375 px.
- Bình luận mới ở cuối. Khi người dùng đang ở cuối thì tự cuộn. Khi cuộn lên đọc, giữ vị trí và hiện nút “Có N bình luận mới” để trở xuống. Không giật màn hình khi avatar tải xong.
- Giữ tối đa 500 dòng gần nhất trong bộ nhớ, giữ tổng đếm cả phiên. Chuyển kênh thì xóa danh sách và đặt lại bộ đếm. Không lưu bình luận lâu dài. Khi mất kết nối giữ các dòng cũ để đối chiếu và ghi rõ trạng thái.
- Có khu vực chẩn đoán thu gọn hiển thị trạng thái web, trạng thái LIVE, Room ID, số lần thử lại, giờ kết nối và lỗi gần nhất đã lọc. Không ghi nội dung bình luận hoặc dữ liệu riêng vào log mặc định.

## 5. Kiểm thử và nghiệm thu

Tự chạy các kiểm thử có thể thực hiện trong môi trường hiện tại. Dùng adapter giả chỉ trong test tự động, tách khỏi ứng dụng thật. Không có chế độ tự chuyển sang demo.

| Tình huống | Kết quả cần đạt |
|---|---|
| Nhập username có và không có @, khoảng trắng | Cùng tên kênh sau chuẩn hóa |
| Shop khác đang LIVE, kênh của tôi không phát | Connector nhận đúng username đã nhập, không cần khai báo ID của tôi |
| Đang xem A, mới gõ B rồi nhấn Enter | Trước Enter vẫn xem A. Sau Enter chỉ nhận dữ liệu của B, kể cả khi A trả sự kiện muộn |
| Đang xem A, chuyển sang B ngoại tuyến hoặc bị giới hạn | Không hiện dữ liệu A dưới tên B, không tự quay lại A, báo trạng thái theo phản hồi thật |
| Nhập sai hoặc để trống | Báo lỗi trước khi gọi connector |
| Socket web đã mở, connector chưa thành công | Không báo LIVE đang hoạt động |
| Nhận chat tiếng Việt, emoji và chuỗi HTML | Hiện nguyên văn, không thực thi HTML |
| Cùng messageId gửi hai lần, hai ID khác nhau cùng nội dung | Trường hợp đầu hiện một lần, trường hợp sau hiện hai lần |
| Đổi kênh lúc đang kết nối, bấm Ngắt khi chờ retry | Không rò bình luận kênh cũ, không tự kết nối lại sau Ngắt |
| Mạng gián đoạn, LIVE kết thúc hoặc bị giới hạn | Trạng thái và retry đúng nguyên nhân |
| 1.000 sự kiện chat hợp lệ khác ID trong test | Bộ đếm 1.000, danh sách tối đa 500, vẫn cuộn đọc được |
| Nhiều lần kết nối và ngắt | Không nhân listener, không tăng số bản sao của một bình luận |

Chạy thử server và mở trình duyệt nếu môi trường hỗ trợ. Kiểm tra giao diện desktop và mobile, lỗi console và luồng gửi nhận từ server tới web. Nếu có kênh thử do tôi cung cấp đang LIVE và được phép truy cập, thử nhận bình luận thật. Nếu chưa có, vẫn hoàn thành code và test cục bộ, ghi rõ “Chưa kiểm chứng LIVE thật”. Không dùng kết quả giả lập để kết luận đã nhận được bình luận TikTok.

### Kịch bản chính trong README — xem LIVE công khai của shop khác

Hướng dẫn trên Windows PowerShell từ bước cài Node đến mở web. Ghi rõ cách kiểm tra sau đây để tôi có thể thử ngay khi shop của tôi chưa phát LIVE.

1. Mở một phiên LIVE công khai được phép xem trên TikTok ở cửa sổ khác. Lấy username sau @ của chủ phòng. Ưu tiên phòng có bình luận mới đều đặn để tiện so sánh.
2. Nhập ID vào web, bấm Kết nối. Kiểm tra đúng tên kênh và trạng thái LIVE. Phân biệt “đã kết nối” và “đã nhận được bình luận thật”.
3. Đặt hai cửa sổ cạnh nhau. Quan sát khoảng 10 bình luận mới sau khi kết nối hoặc trong 2 phút nếu phòng ít người. Đối chiếu nội dung, thứ tự, số dòng trùng và độ trễ quan sát được. Không gửi tin thử vào phòng của shop khác. Không lưu hoặc xuất thông tin người bình luận. Chỉ ghi số liệu tổng hợp.
4. Nếu chưa thấy bình luận ở cả hai cửa sổ, kết luận chưa đủ dữ liệu. Nếu TikTok có bình luận mới mà web vẫn trống, kiểm tra sự kiện CHAT, trạng thái connector, lỗi đã lọc và thời điểm nhận gần nhất. Không coi giao diện TikTok của một người xem là bản ghi đầy đủ mọi sự kiện.
5. Đổi sang shop B trong cùng tab, xác nhận bộ đếm bắt đầu lại và bình luận A không xuất hiện ở B. Thử Ngắt rồi Kết nối lại. Không được tự phát lại lịch sử thành bình luận mới.
6. Nếu có lỗi, hướng dẫn lấy thông tin chẩn đoán đã lọc. Khi báo cáo, tách riêng kiểm thử tự động, kết nối LIVE thật và việc đã thấy bình luận mới từ shop khác. Nếu chưa thử thực tế, ghi rõ phần chưa kiểm chứng.

### Kịch bản bổ sung trên kênh của tôi

Khi tôi tự phát LIVE, dùng tài khoản xem khác gửi TEST-01 đến TEST-10 có tiếng Việt và emoji. So sánh với màn hình chủ LIVE để kiểm tra bỏ sót, trùng và độ trễ quan sát được. Không lấy giờ nhận tại server làm giờ khách gửi.

## 6. Bàn giao

Bàn giao mã nguồn, package.json, lockfile, README tiếng Việt, .gitignore và test. Không commit node_modules hoặc bí mật. Nếu môi trường cho phép, để server chạy cho tôi kiểm tra và báo đúng URL. Tóm tắt thư mục làm việc, lệnh PowerShell có thể sao chép, phiên bản Node và connector, kết quả test, tình trạng LIVE thật và giới hạn còn lại. Nếu lỗi do môi trường hoặc nhà cung cấp, nêu đúng lỗi đã quan sát và bước xử lý tiếp theo. Không tự mở rộng sang giai đoạn 2.
