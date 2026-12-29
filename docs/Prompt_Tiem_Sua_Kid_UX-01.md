# UX-01 | Tiem Sua Kid · Chốt đơn nhanh, tự tạo QR cọc, thu phần còn lại qua COD

**Lệnh cho agent triển khai** · 29/12/2026 · [lengocquy12/da_banhang](https://github.com/lengocquy12/da_banhang) · Mốc rà soát [main @ cb2ea5d](https://github.com/lengocquy12/da_banhang/commit/cb2ea5dbeb3f0d9560884e9975b7d3e9b04157cf)

Hãy trực tiếp sửa dự án, chạy thử, sửa lỗi, kiểm thử lại và bàn giao UX-01 trên máy phát triển. Thực hiện đầy đủ các phần bên dưới trong cùng đợt. Không dừng ở kế hoạch, giao diện tĩnh hoặc riêng màn hình thanh toán. Không triển khai lên máy bán thật, không thu tiền thật, không gửi tin cho khách, không tự push hoặc merge.

## 1. Kết quả chủ shop yêu cầu

1. **Một mức cọc cố định bằng đồng cho mỗi đơn.** Chủ shop nhập một lần ở **Cài đặt → Cọc và thanh toán**. Không tính theo món, bình luận, kiện, lượt thêm hàng, phần trăm hay phí vận chuyển. Không tự đặt một con số cho shop thật.
2. **Khách chuyển khoản cọc. Hãng thu phần còn lại khi giao.** Áp dụng cùng nguyên tắc cho Web, TikTok LIVE, Zalo và đơn nhập tay. Khách không thấy lựa chọn COD, tiền mặt, trả đủ, mức cọc hay nút bỏ qua. Bỏ cả lựa chọn gián tiếp qua liên kết hoặc tham số API.
3. **Không ai phải bấm Tạo QR ở luồng thường.** Máy chủ tính số cần cọc, giữ đủ hàng, phát yêu cầu đúng số tiền và cập nhật trạng thái. Không yêu cầu người bán đổi màn hình, tìm lại đơn, nhập số tiền, làm mới hoặc ghi thu lần nữa.
4. **Một lần chốt, một bill đầy đủ** nếu tự in được bật. Với đơn người bán chốt, giữ hành vi bấm **Xác nhận đơn** là in. Đơn web đủ điều kiện có thể tự xử lý từ lúc khách đặt đến khi nhận cọc, tránh in rác từ giỏ chưa thanh toán.
5. Phần mềm làm các việc có đủ dữ liệu. Người bán chỉ xử lý thông tin thiếu, sự kiện ngoài đời và ngoại lệ. Không suy diễn đã nhận tiền, đã giao, đã kiểm hàng hoặc đã hoàn tiền.

**Bài thử đầu tiên.** Dùng dữ liệu giả, chủ shop đặt cọc 50.000đ. Đơn hai món tổng 240.000đ sinh đúng một QR 50.000đ. Khi đã nhận, khách thấy “Đã nhận cọc 50.000đ · Trả 190.000đ khi nhận hàng”. Không còn QR, không mời trả 190.000đ qua ngân hàng. Hãng thu 190.000đ, trừ phí 20.000đ rồi chuyển 170.000đ. Sổ tăng tổng cộng 220.000đ gồm 50.000đ cọc và 170.000đ nhận từ hãng. Không cộng thêm 190.000đ, không ghi phí hai lần. Đây là dòng tiền của ví dụ, chưa phải lợi nhuận.

## 2. Bắt đầu từ hệ thống hiện có

- Đọc quy định repo, `README.md`, `docs/ROADMAP_Shop_Tre_Em.md`, `docs/GD4_VAN_HANH.md`, `docs/GD4_DON_IN.md`, `docs/GD4_TIEN.md`, `docs/GD4_WEB.md`, `docs/KIEM_THU_GD4_FIX_01_QR.md` và `lib/pay/README.md`. Kiểm tra `git status`, nhánh, SHA và thay đổi mới so với mốc trên. Giữ công việc chưa commit. Dùng nhánh riêng `ux/UX-01` từ main cập nhật hoặc tiếp tục nhánh UX-01 hiện có. Không reset, ép chuyển nhánh hay gộp lại nhánh cũ.
- Lưu prompt vào `docs/`. Nếu có `Tiem-Sua-Kid-So-Tay.pdf`, dùng làm tài liệu đối chiếu. Bảng bên dưới đã bao quát 17 chương. Không cần chờ bản PDF để làm việc.
- Chạy bản gốc trên dữ liệu cô lập, đo thao tác trước khi thay đổi. Kiểm lại các đường vào cùng nghiệp vụ gồm trang quản lý, cửa sổ LIVE, trình duyệt khách, API HTTP, Socket.IO và tác vụ nền. Nếu main đã tiến thêm, ánh xạ tương đương rồi triển khai phần còn thiếu.
- Giữ Node 24, PostgreSQL 17 local, PGlite, Express, Socket.IO, Playwright, UI hiện có, payOS và hàng đợi in Windows. Giữ thương hiệu **Tiem Sua Kid**, tên shop/kênh cấu hình riêng, tiếng Việt có dấu, kiểu tiền `50.000đ` và ngày giờ Việt Nam. Không tách ứng dụng khác, không đổi stack hoặc phụ thuộc VPS để dùng thử.
- Chia công việc theo thứ tự **quy tắc tiền và dữ liệu → đường chốt và QR → trải nghiệm toàn hệ thống → hồi quy và bàn giao**. Hoàn thành từng phần chạy được, tiếp tục phần kế tiếp trong UX-01. Mọi phần đều thuộc phạm vi.

## 3. Rà soát luồng hiện tại và thay đổi phải làm

137 bước trong sổ tay gồm thao tác của nhiều vai trò, cài đặt, kiểm thử và sự cố. Đo theo một việc thực tế của từng người. Không dùng 137 làm mẫu số để tuyên bố đã tiết kiệm thời gian.

| Chương, trang sổ tay | Vướng khi thao tác | Kết quả cần triển khai |
|---|---|---|
| 01, 16 · tr. 2, 32–33 | Đầu ca, tổng quan và báo cáo tách rời | Mở thẳng “Việc hôm nay”. Bấm số liệu đến đúng danh sách đã lọc. Hiện việc cần làm trước biểu đồ. |
| 02, 14 · tr. 3–5, 28 | Đặt giỏ xong phải lưu link, chờ duyệt, tra lại | Một màn nhập liên hệ và xem tổng, cọc, phần còn lại. Gửi xong QR tự hiện tại chỗ. Trang riêng mở lại đúng trạng thái. Đăng bán từ sản phẩm, kế thừa ảnh, biến thể, tồn, giá phù hợp. |
| 03, 08 · tr. 6–7, 16–17 | Lưu liên hệ, mở phiếu khác, thu tiền ở nhiều nơi | Một chi tiết đơn, sửa tại dòng, gộp lưu liên hệ hợp lệ với xác nhận. Sửa, hủy, trả, hoàn truy cập theo trạng thái. Trước khi ghi hiện đúng chênh lệch. |
| 04, 05 · tr. 8–10 | Tìm đơn, sang Thanh toán, chọn mục, tạo, sao chép, kiểm tra | QR tự tạo theo cọc còn thiếu. Theo dõi tự động. Giao dịch lệch mới hiện việc cần xử lý. Mô phỏng nằm trong công cụ thử riêng. |
| 06 · tr. 11 | Tạo Zalo xong phải tìm lại và chốt | Một biểu mẫu, tìm SKU hoặc tên, thêm nhanh nhiều dòng, dán liên hệ rồi soát trường chưa chắc. “Xác nhận đơn” lưu và chốt một lần. Giữ “Lưu nháp” phụ. Không tạo đồng thời đơn Zalo và đơn web cho cùng một yêu cầu. |
| 07 · tr. 12–15 | Qua lại bình luận, phiếu, nháp, quản lý | Hai vùng bình luận và đơn đang làm. Đủ dữ liệu thì một thao tác chốt từ nháp. Chỉ hỏi dòng thiếu hoặc mơ hồ. Quay lại giữ vị trí, bộ lọc, khách và kết nối. |
| 09 · tr. 18–19 | Cài máy, kiểm tra lịch sử trong lúc bán | Cài và xác minh giấy một lần theo thiết bị. Trạng thái in tại đơn. Lỗi mới hiện hướng xử lý. In lại có lý do. |
| 10 · tr. 20–21 | Qua lại soạn, vận đơn, bàn giao, đối soát | Một thẻ giao hàng tại đơn. Tự điền tiền thu hộ. Quét hoặc dán mã một lần. Khi hãng chuyển tiền, đối soát theo đợt. |
| 11 · tr. 22–23 | Nhiều phiếu cho một lượt trả | Chọn món, số lượng, lý do một lần. Dẫn từng việc tiếp theo trên cùng phiếu. Tách sự kiện nhận kiện, kiểm thực tế, duyệt giá trị và thực trả. |
| 12, 13 · tr. 24–27 | Đầu kỳ, nhập hàng, lô ngoài, tạo SKU ngang cấp | Mở mặc định tồn khả dụng. Ma trận màu × size, tạo nhiều SKU, nhập theo lô, thêm nhà cung cấp ngay trên phiếu. Đầu kỳ chỉ hiện khi cần. |
| 15 · tr. 29–31 | Dễ ghi lại cọc, phí, tiền nhập hàng hoặc cộng lại vốn | Sổ tự lấy chứng từ nguồn. Chỉ nhập thu chi ngoài hệ thống tại đây. Năm quỹ tự tính gợi ý theo cấu hình đã lưu. |
| 17 · tr. 34–35 | Phiên, chẩn đoán, sao lưu chiếm chỗ khi bán | Đưa vào Cài đặt. Hiện cảnh báo đúng việc và người. Giữ đổi mật khẩu, thu hồi phiên, kiểm tra và khôi phục. |

## 4. Bố cục dùng hằng ngày

Menu chủ shop tối đa **6 mục**. Nhân viên chỉ thấy phần được phép. Giữ liên kết sâu và chuyển hướng đường dẫn cũ vào đúng đơn, đúng tab. Một chức năng có thể có lối tắt ở nhiều nơi nhưng dùng chung dữ liệu, biểu mẫu và lệnh ghi.

| Mục | Nội dung mở đầu | Mục phụ theo ngữ cảnh |
|---|---|---|
| Tổng quan | Chờ xử lý, chờ cọc, cần soạn, bàn giao, sự cố | Doanh thu, lãi, tiền khả dụng, vốn trong kho, COD chờ về, báo cáo theo kỳ và phiên |
| Bán hàng | TikTok LIVE, tạo đơn nhanh Zalo hoặc thủ công | Phiên cũ, liên kết giỏ, giá LIVE, xử lý bình luận |
| Đơn hàng | Tìm một ô theo mã, tên, điện thoại, SKU, vận đơn | Cọc, soạn, giao, trả, hoàn, in và lịch sử trong đơn |
| Sản phẩm | Mẫu, màu × size, còn bán, nhập hàng | Nhà cung cấp, giá, tồn, đăng web, kiểm kê, lô ngoài |
| Tài chính | Tiền thực có, thu chi, COD chờ về, chênh lệch | Đối soát theo đợt, công nợ, quỹ, chốt ngày, chứng từ |
| Cài đặt | Shop, cọc, kết nối thanh toán, máy in | Tài khoản, chính sách website, hạn giữ, chẩn đoán, sao lưu |

- Một hành động chính nổi bật theo bước, thao tác hiếm trong “Khác”. Đang chờ hệ thống thì hiển thị trạng thái, không ép bấm nút. Giữ cảnh báo tiền, quyền, mất kết nối, nhãn dữ liệu giả và trạng thái giấy ngay nơi liên quan.
- Máy tính có danh sách và chi tiết cạnh nhau. Điện thoại dùng một cột, thanh hành động dưới có khoảng đệm, không che ô nhập, nút hoặc bàn phím. Quay lại giữ cuộn và bộ lọc. Hỗ trợ bàn phím, focus rõ, phím Enter không chốt nhầm khi nhập. Không chỉ dùng màu báo trạng thái.
- Lưu nháp khi rời biểu mẫu theo cơ chế hiện có, phân biệt rõ “Đã lưu nháp” với “Đã ghi sổ”. Không tự xác nhận chứng từ. Làm mới nền không xóa dữ liệu đang nhập, không ghi đè tab khác. Hết phiên cần đăng nhập lại an toàn.

## 5. Quy tắc cọc và COD bắt buộc

### 5.1 Cấu hình một lần

- Mỗi shop có một mức cọc nguyên dương theo VND, xem trước trên đơn mẫu, hiển thị ngân hàng nhận đã xác minh, trạng thái tích hợp và nơi sửa. Chỉ chủ shop đổi, kiểm tra phiên bản khi lưu, lưu vết người, giờ và thay đổi. Không đưa khóa payOS lên trình duyệt.
- Môi trường nghiệm thu dùng 50.000đ để thử. Ở máy bán chưa cấu hình, hiển thị **Thiết lập mức cọc** một lần cho chủ shop, cho phép chuẩn bị nháp. Chặn kích hoạt luồng mới khi thiếu cấu hình. Không lấy số ví dụ, không ngầm coi trống là 0đ, không ngầm chuyển đơn sang COD toàn bộ.
- Chốt mức cọc và phiên bản chính sách trên đơn khi bắt đầu giữ hàng. Đổi cấu hình chỉ áp dụng cho đơn mới. Nếu chính sách hoặc giá thay đổi giữa lúc xem và gửi, hiển thị chênh lệch để xác nhận lại trước khi giữ và thu. Không truy thu đơn cũ đã chốt.
- Với trường hợp đặc biệt, cho **chủ shop** miễn cọc trước giao qua mục “Khác”, lý do bắt buộc và nhật ký. Khách và nhân viên không thể tự miễn. Không tự miễn khi hết hạn hoặc lỗi cổng. Không mở tùy chọn này cho khách qua URL hoặc dữ liệu đầu vào.

### 5.2 Tính ở máy chủ, dùng chung mọi màn hình

Áp dụng các công thức dưới đây cho đơn hợp lệ trước bàn giao. Toàn bộ số tiền dùng đồng nguyên và kiểm tra giới hạn. Dùng tổng thực tế và chứng từ chuẩn của đơn. Hiện mã nguồn tính tổng theo các dòng hàng, không cộng phí hãng như một khoản khách phải trả. Chỉ tính phí giao của khách nếu có dữ liệu và quy tắc đã ghi vào tổng chính thức. Nếu chưa có, ghi rõ phạm vi tổng, đừng tự đặt thêm phí.

- `T` là tổng nghĩa vụ của khách theo phiên bản hợp lệ, đã tính các điều chỉnh hợp lệ một lần.
- `P` là mức cố định đã lưu trên đơn. `D = min(P, T)` hoặc 0 khi đã được miễn có lý do.
- `A` là số khách đã trả trực tiếp còn hiệu lực, trừ phần đã hoàn theo biên nhận đúng đơn. Không tính QR đã tạo, ảnh chuyển tiền, khoản đang tranh chấp hay COD hãng chưa chuyển.
- `Còn thiếu cọc = min(số còn phải thu, max(0, D − A))`. Chỉ cấp QR đúng khoản này khi lớn hơn 0 và đủ điều kiện an toàn. Một yêu cầu thu cọc riêng có thể đã thanh toán đủ trong khi cả đơn vẫn còn nợ.
- `Dự kiến COD sau khi cọc đủ = max(0, T − max(D, A))`. Khi chưa đủ cọc, ghi rõ là dự kiến và khóa bàn giao. Khi đã đủ hoặc được miễn, COD trên vận đơn phải bằng số còn phải thu do dịch vụ hiện hành tính lại trong cùng phiên bản. Trước giao thông thường là `max(0, T − A)`.
- Nếu khách đã trả đủ thì COD = 0, không QR. Thừa tiền, hoàn, giao từng phần, đã bàn giao hoặc có giao dịch chưa rõ phải theo nghiệp vụ gốc và kiểm tra riêng. Không dùng công thức đơn giản trên để ghi lại COD đã giao, thay lịch sử đối soát, tạo yêu cầu thu sau hoàn hay tự chuyển tiền.

**Bảng kiểm bắt buộc với P = 50.000đ.** Cột đã nhận chỉ gồm chứng từ đã xác minh. Dòng đã nhận 20.000đ giả định chưa có yêu cầu treo hoặc giao dịch lệch.

| Tổng đơn | Đã nhận | QR cần hiện | COD sau khi đủ điều kiện | Kết quả |
|---:|---:|---:|---:|---|
| 240.000 | 0 | 50.000 | 190.000 | Chờ cọc, chưa giao |
| 240.000 | 20.000 | 30.000 | 190.000 | Chỉ thu nốt cọc |
| 240.000 | 50.000 | Không | 190.000 | Đã cọc, còn COD |
| 240.000 | 80.000 | Không | 160.000 | Đã trả trước nhiều hơn mức cọc |
| 240.000 | 240.000 | Không | 0 | Đã trả đủ |
| 35.000 | 0 | 35.000 | 0 | Cọc tối đa bằng tổng đơn |
| 35.000 | 50.000 | Không | Khóa | Cần xử lý 15.000đ thừa |
| 240.000 | 0, miễn cọc hợp lệ | Không | 240.000 | Ghi rõ người miễn và lý do |

### 5.3 Trạng thái và hành động kế tiếp

Tách trạng thái xử lý đơn, tình trạng cọc, số còn phải thu, tình trạng QR, vận đơn, tiền hãng và bill. Không ép tất cả vào một trường. Trạng thái hiển thị phải giống nhau ở danh sách, chi tiết, LIVE, khách, đầu ca và báo cáo theo đúng quyền.

| Tình huống | Người bán thấy và làm | Khách thấy |
|---|---|---|
| Thiếu dữ liệu | Tập trung ô thiếu hoặc món cần chọn | Chưa yêu cầu chuyển tiền |
| Đã giữ, đang tạo QR | Trạng thái tự cập nhật | Đang chuẩn bị mã, không gửi lại đơn |
| Chờ cọc | Số còn cọc, hạn và “Sao chép tin cọc” cho đơn chat | Số cần chuyển, QR, nội dung, hạn và số dự kiến khi nhận hàng |
| Đã nhận cọc | “Soạn hàng”, số còn thu hộ | Đã nhận bao nhiêu, trả bao nhiêu lúc giao, QR biến mất |
| Đã nhận đủ | “Soạn hàng”, COD 0đ | Đã thanh toán đủ |
| Chờ xác minh | Một việc trong “Cần đối chiếu”, mở đúng đơn | Đang kiểm tra, vui lòng không chuyển thêm |
| Giao thành công | Hãng còn phải chuyển, chờ bảng kê | Đã giao, không đòi khách trả lại COD |
| Hủy, hết giữ, trả hàng | Hành động xử lý đúng nguyên nhân | Không còn mã thu cũ, hướng dẫn liên hệ khi vừa chuyển |

## 6. Triển khai luồng thực tế theo kênh

### A. Website trên điện thoại

1. Từ giỏ hợp lệ sang một trang nhập liên hệ, xem hàng, giá, mức cọc và số trả sau. Nút duy nhất **Đặt hàng và cọc 50.000đ** lấy số động. Đơn thấp hơn mức cọc dùng **Đặt hàng và thanh toán 35.000đ**. Không hỏi phương thức. Khi thiếu cấu hình hoặc có lỗi thì dùng thông báo đúng tình trạng thay vì hứa đã có QR.
2. Đơn hợp lệ tự kiểm tra giá theo kênh, chính sách, thông tin nhận hàng, tồn và giới hạn chống lạm dụng. Tạo đúng một đơn, giữ tạm đầy đủ tất cả SKU có hạn, lưu ý định thu cọc rồi tự cấp QR. Không cần chủ shop mở đơn. Không bán âm, không giữ một phần, không đẩy đối tượng nháp chưa giữ hàng thẳng vào cổng thu.
3. Triển khai trạng thái nghiệp vụ **Web chờ cọc** bằng cơ chế giữ hàng chung và cờ riêng bền vững nếu cần. Có thể dùng hạ tầng `confirmed + held` nội bộ để tái sử dụng kiểm tra hiện tại nếu phân biệt rõ đơn tạm trong mọi truy vấn, đơn chưa đạt điều kiện không tự in, không được đóng gói/giao hay tính là doanh thu. Không thêm kho song song. Không gọi dịch vụ lồng giao dịch gây kẹt khóa.
4. Ngay trên trang kết quả hiển thị tiến độ và QR khi sẵn sàng, tự theo dõi từ lúc **chưa có QR**. Cùng điện thoại có thể mở ứng dụng thanh toán qua link hợp lệ hoặc sao chép nội dung cần thiết. Đó là cách thực hiện cùng một khoản chuyển. Hiển thị tài khoản nhận đã xác minh, không hiển thị bí mật. Mở lại bằng liên kết tra cứu riêng, tải lại hoặc mất phản hồi không tạo đơn hay QR khác.
5. Khi cọc hợp lệ, chuyển đúng một lần sang chờ soạn và thực hiện xác nhận tự động của đơn web đủ điều kiện. Tạo một lệnh in tự động tại mốc xác nhận này nếu đã bật. Không gọi in độc lập ở từng webhook. Nếu cần kiểm tra người nhận, nghi trùng, thay giá hoặc có ngoại lệ, giữ đúng dữ liệu và chuyển một việc cho shop, không in hoặc thu bất chấp.
6. Giới hạn giữ tạm từ web theo thời gian và số lượng, hạn chế lặp theo shop, khách và nguồn, xử lý công bằng khi tranh SKU cuối. Không cho giỏ ẩn danh giữ vô hạn kể cả khi cấu hình giữ thủ công để trống. Hết hạn chưa nhận tiền và không có tín hiệu báo có thì nhả đúng lượng một lần, loại khỏi hàng chờ soạn. Nếu có tín hiệu báo có chưa rõ, khóa thu lại và chuyển đối chiếu. Tiền đến sau nhả không tự lấy hàng của khách khác.

### B. TikTok LIVE, Zalo và nhập tay

- Chỉ bán trên kênh hợp lệ của shop. LIVE công khai kênh khác vẫn chỉ xem. Nhận diện nhiều món và ghép theo định danh ổn định trong phiên. Khi tin rõ, tự điền nháp theo quy tắc hiện có. Chỉ hỏi thông tin thiếu. Không tự chốt, in hay gửi QR từ bình luận. Phân biệt gửi lại cùng ID, nội dung giống nhưng ID mới, yêu cầu mua thêm, sửa, hủy và hỏi giá.
- Ví dụ `A01 hồng 90 x2 + N01` điền đủ hai dòng khi danh mục khớp. `A01 + N01` chỉ hỏi biến thể chưa rõ. `A01 100` xử lý mơ hồ. `A01 còn không?` không phát sinh đơn. Lấy điện thoại và địa chỉ qua kênh riêng.
- Đơn nhập tay dùng chung biểu mẫu với Zalo và lưu đúng nguồn. Nếu cần bổ sung nguồn đơn thì cập nhật ràng buộc, nhãn, lọc, báo cáo và phân quyền đồng bộ. Người bán kiểm tra một lần rồi bấm **Xác nhận đơn**. Lưu liên hệ hợp lệ nếu vừa sửa, kiểm phiên bản, giữ đủ hàng, tạo một lệnh bill nếu bật và tự khởi tạo cọc. Không ép bấm “Lưu liên hệ”, “Tạo QR”, “In” hoặc “Mở đơn” tiếp. Hỗ trợ nháp chưa đủ địa chỉ. Không tự tạo địa chỉ giả.
- Sau khi chốt, **Sao chép tin cọc** là một thao tác có sẵn tại đơn. Ví dụ “Đơn DH000123 tổng 240.000đ. Mình cọc 50.000đ theo link riêng này giúp shop nhé. Khi nhận hàng mình trả 190.000đ. [liên kết riêng]”. Điền lại số thực theo đơn. Đã nhận cọc thì ẩn lời mời chuyển. Chỉ cho sao chép tin cọc khi mã sẵn sàng và hợp lệ. Ở chế độ chuyển khoản local đã được thiết lập, cho người bán lấy ảnh QR khi không có URL công khai dùng được.
- Không gửi thông tin lên bình luận, nhóm hoặc tài khoản chưa xác định. Không giả định có API nhắn tin, không tự gửi bằng công cụ ngoài. Chỉ sao chép hoặc mở chức năng chia sẻ sau thao tác người bán. Link giỏ, link tra đơn và link thanh toán có mục đích khác nhau. Không phát link localhost cho khách ở xa.
- Mua thêm trên cùng đơn chưa giao giữ mức cọc gốc. Ví dụ đơn 240.000đ đã cọc 50.000đ thêm món 60.000đ thì COD là 250.000đ, không cọc lần hai, không tự in lại. Nếu QR cũ bị ảnh hưởng thì khóa và xử lý theo mục 7. Không gộp hai đơn riêng chỉ dựa trên tên hoặc số điện thoại.

## 7. Các điểm phải sửa trong mã nguồn

Các vị trí dưới đây đã được đối chiếu tại `cb2ea5d`. Kiểm tra mọi nơi gọi trước khi sửa. Không xử lý bằng cách giả lập cú bấm trên giao diện.

| Vị trí | Hiện trạng và việc phải làm |
|---|---|
| `public/desk/app.js`, `shift.js`, `orders.js`, `tools.js` trong cùng thư mục, `public/pay/index.js` | Menu cũ tách trang Thanh toán. Chi tiết gọi `api.go('pay',…)` và việc tạo QR đòi nút riêng. Dùng khối cọc, vận đơn và trạng thái chung trong đơn. Giữ màn nghiệp vụ phức tạp dưới lối tắt, giữ menu khi mở công cụ. |
| `lib/web/service.js`, `lib/phase3/orders.js`, `lib/orders/managed.js`, `lib/stock/orders.js` | `checkout → intake` hiện tạo nháp. `manage` thực hiện `persist → syncOrder → printing.confirmed` khi chốt. Tách phần dùng chung trong giao dịch, giữ thứ tự khóa, duy trì kiểm giá, tồn và quyền. Phân biệt lúc giữ tạm web và lúc chốt in. |
| `lib/pay/qr.js` | `reserve` hiện dùng `row.due` khi lưu, mô phỏng và trả số tiền. `valid` kiểm `order.due === Number(row.amount)`. Thay bằng bộ tính mục tiêu theo loại yêu cầu. Mã cọc chỉ hợp lệ đúng số cọc còn thiếu và phiên bản liên quan. Giữ cách kiểm cũ cho yêu cầu trước nâng cấp. |
| `lib/pay/qr.js`, `lib/pay/reconcile.js`, `lib/pay/shared.js` | `applyVerified` nhánh ghi tay trước đang đòi `order.due === 0`. Đổi tiêu chí cho cọc sang đã hoàn tất đúng yêu cầu cụ thể. Tra lại tự động hiện có nhánh chỉ tạo cảnh báo khi thiếu webhook. Chỉ tự nối hoặc ghi khi kiểm tra đủ bằng chứng như luồng webhook, tuyệt đối không dựa vào riêng nhãn PAID. |
| `lib/pay/guest.js`, `lib/web/routes.js`, `storefront-preview/app.js`, `guest.js` và `remote.js` trong cùng thư mục | Hiện trang kết quả báo chưa giữ hàng, mã đã nhận có lời cảm ơn chung, theo dõi phụ thuộc QR sẵn có. Trả mô hình khách tối thiểu với đúng trạng thái cọc, giá trị đã nhận, COD và hạn. Sửa cả trang kết quả, tra đơn và link QR riêng. |
| `lib/phase3/orders.js`, `lib/phase3/server.js`, `lib/orders/manager-socket.js`, `public/management.js`, `client/managed-view.js` | Bổ sung trạng thái cọc vào danh sách, chi tiết và tín hiệu làm mới, kể cả khi chỉ trạng thái QR đổi. Dùng chung quy tắc cho API quản lý và đường LIVE. Không để đường cũ vượt kiểm tra. |
| `lib/pay/cod.js`, `lib/orders/receipts.js`, `lib/stock/orders.js` | Giữ `due` là tổng còn thiếu. Dùng máy chủ tính tiền hãng trước lưu và trước bàn giao. Bắt buộc đủ cọc hoặc được miễn tại dịch vụ gốc, kể cả gọi thẳng đường xuất kho. Không đổi nghĩa số dư để làm QR. |
| `lib/print/service.js`, `lib/print/bill.js`, `lib/print/worker.js` | `currentBill` đang chặn thay đổi phiên bản ngoài `stage`. Xử lý trường hợp tiền cọc đến ngay khi lệnh còn chờ. Không xóa bảo vệ phiên bản, không phát lệnh in thứ hai. |
| `public/web/index.js`, `client/stock-desk.js`, `client/stock-forms.js`, `public/finance/`, `public/report/` và dịch vụ `lib/stock/`, `lib/finance/`, `lib/report/` | Kết nối các thao tác ở mục 3 và 8 với dữ liệu thật của phiên thử. Tái sử dụng phép tính và sổ hiện có. |
| `lib/orders/migrations.js`, `migrations/009_pay.sql`, `migrations/012_pay_fin.sql`, `lib/operations/storage.js`, `scripts/shop.js` | Migration hiện ở 012. Thêm migration tiếp theo còn trống, đăng ký cấu trúc, chỉ mục, ràng buộc, quyền, kiểm tra phiên bản, phục hồi và tác vụ chạy nền. Không sửa migration cũ để lách nâng cấp. |

### 7.1 Yêu cầu thu tiền bền vững, không tạo trùng

- Một bộ tính trên máy chủ cho cùng phiên bản. Tách **loại yêu cầu** cọc mới và loại thu số dư cũ. Lưu mức cọc đã chốt, số đã nhận tại mốc phát hành, số yêu cầu, đơn, shop, phiên bản dữ liệu liên quan, lượt giữ, người nhận, thời hạn và định danh yêu cầu. Không nhận số tiền hoặc đích nhận do khách gửi. Không thay đổi số tiền của mã đã phát hành.
- Trong giao dịch lưu chốt hoặc giữ web, ghi luôn tác vụ cấp mã bền vững. Tận dụng `pay_actions`, `pay_qr_one` và khóa shop. Nếu cần thêm bảng tác vụ, dùng PostgreSQL hiện tại. Mỗi lần phát hành có khóa duy nhất theo shop, đơn, mục đích, phiên bản và số lần cấp hợp lệ. Tối đa một mã đang thu. Chỉ tăng số lần cấp khi đã xác minh mã trước kết thúc an toàn. Lặp cùng yêu cầu trả kết quả cũ, cùng khóa khác dữ liệu báo xung đột. Hai tab, gửi lại, mất phản hồi hay khởi động lại đều không nhân bản đơn, giữ, QR, bill hoặc tiền.
- Chỉ gọi mạng sau khi giao dịch đã hoàn tất. Một tiến trình giành quyền xử lý, có mốc thời gian và cơ chế tiếp tục khi dừng giữa chừng. Khi phản hồi đến, đọc lại dưới khóa rồi mới công bố mã. Lỗi QR không hoàn tác đơn hoặc kích hoạt lại in. Không chờ khách giữ trang mở. Không tạo mã từ GET, tải lại trang, hoặc mỗi lần thăm dò.
- Nếu cổng có khả năng đã tạo mã, tra theo định danh cũ trước. Tận dụng `reconcile` và lịch `syncPayments`. Không lặp tạo mù. Không cấp mã thay thế khi mã cũ còn thu được, có tiền đến hoặc chưa đủ bằng chứng đóng. Giới hạn số lần thử, giãn nhịp, không tạo hàng loạt cảnh báo giống nhau.
- Mã hết hiệu lực khi dữ liệu tiền, danh tính nhận, giữ hàng hay tình trạng đơn không còn khớp. Không vô hiệu vì thao tác hiển thị. Kiểm soát thay đổi `version` do soạn/liên hệ theo dữ liệu liên quan, không bỏ kiểm phiên bản chung. Tự khóa mã khi sửa, hủy, giải phóng tồn hoặc đã nhận cọc. Chỉ cấp lại khi chắc chắn mã cũ đã đóng chưa thu, còn giữ đủ và vẫn cần cọc. Không nối hạn giữ vô hạn. Mã riêng cũ không được âm thầm biến thành yêu cầu mới khác số tiền.
- Dùng dữ liệu kiểm chứng từ SDK và dịch vụ hiện có. Kiểm chữ ký, đúng shop, kênh, tài khoản/quỹ, liên kết, mã yêu cầu, VND, số tiền, tham chiếu, thời điểm, tình trạng và lượt giữ. Không ghi tiền từ URL quay về, ảnh chụp, trạng thái trình duyệt, dữ liệu kiểm tra webhook hoặc chỉ từ `due = 0`.
- **Bảo toàn FIX-01 QR.** Khi người bán ghi tay 50.000đ rồi webhook hoặc tra cứu cùng giao dịch đến, chỉ nối đúng một biên nhận có đủ bằng chứng. Kiểm phiên bản trước/sau, số cọc lúc tạo, nguồn, tài khoản, tham chiếu chuẩn hóa, thời gian và thay đổi duy nhất là lần thu hợp lệ. Đơn còn COD 190.000đ vẫn có thể đã cọc đủ. Chỉ đóng đúng cảnh báo thiếu thông báo tương ứng. Nếu webhook đến trước thì chặn nhập lại. Các trường hợp lệch, thiếu, nhiều ứng viên, webhook quá hạn, tiền về sau hủy hoặc có lần hoàn phải vào đối chiếu, không tự cấp QR phần chênh khi chưa rõ.
- Một yêu cầu báo đã trả chỉ chứng minh khoản yêu cầu đó. Trạng thái “đã cọc” tính từ biên nhận của đơn, số còn thu thực và trạng thái giao. Nếu cổng báo có nhưng chưa khớp, ẩn mã, hướng dẫn không chuyển thêm. Nếu biên nhận tay đã hợp lệ nhưng thông báo cổng còn thiếu, khách không bị yêu cầu cọc lần hai. Ghi vết nguồn thao tác tự động.
- Đẩy thay đổi theo shop bằng cơ chế hiện có. Với trang khách dùng thăm dò có giới hạn, dừng khi xong, làm mới khi mở lại. Không gọi payOS trực tiếp từ trình duyệt. Trước khi mở trang thanh toán kiểm lại đúng mã, số tiền và hạn. Không làm lộ mã nội bộ, địa chỉ, sao kê, token, bí mật vào log, ảnh báo cáo hoặc URL công khai.

### 7.2 Khi máy shop chạy PostgreSQL local

- Tận dụng `lib/pay/provider.js`, `@payos/node` và `qrcode` hiện có. Tham khảo [API payOS](https://payos.vn/docs/api/) và [SDK Node.js](https://payos.vn/docs/sdks/back-end/node/). Không nâng SDK nếu chưa cần. Bản thử chỉ dùng mô phỏng, có nhãn và dữ liệu không chuyển được tiền thật. Tách quyền mô phỏng khỏi trang khách và đích bán.
- **Có payOS được cấu hình, đủ điều kiện cấp mã** thì dùng QR/link payOS và tự đối chiếu. Giữ chế độ dừng cấp mới nhưng tiếp nhận giao dịch cũ. Không âm thầm chuyển kênh nếu một yêu cầu payOS chưa rõ kết quả.
- **Shop chỉ có máy local, chưa dùng payOS** thì hỗ trợ phương án chuyển khoản cọc do chủ shop cấu hình trước. Tự tạo ảnh QR chuyển khoản theo từng đơn ở máy shop khi có tài khoản nhận đã xác minh và bộ mã hóa VietQR đã kiểm chứng. Dùng thư viện hoặc đặc tả có thể đối chiếu, tạo cục bộ, kiểm thử giải mã độc lập đúng ngân hàng, tài khoản, số tiền và nội dung duy nhất. [Thông tin dịch vụ VietQR của NAPAS](https://napas.com.vn/dich-vu-chuyen-tien-nhanh-napas-247). Không gửi thông tin ngân hàng đến dịch vụ tạo ảnh ngoài, không dùng QR văn bản thường để giả làm mã ngân hàng.
- Chế độ chuyển khoản thủ công chỉ ghi nhận sau khi chủ shop so báo có, tại chính đơn, điền sẵn số tiền, tài khoản, yêu cầu mã giao dịch và giờ thực. QR tĩnh không thể chứng minh đã nhận tiền hoặc vô hiệu hóa ảnh khách đã lưu. Nếu chưa có cách tạo mã đạt kiểm chứng thì để tính năng đó tắt, báo nguyên nhân, cung cấp tin chuyển khoản đúng dữ liệu đã xác minh. Không có tài khoản hợp lệ thì dừng yêu cầu khách chuyển, báo chủ shop thiết lập. Không tự bật một kênh dự phòng khi chủ shop đang tạm dừng thu. Không tự chuyển tiền hay đổi cấu hình thật để kiểm thử.
- Không tự mở Internet, đổi `.env` thật, đăng ký webhook, chạy truy vấn vào DB bán hoặc yêu cầu khách truy cập địa chỉ nội bộ. Khi chưa có HTTPS công khai, cửa hàng thử chỉ dùng trên máy. Chức năng chia sẻ ảnh hoặc tin cọc riêng từ đơn chat vẫn hữu ích. Bàn giao riêng các điều kiện còn thiếu.

## 8. Tự động hóa các thao tác còn lại

### Bill, soạn, giao và đối soát

- Mỗi đơn chỉ có một mốc in tự động. Hàng đợi dùng chung cho xác nhận thủ công và web. Ghi thời điểm, phiên bản và số tiền lúc in. Bill trước cọc ghi rõ “Chờ cọc”, số đã nhận thực, số còn thiếu và COD dự kiến sau cọc. Không khiến người giao hiểu phải thu toàn bộ. Vận đơn hiện hành quyết định tiền thu hộ. Bill sau cọc dùng số thật. Không in QR hoặc đường dẫn riêng trên giấy dán ngoài.
- Nếu cọc đến khi lệnh chưa được lấy, kiểm lại thay đổi, làm mới an toàn bản in cho **cùng lệnh** khi chứng minh chỉ thay đổi tiền hợp lệ và chưa gửi máy. Nếu lệnh đang gửi, đã in, chưa rõ kết quả hoặc thay cả hàng/địa chỉ thì không tự gửi lại. Thông báo kiểm tra khi cần. Không tuyên bố Windows nhận lệnh là giấy đã ra. Giữ in lại có lý do và nhãn riêng, tắt tự in bên FLive trước thử phần cứng.
- Chỉ đưa đơn đủ cọc, được miễn hoặc đã trả đủ vào hàng chờ soạn. Mở phiếu không tự đánh dấu đã soạn. Cho xác nhận **Đã soạn đủ** một lần sau kiểm thực, giữ hợp lệ thứ tự bước và nhật ký hiện có. Chọn hãng quen dùng, nhập hoặc quét mã, số thu hộ tự tính. Xác nhận bàn giao tại chỗ khi kiện thực sự rời shop. Nếu tiền đổi, cập nhật dự thảo, cảnh báo vận đơn đã phát hành cần sửa ở hãng, chặn giao theo số cũ.
- Không giả lập hãng đã nhận/giao chỉ vì lưu vận đơn. Nếu chưa có API hãng, giữ một thao tác xác nhận kèm chứng từ. Hãng giao xong, chuyển tiền COD sang khoản chờ về. Nhóm vận đơn theo hãng để đối chiếu một đợt, điền sẵn số gốc, tự tính ròng từ phí từng dòng. Chỉ ghi tiền khi khớp báo có, mã và thời điểm. Duy trì hạn mức theo lần giao, giao một phần, nhận nhiều đợt và chặn toàn đợt sai. Phí vận chuyển trừ đúng một lần.
- Hủy chưa giao nhả phần đang giữ, khóa QR, ghi số phải hoàn. Hàng trả về phải tách chờ kiểm, hàng tốt, hàng lỗi. Không tự hoàn tiền hoặc đưa lại hàng chưa kiểm vào tồn bán. Giữ nguồn hoàn từ đúng biên nhận hoặc đợt COD.

### Kho, thu chi và vốn 10 triệu

- Tìm mẫu theo mã, tên, bí danh, màu, size. Thêm nhanh nhiều biến thể theo ma trận. Nhập một lần số lượng thực, giá, chiết khấu, phí, số đã trả. Tự tính vốn, công nợ, phân bổ và xem trước tại phiếu. Chỉ ghi khi xác nhận thực nhận. Nháp không tăng tồn. Cảnh báo trùng chứng từ.
- Tính tồn bán được từ kho đúng như sổ, loại hàng giữ, lỗi và chờ kiểm. Chưa biết vốn ghi “Chưa rõ”, không gán 0. Tách giá danh mục, giá LIVE, giá web. Đăng web kế thừa trường còn dùng được và xem trước, không tự công khai SKU đang ẩn.
- Giữ kiểm kê đầu kỳ một lần. **10.000.000đ là vốn gốc lịch sử**, không mặc định là tiền mặt hiện có. Không cộng thêm vào số kiểm kê, không lặp lại khi đổi giao diện. Chủ shop nhìn được tiền thực có, khoản phải trả, cọc đã nhận, tiền có thể chi, vốn hàng tồn, COD đang chờ, lãi và đường về chứng từ. Không biến cọc thành lãi, không tính lại doanh thu lúc nhận COD.
- Tự điền sổ từ biên nhận, COD, phiếu nhập và hoàn theo nguồn gốc, không yêu cầu nhập hai lần. Tách đề xuất phân bổ năm quỹ khỏi việc chuyển tiền thật. Chốt ngày tự tổng hợp số sổ và việc dở, người dùng chỉ điền số đếm thực tế, kiểm tra và xác nhận. Chênh lệch không sinh bút toán bù tự động.

### Quyền, dữ liệu và vận hành

- Nhân viên được chốt theo quyền sẵn có. Chính sách đã được chủ cấu hình kích hoạt tác vụ QR nội bộ giới hạn đúng đơn, không cấp vai trò owner cho nhân viên hay khách. Nhân viên chỉ thấy thông tin phục vụ bán được phép. Quyền xem/chia sẻ link riêng giữ theo phân quyền, mặc định chủ shop nếu chưa có quyền khác. Không mở `pay`, sổ tài chính, cấu hình hay xác nhận tiền cho staff. Kiểm tra máy chủ, không chỉ ẩn nút.
- Migration bổ sung, điền giá trị tương thích cho đơn cũ. Không tạo hàng loạt QR, giữ hàng, in hoặc ghi nhận giao dịch cho lịch sử. Giữ khả năng hoàn tất và đối soát yêu cầu cũ. Trạng thái nghiệm thu, thực hành, bán và phục hồi phải cách ly. Sau phục hồi đặt tác vụ chưa rõ về kiểm tra, không tự gọi mạng hay phát bill.
- Có cách ngừng cấp QR và ngừng tự động hóa mới mà vẫn nhận, tra và xử lý yêu cầu đã phát hành. Không hạ schema hay ghi đè DB bán. Thử nâng từ 012 và phục hồi trên DB mới. Kiểm tra `db:check` hoặc `shop:doctor` bằng phép đọc `SELECT upper('tiem sua kid' COLLATE pg_catalog."unicode");` để báo rõ khi PostgreSQL thiếu ICU. Kiểm tra này không tự thay đổi bản PostgreSQL trên máy.

## 9. Điều kiện nghiệm thu và bằng chứng

### Mục tiêu đo được

Đếm từ cùng điểm xuất phát trên cùng dữ liệu trước và sau. Một lần bấm hoặc phím kích hoạt là một thao tác. Tách số trường nhập, lần đổi màn hình và thời gian chờ. Không bỏ các bước bắt buộc khỏi phép đo. Báo mức giảm thực tế theo từng luồng. Mục tiêu giảm 60–70% thao tác lặp ở luồng thanh toán, không khẳng định trước kết quả.

| Luồng bình thường | Điều kiện đạt |
|---|---|
| Web đã nhập đủ, hợp lệ | Khách bấm đặt 1 lần đến màn cọc. 0 lựa chọn cách trả, 0 thao tác của shop để cấp mã, tự cập nhật khi nhận tiền. |
| LIVE/Zalo đã đủ dữ liệu | 1 lần xác nhận để giữ, in nếu bật và tạo yêu cầu. Tối đa 1 thao tác sao chép tin cọc tại đơn, tách riêng việc gửi qua ứng dụng chat. |
| Tiền về đúng payOS | 0 thao tác ghi nhận, làm mới, nhập sổ hoặc sửa COD. Không mở thêm màn hình. |
| Chuyển khoản thủ công | 1 biểu mẫu ngay trong đơn, 1 lệnh ghi sau khi kiểm tra báo có, không ghi sổ lần nữa. |
| Giao và COD | Không nhập lại số thu hộ hoặc tìm lại đơn. Một lần xác nhận ghi cho một đợt đã đối chiếu, số liệu và chứng từ được giữ. |
| Màn hình quản lý | Tối đa 6 mục chính, một hành động chính mỗi bước, không mất menu hay dữ liệu nhập trên di động. |

### Bộ kiểm thử tối thiểu phải viết và chạy

1. Toàn bộ bảng mục 5.2. Thêm mức cọc thay đổi giữa hai đơn, mức sai, cố sửa số từ client, nhân viên xin miễn, cùng đơn ba món và mua thêm. Kiểm tra không cọc lại khi sửa liên hệ.
2. Khách web và người bán tranh SKU cuối, một dòng thiếu trong đơn nhiều món, giá đổi, shop tắt nhận giỏ, Zalo còn hoạt động. Hai lần bấm, hai tab, mất phản hồi rồi gửi lại cùng ID. Lặp cùng ID khác dữ liệu bị từ chối.
3. Xác nhận từ cả LIVE và quản lý. Khách trùng tên khác ID, bình luận nghi trùng, tin hỏi giá, thiếu size, khách mua thêm. Không phát hành QR trên kênh chỉ xem. Đơn nhập tay không giả nguồn TikTok.
4. Web đang mở chưa có mã rồi tự hiện, link riêng mở ở thiết bị khác, QR trả xong biến mất ở cả hai nơi, làm mới không phát hành lại. Khách không chọn phương thức kể cả qua dữ liệu API. Link shop khác, mã hết hạn, token sai đều bị chặn.
5. Webhook đến trước/sau ghi tay, hai luồng đồng thời, webhook lặp, trễ, thiếu, giả chữ ký, sai tài khoản, sai mã, sai số tiền 1đ, nhận nhiều dòng, có tiền sau hủy, trả đủ, nhận cọc nhưng COD vẫn dương. Không đóng nhầm cảnh báo. Đối chiếu cả số biên nhận, số dư, số bản in, tồn và màn hình khác.
6. Tiến trình dừng trước khi gọi cổng, sau khi cổng tạo mã nhưng chưa lưu phản hồi, sau ghi tiền nhưng mất phản hồi. Khởi động lại không nhân đôi. Mất mạng, hết hạn giữ, trả chậm, QR cũ, dừng cấp mới và chế độ chỉ đối soát. Chế độ local không tự nhận tiền. Chứng minh dữ liệu thử không thể tạo giao dịch thật.
7. Đơn web chưa cọc 0 bill, cọc đủ 1 bill nếu bật. Đơn chat 1 bill khi chốt, sau cọc vẫn 1. Tranh chấp giữa xác nhận web và nút quản lý vẫn chỉ có một mốc chốt. Máy tắt in 0 bill, máy lỗi không chốt lại. Thử cọc đến khi đang chờ in, trạng thái chưa rõ, thay máy, in lại thủ công, mẫu 58/80 mm.
8. Bàn giao thiếu cọc qua mọi đường kể cả socket bị chặn. Sửa vận đơn khi cọc thay đổi. Đối soát bài 240.000đ ở mục 1. Thử giao từng phần, hoàn cọc, hoàn COD, lệch phí, nhập bù sai thời điểm. Kiểm tra tài chính, quỹ và chốt ngày không ghi đôi.
9. Nhập kho mẫu 6 bộ × 60.000đ đầu kỳ, thêm 4 bộ × 60.000đ và phí mua 20.000đ. Đạt 10 bộ, vốn 620.000đ, bình quân 62.000đ. Đã trả nhà cung cấp 100.000đ và trả phí riêng thì nợ nhà cung cấp 140.000đ. Không làm thay đổi vốn gốc.
10. Chạy trình duyệt 375 px và 1366 px cho chủ, nhân viên, khách. Thử 2 tab, điều hướng cũ, tải lại, bộ lọc, bàn phím, cuộn, vị trí nút và phân quyền. Kiểm tra nâng schema có sẵn đơn, QR và tác vụ cũ, phục hồi cô lập và dừng tự động hóa.

### Lệnh và bàn giao

Xác minh máy thử có đúng Node, Chrome/Edge, PostgreSQL, DB và schema riêng theo README trước khi chạy. Dùng tài khoản thử, không in bí mật. Dừng bước ghi nếu chưa chứng minh được đích cô lập. Kiểm tra mã thoát mỗi lệnh, sửa lỗi và chạy lại. Không chạy `db:setup` hoặc `db:check` thiếu cờ đích.

```powershell
npm.cmd ci
npm.cmd run db:setup -- --test --practice --acceptance
npm.cmd run db:check -- --test --practice --acceptance
npm.cmd test
npm.cmd run test:pg
npm.cmd run test:trial
npm.cmd run test:recovery
npm.cmd run shop:trial
```

- Đưa test UX-01 vào bộ chạy thực tế, gồm `tests/pay/`, `tests/web/`, `tests/phase4/` và các module liên quan. Giữ ca FIX-01 QR và COD cũ với dữ liệu đúng chính sách cũ. Cập nhật selector hoặc fixture khi luồng đổi, không xóa kiểm tra nghiệp vụ để làm xanh. Thiếu môi trường thì chạy phần độc lập và báo rõ phần chưa chạy.
- Khi sửa bộ kiểm thử, giữ dữ liệu thử GD4 cũ theo cấu hình tương thích và bổ sung kịch bản UX-01 riêng có bật chính sách cọc. Không đặt lại môi trường thử đã có dữ liệu của người dùng.
- Cập nhật `docs/ROADMAP_Shop_Tre_Em.md` cả bảng tiến độ và nhật ký, README và các hướng dẫn cũ bị thay đổi. Tạo `docs/UX_01_KIEM_THU.md` gồm SHA, luồng trước/sau, thống kê thao tác, ảnh thật của giao diện với dữ liệu giả, kết quả từng bộ, cách nâng và quay lui an toàn, lỗi còn lại. Viết `docs/UX_01_BAN_HANG_NHANH.md` gọn một trang cho người bán, tách hướng dẫn cài đặt, kiểm thử webhook và ngoại lệ khỏi luồng bán thường ngày.
- Bàn giao bản nghiệm thu chạy được bằng `Thu-Goc-Shop.cmd`, nêu URL thực tế, cách thử một đơn chat và một đơn web trong 5 phút. Báo riêng kết quả tự động, kết quả trình duyệt và những gì chưa kiểm chứng với máy in FLive, ngân hàng, hãng giao hàng, tên miền và TikTok thật. Chỉ ghi “đạt” khi có bằng chứng. Không mở bán hoặc chuyển sang giai đoạn mới.
