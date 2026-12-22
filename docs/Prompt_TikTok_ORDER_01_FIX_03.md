# ORDER-01 FIX-03 · Nhận diện nhiều sản phẩm trong một bình luận TikTok LIVE

**Nhiệm vụ dành cho agent triển khai trực tiếp trong [lengocquy12/da_banhang](https://github.com/lengocquy12/da_banhang)**

Hãy sửa mã nguồn, bổ sung kiểm thử, chạy thử web và PostgreSQL local, tự sửa lỗi phát hiện được và bàn giao bản thực hành. Mục tiêu là người bán không phải tìm lại từng món khách đã viết rõ. Bình luận đủ thông tin cho phép chốt cả nhóm bằng một lần bấm. Bình luận thiếu thông tin chỉ yêu cầu bổ sung đúng phần thiếu. Nhận bình luận và mở phiếu đều không tự ghi đơn.

## 1. Bắt đầu từ tình huống của shop

Mở chế độ thực hành, dùng phiên mới, phát bộ ví dụ và tìm bình luận của **Mẹ Na** có nội dung `A01 hồng 90 + N01`. Ở bản hiện tại, nhãn gợi ý chỉ nhắc A01, mở phiếu lại thấy hai ô chọn trống. Nếu chọn tay đủ hai món thì web tính đúng 100.000đ. Hãy dùng chính bình luận này để kiểm thử từ đầu đến cuối.

### 1.1. Khách đã ghi rõ

Với danh mục thực hành mặc định, ngay trên dòng bình luận phải thấy tóm tắt hai món và tổng **100.000đ**. Bấm **Tạo đơn nháp** một lần để lưu cả nhóm. Bấm vào thân bình luận hoặc **Xem phiếu** nếu muốn kiểm tra hay sửa trước. Phiếu mở ra đã có đủ dữ liệu sau.

| Sản phẩm | Màu | Size | SL | Đơn giá | Thành tiền |
|---|---|---|---:|---:|---:|
| A01 · Bộ Gấu | Hồng | 90 | 1 | 65.000đ | 65.000đ |
| N01 · Nón mây | — | — | 1 | 35.000đ | 35.000đ |
| **Tổng** | | | **2** | | **100.000đ** |

Đơn gồm một khách, một nguồn bình luận và hai dòng hàng. Không yêu cầu chọn lại mẫu, màu, size, số lượng hoặc giá. Nếu khách đã có đơn trong cùng phiên và các món đều mới, dùng **Thêm vào đơn** và hiển thị số tiền tăng thêm.

### 1.2. Khách chỉ ghi thiếu một phần

Với `A01 + N01`, mặc định A01 chỉ có màu hồng và hai size 90, 100. Hiển thị **Còn thiếu size A01**. Giữ A01, màu hồng, số lượng 1. Chỉ hiện hai lựa chọn 90 và 100 của mẫu đó, không bắt tìm lại trong toàn bộ danh mục. N01 đã đủ thông tin, hiện 1 nón giá 35.000đ. Khi chọn size 100, A01 phải thành A01-H-100 và tổng là 100.000đ. Bấm một lần để lưu cả hai.

Với `A01 x2 + N01 x3`, chỉ chọn size của A01. Giữ số lượng 2 và 3, tổng sau khi chọn là **235.000đ**. Dòng đủ thông tin vẫn cho sửa có chủ đích. Không được tự đặt size đầu tiên hoặc bắt nhập lại giá khi chọn size.

### 1.3. Có món chưa biết hoặc không chắc ý khách

Với `N01 + Z99 x2`, giữ N01 giá 35.000đ. Hiện riêng “Z99 x2” cùng số lượng 2 và lý do chưa tìm thấy mã. Chỉ yêu cầu tìm mẫu cho phần này. Nếu người bán chọn hàng tạm theo quy tắc hiện có, yêu cầu tên và giá hợp lệ. Không làm mất N01, không gán Z99 thành N01 và không tự bỏ phần chưa giải quyết.

Nếu toàn câu không xác định được hàng thì giữ chốt tay. Nếu khách hỏi, đổi, hủy, từ chối hoặc đưa ra lựa chọn, ưu tiên **Xem yêu cầu** và giữ nguyên đơn cũ. Sau khi nhân viên chủ động chốt tay, tận dụng lại những thông tin chắc chắn. Không tự biến câu hỏi thành món mua.

## 2. Đối chiếu phiên bản và phạm vi

- Đọc hướng dẫn repo, README, docs/ROADMAP_Shop_Tre_Em.md, docs/Prompt_TikTok_ORDER_01.md, docs/KIEM_THU_ORDER_01.md, tài liệu FIX-01 và các bản FIX-02, ORDER-02 nếu máy đã có. Kiểm tra `git status --short`, `git log -1 --oneline` và diff trước khi sửa. Giữ thay đổi cục bộ, không reset, không ghi đè bản mới hơn. Đặt prompt này trong docs nếu chưa có.
- Mốc đã kiểm tra ngày 22/12/2026 là [7e01420](https://github.com/lengocquy12/da_banhang/commit/7e014203748cdf011e74cb2e31db09112e7890af). Đã tái hiện cả trên bản sao có FIX-02. Kiểm tra máy hiện tại, không mặc định FIX-02 hoặc ORDER-02 đã được áp dụng. Nếu đã có, giữ nguyên tính năng, migration, phân quyền và quy tắc khóa đơn. Nếu chưa có FIX-02, giữ các ca bảo vệ ở mục 6 trong phần xử lý bình luận. Không yêu cầu triển khai ORDER-02 để dùng FIX-03.
- Chỉ làm ORDER-01 FIX-03. Dùng Node.js 24, Socket.IO, JavaScript và PostgreSQL local hiện có. Không đổi connector, không gọi dịch vụ AI, không dùng API trả phí, không triển khai thêm cọc, in phiếu, kho, sổ quỹ hoặc thanh toán. Không cần thêm bảng để lưu mọi bình luận. Không tự commit, push hoặc mở cổng mạng.
- Giữ phiên bán hàng của chủ shop. Khi có tiến trình đang phục vụ LIVE, phát triển và chạy thử trong bản sao riêng, không thay tài nguyên đang được phục vụ, không dừng web bán hàng hoặc PostgreSQL. Chỉ dùng dữ liệu giả để thử. Không gửi tin lên TikTok.

## 3. Các điểm cần sửa đồng bộ

Các vị trí dưới đây dựa trên bản đối chiếu. Tìm hàm tương đương nếu mã trên máy đã đổi. Viết ca tái hiện trước khi sửa. Giữ giao diện một món đang chạy tốt.

| Vị trí | Vấn đề và việc phải làm |
|---|---|
| `public/rules.js` · `analyze`, `variantHits`, `variantLines` | Đang chọn mã và dò màu, size trên cả câu. Câu hai mã có thể trả về mảng dòng rỗng. Câu ba món có thể bỏ N01. Xác định từng cụm sản phẩm trước, sau đó tách biến thể của từng cụm. |
| `public/orders.js` · `info`, `decorate`, `compose`, `save`, `update` | Đang phụ thuộc vào một `suggestion.choice`, có nhánh tự mở đúng hai dòng trống và luồng thử lại lấy dòng đầu. Sử dụng đầy đủ danh sách cho tóm tắt, chốt nhanh, so sánh mua lặp, mở phiếu, xử lý lỗi và gửi lại. |
| `public/lines.js` · `lineEditor` | Cho nhận ứng viên của từng cụm, thuộc tính đã biết và phần còn thiếu. Tránh hàm khởi tạo hoặc tìm kiếm xóa đơn giá, SKU và số lượng của dòng đã xử lý. |
| `lib/orders/store.js` · `record`, `addLines`, `originalLines` | Chốt nhanh đang bị giới hạn một dòng. Kiểm tra lại toàn bộ nhóm tại server cho cả chốt nhanh và phiếu được bổ sung. Giữ kiểm tra giá, số lượng, SKU, lịch sử và giao dịch nguyên tử. |
| `public/selection.js`, `lib/orders/gateway.js` | Kiểm tra so sánh đủ các dòng, ghim bình luận, phạm vi phòng, khóa yêu cầu, xung đột hai tab và quyền sau khi kết thúc phiên. Tận dụng mã hiện có khi đã đáp ứng. |
| `lib/orders/practice.js`, giao diện thực hành và `tests/` | Thêm bộ **Thử nhiều món** riêng để chủ shop kiểm tra nhanh. Không thay đổi số tin hay nội dung bộ ví dụ, bộ 7 tin và bộ thử tin khó đang được các test cũ sử dụng. |

## 4. Quy tắc nhận diện

### 4.1. Tách món theo ngữ cảnh

1. Dùng chung hàm phân tích thuần ở web và server. Giữ câu gốc và vị trí từng cụm để hiển thị, đối chiếu, tránh gán nhầm số lượng. Chuẩn hóa Unicode, chữ hoa/thường, khoảng trắng và dấu tiếng Việt có kiểm soát. Xét “bỏ” và “bộ” trước khi mất dấu. Phân loại ý định cả câu và từng cụm trước khi bật chốt nhanh.
2. Tìm SKU, mã mẫu, tên và bí danh từ danh mục. Ưu tiên khớp đầy đủ, có ranh giới, chọn cụm dài phù hợp. Không để A01 ăn vào A010 hoặc tự ngắt SKU A01-H-90. Nếu bí danh trùng nhiều mẫu thì chỉ cho chọn giữa các ứng viên phù hợp. Không thay SKU ngừng bán bằng biến thể gần giống.
3. Giữ dấu phân cách cho tới khi xác định xong phạm vi. Hỗ trợ `+`, dấu phẩy, chấm phẩy, xuống dòng, “và”, “với” và mã mới đứng kế tiếp khi rõ nghĩa. Hỗ trợ `A01 hồng 90+N01` và `A01 hồng 90 N01`. Không tách mọi chữ “và” hoặc dấu phẩy thành sản phẩm mới. Nếu tên hàng chứa từ nối, ưu tiên cụm tên đã khớp.
4. Khi có mã mới, bắt đầu cụm mới. Màu, size, số lượng và giá của mẫu trước không lan sang mẫu sau. Khi chỉ xuất hiện size hoặc màu tiếp nối và vẫn cùng mẫu, dùng ngữ cảnh của mẫu đó. `A01 hồng 90 và 100 + N01` phải có hai biến thể A01 và một nón. Không tạo tích tất cả màu nhân tất cả size. Không giả định dấu gạch chéo hoặc “hoặc”, “hay” nghĩa là khách lấy cả hai.
5. Nhận `x2`, `x 2`, `2 bộ`, `3 cái`, `2 chiếc`, số lượng trước hoặc sau sản phẩm, và “mỗi size 2 bộ” trong phạm vi đúng. Khi vắng chỉ dẫn số lượng, mặc định 1 cho một món rõ ràng. Khi số lượng mâu thuẫn hoặc ngoài giới hạn, đánh dấu cần sửa. Không âm thầm chuyển về 1.
6. Giữ quy tắc giá LIVE ưu tiên hơn giá danh mục. Giá khách ghi là thông tin đối chiếu. Phân biệt `90`, `size 90`, `90k`, `65.000đ`, `12kg` và cấu hình quy đổi số trần. Nếu khách ghi giá khác, giữ đúng sản phẩm và chỉ yêu cầu xử lý chênh lệch tại dòng đó. Thay giá bán phải có xác nhận và lý do theo quy tắc sẵn có.
7. Giữ từng cụm chưa khớp nếu có thể là một món riêng. Không bỏ qua đoạn lạ rồi cho chốt nhanh các đoạn còn lại. Nếu cú pháp còn mơ hồ, đề xuất phần chắc chắn và đánh dấu đúng chỗ cần người bán quyết định.

### 4.2. Kết quả trả về và điều kiện chốt

Mỗi dòng đề xuất cần đủ dữ liệu để dựng phiếu và kiểm tra lại, gồm khóa dòng ổn định trong phiếu, đoạn gốc, mã mẫu, ứng viên, SKU nếu xác định được, màu, size, số lượng, giá shop, giá khách nếu có, các trường còn thiếu và cảnh báo. Một cụm có thể sinh nhiều dòng. Không dùng SKU làm khóa giao diện duy nhất vì cùng SKU có thể được nhắc hai lần. Giữ tương thích với các trường cũ nếu còn nơi sử dụng.

| Tình trạng | Thao tác |
|---|---|
| Tất cả món rõ, giá hợp lệ, đủ ID nguồn và khách, không lặp, không có cảnh báo | Hiện đủ tóm tắt và tổng tiền. Cho bấm một lần để chốt cả nhóm. Vẫn có cách mở phiếu để sửa. |
| Còn trường thiếu, giá khác, SKU chưa rõ, nghi lặp, thiếu ID hoặc cần tư vấn | Mở phiếu đã điền sẵn. Đưa con trỏ đến chỗ cần xử lý đầu tiên. Chỉ yêu cầu người bán giải quyết phần còn thiếu hoặc mâu thuẫn. |
| Chưa nhận diện được sản phẩm nào | Giữ quy trình chọn tay hoặc hàng tạm. Giữ lại thông tin khách và bình luận gốc. |
| Có ý hỏi, đổi, hủy, chọn một trong nhiều lựa chọn, từ chối hoặc ý định hỗn hợp | Chặn chốt nhanh toàn bộ. Giữ quy trình xem yêu cầu và xác minh trước thao tác thủ công. |

Với một mã có nhiều size, giữ cách mở phiếu đã điền đủ dòng và bấm lưu một lần theo FIX-01. Chốt một lần từ dòng chat áp dụng cho nhiều sản phẩm khác mã khi mọi điều kiện an toàn đều đạt. Khi có nhiều mã kèm nhiều size, phải chứng minh đủ tất cả các dòng, nếu còn nghi ngờ thì mở phiếu đã điền sẵn.

## 5. Giao diện và tính đúng của đơn

### 5.1. Chỉ hỏi phần thiếu

- Dùng bố cục hiện có. Nhãn trên bình luận phải phản ánh đúng số dòng, số món và từng mã, ví dụ **A01 hồng 90 × 2 + N01 × 3 · 235.000đ**. Nếu dài thì cho mở xem đầy đủ. Không chỉ hiện mã đầu tiên.
- Dòng chắc chắn hiển thị gọn tên, SKU, biến thể, số lượng, đơn giá, thành tiền và nút **Sửa**. Dòng thiếu hiện lý do và lựa chọn đã lọc theo các thuộc tính biết chắc. Nếu thiếu màu nhưng đã có size 90, chỉ hiện màu có size 90. Không hỏi size của nón không có size. Nếu chỉ còn một biến thể tương thích và không mâu thuẫn với lời khách, tự điền. Không yêu cầu nhập lại thông tin đã xác định khi người bán sửa một dòng khác.
- Khi còn món thiếu giá, chỉ hiển thị **Tạm tính các món đã rõ** và số dòng chưa xử lý. Không coi giá chưa biết bằng 0. Chọn xong phải cập nhật tổng và trạng thái chốt ngay. Nếu đổi một dòng, giữ các dòng khác, cả dữ liệu người bán vừa sửa.
- Chặn lưu khi còn dòng chưa xử lý. Cho phép chủ động **Bỏ món** có xác nhận khi người bán đã xác minh, kể cả dòng đầu. Không tự bỏ, không cho lưu phiếu rỗng. Nếu cần thay sản phẩm đã nhận diện, yêu cầu thao tác sửa có chủ đích và lưu dấu thay đổi. Duy trì **+ Thêm món**.
- Kiểm tra lặp ở mọi dòng trong nhóm và trong đơn đã có. Ví dụ khách đã có N01, sau đó viết `A01 hồng 90 + N01`. Chỉ hỏi mua thêm hay bỏ qua N01, giữ sẵn A01. Không dùng một xác nhận chung để tự duyệt tất cả dòng trùng. Cùng SKU được nhắc hai lần trong một câu phải cho xem lại, không tự cộng hoặc tự loại.
- Tin mới, danh mục đổi, lỗi DB hoặc cập nhật từ tab khác không được xóa lựa chọn đang nhập. Nếu giá hay danh mục thay đổi, chỉ yêu cầu kiểm tra lại dòng chịu ảnh hưởng. Giữ nguồn khi bình luận đã trôi khỏi 500 dòng. Kiểm tra desktop và màn hình 375 px, không để thanh nút che ô nhập.

### 5.2. Kiểm tra lại ở server

1. Dùng bình luận gốc của đúng phiên do server giữ và danh mục hiện hành. Không tin danh sách SKU, giá, tổng tiền, cờ đã duyệt hay số dòng do client tự khai. Giữ chặn sai phòng, token cũ, kênh xem thử, phiên kết thúc và đơn đã khóa.
2. Với chốt nhanh, tính lại đề xuất và so sánh toàn bộ nhóm gồm khách, SKU, số lượng, giá và số lần xuất hiện. Nếu thiếu, thừa, đổi giá, đổi số lượng, có món lặp hoặc một cụm không rõ thì từ chối và chuyển sang xem phiếu. Không chỉ gỡ điều kiện `data.lines.length === 1`.
3. Với phiếu bổ sung, đối chiếu từng dòng nguồn với lựa chọn hợp lệ. Phải phân biệt việc người bán chủ động loại hoặc chỉnh một dòng với payload thiếu dòng do lỗi. Không dựa duy nhất vào `reviewed=true`. Nếu cần, gửi khóa cụm, loại thao tác và xác nhận theo dòng. Cho phép hàng tạm đúng quy tắc tại cụm chưa biết, kể cả khi cụm khác có SKU rõ.
4. Lưu toàn bộ nhóm trong một transaction, một sự kiện nguồn và một đơn của đúng khách trong phiên. Kiểm tra giới hạn hiện có từ 1 đến 20 dòng, số lượng 1–999, đơn giá nguyên dương hợp lệ. Nếu vượt giới hạn phải báo rõ, không cắt ngầm. Hỏng một dòng phải rollback toàn bộ. Không tách thành nhiều lần gửi `save` theo từng SKU.
5. Mất ACK rồi thử lại cùng dữ liệu phải dùng lại khóa yêu cầu và cả nhóm dòng. Cùng nguồn, cùng nội dung ở hai tab chỉ ghi một lần. Cùng nguồn khác lựa chọn phải báo xung đột, giữ phiếu chưa lưu để so sánh. Không coi hai bình luận khác ID nhưng cùng chữ là một sự kiện. Giữ kiểm tra có mua thêm hay không theo nghiệp vụ.
6. Không làm chậm luồng nhận bình luận. Tránh phân tích lại toàn bộ danh mục cho 500 tin mỗi khi sửa một ô. Nếu dùng bộ nhớ đệm, vô hiệu hóa đúng khi giá, danh mục, cấu hình hoặc phiên đổi. Không đưa thông tin khách thật vào log hay báo cáo.

## 6. Bộ nghiệm thu

Dùng danh mục thực hành gốc. A01 là Bộ Gấu, bí danh Gấu, màu Hồng, hai SKU A01-H-90 và A01-H-100 cùng giá 65.000đ. N01 là Nón mây, SKU N01, không màu, không size, giá 35.000đ. Mỗi ca độc lập dùng nguồn mới, khách chưa có đơn và đủ ID, trừ khi ca chỉ định khác. Dùng biến thể bổ sung riêng từng test, không làm thay đổi dữ liệu mẫu của các ca còn lại.

### 6.1. Nhận diện và thao tác

| Ca | Bình luận hoặc điều kiện | Kết quả phải kiểm tra |
|---|---|---|
| 01 | A01 hồng 90 + N01 | Đề xuất A01-H-90 × 1 và N01 × 1. Chốt nhanh một lần, 100.000đ. Mở phiếu trước cũng có sẵn cả hai. |
| 02 | A01 hồng 90 x2 + N01 x3 | Hai dòng, năm món, 235.000đ. Không nhân chéo số lượng. |
| 03 | N01 x3 + A01 hồng 90 x2 | Giữ thứ tự khách viết, tổng vẫn 235.000đ. |
| 04 | A01 + N01 | Chỉ hỏi size A01. Chọn 100, giữ N01, tổng 100.000đ. |
| 05 | A01 x2 + N01 x3 | Chỉ hỏi size A01. Chọn 90, vẫn là 2 và 3, tổng 235.000đ. |
| 06 | A01 hồng 90 + N01 + A01 hồng 100 | Ba dòng đúng thứ tự, có N01 ở giữa, tổng 165.000đ. |
| 07 | A01 hồng 90 và 100 + N01 | Một cụm hai size và một nón, ba dòng, 165.000đ. |
| 08 | A01 hồng size 90 2 bộ, size 100 3 bộ + N01 | Hai bộ 90, ba bộ 100, một nón. Sáu món, 360.000đ. |
| 09 | a01 hong 90+n01 | Hai dòng, 100.000đ. Thử thêm chữ hoa và nhiều khoảng trắng. |
| 10 | Gấu hồng 90 và Nón mây | Nhận bằng bí danh và tên. Nếu bí danh Gấu trùng nhiều mẫu thì chỉ hỏi mẫu Gấu. |
| 11 | A01-H-90 + N01 | Nhận trọn SKU, không hiểu số 90 trong SKU là giá. |
| 12 | A01 hồng 90 N01 | Khi mã kế tiếp rõ ràng, nhận hai sản phẩm dù không có dấu cộng. Thử thêm dấu phẩy, chấm phẩy và xuống dòng. |
| 13 | N01 + Z99 x2 | Giữ N01 × 1, chỉ hỏi Z99 × 2. Tạm tính 35.000đ, chưa chốt nhanh. |
| 14 | A01 hồng 90 + N01 40k | Chỉ cảnh báo chênh giá N01, giữ giá shop 35.000đ và giữ A01. Không tự đổi giá. |
| 15 | A01 hồng 90 + N01, giá LIVE N01 là 30.000đ | Tổng 95.000đ. Đổi giá trong lúc mở phiếu phải yêu cầu kiểm tra dòng bị đổi. |
| 16 | A01 90 + N01, bật quy đổi nghìn | Nếu 90 mơ hồ giữa size và giá, giữ N01, chỉ hỏi cách hiểu số 90 của A01. |
| 17 | A01 hồng 90 hoặc 100 + N01 | Chờ chọn đúng một size, không tự lấy cả hai. Giữ thông tin N01 khi mở xử lý. |
| 18 | A01 hồng 90 + N01 còn không? · N01 bỏ giúp chị + A01 · hủy A01 + N01 | Thử riêng từng câu. Không hiện chốt nhanh, không tự thêm, đổi hoặc hủy bất kỳ dòng nào. |
| 19 | N01 + N01, hoặc khách đã có N01 rồi gửi A01 hồng 90 + N01 | Cảnh báo đúng món lặp. Với đơn đã có một nón, bỏ qua nón mới thì tổng đơn 100.000đ, đồng ý mua thêm thì 135.000đ. |
| 20 | Thêm A01 màu đen size 90 vào danh mục riêng, thử A01 size 90 + N01 | Chỉ thiếu màu. Chọn đen, không hỏi lại size hoặc nón. |
| 21 | A010 + N01 khi A010 chưa tồn tại · bí danh trùng · SKU ngừng bán · A01 xanh 90 + N01 | Thử riêng. Không ép về A01 hồng 90. Giữ các dòng hợp lệ và chỉ rõ phần cần xử lý. |
| 22 | A01 hồng 90 x2 + N01 x0 · N01 x1000 + A01 hồng 90 · nhóm trên 20 dòng | Chặn lưu, báo chính xác lỗi, không tự đổi số hay lưu một phần. |
| 23 | Thiếu ID khách hoặc ID tin trong ca 01 | Không chốt nhanh. Vẫn giữ cả hai sản phẩm đã nhận diện khi nhân viên xác minh. |
| 24 | N01 35k · A01 hồng 90 x2 · A01 hồng 90 và 100 · N01 giá ạ · N01 bỏ nha · A01 hồng size 90 2 bộ, size 100 3 bộ | Chạy riêng từng ca hồi quy. Giữ chốt một món, phiếu hai size, chặn hỏi giá và từ chối, hai size cuối tổng 325.000đ. |

### 6.2. Bằng chứng tích hợp bắt buộc

- **Trình duyệt** — Trên laptop và 375 px, kiểm tra ca 01, 05, 06, 13. Đọc giá trị thực trong từng dòng trước khi nhân viên sửa. Chứng minh ca 01 một lần bấm lưu đủ hai SKU, ca 05 chỉ thao tác chọn size rồi lưu, ca 06 không rơi nón. Tải lại trang và đối chiếu với dữ liệu đã lưu. Kiểm tra tiếp nhận 1.000 bình luận, giới hạn 500 dòng, tin mới không làm mất phiếu đang soạn.
- **Server** — Dùng nguồn giả và DB thử, gửi yêu cầu chốt nhanh thiếu N01, thừa SKU, sai giá, sai số lượng hoặc thay một dòng bằng mã khác. Đều phải bị chặn. Kiểm tra đường đi hợp lệ khi nhân viên sửa, thêm hoặc bỏ có xác nhận. Một dòng lỗi giữa nhóm phải để số đơn, sự kiện, dòng hàng và lịch sử không đổi.
- **Hai tab và gửi lại** — Hai tab chốt ca 02 cùng lúc, chỉ một nguồn, hai dòng và tổng 235.000đ. Mất phản hồi rồi gửi lại không cộng tiền. Với ca 05, tab A chọn 90, tab B chọn 100, chỉ một nhóm được lưu, tab còn lại thấy xung đột và giữ lựa chọn. Đổi thứ tự khóa JSON không phát sinh xung đột giả.
- **Phạm vi phiên** — Giữ chế độ kênh khác chỉ xem. Thử nguồn sai phòng, phiên đã kết thúc, khởi động lại và F5. Không phát sinh đơn ở phòng khác. Phiên đã lưu hiển thị đúng từng món và tổng tiền. Nếu dự án đã có ORDER-02, chạy lại các bài bảo vệ đơn đã xác nhận, đã hủy và dữ liệu cọc.

## 7. Chạy thử và bàn giao

Ưu tiên bổ sung vào các bộ test repo đã có. Nếu thêm tệp mới, bảo đảm các lệnh kiểm thử chuẩn thật sự chạy các bài mới, nhất là danh sách tệp cố định trong scripts/test-postgres.js. Dùng Chrome hoặc Edge có sẵn. Chạy ở thư mục dự án, điều chỉnh theo script thực tế nếu đã thay đổi.

```powershell
$nodeDir = Join-Path $PWD '.runtime\node-v24.24.0-win-x64'
if (Test-Path -LiteralPath "$nodeDir\node.exe") {
    $env:Path = "$nodeDir;$env:Path"
}
node --version
git status --short
npm.cmd test
npm.cmd run db:check -- --test
npm.cmd run test:pg
git diff --check
```

Xem mã thoát của từng lệnh. Khi thiếu schema test, xác nhận PGTESTDATABASE tách khỏi PGDATABASE, đúng máy local rồi mới dùng `npm.cmd run db:setup -- --test`. Chỉ dùng shop_tests cho kiểm thử tự động, shop_practice cho thực hành. Không nạp fixture vào shop_live, không reset DB, không in thông tin đăng nhập. Nếu một bộ không chạy được, ghi rõ lý do, vẫn hoàn thành các phần có thể kiểm tra độc lập. Không hạ điều kiện kiểm thử hoặc ghi đạt cho ca bị bỏ qua.

1. Bổ sung nút **Thử nhiều món** ở chế độ thực hành. Phát các ca 01, 02, 04, 05, 06, 13, 14, 17 với khách giả và ID tách biệt để người dùng thử từng ca độc lập. Có thêm tình huống lặp riêng. Không tạo sẵn đơn khi phát tin.
2. Cập nhật README, docs/KIEM_THU_ORDER_01.md và nhật ký docs/ROADMAP_Shop_Tre_Em.md. Ghi kết quả trước và sau, tệp đã sửa, số test đạt, lỗi, bỏ qua và phần chưa kiểm chứng. Nếu ORDER-02 đã bắt đầu, không lùi trạng thái của mốc đó.
3. Bàn giao URL thực hành đang chạy, hướng dẫn ngắn để thử đủ món, thiếu size và ba món xen kẽ. Chụp minh họa bằng dữ liệu giả nếu có thể. Xác định tiến trình nào đã nạp mã mới. Không tuyên bố đã thử LIVE thật nếu chỉ phát tin giả.
4. Dừng tại FIX-03. Không tự chuyển sang giai đoạn khác.
