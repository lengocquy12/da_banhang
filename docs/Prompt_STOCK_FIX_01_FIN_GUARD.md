# Kiểm tra bản push và giao sửa STOCK-01, FIN

Dự án [da_banhang](https://github.com/lengocquy12/da_banhang) · 22/12/2026 · Dữ liệu thử độc lập

**Kết luận.** Tạm giữ ba nhánh riêng. Có ba lỗi cần sửa trước khi dùng kho để bán thật. Bản thử tài chính còn hai trường hợp cần chặn trước khi nhận dữ liệu từ kho. Có thể giao A và B cùng lúc. Chưa giao việc mới cho C.

## Cách giao cho agent

Giải nén gói kiểm thử vào thư mục riêng ngoài các worktree. Mỗi agent chỉ lấy tệp bên dưới thư mục mang tên phiên của mình. Nếu đường dẫn đích đã tồn tại, so sánh và giữ thay đổi hiện có. Tệp này cũng mô tả đủ tình huống để tự dựng lại khi chỉ nhận Markdown.

**Lệnh giao A**

> Đọc phần chung và mục A. Làm STOCK-01 FIX-01 trên bản có 30a1d1e. Dùng các ca trong A/tests/stock-fix01.test.js. Tái hiện trước khi sửa. Tự sửa, kiểm tra lại trên PostgreSQL cô lập và Chromium, cập nhật tài liệu kho. Không sửa FIN, WEB hay DB đang bán. Bàn giao bản thực hành, dừng trước tích hợp.

**Lệnh giao B**

> Đọc phần chung và mục B. Tiếp tục worktree parallel/fin-calculations có 87cfc15. Dùng các ca trong B/tests/finance/bridge-guard.test.js. Kiểm tra và bổ sung điều kiện chặn dữ liệu mâu thuẫn. Chỉ thay đổi lib/finance và tests/finance. Chạy lại toàn bộ ca tài chính. Không kết nối DB, không tự ghép nhánh hay tạo giao dịch thật.

## Phần chung

| Nhánh đối chiếu | Kết quả đã chạy lại trước khi thêm bài kiểm tra |
|---|---|
| [main · 30a1d1e](https://github.com/lengocquy12/da_banhang/commit/30a1d1efe961fd87302ef38fa04529d4ed044f67) | 148/148 bộ chung, 84/84 bộ PostgreSQL. Có ca trùng nhau |
| [parallel/fin-calculations · 87cfc15](https://github.com/lengocquy12/da_banhang/commit/87cfc159f1fe7bd04411b2cefaf92c451955af48) | 32/32 với số liệu mẫu |
| [parallel/web-preview · b8d4028](https://github.com/lengocquy12/da_banhang/commit/b8d4028830948ad60e5e3aff177fdc7c2245d3a3) | 7/7 ca API mô phỏng, 6/6 ca trình duyệt trên 375 và 1366 px |

Ba nhánh cùng nền 4d71679. Mỗi nhánh thêm một commit tại thời điểm kiểm tra. B và C chưa nằm trong main. Bản sao kiểm thử dùng Node 24.24.0, Chromium 158, PostgreSQL 17.9 locale C. Đã khởi tạo hai lần rồi kiểm tra schema shop_tests và shop_practice phiên bản 004 trong DB mới. Với bài trình duyệt WEB, chỉ thay tùy chọn khởi động Chrome bằng đường dẫn Chromium trong bản sao thử. Không sửa điều kiện kiểm tra. Không dùng dữ liệu thật. Không xác minh trực tiếp máy Windows, hóa đơn thật hay DB bán của chủ shop.

- Đọc hướng dẫn repo, lộ trình, tài liệu STOCK-01 và phần tương ứng với nhánh được giao. Kiểm tra git status, HEAD và worktree. Nếu mã đã tiến xa hơn, tái hiện trên bản đang làm trước khi sửa. Không reset, ép ghi đè, di chuyển nhánh đang được agent khác sử dụng hay tự push.
- Giữ các bộ cũ. Ghi số ca trước và sau, tách ca bổ sung khỏi bộ gốc. Không đổi kỳ vọng để né lỗi. Nếu đổi kiểu dữ liệu hoặc mã lỗi, chỉ điều chỉnh cách gọi và thêm kiểm tra kết quả nghiệp vụ tương đương. Không đưa thông tin khách hoặc bí mật vào log.
- Bàn giao thay đổi, nguyên nhân, cách thử lại, kết quả, phần còn thiếu. Chỉ A sửa tài liệu chung. B ghi trong README của module. Không tự xác nhận chủ shop đã nghiệm thu.

## A · STOCK-01 FIX-01

Đặt tệp từ A/tests vào tests/stock-fix01.test.js của worktree kho. Sáu ca mới đã chạy trên cả PGlite và PostgreSQL 17.9. Mỗi môi trường đạt 2 ca đối chứng, trượt 4 ca thuộc 3 lỗi. Hàm stockCheck trả danh sách rỗng ở cả ba tình huống sai. Cần kiểm tra dữ liệu nghiệp vụ bên cạnh việc so khớp bút toán.

### S3 · Ưu tiên cao nhất, giữ nhầm size

Đã xác nhận một đơn A90 hồng size 90 khi chưa bật kho. Sửa danh mục để A90 thành size 110, giữ mã SKU, sau đó mở kiểm kê mới, nhập 1 bộ và chọn giữ cho đơn cũ. Đơn vẫn ghi 90, số dư lại cho thấy đã giữ 1 bộ size 110. Sửa danh mục trước lúc mở biểu mẫu nên kiểm tra phiên bản biểu mẫu chưa bắt được.

- [changeCatalog trong store.js](https://github.com/lengocquy12/da_banhang/blob/30a1d1efe961fd87302ef38fa04529d4ed044f67/lib/orders/store.js#L60-L80) kiểm tra thuộc tính khi đã có stock_balances. Nhánh kiểm tra dòng đơn cũ chỉ chạy khi đổi mã SKU. [openingInfo](https://github.com/lengocquy12/da_banhang/blob/30a1d1efe961fd87302ef38fa04529d4ed044f67/lib/stock/read.js#L5-L16) chủ yếu nạp SKU, số lượng và vị trí của dòng.
- Chặn đổi mã mẫu, màu hoặc size làm thay đổi danh tính biến thể đã được dùng trong đơn hoặc nháp. Cho tạo SKU mới và ngừng bán SKU cũ. Cho phép sửa giá và tên theo quy tắc hiện có, không thay phiếu cũ.
- Kiểm tra thêm ở lúc chốt đầu kỳ và xác nhận giữ hàng với dữ liệu cũ đã lệch. So thuộc tính có căn cứ của dòng đơn với biến thể hiện tại. Nếu thiếu căn cứ hoặc lệch, hiển thị mã đơn, SKU, hai phiên bản và yêu cầu đối chiếu rõ ràng. Không tự chuyển khách sang size khác. Chặn cả giao dịch nếu còn dòng mâu thuẫn.
- Bổ sung kiểm tra trên UI và dữ liệu đã lệch sẵn, kể cả khi mã mới không cho tạo lại lỗi. Đối chứng thay giá 65.000đ thành 75.000đ vẫn giữ đúng bộ 90 cho đơn giá cũ 65.000đ.

### S1 và S1b · Nhập lại chứng từ đã tính đầu kỳ

Kiểm kê 10 bộ đã nhận của NCC1, ghi nợ đầu kỳ nguồn PN-001, phải trả 600.000đ, đã trả 0đ. Tạo phiếu mới cùng nhà cung cấp và số chứng từ, chọn thời điểm sau mốc, nhập lại cùng 10 bộ × 60.000đ. Hệ thống cho ghi thành 20 bộ. Hai nguồn nợ cộng lại thành 1.200.000đ. Đây là tổng tính từ hai bản ghi trong DB thử. Chưa có sổ FIN thật. Cách viết “ pn- 001 ” cũng lọt.

- [open và receipt](https://github.com/lengocquy12/da_banhang/blob/30a1d1efe961fd87302ef38fa04529d4ed044f67/lib/stock/supply.js#L55-L105) đang kiểm trùng riêng trong danh sách công nợ đầu kỳ và trong các phiếu đã nhập.
- Dùng chung phạm vi shop, nhà cung cấp, khóa nguồn đã chuẩn hóa. Đối chiếu cả nguồn đầu kỳ khi ghi chính thức ngay trong giao dịch đã khóa. Nếu trùng hoặc nguồn cũ là ghi chú khó xác định, yêu cầu đối chiếu trước khi ghi. Không tự suy mọi khoản nợ đều đã nhận hàng. Hỗ trợ giải thích trường hợp nợ cũ nhưng hàng thực sự về sau, không tạo thêm nợ lần hai.
- Không chặn oan nhà cung cấp khác dùng cùng mã. Không khử trùng bằng số tiền. Giữ khả năng lưu nháp, gửi lại đúng một lần. Thử hai tab, khác cách viết và hai shop.
- Liệt kê các nguồn trùng đã có bằng truy vấn chỉ đọc. Không tự xóa nợ, sửa chứng từ hoặc trừ lại tồn. Chỉ cho điều chỉnh có tham chiếu sau đối chiếu.

### S2 · Hàng hoàn chưa biết vốn làm mất giá trị đã biết của nhóm khác

Mở đầu kỳ với 1 bộ tốt giá vốn 60.000đ, 1 bộ chờ kiểm thường cùng giá vốn và 1 bộ đang hoàn chưa biết vốn, cùng SKU A90. Nhận bộ hoàn vào chờ kiểm. Chỉ chuyển bộ chờ kiểm thường sang hàng tốt. Kết quả sai là 2 bộ tốt có tổng giá vốn null. Kết quả đúng là 2 bộ tốt trị giá 120.000đ và 1 bộ hoàn chờ kiểm có giá vốn chưa biết.

- Xem [adjust trong supply.js](https://github.com/lengocquy12/da_banhang/blob/30a1d1efe961fd87302ef38fa04529d4ed044f67/lib/stock/supply.js#L138-L159) và [put, take trong ledger.js](https://github.com/lengocquy12/da_banhang/blob/30a1d1efe961fd87302ef38fa04529d4ed044f67/lib/stock/ledger.js#L31-L44). Khi pendingValue đã null, trừ giá trị phần hoàn khỏi tổng chưa biết không thể khôi phục phần thường.
- Giữ riêng giá trị có căn cứ của chờ kiểm thường và các dòng hoàn. Có thể dùng dữ liệu lô hoặc nhật ký để phục hồi số đã biết. Không gán 0 cho khoản chưa rõ. Tổng có phần chưa rõ phải được đánh dấu thiếu. Sau khi tách hết phần chưa rõ, nhóm đã đủ căn cứ phải có lại tổng chính xác.
- Thử đảo thứ tự kiểm, đạt hoặc lỗi, lô hoàn biết vốn hoặc chưa biết, kiểm từng phần. Kiểm tra cả số lượng và giá vốn sau đọc lại. Giữ giá vốn lần xuất cũ. Nếu đổi cấu trúc dùng migration tiếp theo, kiểm thử nâng từ 004 có dữ liệu và chạy lần hai. Không viết lại lịch sử hay tự bịa số liệu còn thiếu.

### Cần hiển thị cảnh báo, không tự quyết định thay người bán

Đã thử đơn hết hạn giữ. Đơn khác lấy bộ cuối. Lệnh ghi nhận 50.000đ của đơn cũ vẫn được chấp nhận với trạng thái released, không giữ bộ nào, khả dụng bằng 0. Đây có thể là khoản khách thực sự chuyển đến muộn. Không tự xóa, từ chối ghi nhận tiền thật hoặc chiếm hàng của khách khác. Cảnh báo rõ khi thu, thể hiện đơn có tiền nhưng chưa được giữ hàng và bắt buộc xử lý trước khi giao. Kiểm tra hai tab và danh sách cần xử lý.

### Chạy kiểm thử A

Dùng Node 24, môi trường riêng và DB thử đang ở migration phù hợp. Không chạy setup mặc định trên máy bán. Đọc cấu hình để xác minh PGTESTDATABASE thực sự tách biệt mà không in mật khẩu. Nếu cần nâng, chỉ nâng trên bản sao thử. Giữ nguyên các tiến trình bán, shop_live và DB thực hành cũ. Không dùng dữ liệu khách làm fixture.

~~~powershell
node --test tests/stock-fix01.test.js
node --test tests/order-fix04.test.js
npm.cmd test
npm.cmd run db:check -- --test
if ($LASTEXITCODE -ne 0) { throw 'DB thử chưa sẵn sàng' }
$previous = $env:ORDER_PG_TEST
try {
    $env:ORDER_PG_TEST = '1'
    node --test tests/stock-fix01.test.js
    if ($LASTEXITCODE -ne 0) { throw 'Chưa đạt ca bổ sung trên PostgreSQL' }
} finally {
    $env:ORDER_PG_TEST = $previous
}
npm.cmd run test:pg
git diff --check
~~~

Ghi mã thoát của từng lệnh. Bổ sung bài mới vào danh sách chạy PostgreSQL của scripts/test-postgres.js. Kiểm tra lại 20 tình huống STOCK-01, kể cả hai khách tranh bộ cuối, đảo trạng thái hoàn và thử trên 375/1366 px. Mục tiêu là 6/6 ca bổ sung trên mỗi môi trường và giữ toàn bộ ca cũ.

## B · Bổ sung kiểm tra đầu vào FIN

Đặt tệp từ B/tests/finance vào tests/finance/bridge-guard.test.js của nhánh FIN. Hiện có 2/4 ca bổ sung đạt, 2 ca cần sửa. Đây là phép thử phòng ngừa trước tích hợp, chưa phải sai lệch trên sổ tiền thật.

### F1 · Đối chiếu tổng vốn đang giao

Trong [calculateFinance](https://github.com/lengocquy12/da_banhang/blob/87cfc159f1fe7bd04411b2cefaf92c451955af48/lib/finance/index.js#L146-L165), tổng giá vốn hàng thuộc shop là 60.000đ, hai đơn khác nhau cùng bàn giao vốn 60.000đ mỗi đơn vẫn được tiếp nhận mà không cảnh báo.

Khi đủ dữ liệu, kiểm tra vốn hàng đã bàn giao chưa kết thúc, gồm cả đầu kỳ, không vượt tổng vốn hàng thuộc shop. Từ chối đầu vào mâu thuẫn với thông báo rõ và không công bố kết quả sai. Khi chưa đủ giá vốn, báo thiếu căn cứ. Không giảm tài sản hay ghi lãi ngay lúc bàn giao. Không tạo thêm một hệ thống tồn SKU. Đối chứng gửi lặp cùng nghiệp vụ chỉ tính một lần.

### F2 · Trả một phần không được đảo cả đơn

Kho trả được từng dòng, còn [return trong FIN](https://github.com/lengocquy12/da_banhang/blob/87cfc159f1fe7bd04411b2cefaf92c451955af48/lib/finance/index.js#L176-L187) chỉ định nghĩa trả nguyên đơn. Thử đơn đã thu 100.000đ, vốn 80.000đ. Truyền sự kiện return với amount 35.000đ và cost 20.000đ, thiếu mã dòng. Hai trường bổ sung bị bỏ qua, kết quả đảo toàn bộ doanh thu và treo hoàn 100.000đ.

Trong đợt này, chặn rõ dữ liệu trả một phần hoặc thiếu định danh mà hợp đồng toàn đơn không thể xử lý. Giữ nguyên khả năng trả toàn đơn đúng hợp đồng. Không chỉ thêm điều kiện riêng cho ví dụ. Kiểm tra các trường lạ có thể đổi nghĩa của sự kiện. Chưa tự ghi sổ từng dòng. Khi triển khai tích hợp sau này, đối chiếu dòng xuất, lượng, giá bán, vốn gốc, số tiền thực đã nhận và COD còn thiếu. Trả một nón trong đơn đã thu đủ như trên sẽ chỉ đảo 35.000đ doanh thu và 20.000đ giá vốn nếu có đủ chứng từ.

### Hai nghiệp vụ cần nối sau khi ổn định kho

- ORDER chấp nhận đơn 100.000đ, đã nhận 90.000đ, bỏ nón 35.000đ và hoàn dư 25.000đ. Đơn vẫn xác nhận, đã nhận ròng 65.000đ. Phiên B hiện từ chối refund khi chưa hủy hoặc nhận trả. Ghi rõ cần nguồn điều chỉnh khoản thu có tham chiếu gốc. Không dùng hủy đơn giả.
- Trong bài thử khác, đơn thu đủ 100.000đ trả nón sau giao. Nón đã qua kiểm và bán lại được, nhưng phần đơn còn hiển thị cần hoàn 0đ. Thử hoàn 35.000đ bị từ chối với mã LIMIT. Kho chỉ ghi sự kiện hàng. Cần quy trình lập nghĩa vụ hoàn riêng khi tích hợp. Phân biệt nhận hàng, duyệt hoàn và thực chi. Không tự chuyển tiền.

~~~powershell
node --test tests/finance/bridge-guard.test.js
node --test tests/finance/*.test.js
git diff --check
~~~

Mục tiêu của B là 4/4 ca mới và 32/32 ca cũ. Cập nhật hợp đồng dữ liệu mẫu, giới hạn và hướng dẫn chạy. Chưa triển khai sổ quỹ thật, ngân hàng hoặc COD thật.

## Điều kiện ghép nhánh sau này

Chờ A và B đạt riêng. Trước khi kết nối số liệu cần thống nhất quy tắc hoàn từng phần, cọc dư, số dư đầu kỳ và phí nhập đã phân bổ. Bản WEB vẫn dùng dữ liệu giả trong mỗi tab. Khi được giao tích hợp, mới thử một khách web và một khách LIVE tranh SKU cuối trên cùng máy chủ. Kiểm tra lại sau mất phản hồi bằng khóa yêu cầu lưu bền vững. Kết quả WEB hiện tại chưa chứng minh chống bán vượt đa kênh.
