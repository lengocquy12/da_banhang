# Giai đoạn 4 · Báo cáo nghiệm thu tại máy

**Cập nhật ngày 28/12/2026** · [FIX-01 QR sau khi nhập tay chuyển khoản](KIEM_THU_GD4_FIX_01_QR.md) ghi riêng kết quả hồi quy và ảnh hai trang khách ở khổ 375 px. Các số liệu bên dưới thuộc lần nghiệm thu ngày 25/12.

**25/12/2026 · Chờ kiểm chứng thực tế**. Đã tích hợp trên `integration/shop-phase-4` từ [dfbecfc · COD FIX-01](https://github.com/lengocquy12/da_banhang/commit/dfbecfc890762b5f8edc9243b559ee36a7c80c04) của `integration/shop-phase-3`. Đã kiểm tra refs, worktree, trạng thái và quan hệ tổ tiên. Chưa commit, gộp hoặc push. [Yêu cầu](Prompt_Shop_GD4_Van_Hanh_Thuc_Te.md) · [Bài thử 10 phút](GD4_VAN_HANH.md) · [Nhật ký](ROADMAP_Shop_Tre_Em.md#gd4-van-hanh).

## Phạm vi đã chạy

Windows, PowerShell, Node 24.24.0, Chrome ở 375 và 1366 px, PostgreSQL 17.9 trên localhost. Bản mặc định dùng PGlite cho các ca DB trong bộ thông thường. Các bài PostgreSQL và QA chạy trên máy thật với dữ liệu tổng hợp. LIVE, QR và máy in dùng mô phỏng. HTTPS dùng proxy và chứng thư cục bộ. Không đọc hoặc ghi DB bán, thay `.env`, chuyển tiền, gửi tin, in ra giấy, đăng ký webhook hoặc mở mạng công khai.

| Lệnh | Đạt | Lỗi | Bỏ qua | Kết quả |
|---|---:|---:|---:|---|
| Ba ca COD gốc theo mẫu tên dưới đây | 3 | 0 | 0 | Giữ nguyên FIX-01 |
| `npm.cmd run test:pg` | 232 | 0 | 0 | Nền 212 ca, có thêm 20 ca so với báo cáo trước |
| `npm.cmd test` | 313 | 0 | 0 | Nền 293 ca, gồm trình duyệt, mô-đun, giao dịch và hồi quy |
| `npm.cmd run test:trial` | 1 | 0 | 0 | Đăng nhập, LIVE giả, web di động, hai tab, in, kho, giao, COD, đăng xuất, mở lại, chốt ngày |
| `npm.cmd run test:recovery` | 1 | 0 | 0 | Đọc bản thứ hai, so sánh trên DB mới, chặn bản hỏng và đích cấm |

Các bộ có ca giao nhau, không cộng thành tổng số tình huống độc lập. Kết quả là những lượt hoàn tất sau sửa lỗi. Bản bàn giao chạy ở [quản lý](http://127.0.0.2:3022/) và [cửa hàng](http://localhost:3023/shop/), cùng `shop_nghiemthu`. Hai trang trả HTTP 200. Chẩn đoán đạt 8/8 mục trên bản nghiệm thu, kể cả sao lưu đã thử phục hồi. Đây là trạng thái của môi trường thử.

## Mười tình huống theo prompt

| Ca | Bằng chứng tại máy | Kết quả |
|---|---|---|
| 01 · Phân quyền | [Tài khoản và phiên](../tests/phase4/access.test.js). Hai shop, hai vai trò, hai tab. Kiểm tra Host, Origin, CSRF, sai mật khẩu, thay quyền, khóa, hết hạn và thu hồi. Không dùng mã thiết bị cũ để quản lý. Nhân viên không truy cập tiền và giá vốn. Cookie quản lý vắng mặt ở host khách. Tab cũ trở về đăng nhập, socket bị đóng. | Đạt |
| 02 · Xuyên suốt | [Nghiệm thu qua Chrome](../tests/phase4/trial.pg.js) và [đơn đa kênh](../tests/phase4/orders.test.js). Khách chọn A01-H-100 giá 120.000đ. Quản lý thấy đơn mới không cần tải lại. Trước xác nhận chưa xếp in. Sau xác nhận có một giữ hàng, một bill giả lập, giao đủ và nhận 110.000đ sau phí 10.000đ. Lãi tăng 50.000đ. Đã kiểm tra nháp Zalo, LIVE nhiều món và mở báo cáo. | Đạt |
| 03 · Món cuối | [Đơn và in](../tests/phase4/orders.test.js). Web và LIVE tranh SKU cuối. Một bên giữ được. Đơn thiếu vẫn là nháp, không giữ một phần, không có bill. Thử lại cùng mã yêu cầu, đổi giá và thao tác ở hai tab. | Đạt |
| 04 · COD hai lần giao | [Bộ COD](../tests/pay/pay.test.js). Món đầu đã thu 120.000đ. Chặn nhận lần nữa với mã khác ở giây giao đầu. Còn 120.000đ sau giao thứ hai. Nhập đúng mốc mới được ghi. | Đạt |
| 05 · Cọc và phí | Trên giá 120.000đ, đã cọc 50.000đ và phân bổ 40.000đ gốc, phí 5.000đ. Nhập bù đúng 30.000đ được, 30.001đ bị chặn. Sai một dòng trong đợt hai đơn, số dư và quỹ giữ nguyên. | Đạt |
| 06 · Đồng thời | Hai yêu cầu có mã khác nhau cùng được xem trước nhưng chỉ một lần ghi 120.000đ. Thời điểm UTC và UTC+7 tương đương. Đã thu 119.999đ thì chỉ còn 1đ. Cả hai ca có trong bộ chạy chung. | Đạt |
| 07 · QR và biên nhận | [Bộ thanh toán](../tests/pay/pay.test.js). Mất phản hồi, tra theo mã đã lưu, chữ ký sai, sai tiền, thông báo lặp, chuyển khoản tay đồng thời với webhook, thay đổi cọc, mã cũ và tiền muộn. Không ghi hai biên nhận. Trang quay về chỉ đọc, chứng từ cần xem lại không tự tăng quỹ. | Đạt với cổng mô phỏng và SDK tại máy |
| 08 · Vòng vốn | 10 triệu, mua 100 món giá 60.000đ, giao 2 món giá 120.000đ, thu gốc 240.000đ, phí 20.000đ rồi rút 20.000đ. Kết quả tiền **4.200.000đ**, hàng **5.880.000đ**, COD **0đ**, tài sản ròng **10.080.000đ**, lãi **100.000đ**. Đã thử riêng trả hàng, hoàn tiền, kiểm đếm lệch và chứng từ ghi muộn. | Đạt |
| 09 · Sự cố | Ngắt kết nối, mất phản hồi sau khi ghi, hủy lệnh chờ, đổi tự in giữa tab, kết nối mở sẵn và khởi động lại. Đơn thử giữ đúng một bill và một phân bổ. Tắt web vẫn nhập Zalo. [Phục hồi](../tests/phase4/recovery.pg.js) kiểm tra 49 bảng mà không khởi động tiến trình ngoài. | Đạt tại máy |
| 10 · Website | [Kiểm thử HTTPS](../tests/web/edge.test.js). Tên miền thử `shop.example.test`, IP khách sau một proxy, sai Host và Origin bị chặn, giới hạn theo IP. Trình duyệt di động gửi giỏ, mở liên kết riêng và QR. URL HTTPS của khách không trỏ localhost. Chặn quản lý, Socket.IO và dữ liệu nội bộ. | Đạt cục bộ. Chưa có Internet hoặc 4G |

## Nâng cấp và diễn tập dữ liệu

Đã khởi tạo `da_banhang_phase4_test` ở 009 với dữ liệu giả có đơn, cọc 50.000đ, tồn, lịch sử in, COD và giao dịch. So sánh số dòng và dấu kiểm dữ liệu 13 bảng nghiệp vụ trước và sau khi chạy 010 → 011 → 012, chạy lại lần hai. Giữ nguyên **104 dòng**. Các schema `shop_tests`, `shop_practice` và `shop_acceptance` kiểm tra đúng role ứng dụng và 012. Không thử nâng DB bán.

Các mốc dưới theo giờ Việt Nam ngày 25/12/2026. Thời gian đo phục hồi gồm khởi tạo đích, nạp dữ liệu, đối chiếu và cô lập tác vụ. Mỗi lần dùng DB mới. Không dùng thời gian trên tập nhỏ làm cam kết cho quy mô thực.

| Nguồn | Bắt đầu → sao lưu xong → đối chiếu xong | Kích thước | Phục hồi | Đích và kết quả |
|---|---|---:|---:|---|
| Nghiệm thu cho chủ shop | 11:23:41,824 → 11:23:42,691 → 11:23:48,034 | 145.586 byte | 4,232 giây | `da_banhang_restore_1798172623802_b337950a` · 2 nháp, 8 SKU, khớp 49 bảng |
| Thực hành nâng từ 009 | 11:26:35,673 → 11:26:37,437 → 11:26:40,444 | 153.801 byte | 2,957 giây | `da_banhang_restore_1798172797487_c5684d1c` · 3 shop, 4 đơn, 11 SKU, 1 ảnh, 2 phân bổ |
| QA từ bản sao thứ hai | 11:46:06,349 → 11:46:07,052 → 11:46:09,657 | 156.584 byte | 2,563 giây | `da_banhang_restore_1798173967094_f2683a4b` · 6 đơn, 4 phân bổ, khớp 49 bảng |

Bản QA trên có SHA-256 `83bf28ba9d4ad73f3f1c176adc79399950ea977df21de1a46e65eff626fdc8d3`. Hồ sơ riêng từng bản ghi đầy đủ dấu kiểm, kích thước và kết quả. Đã sửa 15 byte trên bản sao lỗi, giữ nguyên kích thước và xác minh phục hồi bị từ chối. Cả tên đích bán và DB đã tồn tại bị chặn. Kiểm tra lại nguồn không thay đổi. Đã chạy một lượt QA khác trước đó trên DB phục hồi riêng. Giữ các DB phục hồi cô lập cho việc kiểm tra.

Kiểm tra quyền, số đơn, từng bảng, tồn theo SKU, tiền, COD, tài sản ròng, ảnh và chứng từ tại cùng snapshot. Sau khi khớp thì đóng phiên trên bản phục hồi, tạm dừng tự in và cô lập QR/lệnh in chưa rõ. Với bản nghiệm thu bàn giao phải rà soát mọi phát sinh từ **11:23:41,824** tới thời điểm sự cố, cùng thông báo đến muộn. Bản QA ở 11:46 thuộc DB khác. Các bản phụ hiện ở thư mục khác cùng ổ. Lịch tự động mới chạy xem trước. Xem [lệnh và kế hoạch xử lý khi mất máy](GD4_VAN_HANH.md).

## Cách chạy lại

Ở PowerShell tại gốc, dùng Node 24.24.0, PostgreSQL 17 cùng các biến cục bộ theo [mẫu](../deploy/shop.env.example). Mỗi lệnh phải có mã thoát 0 trước khi chạy lệnh tiếp. Không dùng DB bán. Không chạy song song hai lượt trên cùng DB QA. Các ca QA ghi thêm chứng từ giả vào DB riêng và mỗi lần phục hồi tạo DB mới.

```powershell
node --version
git status --short --branch
git merge-base --is-ancestor dfbecfc HEAD
$env:PGTESTDATABASE = 'da_banhang_phase4_test'
$env:PGACCEPTDATABASE = 'da_banhang_phase4_acceptance'
$env:PRACTICE_PORT = '3022'
$env:SHOP_PORT = '3023'
npm.cmd run db:setup -- --test --practice --acceptance
if ($LASTEXITCODE -ne 0) { throw 'Kiểm tra đích thử' }
npm.cmd run db:check -- --test --practice --acceptance
if ($LASTEXITCODE -ne 0) { throw 'Kiểm tra phiên bản và quyền' }
node --test --test-name-pattern="hai lần giao|nhập bù|chặn cả đợt hai đơn" tests/pay/pay.test.js
$env:GD4_SHOTS='1'
$env:WEB_SHOTS='1'
npm.cmd run test:pg
npm.cmd test
npm.cmd run shop:doctor -- --acceptance
npm.cmd run printer:build
npm.cmd run printer:doctor
.\deploy\backup-task.ps1
```

Trên DB trắng, chạy `npm.cmd run shop:trial` lần đầu trước khi dùng `shop:doctor`. Để chạy hai ca chuyên biệt, mở cửa sổ PowerShell khác tại gốc. Quyền quản trị chỉ cần để khởi tạo và cấp quyền đích phục hồi. Bộ kiểm thử không cần mật khẩu thử của chủ shop.

```powershell
$env:PGTESTDATABASE = 'da_banhang_phase4_test'
$env:PGACCEPTDATABASE = 'da_banhang_phase4_qa_acceptance'
npm.cmd run db:setup -- --acceptance
if ($LASTEXITCODE -ne 0) { throw 'Dừng khởi tạo QA' }
npm.cmd run test:trial
if ($LASTEXITCODE -ne 0) { throw 'Kiểm tra phiên nghiệm thu QA' }
npm.cmd run test:recovery
```

### Lỗi phát hiện và ảnh

- Lượt PostgreSQL đầu có ca LIVE 375 px lỗi khi đóng phiếu và chốt nhanh. Đã sửa cách quản lý phiếu, chạy lại ca đó và cả bộ. Bài thử giỏ một màu ban đầu tìm nút chọn màu dù màu đã được chọn tự động. Đã sửa thao tác bài thử.
- Bài Chrome mở thêm LIVE có lần quá 130 giây khi tắt máy chủ. Tái hiện với TCP mở sẵn chưa có HTTP. Đã đóng riêng kết nối trống khi dừng và thêm hai kết nối như vậy vào ca 09. Các lượt chạy lại hoàn tất trong giới hạn cũ. Cũng đã xóa thông báo đang tải sau khi có dữ liệu tài khoản và vận hành.
- Ảnh dùng khách giả, che trường tài khoản, mã giao dịch, QR và mã tra cứu. Bộ QA và bộ đơn độc lập dùng các shop khác nhau nên số dư, đơn và thời điểm sao lưu trong ảnh có thể khác nhau.

[Đầu ca 1366](anh_giai_doan_4/nghiem-thu.png) · [Đầu ca 375](anh_giai_doan_4/dau-ca-375.png) · [Đơn và Zalo](anh_giai_doan_4/don-375.png) · [LIVE nhiều món](anh_giai_doan_4/live-375.png) · [Cửa hàng HTTPS](anh_giai_doan_4/https-mobile.png) · [Tra cứu và QR](anh_giai_doan_4/https-qr-mobile.png) · [Đối soát COD](anh_giai_doan_4/doi-soat.png) · [Vận hành](anh_giai_doan_4/van-hanh.png)

**Ghi nhận giao diện để xử lý sau** — Ô chọn ngày có thể hiện tháng trước ngày tùy cấu hình Windows. Một số thao tác ít gặp trong nhật ký còn hiện tên kỹ thuật. Danh sách shop thực hành dài chưa hỗ trợ ẩn bớt, Tổng quan có thể cần mở lại sau khi tab khác ghi tiền. Hãy đọc giờ Việt Nam trên chứng từ và mở lại dữ liệu trước khi so sánh.

## Kết luận và điều kiện bật thật

**Gộp mã** — Đủ bằng chứng kỹ thuật để xem xét gộp sau khi duyệt thay đổi. **Dùng thử tại máy** — Đã sẵn sàng với DB nghiệm thu và dịch vụ mô phỏng. **Bán thật** — Chưa đủ bằng chứng vận hành. Hai hàng đợi thấy khi chẩn đoán Windows không xác nhận được máy bill FLive, chưa kiểm chứng giấy hoặc trạng thái Spooler thực tế. Không xác nhận đã có giao dịch ngân hàng, LIVE thật hay URL ngoài mạng.

| Phạm vi | Một bước tiếp theo cần chủ shop xác nhận |
|---|---|
| Bán tại máy | Duyệt phiên chuyển đổi có sao lưu, phục hồi và kiểm kê thực tế trước đơn thử nhập → giao → thu → đối chiếu theo [hướng dẫn](GD4_VAN_HANH.md). |
| LIVE và máy in | Thử một đơn được phép trên đúng kênh, máy, driver và khổ đã chọn, kiểm tra đúng một tờ đủ dòng theo [hướng dẫn in](GD4_DON_IN.md). |
| Website | Cung cấp tên miền HTTPS và nội dung liên hệ, giao hàng, đổi trả, sử dụng dữ liệu để [thử từ 4G](GD4_WEB.md) trước công khai. |
| payOS | Duyệt thử một giao dịch trên đúng kênh sau khi cấu hình khóa tại máy, đối chiếu webhook, tài khoản nhận, đơn và sổ theo [quy trình](GD4_TIEN.md). |
