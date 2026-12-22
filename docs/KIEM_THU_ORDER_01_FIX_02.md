# ORDER-01 · Kiểm tra bản push và bản sửa đề xuất

Ngày 22/12/2026 · [lengocquy12/da_banhang · 7e01420](https://github.com/lengocquy12/da_banhang/commit/7e014203748cdf011e74cb2e31db09112e7890af)

**Kết luận** — 12 ca FIX-01 cũ đều đạt. Khi thử thêm câu khách hay viết, vẫn có thể bấm nhầm một đơn 35.000đ hoặc lưu thiếu 65.000đ. Nên áp dụng bản sửa và chạy lại trên máy shop trước khi triển khai xác nhận đơn và cọc.

## Đã kiểm chứng trên bản push

- 12 ca gốc trong ZIP FIX-01 trùng từng byte với tệp trong GitHub. Bộ này tăng từ 3/12 ở 01c9a1f lên 12/12 ở 7e01420.
- Câu hỏi, từ chối và hai size trong bộ cũ đều qua. Hai tab chọn khác size giữ được lựa chọn và báo xung đột. Cùng nội dung gửi lại chỉ tính một lần. SKU đã dùng được bảo vệ cả khi bỏ dòng. Đổi giá giữ số tiền cũ.
- Với màn hình 375 px, sau STREAM_END và F5, mở lại đúng ba món tổng 165.000đ ở chế độ chỉ đọc. Phiên mới về 0đ.
- Đã tạo cụm PostgreSQL 17.9 riêng trên loopback, chạy setup hai lần, kiểm tra migration 001 ở ba schema. Chỉ dùng shop_tests cho giao dịch kiểm thử tích hợp. Nguồn TikTok mô phỏng, trình duyệt Chromium, Node.js 24.24.0. Chưa kiểm chứng trên máy Windows của shop, phiên LIVE thật hoặc thiết bị in.

## Ca mới và nguyên nhân

Dùng hai biến thể A01 hồng 90 và 100 giá 65.000đ mỗi bộ, N01 giá 35.000đ. Trong mỗi lần thử dùng khách giả riêng. Kiểm tra cả phiếu web lẫn dữ liệu đọc lại từ PostgreSQL.

| Bình luận | Bản 7e01420 | Mục tiêu đã kiểm tra trên bản sửa |
|---|---|---|
| N01 giá ạ | Có nút chốt nhanh. Bấm sẽ lưu 35.000đ | Chỉ xử lý yêu cầu, chưa thêm hàng |
| N01 bỏ giúp chị | Có nút chốt nhanh. Bấm sẽ lưu 35.000đ | Chờ xác minh, giữ nguyên đơn cũ |
| A01 hồng 90 giá shop | Có nút chốt nhanh. Bấm sẽ lưu 65.000đ | Chờ nhân viên kiểm tra |
| A01 hồng size 90 2 bộ, size 100 3 bộ | Phiếu điền 1 và 3. Lưu ra 260.000đ | Điền 2 và 3, một nguồn, tổng 325.000đ |
| A01 hồng size 90 x2, size 100 x3 | Đúng 2 và 3 | Giữ kết quả |

Nhận bình luận chưa tự tạo đơn. Lỗi xuất hiện ở đề xuất và khi nhân viên lưu theo đề xuất.

1. Trong [public/rules.js](https://github.com/lengocquy12/da_banhang/blob/7e014203748cdf011e74cb2e31db09112e7890af/public/rules.js#L17-L40), intentOf bỏ lọt câu hỏi ngắn. clearPurchase loại cả “giá” và “bo” sau khi bỏ dấu nên “bỏ” và “bộ” có thể bị hiểu như nhau. Server dùng chung analyze. Bản sửa xét dấu trước, xác định câu hỏi giá thiếu con số và kiểm tra lại ở lớp lưu.
2. Trong [variantLines](https://github.com/lengocquy12/da_banhang/blob/7e014203748cdf011e74cb2e31db09112e7890af/public/rules.js#L70-L84), “2 bộ” phía sau size 90 bị chuyển đến size 100 rồi bị “3 bộ” ghi đè. Bản sửa giữ ranh giới cụm, xét thứ tự số lượng và biến thể. Khi một size bị gán hai lần, yêu cầu điền lại số lượng.
3. Trong [bài kiểm thử hai tab](https://github.com/lengocquy12/da_banhang/blob/7e014203748cdf011e74cb2e31db09112e7890af/tests/browser.test.js#L309-L316), tab nhanh có thể làm nút của tab kia biến mất trước khi click. Khi chạy riêng bản cũ, 1/4 lượt bị timeout. Đây là lỗi đồng bộ trong kiểm thử, chưa có bằng chứng lưu trùng. Bản sửa chỉ đợi trong test, cho cả hai yêu cầu thật đến lớp lưu trước khi giải phóng, kiểm tra hai ID yêu cầu, cùng nguồn và đúng một kết quả trùng. Không tăng timeout hoặc bỏ kiểm tra.

## Kết quả chạy

| Bộ kiểm tra | Bản push | Bản sao có patch |
|---|---:|---:|
| npm test | 78/79 lần đầu, 79/79 khi chạy lại | 84/84 |
| npm run test:pg | 17/17 | 19/19 |
| 5 ca bổ sung, chạy với cùng điều kiện mong đợi | 0/5 | 5/5 |
| Kiểm thử đồng thời hai tab chạy riêng | 3/4 lượt | 5/5 lượt |

Các bộ có phần giao nhau. Không cộng thành tổng số ca độc lập. Cả hai bộ sau sửa đều không bỏ qua test. Đây là kiểm tra các tình huống cụ thể, ngôn ngữ tự do vẫn cần người bán xác minh. Bản sửa chỉ thay đổi public/rules.js và bốn tệp test. Không có migration, mật khẩu, dữ liệu khách hay thay đổi đã đẩy lên GitHub.

## Bàn giao

Đưa cả tệp patch và prompt cho agent tại repo. Agent kiểm tra trước khi áp dụng, giữ lại thay đổi cục bộ và chạy thử theo phần 0 của prompt. Nếu không có patch, có thể dựng lại ca kiểm tra từ bảng trên. Không dừng tiến trình bán hàng giữa phiên. Theo nhật ký tại commit đã xem, lúc bàn giao FIX-01 chỉ tiến trình thực hành 3001 đã nạp mã mới. Kiểm tra lại trạng thái thật của 3000 trên máy shop.
