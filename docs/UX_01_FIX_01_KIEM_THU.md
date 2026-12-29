# UX-01 FIX-01 · Ghi tiền thực nhận và tiếp tục đơn hết hạn

**Tiem Sua Kid · 29/12/2026** · Nhánh `ux/UX-01` từ [8bc64aa](https://github.com/lengocquy12/da_banhang/commit/8bc64aa28eb38f8f1894585af62c37fa48879f06). [Yêu cầu](Prompt_Tiem_Sua_Kid_UX-01_FIX-01.md) · [Hướng dẫn một trang](UX_01_BAN_HANG_NHANH.pdf) · [Nhật ký](ROADMAP_Shop_Tre_Em.md#ux-01-fix-01)

Chủ shop xử lý hai ngoại lệ trong **Đơn hàng**. Luồng bán hằng ngày giữ nguyên. Khách vẫn chỉ thấy QR cho phần cọc còn thiếu và số dự kiến trả khi nhận. Hệ thống không tạo QR thu COD. Đơn web chờ đủ cọc và hết vướng đối chiếu mới in. Với LIVE, Zalo và nhập tay, **Xác nhận đơn** một lần vẫn là thao tác chốt và kích hoạt in khi đã bật.

Bản sửa được thử trên các máy chủ tạm của bộ kiểm thử. Phiên UX-01 đã mở ở cổng 3122 và 3123 không được khởi động lại để nạp bản sửa. Chưa gộp nhánh, đẩy mã hay triển khai bán.

## Cách kiểm tra trên bản thử có FIX-01

Chỉ dùng dữ liệu giả, hai món giá 120.000đ mỗi món và mức cọc 50.000đ. Chọn một đơn mới cho mỗi dòng dưới đây. Không chuyển tiền hoặc gửi tin.

1. **Khách chuyển cao hơn mức cọc**. Mở **Đã nhận chuyển khoản · Ghi tay**. Số gợi ý là 50.000đ. Nhập một lần 80.000đ kèm mã giao dịch thử, thời điểm nhận và kiểm tra tài khoản. Trước khi ghi, xem COD 160.000đ. Sau khi ghi phải có đúng một biên nhận. Nếu khách chuyển thêm 160.000đ bằng mã khác, mở **Khác → Ghi khoản khách chuyển thêm**. Xem trước COD 0đ. Sửa vận đơn cũ và so lại bill nếu đã in.
2. **Có báo có lệch**. Trong công cụ thử thanh toán, mô phỏng lệch tiền. Kiểm tra đơn dừng ở **Cần đối chiếu**. Chỉ lưu ghi chú vẫn chưa ghi tiền. Chủ shop kiểm tra chứng từ rồi chọn **Xác minh khoản chuyển thuộc đơn** để ghi hoặc nối biên nhận. Nếu giao dịch thuộc nơi khác, chọn **Khoản này không thuộc đơn**, xác minh và ghi lý do.
3. **Đơn web mới nhận 20.000đ rồi hết hạn**. Từ **Tổng quan → Cần đối chiếu**, kiểm tra còn giữ hai món, thiếu 30.000đ. Khách không còn thấy mã. Tại **Tiếp tục đơn**, nhập đúng giờ tiền về và lý do. Tiền về muộn cần đồng ý riêng. Nếu chưa nhận, chỉ chọn **Giữ hàng thêm** sau khi kiểm hàng, sao kê và mã cũ. Nếu hủy, kiểm tra nghĩa vụ hoàn 20.000đ và chỉ ghi hoàn khi có chứng từ trả thực tế.

| Màn hình đã kiểm tra trên Chrome | Điện thoại 375 px | Máy tính 1366 px |
|---|---|---|
| Chủ shop đã nhận 80.000đ, nhập tiếp 160.000đ | [Xem ảnh](anh_ux_01/fix01-chuyen-them-375.png) | [Xem ảnh](anh_ux_01/fix01-chuyen-them-1366.png) |
| Chủ shop ghi nốt 30.000đ sau hạn | [Xem ảnh](anh_ux_01/fix01-het-han-375.png) | [Xem ảnh](anh_ux_01/fix01-het-han-1366.png) |
| Khách mở trang tra đơn hoặc liên kết thanh toán đã lưu | [Xem ảnh](anh_ux_01/fix01-khach-375.png) | [Xem ảnh](anh_ux_01/fix01-khach-1366.png) |

Đã che mã đơn, liên kết riêng, thông tin nhận tiền và mã giao dịch trên ảnh. Hai độ rộng là khung trình duyệt mô phỏng. Đã kiểm tra form chủ shop không tràn ngang, nhân viên không có các lệnh thu ngoại lệ, trang khách đang mở tự ẩn QR và nút thanh toán.

## Lỗi 1 · Trước và sau khi ghi biên nhận

Trước đây biểu mẫu và dịch vụ cùng lấy số cọc thiếu làm giới hạn nhận. Khi đủ cọc, biểu mẫu biến mất. Phép tính số tiền còn phải thu vẫn đúng nếu truyền sẵn số đã nhận, nên chỉ kiểm phép tính sẽ bỏ sót lỗi. Các ca mới đi qua dịch vụ ghi biên nhận, đọc lại đơn, trang khách, yêu cầu QR và lệnh in.

| Báo có trên đơn 240.000đ | Trước sửa | Sau sửa và xác minh | COD |
|---|---|---|---:|
| 50.000đ | Đúng | Một biên nhận 50.000đ | 190.000đ |
| 80.000đ | `DEPOSIT`, đã ghi 0đ | Một biên nhận 80.000đ, trong đó trả trước thêm 30.000đ | 160.000đ |
| 240.000đ | `DEPOSIT`, đã ghi 0đ | Một biên nhận toàn bộ 240.000đ | 0đ |
| 20.000đ rồi 30.000đ trong hạn | Đúng | Hai biên nhận, đủ cọc | 190.000đ |
| 50.000đ rồi 190.000đ | Không còn ô nhập, dịch vụ cũ từ chối | Hai biên nhận độc lập, hết nợ | 0đ |
| 50.001đ cho QR 50.000đ | Cảnh báo đúng nhưng vẫn từ chối chứng từ đã kiểm | Tiếp tục chặn tự khớp. Chủ shop xác minh đúng 50.001đ, lưu quyết định và liên kết một biên nhận | 189.999đ |

**Đơn nhỏ 35.000đ** chỉ có QR 35.000đ. Nhận đủ 35.000đ thì COD 0đ. Khi nhập 50.000đ cho đơn khác cùng giá, trước đây chỉ bị từ chối. Nay cảnh báo lưu số báo có 50.000đ và phần vượt nợ 15.000đ. Đơn vẫn chưa ghi thu, không cắt bớt, không tự hoàn, không tạo khoản ngoài đơn. Cần kiểm tra chứng từ gốc trước khi xử lý chênh lệch.

**VietQR tại shop** dùng tài khoản thử, đơn từ bình luận và đúng một ảnh cho lượt giữ. Đã kiểm tra chuyển đúng, cao hơn mức cọc, đủ tổng, chia hai lần và chuyển thêm. Ảnh VietQR đã lưu ngoài hệ thống vẫn có thể dùng ở ngân hàng. Khi chưa chứng minh được ảnh cũ đã dừng, shop kiểm tra sao kê và ghi thực nhận tại đơn. Không phát thêm ảnh thay thế.

**Đối soát vận đơn** dùng phí 20.000đ mỗi đơn và gửi lại yêu cầu đối soát để kiểm tra chống ghi trùng.

| Khách trả trước | Hãng thu hộ | Phí | Hãng trả shop | Tiền trong sổ tăng |
|---:|---:|---:|---:|---:|
| 50.000đ | 190.000đ | 20.000đ | 170.000đ | **220.000đ** |
| 80.000đ | 160.000đ | 20.000đ | 140.000đ | **220.000đ** |

Trước khi hãng trả, sổ chỉ tăng phần thực nhận từ khách. Sau đối soát, sổ tăng thêm đúng phần hãng trả ròng. Không cộng lại tiền thu hộ hoặc trừ phí lần hai. Đây là dòng tiền. Tính lãi còn cần giá vốn và các chi phí khác.

## Lỗi 2 · Cọc dở và thời điểm hết giữ

Tác vụ kho đã giữ lại hàng khi có tiền nhưng màn hình vẫn coi đơn đang chờ cọc và lệnh thu thường từ chối đơn quá hạn. Trên bản cũ, đơn nhận 20.000đ có `held`, `overdue=true`, `temporary=true`, giữ hai sản phẩm, thiếu 30.000đ và `review=false`. Ghi nốt 30.000đ bị `DEPOSIT`. Thêm một lỗ hổng ở lệnh đối chiếu cũ là chỉ nhập lý do cũng đóng cảnh báo, khiến lần quét tiếp theo có thể nhả hàng trước khi shop ghi biên nhận.

| Ca kiểm tra | Kết quả sau sửa |
|---|---|
| Nhận 20.000đ rồi hết hạn | `review=true`, giữ đủ hai món cuối. Tổng quan, đơn và báo cáo hiện việc cần đối chiếu. Dừng nhắc thu, soạn, giao và in. Trang khách hiện “Shop đang kiểm tra khoản chuyển. Vui lòng không chuyển thêm.” |
| Nhận nốt trước hạn, vào sổ sau hạn | Ghi đúng giờ báo có. Lưu giờ nhập riêng. Không phát QR trung gian. Còn thu 190.000đ, hai món vẫn giữ, một bill. |
| Nhận nốt sau hạn | Lệnh thu thường bị chặn. Chủ shop phải xác minh và đồng ý nhận muộn. Kết quả tiền, hàng, bill như trên. Đã thử hai phía cách mốc hết hạn 1 mili giây. |
| Chưa nhận nốt, hai tab giữ tiếp cùng lúc | Chỉ một yêu cầu hợp lệ. Hạn mới theo chính sách kho, tối đa 15 phút. Không tạo đơn hay lượt giữ mới. Trang đơn có một mã mới 30.000đ. Liên kết QR cũ hết hiệu lực. Lệnh mang phiên bản giữ cũ bị chặn. |
| Khởi động lại sau giữ tiếp | Hàng đợi còn trên DB. Chạy lại chỉ cấp một mã. Đủ cọc mới in một lần. |
| Báo lệch, qua hạn, nhập ghi chú, quét kho xen kẽ | Vẫn giữ hàng, không ghi từ ghi chú. Xác minh đúng giao dịch mới áp dụng hoặc nối biên nhận. Nhiều cảnh báo thì chờ xử lý đủ trước khi in hoặc soạn. |
| Xác minh tiền không thuộc đơn | Quyết định riêng có lý do, người và thời điểm. Đơn hết hạn sạch, chưa thu thì nhả đúng một lần. Báo có đến sau nhả đưa vào đối chiếu, không lấy lại hàng đã giữ cho đơn khác. |
| Hủy đơn đang giữ có 20.000đ | Nhả đúng hai món, lưu khoản cần hoàn 20.000đ. Khi thực hoàn mới ghi theo biên nhận gốc. Không tự in hay ghi thêm tiền. |
| Mất kết nối payOS | Chặn cấp lại và tiếp tục khi mã trước chưa rõ. Tra lại đúng mã cũ qua cổng giả lập. Chỉ cho giữ tiếp khi xác nhận dừng an toàn. |
| Thay đổi giá khi đang đối chiếu | Chặn cả giao diện lẫn lệnh sửa đơn từ LIVE. Hạ giá xuống 20.000đ không thể làm đơn tự đủ cọc để in. |
| Đã in và lưu vận đơn 190.000đ, sau đó nhận đủ | Báo số tiền trên bill cũ đã thay đổi. Chặn giao với vận đơn cũ và phiên bản cũ. Sau khi sửa về 0đ mới cho giao. Vẫn một bill. |

Để tái hiện quá hạn, bộ thử chỉ điều chỉnh thời điểm hết hạn của đơn và QR trong dữ liệu giả. Số dư, biên nhận và trạng thái được tạo bằng dịch vụ nghiệp vụ. Quyền chủ shop, nhân viên và khách được kiểm tại máy chủ. Các ca gửi đồng thời, gửi lại, dùng sai shop, sai quỹ, mã trùng sau chuẩn hóa, webhook muộn, giao dịch đã liên kết, đơn đã hủy hoặc đã bàn giao đều kiểm tra không ghi trùng.

## Nhật ký tái hiện và kiểm thử

Dùng Windows, Node.js 24.24.0, Chrome cục bộ, PGlite và PostgreSQL 17.9 riêng ở `127.0.0.1:55481`. Trước khi chạy, kiểm tra tên DB, schema, phiên bản và quyền của kết nối ứng dụng. Bộ PostgreSQL dùng `da_banhang_ux01_test` với schema `shop_tests`. Nghiệm thu và phục hồi dùng `da_banhang_phase4_qa_acceptance` với schema `shop_acceptance`. Không đọc dữ liệu bán để tạo mẫu. Giữ nguyên migration 013.

| Lần kiểm tra | Quan sát và cách xử lý |
|---|---|
| Trước sửa, chạy `node --test --test-name-pattern="UX-01 FIX-01" tests/phase4/ux-fix01.test.js tests/pay/ux-qr.test.js` | PGlite đạt 2/8. Sáu ca lỗi gồm VietQR 80.000đ, web 80.000đ và 240.000đ, chuyển sau đủ cọc, cọc dở hết hạn, quét xen giữa khi mới ghi chú. Lệnh bổ sung chưa tồn tại trên bản cũ. Gọi đường ghi tay cũ sau đủ cọc cũng bị từ chối. |
| Nhập 80.000đ trên Chrome trước khi sửa biểu mẫu | 0/2. Cả 375 px và 1366 px đều báo “Kiểm tra số tiền thực nhận.” và chặn xem số cần thu. Sau sửa đạt 2/2. |
| Kiểm tra thời điểm sát hạn và gửi lại trên PostgreSQL | 37/39 ở lượt đầu. Đã giữ đủ phần mili giây của mốc hết hạn và thống nhất định dạng thời điểm trả về khi gửi lại một lệnh. |
| Bill đã gửi, tra payOS và tổng kết ca | Thử trước khi sửa cho thấy thiếu cảnh báo bill, mất mã giao dịch thực khi cổng báo lệch, có thể tiếp tục khi chưa rõ mã cũ và thiếu đơn cọc dở ở báo cáo. Đã thêm kiểm tra từng đường này. |
| Hồi quy trong lúc bổ sung ca mới | Bộ mặc định đầu tiên đạt 381/381. Bộ PostgreSQL đạt 301/302 khi thêm ca hạ giá vượt đối chiếu. Sau khi chặn sửa, nhóm kiểm tra lại trên PostgreSQL đạt 5/5. |
| Trang khách mở liên tục | Hai lần chờ 15 giây trước sửa đều thất bại. Trang ngừng đọc sau khi QR hết hạn hoặc cọc đã đủ. Đã bổ sung bước kiểm tra ngay trên tab đang mở. Sau sửa, trang tra đơn tự hiện QR 30.000đ khi được giữ tiếp, sau đó đổi từ 190.000đ sang 160.000đ khi shop ghi thêm 30.000đ. Liên kết QR cũ vẫn hết hiệu lực. |
| HTTPS | Chạy riêng `node --test tests/web/edge.test.js` nguyên bản cả trước và sau sửa, mỗi lần đạt 2/2. Chưa tái hiện `ERR_EMPTY_RESPONSE` tại `shop.example.test`. Không đổi bài thử hoặc hạ kiểm tra chứng thư. |

Trang khách chỉ đọc khi cửa sổ tra cứu đang mở. Thời gian tự cập nhật có giới hạn 16 phút và được tính lại khi trạng thái liên quan thay đổi. Sau đó có thể chọn **Xem trạng thái**. Hệ thống không tự mở cổng thanh toán.

## Các tệp thay đổi

| Phần | Nơi kiểm tra |
|---|---|
| Thu, đối chiếu, khóa và chống ghi lặp | [transfers.js](../lib/pay/transfers.js), [service.js](../lib/pay/service.js), [cod.js](../lib/pay/cod.js), [deposit.js](../lib/pay/deposit.js), [queue.js](../lib/pay/queue.js), [reconcile.js](../lib/pay/reconcile.js). Dùng lại khóa shop, `pay_actions`, `pay_events`, `makeReceipt` và mã tham chiếu chuẩn hóa. |
| Đơn, giữ kho và thông báo cập nhật | [Đơn quản lý](../lib/orders/managed.js), [kho](../lib/stock/orders.js), [chi tiết và Tổng quan](../lib/phase3/orders.js), [máy chủ](../lib/phase3/server.js) |
| Quản lý và phân quyền | [Thao tác tại đơn](../public/desk/handling.js), [chi tiết](../public/desk/orders.js), [cọc](../public/desk/deposit.js), [tổng quan](../public/desk/shift.js), [nhật ký](../public/desk/access.js), [thanh toán](../public/pay/index.js) |
| Trang khách | [Thông tin thanh toán](../lib/pay/guest.js), [tra đơn](../lib/web/service.js), [giao diện khách](../storefront-preview/guest.js) |
| Bill, chốt ngày và báo cáo | [Nội dung bill](../lib/print/bill.js), [lệnh in](../lib/print/service.js), [sổ](../lib/finance/day.js), [chốt ngày](../public/finance/day.js), [báo cáo](../lib/report/service.js), [mở đơn từ báo cáo](../public/report/index.js) |
| 30 bài mới | [23 ca nghiệp vụ](../tests/phase4/ux-fix01.test.js), [4 ca VietQR và payOS](../tests/pay/ux-qr.test.js), [2 ca chủ shop và nhân viên](../tests/phase4/ux-desk.test.js), [1 ca khách trên hai tab](../tests/web/ux-checkout.test.js) |
| Cách dùng | [README](../README.md), [quy tắc cọc](../lib/pay/README.md), [tiền](GD4_TIEN.md), [đơn và in](GD4_DON_IN.md), [hướng dẫn nhanh](UX_01_BAN_HANG_NHANH.md), [kiểm thử UX-01](UX_01_KIEM_THU.md) |

## Kết quả chạy trên máy phát triển

**Đạt nghiệm thu kỹ thuật trên dữ liệu thử.** Sau khi thêm bước kiểm tra trang khách không tải lại, cả hai bộ hồi quy đều đạt đủ 30 ca FIX-01. Các bộ có bài trùng nhau, nên xem số liệu riêng theo lệnh.

| Lệnh | Đạt | Lỗi | Hủy | Bỏ qua | Thời gian |
|---|---:|---:|---:|---:|---:|
| `npm.cmd test` | 384/384 | 0 | 0 | 0 | 395,2 giây |
| `npm.cmd run test:pg` | 303/303 | 0 | 0 | 0 | 295,4 giây |
| `npm.cmd run test:trial` | 1/1 | 0 | 0 | 0 | 49,6 giây |
| `npm.cmd run test:recovery` | 1/1 | 0 | 0 | 0 | 7,6 giây |
| `node --test tests/web/edge.test.js` | 2/2 | 0 | 0 | 0 | 7,7 giây |

Chạy `node --check` trên 29 tệp JavaScript thay đổi và `git diff --check` đều đạt. Đã kiểm tra bài HTTPS gốc và các migration không có thay đổi. Đã mở kiểm tra sáu ảnh và hướng dẫn nhanh một trang A4.

**Phạm vi thực tế** · Đã chạy mã ứng dụng, Chrome, PostgreSQL 17 và công cụ sao lưu, phục hồi tại máy. Chỉ sử dụng đơn, tồn, chứng từ, tài khoản và liên hệ giả. Bài nghiệm thu chạy qua hai tab quản lý, trình duyệt di động mô phỏng, ghi giao hàng, đối soát và mở lại. Bài phục hồi dùng bản sao thứ hai, kiểm tra mã kiểm toàn vẹn, từ chối tệp hỏng và ghi đè, phục hồi vào DB thử mới. Đối chiếu khớp 51 bảng, shop mẫu có 7 đơn và 4 phân bổ COD. Sau phục hồi, phiên đăng nhập bị thu hồi và lệnh QR, bill chưa rõ vẫn chờ kiểm tra.

**Chưa kiểm chứng** · Không thực hiện chuyển tiền ngân hàng, gọi payOS thật, in giấy, chạy FLive, kết nối TikTok LIVE thật, gửi tin Zalo, giao hãng, thử điện thoại vật lý hoặc HTTPS công khai. VietQR dùng thông tin giả, payOS và máy in được mô phỏng. Chưa triển khai trên môi trường bán.
