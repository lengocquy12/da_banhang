# ORDER-02 · Xác nhận, cọc, hoàn và phiếu soạn hàng

Kết quả dưới đây thuộc mốc ORDER-02 ban đầu. Xem thêm [báo cáo FIX-04](./KIEM_THU_ORDER_FIX_04.md) về chống trùng cọc, thêm nhóm sau xác nhận và nâng cấp 003 trên database thử.

**Ngày 22/12/2026 · Chờ kiểm chứng thực tế**

Đã thực hiện theo [prompt ORDER-02](./Prompt_TikTok_ORDER_02.md). Đã qua [điều kiện kỹ thuật FIX-02](./KIEM_THU_ORDER_01.md#order-01-fix-02) trước khi thêm nghiệp vụ mới. [Thực hành trên máy shop](http://127.0.0.1:3002/) và [cách thử, nâng cấp và phục hồi](../README.md).

## Kết quả cuối trên Windows

Node 24.24.0, Chrome chạy bằng Playwright, PostgreSQL 17.9 local, tài khoản ứng dụng thường. Nguồn TikTok và giao dịch đều mô phỏng.

| Kiểm tra | Kết quả |
|---|---|
| `npm.cmd run db:setup -- --test --practice` | Hai lần liên tiếp thành công, sau đó đã lặp lại với sổ giao dịch thử có dữ liệu |
| `npm.cmd run db:check -- --test --practice` | Cả hai schema đạt 002, đúng vai trò, bảng, cột, khóa và quyền cần kiểm tra |
| `npm.cmd test` | 97/97, 0 lỗi, 0 bỏ qua. Có 20 bài chạy Chrome |
| `npm.cmd run test:pg` | 36/36, 0 lỗi, 0 bỏ qua. 31 bài dùng PG thật, 4 bài kiểm tra quyền Socket.IO bằng lớp lưu mô phỏng và 1 bài thực hành Chrome dùng PGlite |
| `git diff --check` | Mã thoát 0 |

Hai lệnh kiểm thử có ca trùng nhau. Trong `test:pg` có 8 bài Chrome, trong đó 7 bài dùng PostgreSQL thật. Dữ liệu tự động trên PostgreSQL chỉ ở `da_banhang_test.shop_tests`. Bộ kiểm thử tạo kênh giả riêng, giữ các lần thử trước. Không tính 12 bài FIX-01 thêm lần nữa.

## Đối chiếu 15 tiêu chí

| Ca | Bằng chứng từ kiểm thử |
|---|---|
| 01 | Phiên giả mới, 2 × 65.000đ và 1 × 110.000đ, một khách, hai dòng, ba món. Sau kết thúc và F5, lịch sử vẫn có hai dòng. Chỉ mở xem chưa tạo đơn quản lý. |
| 02 | Lưu dở liên hệ, kiểm tra thiếu địa chỉ, chặn hàng tạm. Gắn SKU, giữ đơn giá đã chọn, sau đó xác nhận. Điện thoại dạng chuỗi giữ số 0. |
| 03 | Nháp có thêm món làm lệnh xác nhận cũ bị từ chối. Cập nhật đủ dòng rồi gửi hai lệnh xác nhận song song, chỉ một lệnh thành công. Chặn cả sáu đường ghi cũ. Trên Chrome, thêm món từ bình luận mới đúng khách tăng 35.000đ lên 70.000đ, nháp gốc vẫn 35.000đ. |
| 04 | Cọc 50.000đ, F5 và mở lại server vẫn còn thu 190.000đ. Một tiến trình Node riêng kết nối lại PG đọc đúng một khoản và cùng số dư. Đối chiếu danh sách, chi tiết, phiếu và tổng phiên. |
| 05 | Thử lại cùng ID sau mất phản hồi, đổi nội dung cùng ID, khác chữ hoa và khoảng trắng của mã giao dịch. Hai đơn ở hai phiên cùng shop gửi cùng mã đồng thời chỉ ghi một khoản. |
| 06 | Khoản thứ hai có mã khác, cùng giá trị 50.000đ. Còn 140.000đ rồi 0đ khi thu đủ. Trạng thái soạn vẫn chờ cho đến khi người dùng chuyển bước. |
| 07 | Đổi size, giảm số lượng, thay giá có lý do và bỏ dòng. Chặn bỏ dòng cuối. Trên web giảm một bộ thấy chênh lệch −65.000đ. Phiếu cũ vẫn giữ giá trị trước chỉnh. |
| 08 | Hủy đơn đã cọc chỉ khi có lý do và xác nhận. Giữ tiền hàng gốc 240.000đ, ròng 50.000đ, còn thu 0đ, cần hoàn 50.000đ. Chưa có khoản hoàn. |
| 09 | Hoàn 20.000đ rồi 30.000đ theo khoản gốc, số cần hoàn về 0đ. Gửi lại an toàn, chặn hoàn quá hạn mức và quá số còn lại của khoản gốc. |
| 10 | Đã nhận 200.000đ, giảm tổng còn 175.000đ. Cần hoàn 25.000đ, chưa chi. Đồng thời khách khác còn thu 240.000đ. Tổng phiên giữ hai cột độc lập. |
| 11 | Hai lệnh đồng thời không vượt hạn mức. Chặn âm, 0, lẻ, tràn số, sai thời gian, thiếu xác nhận. Gây lỗi ngay sau INSERT tiền và đọc lại phiên bản, lịch sử, số dư. SQL chặn giá trị không hợp lệ, sửa nháp đã khóa và quyền sửa/xóa sổ. |
| 12 | Mở phiếu, mô phỏng hai yêu cầu in không hoàn tất, kiểm tra lại DB. Chuyển phiên bản sau chỉnh, cảnh báo bản cũ. Từ chối in đơn hủy. Dữ liệu giao nhận chỉ xuất hiện khi chọn in kèm. |
| 13 | Thử kênh khác, phòng lạ, quyền cũ, quyền bán thay cho quyền quản lý, yêu cầu thực hành ở server bán và phản hồi về muộn. Đổi sang xem thử sẽ xóa phiếu. Không tạo phòng lạ. Kiểm tra dữ liệu riêng không xuất hiện trong lịch sử chung và danh sách chỉ hiện phần cuối điện thoại. |
| 14 | PGlite cài mới. Trên kết nối PG thử, tạo bảng tạm từ 001, đặt nháp mẫu, chạy 002 và gây lỗi trước commit, rollback tới savepoint rồi nâng và chạy lại. So sánh thêm trên hai schema dự án trong DB thử. |
| 15 | Chrome 375 px và 1366 px, kiểm tra chiều ngang, tìm và lọc, hai tab giữ nội dung chưa lưu, mất mạng và kết nối lại. Lỗi DB không làm mất phiếu, không trả nội dung lỗi nội bộ. In PDF và đọc lại nội dung tiếng Việt. |

Các tệp kiểm tra chính gồm [nghiệp vụ](../tests/managed.test.js), [Chrome](../tests/management-browser.test.js), [quyền kết nối](../tests/gateway.test.js), [nâng cấp](../tests/upgrade.test.js) và [tích hợp PG](../tests/integration.pg.js). Bản PDF mẫu trong `test-results/` gồm `slip-practice.pdf`, `slip-80.pdf`, `slip-A4.pdf`. Đã đọc lại từng tệp, đều một trang, khổ 80 × 190 mm hoặc 210 × 297 mm. Đều hiện đúng 240.000đ, 50.000đ và 190.000đ, không in menu, thông tin tài khoản hoặc liên hệ mặc định. Thư mục kết quả được Git bỏ qua.

## Bảo toàn dữ liệu

- Trước và ngay sau nâng từ 001, `shop_tests` giữ 84 nháp, 134 dòng, 223 SKU, 413 mục lịch sử và 8.464.000đ. `shop_practice` khi đó có 3 SKU, chưa có nháp. Không tự tạo đơn quản lý hoặc cọc từ dữ liệu cũ.
- Một lần đối chiếu khác sau các lượt thử, trước và sau hai lần setup, `shop_tests` giữ 125 nháp, 209 dòng, 333 SKU, 608 mục lịch sử, tổng nháp 15.733.000đ. Cả 22 đơn quản lý, 92 thao tác và 25 khoản tiền với ròng 1.390.000đ được giữ nguyên. Tại lần đối chiếu này, 3 nháp thực hành, 3 dòng, 3 SKU, 7 mục lịch sử và tổng 165.000đ cũng giữ nguyên. Đây là các mốc so sánh theo từng lần, số liệu có thể tăng khi có lượt thử mới.
- [Migration 002](../migrations/002_managed.sql) bổ sung dữ liệu quản lý và khóa đường ghi nháp sau xác nhận hoặc hủy. [001](../migrations/001_drafts.sql) giữ nguyên. [Danh sách migration và quyền](../lib/orders/migrations.js) dùng chung cho thiết lập, kiểm tra và kiểm thử. Không sao chép dữ liệu bán thật.
- Tài khoản quản trị chỉ dùng cho setup. Dịch vụ PostgreSQL, .env và schema bán `shop_live` được giữ nguyên. Trước khi nạp bản bán cần thực hiện [quy trình nâng cấp và phục hồi](../README.md#nâng-từ-001-lên-002-an-toàn) sau khi hết LIVE.

## Phạm vi bàn giao

Bản sao chạy thực hành trên 127.0.0.1 cổng 3002 dùng `shop_practice`. Tiến trình web cũ ở cổng 3000 và 3001 không được khởi động lại. Chỉ dùng cổng 3002 để kiểm tra ORDER-02 trong lần bàn giao này.

Chưa xác thực riêng từng nhân viên trên máy dùng chung. Chưa có bút toán sửa sai sổ riêng, không dùng hoàn thực tế để sửa sai. Kiểm thử không kết nối ngân hàng, không chuyển tiền, không xác nhận máy in vật lý. **Chờ kiểm chứng thực tế** với LIVE của shop và máy in thật. Chưa chuyển sang mốc sau ORDER-02.
