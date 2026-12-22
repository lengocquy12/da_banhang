# STOCK-01 · Kiểm thử và bàn giao ngày 22/12/2026

**Đã kiểm thử kỹ thuật, chờ chủ shop kiểm tra thực tế.** Mở [phiên mẫu trên cổng 3005](http://127.0.0.1:3005/?phien=1797933410770475) hoặc [bắt đầu lại](http://127.0.0.1:3005/) bằng nút **Thử quản lý kho**. Xem [hướng dẫn thao tác](../README.md#stock-01--thử-kho-trong-5-phút) và [yêu cầu nghiệm thu](Prompt_TikTok_STOCK_01.md). Chỉ có dữ liệu giả. Chưa kiểm kê kho thật, chưa đổi chương trình bán, chưa nhận tiền hoặc gọi hãng vận chuyển.

## Môi trường và số liệu đối chiếu

- Windows, PowerShell, Node v24.24.0, thư viện theo lockfile. Nhánh `main` tại `4d716795c5db68038763a3190283c02054a8f0a7`. Khi bắt đầu chỉ có prompt STOCK và tệp phân công chưa được Git theo dõi. Bản sao mốc trước sửa đạt 134/134 ở `npm.cmd test`. Không thay locale.
- PostgreSQL 17.9 local. Đã kiểm tra bằng tài khoản ứng dụng. Bản bán `da_banhang.shop_live` vẫn 001 nên lệnh kiểm tra yêu cầu phiên bản mới sẽ báo chưa sẵn sàng. Hai schema gốc `da_banhang_test.shop_tests` và `shop_practice` vẫn 003. Không sửa `.env`. Giữ nguyên tiến trình 3000–3004 và các tệp chúng phục vụ.
- Chỉ sao lưu `shop_tests` chứa dữ liệu kiểm thử, danh sách backup đọc được. Phục hồi vào DB mới `da_banhang_stock01_test` trước khi chạy 004. Đối chiếu số dòng và mã băm nội dung **18 bảng cũ** ở nguồn 003, bản phục hồi 003 và ngay sau nâng 004 đều khớp. Trong đó có 374 nháp, 682 dòng nháp, 104 đơn, 756 dòng theo phiên bản, 104 bản ghi tiền, 399 nhật ký đơn và 236 phiếu. Không sinh số dư kho từ đơn cũ. Các bài kiểm thử sau đó ghi dữ liệu mẫu bằng kênh ngẫu nhiên trong bản sao.
- Bản thực hành 3005 chỉ dùng `da_banhang_stock01_test.shop_practice` mới. Mỗi lượt thử kho được gán một shop riêng, ánh xạ lưu trong `stock_trials`. Không lấy `roomId` thay khóa tồn. Trên shop thường, hai phiên dùng cùng số dư SKU. Không đặt lại hoặc xóa dữ liệu khi lặp bài thử.

## Lệnh và kết quả

Chạy từ gốc dự án, trong cửa sổ PowerShell riêng. Các lệnh dưới đây đã trả mã 0 trong lần kiểm tra đạt. Các bộ kiểm thử có ca trùng nhau.

```powershell
$env:Path = "$PWD\.runtime\node-v24.24.0-win-x64;$env:Path"
$env:PGTESTDATABASE = 'da_banhang_stock01_test'
$env:LIVE_TEST_SCREENSHOTS = '1'
node --version
git status --short
npm.cmd run db:setup -- --test --practice
npm.cmd run db:setup -- --test --practice
npm.cmd run db:check -- --test --practice
node --test tests/order-fix04.test.js
npm.cmd test
npm.cmd run test:pg
git diff --check
```

| Phạm vi | Đạt | Lỗi | Bỏ qua |
|---|---:|---:|---:|
| Hai lần setup và kiểm tra 2 schema 004 | 3 lệnh | 0 | 0 |
| FIX-04 gốc | 8 | 0 | 0 |
| Node, PGlite và Chrome với LIVE giả | 148 | 0 | 0 |
| test:pg gồm PostgreSQL, Chrome và các ca độc lập | 84 | 0 | 0 |
| Tình huống theo prompt | 20 | 0 | 0 |

Khi tăng lên 148 ca, một lượt chạy đồng thời nhiều tệp đã hết thời gian ở bài tải trang LIVE và FIX-04.7. Đã giới hạn `npm test` chạy tối đa ba tệp cùng lúc và chạy lại trọn bộ, giữ nguyên từng điều kiện và thời hạn.

Trình chạy `test:pg` kiểm tra `shop_tests` và quyền `shop_app` trước khi chạy. Các ca tranh chấp dùng hai pool độc lập, cùng PostgreSQL. Chrome dùng `playwright-core` và nguồn tin mô phỏng. Kịch bản bấm nút tạo shop thử tự động dùng PGlite trong bộ nhớ để không ghi vào schema thực hành. Trên bản thực hành 3005 dùng PostgreSQL, đã mở phiên 1797933410770475. Trình duyệt hiện 4 tin và 0/3 SKU đã đếm. Đọc lại từ DB có 3 biến thể, 0 nháp, 0 đơn, 0 khoản thu, 0 chứng từ kho.

Sau các lần chạy, kiểm tra chỉ đọc trên cả 50 shop đã bật kho trong bản sao `shop_tests`, gồm 518 bút toán thuộc 362 chứng từ, 62 đơn kho và 55 dòng vận chuyển. Không có sai lệch. Tài khoản ứng dụng không được UPDATE `stock_movements` hoặc DELETE `stock_documents`. Kiểm tra lại 18 bảng nguồn `da_banhang_test.shop_tests` sau các lượt chạy vẫn khớp mã băm ban đầu.

## Đối chiếu 20 tình huống

[Kiểm thử nghiệp vụ](../tests/stock.test.js) và [kiểm thử giao diện](../tests/stock-browser.test.js) gộp các bước liên quan, có đọc lại kết quả từ lớp lưu. Các hàng sau ghi kết quả quan sát được.

| Ca | Thử nghiệm và kết quả |
|---|---|
| 01 | Nâng 003 có dữ liệu, chuẩn bị schema trống và chạy lại. Nội dung cũ khớp, chưa bật kho. [Bộ nâng cấp](../tests/upgrade.test.js) còn kiểm tra rollback từ 001, chặn dữ liệu cọc trùng của 002 và giữ khóa chuyển khoản 003. |
| 02 | 10 tốt có 3 giữ, 1 chờ, 2 lỗi và 4 đang giao cho ra tại shop 13, khả dụng 7. Nháp cũ khi có đơn phát sinh bị từ chối. Chốt lại không tăng tồn. Giao 3 còn 7 tốt, 0 giữ, 7 đang giao. |
| 03 | Bỏ trống số đếm chặn giữ, 0 là đã đếm. Tồn chưa rõ vốn vẫn dùng được, bổ sung vốn 0 cần nguồn. Phân biệt nợ chưa rõ với đã trả 0. |
| 04 | 10 × 60.000đ và 10 × 80.000đ cho 20 bộ trị giá 1.400.000đ. Xuất 2 có vốn 140.000đ. Nhập 2 × 100.000đ được 20 bộ trị giá 1.460.000đ, bình quân 73.000đ. |
| 05 | Hai dòng 600.000đ và 400.000đ chia phí 100.001đ thành 60.001đ và 40.000đ. Tổng 1.100.001đ. Xuất hết nhiều dòng không treo tiền. UI ghi nợ còn 500.000đ. Đã thử giảm chung, hàng tặng, phí theo số lượng và tách lỗi. |
| 06 | Nháp không tăng tồn. Gửi lại đúng ID trả kết quả cũ. Đổi nội dung bị chặn. Cùng nhà cung cấp và số chứng từ chuẩn hóa không ghi lần hai, khác nhà cung cấp vẫn nhập được. |
| 07 | Hai khách ở hai phòng, hai kết nối cùng giữ bộ cuối. Chỉ một đơn thành công. Đơn kia còn nháp. Hủy lặp nhả đúng 1. Xác nhận lại đơn kia được. |
| 08 | Đơn có SKU lặp và thiếu size khác bị chặn toàn bộ. Nón vẫn giữ 0. |
| 09 | Đổi 90 sang 100 khi hết 100 không làm thay đổi đơn và giữ. Nhập thêm, đổi được và nhả đúng size cũ. |
| 10 | Đơn 65.000đ cọc 50.000đ thiếu nón vẫn còn thu 15.000đ và giữ 1. Sau nhập đủ, thêm cả nhóm thành 165.000đ, còn 115.000đ, giữ 3 món. |
| 11 | Tăng lượng và bỏ dòng chỉ đổi phần chênh. Thu thêm, in lại hai phiên bản, hoàn tiền không lặp giữ. Hủy đơn cọc tạo yêu cầu hoàn, chưa tự hoàn tiền. |
| 12 | Hai tác vụ dùng thời gian PostgreSQL với hạn giả đã qua, một tác vụ nhả. Tạo lại lớp lưu, đơn không hạn và đơn có cọc vẫn giữ. Không bàn giao được trước khi giữ lại. |
| 13 | Soạn và sẵn sàng chưa xuất. Chỉ bàn giao trọn đơn một lần. Chặn trùng mã giữa hai đơn, kể cả mã trước mốc. Giao thành công không trừ lại. Đơn đã đi không thể sửa hàng, hủy hoặc soạn lại. |
| 14 | Thất bại rồi nhận từng phần. Chặn lặp mã và vượt số. Nhận 2 chờ kiểm chưa tăng khả dụng. Kiểm 1 đạt và 1 lỗi, mỗi nhóm 60.000đ. Thử thêm lô hoàn ngoài hệ thống. |
| 15 | Từ ca 04, khách trả sau giao thành công. Kiểm đạt một bộ cộng đúng 70.000đ theo dòng xuất gốc, được 21 bộ trị giá 1.530.000đ. Phiếu cũ vẫn 140.000đ. |
| 16 | Đếm trên phiên bản cũ bị chặn. Giảm dưới lượng giữ có mã đơn liên quan. Đã thử cách ly, khôi phục, hủy hàng lỗi và điều chỉnh gắn phiếu nhập. Chặn thiếu lý do và đổi SKU có lịch sử. |
| 17 | Gây lỗi ngay sau bút toán kho thứ hai trong giao dịch lưu nhóm. Đơn, cọc, phiếu, tồn và giữ được rollback. Gửi lại sau commit không nhân dòng. Hai yêu cầu đảo thứ tự SKU kết thúc, đối chiếu không lệch. Thử F5 đọc lại. |
| 18 | Hai shop cùng mã có số riêng. [Kiểm thử Socket.IO](../tests/gateway.test.js) chặn chỉ định shop khác, token cũ, xem công khai và phản hồi về muộn. Hai lượt thực hành tách kho, vào phiên không tự tạo đơn hoặc cọc. |
| 19 | Chrome 375 × 812 và 1366 × 768 chọn size có số khả dụng. Sau 1.000 tin mới còn 500 dòng hiển thị, giữ đúng phiếu 1 bộ và 2 nón. Chốt, giữ, giao thất bại, nhận hoàn, kiểm, nhập hàng và đối chiếu được. Không tràn ngang các khung đã đo. |
| 20 | Chạy lại LIVE-01, ORDER-01, ORDER-02 và các bản sửa. [8 ca FIX-04](../tests/order-fix04.test.js) qua riêng và trong hai bộ chung, kể cả cọc trùng và nhóm phụ kiện. |

**Ghi nhận thêm.** “2 nón mây + A01 hồng 90” vẫn cần người bán duyệt vì số 2 có thể thành giá 2.000đ. Đã thử trên Chrome, không có nút chốt nhanh. Sửa thành lượng 2 theo giá shop 35.000đ, đối chiếu giá rồi lưu nháp giữ 0 món. Xác nhận giữ 2 nón và 1 bộ đúng 135.000đ, tiền nhận 0. “N01 x2 + A01 hồng 90” là cách ghi rõ hơn.

Ảnh cục bộ trong `test-results/` mang tiền tố `stock-`, gồm `opening`, `inventory`, `group`, `hold`, `transit`, `returned`, `purchase` ở hai chiều rộng và `review-hat-375`. Chạy với biến chụp ảnh ở trên để tái tạo. Không lưu backup hoặc thông tin kết nối trong tài liệu.

## Mã nguồn và cách truy số liệu

| Phần | Tệp |
|---|---|
| Schema, kiểm tra cấu trúc và quyền | `migrations/004_stock.sql`, `lib/orders/migrations.js` |
| Bình quân, phân bổ, chứng từ, đầu kỳ, nhập, điều chỉnh, giữ, giao và đối chiếu | `lib/stock/` gồm `cost.js`, `ledger.js`, `supply.js`, `orders.js`, `read.js`, `index.js` |
| Đơn và cấp quyền | `lib/orders/` gồm `store.js`, `validation.js`, `managed.js`, `managed-read.js`, `manager-socket.js`, `gateway.js`, `practice.js` và `lib/server.js` |
| Màn hình tích hợp | `client/` gồm `stock.js`, `stock-forms.js`, `stock-desk.js`, `stock-desk.css`, `orders.js`, `group-editor.js`, `groups.css`, `managed-view.js`. Giữ nguyên `public/` của máy chủ cũ |
| Kiểm thử | `package.json`, `scripts/test-postgres.js`, `tests/` gồm `stock.test.js`, `stock-browser.test.js`, `gateway.test.js`, `integration.pg.js`, `store.test.js`, `upgrade.test.js` |
| Hướng dẫn | `README.md`, `docs/ROADMAP_Shop_Tre_Em.md` và báo cáo này. Giữ nguyên hai tệp yêu cầu của chủ shop |

**Nhận diện và giá.** Từ màn hình Tồn kho, tìm mã, tên, màu hoặc size. Chọn **Màu × size** để xem ma trận hoặc bấm SKU để tra chứng từ. Trong dữ liệu, khóa biến thể là `channel + sku`. `draft_variants` và `draft_products` mô tả biến thể, `draft_prices` cho giá LIVE của phiên nếu có. Đơn lấy giá bán đã khóa trên `managed_lines` đúng `order_id + version + position`. Không cộng mọi phiên bản dòng hàng. `stock_balances` giữ lượng và giá trị từng nhóm. Khả dụng bằng `good - held`. `NULL` báo chưa kiểm hoặc chưa rõ vốn tùy cột, khác 0.

**Thời điểm và định danh.** Sau khi có mốc ở `stock_settings.started_at`, lớp lưu khóa shop, phòng khi có và SKU theo thứ tự nhất quán. Kiểm tra số dư và ghi đơn, chứng từ, giữ trong cùng giao dịch. Lệnh gửi lại đối chiếu `request_id` và dấu vân tay nội dung. Sự kiện có định danh nghiệp vụ dùng thêm `event_key`. Chỉ phát thay đổi sau commit cho nhóm quản lý đúng shop. Mã sự kiện nhận hoàn hoặc kiểm từng phần cần khác nhau giữa các lần và dòng của cùng đơn. Sử dụng lại đúng mã khi thử lại sau mất phản hồi.

- `stock_documents` ghi số chứng từ, loại, nguồn, đơn, phiên bản, lý do, `occurred_at` và `recorded_at`. `stock_movements` liên kết bằng `channel + number + seq`, có SKU, thay đổi, số dư sau và chi tiết. Tài khoản ứng dụng không có quyền sửa, xóa hai bảng lịch sử. Chọn **Thiết lập → Đối chiếu số dư** để đọc sai lệch, không tự sửa sổ.
- `stock_orders` và `stock_holds` quản lý giữ, nhả, hết hạn và giữ lại. `managed_orders.stage` mô tả soạn hàng. Chỉ `ready` và đang giữ đủ mới bàn giao. Với đơn cũ, đối chiếu trạng thái ở thời điểm chốt. `stock_parcels.id` theo dõi từng dòng bàn giao đến giao thành công, chuyển hoàn, nhận và phân loại. Đơn cũ đã ở ngoài có vốn chưa biết nếu không có chứng từ xác minh. `stock_trials` chỉ dùng để nhận diện shop mẫu.
- `stock_receipts` có ID, số nội bộ, chứng từ ngoài, nhà cung cấp, đầu vào và phân bổ từng dòng. `stock_suppliers` lưu nhà cung cấp. Tính phí trên trị giá thực nhận sau giảm, tùy chọn theo số lượng. Chia VND nguyên theo phần dư lớn nhất, nếu bằng nhau ưu tiên thứ tự dòng. Tính giá vốn bằng tỷ số `giá trị tốt / số tốt`, nhân chia bằng `BigInt`, làm tròn nửa lên khi chuyển, xuất hết nhận toàn bộ phần dư. Giá bình quân hiển thị đến hai số lẻ. Giới hạn kiểm tra 1.000.000 đơn vị, 9.000 tỷ đồng mỗi giá trị, 200 dòng mỗi phiếu. Vốn của lần xuất và phần hoàn dựa vào chứng từ gốc.
- Để chuẩn bị FIN-01, dùng mốc và nợ đầu kỳ, số phải trả và đã trả trên từng phiếu nhập, phát sinh xuất theo giá vốn, sự kiện giao thành công và hoàn, `managed_orders` và `managed_payments` theo mã gốc. Không tự ghi chi khi nhập, tự coi tiền COD đã về hay tính lại vốn góp ban đầu. Chưa có API kho công khai. Dữ liệu thử B và C ở worktree riêng theo [phân công](Phan_cong_song_song_STOCK_FIN_WEB.md), chưa ghép với A.

## Hai bản chuẩn bị độc lập

Cả hai worktree từ `4d71679`, đang để nguyên trên máy, chưa commit, merge hay push. Không chuyển DB, cấu hình hoặc bí mật từ kho sang hai bản này. Dùng Node 24 như trong phần kiểm thử ở trên.

| Phần | Vị trí và tệp | Kiểm tra riêng |
|---|---|---|
| B · `parallel/fin-calculations` | `.runtime/worktrees/fin-calculations`. Bên trong có `lib/finance/{README.md,index.js,input.js,planning.js}` và `tests/finance/{fixtures.js,ledger.test.js,opening.test.js,planning.test.js,transactions.test.js}` | 32/32 ca Node |
| C · `parallel/web-preview` | `.runtime/worktrees/web-preview/storefront-preview` có `README.md`, `index.html`, `style.css`, `app.js`, `api.js`, `art.js`, `cloud.svg`, `sky.svg`, `server.js`, `api.test.js`, `browser.test.js` và 14 ảnh trong `screenshots/` | 7/7 ca Node, 6/6 ca Chrome |

```powershell
# Từ gốc dự án với Node 24 trong Path
Push-Location '.runtime/worktrees/fin-calculations'
node --test 'tests/finance/*.test.js'
Pop-Location
Push-Location '.runtime/worktrees/web-preview/storefront-preview'
node --test api.test.js browser.test.js
# Chỉ khởi động lại khi cổng 3011 trống
# node server.js 3011
Pop-Location
```

B dùng ví dụ độc lập 10 triệu. Sau nhập, bàn giao, giao thành công, nhận COD trừ phí và rút 20.000đ, tiền 4.200.000đ, hàng 5.880.000đ, COD 0đ, tài sản ròng 10.080.000đ, lãi 100.000đ. Bản B chỉ thử giao và trả toàn đơn. Phần dự phòng giữ nghĩa vụ nợ và cọc, chờ đủ COD để phân bổ, giữ ngân sách vận hành và marketing trước rồi ưu tiên nhập hàng trước rút cá nhân. Cần đối chiếu mốc, từng sự kiện kho, quy tắc giao hoặc trả một phần và các ưu tiên này với chủ shop trước khi tích hợp.

C có [cửa hàng Mây Nhỏ](http://127.0.0.1:3011/) và [liên kết giỏ Zalo mẫu](http://127.0.0.1:3011/?zalo=A01-H-90:1,N01:2) 135.000đ. Trạng thái nằm trong bộ nhớ từng tab. Chưa gửi Zalo, chia sẻ kho, tạo đơn thật hay thanh toán. Cần kiểm tra lại giá, số lượng và giữ SKU cuối trên cùng máy chủ với LIVE khi được phép tích hợp.

## Sao lưu, nâng cấp và phục hồi

Đã dùng công cụ PostgreSQL 17 trên máy với đích local. Cách thực hiện trên bản thử là chọn `shop_tests` của DB kiểm thử cũ, xuất dạng Custom bằng `pg_dump -Fc -n shop_tests`, đọc danh sách bằng `pg_restore --list`, tạo một DB dự án trống khác rồi chạy `pg_restore --no-owner --single-transaction --exit-on-error` vào đúng DB trống. Tệp thử ở `.runtime/stock01-003.backup` được loại khỏi Git. Xác minh 18 bảng trước và sau nâng, chạy lại setup, kiểm tra bằng quyền ứng dụng. Lần viết migration đầu có lỗi cú pháp tại tên cột SQL `"returning"`, đã sửa cách trích dẫn và chạy lại. Không phục hồi đè, không dùng tùy chọn xóa.

Khi quyết định triển khai bán sau LIVE, làm theo [README](../README.md#nâng-an-toàn-từ-001-hoặc-002-lên-004). Dừng ghi và máy chủ bán cũ, ghi mốc số liệu, sao lưu **toàn DB bán** vào nơi riêng được bảo vệ. Kiểm tra khả năng phục hồi vào môi trường phục hồi của shop, cách ly kiểm thử. Chỉ sau đó nâng riêng `--live` và xác minh 004, quyền, số đơn, SKU, tổng, cọc, hoàn và phiếu trước khi mở lại. Nếu sai, dừng ghi, sao lưu trạng thái mới, phục hồi vào DB riêng và đối chiếu chênh lệch trước khi đổi đích. Không đưa dữ liệu khách vào DB thử.

**Chủ shop cần xác minh** số đếm thực tế từng biến thể, hàng đã soạn còn ở shop, đơn đang vận chuyển, hàng hoàn, lỗi, vốn chưa rõ, chứng từ nợ và chính sách hạn giữ. Đối chiếu thiết bị dùng thật, hóa đơn, mã vận đơn và 2 tab khi bán. Bản bàn giao không thay thế kiểm kê vật lý hoặc kiểm chứng TikTok LIVE thật. Dừng sau STOCK-01.
