# Kiểm thử ORDER-01 · 22/12/2026

## Có lỗi trùng ở đâu?

**Không đủ dữ liệu để kết luận về hai dòng trong ảnh**. Dòng 3 và 5 hiển thị cùng giây, thiếu mã sự kiện để đối chiếu. Nhật ký khởi động cũ không chứa ID tương ứng. Giờ trên web là lúc server nhận tin. Không thể dùng nội dung, người gửi và giây hiển thị để khẳng định một tin bị vẽ hai lần.

**Lỗi tái hiện được nằm ở kiểm tra phòng.** Ở mốc `6d64596`, `deliver` trong [lib/session.js](../lib/session.js) chỉ bù phòng bị thiếu. Trên kết nối 101, gói tự khai 202 tạo ra khóa khác và lọt qua. [public/app.js](../public/app.js) kiểm tra mã lần kết nối, chưa chặn phòng không nhất quán. Lỗi có thể làm xuất hiện một dòng thừa. Chưa có căn cứ gán lỗi đó cho ảnh.

Đã viết kiểm thử trước khi sửa. Server kiểm tra cả hàng đợi và tin mới trước khi lọc ID, phát Socket.IO hoặc cho đăng ký nguồn chốt. Client kiểm tra lại trước khi tăng tổng hay thêm dòng. Phòng tạm từ tin đầu khi connector chưa trả room chỉ có giá trị xem. Mã nguồn tin 64 bit được giữ dạng chuỗi. [lib/chat.js](../lib/chat.js) lấy `common.msgId` và `common.roomId` theo gói 2.6.0 đã cài. [public/channel.js](../public/channel.js) ghi nhớ 2.048 khóa theo nguồn, kênh, phòng và ID. Không dùng mã tham chiếu ngắn hay nội dung để xóa tin.

### Đối chiếu trước và sau

Bộ 25 test gốc đã qua trước khi sửa. Bảng dùng [nguồn giả](../tests/fixture.js), server, Socket.IO và DOM Chrome trong [browser.test.js](../tests/browser.test.js). Mỗi lượt có 7 CHAT. Cột cuối đếm tin thiếu ID đáng tin cậy.

| Biến thể | Dòng trước | Dòng sau | Thiếu ID |
|---|---:|---:|---:|
| Cặp cùng ID, cùng phòng | 6 | 6 | 0 |
| Hai ID chuỗi khác nhau | 7 | 7 | 0 |
| Cả hai thiếu ID | 7 | 7 | 2 |
| Chỉ tin sau thiếu ID | 7 | 7 | 1 |
| Hai số đã mất độ chính xác | 7 | 7 | 2 |
| Tin sau cùng ID, khai 202 trên kết nối 101 | 7 | **6** | 0 |
| Bộ bắt buộc ở mục 2.3 | 6 | 6 | 2 |
| Thay ID lượt 3 bằng ID mới | 7 | 7 | 2 |

Trong bộ bắt buộc, server nhận 7, bỏ 1 bản phát lại, ghi nhận 2 tin thiếu ID, chấp nhận và phát 6. Tab nhận 6 và vẽ 6. [session.test.js](../tests/session.test.js) còn kiểm tra ID mới sai phòng, gói đến sớm, phòng tạm và nối lại 5 lần. Listener của adapter cũ về 0, adapter mới còn đúng 1 listener CHAT. `processInitialData: false` được giữ. Không tái hiện một sự kiện hợp lệ bị vẽ hai lần trong các ca này.

Lần sau, bật **Chẩn đoán → Theo dõi cục bộ** trước khi quan sát. Xem mã tham chiếu, phòng rút gọn, trạng thái ID nguồn, mili giây và lớp chặn. Chỉ giữ 16 dấu vết gần nhất trong RAM. Một tab nhận nhiều hơn số server phát thì kiểm tra Socket.IO và listener. Nếu tab nhận một lần và thêm nhiều dòng thì kiểm tra [public/feed.js](../public/feed.js). Số dòng hiện có còn phụ thuộc bộ lọc và giới hạn 500. Hai tab cùng nhận một sự kiện là bình thường. Tin yếu được giữ, cần xác minh tay vì hai luồng độc lập hoặc hai lần kết nối chưa chắc phân biệt được bản phát lại.

## Kiểm thử tự động

Windows, Node.js 24.24.0 riêng trong `.runtime`, npm 11.21.3, `tiktok-live-connector` 2.6.0 theo lockfile và gói cài thực tế. Bảng phân biệt hai lần chạy. Bảy bài kiểm tra dữ liệu được thực hiện với cả hai bộ máy SQL.

| Lệnh và nhóm | Đạt | Lỗi | Bỏ qua |
|---|---:|---:|---:|
| `npm test` · chuẩn hóa, phiên LIVE, server | 24 | 0 | 0 |
| `npm test` · Chrome, gồm 375 px và laptop | 12 | 0 | 0 |
| `npm test` · quy tắc A–D, quyền ghi và cấu hình PG | 11 | 0 | 0 |
| `npm test` · giao dịch SQL độc lập với PGlite trong RAM | 7 | 0 | 0 |
| **Tổng `npm test`** | **54** | **0** | **0** |
| `npm run test:pg` · giao dịch PostgreSQL 17.9 | 7 | 0 | 0 |
| `npm run test:pg` · hai socket và hai tab Chrome với PostgreSQL | 2 | 0 | 0 |
| **Tổng `npm run test:pg`** | **9** | **0** | **0** |

### Tiêu chí và bằng chứng

| Mục trong [prompt](Prompt_TikTok_ORDER_01.md) | Kết quả |
|---|---|
| 01–03 | Kiểm tra 8 biến thể, bỏ tin muộn kênh A, nhận lại cùng ID ở phòng B, ngắt và kết nối lại không nhân listener. |
| 04–07 | [Quy tắc](../tests/rules.test.js) và Chrome thử mã, tên không dấu, biến thể, giá LIVE, số trần, 12kg, hỏi, đổi, hủy, giá sau size và bí danh trùng. Khi chưa chọn đủ, chưa ghi. Cùng tên khác ID hoặc khác phòng có đơn riêng. |
| 08–10 | [Hai socket, hai tab](../tests/integration.pg.js) với cùng kênh giả. Hai khóa khác nhau chốt cùng tin chỉ tạo một nguồn. Gửi lại cùng khóa được trả kết quả cũ. Hai tab chốt hai tin khác nhau của cùng khách, tải lại vẫn một đơn, hai dòng, ba món, 165.000đ. Giảm số lượng bộ còn một được 100.000đ. Có lựa chọn mua thêm hoặc bỏ qua. |
| 11–12 | [Giao dịch](../tests/store.test.js) bị ngắt trước commit không để lại đơn dở. Thử lại có đủ hai dòng, bỏ hết loại khỏi tổng, khôi phục không nhân đôi. Dừng server và đóng pool thử rồi tạo lại, đổi giá danh mục, giá đã chốt, mã khách và lịch sử vẫn giữ nguyên. |
| 13–15 | [Phân quyền](../tests/gateway.test.js) chặn xem thử, sai kênh, chủ kênh, phòng và token cũ. Lỗi DB được mô phỏng ở lớp lưu, không dừng dịch vụ dùng chung. Chrome giữ nguyên phiếu và mã yêu cầu khi thử lại. Thử chốt tay trên 375 px, sửa, lọc, bỏ và khôi phục. 1.000 tin khi xem, 1.008 khi soạn, tối đa 500 dòng và giữ được nguồn đang soạn. |
| 16–17 | `db:setup` tạo hai DB và ba schema. Chạy lại `db:setup -- --test --practice` sau khi ghi test. `db:check` xác nhận PostgreSQL 17.9, role `shop_app`, migration 001. DB thử vẫn có 9 đơn, 12 nguồn và 14 dòng ngay sau lần chạy lại đầu tiên, chỉ một bản ghi migration. Thực hành và DB bán hàng khi đó đều không có đơn. Hai lệnh thực hành và test PG đều dừng khi thiếu hoặc trùng đích thử. |

Chế độ thực hành dùng `da_banhang_test.shop_practice`. Test PostgreSQL chỉ ghi vào `da_banhang_test.shop_tests` với kênh giả riêng cho từng lượt. DB bán hàng `da_banhang.shop_live` không nạp mẫu. Không thay đổi dịch vụ hoặc cấu hình mạng PostgreSQL.

## Kiểm chứng ngoài bộ test

Trên tab mới kết nối TikTok thật ở **Xem thử** lúc 11:46 giờ Việt Nam, quan sát được 14 CHAT đầu vào, 14 chấp nhận, 14 phát, 14 nhận ở tab và 14 dòng. Tại thời điểm đọc có 0 tin thiếu ID, 0 sai phòng, 0 bản phát lại bị loại. Không gửi bình luận, không ghi đơn từ phòng thật. Đây là đối chiếu các bước trong ứng dụng. Chưa đối chiếu từng tin với màn hình gốc TikTok, chưa đo độ trễ hoặc tỷ lệ thiếu, trùng dài hạn.

Đã mở [thực hành phòng 101](http://127.0.0.1:3001/?phien=101), phát 7 tin và xác minh còn 6 dòng với 0 đơn. Kiểm tra sau khi nhận LIVE thật cho thấy schema bán hàng vẫn có 0 khách, 0 nguồn đã chốt, 0 đơn và 0 SKU. Schema thực hành có 3 SKU giả. Làm theo [hướng dẫn thử nhanh](../README.md) để chốt. Điểm dừng là ORDER-01.

## ORDER-01 FIX-01

Ngày 22/12/2026. Đã đối chiếu [prompt](Prompt_TikTok_ORDER_01_FIX_01.md), [ảnh mô phỏng](ORDER_01_chot_nham.png) và [bộ 12 ca](../tests/order01-fix01.test.js) với tệp ZIP. Cả ba tệp giữ nguyên nội dung. Mốc so sánh là commit `01c9a1f`.

| Nhóm kiểm tra bổ sung | Trước | Sau | Phạm vi |
|---|---:|---:|---|
| A · Ý định, biến thể và kiểm tra ở server | 2/9 | 9/9 | Sáu câu cần xem lại, hai câu đủ điều kiện chốt nhanh, một yêu cầu phủ định gửi thẳng tới server |
| B · Cùng nguồn | 1/2 | 2/2 | Hai yêu cầu như nhau chỉ ghi một lần, khác size báo `SOURCE_CONFLICT` |
| C · Đổi SKU | 0/1 | 1/1 | Chặn đổi mã của dòng đã phát sinh để giữ cảnh báo mua thêm |
| Tổng | 3/12 | 12/12 | Bộ này nằm trong `npm test` |

### Kết quả chạy lại trên máy Windows

| Lệnh | Đạt | Lỗi | Bỏ qua |
|---|---:|---:|---:|
| `node --test tests/order01-fix01.test.js` | 12 | 0 | 0 |
| `npm.cmd test` | 79 | 0 | 0 |
| `npm.cmd run test:pg` | 17 | 0 | 0 |

`npm.cmd run db:check -- --test` xác nhận PostgreSQL 17.9, `localhost:5432`, `da_banhang_test.shop_tests`, role ứng dụng `shop_app` và migration 001. Bộ PostgreSQL gồm 12 ca lớp lưu và 5 ca tích hợp với Socket.IO hoặc Chrome. Không cộng các bộ trùng phạm vi. Không chạy fixture tự động trên schema bán hàng hoặc thực hành.

### Bằng chứng bổ sung

- [Quy tắc](../public/rules.js) và [phiếu](../public/orders.js) giữ riêng ý định và gợi ý sản phẩm. Câu hỏi, từ chối, đổi, hủy và “hoặc” cần thao tác tay riêng. Hai size được đề xuất thành hai dòng. Sau xác nhận, một nguồn có hai dòng, tổng 130.000đ. Đã thử màu, viết tắt, câu không dấu, số lượng riêng và “mỗi loại”.
- [Hai tab Chrome](../tests/fix-browser.test.js) trước sửa tự thay phiếu B khi A chốt. Sau sửa, B giữ size 100 và thấy size 90 đã lưu. **Tải lại đơn gốc** mở kết quả đã ghi. Với cùng lựa chọn thì không báo xung đột. [Phần lưu](../lib/orders/store.js) so khách, SKU hoặc tên tạm, số lượng và đơn giá của lần chốt đầu. Thay thứ tự khóa JSON hoặc thử lại sau mất phản hồi không tăng tổng. Ca cũ gửi lại thiếu một món sau khi bỏ dòng nay phải báo xung đột. Gửi lại đủ nhóm vẫn trả kết quả trùng và không tự khôi phục.
- [Bảo vệ SKU](../tests/store.test.js) kiểm tra cả dòng đã bỏ và phòng khác cùng kênh. Tên và giá danh mục vẫn sửa được khi giữ mã. Dòng cũ giữ giá lúc chốt. Chưa xác nhận mua thêm thì còn 35.000đ, xác nhận mới lên 70.000đ. Hai tab đổi sang cùng một mã chỉ có một lần thành công.
- [Danh sách phiên](../lib/orders/archive.js) và [giao diện chỉ đọc](../public/archive.js) khắc phục trường hợp F5 không tìm lại được đơn. Trên 375 px, chốt ba món, nhận `STREAM_END`, tải lại và mở đúng hai dòng tổng 165.000đ. Mở phiên mới được 0đ. Server chặn ghi sau kết thúc kể cả khi tạo lại lớp lưu. [Kiểm tra quyền](../tests/gateway.test.js) từ chối tự chỉ định kênh khác và yêu cầu từ tab đang xem thử. Phiên thực hành có dữ liệu riêng.
- Đã kiểm tra hai tab thực hành cùng chuyển sang chỉ đọc sau **Kết thúc** và F5. Người dùng có thể làm lại theo [README](../README.md). Mốc giờ theo `Asia/Ho_Chi_Minh`. Phiên từ bản cũ chưa ghi nhận tín hiệu kết thúc vẫn có thể đọc nếu đã có dòng đơn.

Đợt FIX-01 dùng nguồn TikTok giả, không lấy dữ liệu người xem thật. Chỉ khởi động lại web thực hành trên cổng 3001 theo lựa chọn của chủ shop. Tiến trình 3000 chưa nạp backend mới. Việc kết thúc và mở lại một LIVE bán hàng thực tế còn chờ kiểm chứng. Dừng ở ORDER-01.

## ORDER-01 FIX-02

Ngày 22/12/2026. Đối chiếu [báo cáo đi kèm](./KIEM_THU_ORDER_01_FIX_02.md), [bản vá](./ORDER_01_FIX_02.patch) và phần 0 của [prompt ORDER-02](./Prompt_TikTok_ORDER_02.md). Tệp prompt có sẵn khớp bản trong ZIP. HEAD lúc bắt đầu là `7e01420`.

- Trên bản sao riêng, chỉ áp dụng phần kiểm thử trước. Năm ca bổ sung đều thất bại. Xác nhận sai đề xuất cho câu hỏi giá ngắn, lời nhắn bỏ món và sai số lượng của size đầu. Không có bằng chứng rằng chỉ nhận tin đã tự tạo đơn.
- `git apply --check` thành công. Đã áp dụng patch lên quy tắc dùng chung và bốn tệp kiểm thử rồi kiểm tra diff. Bổ sung xử lý một size có hai số lượng trái nhau để trống ô thay vì mặc định 1, đồng thời chặn cách viết “bo nha” ngay sau cụm size.
- Bài hai tab giữ cả hai yêu cầu ở lớp lưu trong test, kiểm tra hai ID khác nhau, cùng nguồn, đúng một lần lưu và một phản hồi trùng. Giữ kiểm tra giao diện, sửa đơn và F5.

| Bài thử trước khi mở ORDER-02 | Kết quả |
|---|---|
| Năm ca mới | Từ 0/5 lên 5/5. Đúng hai dòng 2 và 3, tổng 325.000đ, cùng nguồn |
| `node --test tests/order01-fix01.test.js` | 12/12, đã nằm trong bộ chung |
| `npm.cmd test` | 84/84, 0 bỏ qua |
| `npm.cmd run db:check -- --test` | PostgreSQL 17.9, `shop_tests`, 001 tại mốc này |
| `npm.cmd run test:pg` | 19/19, 0 bỏ qua |
| `node --test --test-name-pattern="chẩn đoán mặc định" tests/browser.test.js` | 3 lượt riêng liên tiếp, mỗi lượt chạy 1 ca và đạt, không bỏ qua |

Các ca cũ về sai Room ID, khóa SKU, xung đột hai tab, mất ACK, phiên 165.000đ sau F5 và chế độ chỉ đọc vẫn đạt trong [bộ cuối ORDER-02](./KIEM_THU_ORDER_02.md). Ngôn ngữ tự do vẫn cần người bán kiểm tra. Chưa kiểm chứng với LIVE thật trong lượt này.

## ORDER-01 FIX-03

Ngày 22/12/2026. Áp dụng [yêu cầu FIX-03](./Prompt_TikTok_ORDER_01_FIX_03.md) trên bản làm việc có FIX-02 và ORDER-02, HEAD `7e01420`. Node 24.24.0, Chrome, nguồn CHAT giả, PostgreSQL 17.9 local. Trước khi sửa, phát 14 mẫu A–D trên một phiên thực hành độc lập. Tin Mẹ Na `A01 hồng 90 + N01` có nhãn thiếu và hai ô SKU đều nhận giá trị `?`. Bài tái hiện thất bại trước khi sửa. Sau sửa, đọc trực tiếp hai ô được `A01-H-90` và `N01`, tổng trên nhãn 100.000đ. Mở phiếu vẫn 0đ. Một lần bấm tạo đúng một nháp, một nguồn, hai dòng.

### Kết quả theo bộ nghiệm thu

| Ca | Đã đối chiếu |
|---|---|
| 01–03 | Đúng mã và thứ tự, 100.000đ hoặc 235.000đ. Đảo thứ tự giữ 3 nón và 2 bộ. Khách có nháp nhận nhãn tiền tăng thêm khi các SKU đều mới. |
| 04–05 | Chỉ hiện size 90, 100. Chọn 100 cho ca 04 được 100.000đ. Chọn 90 cho ca 05 giữ 2 và 3, tổng 235.000đ. Không có ô nhập giá hoặc số lượng đang hiện. |
| 06–08 | Nón ở giữa hai bộ và nón sau hai size đều đủ 3 dòng, 165.000đ. Cụm 2 bộ 90, 3 bộ 100 và 1 nón đúng 360.000đ. Kiểm thêm “mỗi size 2 bộ”. |
| 09–12 | Khớp Unicode, không dấu, nhiều khoảng trắng, bí danh, tên có từ nối, cả SKU, mã liền kề, dấu cộng, phẩy, chấm phẩy và xuống dòng. |
| 13–16 | Mã lạ còn nguyên, giữ số lượng 2 và chỉ tính nón 35.000đ. Hàng tạm phải có tên và giá. Nón 40k cần đối chiếu. Giá LIVE 30.000đ cho tổng 95.000đ. Đổi giá khi đang mở chỉ đánh dấu dòng nón. Số 90 mơ hồ phải phân biệt giá và size. |
| 17–18 | “Hoặc”, “hay”, gạch chéo không nhân đôi. Hỏi, bỏ, đổi, hủy phải xem yêu cầu. Chốt tay giữ các phần nhận ra, không tự ghi. |
| 19–21 | Lặp trong câu và lặp trong nháp xác nhận theo dòng. Bỏ qua hoặc mua thêm nón được 100.000đ hoặc 135.000đ. Size 90 hai màu chỉ hỏi màu. Chặn ép mã A010, màu xanh, bí danh trùng hoặc SKU ngừng bán về biến thể đầu. |
| 22–23 | Chặn số lượng 0, 1000, chỉ dẫn trái nhau và trên 20 dòng. Thiếu ID tin hoặc ID khách vẫn điền cả nhóm, không cho chốt nhanh. Đã thử xác minh khách tạm và sửa số lượng trên Chrome. |
| 24 | Giữ chốt một món, quy tắc giá, câu hỏi, từ chối và phiếu hai size có số lượng riêng 2, 3, đúng 325.000đ. |

### Bằng chứng tích hợp

- Chrome 1366 × 812 và 375 × 812 kiểm tra các ca 01, 05, 06, 13. Đọc từng SKU, số lượng và giá trước khi sửa, kiểm tra ô size có tiêu điểm và nằm trên thanh nút. Bài tích hợp dùng mã riêng `A-90`, `A-100` có cùng thuộc tính và giá với mẫu thực hành. Bài Mẹ Na dùng đúng mã gốc. Tạo 1.000 tin tiếp theo, còn 500 dòng trên màn hình. Dòng hàng tạm và tin đã ghim vẫn lưu được. Sau kết thúc, F5, đối chiếu 4 nguồn, 9 dòng, 555.000đ, gồm nơ tạm 2 × 10.000đ.
- Ca 02 có hai tab gửi cùng lúc, hai khóa khác nhau, một nguồn, hai dòng, 235.000đ. Thử làm mất phản hồi sau khi giao dịch đã ghi, gửi lại cùng khóa và cả hai SKU. Đảo thứ tự khóa JSON không đổi kết quả. Ca 05 hai tab chọn 90 và 100, chỉ một nhóm được lưu, tab kia còn lựa chọn và báo xung đột.
- Từ chối chốt thiếu, thừa, đảo SKU, sai giá, số lượng hoặc phòng. Phiếu bổ sung không được bỏ dòng ngầm, dùng xác nhận mua thêm chung hay khai cách hiểu số trần để bỏ đối chiếu giá. Chủ động bỏ dòng đầu, thay SKU và thêm dòng được ghi lịch sử. Lỗi tại dòng giữa nhóm ba dòng giữ nguyên ảnh chụp đơn, sự kiện, dòng và lịch sử.
- Đã sửa thêm thứ tự size 90 trước 100, nhận cụm lạ ở cả hai đầu câu, giữ phần chắc của nhóm có màu không khớp và chặn chốt nhanh nếu còn lời nhắn chưa rõ. Các bài cũ về token, kênh xem thử, sai Room ID, kết thúc, khởi động lại, khóa đơn xác nhận và hủy, cọc, hoàn và in vẫn chạy.

| Lệnh ở thư mục dự án | Kết quả cuối |
|---|---|
| `npm.cmd test` | 114/114, gồm 17 bài FIX-03. 0 lỗi, 0 hủy, 0 bỏ qua |
| `npm.cmd run db:check -- --test` | PostgreSQL 17.9, `da_banhang_test.shop_tests`, migration 002 |
| `npm.cmd run test:pg` | 50/50, gồm 40 bài dùng PostgreSQL và 10 bài quy tắc hoặc mô phỏng. 0 lỗi, 0 hủy, 0 bỏ qua |
| `git diff --check` | Mã thoát 0. Git có cảnh báo chuyển LF sang CRLF trên Windows |

Hai bộ có bài trùng nhau. Không cộng hai con số để tính số ca độc lập. Ảnh dữ liệu giả tại máy trong `test-results/fix03-thuc-hanh.png` và các ảnh `fix03-{du,size,ba-mon,ma-la}-{1366,375}.png`. Tạo lại bằng `$env:LIVE_TEST_SCREENSHOTS = '1'` rồi chạy `npm.cmd test`.

### Mã và phạm vi bàn giao

- Nhận diện dùng chung trong `public/groups.js`. Máy chủ `lib/server.js` ưu tiên `client/orders.js`, `client/group-editor.js`, `client/groups.css` để các tiến trình cũ tiếp tục phục vụ tài nguyên cũ. Kiểm tra nguồn và giao dịch trong `lib/orders/store.js`. Bộ mẫu riêng trong `lib/orders/practice.js`.
- Kiểm thử trong `tests/group.test.js`, `tests/rules.test.js`, `tests/store.test.js`, `tests/browser.test.js`, `tests/fix-browser.test.js` và `scripts/test-postgres.js`. Xem [hướng dẫn dùng thử](../README.md#thử-chốt-nhiều-món-trong-một-bình-luận) và [nhật ký](./ROADMAP_Shop_Tre_Em.md).
- Bản sao `.runtime/fix03-work` chạy riêng tại [127.0.0.1:3003](http://127.0.0.1:3003/), PID 7552 lúc bàn giao, dùng `shop_practice`. 3000, 3001 và 3002 vẫn là bản trước. Các số PID có thể đổi khi khởi động lại. Không đổi schema, không nạp dữ liệu thử vào `shop_live`. Chưa kiểm tra TikTok LIVE thật, thiết bị di động vật lý và máy in thật trong lượt này. Phạm vi dừng tại FIX-03.
