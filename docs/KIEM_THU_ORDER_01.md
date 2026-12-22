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
