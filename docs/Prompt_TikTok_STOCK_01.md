# STOCK-01 · Quản lý kho quần áo và phụ kiện trẻ em

**Giao việc cho agent triển khai trong [lengocquy12/da_banhang](https://github.com/lengocquy12/da_banhang)**

Hãy trực tiếp viết mã, nâng cấp DB thử, chạy web, kiểm thử, sửa lỗi và bàn giao bản thực hành. Mục tiêu là khi đang LIVE, chủ shop biết mẫu nào còn bán được theo từng màu, size và không nhận vượt số hàng còn trong kho. Sau phiên, chủ shop đối chiếu được hàng đã nhập, đang giữ cho khách, đã gửi đi, đang hoàn, bị lỗi và giá vốn của từng lần xuất.

Đọc hướng dẫn trong repo, README, docs/ROADMAP_Shop_Tre_Em.md, docs/Prompt_TikTok_ORDER_FIX_04.md, docs/KIEM_THU_ORDER_FIX_04.md và phần ORDER-02. Kiểm tra HEAD, git status và diff hiện có. Giữ công việc cục bộ và đặt bản prompt này vào docs nếu chưa có. Yêu cầu này cho phép đi tiếp tới STOCK-01. Cập nhật điểm dừng cũ trong lộ trình sau khi triển khai. Dừng trước FIN-01.

## 1. Mốc bắt đầu và giới hạn

Bản đối chiếu [4d71679](https://github.com/lengocquy12/da_banhang/commit/4d716795c5db68038763a3190283c02054a8f0a7) ngày 22/12/2026 đã qua 8/8 ca FIX-04 gốc, 134/134 ca chung và 70/70 ca trong test:pg trên từng cụm PostgreSQL 17.9 có datctype C và C.utf8. Các bộ có ca trùng nhau. Trước khi sửa, ghi nhận phiên bản và trạng thái thực tế của máy. Giữ nguyên cách chốt nhiều món, xác nhận thủ công, cọc, hoàn, phiếu in và quyền xem. Nếu HEAD mới hơn, tích hợp tiếp trên mã mới.

- Giữ Node.js 24, Express, Socket.IO, pg và PostgreSQL local. Không mở cổng ra Internet. Dữ liệu bán, thực hành và kiểm thử phải tách biệt. Không dùng bình luận hay thông tin khách thật làm dữ liệu thử.
- Theo nhật ký FIX-04, bản thực hành chạy ở cổng 3004 và shop_live chưa được nâng trong lượt đó. Kiểm tra lại trước khi thao tác. Không dừng tiến trình đang LIVE, thay mã đang được tiến trình đó phục vụ hoặc nâng DB bán đang hoạt động. Dùng bản sao và cổng thực hành riêng còn trống, ưu tiên 3005 nếu phù hợp.
- Mặc định một kho cho một shop, dùng chung qua mọi phiên LIVE của shop đó. Mỗi SKU là một biến thể cụ thể. Khóa kho theo shop và mã định danh biến thể ổn định. Hai size của một mẫu có số dư riêng. Không tách kho theo roomId, ngày bán, tab hay nhân viên.
- Phạm vi gồm kiểm kê đầu kỳ, nhà cung cấp, nhập hàng, phí mua phân bổ, giá vốn bình quân di động, giữ hàng khi xác nhận đơn, bàn giao vận chuyển, nhận hoàn, kiểm hàng, hàng lỗi và nhật ký kho. Bàn giao và nhận hoàn xác nhận thủ công, chưa gọi hãng vận chuyển. Chưa làm sổ quỹ, thanh toán, đối soát COD, công bố lãi, web khách mua hay báo cáo tài chính.
- Vốn góp ban đầu 10.000.000đ là bối cảnh lịch sử. Shop đã nhập và bán nhiều vòng. Không mặc định còn đủ 10 triệu tiền mặt, không suy số lượng hay giá vốn từ số đó, không cộng lại vào hàng kiểm kê. FIN-01 sẽ đối chiếu các nguồn tiền và nghĩa vụ sau.

**Lưu ý khi tích hợp đơn nhiều món.** Trong một ca thử bổ sung ngoài 8 ca FIX-04, câu “2 nón mây + A01 hồng 90” được hiểu là giá 2.000đ cho nón và bị chặn chốt nhanh. Câu “N01 x2 + A01 hồng 90” nhận đúng hai nón và một bộ. Không lấy số gợi ý từ bình luận để giữ hàng. Thử sửa tay về 2 nón đúng giá, kiểm tra kho chỉ giữ 2 nón và 1 bộ sau khi xác nhận. Giữ cơ chế yêu cầu xem lại ở tình huống mơ hồ và ghi nhận giới hạn này khi bàn giao.

## 2. Chủ shop cần thao tác như thế nào

### 2.1. Bắt đầu quản lý giữa chừng

Thêm mục **Kho hàng** dùng được khi chưa LIVE, từ màn hình quản trị cục bộ của đúng shop. Cho lưu nháp kiểm kê đầu kỳ, chọn thời điểm bắt đầu theo giờ Việt Nam và chốt một lần sau khi xem bảng đối chiếu.

1. Tận dụng danh mục hiện có. Hiển thị mã mẫu, tên, SKU, màu, size và từng ô nhập số lượng thực đếm, giá vốn nếu biết, số đang chờ kiểm và số lỗi. Giải thích rõ hàng đã soạn nhưng chưa giao hãng vẫn nằm trong số thực đếm tại shop. Hàng đã gửi đi ghi riêng.
2. Ghi nhận các đơn đang giữ hàng, hàng đang giao, hàng đang hoàn và nợ đầu kỳ theo nhà cung cấp, kèm nguồn đối chiếu. Cho phép tham chiếu chứng từ ngoài hệ thống nếu hàng đã đi từ trước. Không tự dựng lại toàn bộ nhập bán cũ.
3. Phân biệt **chưa kiểm**, **đã kiểm bằng 0** và **đã biết số lượng nhưng chưa biết giá vốn**. Không biến ô trống thành 0. Có thể vận hành theo số lượng khi chưa có giá vốn, nhưng bắt buộc đánh dấu phần giá vốn thiếu và không hiển thị tổng vốn đầy đủ hay lợi nhuận giả. Nếu số chưa kiểm, tiếp tục cho lập nháp và yêu cầu kiểm kê trước khi xác nhận giữ hàng cho SKU đó sau khi kho đã bật.
4. Với đơn xác nhận cũ, hiển thị từng đơn để đối chiếu còn ở shop, đã giao hãng, đã hoàn hay đã xử lý trước mốc. Không tự suy trạng thái từ cọc hoặc phiếu in. Hàng giữ cho khách tại shop nằm trong tồn tốt, chỉ trừ khỏi khả dụng. Hàng đang giao hoặc hoàn đầu kỳ nằm ngoài tồn tại shop. Không xuất lần nữa.
5. Cho lưu và mở lại khi đang kiểm. Khi chốt, kiểm tra phiên bản và phát sinh mới. Nếu số giữ vượt số đếm thì dừng, chỉ rõ SKU và đơn cần xử lý. Chặn chốt đầu kỳ lần hai dù bấm đúp, mất phản hồi hay hai tab. Sau chốt chỉ điều chỉnh bằng chứng từ có lý do. Làm rõ ranh giới thời gian để hàng đã tính trong kiểm kê không được cộng lại khi nhập phiếu cũ.
6. Migration không tự bật kho hoặc biến mọi SKU thành hết hàng. Trước khi chủ shop chốt đầu kỳ, giữ nguyên quy trình ORDER-02 và hiện **Chưa khởi tạo kho**. Khi chốt, đối chiếu lại mọi đơn đang mở để không lọt đơn vừa xác nhận ở tab khác. Sau khi bật, không có đường ghi bỏ qua kiểm tra tồn.

### 2.2. Màn hình hằng ngày

- **Tồn kho** — Tìm theo mã, tên, bí danh, màu và size. Hiển thị theo biến thể, cho mở ma trận màu × size của một mẫu, mỗi ô ưu tiên số còn bán được. Bấm SKU để tra mọi phát sinh, chứng từ và số dư sau từng lần. Nón hoặc phụ kiện không có size không bị bắt nhập size giả.
- **Nhà cung cấp và nhập hàng** — Quản lý mã, tên, liên hệ tùy chọn và trạng thái sử dụng. Tạo nhà cung cấp hoặc SKU mới khi shop đang ngoại tuyến. Từ một mẫu có thể nhập nhiều màu và size trong cùng phiếu. Cho lưu dở, xem lại, xác nhận thực nhận và mở chứng từ đã nhập.
- **Kiểm kê và xử lý hàng** — Lọc hàng chờ kiểm, hàng lỗi, sắp hết, hết, chưa kiểm hoặc thiếu giá vốn. Khi thực đếm khác hệ thống, hiện số cũ, số đếm, chênh lệch, lý do và số mới dự kiến. Nếu có biến động trong khi đếm, yêu cầu đối chiếu lại SKU liên quan, không tự đè số mới.
- **Bán LIVE** — Trên dòng đã nhận diện, phiếu nhiều món và màn hình xác nhận, hiện khả dụng đúng SKU. Khi thiếu size, cho thấy số còn của từng lựa chọn. Đừng đổi sang màu hoặc size khác để né hết hàng. Tin đến, xem phiếu, chốt nháp, in và nhận cọc đều chưa làm thay đổi tồn kho.
- **Quản lý đơn** — Cho người bán thấy đang giữ bao nhiêu, còn thiếu bao nhiêu, đã bàn giao hay đang hoàn. Nếu thiếu hàng, hiển thị ví dụ “A01 hồng 90 cần 2, còn 1, thiếu 1”. Giữ nguyên phiếu và các chọn lựa khác. Không tự giảm số lượng đơn.
- Cập nhật cho các tab được cấp quyền sau khi DB commit. Khi nối lại phải đọc lại số dư. Không phát giá vốn, nợ nhà cung cấp, thông tin giao nhận hoặc dữ liệu kho sang chế độ xem shop công khai. Kiểm tra laptop 1366 px và màn hình 375 px, dùng được trên điện thoại, không che nút lưu, không đòi cuộn cả trang theo chiều ngang.

## 3. Quy ước số lượng và thời điểm ghi kho

Quản lý theo từng SKU bằng số nguyên không âm. Mỗi đơn vị vật lý chỉ nằm ở một vị trí. Số đang giữ là một phần của hàng tốt tại shop.

| Chỉ số | Ý nghĩa |
|---|---|
| Tốt tại shop | Hàng đạt kiểm tra còn ở shop, gồm cả phần đã giữ |
| Đang giữ | Phần hàng tốt được dành cho các đơn đã xác nhận, chưa xuất |
| Khả dụng | Tốt tại shop trừ đang giữ |
| Chờ kiểm | Hàng đã ở shop nhưng chưa kiểm xong, chưa bán được |
| Lỗi | Hàng hỏng hoặc cách ly tại shop, chưa bán được |
| Thực tế tại shop | Tốt tại shop cộng chờ kiểm cộng lỗi |
| Đang giao, đang hoàn | Hai trạng thái loại trừ nhau, đều ngoài shop. Không tính vào khả dụng |

Ví dụ tại shop có 10 bộ tốt (đã giữ 3 bộ trong số này), 1 bộ chờ kiểm và 2 bộ lỗi. Hãng vận chuyển đang giao 4 bộ khác. Thực tế tại shop là 13, trong đó bán thêm được 7. Khi giao hãng 3 bộ đã giữ, hàng tốt còn 7, đang giữ 0, đang giao 7, thực tế tại shop còn 10 và khả dụng vẫn là 7.

### 3.1. Gắn kho với vòng đời đơn

| Thao tác | Kết quả bắt buộc |
|---|---|
| Tạo hoặc sửa nháp, lưu liên hệ, xem và in lại, thu hoặc hoàn cọc | Giữ nguyên số lượng kho. Không xuất khi khách gửi tiền |
| Xác nhận đơn | Nhóm các dòng trùng SKU để tính tổng cần giữ, kiểm tra mọi SKU, giữ toàn bộ hoặc rollback toàn bộ cùng trạng thái đơn |
| Sửa đơn xác nhận, thêm nhóm từ LIVE, đổi size hoặc bỏ dòng | Tính chênh lệch theo SKU giữa phiên bản cũ và mới. Tăng hoặc nhả đúng phần chênh. Thiếu một SKU thì giữ nguyên toàn bộ đơn cũ, cọc, phiếu và số đã giữ |
| Hủy trước bàn giao | Nhả đúng số đang giữ một lần. Nếu đã có cọc, tiếp tục quy trình cần hoàn của ORDER-02. Hủy không tự ghi giao dịch hoàn |
| Soạn và sẵn sàng giao | Hàng còn ở shop, giữ nguyên phần giữ. Không xuất khi chỉ chuyển sang ready |
| Nhân viên xác nhận đã bàn giao hãng | Trừ hàng tốt và giảm giữ cùng số lượng, tăng đang giao, ghi giá vốn xuất một lần. Giữ liên kết mã đơn, phiên bản, dòng và mã bàn giao |
| Xác nhận giao thành công | Giảm đang giao, không xuất lần nữa. Chỉ ghi mốc giao để FIN-01 sử dụng. Không tự báo COD đã về |
| Giao thất bại hoặc phát sinh trả | Chuyển đúng phần liên quan sang đang hoàn. Với hàng trả sau khi đã giao thành công, mở yêu cầu hoàn tham chiếu dòng xuất, không giảm đang giao thêm lần nữa |
| Shop nhận hàng hoàn | Giảm đang hoàn, tăng chờ kiểm. Khả dụng chưa tăng |
| Kiểm hàng hoàn | Đạt thì chuyển vào tốt, lỗi thì cách ly. Cho tách kết quả từng phần, không nhận hoàn vượt số đã xuất còn được hoàn |

- Mặc định bàn giao trọn đơn một lần để phù hợp giao diện hiện tại. Nếu hệ thống đã có bàn giao từng phần, kiểm soát số lượng theo từng dòng và phần còn lại. Hỗ trợ nhận hoàn và phân loại từng phần. Sau bàn giao, chặn sửa SKU, số lượng hoặc hủy theo lối cũ làm hàng tự quay về shop. Dùng luồng trả hàng có chứng từ. Không làm mất chức năng đọc đơn, ghi nhận tiền phù hợp và xem lại phiếu.
- Thời hạn giữ do shop chọn, mặc định không tự hết hạn nếu chưa đặt. Chỉ tự nhả khi có hạn rõ ràng, đơn chưa bàn giao và thỏa chính sách hiển thị cho shop. Đơn có cọc cần người bán xử lý, không tự hủy hoặc tự hoàn. Khi nhả do hết hạn, hiển thị trạng thái cần giữ lại, không cho bàn giao nếu chưa giữ đủ. Có thể giữ lại sau khi kiểm tra tồn mới. Kiểm tra quá hạn sau khởi động lại và khi có thao tác kho, dùng thời gian server. Hai tiến trình xử lý cùng hạn không được nhả hai lần.
- Hàng tốt chuyển sang lỗi, hàng thiếu, hủy hàng hỏng, sửa số đếm và khôi phục sau kiểm đều có lý do và chứng từ. Cấm điều chỉnh làm số tốt thấp hơn số đã giữ. Trình bày đơn bị ảnh hưởng để người dùng quyết định.

## 4. Phiếu nhập, chi phí và giá vốn

### 4.1. Nhận hàng từ nhà cung cấp

Phiếu gồm số phiếu nội bộ, nhà cung cấp, mã chứng từ bên ngoài nếu có, ngày thực nhận, ghi chú, các SKU, số đặt nếu biết, số thực nhận, số tốt, chờ kiểm, lỗi, giá mua, giảm giá và chi phí mua chung. Hiển thị giá trị từng dòng, giá trị nhập kho và phần chênh với số đặt. Chỉ lượng thực nhận được ghi. Tổng phân loại phải bằng số thực nhận. Lưu nháp chưa tăng tồn. Chỉ khi người bán xác nhận nhận hàng mới ghi kho.

- Cho ghi số phải trả nhà cung cấp và phần đã trả theo chứng từ phục vụ đối chiếu đầu kỳ hoặc phiếu nhập. Phân biệt chưa rõ với 0. Không tự lập phiếu chi hoặc thêm khoản phí trả cho bên vận chuyển vào nợ nhà cung cấp. Để FIN-01 liên kết về sau bằng mã nguồn duy nhất.
- Mặc định phân bổ chi phí mua chung theo trị giá thực nhận sau giảm giá từng dòng. Nếu toàn bộ trọng số bằng 0, yêu cầu chọn cơ sở phù hợp, chẳng hạn số lượng. Phân bổ giảm giá chung trước phí, không cho giá trị âm. Phần lẻ VND được chia theo phần dư lớn nhất với thứ tự dòng cố định khi bằng nhau. Tổng tiền phân bổ phải bằng số chứng từ. Cất dữ liệu đầu vào và kết quả từng dòng để kiểm tra lại.
- Ghi rõ chi phí mua đầu vào và phí giao cho khách là hai khoản khác nhau. Chỉ tính phần chi phí mua thuộc lô đó vào giá trị nhập. Hàng chờ kiểm và lỗi có giá trị theo dõi riêng, chưa hòa vào giá vốn của hàng tốt cho tới khi chuyển trạng thái.
- Chặn nhập trùng khi bấm hai lần, mất phản hồi hoặc trùng số chứng từ đã xác định của cùng nhà cung cấp trong shop. Không coi hai lô hợp lệ cùng số tiền là trùng. Cho sửa phiếu nháp. Với phiếu đã ghi, tạo điều chỉnh có liên kết và lý do. Nếu đã xuất một phần, chặn đảo ngược làm âm hoặc âm thầm thay giá vốn các dòng đã xuất.

### 4.2. Bình quân di động theo SKU

Tính ở server trong cùng giao dịch ghi kho. Theo dõi cả số lượng và tổng giá trị hàng tốt còn lại cho từng SKU, kể cả hàng đang giữ. Đơn giá vốn bình quân chỉ là thương số để tính toán và hiển thị.

```text
Số tốt mới = số tốt trước nhập + số tốt nhập
Giá trị tốt mới = giá trị tốt trước nhập + trị giá phần tốt nhập sau phân bổ
Giá vốn bình quân mới = giá trị tốt mới / số tốt mới, khi số tốt mới > 0
```

- Dùng VND nguyên cho số tiền đã ghi, số học thập phân chính xác hoặc tỷ số cho bình quân trung gian. Không dùng giá bán thay giá vốn, không dùng số thực nhị phân để cộng tiền. Quy định làm tròn một lần và xử lý đồng dư. Khi xuất hết, đưa toàn bộ giá trị còn lại vào lần xuất cuối để tồn 0 không treo tiền lẻ. Kiểm tra miền giá trị và cách truyền BIGINT hoặc NUMERIC qua pg và JSON.
- Giữ hàng chưa khóa giá vốn. Bàn giao mới chụp số lượng, đơn giá vốn và tổng vốn xuất từng dòng. Phân bổ cho nhiều dòng cùng SKU sao cho tổng dòng đúng bằng vốn xuất SKU. Lần nhập mới không được sửa phiếu cũ. Hàng hoàn phải truy về lần xuất gốc, sử dụng giá vốn xuất gốc cho đúng lượng trở về. Tiền của hàng chờ kiểm, lỗi hoặc trên đường không được tính trùng trong giá trị hàng tốt.
- Khi có hàng không rõ giá vốn, hiển thị số lượng và cảnh báo thiếu dữ liệu. Nếu chưa tính được bình quân thì để trạng thái chưa xác định. Cho bổ sung vốn có nguồn và lịch sử riêng, không tự gán 0, không tự định giá lại các giao dịch đã khóa. Phân biệt hàng tặng có giá vốn bằng 0 đã xác nhận.
- Xử lý theo thứ tự giao dịch ghi kho và lưu riêng ngày chứng từ. Không cho nhập lùi làm thay đổi giá vốn đã khóa hoặc trùng hàng đầu kỳ. Có hướng xử lý điều chỉnh tại thời điểm hiện tại.

**Ví dụ bắt buộc.** Nhập 10 bộ giá 60.000đ rồi 10 bộ giá 80.000đ, không phí. Còn 20 bộ, giá trị 1.400.000đ, bình quân 70.000đ. Xuất 2 bộ, vốn xuất 140.000đ. Nhập tiếp 2 bộ giá 100.000đ thì còn 20 bộ trị giá 1.460.000đ, bình quân 73.000đ. Phiếu xuất vẫn 140.000đ. Nếu một bộ của lần xuất đó về và kiểm đạt, cộng lại đúng 70.000đ, còn 21 bộ tốt trị giá 1.530.000đ.

## 5. Tích hợp vào repo hiện tại

### 5.1. Đường ghi và dữ liệu

- Đọc migrations/001_drafts.sql, 002_managed.sql, 003_transfer_keys.sql. Tại mốc đối chiếu, danh mục ở draft_products và draft_variants, đơn ở managed_orders, các dòng và chứng từ lưu theo phiên bản. Mỗi phiên bản lặp lại cả danh sách dòng. Tuyệt đối không cộng tất cả managed_lines của mọi version để suy số lượng đã xuất. Khi sửa hoặc thêm nhóm, đối chiếu đúng phiên bản trước và sau trong một transaction.
- Tạo migration tiếp theo, dự kiến `004_stock.sql` nếu chưa có migration mới hơn. Thiết kế tối thiểu cho thiết lập và mốc kiểm kê của shop, nhà cung cấp, chứng từ nhập và chi phí, số dư SKU, giữ hàng theo đơn, xuất và hoàn theo dòng, kiểm kê và nhật ký phát sinh. Đảm bảo quan hệ cùng shop bằng khóa và ràng buộc DB. Mã SKU đã có phát sinh kho không được đổi, xóa hay tái sử dụng cho biến thể khác. Có thể ngừng bán và vẫn tra được lịch sử.
- Nguồn số liệu phải đối chiếu được. Mỗi lần ghi nhật ký có mã chứng từ, loại nghiệp vụ, SKU, thay đổi theo từng trạng thái, giá trị liên quan, mã đơn hoặc dòng gốc nếu có, lý do, thời điểm thực tế và thời điểm ghi. Không chỉnh hoặc xóa lịch sử đã chốt. Có truy vấn chỉ đọc đối chiếu tổng phát sinh với số dư, các khoản giữ với đơn đang mở, hàng đang đi với phiếu xuất và lượng đã hoàn. Chênh lệch phải hiện rõ, không tự sửa âm thầm.
- Cập nhật `lib/orders/migrations.js` gồm danh sách migration, latest, layout, quyền bảng, sequence, hàm và kiểm tra khóa/chỉ mục. Rà scripts/setup.js, scripts/check.js, scripts/test-postgres.js, tests/engine.js cùng mọi chỗ cố định phiên bản 003. Giữ các kiểm tra 003, nhất là managed_transfer_key, managed_transfer và chặn nâng cấp nếu dữ liệu cũ trùng cọc. Không cấp quyền quản trị cho shop_app.
- Tách logic kho thành module dễ kiểm thử. Xem `lib/orders/managed.js` ở manage, change, addFromChat và persist. Đặt giữ, điều chỉnh, nhả và xuất trong cùng transaction với thao tác đơn tương ứng, dùng chung client truy vấn. Không mở transaction kho tách biệt sau khi đơn đã commit. Bổ sung nhận diện chứng từ kho qua lib/orders/store.js và kiểm tra đổi SKU ở changeCatalog. Giữ kết quả khi gửi lại lệnh cũ, kể cả lệnh đã thực hiện trước khi bật kho.
- `managed_orders.stage` hiện giới hạn waiting, packing, ready, stopped. Nếu dùng trạng thái vận chuyển riêng, định nghĩa quan hệ với trạng thái soạn hàng. Nếu mở rộng stage, cập nhật ràng buộc hiện tại, kiểm tra chuyển bước ở server, lọc danh sách, sửa/hủy và bản in. Không dùng cờ “đã thu đủ” hoặc “đã in” thay trạng thái giao.
- Rà `lib/orders/manager-socket.js`, gateway.js, managed-read.js, practice.js và lib/server.js. Web đang ưu tiên tài nguyên trong client/ trước public/ và có tuyến managed-base.js. Đảm bảo sửa đúng tệp thực sự được nạp. Tích hợp với client/orders.js, client/group-editor.js, client/managed-view.js cùng màn hình quản lý tương ứng. Không sao chép thành ứng dụng quản lý kho độc lập.
- Cho phép quản lý kho cục bộ đúng shop ngay cả khi không có LIVE. Server quyết định shop và đích DB. Khi đổi sang xem thử, thu hồi quyền và bỏ dữ liệu kho đang hiển thị ở kết nối đó. Không nhận channel tùy ý từ client. Thực hành chỉ dùng dữ liệu giả của chính môi trường đó. Không ghi dữ liệu nhạy cảm vào log.

### 5.2. Chống bán vượt và ghi lặp

- Tận dụng thứ tự khóa hiện có là shop, phòng nếu có, sau đó khóa các bản ghi liên quan theo thứ tự nhất quán. Khóa các SKU theo thứ tự ổn định, gộp dòng trùng trước khi kiểm tra. Khóa phải có hiệu lực qua nhiều tab, phòng và tiến trình. Chỉ dựa vào số dư DB sau khi khóa. Giữ giao dịch ngắn. Không dùng số trên trình duyệt làm căn cứ trừ kho.
- Mỗi lệnh có ID ổn định khi gửi lại. Cùng ID và nội dung trả kết quả cũ, khác nội dung báo xung đột. Hai ID khác nhau không được ghi trùng cùng sự kiện bàn giao, nhận hoàn hoặc nhập hàng đã có định danh. Áp dụng version cho sửa đồng thời. Lỗi giữa giao dịch phải rollback cả đơn, kho, chứng từ, số dư và lịch sử. Chỉ phát Socket.IO sau commit.
- Trường hợp hai người bán cùng món cuối, báo cho người xác nhận sau biết số lượng mới và món nào thiếu, không tạo đơn xác nhận dở dang hoặc mất phiếu đang nhập. Đơn đã giữ phần của mình phải được tính đúng khi sửa, không tự coi chính phần đã giữ là thiếu hàng.
- Sau mất ACK, F5, khởi động lại hoặc nối lại, đọc lại kết quả đã commit từ DB. Tránh quét toàn bộ lịch sử mỗi khi có tin LIVE. Chỉ tải số dư cần thiết, cập nhật theo SKU thay đổi và phiên bản.

## 6. Tiêu chí nghiệm thu

Dùng khách và nhà cung cấp giả. Mỗi ca độc lập hoặc ghi rõ dữ liệu đầu vào. Lưu bằng chứng cả UI, kết quả server và dữ liệu đọc lại từ DB. Không hạ điều kiện cũ để vượt kiểm thử.

| Ca | Tình huống | Kết quả cần chứng minh |
|---|---|---|
| 01 | Nâng DB mới và từ DB 003 có nháp, đơn, cọc, phiếu. Chạy setup lần hai | Không mất dữ liệu, không tự bật kho, không tự sinh số dư, giữ quyền và chống trùng cọc |
| 02 | Có 10 bộ tốt (giữ 3), thêm 1 chờ kiểm, 2 lỗi và 4 đang giao | Tại shop 13, khả dụng 7. Không tính lại hàng đã đi. Chốt lại không tăng số |
| 03 | SKU chưa kiểm, đã kiểm 0, có số lượng nhưng chưa rõ vốn | Ba trạng thái tách biệt. Không lấy 10 triệu làm số dư hoặc tự điền giá vốn |
| 04 | Nhập 10 × 60.000đ và 10 × 80.000đ, sau đó xuất 2, nhập 2 × 100.000đ | Bình quân 70.000đ rồi 73.000đ. Phiếu xuất giữ vốn 140.000đ |
| 05 | Hai dòng trị giá 600.000đ và 400.000đ. Phí mua 100.001đ | Phân bổ 60.001đ và 40.000đ. Tổng 1.100.001đ. Xuất hết lô không treo đồng lẻ |
| 06 | Phiếu nhập nháp, ghi chính thức, mất ACK, gửi lại, tạo trùng bằng ID khác | Chỉ tăng kho một lần. Cùng mã chứng từ khác nhà cung cấp được xử lý theo đúng phạm vi |
| 07 | Còn 1 bộ hồng 90, hai khách khác nhau ở hai phiên xác nhận đồng thời | Đúng một đơn giữ được hàng. Khả dụng 0. Hủy trước giao trả đúng 1 bộ, hủy lại không tăng thêm |
| 08 | Một đơn có hai dòng cùng SKU và thêm một SKU thiếu | Kiểm tra lượng gộp. Thiếu bất kỳ món nào thì không giữ dở các món còn lại |
| 09 | Đang giữ size 90, đổi sang 100 hết hàng, sau đó nhập thêm và đổi lại | Lần đầu giữ nguyên 90 và đơn cũ. Lần sau nhả 90 và giữ 100 đúng một lần |
| 10 | Đơn 65.000đ đã cọc 50.000đ, bổ sung A01 hồng 90 + N01 | Đủ hàng thì tổng 165.000đ, còn thu 115.000đ, giữ đủ ba món. Thiếu nón thì vẫn 65.000đ, còn thu 15.000đ, giữ nguyên một món |
| 11 | Chốt nhóm từ LIVE, sửa lượng, bỏ dòng, in lại, cọc thêm, hoàn tiền | Tồn chỉ thay đổi theo chênh lệch hàng. Mỗi version mới của phiếu không tạo lại toàn bộ giữ hoặc xuất |
| 12 | Giữ quá hạn, không hạn, có cọc, khởi động lại, hai tác vụ cùng nhả | Chỉ nhả đúng một lần với đơn đủ điều kiện. Chặn giao khi chưa giữ lại |
| 13 | Soạn, sẵn sàng, bàn giao hai lần, sau đó giao thành công | Trước bàn giao chưa xuất. Bàn giao xuất một lần đúng vốn, giao thành công không trừ lần hai |
| 14 | Giao thất bại, đang hoàn, nhận lại 2 món, kiểm đạt 1 và lỗi 1 | Không có hàng bán thêm trước kiểm. Chỉ một món vào khả dụng, một món lỗi, không hoàn vượt số xuất |
| 15 | Nhận hoàn sau lần nhập mới ở ca 04 | Nhập lại một bộ đạt theo vốn 70.000đ, tổng 21 bộ trị giá 1.530.000đ |
| 16 | Kiểm kê khi có tab khác vừa giữ hàng. Điều chỉnh giảm dưới số đã giữ | Báo xung đột, không ghi âm. Từng điều chỉnh hợp lệ có chứng từ và lý do |
| 17 | Mất DB giữa lưu nhóm, mất ACK, F5, hai tab gửi ngược thứ tự SKU | Không ghi một phần, không nhân số lượng, không giữ khóa vô hạn, truy vấn đối chiếu không có sai lệch |
| 18 | Shop khác trùng tên SKU, chế độ xem công khai, thực hành, token cũ | Không đọc hoặc thay đổi chéo số dư, giá vốn, nhà cung cấp hay đơn |
| 19 | Màn hình 375 px và 1366 px, ít nhất 1.000 tin LIVE giả | Chọn biến thể và xem khả dụng được, giữ phiếu đang soạn, giới hạn 500 dòng chat như cũ |
| 20 | Chạy lại các bộ LIVE-01, ORDER-01, ORDER-02 và FIX-04 | Không hồi quy 8 ca gốc, không ghi trùng tiền cọc và không bỏ sót phụ kiện khi chốt hoặc thêm nhóm |

## 7. Thực hành, kiểm thử và bàn giao

Thêm nút **Thử quản lý kho** chỉ trong thực hành. Dùng một shop thử hoặc bộ SKU dành riêng có định danh duy nhất để không thay đổi các phiên thử cũ. Không giả định tạo phòng mới sẽ có kho trống. Chủ shop có thể lặp lại kịch bản mà không phải xóa dữ liệu. Đảm bảo kịch bản không tự tạo giao dịch tiền.

1. Mở kho và kiểm đếm 1 bộ hồng 90, 2 bộ hồng 100, 3 nón.
2. Tạo hai khách khác nhau cùng muốn mua bộ hồng 90 cuối cùng. Xác nhận ở hai tab, quan sát người thứ hai bị chặn. Hủy đơn đầu và xác nhận lại đơn thứ hai.
3. Bàn giao đơn, thử giao thất bại, nhận hoàn rồi đánh dấu đạt. Xem lại số bán được và từng phát sinh.
4. Chạy riêng ví dụ nhập hai giá và kiểm tra bình quân, giá vốn phiếu xuất, phí phân bổ, hàng lỗi và nợ nhà cung cấp. Có hướng dẫn tự kiểm tra dưới 5 phút trong README.

Ghi nhận baseline trước sửa ở bản sao thử. Dùng PowerShell, Node 24 và dependency theo lockfile. Sau khi kiểm tra đích thực sự là local, PGTESTDATABASE tách biệt và script vẫn tôn trọng cờ chọn schema, chạy tối thiểu các lệnh sau trong môi trường thử. Dùng bản sao thử độc lập nếu một tiến trình khác đang sử dụng schema thực hành hiện tại.

```powershell
$nodeDir = Join-Path $PWD '.runtime\node-v24.24.0-win-x64'
if (Test-Path -LiteralPath "$nodeDir\node.exe") {
    $env:Path = "$nodeDir;$env:Path"
}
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

- Tự kiểm tra mã thoát từng lệnh. Bổ sung các tệp mới vào scripts/test-postgres.js vì danh sách hiện liệt kê từng tệp. Bắt buộc dùng PostgreSQL thật cùng hai kết nối độc lập để thử khóa, cuộc đua món cuối, ghi đồng thời nhiều SKU, rollback, chạy migration lần hai và tính duy nhất. Kiểm thử logic độc lập có thể dùng PGlite. Chạy Chromium hoặc Edge với nguồn LIVE giả. Báo riêng ca nào không chạy được.
- Chỉ dùng schema shop_tests trong DB thử cho kiểm thử tự động. shop_practice dành cho kịch bản thực hành, shop_live dành cho bán thật. Không reset, DROP hoặc TRUNCATE DB hiện hữu, không chép dữ liệu khách thật vào test. Không in .env, mật khẩu, tên hoặc địa chỉ khách vào log. Không đổi locale của máy shop.
- Tạo docs/KIEM_THU_STOCK_01.md, cập nhật README và docs/ROADMAP_Shop_Tre_Em.md. Bàn giao danh sách tệp, migration, cách sao lưu và phục hồi đã thử trên DB riêng, quy trình nâng sau LIVE, cách kiểm kê đầu kỳ không đếm đôi, số ca đạt/lỗi/bỏ qua, URL thực hành hoạt động và phần cần chủ shop xác minh. Phân biệt kiểm thử mô phỏng với kiểm kê hàng thật. Không tự nhận chủ shop đã nghiệm thu.
- Giữ điểm dừng STOCK-01. Nêu dữ liệu FIN-01 có thể lấy từ phiếu nhập, số dư đầu kỳ, lịch sử vốn xuất, nợ nhà cung cấp, đơn và cọc hiện có. Chưa ghi bất kỳ số dư quỹ thật nào.
