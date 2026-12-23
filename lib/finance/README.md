# Bộ tính vốn và dòng tiền thử nghiệm · Phiên B

Hàm ESM [calculateFinance](./index.js) đọc một lần kiểm kê và danh sách nghiệp vụ của **một shop** trong bộ nhớ. Mỗi lần gọi đều tính lại độc lập. Ví dụ dưới dùng dữ liệu giả của [bộ kiểm thử](../../tests/finance/fixtures.js). Chưa kết nối kho, đơn, ngân hàng hay DB. Chưa nghiệm thu FIN-01.

## Chạy trên Windows với Node 24

Không cần cài gói hay khởi động máy chủ. Chạy trong PowerShell ở worktree B, nhánh `parallel/fin-calculations`. Bản sửa F1 và F2 xuất phát từ `87cfc159f1fe7bd04411b2cefaf92c451955af48`.

```powershell
Set-Location 'D:\da_banhang\.runtime\worktrees\fin-calculations'
$node = 'D:\da_banhang\.runtime\node-v24.24.0-win-x64\node.exe'
& $node --version
& $node --test tests/finance/bridge-guard.test.js
& $node --test tests/finance/ledger.test.js tests/finance/opening.test.js tests/finance/planning.test.js tests/finance/transactions.test.js
& $node --test tests/finance/bridge-boundaries.test.js
& $node --test 'tests/finance/*.test.js'
git diff --check
```

Kết quả trên Node 24.24.0, dữ liệu giả, không có ca bỏ qua. Kiểm tra `$LASTEXITCODE` ngay sau từng lệnh để xem mã thoát.

| Bộ kiểm thử | Trước sửa | Sau sửa |
|---|---|---|
| [Bốn ca từ gói kiểm thử](../../tests/finance/bridge-guard.test.js) | 2/4, mã 1. F1 và F2 chưa báo lỗi đầu vào | 4/4, mã 0 |
| Bốn tệp gốc | 32/32, mã 0 | 32/32, mã 0 |
| [Ca biên bổ sung](../../tests/finance/bridge-boundaries.test.js) | Chưa có trong bản gốc | 10/10, mã 0 |
| Toàn bộ `tests/finance/*.test.js` | 34/36, mã 1 | 46/46, mã 0 |
| `git diff --check` | Mã 0 | Mã 0 |

Giữ cửa sổ đó, chạy tiếp ví dụ sau để xem từng bước, hạn mức cuối kỳ và chứng từ làm thay đổi lãi.

```powershell
@'
import { calculateFinance } from './lib/finance/index.js';
import { opening, cycle } from './tests/finance/fixtures.js';

const funds = { purchase: 6000000, operations: 0, marketing: 0, reserve: 0, personal: 0 };
const policy = {
  minimumReserve: 500000, upcoming: 0,
  rates: { purchase: 50, operations: 0, marketing: 10, reserve: 20, personal: 20 }
};
const rows = [];
let report;
for (let i = 0; i <= cycle.length; i++) {
  report = calculateFinance({ opening: { ...opening, funds }, events: cycle.slice(0, i), policy });
  const { money, inventory, cod, netAssets, profit } = report.totals;
  rows.push({ step: report.journal.at(-1).source.key, money, inventory, cod, netAssets, profit });
}
console.table(rows);
console.log(report.plan.available, report.plan.limits);
console.table(report.journal.filter(row => row.changes.profit !== 0n)
  .map(row => ({ key: row.source.key, order: row.source.order, profit: row.changes.profit })));
'@ | & $node --input-type=module
```

| Mốc giả | Tiền | Hàng theo vốn | COD | Tài sản ròng | Lãi kỳ này |
|---|---:|---:|---:|---:|---:|
| Đầu kỳ | 10.000.000 | 0 | 0 | 10.000.000 | 0 |
| PN1 · Nhập 100 bộ × 60.000đ | 4.000.000 | 6.000.000 | 0 | 10.000.000 | 0 |
| PX1 · Bàn giao 2 bộ cho hãng | 4.000.000 | 6.000.000 | 0 | 10.000.000 | 0 |
| GH1 · Giao thành công 2 bộ × 120.000đ | 4.000.000 | 5.880.000 | 240.000 | 10.120.000 | 120.000 |
| DS1 · Nhận 220.000đ, hãng trừ phí 20.000đ | 4.220.000 | 5.880.000 | 0 | 10.100.000 | 100.000 |
| R1 · Chủ rút 20.000đ | 4.200.000 | 5.880.000 | 0 | 10.080.000 | 100.000 |

Với cấu hình giả trên, sau R1 còn 3.700.000đ sau dự phòng, hạn mức nhập 50.000đ và rút 0đ. Khoản rút đã dùng hết phần cá nhân. Lãi kỳ này và lãi tích lũy cùng bằng 100.000đ.

## Dữ liệu đầu kỳ

Ví dụ sau dành cho một lần kiểm kê **sau nhiều vòng bán**. Tổng hàng đã bao gồm 120.000đ vốn của đơn đang giao. Các khoản cọc, vốn góp, mua hàng đã chốt trong số dư chỉ xuất hiện một lần.

```js
const opening = {
  asOf: '2026-01-02T10:00:00+07:00',
  cash: 500000, bank: 3000000, inventory: 7000000,
  cod: { D2: 300000 }, advances: { D1: 50000 }, supplierDebt: { PN0: 200000 },
  otherReceivables: 20000, otherAssets: 100000, otherPayables: 10000,
  initialCapital: 10000000, contributed: 800000, withdrawn: 300000,
  inTransit: { D1: { key: 'PX1', cost: 120000 } }, cancelledOrders: []
};
```

- Mọi số tiền tính bằng VND nguyên. Đầu vào nhận `bigint` hoặc `number` nguyên an toàn. Đầu ra tài chính là `bigint` (hậu tố `n` trong Node) hoặc `null` nếu thiếu căn cứ. Khi cần JSON, đổi `bigint` ra chuỗi thập phân. Đầu vào từ chuỗi BIGINT phải được kiểm tra và đổi thẳng sang `BigInt`.
- `cash` và `bank` là tiền thực có. `inventory` là tổng giá trị hàng còn thuộc shop, tính mỗi món một lần, kể cả đang giao. `otherReceivables`, `otherAssets`, `otherPayables` chỉ ghi phần khác, không bao gồm các khoản đã tách ở trường riêng.
- `cod`, `advances` bắt buộc liệt kê theo mã đơn và `supplierDebt` theo khóa phiếu mua. Ghi `{}` khi đã đối chiếu không còn khoản treo, chỉ liệt kê số dư dương. Đơn hủy trước kỳ còn chờ hoàn cần có trong `cancelledOrders` và tiền chờ hoàn trong `advances`. Đơn bàn giao trước kỳ cần liên kết `inTransit` để ghi nhận khi giao thành công.
- `initialCapital` chỉ là mốc lịch sử. `contributed` và `withdrawn` là tổng góp thêm và rút đến ngày chốt, không gồm vốn ban đầu. Cả ba chỉ phục vụ đối chiếu lãi tích lũy.
- Dùng `null` cho khoản tiền kiểm kê, lịch sử vốn hoặc giá vốn chưa biết. `0` xác nhận đã kiểm bằng 0. `missing` chỉ ra trường hoặc phiếu thiếu. Thiếu lịch sử vốn vẫn tính được lãi kỳ này. Thiếu vốn xuất khi giao chặn tổng hàng, giá vốn đã bán, tài sản ròng và lãi, vẫn tính được doanh thu và COD. Khi `totals.accumulatedProfit === null`, hiển thị **Chưa đủ dữ liệu để xác định lãi tích lũy**.

## Nghiệp vụ và cách chống tính trùng

Mỗi phần tử của `events` có `key`, `type`, `at` cùng các trường liên quan. Ví dụ đầy đủ cho một khoản thu giả là `{ key: 'ORDER:payment:12', type: 'deposit', at: '2026-01-03T09:15:00+07:00', order: 'D3', amount: 50000, account: 'bank' }`.

- Dùng khóa ổn định từ nguồn, có tiền tố phân biệt loại chứng từ. Không dùng số tiền làm khóa. Gửi lại cùng khóa và toàn bộ nội dung giống nhau chỉ ghi một lần, kể cả khi đảo thứ tự trường. Hai khoản tiền giống nhau có khóa khác nhau là hai nghiệp vụ. Cùng khóa nhưng khác nội dung hoặc kiểu dữ liệu báo xung đột. Khóa `opening` dành cho đầu kỳ.
- `at` và `asOf` là thời điểm chốt có múi giờ, chính xác đến giây hoặc mili giây. Giữ nguyên thời điểm gốc khi gửi lại. Các khóa có `at <= asOf` nằm trong `excluded`, không cộng lại. Các nghiệp vụ sau mốc được sắp theo thời điểm, cùng thời điểm thì theo thứ tự cung cấp. Khi tích hợp cần đối chiếu cả thứ tự ghi sổ ở ranh giới kiểm kê.
- Các ví dụ dưới là từng mẫu độc lập. Khi ghép phải dùng đúng quan hệ giữa đơn, phiếu và thời điểm. `account` nhận `cash` hoặc `bank`. Khoản thu, chi là số dương, chiều tiền do loại nghiệp vụ xác định.

| `type` | Ví dụ các trường bổ sung | Ghi nhận |
|---|---|---|
| `purchase` | `{ amount: 600000, paid: 100000, inboundPaid: 30000, account: 'bank' }` | Tổng tiền nhà cung cấp 600.000đ, đã trả 100.000đ. Phí mua trả riêng 30.000đ tăng vốn nhập lên 630.000đ, còn nợ 500.000đ. Bỏ `inboundPaid` nếu không có phí riêng. Khi không chi tiền có thể bỏ `account`. |
| `paySupplier` | `{ purchase: 'PN1', amount: 200000, account: 'cash' }` | Giảm tiền và nợ đúng phiếu, không ghi thêm chi phí. |
| `deposit` | `{ order: 'D3', amount: 50000, account: 'bank' }` | Tăng tiền và nghĩa vụ với khách. Có thể cọc nhiều lần. |
| `handover` | `{ order: 'D3', cost: 120000 }` | Ghi tổng vốn xuất do kho chụp tại bàn giao. Hàng đang giao vẫn thuộc shop. |
| `delivered` | `{ order: 'D3', amount: 165000 }` | Ghi doanh thu 165.000đ, trừ hàng theo vốn xuất. Đã cọc 50.000đ thì COD là 115.000đ. |
| `settlement` | `{ order: 'D3', gross: 115000, fee: 5000, net: 110000, account: 'bank' }` | Giảm COD theo số gốc, tăng tiền ròng, ghi phí một lần. Cho thu từng phần. Phải khớp `gross = net + fee`. |
| `cancel` | `{ order: 'D4' }` | Hủy trước khi giao thành công. Giữ nghĩa vụ cọc cho đến khi thực hoàn. |
| `return` | `{ order: 'D3', delivery: 'GH3' }` | Nhận trả toàn đơn đã giao trong kỳ, tham chiếu khóa giao gốc. Đảo doanh thu, vốn bán và COD còn thiếu, treo khoản đã nhận chờ hoàn. Giữ nguyên phí hãng. |
| `refund` | `{ order: 'D4', amount: 20000, account: 'cash' }` | Chỉ giảm tiền khi thực hoàn cho đơn đã hủy hoặc nhận trả. Cho hoàn từng phần trong số còn phải hoàn. |
| `contribute` | `{ amount: 800000, account: 'bank' }` | Góp thêm, không tăng doanh thu. |
| `withdraw` | `{ amount: 20000, account: 'bank' }` | Chủ đã rút, không giảm lãi. |
| `transfer` | `{ amount: 500000, account: 'bank', to: 'cash' }` | Chuyển tiền thực giữa hai quỹ. Tổng tiền không đổi. |
| `expense` | `{ category: 'packaging', amount: 25000, account: 'cash' }` | Phân loại phí thực trả như `shipping`, `returns`, `packaging`, `advertising`, `payment`. Không gửi lại phí đã có trong đối soát hoặc vốn nhập. |

Hàm từ chối dữ liệu mâu thuẫn như thanh toán vượt số treo, giao trùng đơn, xuất vượt tổng vốn còn biết hoặc chi vượt quỹ có số dư đã xác nhận. Hạn mức dự kiến không sửa hay chặn lịch sử thực tế.

### F1 · Vốn hàng đang giao

Trước đây chỉ kiểm tra trùng đơn và số dư khi bán. Hai đơn khác nhau có thể cùng dùng hết một khoản vốn. Giờ bộ tính cộng phần vốn đã biết của các phiếu còn đang giao ngay lúc đọc `opening.inTransit` và sau mỗi `handover`. Nếu phần này vượt giá trị hàng thuộc shop tại thời điểm đó, hàm dừng với `RangeError` kèm mã phiếu, mã đơn và hai số tiền. Phiếu mua đến sau không bù được mâu thuẫn đã xảy ra trước đó.

- Ví dụ `inventory: 60000` đã gồm 60.000đ đang giao của D1. Gửi lại cùng phiếu không đổi số dư. Bàn giao tiếp D2 với 60.000đ khiến tổng đang giao đạt 120.000đ và bị từ chối.
- Khi chưa rõ vốn, xem `missing` để biết phiếu nào thiếu, chẳng hạn `PX1.cost` hoặc `opening.inventory`. Chưa đủ căn cứ để xác nhận toàn bộ vốn đang giao. Nếu riêng phần đã biết đã vượt tổng đã kiểm kê thì vẫn bị chặn. Giá vốn 0 được giữ nguyên.
- Bàn giao không đổi tài sản hay lãi. Khi giao thành công, trừ vốn khỏi phần đang giao đồng thời ghi giá vốn đã bán. Trong mô hình mẫu, `cancel` kết thúc theo dõi đơn trước khi ghi doanh thu, không giảm giá trị hàng. Khi nối kho phải theo đúng trạng thái giao thất bại và nhận hoàn của kho. Đây là phép đối chiếu tiền, chưa kiểm tra tồn theo SKU.

### F2 · Chỉ nhận trả toàn đơn

Trước đây hàm bỏ qua trường bổ sung và đảo cả đơn dù nguồn chỉ muốn trả một món. Trong kỳ tính, `return` chỉ nhận đúng năm trường của mẫu sau, với mã đơn và khóa giao thành công khớp nhau.

```js
const returnEvent = { key: 'TL1', type: 'return', at: '2026-01-04T10:00:00+07:00', order: 'D1', delivery: 'GH1' };
```

Hàm từ chối trường ngoài mẫu, kể cả `amount`, `cost`, `quantity`, `lineId`, `items` hoặc chỉ dẫn lồng bên trong. Khi nguồn báo trả một phần, **giữ nguyên chứng từ và dừng đối chiếu**, không bỏ trường để ép nhận như trả toàn đơn. Lệnh `refund` là khoản tiền thực đã hoàn, vẫn cho hoàn từng phần sau hủy hoặc nhận trả hợp lệ.

## Đọc kết quả và phân bổ

- `totals.money` bằng tiền mặt cộng ngân hàng. `totals.netAssets` bằng tiền, hàng, COD, phải thu khác và tài sản khác, trừ cọc, nợ nhà cung cấp và nghĩa vụ khác.
- `totals.profit` bằng `revenue − cogs − expenses`. `totals.accumulatedProfit` bằng `netAssets − initialCapital − contributed + withdrawn`. Chỉ phản ánh dữ liệu đã đưa vào. Chưa tự cập nhật thuế, chi phí thiếu hoặc giải thích điều chỉnh ngoài các nghiệp vụ trên.
- `outstanding` liệt kê COD, khoản khách ứng trước hoặc cần hoàn và nợ nhà cung cấp còn treo. `journal` có dòng đầu kỳ và một dòng mỗi nghiệp vụ hợp lệ. Xem `source`, `handoverKey` và `changes` để truy từng chỉ tiêu như ví dụ chạy ở đầu trang.
- `policy.minimumReserve` là mức dự phòng tối thiểu. `policy.upcoming` chỉ gồm khoản sắp chi chưa nằm trong nợ hoặc nghĩa vụ đã ghi. Bản thử giữ toàn bộ nợ và tiền ứng trước. `plan.reserve` lấy mức cao hơn giữa quỹ dự phòng và mức tối thiểu. `plan.available` là tiền thực còn lại sau các khoản trên, thấp nhất 0. Phần thiếu hiện ở `plan.shortfall`. Không cộng COD hoặc hàng chưa bán.
- `opening.funds` là ngân sách đầu kỳ của năm quỹ trước khi giữ nợ, có thể âm. `policy.rates` dùng phần trăm nguyên theo thứ tự nhập hàng, vận hành, marketing, dự phòng, cá nhân. Cấu hình đầy đủ phải có tổng 100%. Không có tỷ lệ mặc định. Khi thiếu cấu hình xem `plan.missing`. Thiếu số dư cần thiết hoặc cấu hình thì `plan.limits` là `null`.
- `plan.distributable` lấy lãi dương sau khi loại phần lãi của từng đơn trong kỳ còn chờ COD, kể cả chỉ còn một phần. Xem `plan.pendingMargins` theo đơn. Thu COD cũ không tạo thêm lãi. `plan.allocation` chia theo tỷ lệ và phần dư lớn nhất, hòa thì theo thứ tự quỹ nêu trên. Phân bổ không làm phát sinh tiền hoặc chi phí.
- `plan.remaining` cộng phân bổ vào ngân sách ban đầu, trừ tiền đã dùng trong `plan.spent`. Quỹ nhập còn trừ nợ mua chưa trả đúng một lần. Khoản quảng cáo dùng ngân sách marketing, các khoản chi riêng khác dùng ngân sách vận hành. Phí đã khấu trừ vào COD giảm lãi trước khi chia.
- Bản thử giữ ngân sách vận hành và marketing còn dương trước. Từ phần tiền còn lại, ưu tiên nhập tối đa theo quỹ nhập rồi mới xét rút theo quỹ cá nhân. `plan.limits.purchase` và `plan.limits.withdraw` dùng chung một giới hạn tiền. Cần chủ shop xác nhận thứ tự ưu tiên này trước tích hợp.

## Cần đối chiếu trước khi nối dữ liệu

1. **STOCK-01** — Mốc kiểm kê, tổng giá trị từng nhóm hàng ở shop, đang giao, đang hoàn, chờ kiểm và lỗi. Xác nhận mã phiếu mua, tiền phải trả, phần đã trả và phí mua trả riêng. Không cộng phí đã phân bổ lần nữa. Kiểm tra mỗi dòng theo SKU, số lượng, mã đơn, phiên bản, mã dòng xuất, thời điểm, tổng vốn xuất cố định và mốc giao thành công. Giữ và nhả hàng không tạo doanh thu.
2. **ORDER-02 và FIX-04** — Đối chiếu tổng đơn đúng phiên bản, mã cọc và mã hoàn tham chiếu khoản gốc, chiều tiền, quỹ, thời gian và số dư đã có đến mốc. Bản thử chỉ giới hạn hoàn theo đơn, chưa thay kiểm soát hoàn từng biên nhận. Một giao dịch chỉ có một nguồn ghi.
3. **Sổ và đối soát** — Chốt tiền thực, COD, nợ, khoản khác, lịch sử vốn, thuế và chi phí còn thiếu. Tách từng dòng đối soát theo đơn với khóa ổn định. Chỉ dùng số ròng thực nhận, phí và số gốc đã kiểm chứng.
4. **Giới hạn mẫu** — Một lần bàn giao và giao thành công toàn đơn, có thể nhận trả toàn đơn đã giao trong kỳ. Chưa xử lý tách chuyến, trả một phần hàng, giảm giá trị hàng lỗi, trả đơn bán từ kỳ trước hoặc ghi sổ đồng thời. Kho quyết định hàng hoàn đủ điều kiện bán lại. Không có khóa chống trùng lâu dài hoặc đọc dữ liệu thật.

### Hai luồng cần thống nhất với ORDER và STOCK

- **Cọc dư sau sửa đơn** — Đơn 100.000đ đã nhận 90.000đ, bỏ nón 35.000đ thì còn 65.000đ. Hoàn phần dư 25.000đ sẽ đưa tiền nhận ròng về 65.000đ và đơn vẫn xác nhận. Cần nguồn điều chỉnh khoản thu gắn phiên bản đơn và biên nhận gốc. Bản thử chưa hỗ trợ trường hợp này. Không tạo lệnh hủy giả.
- **Trả một dòng sau giao** — Đơn đã thu đủ 100.000đ, vốn 80.000đ. Trả một nón 35.000đ có vốn 20.000đ chỉ được đảo các khoản của nón khi đủ chứng từ. Cần đối chiếu mã dòng xuất, lượng, giá bán, vốn gốc, tiền thực đã nhận và COD còn thiếu. Kho nhận và kiểm hàng chưa tạo nghĩa vụ hoàn trong ORDER. Cần tách tiếp nhận hàng, duyệt số phải hoàn và ghi nhận thực chi. Chưa tự động ghi sổ hay chuyển tiền.
