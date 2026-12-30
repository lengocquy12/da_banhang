# Lộ trình phát triển hệ thống bán hàng và quản lý shop trẻ em

**Mốc hiện tại · GO-LIVE-01 · Đã mở quản lý tại máy, chưa bật nhận cọc thật**

[Quản lý tại máy](http://127.0.0.3:3032/) · [Biên bản kiểm thử và cách mở kênh thu](GO_LIVE_01_payOS.md) · [Nhật ký triển khai](#go-live-01)

Đã nâng dữ liệu bán từ 012 lên 013 với bản `feb096f`. Chủ shop chưa có kênh thu payOS và tên miền. Đã chuẩn bị hai mẫu để điền sau tại máy. Giữ đơn mới ở nháp, web và tự in tắt. Chưa gửi link cho khách, chưa chuyển sang thu cọc thủ công.

**Mốc trước · payOS · Đối chiếu nhiều giao dịch trong một lần tra cọc**

[Báo cáo và ảnh kiểm thử](PAYOS_NHIEU_KHOAN_KIEM_THU.md) · [Nhận tiền và đối chiếu](GD4_TIEN.md#nhận-tiền) · [PDF bán hàng nhanh](UX_01_BAN_HANG_NHANH.pdf) · [Nhật ký payOS](#payos-nhieu-khoan)

UX-01, FIX-01 và FIX-02 đã gộp vào `main` tại `0d42ea0`. Bản sửa tiếp theo cho phép chủ shop kiểm tra từng mã giao dịch khi một lần tra payOS trả nhiều khoản. Hệ thống giữ hàng, tạm dừng soạn, giao và tự in web trong khi chờ đối chiếu. Khách không phải chọn thêm phương thức thanh toán. Chỉ thử trên dữ liệu giả, chưa triển khai môi trường bán. [FIX-02](UX_01_FIX_02_KIEM_THU.md) · [FIX-01](UX_01_FIX_01_KIEM_THU.md) · [Bài thử UX-01 ban đầu](UX_01_KIEM_THU.md) · [Mốc GD4](KIEM_THU_GIAI_DOAN_4.md) · [FIX-01 QR](KIEM_THU_GD4_FIX_01_QR.md)

**Mốc trước · PAY-01 FIX-01 · Đối soát COD theo từng lần giao**

Thử [đối soát hai đơn](http://127.0.0.1:3012/?phien=1798082369921432#pay?tab=cod&orderId=7), [cửa hàng cùng phiên](http://127.0.0.1:3013/shop/?trial=1798082369921432) hoặc [vòng vốn đã khớp 6/6 bước](http://127.0.0.1:3012/?phien=1798082369490298#demo). Hướng dẫn nhập giờ và số tiền nằm ở [nhật ký COD FIX-01](#cod-fix-01) cuối trang.

Mở [quản lý shop](http://127.0.0.1:3012/?phien=1798010252214354#report) và [cửa hàng](http://127.0.0.1:3013/shop/?trial=1798010252214354). Thử chốt nháp Zalo, đặt giỏ web hoặc đối soát COD của đơn web đã giao. [Bài sáu bước](http://127.0.0.1:3012/?phien=1798010251774200#demo) lưu riêng. Xem [cách chạy](../README.md#giai-đoạn-3--bản-thực-hành-chung), [kết quả, ảnh và cách thử một phiên](./KIEM_THU_GIAI_DOAN_3.md) và [việc còn lại](./TON_DONG_GIAI_DOAN_3.md). PostgreSQL riêng chỉ có dữ liệu giả. Chưa chuyển bản bán hoặc mở dịch vụ công khai.

**Bản kiểm tra của các mốc trước**

Mở [phiên thực hành FIX-01](http://127.0.0.1:3010/?phien=1798000696588366) ở hai tab trên cổng 3010. Tại A chọn **Quản lý đơn → DH000003**. Tại B mở **Máy in bill** để đổi chế độ. Kiểm tra trạng thái tại A trong lúc nhập liên hệ. Nếu đã dùng nháp này, chọn **Thử xác nhận và cọc** và mở cùng đường dẫn mới ở tab còn lại. [Cách thử](../README.md#print-02--một-bill-cho-cả-đơn) · [Hồ sơ PRINT-02](./KIEM_THU_PRINT_02.md) · [Hướng dẫn máy tại shop](./PRINT_02_MAY_IN.md).

Giữ LIVE-01, bốn cách chốt của [ORDER-01](./Prompt_TikTok_ORDER_01.md), [ORDER-02](./Prompt_TikTok_ORDER_02.md) và [FIX-04](./KIEM_THU_ORDER_FIX_04.md). Mở [kiểm kê mẫu trên 3006](http://127.0.0.1:3006/?phien=1797988972828561) để thử kho. Xem [hướng dẫn nhanh](../README.md), [kết quả FIX-01](./KIEM_THU_STOCK_01_FIX_01.md) và [20 tình huống gốc](./KIEM_THU_STOCK_01.md). Lần thử này giữ nguyên dữ liệu và phiên bản DB bán.

Hai bản thử theo [phân công song song](./Phan_cong_song_song_STOCK_FIN_WEB.md) được giữ ở nhánh riêng. Nhánh `integration/shop-phase-3` dùng lại bộ tính tài chính và giao diện cửa hàng, nối với đơn, kho, in và sổ cùng shop theo [prompt tích hợp](./Prompt_TikTok_FIN_01_WEB_PAY_REPORT.md).

Shop bán quần áo và phụ kiện trẻ em qua TikTok LIVE không gắn giỏ hàng và qua Zalo. Chủ shop muốn kiểm tra khả năng đọc bình luận trước, sau đó chốt đơn, bán trên website và theo dõi 10.000.000 đồng vốn ban đầu qua nhiều vòng nhập bán.

## 1. Cách agent sử dụng tài liệu

Giữ lộ trình và các prompt trong thư mục `docs/` của dự án. Mỗi lần nhận việc, đọc hướng dẫn trong repo, lộ trình này, prompt chi tiết của mốc đang làm và nhật ký bàn giao gần nhất. Kiểm tra mã nguồn, thay đổi chưa commit và kết quả chạy thực tế trước khi quyết định viết mới hay tiếp tục.

1. Chọn mốc theo yêu cầu mới nhất của chủ shop. Khi chưa có chỉ định khác, bắt đầu từ LIVE-01. Nếu mốc đang làm dở, tiếp tục từ phần còn thiếu. Không ghi đè công việc đã có.
2. Lộ trình quy định thứ tự và phạm vi. Prompt của từng mốc quy định cách triển khai và kiểm thử chi tiết. Yêu cầu mới nhất của chủ shop được ưu tiên nếu thay đổi phạm vi. Có thể thực hiện mốc đã giao chỉ với tài liệu này khi chưa có prompt riêng, miễn là đủ thông tin.
3. Trong mốc được giao, tự cài đặt, viết mã, chạy thử, sửa lỗi và kiểm tra lại. Khi có trở ngại, hoàn thành các phần độc lập còn làm được. Ghi rõ trở ngại và bằng chứng. Không tự mua dịch vụ, đăng ký tài khoản, phát hành công khai hoặc tạo giao dịch thật.
4. Sau khi hoàn tất, cập nhật bảng tiến độ và nhật ký ở cuối bản trong repo. Chỉ chuyển sang mốc tiếp theo khi yêu cầu của chủ shop bao gồm mốc đó. Nếu đã được giao nhiều mốc, tiếp tục theo quan hệ phụ thuộc, không hỏi lại sau từng bước.
5. Báo cáo riêng kết quả kiểm thử tự động, thử trên trình duyệt và kiểm chứng dịch vụ thật. Không dùng dữ liệu giả để kết luận đã kết nối TikTok, nhận thanh toán hoặc đối soát thành công.

## 2. Bảng tiến độ

Mỗi mã tương ứng với một phần có thể giao và nghiệm thu độc lập. Trạng thái ban đầu phản ánh phạm vi đã lên kế hoạch. Agent cần đối chiếu repo trước khi cập nhật.

| Giai đoạn | Mã | Kết quả chủ shop sử dụng được | Phụ thuộc | Trạng thái |
|---|---|---|---|---|
| 1 | LIVE-01 | Nhập TikTok ID và xem bình luận trực tiếp | Không | Chờ kiểm chứng thực tế · Đã nhận CHAT thật, cần đối chiếu dài hơn |
| 2 | ORDER-01 | Chốt A–D, nhận diện nhóm món, đối chiếu hai tab, xem lại phiên | LIVE-01 | Chờ nghiệm thu FIX-04 · Số lượng và phụ kiện |
| 2 | ORDER-02 | Xác nhận đơn, theo dõi cọc, hoàn và in phiếu | ORDER-01 | Chờ nghiệm thu FIX-04 · Cọc và thêm nhóm |
| 3 | STOCK-01 | Kiểm kê đầu kỳ, nhập hàng và quản lý kho theo size, màu | ORDER-02 | FIX-01 đạt 6/6 trên mỗi môi trường, hồi quy 20/20 · Chờ chủ shop nghiệm thu |
| 2–3 | PRINT-02 gồm PRINT-01 | Tự in một bill, xem và in lại, đồng bộ cấu hình giữa các tab cùng shop | ORDER-02, đối chiếu STOCK-01 nếu kho đã bật | FIX-01 · Chờ kiểm chứng thực tế trên máy in của shop |
| 3 | FIN-01 | Theo dõi vốn, thu chi, công nợ và ngân sách | STOCK-01 | Chờ kiểm chứng thực tế · Có sổ, công nợ, kiểm kê và kế hoạch 5 quỹ |
| 3 | WEB-01 | Khách tự đặt hàng trên web, shop tạo đơn Zalo | STOCK-01, FIN-01 | Chờ kiểm chứng thực tế · Web và nhập Zalo dùng chung kho, đơn và bill |
| 3 | PAY-01 | Thanh toán trực tuyến, quản lý COD và đối soát | WEB-01, FIN-01 | FIX-01 · Đã kiểm tra mốc COD khi giao nhiều lần và nhập bù, chờ kiểm chứng thực tế |
| 3 | REPORT-01 | Xem lợi nhuận và dòng tiền theo kênh, phiên LIVE | PAY-01 | Chờ kiểm chứng thực tế · Đối chiếu báo cáo với sổ và chứng từ theo nguồn, kỳ và phiên |
| 4 | A · Quản lý | Một lệnh chạy, quản lý tài khoản, phân quyền, phiên và chẩn đoán | GĐ3 COD FIX-01 | Chờ kiểm chứng thực tế · Đã thử hai shop, thu hồi phiên, khóa thao tác trên HTTP và Socket.IO |
| 4 | B · Đơn và in | Đầu ca, LIVE, web và Zalo, giữ tồn và một bill mỗi lần xác nhận | A, STOCK-01, PRINT-02 | Chờ kiểm chứng thực tế · Đã thử đơn đa kênh và in mô phỏng, cần kênh và giấy tại shop |
| 4 | C · Website | Giỏ nhiều món, ảnh, tra đơn và thanh toán riêng, proxy HTTPS | A, B, WEB-01 | Chờ kiểm chứng thực tế · Đã thử HTTPS tại máy, cần URL, chính sách và mạng ngoài |
| 4 | D · Tiền và dữ liệu | payOS, đối soát COD, kiểm kê vốn, chốt ngày, sao lưu và phục hồi | A, B, C, FIN-01, PAY-01 | Chờ kiểm chứng thực tế · [FIX-01 QR](#gd4-fix-01-qr) đã đối chiếu trên dữ liệu giả, cần kiểm kê và xác minh giao dịch được phép |
| UX | UX-01 | Việc hôm nay, chốt đa kênh, cọc cố định, tự cấp QR, một bill, COD và sổ theo nguồn | GĐ4 FIX-01 QR | Chờ kiểm chứng thực tế · [Nghiệm thu cô lập](UX_01_KIEM_THU.md) |
| UX | UX-01 FIX-01 | Biên nhận theo giao dịch, đối chiếu khi quá hạn, kiểm COD và bill | UX-01 | Đạt kỹ thuật · [Ca trước và sau sửa](UX_01_FIX_01_KIEM_THU.md) |
| UX | UX-01 FIX-02 | Nhận thêm sau hạn cũ, nhiều báo có, chặn bàn giao sai COD | UX-01 FIX-01 | Đã gộp vào main · [Kiểm thử và ảnh](UX_01_FIX_02_KIEM_THU.md) |
| UX | payOS · Nhiều khoản | Xác minh từng giao dịch trong một lần tra cọc, nối biên nhận đã ghi | UX-01 FIX-02 | Chờ kiểm chứng thực tế · [Kiểm thử và ảnh](PAYOS_NHIEU_KHOAN_KIEM_THU.md) |

Dùng các trạng thái **Chưa triển khai**, **Đang làm**, **Chờ kiểm chứng thực tế**, **Bị chặn** hoặc **Đã nghiệm thu**. Nếu đã chạy test cục bộ nhưng thiếu phiên LIVE thật, ghi **Chờ kiểm chứng thực tế** và giữ nguyên kết quả đã đạt.

## 3. Giai đoạn 1 — Xem bình luận TikTok LIVE

### LIVE-01 · Nhập ID, kết nối, xem và chuyển kênh

**Người dùng cần làm được gì?** Khi kênh của mình đang ngoại tuyến, chủ shop vẫn mở được web trên laptop, nhập `@ten_shop` hoặc `ten_shop` của shop khác đang LIVE công khai mà mình được phép xem để thử nghiệm, rồi nhấn Enter. Cùng ô nhập đó dùng được cho kênh của mình.

**Triển khai**

- Làm theo toàn bộ [prompt LIVE-01](./Prompt_TikTok_LIVE_01.md). Với repo trống, dùng Node.js LTS tương thích, `tiktok-live-connector` phía server, Express, Socket.IO và HTML/CSS/JavaScript. Chạy cục bộ tại `http://127.0.0.1:3000` theo mặc định.
- Chỉ yêu cầu username. Connector tự dò phòng. Tách trạng thái web kết nối với server, server kết nối với LIVE và đã nhận được bình luận đầu tiên. Không yêu cầu mật khẩu, cookie hay khóa dịch vụ từ giao diện.
- Hiển thị giờ Việt Nam, tên, username, nội dung, avatar nếu có và tổng số bình luận. Giữ tối đa 500 dòng trong bộ nhớ. Khi người dùng cuộn lên đọc, báo số bình luận mới và cho phép quay xuống cuối.
- Xử lý ngắt, thử lại có giới hạn, mất mạng, phiên kết thúc, ID sai, giới hạn dịch vụ và chuyển kênh. Dọn kết nối cũ, chặn sự kiện đến muộn. Chống trùng bằng định danh sự kiện đáng tin cậy. Hai tin có nội dung giống nhau vẫn có thể là hai lần gửi hợp lệ.
- Đây là công cụ chỉ đọc. Không thu thập danh sách khách, lưu lâu dài, gửi bình luận hay tạo đơn từ phòng của shop khác. Nếu nguồn hạn chế truy cập, báo đúng trạng thái và dừng thử liên tục.

**Nghiệm thu**

- [x] Trên Windows, làm theo README để chạy `npm ci`, `npm test`, `npm start` và mở đúng URL. Không cần cài DB hoặc .NET.
- [x] Test tự động bao phủ toàn bộ bảng tình huống của prompt LIVE-01, gồm 1.000 tin hợp lệ, lỗi kết nối và trường hợp A gửi sự kiện muộn sau khi đã chọn B.
- [x] Chủ shop đã nhận được bình luận trên một kênh công khai. Đã xác minh thêm trên giao diện mới và chặn gói sai Room ID ở server lẫn trình duyệt.
- [ ] Với kênh công khai khác, đặt TikTok và web cạnh nhau. So sánh khoảng 10 bình luận mới hoặc quan sát 2 phút nếu phòng thưa. Ghi số lượng đối chiếu, thiếu, trùng và độ trễ quan sát được. Nếu cả hai màn hình đều im lặng, kết quả chưa đủ để xác nhận.
- [ ] Chuyển từ A sang B, thử B ngoại tuyến, thử Ngắt và kết nối lại. Không còn dữ liệu A dưới tên B. Không tự chuyển sang dữ liệu mẫu.
- [ ] Nếu có điều kiện, thử thêm trên kênh của mình với TEST-01 đến TEST-10 và theo dõi một phiên dài. Không gửi bình luận thử vào phòng của shop khác.

**Bàn giao LIVE-01** — Giữ chế độ xem thử mặc định. Phần chốt đơn thuộc ORDER-01 bên dưới.

## 4. Giai đoạn 2 — Chốt đơn trên kênh của shop

Từ giai đoạn này, tách **chế độ xem thử** và **chế độ bán hàng**. Chỉ cho phép xử lý đơn trên kênh bán hàng của shop đã cấu hình. Kiểm tra quyền ở server. Không biến một username vừa nhập ở màn hình xem thử thành kênh bán hàng.

### ORDER-01 · Tạo và gom đơn nháp

- Giữ lại adapter nhận bình luận từ LIVE-01. Bổ sung danh mục tối thiểu gồm mã mẫu, màu, size, SKU, giá bán và trạng thái kinh doanh. Chưa hiển thị cam kết còn hàng khi chưa có dữ liệu tồn.
- Đọc cú pháp như `A01 hồng 90 x2`. Tra đúng biến thể và giá từ danh mục của shop. Nếu thiếu size, chỉ có cân nặng, hoặc không khớp mã, đánh dấu cần tư vấn. Không suy đoán size chung cho mọi nhà cung cấp.
- Phân tích đồng thời mã và giá, mã kèm màu và size, tên gọi và giá hoặc câu tự do. Kiểm tra giá gốc, giá LIVE, số lượng và ý định hỏi, đổi, hủy.
- Nhân viên bấm **Tạo đơn nháp** hoặc **Thêm vào đơn** để ghi nhận. Gom các dòng theo kênh, phiên và định danh khách ổn định. Nếu không có định danh đáng tin cậy, yêu cầu kiểm tra trước khi gom. Không gộp chỉ vì trùng tên hiển thị.
- Liên kết dòng đơn với sự kiện nguồn để chống tạo trùng khi nhấn hai lần hoặc có hai nhân viên cùng thao tác. Yêu cầu đổi hoặc hủy phải được xác nhận. Chỉ lưu dữ liệu phục vụ đơn đã chọn.
- Dùng Node.js, Socket.IO và `pg` trên PostgreSQL 17 local. Tách database bán hàng và thử nghiệm. Tách tiếp schema thực hành với kiểm thử tự động. Chỉ dùng tài khoản quản trị ở bước khởi tạo.

**Nghiệm thu**

- [x] Khách A chọn hai mẫu trong cùng phiên tạo một đơn nháp có hai dòng. Khách B trùng tên hiển thị vẫn có đơn riêng.
- [x] Hai người bấm cùng một bình luận chỉ tạo một nhóm dòng, kể cả khi tin có nhiều món. Hai bình luận khác nhau cùng nội dung được giữ để kiểm tra.
- [x] Câu hỏi giá, yêu cầu hủy và lời nhắn thiếu size không tự tạo đơn xác nhận. Khởi động lại server vẫn còn đơn đã lưu.
- [x] Xác minh 17 tình huống theo [kết quả kiểm thử ORDER-01](./KIEM_THU_ORDER_01.md), gồm 375 px, hơn 1.000 bình luận, mất phản hồi, phân quyền ghi, khôi phục và kiểm tra đích PostgreSQL.
- [x] [FIX-01](./Prompt_TikTok_ORDER_01_FIX_01.md) chặn chốt nhanh câu hỏi, từ chối và lựa chọn. Giữ đủ biến thể và số lượng, so sánh hai phiếu, bảo vệ mã SKU đã dùng.
- [x] Khi kết thúc LIVE, khóa ghi trên các tab cùng phòng. Sau F5, **Phiên đã lưu** cho xem từng dòng với giờ Việt Nam. Xác minh với Chrome và PostgreSQL thử trên 375 px.
- [x] [FIX-02](./KIEM_THU_ORDER_01.md#order-01-fix-02) đã qua kiểm tra kỹ thuật. Chủ shop đã yêu cầu tiếp tục ORDER-02.
- [x] [FIX-03](./KIEM_THU_ORDER_01.md#order-01-fix-03) nhận diện nhiều món, chốt cả nhóm, hỏi đúng phần thiếu, giữ phiếu khi có thay đổi và kiểm tra từng dòng ở máy chủ.
- [x] [FIX-04](./KIEM_THU_ORDER_FIX_04.md) phân biệt số lượng trước và sau mã. Giữ phụ kiện lạ thành dòng riêng và chặn lưu nhóm thiếu dòng.
- [ ] Chủ shop đối chiếu các ca 01, 05, 06 và 13 trên trang thực hành, sau đó kiểm chứng với lời nhắn thực tế.
- [ ] Chủ shop kiểm tra luồng chốt trên [trang thực hành 3004](http://127.0.0.1:3004/), sau đó đối chiếu khi kênh bán của mình LIVE.

### ORDER-02 · Xác nhận, cọc và in phiếu

- Cho sửa số lượng, đổi biến thể, hủy dòng, nhập thông tin giao nhận từ nguồn khách tự cung cấp riêng và xác nhận đơn. Không suy ra địa chỉ hoặc số điện thoại từ tài khoản TikTok.
- Tách trạng thái đơn, giao hàng và thanh toán. Ghi nhận tiền cọc với số tiền, thời điểm, tài khoản nhận và mã tham chiếu. Tạo mã phiếu, xem trước, in qua trình duyệt và in lại. Giữ lịch sử điều chỉnh.
- Đồng bộ trạng thái giữa các màn hình. Hiển thị đơn còn thiếu thông tin, đã cọc và số còn phải thu khi kết thúc phiên.

**Nghiệm thu**

- [x] Đơn 240.000đ đã cọc 50.000đ còn phải thu 190.000đ. In lại không phát sinh đơn hoặc khoản cọc mới.
- [x] Xử lý đổi, hủy và hoàn cọc có lịch sử. Chỉ ghi tiền hoàn khi thực tế đã hoàn. Chưa tính giá trị đơn nháp vào doanh thu.
- [x] Đã chạy [15 tiêu chí kỹ thuật](./KIEM_THU_ORDER_02.md) với nguồn giả, PostgreSQL thử, Chrome và PDF.
- [x] [FIX-04](./KIEM_THU_ORDER_FIX_04.md) chặn chuyển khoản trùng ở lớp lưu và cho phép thêm cả nhóm từ một tin sau xác nhận. Giữ cọc, lịch sử và phiếu cũ.
- [ ] Chủ shop thử chặn cọc trùng và kiểm tra số còn thu 115.000đ theo [hướng dẫn](../README.md#nghiệm-thu-fix-04).
- [ ] Chủ shop đối chiếu LIVE và máy in thật.

### PRINT-02 · In bill cho khách sau khi xác nhận

Thực hiện trực tiếp [PRINT-02](./Prompt_TikTok_PRINT_02_FLIVE.md), tích hợp chức năng bill của [PRINT-01](./Prompt_TikTok_PRINT_01.md). Mỗi shop thiết lập máy một lần trên máy chủ. Tự in mặc định tắt. Môi trường mô phỏng, thử thiết bị và bán hàng có cấu hình riêng.

- [x] **Xác nhận đơn** lưu đơn, xử lý kho và ghi một yêu cầu tự in trong cùng giao dịch. Bộ gửi chạy sau khi lưu thành công. Hai tab, bấm đôi, mất phản hồi, cọc, tải lại và khởi động lại không tạo thêm bill tự động.
- [x] Bill theo phiên bản, không có liên hệ hay dữ liệu nội bộ. Giữ phiếu soạn hàng riêng. Cho xem bill, in thủ công hoặc lưu PDF 58/80 mm, A5 và A4. **In lại** cần lý do, hiển thị số tiền mới và nhãn riêng.
- [x] Đã kiểm tra hai khổ cuộn, thiết bị giả lập, kiểm soát lệnh treo và ảnh từ bộ dàn trang Windows. Một đơn 3 món còn thu 240.000đ khi xác nhận và 190.000đ khi in lại sau cọc.
- [x] [FIX-01](./TikTok_PRINT_02_FIX_01.zip) đồng bộ bật và tạm dừng trong cùng shop. Giữ thông tin đang nhập, đọc lại cấu hình khi chốt kể cả khi lỡ thông báo. Xác nhận vẫn căn cứ cấu hình ở giao dịch máy chủ.
- [ ] Tại shop, thực hiện [một lượt nghiệm thu trên giấy](./PRINT_02_MAY_IN.md) với đúng máy. Chưa nâng cấp hệ thống bán trong đợt thực hành này.

## 5. Giai đoạn 3 — Kho, tài chính và website bán hàng

### STOCK-01 · Kiểm kê và tồn kho

- Chọn thời điểm bắt đầu quản lý. Kiểm kê số lượng và giá vốn theo từng SKU, hàng đang giao, hàng đang hoàn và khoản còn nợ nhà cung cấp. Phân biệt dữ liệu chưa biết với số 0.
- Quản lý nhà cung cấp, phiếu nhập, chi phí mua hàng phân bổ, giá vốn bình quân di động, kiểm kê và hàng lỗi. Lưu giá vốn tại thời điểm xuất để lần nhập sau không làm đổi lãi của đơn cũ.
- Tách tồn thực tế, đang giữ, khả dụng và hàng đang vận chuyển. Giữ hàng bằng giao dịch nguyên tử khi xác nhận, giải phóng khi hủy hoặc hết hạn, xuất kho một lần khi giao cho hãng vận chuyển. Hàng hoàn cần kiểm tra trước khi nhập lại kho bán được.

**Nghiệm thu**

- [x] Còn một bộ màu hồng size 90, hai người xác nhận đồng thời thì chỉ một đơn giữ được hàng. Hủy đơn giải phóng đúng một bộ.
- [x] Nhập 10 bộ giá 60.000đ và 10 bộ giá 80.000đ, chưa phát sinh xuất hoặc phí khác, giá vốn bình quân là 70.000đ. Hàng hỏng không tăng tồn khả dụng.
- [x] [Kiểm thử STOCK-01](./KIEM_THU_STOCK_01.md) với PostgreSQL, hai kết nối độc lập và Chrome ở 375 px và 1366 px.
- [x] [FIX-01](./KIEM_THU_STOCK_01_FIX_01.md) chặn giữ sai biến thể, kiểm tra nguồn nợ đầu kỳ, giữ giá vốn chờ kiểm và cảnh báo thu muộn khi đã nhả hàng.
- [ ] Chủ shop kiểm tra [phiên thực hành](http://127.0.0.1:3006/?phien=1797988972828561), đối chiếu kho thật và chốt mốc sau khi nâng bản bán.

### FIN-01 · Vốn, thu chi và phân bổ dòng tiền

**Câu hỏi cốt lõi:** 10 triệu ban đầu hiện nằm ở tiền, hàng hay khoản chờ thu? Shop lãi bao nhiêu, còn bao nhiêu có thể nhập hàng hoặc rút sử dụng?

- Ghi vốn ban đầu 10.000.000đ làm mốc lịch sử. Tại ngày kiểm kê, nhập tiền mặt, ngân hàng, giá trị hàng thuộc shop, COD chưa về, khoản phải thu khác, tiền khách ứng trước, nợ phải trả, vốn góp thêm và tiền chủ đã rút. Không cộng thêm 10 triệu vào số dư thực tế đã kiểm kê.
- Dùng một sổ giao dịch có tham chiếu đến đơn, phiếu nhập, đợt đối soát hoặc khoản chi. Tổng hợp dữ liệu cọc giai đoạn 2 đúng một lần. Giao dịch đã nằm trong số dư đầu kỳ không được cộng lại. Tách góp vốn, rút vốn, chuyển quỹ, chi phí và thu hồi công nợ.
- Tiền mua hàng làm thay đổi tiền và hàng tồn. Khi giao thành công mới ghi doanh thu và giá vốn theo quy tắc quản trị của shop. Cọc trước giao là khoản ứng trước, COD chưa chuyển là khoản phải thu. Tiền COD về ngân hàng làm giảm phải thu. Xử lý trả hàng bằng điều chỉnh có tham chiếu giao dịch gốc.
- Ghi riêng phí giao, hoàn, bao bì, quảng cáo, phí thanh toán và các khoản thực tế khác. Khi hãng vận chuyển trừ phí trước lúc chuyển tiền, ghi rõ số gốc, phí và tiền ròng để tránh trừ phí hai lần.

| Chỉ tiêu quản trị | Cách tính hoặc cách hiển thị |
|---|---|
| Tài sản ròng | Tiền + hàng thuộc shop theo giá vốn đã điều chỉnh + phải thu + tài sản khác − nợ phải trả, gồm nghĩa vụ với tiền ứng trước |
| Lãi lỗ kỳ này | Doanh thu thuần − giá vốn đã bán − các chi phí của kỳ. Hiển thị rõ chi phí hoặc nghĩa vụ thuế chưa cập nhật |
| Đối chiếu lãi lỗ tích lũy | Tài sản ròng hiện tại − vốn đầu − vốn góp thêm + tiền chủ đã rút, khi đủ dữ liệu và đã giải thích các điều chỉnh khác |
| Tiền khả dụng | Tiền thực có − khoản phải dành trả, hoàn hoặc thanh toán sắp tới − dự phòng tối thiểu. Không cộng hàng tồn và COD chưa nhận |
| Hạn mức nhập hoặc rút | Giới hạn theo phần ngân sách còn lại của quỹ tương ứng và tiền khả dụng. Nếu thiếu tiền, hiển thị số thiếu và không đề xuất rút |

Nếu thiếu lịch sử rút vốn, góp vốn hoặc giá nhập, hiển thị **Chưa đủ dữ liệu để xác định lãi tích lũy**. Cho phép quản lý từ ngày kiểm kê và liệt kê phần cần bổ sung.

Tạo quỹ nhập hàng, vận hành, marketing, dự phòng và thu nhập cá nhân. Cho phép chủ shop đặt tỷ lệ. Ví dụ tham khảo cho phần lợi nhuận đã thu được và có thể phân bổ là 50% tái đầu tư, 20% dự phòng, 10% marketing, 20% thu nhập cá nhân. Chỉ áp dụng sau khi chủ shop cấu hình, tổng tỷ lệ phải bằng 100%. Phân bổ nội bộ không làm phát sinh chi phí hoặc chuyển khoản ngân hàng. Không dùng cùng một khoản tiền để vừa đề xuất nhập hàng vừa đề xuất rút.

**Kiểm tra kỹ thuật với dữ liệu giả trong bản thực hành**

| Bước | Tiền thực có | Hàng theo giá vốn | COD phải thu | Tài sản ròng |
|---|---:|---:|---:|---:|
| Bắt đầu với vốn 10 triệu, không nợ | 10.000.000 | 0 | 0 | 10.000.000 |
| Mua 100 bộ giá 60.000đ, trả ngay | 4.000.000 | 6.000.000 | 0 | 10.000.000 |
| Giao thành công 2 bộ giá 120.000đ mỗi bộ, chưa thu COD | 4.000.000 | 5.880.000 | 240.000 | 10.120.000 |
| Hãng chuyển 220.000đ và trừ phí 20.000đ ghi nhận lần đầu | 4.220.000 | 5.880.000 | 0 | 10.100.000 |
| Nhận lại đợt đối soát | 4.220.000 | 5.880.000 | 0 | 10.100.000 |
| Chủ rút 20.000đ | 4.200.000 | 5.880.000 | 0 | 10.080.000 |

- [x] Lãi cuối ví dụ là 100.000đ. Nhận lại cùng bản đối soát không làm thay đổi bất kỳ số dư nào.
- [x] Nếu chủ shop rút 20.000đ sau bước cuối, tài sản ròng còn 10.080.000đ, lãi tích lũy vẫn là 100.000đ.
- [x] Kiểm tra trường hợp có tiền cọc, COD chưa về, thiếu lịch sử vốn và ngân sách âm. Không tự động coi toàn bộ số dư ngân hàng là tiền được rút.

### WEB-01 · Website bán hàng và đơn Zalo

- Ưu tiên trải nghiệm điện thoại. Bản thực hành giữ giao diện ESM của nhánh WEB. Có danh mục, ảnh, lọc theo size, cân nặng, bảng kích thước riêng từng mẫu, chọn màu, giỏ hàng, đặt không cần tài khoản và trang xác nhận.
- Dùng chung SKU, giá, kho và đơn với TikTok. Cho nhân viên tạo đơn nhanh từ Zalo và chia sẻ đường dẫn sản phẩm hoặc giỏ hàng. Ghi nguồn đơn rõ ràng. Tích hợp Zalo OA hoặc TikTok Shop chỉ khi có nhu cầu và quyền tương ứng.
- Bảo vệ trang quản trị, phân quyền xem giá vốn và sửa sổ quỹ. Tính lại giá và kiểm tra tồn tại server khi khách gửi đơn. Tách dữ liệu thử và dữ liệu thật.

**Đã kiểm tra kỹ thuật trên dữ liệu giả**

- [x] Khách tạo đơn trên màn hình 375 px và không cần tài khoản. Cùng SKU chỉ còn một bộ thì website và đơn LIVE không thể cùng giữ thành công.
- [x] Nhấn đặt hàng hai lần không tạo hai đơn. Khách không xem được giá vốn, sổ quỹ hoặc dữ liệu đơn của người khác.

### PAY-01 · Thanh toán và vận chuyển

- Hỗ trợ COD và thanh toán QR theo đơn. Ưu tiên đánh giá payOS theo tài liệu hiện hành. Dùng môi trường thử hoặc dữ liệu kiểm thử cô lập khi chưa được cấp cấu hình thật.
- Backend kiểm tra chữ ký webhook theo tài liệu nhà cung cấp, mã đơn, số tiền và định danh giao dịch. Xử lý lặp an toàn. Trang quay về sau thanh toán chỉ hiển thị trạng thái do backend xác minh.
- Ghi nhận từng vận đơn, giao thất bại, hàng hoàn, phí và tiền thực nhận. Đối soát theo đợt, chỉ ra khoản thiếu, thừa và chưa khớp. Cho phép đối soát thủ công khi chưa có API vận chuyển.

**Đã kiểm tra kỹ thuật trên dữ liệu giả**

- [x] Webhook trùng chỉ ghi tiền một lần. Sai chữ ký hoặc sai số tiền không được tự đánh dấu đã trả đủ.
- [x] Đơn đã cọc chỉ thu phần còn thiếu. Giao thất bại, trả hàng và hoàn tiền cập nhật đúng kho, nghĩa vụ với khách và sổ quỹ.
- [x] Khi nhập bù COD cho đơn giao nhiều lần, bảo toàn hạn mức của các đợt đã ghi. Một dòng sai mốc chặn toàn bộ đợt, không đổi số dư. Gửi lại chứng từ hợp lệ không tăng tiền lần hai.

### REPORT-01 · Báo cáo điều hành

- Trên màn hình đầu tiên hiển thị tài sản ròng, lãi lỗ, hạn mức nhập hàng và hạn mức rút. Cho bấm vào từng số để xem giao dịch cấu thành.
- Lọc theo ngày, tuần, tháng, kênh và phiên LIVE. Phân biệt doanh số dự kiến của đơn đã chốt, doanh thu đã ghi nhận, tiền thực thu và lãi sau chi phí. Hiển thị hàng bán chậm theo SKU, giá vốn nằm trong kho và COD chờ đối soát.
- Tính tiền bằng kiểu số chính xác, quy định làm tròn VND, đối chiếu theo giờ Việt Nam. Ghi rõ chi phí chung chưa phân bổ khi so sánh giữa các kênh.

**Đã kiểm tra kỹ thuật trên dữ liệu giả**

- [x] Truy ngược được số trên dashboard về đơn, phiếu kho, giao dịch gốc. Bộ test FIN-01 cho cùng kết quả trên dashboard và sổ quỹ.
- [x] Tổng hợp TikTok, Zalo và website không tính trùng một đơn. Có thể giải thích vì sao shop có lãi trong khi tiền mặt giảm.

## 6. Sau khi hệ thống cốt lõi ổn định

Chỉ mở rộng khi có yêu cầu. Có thể bổ sung AI nhận diện bình luận tự do, gợi ý size, dự báo nhập hàng, tích hợp vận chuyển, Zalo OA hoặc TikTok Shop. Đánh giá từng tính năng bằng dữ liệu kiểm chứng được. AI không tự xác nhận thanh toán, tự thay đổi số dư hoặc tự hủy đơn của khách.

## 7. Mẫu bàn giao sau mỗi lần chạy

Cập nhật hàng tương ứng trong bảng tiến độ và thêm một mục ngắn bên dưới. Không đưa khóa dịch vụ, cookie, địa chỉ, số điện thoại hoặc nội dung bình luận của người xem vào nhật ký.

### [Ngày] · [Mã mốc] · [Trạng thái]

- **Đã làm** — chức năng sử dụng được, thư mục và tệp chính đã thay đổi.
- **Cách chạy** — lệnh PowerShell, URL, phiên bản môi trường và cấu hình cần thiết.
- **Đã kiểm tra** — lệnh test, số đạt và lỗi, kết quả trên trình duyệt, kết quả thử dịch vụ thật nếu có.
- **Còn thiếu** — tiêu chí chưa đạt, nguyên nhân quan sát được và cách tái hiện.
- **Bước tiếp theo** — việc cần xử lý trong mốc hiện tại hoặc mã mốc kế tiếp nếu đã nghiệm thu.

### 22/12/2026 · LIVE-01 · Chờ kiểm chứng thực tế

- **Đã làm** — Web chỉ đọc tại `D:\da_banhang`. Nhập ID của shop công khai, xem từng bình luận, đổi kênh, ngắt, nối lại và xem chẩn đoán. Mã nguồn ở `server.js`, `lib/`, `public/`, kiểm thử ở `tests/`. Đã thêm bộ tệp npm, lockfile và [README](../README.md).
- **Cách chạy** — Trong PowerShell, chạy `Set-Location 'D:\da_banhang'` rồi `.\start-live.cmd`. Mở [http://127.0.0.1:3000](http://127.0.0.1:3000). Dùng Node 24.24.0 LTS riêng trong `.runtime`, npm 11.21.3 và `tiktok-live-connector` 2.6.0. Không đổi Node 16 mặc định của máy.
- **Kiểm thử tự động** — `npm ci` thành công. `npm test` đạt 25/25, 0 lỗi, 0 bỏ qua, gồm 5 bài chạy trên Chrome với nguồn LIVE giả cô lập. Đã thử lọc trùng, 1.000 tin giữ 500 dòng, các loại lỗi, hủy thử lại, 30 lần nối/ngắt và sự kiện trễ của kênh cũ.
- **Trình duyệt** — Đã kiểm tra 1366 × 768 và 375 × 812, chuyển sang kênh ngoại tuyến hoặc bị giới hạn, cuộn đọc và phục hồi khi mất kết nối web. Không ghi nhận lỗi console. Đã mở trang chạy qua `npm start`, xác nhận web kết nối, chưa chọn LIVE, bộ đếm 0.
- **Còn thiếu** — **Chưa kiểm chứng LIVE thật** do chưa có kênh đang phát do chủ shop cung cấp. Chưa xác nhận kết nối dịch vụ, nhận CHAT thật, số thiếu, trùng, độ trễ hoặc độ ổn định khi xem lâu.
- **Bước tiếp theo** — Đối chiếu khoảng 10 bình luận mới hoặc quan sát 2 phút trên LIVE công khai được phép xem, thử A → B và Ngắt → Kết nối. Nếu có điều kiện, thử TEST-01 đến TEST-10 trên kênh của mình. Chỉ ghi số liệu tổng hợp theo README. Giữ nguyên phạm vi LIVE-01.

### 22/12/2026 · ORDER-01 · Chờ kiểm chứng thực tế

- **Bình luận** — Không đủ dữ liệu để kết luận về hai dòng trong ảnh. Đã tái hiện và sửa lỗi gói 202 đi vào phòng 101 tại `lib/session.js` và `public/app.js`. Biến thể sai phòng giảm từ 7 xuống 6 dòng, 7 biến thể còn lại giữ nguyên. Bộ 7 tin bắt buộc loại 1 bản phát lại, giữ cả 2 tin thiếu ID và hiện 6 dòng.
- **Đã làm** — Cả bốn cách chốt trên một màn hình, giá và biến thể theo SKU, phiếu nhiều món, hàng tạm, gom khách, lịch sử, sửa, bỏ và khôi phục. Kiểm tra quyền, nguồn, phiên bản đơn và khóa yêu cầu ở server. Các phần chính ở `lib/orders/`, `migrations/`, `public/`, `scripts/` và `tests/`.
- **Dữ liệu** — Đã chạy `npm run db:setup` và `npm run db:check` trên PostgreSQL 17.9 tại `localhost:5432`. Migration 001 ở `da_banhang.shop_live`, `da_banhang_test.shop_practice` và `da_banhang_test.shop_tests`. Chạy lại trên DB thử vẫn giữ dữ liệu. Ứng dụng dùng `shop_app`. Tệp cấu hình cục bộ nằm ngoài Git. Không thay đổi dịch vụ, firewall hay cấu hình mạng.
- **Kiểm thử** — `npm test` đạt 54/54, gồm 12 bài Chrome. `npm run test:pg` đạt 9/9, gồm kiểm tra đồng thời bằng hai tab Chrome dùng PostgreSQL thật. Cả hai nhóm 0 lỗi, 0 bỏ qua. Một khách, hai nguồn, ba món được 165.000đ, sửa còn 100.000đ. [Bảng kết quả và giới hạn](./KIEM_THU_ORDER_01.md).
- **LIVE thật** — Chủ shop đã thấy tin ở bản trước. Trên tab mới ở chế độ xem thử, đã quan sát 14 CHAT vào, 14 phát, 14 nhận, 14 dòng. Tại thời điểm kiểm tra không thấy ID yếu, sai phòng hay bản phát lại bị loại. Khi cập nhật server có gián đoạn kết nối, chưa đo số tin thiếu. Không dùng dữ liệu của người xem để chốt thử.
- **Cách chạy** — Trong `D:\da_banhang` chạy `.\start-live.cmd` cho [trang xem](http://127.0.0.1:3000/) và `.\start-practice.cmd` cho [thực hành](http://127.0.0.1:3001/?phien=101). Dùng Node riêng 24.24.0, connector 2.6.0. [README](../README.md) có lệnh PowerShell và cách thử hai tab.
- **Còn kiểm chứng** — Đối chiếu với màn hình TikTok gốc về thiếu, trùng và độ trễ trong phiên dài. Chủ shop thử chốt nháp trên dữ liệu giả rồi kiểm tra kênh bán của mình. Giữ nguyên điểm dừng ORDER-01.

### 22/12/2026 · ORDER-01 FIX-01 · Chờ kiểm chứng thực tế

- **Tái hiện** — Trên commit `01c9a1f`, bộ bổ sung đạt 3/12. Chín ca chưa đạt thuộc ba nhóm. Đã tái hiện thêm trên Chrome việc mất lựa chọn của tab B và thiếu đường mở lại sau F5.
- **Đã sửa** — `public/rules.js` và `public/orders.js` xử lý ý định, nhiều màu, nhiều size và số lượng. `lib/orders/store.js` phân biệt gửi lại với lựa chọn khác, giữ giao dịch nguyên tử và chặn đổi SKU có dòng đã dùng trong kênh. Xung đột hiện cả đơn gốc và lựa chọn còn trên phiếu.
- **Sau phiên** — `lib/orders/archive.js`, `lib/orders/gateway.js` và `public/archive.js` giới hạn đọc theo kênh và môi trường. Ghi mốc kết thúc vào lịch sử sẵn có. PostgreSQL 17.9 local giữ migration 001. Không đổi cấu hình dịch vụ hoặc mạng.
- **Kiểm thử** — Bộ bổ sung đạt 12/12, đã tính trong 79/79 của `npm test`. `npm run db:check -- --test` đúng `da_banhang_test.shop_tests`. `npm run test:pg` đạt 17/17. Hai lượt chạy đều 0 lỗi và 0 bỏ qua. [Chi tiết trước và sau](./KIEM_THU_ORDER_01.md#order-01-fix-01).
- **Bàn giao** — Chỉ nạp FIX-01 ở [thực hành 3001](http://127.0.0.1:3001/). Bấm **Phiên mới**, **Thử tin khó**, chốt hai size, **Kết thúc**, F5 rồi mở **Phiên đã lưu**. [README](../README.md) có kịch bản hai tab và ba món.
- **Còn kiểm chứng** — Theo yêu cầu của chủ shop, tiến trình LIVE 3000 đang chạy vẫn dùng backend cũ. Khi hết LIVE, dừng đúng tiến trình web cũ, chạy lại `.\start-live.cmd` và tải lại trang để dùng FIX-01. Chưa thử kết thúc phiên bán hàng thật. Chưa triển khai ORDER-02.

### 22/12/2026 · ORDER-01 FIX-02 · Chờ kiểm chứng thực tế

- Trên bản sao của `7e01420`, cả 5 ca mới thất bại. Đã áp dụng [bản vá](./ORDER_01_FIX_02.patch) sau khi kiểm tra, bổ sung quy tắc không đoán số lượng mâu thuẫn và đối chiếu giao diện với DB.
- Sau sửa đạt 5/5 ca mới và 12/12 hồi quy cũ, đã nằm trong 84/84 ca chung. PostgreSQL 19/19. Ca hai tab chạy riêng đạt 3/3 lượt. [Bằng chứng](./KIEM_THU_ORDER_01.md#order-01-fix-02). Đủ điều kiện kỹ thuật để tiếp tục ORDER-02 theo yêu cầu.

### 22/12/2026 · ORDER-02 · Chờ kiểm chứng thực tế

- **Đã làm** — [Quản lý đơn](../lib/orders/managed.js) tách khỏi nháp và lịch sử phiên. [Giao diện](../public/management.js) hỗ trợ lưu dở giao nhận, đối chiếu nháp mới, xác nhận, điều chỉnh có lý do, soạn hàng, hủy, [thu và hoàn thủ công](../lib/orders/receipts.js), [xem trước và in lại](../public/packing.js). Mỗi phiên bản có lịch sử, phiếu cũ giữ số liệu cũ.
- **Dữ liệu** — PostgreSQL 17.9 local. Nâng `shop_tests` và `shop_practice` lên [002](../migrations/002_managed.sql). So sánh số liệu trước/sau, chạy lại setup hai lần cả khi đã có khoản tiền giả. Không nâng `shop_live` khi máy đang bán. Đọc [hướng dẫn sao lưu và nâng cấp sau LIVE](../README.md#nâng-từ-001-lên-002-an-toàn) trước khi khởi động lại cổng bán.
- **Kiểm thử** — `npm.cmd test` đạt 97/97 với 20 bài Chrome. `npm.cmd run test:pg` đạt 36/36, gồm 31 bài dùng PG thật và 5 bài mô phỏng. Cả hai không có ca bỏ qua. [Báo cáo 15 tiêu chí](./KIEM_THU_ORDER_02.md) ghi kết quả hai kích thước màn hình, thử cạnh tranh, rollback, tách kênh, khởi động lại và PDF.
- **Thực hành** — Giữ tiến trình cũ ở 3000 và 3001. Bản mới ở [127.0.0.1:3002](http://127.0.0.1:3002/). Bấm **Thử xác nhận và cọc**, kết thúc, F5, mở **Quản lý đơn**, lưu thông tin giả, xác nhận và ghi 50.000đ. Kiểm tra còn thu 190.000đ trên đơn 240.000đ, in lại rồi thử hủy và hoàn 20.000đ, 30.000đ.
- **Còn kiểm chứng** — LIVE bán thật, máy in thật và nghiệm thu của chủ shop. Chưa thực hiện giao dịch thật. Dừng tại ORDER-02.

### 22/12/2026 · ORDER-01 FIX-03 · Chờ kiểm chứng thực tế

- Đã tái hiện trên Chrome lỗi Mẹ Na có hai SKU trống. Sau sửa, `A01 hồng 90 + N01` mở đúng hai dòng và chốt một lần 100.000đ. Tin `A01 x2 + N01 x3` chỉ cần chọn size để đạt 235.000đ. Ba dòng có nón ở giữa giữ đúng thứ tự và tổng 165.000đ.
- Bổ sung [nhận diện từng cụm](../public/groups.js), [giao diện đơn](../client/orders.js), [phiếu nhóm](../client/group-editor.js), kiểm tra quyết định từng dòng trong [giao dịch lưu đơn](../lib/orders/store.js) và chín [khách thực hành](../lib/orders/practice.js). Giữ các bộ tin cũ, quyền xem, khóa đơn, cọc và phiếu ORDER-02.
- Kiểm thử chung đạt 114/114. Bộ `test:pg` đạt 50/50. Hai bộ đều 0 lỗi, 0 bỏ qua. Xem [bằng chứng, tệp và giới hạn](./KIEM_THU_ORDER_01.md#order-01-fix-03).
- Chạy bản sao riêng tại [127.0.0.1:3003](http://127.0.0.1:3003/) với `shop_practice` 002. Giữ nguyên 3000–3002. Không thay migration và dữ liệu bán hàng. Chưa kiểm chứng trên TikTok LIVE thật trong lượt này. Chưa chuyển sang STOCK-01.

### 22/12/2026 · ORDER FIX-04 · Chờ chủ shop nghiệm thu

- Đối chiếu [prompt](./Prompt_TikTok_ORDER_FIX_04.md) và chạy bộ bổ sung trên `ba32aad`. Trước sửa đạt 3/8 ở cả PGlite và PostgreSQL local. Tái hiện riêng việc ghi trùng 2 × 50.000đ bằng chỉ mục 002 trên cột tạm `COLLATE "C"`. Máy đang dùng `English_United States.1252`, chưa thử cụm độc lập `C` và `C.utf8`.
- [Migration 003](../migrations/003_transfer_keys.sql) dùng khóa Unicode cho quỹ và mã giao dịch, giữ dấu, chặn trùng tại DB theo shop và chiều tiền. Nếu dữ liệu cũ trùng, dừng và báo nhóm ID. Kiểm tra rollback, nâng từ 001, 002, gửi lại ID cũ và chạy setup hai lần cho mỗi đích thử. Nội dung gốc của 18 bảng khớp trước và sau nâng cấp. Giữ nguyên `shop_live`.
- Nhận đúng 1 nón + 2 bộ (165.000đ) và 1 bộ + 2 nón (135.000đ). Nếu chưa rõ, hỏi lại số lượng. Tách riêng “nơ hồng” và “túi xanh”. Khi đơn đã xác nhận, lưu cả nhóm từ một tin trong một giao dịch. Thử đơn 65.000đ đã cọc 50.000đ, thêm 100.000đ thì còn thu 115.000đ.
- [Kết quả kiểm thử](./KIEM_THU_ORDER_FIX_04.md) đạt 8/8 ở mỗi môi trường, `npm.cmd test` đạt 134/134 và `npm.cmd run test:pg` đạt 70/70, không bỏ qua ca nào. Chrome 375 px và 1366 px đã kiểm tra cả số tiền và dữ liệu ghi cuối cùng.
- [Phiên thực hành 3004](http://127.0.0.1:3004/?phien=1797930132737) dùng `shop_practice` 003. Đã phát 6 tin cho 5 khách mẫu, chưa tạo đơn hoặc thu tiền. Giữ nguyên các cổng 3000–3003. Chưa xác minh LIVE thật, giao dịch thật hoặc máy in vật lý. Chưa triển khai STOCK-01.

### 22/12/2026 · STOCK-01 · Chờ chủ shop nghiệm thu

- Từ `4d71679`, thêm migration [004_stock](../migrations/004_stock.sql), kho theo shop và SKU, kiểm kê đầu kỳ, chứng từ nhập, phân bổ phí, nợ nhà cung cấp, điều chỉnh, giữ và giao nhận theo dòng xuất. Kiểm tra, ghi đơn và giữ trong cùng giao dịch. Cọc, hoàn tiền và in không làm xuất hàng. Giá vốn chưa rõ được để trống.
- Sao lưu và phục hồi `shop_tests` 003 sang `da_banhang_stock01_test` mới. Mã băm nội dung 18 bảng cũ khớp trước và sau nâng. Setup hai lần và kiểm tra `shop_tests`, `shop_practice` đạt 004. Không đổi hai DB gốc. `shop_live` vẫn 001, máy chủ 3000–3004 giữ nguyên. Sau LIVE cần dừng ghi, sao lưu, thử phục hồi, nâng riêng `--live`, kiểm tra số liệu rồi mới chốt đầu kỳ thật.
- Baseline 134/134. Sau sửa, FIX-04 đạt 8/8, bộ chung 148/148, `test:pg` 84/84. [Báo cáo chi tiết](./KIEM_THU_STOCK_01.md) đối chiếu 20/20 tình huống. Hai phòng tranh bộ cuối chỉ một đơn giữ được. Gây lỗi giữa giao dịch không làm thay đổi đơn hoặc cọc. Xuất 2 bộ giữ vốn 140.000đ, nhập sau đạt bình quân 73.000đ, hoàn một bộ đúng vốn 70.000đ.
- [Phiên thực hành](http://127.0.0.1:3005/?phien=1797933410770475) có 3 SKU, 4 tin, lúc bàn giao chưa có đơn, tiền hoặc chứng từ kho. Bấm **Thử quản lý kho** để làm lại với shop thử khác. Khi gặp “2 nón mây + A01 hồng 90”, sửa lượng và đối chiếu giá từng nón 35.000đ. Dùng “N01 x2” để tránh hiểu nhầm giá.
- B ở `parallel/fin-calculations` có mã và hướng dẫn trong `lib/finance`, kiểm thử `tests/finance` đạt 32/32. C ở `parallel/web-preview` có [bản Mây Nhỏ](http://127.0.0.1:3011/), 14 ảnh và hướng dẫn trong `storefront-preview`, đạt 13/13. Cả hai worktree nằm trong `.runtime/worktrees`, cùng mốc nền, chỉ dùng dữ liệu giả, chưa tích hợp. Chưa chuyển sang FIN-01, WEB-01, thanh toán hoặc đối soát COD.
- Chủ shop kiểm tra số thực đếm, hàng giữ, hàng ngoài shop, chứng từ và giá vốn. Chưa đối chiếu kho thật hoặc kiểm tra giao nhận, thu tiền và TikTok LIVE thực tế trong lượt này.

### 23/12/2026 · STOCK-01 FIX-01 và thử nghiệm tài chính độc lập

- A xuất phát từ `main` tại `30a1d1e`. Theo [gói kiểm thử](./Prompt_STOCK_FIX_01_FIN_GUARD.md), đã tái hiện S3, S1, S1b và S2 ngày 22/12. Cả PGlite và PostgreSQL đạt 2/6 trước sửa, 6/6 sau sửa. Khóa SKU từ nháp, đối chiếu biến thể cũ trước giữ hoặc giao. Chặn nhập trùng nguồn nợ đầu kỳ và cho nhận lô thực về sau có căn cứ. Theo dõi riêng vốn hàng thường và hàng hoàn.
- Hai tab cho thấy khoản 50.000đ đến sau khi nhả hàng vẫn được ghi. Đơn có cảnh báo, cần xử lý trước khi giao. Đơn thứ hai giữ nguyên bộ cuối. Đã thử cả trường hợp nhận đủ 65.000đ.
- [Báo cáo, truy vấn và cách thử](./KIEM_THU_STOCK_01_FIX_01.md) ghi 165/165 bộ chung, 101/101 bộ PostgreSQL, 8/8 FIX-04 và 20/20 tình huống STOCK, có ca trùng nhau. Chrome 375 và 1366 px. Không bỏ qua ca nào. Các lượt hoàn chỉnh được chạy lại sau khi Windows khởi động lại.
- Dùng riêng `da_banhang_stockfix01_test` với hai schema 004. Đối chiếu chỉ đọc 137 shop đã chốt trong `shop_tests`, chỉ có bốn cảnh báo từ dữ liệu tái hiện trước sửa. Giữ nguyên các bản ghi cần đối chiếu. Chưa thay đổi kho bán hay DB thực hành cũ.
- [Phiên kho 3006](http://127.0.0.1:3006/?phien=1797988972828561) đã mở với 4 tin, 3 SKU, 0 nháp, 0 đơn, 0 khoản thu và 0 chứng từ kho. Chưa nghiệm thu thực tế.
- B ở `parallel/fin-calculations` trên nền `87cfc15`. Chặn vượt tổng vốn hàng đang giao và dữ liệu trả một phần đưa vào nghiệp vụ trả toàn đơn. Ca gói từ 2/4 lên 4/4, 32 ca cũ và 10 ca biên đều đạt. Xem `lib/finance/README.md` trong worktree B. Chỉ dữ liệu mẫu. Giữ riêng WEB. Chờ thống nhất cọc dư, duyệt hoàn theo dòng, thực chi, COD, số dư đầu kỳ và phí nhập trước tích hợp.

### 23/12/2026 · PRINT-02 tích hợp PRINT-01

- Từ `main 5a7b8d4`, thêm [migration 005](../migrations/005_print.sql) cho cài đặt và hàng đợi. Đơn mới ghi một yêu cầu tự in trong giao dịch xác nhận sau xử lý kho. Bộ gửi chạy sau commit, có đối chiếu khi mất phản hồi, không tự phát lại lệnh chưa rõ kết quả. Giữ xem bill, in trình duyệt, PDF và phiếu soạn hàng riêng.
- Sửa hủy đơn còn thời hạn giữ, tạm dừng khi máy mất hoặc driver đổi, và đối chiếu lệnh lỗi sau khi Windows cấp mã. Bổ sung kiểm thử hai tab, hai bộ xử lý, khởi động lại, hết giấy, lỗi Spooler, quyền theo shop, bản in lại và 58/80 mm.
- Dùng riêng `da_banhang_print02_test`. Hai lần setup và kiểm tra bằng role ứng dụng đạt 005 cho `shop_tests` và `shop_practice`. Mã băm của 852 dòng thuộc 28 bảng cũ khớp trước và sau nâng từ 004. Không sửa `.env` hoặc `shop_live`. Chưa triển khai bán thật, không ghép FIN hoặc WEB.
- `npm.cmd test` đạt 191/191, `npm.cmd run test:pg` đạt 122/122, không bỏ qua, không cộng hai bộ. Tiêu chí 04.8 ban đầu thiếu mã lỗi dù chỉ ghi một khoản, sau đó đạt cả 5 lần riêng và bộ hồi quy. Đã giới hạn hai tệp kiểm thử chạy đồng thời. [Kết quả, lỗi đã sửa và danh sách tệp](./KIEM_THU_PRINT_02.md).
- Sau khi điều chỉnh thứ tự đóng Chrome và máy chủ thử, chạy lại riêng 4/4 ca trình duyệt PRINT, tất cả đạt và tự kết thúc. Trình duyệt bàn giao đã mở đúng nháp, hiển thị **Tự in khi xác nhận · Đang bật**.
- Đã build bộ gửi GDI Windows và tiện ích thử chỉ đọc. Spooler chạy, 2 máy ảo bị chặn, 0 máy đủ điều kiện. Đã chạy 28 kịch bản GDI mô phỏng và kiểm tra 6 ảnh. **Chưa kiểm chứng máy thật**, chưa gửi lệnh in vật lý.
- Mở [nháp DH000002 trên 3008](http://127.0.0.1:3008/?phien=1797995214620975) sẵn sàng xác nhận bằng máy mô phỏng 80 mm. Đơn đối chiếu DH000001 tự in đúng một bill 240.000đ. Ghi cọc 50.000đ không thêm bill, bản chủ động in lại còn thu 190.000đ. [Lượt nghiệm thu tại shop](./PRINT_02_MAY_IN.pdf) còn chờ thiết bị. Dừng ở PRINT-02.

### 23/12/2026 · PRINT-02 FIX-01 · Chờ kiểm chứng máy thật

- Áp dụng [gói FIX-01](./TikTok_PRINT_02_FIX_01.zip) trên `1a796f0`. Bản vá khớp đủ bốn tệp `lib/orders/manager-socket.js`, `public/management.js`, `public/printer.js` và `tests/print-browser.test.js`. Chỉ báo thay đổi sau khi lưu hoặc tạm dừng thành công trong cùng shop. Tab mở nháp đọc lại cấu hình mà vẫn giữ thông tin đang nhập. Khi bấm xác nhận, ứng dụng đối chiếu lại kể cả khi mất sự kiện.
- Tái hiện cả ba lỗi trên mã gốc. Sau vá, 3/3 ca tập trung đạt. `npm.cmd test` đạt **194/194** sau một lần chạy lại do ca FIX-03 chờ ô Bán hàng quá 5.500 ms. `npm.cmd run test:pg` đạt **125/125**. Không bỏ qua ca nào. Windows build thành công, 5/5 kiểm thử mô phỏng đạt. Chrome với PostgreSQL bổ sung đạt 5/5, gồm phản hồi về sai thứ tự. Đã kiểm tra phạm vi thông báo bằng bốn kết nối ở hai shop giả. [Chi tiết kiểm thử](./KIEM_THU_PRINT_02.md#kiểm-thử-print-02-fix-01).
- Dùng Node 24.24.0 và PostgreSQL 17.9. Biến `PGTESTDATABASE` của tiến trình trỏ đến `da_banhang_print02_test`, hai schema thử đạt 005. Không thêm migration, không thay đổi `.env`, không truy cập DB bán. Chạy `npm.cmd run practice` với `PRACTICE_PORT=3010`. Giữ nguyên các tiến trình 3006 và 3008.
- [Phiên thực hành trên cổng 3010](http://127.0.0.1:3010/?phien=1798000696588366) có nháp DH000003 đã lưu liên hệ giả. Khi chuẩn bị, máy mô phỏng 80 mm đang tạm dừng. Mở hai tab trên cùng cổng. Chưa thử thiết bị vật lý, chưa triển khai bản bán hoặc đẩy Git. Còn [nghiệm thu một đơn giả trên giấy tại shop](./PRINT_02_MAY_IN.md).

### 23/12/2026 · FIN-01, WEB-01, PAY-01 và REPORT-01 · Chờ kiểm chứng thực tế

- **Tích hợp.** Tạo `integration/shop-phase-3` từ `102173f`. Dùng lại bộ tính FIN `8a3f253` và giao diện WEB `b8d4028`. Ba nhóm phát triển song song, ghép vào [ứng dụng quản lý](../public/desk/) chung. Các bản nguồn và máy chủ cũ được giữ riêng. Xem [quy ước](./PHASE_3_CONTRACTS.md) và [hồ sơ kiểm thử, ảnh, hướng dẫn thử một phiên](./KIEM_THU_GIAI_DOAN_3.md).
- **FIN-01.** [Sổ vốn](../lib/finance/README.md) hỗ trợ kiểm kê đầu kỳ một lần, tham chiếu đã tính, tiền và nợ theo chứng từ, điều chỉnh, trả hàng theo dòng, dự toán và trần chi chung cho nhập và rút. Bài 10 triệu khớp 6/6 bước. Cuối bài còn 4.200.000đ tiền và 5.880.000đ hàng. Tài sản ròng 10.080.000đ, lãi tích lũy 100.000đ.
- **WEB-01.** [Cửa hàng](../storefront-preview/README.md) và đơn Zalo dùng chung danh mục, tồn, quản lý đơn và máy in với LIVE. Khách gửi yêu cầu chưa giữ hoặc in. Khi web và LIVE tranh SKU cuối qua hai kết nối, chỉ một đơn giữ thành công. Nhân viên bị giới hạn theo shop đã cấp. Cổng khách tách riêng.
- **PAY-01.** [Thanh toán](../lib/pay/README.md) có vận đơn, đối soát COD nhiều đợt, phí và tiền ròng, hoàn theo chứng từ, chuyển khoản, QR thử và xử lý khoản lệch. Kiểm chữ ký với SDK payOS cục bộ. Đã xử lý trường hợp mã bàn giao khác mã hãng và một phiếu giao thất bại gồm nhiều dòng. Không ghi trùng đợt COD khi gửi lại.
- **REPORT-01.** [Tổng quan](../lib/report/service.js) đọc cùng sổ FIN. Có lọc ngày, tuần, tháng, khoảng tùy chọn, nguồn, phiên và tra chứng từ. Đối chiếu sau mở lại kết nối PostgreSQL và xác minh trên Chrome 375, 1366 px.
- **Vận hành.** Node 24.24.0, PostgreSQL 17.9, `da_banhang_phase3_test` với `shop_tests` và `shop_practice`. Setup hai lượt, kiểm tra migration 009 và quyền ứng dụng. Chạy `npm.cmd run practice:shop`, mở [shop quản lý 3012](http://127.0.0.1:3012/?phien=1798010252214354#report), [cửa hàng 3013](http://127.0.0.1:3013/shop/?trial=1798010252214354) và [bài sáu bước riêng](http://127.0.0.1:3012/?phien=1798010251774200#demo).
- **Kết quả kỹ thuật.** `npm.cmd test` đạt **290/290**. Sau khi thêm ca khách đặt ở 375 px và chủ chốt ở 1366 px trên PostgreSQL, `npm.cmd run test:pg` đạt **209/209**. Cả hai không bỏ qua ca nào. Hai bộ có phần trùng nhau. Nâng từ 005 có đơn và cọc giữ nguyên dữ liệu, không phát sinh bill hoặc bút toán cũ.
- **Chờ chủ shop kiểm tra.** Máy in, bình luận LIVE và QR trên hai cổng mới dùng mô phỏng. Cần kiểm chứng máy in, tài khoản payOS, webhook HTTPS, kênh bán, đối soát với hãng và quy trình phục hồi trước khi triển khai thật. [Danh sách tồn đọng](./TON_DONG_GIAI_DOAN_3.md). Không sửa `.env`, không tác động dữ liệu bán, chưa merge hoặc push.

<a id="cod-fix-01"></a>

### 24/12/2026 · PAY-01 FIX-01 · Kiểm tra mốc COD theo từng lần giao

- **Bản vá.** Áp dụng [Shop_GD3_COD_FIX_01.zip](./Shop_GD3_COD_FIX_01.zip) trên `integration/shop-phase-3` tại `b3b6e79`. [Mã đối soát](../lib/pay/cod.js) kiểm tra cả số còn thu hiện tại và hạn mức nhỏ nhất ở giây nhập bù cùng các lần đối soát đã ghi sau đó. Dùng gốc trước phí, tính cả cọc, hàng trả đã duyệt và khoản hoàn. Máy chủ kiểm tra lại khi ghi trong giao dịch khóa theo shop.
- **Tái hiện và kết quả.** Cả ba ca [kiểm thử COD](../tests/pay/pay.test.js) đều phát hiện lỗi trên mã cũ trong PGlite. Sau vá, lần giao đầu đã thu đủ 120.000đ thì không được thêm chứng từ khác mã cho cùng giây trước lần giao sau. Với 120.000đ đã giao, cọc 50.000đ và gốc 40.000đ có phí 5.000đ, nhận bù tối đa 30.000đ. Nhập 30.001đ bị từ chối bằng `UNMATCHED`. Gửi lại đợt cũ giữ nguyên số dư.
- **Chống ghi một phần.** Ca bổ sung có hai đơn, tổng gốc 360.000đ, phí 15.000đ. Một dòng sai giờ chặn cả đợt kể cả khi gửi phiên bản xem trước hợp lệ. Tiền còn 4.120.000đ và COD còn 360.000đ. Sửa đúng giờ rồi gửi lại cùng chứng từ, tiền lên 4.465.000đ, COD còn 0đ và chỉ có một khoản thực nhận mới.
- **Kiểm thử tại máy shop.** Node 24.24.0, Chrome 159, PostgreSQL 17.9. `npm.cmd run db:check -- --test --practice` xác nhận `da_banhang_phase3_test` có hai schema thử ở 009. Hai ca gốc đạt 2/2. `npm.cmd run test:pg` đạt 212/212, `npm.cmd test` đạt 293/293. Mỗi bộ có 0 lỗi, 0 bỏ qua. Các bộ có ca trùng nhau. Rà soát chỉ đọc trước kiểm thử không thấy chứng từ cũ sai mốc trong dữ liệu thử. Không chạy migration, sửa chứng từ, đổi `.env` hay truy cập DB bán.
- **Vòng vốn.** Sau khi gửi lại đợt COD và rút 20.000đ, còn tiền 4.200.000đ, vốn hàng 5.880.000đ, COD 0đ, tài sản ròng 10.080.000đ và lãi 100.000đ. Rút vốn không tạo thêm chi phí. [Mở kết quả](http://127.0.0.1:3012/?phien=1798082369490298#demo).
- **Thử tại máy.** Chạy `npm.cmd run practice:shop` với `PRACTICE_PORT=3012` và `SHOP_PORT=3013`. [Quản lý](http://127.0.0.1:3012/?phien=1798082369921432#pay?tab=cod&orderId=7) và [cửa hàng](http://127.0.0.1:3013/shop/?trial=1798082369921432) dùng cùng phiên mẫu. Khi bàn giao, DH000005 chờ 240.000đ. DH000007 đã đối soát 120.000đ của lần giao đầu và còn 120.000đ của lần giao thứ hai.
- **Cách kiểm tra.** Chọn cả hai đơn. Điền phí 10.000đ cho VC-01 và 5.000đ cho VC-02, quỹ Ngân hàng, mã mới `COD-LAN-2`, thực nhận 345.000đ. Đặt **Lúc thực nhận** ngày 24/12/2026 lúc 10:19:30 giờ Việt Nam và bấm **Xem trước đối soát**. Phải thấy cảnh báo của DH000007 và không có nút ghi tiền. Dùng mốc 10:19:31 hoặc sau đó theo chứng từ mẫu để xem trước hợp lệ. Dữ liệu thay đổi nếu người thử xác nhận ghi.
- **Sẵn sàng gộp về mặt kỹ thuật.** Chưa merge hoặc push bản vá. [Tồn đọng](./TON_DONG_GIAI_DOAN_3.md) ghi nhận phần hiển thị hạn mức. LIVE, máy in và QR dùng mô phỏng. Chưa kiểm chứng LIVE, giấy in, hãng vận chuyển hay dịch vụ payOS thật.

<a id="gd4-van-hanh"></a>

### 25/12/2026 · Giai đoạn 4 · Vận hành tại shop

- **Mã nền và phạm vi.** Đối chiếu refs, worktree và lịch sử nhánh `integration/shop-phase-3` tại `dfbecfc`. Tạo `integration/shop-phase-4`, giữ nguyên COD FIX-01. Tích hợp theo [prompt](Prompt_Shop_GD4_Van_Hanh_Thuc_Te.md). Giữ nguyên các dịch vụ sẵn có và các migration 001–009. Không tự commit, merge hay push.
- **A.** Tách máy chủ quản lý và khách theo host, thử riêng ở cổng 3022 và 3023. Bản bán và nghiệm thu yêu cầu đăng nhập, xác thực lại quyền máy chủ, ghi nhật ký, giới hạn sai mật khẩu và đóng phiên bị thu hồi. Các lần cập nhật nền không tự kéo dài phiên. Đã bổ sung chẩn đoán tám mục và lệnh tạo chủ tại máy. Hướng dẫn trong [Vận hành](GD4_VAN_HANH.md).
- **B.** Nối [Đầu ca, đơn, LIVE và in](GD4_DON_IN.md), tự cập nhật danh sách, giữ bộ lọc và phần đang nhập. Trong giao dịch xác nhận, kiểm tra lại giá, phiên bản và tồn, giữ hàng và tạo một lệnh cho cả đơn. Chỉ gửi in sau khi ghi thành công. Sửa lỗi đóng phiếu rồi chốt nhanh trên màn hình 375 px. Chờ máy FLive và xác nhận một tờ giấy thật.
- **C.** [Cửa hàng](GD4_WEB.md) chọn biến thể, xem trước và thu nhỏ ảnh, giữ giỏ, tra cứu và mở QR riêng. Thử HTTPS qua proxy cục bộ, kiểm tra Host, Origin, IP khách, đường bị chặn và tắt kênh. Giữ quản lý trên loopback. Chưa có kiểm chứng từ Internet.
- **D.** [Thanh toán và vốn](GD4_TIEN.md) tách cấp QR với nhận tiền, tra lại giao dịch và đối soát thủ công qua cùng khóa chống trùng. COD hiển thị hạn mức tại mốc nhập cùng dư hiện tại, kiểm tra cả đợt và xuất danh sách rà soát. Đối chiếu số đầu kỳ và chốt ngày theo từng quỹ, giữ dấu vết chứng từ muộn. Vòng vốn còn 4.200.000đ tiền, 5.880.000đ hàng, COD 0đ, tài sản ròng 10.080.000đ, lãi 100.000đ.
- **Dữ liệu.** Chỉ dùng PostgreSQL 17.9 trên DB thử. Nâng 009 → 012 và chạy lại, 104 dòng gốc trong 13 bảng đối chiếu không thay đổi. Sao lưu custom, kiểm tra SHA-256, thử phục hồi vào DB mới, đối chiếu đủ 49 bảng gồm ảnh, đơn, tồn, sổ và liên kết. Chặn bản hỏng, tên đích bán và DB đã có. Lịch Windows chỉ xem trước. Chưa kiểm chứng ổ thứ hai độc lập.
- **Kiểm thử.** Ba ca COD nền đạt 3/3. Bộ PostgreSQL đạt 232/232, mặc định 313/313, nghiệm thu trình duyệt và phục hồi mỗi bộ 1/1, không cộng gộp ca trùng. Tái hiện Chrome mở trước kết nối chưa gửi HTTP, sửa khi tắt ứng dụng và thử mở lại. Kiểm tra với hai tab quản lý, đơn web 120.000đ, phí 10.000đ, tiền tăng 110.000đ, lãi tăng 50.000đ. Sau khi mở lại còn đúng một bill và một phân bổ.
- **Bàn giao.** [Bằng chứng và điều kiện mở bán](KIEM_THU_GIAI_DOAN_4.md). Có thể thử tại máy và xem xét gộp mã. Trạng thái vẫn là **Chờ kiểm chứng thực tế** tới khi chủ shop xác nhận từng nhóm. Chưa bật bán thật, lịch sao lưu, DNS, webhook, in giấy hoặc chuyển tiền.

<a id="gd4-fix-01-qr"></a>

### 28/12/2026 · Giai đoạn 4 · FIX-01 QR

- Trên `integration/shop-phase-4` tại `2907dd9`, tái hiện 2/3 ca lỗi trên cả PGlite và PostgreSQL. Biên nhận tay đã đủ tiền nhưng QR còn báo hết hiệu lực. Áp dụng [bản vá](Shop_GD4_FIX_01_QR.zip), giữ nguyên migration 012. Sau khi xác minh khớp duy nhất một biên nhận, đánh dấu QR đã nhận và chỉ đóng cảnh báo thiếu webhook tương ứng. Giữ lịch sử chống lặp, không cập nhật hàng loạt sự kiện cũ.
- Thử đơn 240.000đ và đơn cọc 50.000đ còn 190.000đ. Gửi lặp và tra đồng thời đều giữ nguyên tiền, phiên bản đơn, tồn và số bill. Khác quỹ, khác đơn, sai tiền, chứng từ cũ, sửa đơn, hủy, hoàn và quá hạn đều không tự xác nhận.
- Sửa thêm trang khách đang mở ngừng cập nhật khi mã bị ẩn và số cảnh báo cũ trên trang quản lý. Chrome 375 px xác nhận cả [tra đơn](anh_giai_doan_4/qr-fix-order-375.png) và [QR riêng](anh_giai_doan_4/qr-fix-link-375.png) hiện **Shop đã nhận tiền**, không còn nút thanh toán khi đang mở và khi mở lại.
- [Báo cáo kiểm thử](KIEM_THU_GD4_FIX_01_QR.md) ghi nhận 5/5 ca nghiệp vụ trên từng hệ quản trị, 1/1 ca Chrome riêng, 238/238 PostgreSQL, 319/319 mặc định, 1/1 nghiệm thu QA và 1/1 phục hồi khớp 49 bảng. Không lỗi, hủy hay bỏ qua. Không cộng gộp các bộ có ca trùng nhau.
- **Đạt nghiệm thu kỹ thuật**, đủ điều kiện gộp fast-forward nếu lịch sử cho phép. Chỉ dùng DB thử và QA riêng trong khi kiểm thử. Các dịch vụ thật vẫn **Chờ kiểm chứng thực tế** theo [quy trình vận hành](GD4_VAN_HANH.md).

<a id="ux-01"></a>

### 29/12/2026 · UX-01 · Chờ kiểm chứng thực tế

- Triển khai trong worktree `ux/UX-01` từ `main` tại `cb2ea5d`. Giữ nguyên nhánh chính, dữ liệu cũ và cấu hình bán. PostgreSQL 17.9 thử tại 127.0.0.1 cổng 55481. Chỉ chạy [Quản lý thử](http://127.0.0.2:3122/) và [Web thử](http://localhost:3123/shop/). Chưa commit, đẩy, gộp hay mở bán.
- Sáu mục cho chủ shop. Mở thẳng Việc hôm nay, thống nhất đơn web, LIVE, Zalo và nhập tay, giữ thao tác và bộ lọc theo ngữ cảnh. Tích hợp vận đơn, bàn giao, nhận trả, kiểm, duyệt, hoàn và đối soát. Tồn kho mở mặc định, có ma trận SKU, nhập theo lô, xem trước đăng web, sổ nguồn, năm quỹ và chốt ngày.
- Migration 013 giữ lịch sử 012, lưu chính sách cọc theo phiên bản, thời điểm giữ và xác nhận web, tác vụ QR bền vững và phiên bản bill khi lấy lệnh. Bản thử dùng mức 50.000đ. Quy trình web đã nhập đủ đến khi thấy QR giảm từ 3 lượt khách và 6 lượt shop xuống 1 lượt khách. Chốt chat một lần, tự in theo cấu hình. Chuyển khoản local cần chủ shop so báo có. Không cấp mã phần COD.
- Bài 240.000đ nhận cọc 50.000đ, thu hộ 190.000đ, phí 20.000đ, thực về 170.000đ, tiền tăng 220.000đ. Đối chiếu kho mẫu 10 bộ, vốn 620.000đ, bình quân 62.000đ, nợ nhà cung cấp 140.000đ. Đã sửa kiểm tra quyền sát commit, QR khuất trên điện thoại, nhả tồn khi hết giữ, kiểm tra hóa đơn trước in và thời điểm đọc mã đơn trên trình duyệt.
- Hồi quy **354/354** mặc định và **273/273** PostgreSQL, gồm 33 bài UX-01 mỗi bộ. Nghiệm thu GD4 cũ **1/1**, phục hồi **1/1** đối chiếu 51 bảng. Xác minh riêng bản sao nghiệm thu UX-01. Đã thử Chrome 375 và 1366 px với chủ, nhân viên và khách. Bản thử không chứng minh hiệu lực trên máy in vật lý, FLive, kênh TikTok thật, ngân hàng, payOS thật, hãng vận chuyển hay HTTPS công khai.
- [Hướng dẫn tại quầy](UX_01_BAN_HANG_NHANH.md) · [PDF A4](UX_01_BAN_HANG_NHANH.pdf) · [Bài thử 5 phút, số liệu và ảnh](UX_01_KIEM_THU.md). Dừng ở bản nghiệm thu UX-01.

<a id="ux-01-fix-01"></a>

### 29/12/2026 · UX-01 FIX-01 · Ghi tiền thực nhận và tiếp tục đơn hết hạn

- Từ [ux/UX-01 tại 8bc64aa](https://github.com/lengocquy12/da_banhang/commit/8bc64aa28eb38f8f1894585af62c37fa48879f06), thực hiện [yêu cầu FIX-01](Prompt_Tiem_Sua_Kid_UX-01_FIX-01.md). Đợt đầu tái hiện 6 lỗi trong 8 ca dịch vụ và lỗi nhập số tiền trên cả hai khổ màn hình. Số cọc thiếu từng giới hạn cả số thực nhận. Đơn đã nhận một phần vẫn giữ hàng khi hết hạn nhưng thiếu trạng thái đối chiếu và thao tác tiếp tục.
- Chủ shop ghi một biên nhận theo mỗi báo có hợp lệ, có thể ghi thêm trong **Khác** trước giao. Giao dịch lệch 1đ phải đối chiếu. Chỉ ghi lý do chưa đóng cảnh báo. Tiền vượt số còn nợ được lưu để kiểm tra riêng. Hãng chỉ thu số còn lại. Sau khi đã in, tiền đổi có cảnh báo, chặn giao với vận đơn sai kể cả khi cần đổi về 0đ.
- **Cần đối chiếu** nêu số nhận, số thiếu, hạn và hàng đang giữ. **Tiếp tục đơn** kiểm tra tồn, yêu cầu cũ và giờ nhận tiền. Chủ shop phải xác nhận riêng nếu tiền về muộn. Khi chưa nhận nốt, chỉ giữ thêm có thời hạn và phát một mã cho phần thiếu nếu mã cũ đã dừng an toàn. Hủy thì ghi nghĩa vụ hoàn theo chứng từ gốc. Khách không phải chọn phương thức mới, quy trình chốt và in thường ngày giữ nguyên.
- Sửa thêm trường hợp tra payOS làm mất số thực nhận, hạ giá để vượt đối chiếu, báo cáo cuối ca thiếu đơn cọc dở và tab khách ngừng cập nhật khi đủ cọc hoặc hết hạn. Thử giữ tiếp ngay trên trang tra đơn, QR cũ vẫn vô hiệu. Kiểm tra đơn 240.000đ trả trước 50.000đ và 80.000đ, sau phí 20.000đ cả hai đều tăng tiền trong sổ đúng 220.000đ.
- Hồi quy mặc định **384/384** và PostgreSQL 17.9 **303/303**, mỗi bộ có 30 bài FIX-01. Nghiệm thu **1/1**, phục hồi **1/1** khớp 51 bảng. HTTPS nguyên bản **2/2** cả trước và sau sửa, chưa tái hiện `ERR_EMPTY_RESPONSE`. Không lỗi, hủy hoặc bỏ qua ở lượt cuối. [Kết quả, lệnh và ảnh 375/1366 px](UX_01_FIX_01_KIEM_THU.md) · [Hướng dẫn nhanh một trang](UX_01_BAN_HANG_NHANH.pdf)
- Giữ nguyên migration 013. Không đổi `.env`, DB bán hoặc phiên nghiệm thu cũ. Bản sửa trong worktree riêng, chưa commit, đẩy, gộp vào `main` hoặc triển khai. Chờ kiểm chứng thực tế với máy in, ngân hàng, payOS, kênh bán và hãng giao hàng.

<a id="ux-01-fix-02"></a>

### 29/12/2026 · UX-01 FIX-02 · Giữ đúng tiền và COD sau khi hết hạn giữ hàng

- Từ [6a3e91b](https://github.com/lengocquy12/da_banhang/commit/6a3e91bb7876e111bf328a5526afae15249ad41e) trên `ux/UX-01`, tái hiện đủ 4 lỗi `DEPOSIT` trong [prompt](Prompt_Tiem_Sua_Kid_UX-01_FIX-02.md) trên cả PGlite và PostgreSQL 17.9. Thử diff đi kèm đạt 9/10 ca mở rộng, còn sót báo có thiếu webhook. Kiểm tra thêm đơn miễn phần cọc còn lại, hoàn một phần, hạn gốc khi báo có đến sau và tab chủ shop không thấy khoản thứ hai.
- Đơn Zalo, nhập tay và bình luận đã nộp đủ cọc, còn giữ đủ hàng, không còn đối chiếu thì nhận được khoản trả thêm sau mốc cũ. Bảo toàn dữ liệu cũ, chỉ xử lý hạn trong giao dịch có khóa. Đơn 240.000đ đã cọc 50.000đ nhận thêm 30.000đ còn COD 160.000đ. Nhận nốt 190.000đ thì sổ thu 240.000đ, hai biên nhận, một bill. Vận đơn cũ bị chặn đến khi lưu lại 0đ.
- Web vẫn giữ hàng và khóa soạn, giao, nhắc chuyển và tự in khi còn chứng từ chờ đối chiếu. Dùng giờ tiền về để xác minh từng khoản, kể cả thứ tự ngược. Hai khoản 50.001đ thì COD 139.998đ. Nếu xác minh một khoản không thuộc đơn, COD 189.999đ. Thử hai tab, báo lặp, nhả hàng đúng một lần và ba tình huống chờ hết một phút trên cả hai hệ.
- Đối chiếu [báo cáo và sáu ảnh](UX_01_FIX_02_KIEM_THU.md) của chủ shop, nhân viên và khách tại 375 px và 1366 px. Cập nhật [hướng dẫn tại quầy](UX_01_BAN_HANG_NHANH.pdf). Ba schema thử ở migration 013, HTTPS gốc 2/2, hồi quy mặc định **399/399**, PostgreSQL **318/318**, nghiệm thu 1/1, phục hồi 1/1 khớp 51 bảng. Không có ca lỗi, hủy hoặc bỏ qua ở lượt cuối. Đạt điều kiện kỹ thuật để đề nghị gộp. Chưa gộp, chưa triển khai. Giữ nguyên cấu hình và DB bán.

<a id="payos-nhieu-khoan"></a>

### 29/12/2026 · payOS · Một lần tra có nhiều giao dịch

- Đã gộp UX-01, FIX-01 và FIX-02 bằng fast-forward vào `main` tại [0d42ea0](https://github.com/lengocquy12/da_banhang/commit/0d42ea042186fdd1cf83df420c95337d3f236185). Theo [prompt nhiều khoản](Prompt_Tiem_Sua_Kid_PAYOS_Doi_Chieu_Nhieu_Khoan.md), tái hiện trên PGlite và PostgreSQL 17.9 trường hợp phản hồi đã ký có GD-A 20.000đ và GD-B 30.000đ nhưng chi tiết đơn chỉ thấy một cảnh báo tổng 50.000đ.
- Tra tay và tra nền kiểm tra cả phản hồi rồi giữ từng giao dịch để chủ shop đối chiếu. Trạng thái PAID không tự ghi tiền cho bảng kê nhiều dòng. Cảnh báo tổng cũ chỉ được thay khi có đủ bằng chứng của đúng yêu cầu, có người xử lý, thời điểm và liên kết tới các dòng mới. Chặn xác nhận nếu chữ ký, thông tin nhận tiền, số tổng hoặc chứng từ giữa hai lượt tra không khớp.
- Ưu tiên nối đúng chứng từ đã ghi tay. Giữ riêng quyết định không thuộc đơn và xác nhận tiền về muộn. Thử hai tab, webhook lặp, thứ tự đảo, ba khoản và chờ qua hạn một phút. Đơn web 240.000đ nhận 20.000đ rồi 30.000đ có đúng hai biên nhận, COD 190.000đ và một bill tự động. Khi còn khoản chưa rõ, không cấp QR, nhắc khách, nhả hàng, soạn, giao hoặc tự in web. Đã lưu vận đơn thì phải sửa số thu hộ trước khi giao.
- Chrome 375 px và 1366 px đã kiểm tra chủ shop, nhân viên, khách và nút tra lại. [Báo cáo, sáu ảnh và các tệp thay đổi](PAYOS_NHIEU_KHOAN_KIEM_THU.md) · [Hướng dẫn tại quầy](GD4_TIEN.md#nhận-tiền). Chỉ dùng cổng mô phỏng, tài khoản giả, máy in giả lập và DB thử. Giữ nguyên migration 013 và dữ liệu bán. Chưa triển khai thực tế.
- Đạt **18/18 ca mới** trên cả PGlite và PostgreSQL 17.9. Đã sửa cả trường hợp lỗi tái diễn sau một lần tra đúng và đổi mã giao dịch khi webhook tới trước bảng kê. Hồi quy mặc định **417/417**, PostgreSQL **336/336**, đồng hồ FIX-02 chạy riêng **4/4**, nghiệm thu **1/1**, phục hồi **1/1** khớp 51 bảng, 10 đơn và 7 phân bổ. Không có ca lỗi, bị hủy hoặc bỏ qua ở lượt cuối.

<a id="go-live-01"></a>

### 30/12/2026 · GO-LIVE-01 · Quản lý tại máy và chuẩn bị payOS

- Xác minh [feb096f](https://github.com/lengocquy12/da_banhang/commit/feb096f6956f03ab7d398bdb5dadb01881b48c76) đã có trên `main`. Bản phát hành và bản kiểm thử cùng SHA, giữ bản tương thích 012 và cấu hình cũ riêng ngoài Git. Không cần gộp hay đẩy lại mã nguồn.
- Kiểm thử độc lập **417/417** PGlite, **336/336** PostgreSQL 17.9, trong đó nhiều khoản **18/18** mỗi hệ. Đồng hồ FIX-02 **4/4** và bài bổ sung HTTPS với cửa hàng đóng **1/1** trên mỗi hệ. Nghiệm thu **1/1**, phục hồi thử **1/1**. Chrome 375 và 1366 px, máy in mô phỏng và thông báo ký thử. Chưa gọi payOS thật.
- Khi chủ shop xác nhận ngừng ghi, đã sao lưu 012, thử phục hồi đủ 49 bảng và diễn tập nâng bản sao. Nâng 013 trên DB bán, kiểm tra quyền, dữ liệu 48 bảng cũ ngoài lịch sử giữ nguyên, hai bảng mới trống. Đã sao lưu 013, kiểm tra hai bản và phục hồi đúng cặp dump và manifest, khớp 51 bảng. Mở một tiến trình quản lý tại máy, giữ tài khoản chủ hiện có.
- **Chưa sẵn sàng cho khách.** Đã chuẩn bị mẫu riêng và lệnh kiểm tra tại máy. Bước đầu là tạo kênh thu payOS. Còn chờ HTTPS, giới hạn PostgreSQL ở máy cục bộ, ID số chủ LIVE, kiểm kê kho và quỹ, thử giấy, xác minh webhook và một giao dịch thật có kiểm soát. Xem [biên bản bàn giao](GO_LIVE_01_payOS.md).
