# STOCK-01 FIX-01 · Bàn giao kỹ thuật ngày 23/12/2026

[Thử kho trên cổng 3006](http://127.0.0.1:3006/?phien=1797988972828561) · [Tạo shop thử khác](http://127.0.0.1:3006/) · [Cách thử](../README.md#stock-01-fix-01--những-điểm-cần-kiểm-tra) · [Đề bài](./Prompt_STOCK_FIX_01_FIN_GUARD.md)

**Chờ chủ shop kiểm tra thực tế.** Mã kho ở `main` trên nền `30a1d1e`. FIN ở worktree riêng `parallel/fin-calculations` trên nền `87cfc15`. Giữ nguyên `parallel/web-preview` tại `b8d4028`. Chưa ghép nhánh, thay máy chủ bán, đưa dữ liệu thật vào bộ tính hay ghi sổ tiền.

## Lỗi đã tái hiện và cách kiểm tra lại

Trước khi sửa, [6 ca trong gói](../tests/stock-fix01.test.js) đạt 2/6, mã thoát 1 trên cả PGlite và PostgreSQL. Bốn ca trượt gồm S3, S1, S1b, S2. Hai đối chứng đạt là khác nhà cung cấp dùng chung mã và thay giá bán. Hai tệp kiểm thử A và B được đối chiếu SHA-256, trùng với bản trong ZIP.

### S3 · Đơn 90 từng giữ hàng 110

Mã cũ chỉ kiểm tra biến thể có số dư kho hoặc đổi SKU. Biểu mẫu được mở sau khi danh mục sai vẫn mang phiên bản hợp lệ. Giờ hệ thống khóa danh tính từ khi có dòng nháp, dòng đơn hay phát sinh kho. Đổi tên và giá không làm đổi phiếu cũ. Đổi SKU, mẫu, màu hoặc size của biến thể đã dùng bị chặn. Tạo SKU mới và ngừng bán mã cũ khi cần.

Khi mở đầu kỳ, chốt kho, xác nhận hoặc sửa đơn, giữ lại và giao hàng, máy chủ đối chiếu SKU, mã mẫu, màu và size với dòng lưu lúc chốt. Dữ liệu 004 lưu mã mẫu trong nhãn, có trường màu và size trên dòng đơn. [Kiểm tra danh tính](../lib/stock/identity.js) yêu cầu nhãn và thuộc tính khớp. Nếu thiếu căn cứ hoặc lệch, cần đối chiếu cả đơn. Giao diện nêu mã đơn, SKU, phiên bản cũ và danh mục. Không âm thầm gán size theo SKU. Đơn 65.000đ vẫn giữ đúng size 90 sau khi giá đổi thành 75.000đ.

### S1 và S1b · Phiếu nhập đã có trong công nợ đầu kỳ

Hai nhóm nguồn từng được kiểm tra riêng. Đầu kỳ 10 bộ, nợ 600.000đ có thể thành 20 bộ, tổng nợ 1.200.000đ. [Khóa đối chiếu](../client/stock-sources.js) dùng shop, nhà cung cấp và số nguồn chuẩn hóa Unicode NFKC, bỏ khoảng trắng và chuyển sang chữ hoa. Khác shop hay khác nhà cung cấp vẫn được dùng cùng mã. Không so trùng bằng số tiền.

- Có thể lưu nháp. Khi xem trước và khi ghi chính thức trong giao dịch đã khóa shop, [máy chủ kiểm tra lại](../lib/stock/sources.js) cả nợ đầu kỳ. Cùng mã hoặc nguồn đầu kỳ chưa rõ phải dừng đối chiếu. Chọn loại **Ghi chú cần đối chiếu** nếu đó chỉ là diễn giải. Với nguồn cũ chưa phân loại, chuỗi thiếu dạng mã có chữ số được xử lý thận trọng như ghi chú. Mã thiếu cũng phải đối chiếu nếu còn nguồn của nhà cung cấp đó.
- Đã đếm hàng thì dừng nhập. Nếu đã ghi nợ nhưng hàng thực sự về sau, chọn đúng khoản đã ghi, cung cấp số chứng từ nhận, lý do và xác nhận. Hai ô phải trả và đã trả thêm đều phải bằng 0. Hệ thống lưu tham chiếu và chỉ cho ghi một lần, kể cả đổi số phiếu hoặc gửi ở hai tab. Phương án **Lô khác** chỉ dành cho nguồn không trùng chính xác khi đã kiểm tra và có căn cứ.
- Đọc lại sau gửi lặp cùng yêu cầu chỉ có một kết quả. Với lô đã đếm, khi bị chặn còn 10 bộ, nợ 600.000đ. Với lô chưa đếm, nhận 10 bộ một lần vẫn giữ nợ 600.000đ.

### S2 · Hàng hoàn chưa rõ vốn từng làm mất vốn hàng tốt

Trừ phần chưa biết khỏi tổng chưa biết làm mất thông tin của phần thường. [Tách giá trị chờ kiểm](../lib/stock/pending.js) dùng giá vốn còn lại trên từng dòng xuất và dựng lại phần thường từ nhật ký bất biến khi cần. Tách riêng số 0 và giá trị chưa rõ. Mọi nhóm còn phần chưa biết đều giữ tổng chưa rõ. Khi lấy hết phần đó ra, tính lại theo các phần còn lại có căn cứ. Không ghi lại lịch sử và không cần thay cấu trúc 004.

Ca gốc cho 2 bộ tốt trị giá 120.000đ, còn 1 bộ hoàn chờ kiểm chưa rõ vốn. Đã kiểm tra thứ tự ngược, hàng đạt và lỗi, chia từng phần, vốn 0, hai lô hoàn, nhập thêm trong khi đang chờ kiểm và phần dư 1đ. Bài xuất 2 bộ trị giá 140.000đ rồi nhập mới vẫn nhận lại 1 bộ theo vốn xuất 70.000đ.

### Thu sau khi nhả hàng

Hai tab cùng phiên thử. Khi đơn khác đã giữ bộ cuối, đơn đầu vẫn lưu được khoản thực nhận 50.000đ. Cảnh báo hiện trên biểu mẫu, chi tiết và danh sách **Cần xử lý**. Không mất số đang gõ. Khả dụng vẫn 0, đơn cũ giữ 0, không thể giao. Đã thử thêm trường hợp trả đủ 65.000đ, sẵn sàng giao nhưng chưa có hàng và gửi lại sau mất phản hồi. Phải xử lý giữ lại trước khi giao. Hệ thống giữ nguyên phần hàng của khách khác. Ghi nhận tiền chỉ cập nhật sổ đơn, không chuyển tiền.

## Đối chiếu chỉ đọc các lỗi cũ

Vào **Kho hàng → Thiết lập → Đối chiếu số dư** trong shop cần kiểm. `stockCheck` dùng giao dịch `REPEATABLE READ READ ONLY`. Ngoài so bút toán, [đối chiếu kho](../lib/stock/read.js) kiểm tra nguồn nợ, phiên bản biến thể và giá vốn đã biết. Chạy lại sau khi sửa trên tất cả 137 shop đã chốt trong **`da_banhang_stockfix01_test.shop_tests`** cho đúng bốn cảnh báo mẫu sau. Chưa quét dữ liệu bán thật.

| Shop giả trước sửa | Tham chiếu | Cảnh báo |
|---|---|---|
| `k90868b47` | `PN1` · NCC1 · PN-001 | Trùng nguồn nợ đầu kỳ |
| `ka0561f6d` | `PN2` · NCC1 · PN-001 | Trùng sau chuẩn hóa chữ hoa và khoảng trắng |
| `k84932041` | A90 · chứng từ 14 | Mất vốn đã biết khi kiểm phần thường |
| `k6d99cba3` | DH000001 · A90 | Đơn hồng 90, danh mục hồng 110 |

Các bản ghi tái hiện được giữ nguyên. Cần kiểm chứng biên bản đếm, phiếu nhận và số đã trả trước khi điều chỉnh từ phiếu gốc, có lý do và tham chiếu. Không xóa nợ hay trừ tồn tự động. `shop_practice` mới dùng riêng cho thao tác của chủ shop.

Có thể kiểm tra lại nguồn trùng bằng DBeaver trên DB thử nói trên. Truy vấn này chỉ liệt kê các phiếu của hai ca tái hiện. Nút **Đối chiếu số dư** dùng cùng quy tắc chuẩn hóa như lúc ghi, kể cả các nguồn dạng ghi chú.

```sql
BEGIN READ ONLY;
SELECT r.channel, r.number, r.supplier, r.external_key, d.item->>'source' AS opening_source
FROM shop_tests.stock_receipts r
JOIN shop_tests.stock_settings s USING (channel)
CROSS JOIN LATERAL jsonb_array_elements(s.opening->'debts') AS d(item)
WHERE s.started_at IS NOT NULL AND r.posted
  AND r.channel IN ('k90868b47','ka0561f6d')
  AND d.item->>'supplier' = r.supplier
  AND upper(regexp_replace(normalize(d.item->>'source', NFKC), '[[:space:]]+', '', 'g')) = r.external_key
  AND r.result->'opening' IS NULL
ORDER BY r.number;
COMMIT;
```

## Cách chạy lại và kết quả

Windows, Node 24.24.0 và PostgreSQL local 17.9. Chạy trong PowerShell riêng ở gốc dự án. Chỉ cấp quyền quản trị cho setup. Đã chạy setup hai lượt với đích rõ ràng. Kiểm tra đúng cơ sở dữ liệu, vai trò ứng dụng và schema trước khi chạy các bài ghi. Không chạy setup mặc định.

```powershell
$env:Path = "$PWD\.runtime\node-v24.24.0-win-x64;$env:Path"
$env:PGTESTDATABASE = 'da_banhang_stockfix01_test'
npm.cmd run db:check -- --test
if ($LASTEXITCODE -ne 0) { throw 'Dừng vì DB thử chưa sẵn sàng' }
$previous = $env:ORDER_PG_TEST
try {
    $env:ORDER_PG_TEST = '0'
    node --test tests/stock-fix01.test.js
    node --test tests/order-fix04.test.js
    npm.cmd test
    $env:ORDER_PG_TEST = '1'
    node --test tests/stock-fix01.test.js
    if ($LASTEXITCODE -ne 0) { throw 'Ca bổ sung PostgreSQL chưa đạt' }
} finally {
    $env:ORDER_PG_TEST = $previous
}
npm.cmd run test:pg
git diff --check
```

| Lệnh | Kết quả cuối | Mã thoát |
|---|---|---:|
| `npm.cmd run db:setup -- --test --practice` | Hai lượt, hai schema cùng 004 | 0, 0 |
| `npm.cmd run db:check -- --test` | `da_banhang_stockfix01_test.shop_tests`, `shop_app`, 004 | 0 |
| `node --test tests/stock-fix01.test.js` | PGlite đạt 6/6 | 0 |
| `node --test tests/order-fix04.test.js` | 8/8 | 0 |
| `npm.cmd test` | 165/165, gồm 148 ca cũ, 6 ca gói, 9 ca nghiệp vụ và 2 ca trình duyệt mới | 0 |
| `node --test tests/stock-fix01.test.js` với `ORDER_PG_TEST=1` | PostgreSQL đạt 6/6 | 0 |
| `npm.cmd run test:pg` | 101/101, gồm 84 ca cũ và cùng 17 ca mới | 0 |
| `git diff --check` | Không có lỗi khoảng trắng | 0 |

Các bộ có ca trùng nhau, không cộng số ca. Không bỏ qua ca nào trong hai lượt đầy đủ. [Bộ nghiệp vụ](../tests/stock.test.js), [Chrome](../tests/stock-browser.test.js), [nâng cấp](../tests/upgrade.test.js) và [phân quyền](../tests/gateway.test.js) bao phủ lại [20 tình huống STOCK-01](./KIEM_THU_STOCK_01.md#đối-chiếu-20-tình-huống). Đã kiểm tra cả hai khách tranh bộ cuối, rollback nhóm, chặn trùng khi gửi lại, đổi trạng thái hoàn, cọc, in phiếu và các luồng LIVE mô phỏng. Chrome 375 × 812 và 1366 × 768 dùng hai tab chung phiên, kiểm tra số dư lưu lại và độ rộng màn hình. `test:pg` nay chạy cả tệp bổ sung, tối đa 3 tệp cùng lúc như `npm test`. Bài tạo phiên thực hành tự động dùng PGlite trong bộ nhớ.

**Nhật ký chạy.** Hai ca FIX-04 từng trượt do dữ liệu dựng mã A rồi đổi thành A01 sau khi tạo nháp. Đã khai A01 ngay từ đầu trong đúng hai ca, giữ nguyên kỳ vọng. Bài trình duyệt mới cần dùng chung BrowserContext để mở tab thứ hai. Đã sửa và chạy lại. Một lượt `npm.cmd test` bị gián đoạn khi Windows khởi động lại, mã 1073807364, không tính là kết quả. Bảng trên ghi các lượt hoàn chỉnh sau đó.

Bản thực hành chạy từ bản sao riêng trên cổng 3006. Phiên `1797988972828561` mở với 4 tin và 0/3 SKU đã đếm. Đọc lại PostgreSQL `shop_practice` có 3 biến thể, 0 nháp, 0 đơn, 0 khoản thu và 0 chứng từ kho. Đối chiếu 61 tệp ứng dụng giữa mã nguồn và bản chạy, không có khác biệt. Không ghi vào các DB cũ, không sửa `.env`. Sau khi Windows khởi động lại, chỉ khởi động bản thực hành mới. Chưa thử với kênh LIVE, tiền, hãng vận chuyển hay hàng thật.

## Giới hạn trước khi ghép

Nhánh B có hướng dẫn riêng tại `lib/finance/README.md`. Đã chặn vốn đang giao vượt vốn hàng, kể cả đầu kỳ, và từ chối dữ liệu trả một phần trong hợp đồng toàn đơn. Bộ tài chính chạy độc lập, 32 ca cũ, 4 ca gói và 10 ca biên đều đạt. Chưa kết nối DB, chưa tính trả theo dòng, chưa nối hoàn cọc dư khi giảm đơn và chưa tạo nghĩa vụ hoàn từ phiếu nhận hàng. Cần thống nhất định danh, vốn gốc, tiền đã thu, COD, phí nhập và tách duyệt hoàn khỏi thực chi trước tích hợp. Chưa giao thêm việc cho WEB.
