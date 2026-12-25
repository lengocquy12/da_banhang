# Giai đoạn 4 · Đưa Góc Shop vào sử dụng thực tế

**Lệnh cho agent** — Trực tiếp viết mã, tích hợp, chạy thử và bàn giao một bản dùng được trên máy Windows của shop. Triển khai trọn các mục bên dưới trong cùng đợt. Ưu tiên để chủ shop sớm thử được một đơn từ đầu đến cuối. Tiếp tục các phần độc lập nếu còn thiếu tên miền, máy in, phiên LIVE hoặc thông tin payOS. Chỉ lập kế hoạch, dựng giao diện mẫu hoặc viết hướng dẫn thì chưa hoàn thành nhiệm vụ.

**Kết quả chủ shop cần thấy** — Mở ứng dụng một lần, đăng nhập, nhận đơn từ TikTok LIVE, website hoặc Zalo, bấm **Xác nhận đơn** để giữ hàng và tự in một bill đầy đủ. Sau khi giao, chủ shop đối soát COD hoặc kiểm tra khoản thanh toán, biết vốn nằm ở đâu và có thể phục hồi khi máy gặp sự cố. Website có luồng mua hàng thực sự trên điện thoại. Bản thực hành vẫn dùng riêng.

## 1. Bắt đầu từ đúng mã

- Repo [lengocquy12/da_banhang](https://github.com/lengocquy12/da_banhang). Mốc đã xác minh là [dfbecfc](https://github.com/lengocquy12/da_banhang/commit/dfbecfc890762b5f8edc9243b559ee36a7c80c04) trên `integration/shop-phase-3`, gồm giai đoạn 3 và PAY-01 FIX-01. Tại lúc soạn, `main` ở `102173f` còn thiếu cả hai commit. Không áp lại ZIP COD.
- Tại mốc này, lần kiểm tra độc lập ngày 24/12/2026 đạt 212/212 với `npm run test:pg`, không bỏ qua ca nào. Ba ca COD trong repo và hai ca bổ sung ở mục 8 đều phân biệt được mã trước và sau khi sửa. Hai ca ở dòng 06 được thử riêng, hãy thêm vào bộ hồi quy nếu chưa có. Dùng kết quả này để so sánh và chạy lại trên chính phiên bản bàn giao.
- Đọc hướng dẫn trong repo, `README.md`, `docs/ROADMAP_Shop_Tre_Em.md`, `docs/PHASE_3_CONTRACTS.md`, `docs/KIEM_THU_GIAI_DOAN_3.md`, `docs/TON_DONG_GIAI_DOAN_3.md`, `docs/PRINT_02_MAY_IN.md`, `lib/pay/README.md` và `lib/finance/README.md`. Đây là yêu cầu tiếp tục sau giai đoạn 3. Giữ các nguyên tắc bảo vệ dữ liệu và vận hành trong repo.
- Kiểm tra `git status --short --branch`, `git worktree list`, `git branch -avv`, lấy refs mới nếu truy cập được. Dùng `git merge-base --is-ancestor dfbecfc HEAD` kiểm tra mốc nền. Nếu đã squash hoặc đổi lịch sử, đối chiếu code và ba ca COD. Tạo hoặc tiếp tục `integration/shop-phase-4` từ bản mới nhất chứa đủ tính năng. Giữ thay đổi của người khác, dùng worktree riêng khi cần. Lưu prompt này trong `docs/` nếu chưa có. Không tự push, merge, reset, xoá nhánh hay dừng tiến trình ngoài phạm vi.
- Giữ Node 24, ESM, Express, Socket.IO, PostgreSQL 17 local và bộ gửi in Windows hiện có. Mốc DB ban đầu là 009. Đọc phiên bản mới nhất rồi thêm migration kế tiếp nếu cần, giữ nguyên các migration đã phát hành. Không viết lại toàn bộ frontend, tách hệ thống thành nhiều dịch vụ dư thừa hoặc tạo sổ tài chính song song.

### Cách làm nhanh

Trong lượt đầu hãy nối ngay đường **đăng nhập → tạo đơn web → xác nhận → giữ kho → hàng đợi in → giao → COD → tổng quan** trên DB cô lập. Sau đó hoàn thiện từng nhánh bên dưới. Nếu có thể chạy song song, phân công theo bảng, mỗi nhóm có vùng làm việc và DB thử riêng. Nếu chạy một mình, thực hiện theo cùng thứ tự phụ thuộc, không dừng để xin duyệt từng mục.

| Nhóm | Phần chịu trách nhiệm | Bàn giao cho phần còn lại |
|---|---|---|
| A | Khởi động, tài khoản, phân quyền, tích hợp | Chốt sớm ngữ cảnh shop, phiên, hợp đồng API, biến môi trường và thứ tự migration. Chỉ A hợp nhất file dùng chung. |
| B | Quản lý, LIVE, đơn, kho, in | Luồng xác nhận một lần, giao diện vận hành và kiểm tra phần cứng. |
| C | Cửa hàng, tra đơn và triển khai HTTPS | Địa chỉ công khai chuẩn, quy tắc định tuyến, giao diện khách mua và luồng mở thanh toán. |
| D | payOS, COD, FIN, sao lưu và phục hồi | Hợp đồng trạng thái thanh toán, đối soát, kiểm kê và bằng chứng phục hồi. |

Ghép sớm trên một bản chung. Ghi lại bất tiện nhỏ để xử lý sau khi shop dùng thử. Nếu phát hiện mất đơn, sai tồn, sai tiền, lộ thông tin, in trùng hoặc lỗi phục hồi, cô lập chức năng liên quan, sửa và chạy lại. Tiếp tục các chức năng còn lại.

## 2. Một bản quản lý dùng để bán

1. Hiện `server.js` mở `createLiveServer`, còn `scripts/shop-practice.js` dùng `createPhaseServer` cho thực hành. Nối đường chạy đa kênh với kho dữ liệu bán, quyền thật, LIVE và bộ in. Tái sử dụng `lib/phase3/server.js`, `context.js`, `orders.js` và `lib/orders/database.js`. Giữ các lệnh cũ hoạt động. Bổ sung một lệnh khởi động và một tệp `.cmd` dễ nhận ra cho chủ shop. Khởi động lại không sinh đơn, tiền hoặc bill cũ.
2. Có chẩn đoán trước khi chạy, hiển thị trạng thái DB, migration, đúng shop, tài khoản, máy in, LIVE, địa chỉ khách, thanh toán và lần sao lưu gần nhất. Thiếu máy in hoặc payOS thì nêu nguyên nhân và cho dùng các cách bán còn lại. DB sai đích, sai schema hoặc thiếu quyền thì khóa ghi và hướng dẫn khắc phục. Không chuyển ngầm sang DB khác.
3. Tách rõ **Thực hành**, **Nghiệm thu cô lập** và **Bán hàng**. Giữ `shop_tests`, `shop_practice` tách khỏi `shop_live`. Nghiệm thu đường chạy giống bán dùng DB chuyên biệt tên dễ nhận, dữ liệu tổng hợp, máy in và cổng thanh toán thay bằng bộ mô phỏng. Tạo cách kiểm tra riêng cho đường này, không nới kiểm tra đích bán của hệ thống. Bản bán không có lệnh tạo dữ liệu mẫu, mô phỏng webhook, mã thực hành hay nút đổi môi trường từ trình duyệt.
4. Giữ PostgreSQL trên máy shop. Cổng quản lý và Socket.IO chỉ dùng nội bộ, mặc định loopback. Tách cổng khách và cấu hình địa chỉ HTTPS công khai độc lập. Không công khai cổng 5432, máy in, quản lý hoặc quyền thiết bị. Không yêu cầu dịch vụ cloud để chạy bán tại máy.

## 3. Đăng nhập và phân quyền trên máy chủ

Bản thực hành đang cấp quyền thiết bị qua `lib/phase3/access.js`, `scripts/allow-device.js` và `shop.device`. Giữ cơ chế này cho thực hành nếu cần. Bổ sung tài khoản có tên, mật khẩu, phiên và nhật ký cho bản bán. Không dùng mã thiết bị cũ để đăng nhập bán.

| Người dùng | Được phép theo mặc định |
|---|---|
| Chủ shop | Quản lý nhân viên, LIVE, đơn, hàng, giá vốn, quỹ, thanh toán, báo cáo, cài đặt in và vận hành. |
| Nhân viên | Xem đơn trong shop, nhập Zalo, cập nhật liên hệ, xác nhận và chuyển bước soạn hàng theo quyền hiện hành. Xác nhận có thể kích hoạt bill tự động. Không tự cấp quyền, xem giá vốn, quỹ, ghi tiền hoặc đổi máy in. |
| Khách | Xem sản phẩm mở bán, đặt giỏ, tra đúng đơn của mình và mở yêu cầu thanh toán đã được shop cho phép. |

- Tạo chủ đầu tiên bằng lệnh cục bộ dùng một lần, nhập mật khẩu ẩn, không mật khẩu mặc định. Bổ sung đổi mật khẩu, đặt lại có kiểm soát, khóa nhân viên, xem và thu hồi phiên. Không để mất tài khoản chủ cuối cùng. Dùng thư viện xác thực được duy trì, băm mật khẩu bằng Argon2id hoặc lựa chọn tương đương theo hướng dẫn hiện hành.
- Phiên bán do máy chủ quản lý, cookie riêng cho quản lý với HttpOnly, SameSite phù hợp và Secure trên HTTPS. Tách tên miền quản lý và khách khi có thể. Cookie không được cách ly chỉ nhờ khác cổng. Không gửi bí mật quản lý đến cửa hàng. Kiểm tra CSRF, Origin và Host theo từng loại yêu cầu, giới hạn đăng nhập sai, đổi mã phiên sau đăng nhập. Hết hạn hoặc thu hồi phải chặn cả HTTP lẫn socket đang mở.
- Kiểm tra quyền ở từng thao tác và từng shop, gồm API cũ, đường dẫn trực tiếp và Socket.IO. Không nhận vai trò, shop, người thực hiện hoặc giá vốn từ client. Ghi người làm, hành động, giờ, mã đối tượng và kết quả cho thao tác quan trọng. Che dữ liệu cá nhân, tuyệt đối không ghi khóa và token. Thử hai tài khoản, hai shop, hai tab và việc hạ quyền khi đang mở màn hình.

## 4. Giao diện, LIVE, Zalo và in bill

**Tổ chức màn hình theo công việc.** Tận dụng `public/desk`, màn hình LIVE, quản lý đơn và kho hiện có. Trên máy tính, giữ danh sách bình luận bên cạnh đơn đang chọn. Trên điện thoại, cho chuyển nhanh giữa danh sách và chi tiết, giữ bộ lọc, cuộn và dữ liệu đang nhập. Các nút quan trọng dễ bấm, không che dòng cuối. Hiển thị tiếng Việt, tiền VND và thời gian Việt Nam. Bản bán không có mô tả kỹ thuật, mã giai đoạn hay số liệu minh họa.

- **Đầu ca** hiển thị đơn chờ xác nhận, chờ soạn, hàng sắp hết, lệnh in cần kiểm tra và tình trạng kết nối. Chỉ chủ shop thấy số tiền và công nợ tổng hợp. Bấm từng chỉ tiêu mở danh sách đã lọc. Phân biệt màn hình chưa có dữ liệu, đang tải, mất mạng và thao tác đã được ghi.
- **Trong ca** đơn web mới phải xuất hiện khi quản lý đang mở. Dùng thông báo sau commit hoặc tải lại có kiểm soát, đọc lại khi nối mạng, đối chiếu phiên bản trước khi lưu. Không xóa nội dung đang gõ hay tự giật về đầu danh sách. Tìm theo mã đơn, nguồn, người đặt, SKU và trạng thái. Hiển thị rõ đơn nhiều món, biến thể màu và size. Zalo tiếp tục nhập nhanh và sao chép giỏ, không tự gửi tin.
- **LIVE** nối lại connector đã dùng trong repo. Chỉ cho chốt ở kênh được cấu hình và xác minh thuộc shop. Shop khác đang LIVE công khai chỉ dùng để xem. Khi chuyển kênh, mất mạng hoặc mở lại phiên, không gán nhầm người hoặc nhân đôi tin. Phân biệt trùng ID sự kiện với khách chủ động lặp nội dung. Một bình luận nhiều món tự điền các dòng đủ dữ liệu, chỉ yêu cầu bổ sung phần thiếu hoặc mâu thuẫn. Không tự xác nhận từ bình luận.
- **Chốt** dùng cùng đường nghiệp vụ từ LIVE, web và Zalo. Giỏ gửi lên chỉ là yêu cầu. Khi xác nhận, kiểm tra giá, phiên bản và tồn từng SKU. Ghi đơn, giữ kho và tạo lệnh in nếu đã bật trong cùng giao dịch. Nếu thiếu một món, giữ nháp và chỉ rõ dòng thiếu. Bấm đôi, hai tab, mất phản hồi, tải lại hoặc gửi lại cùng yêu cầu chỉ tạo một lần.
- **Máy in FLive** chưa rõ model và kiểu kết nối. Dùng `lib/print`, `npm.cmd run printer:build` và `npm.cmd run printer:doctor` trên máy Windows phù hợp. Nhận diện hàng đợi, driver và khổ 58/80 mm đã xác minh. Không tự chọn máy mặc định khác khi máy cũ biến mất. Nếu thiết bị chưa ở máy chạy app, hiển thị cách kiểm tra và chọn lại. Giữ mô phỏng khi chưa có máy.
- Sau khi cấu hình một lần, chỉ bấm **Xác nhận đơn**, một bill cho toàn đơn, không hiện hộp thoại. In mã đơn, thời gian, thông tin cần cho giao hàng, tên hàng, màu, size, số lượng, đơn giá, tổng, đã nhận và còn thu theo ảnh chụp đơn lúc chốt. Cọc sau chốt, ghi COD hoặc gửi webhook không tự in lại. Giữ đúng cài đặt giữa các tab. Không chạy tự in đồng thời trên FLive và ứng dụng này cho cùng giao dịch.
- Không gọi driver trong transaction. Hết giấy, tắt máy, mất phản hồi hoặc khởi động lại không được làm mất đơn. Phân biệt hàng đợi Windows đã nhận với giấy đã ra. Chỉ gửi lại tự động nếu chắc chắn chưa gửi. Trạng thái không rõ cần người kiểm tra, in lại có lý do và nhãn **BẢN IN LẠI**. Thử hủy đơn đang chờ in, mất kết nối sau commit, đổi cấu hình giữa hai tab và phục hồi sau khi tắt ứng dụng.

## 5. Website cho khách và cách đưa lên Internet

1. Hoàn thiện `storefront-preview`, `lib/web/routes.js`, `lib/web/service.js` và phần cấu hình sản phẩm. Dùng danh mục, giá, tồn và hình ảnh thật do shop nhập. Trên điện thoại, chọn sản phẩm → màu, size, số lượng → giỏ nhiều món → liên hệ và địa chỉ → gửi đơn → tra cứu. Bổ sung xem trước và giảm dung lượng ảnh quá lớn. Không dùng dữ liệu thử làm hàng bán.
2. Khi giá hoặc tồn vừa đổi, trả về dòng cần sửa và giữ giỏ. Mất phản hồi phải tra cứu hoặc gửi lại cùng mã yêu cầu. Không coi khách trùng số điện thoại là cùng một đơn. Đường tra cứu chỉ mở đơn tương ứng, không để lộ chi tiết người khác, số nội bộ hay thông tin thanh toán trong log, đường dẫn chia sẻ hoặc thống kê truy cập.
3. Dùng cấu hình riêng cho địa chỉ khách bên ngoài. Hiện `lib/phase3/server.js` tạo URL loopback và so Host trực tiếp, còn `lib/web/routes.js` đối chiếu Origin, giao thức và dùng IP socket. Xử lý đúng HTTPS qua proxy, chỉ tin proxy đã cấu hình, giới hạn tần suất đúng người dùng, giữ kiểm tra nguồn. Không tắt các kiểm tra để trang chạy qua Internet. Ở chế độ bán không nhận `trial` để chọn shop.
4. Bàn giao cấu hình triển khai mẫu có thể chạy, ví dụ reverse proxy HTTPS đặt trước cổng khách, kèm lệnh kiểm tra và hoàn tác. Tận dụng hạ tầng được cấp nếu đã có. Không bắt buộc nhà cung cấp hoặc mua tên miền mới. Chỉ cho phép tài nguyên và API cửa hàng cần thiết tại `/shop/`, `POST /payos/webhook`, `GET /payos/return/:token` khi bật tương ứng và các đường khách đã liệt kê rõ. Mặc định chặn đường còn lại. Kiểm tra từ phía khách rằng quản trị, LIVE, Socket.IO, thư mục cấu hình và nội dung thực hành không được phục vụ.
5. Khi chưa có hạ tầng, chạy thử qua proxy cục bộ, trình duyệt di động mô phỏng và URL mẫu tách biệt. Chuẩn bị cấu hình thật, kiểm tra HTTPS và bài thử trên điện thoại dùng 4G sau khi được phép. Không ghi “đã công khai” chỉ vì mở được localhost. Nêu rõ nếu tiếp tục đặt máy chủ ở shop thì khi máy ngủ, tắt hoặc mất mạng, khách sẽ không đặt được và thông báo thanh toán có thể đến trễ. Hiển thị hướng kiểm tra, khởi động lại và đối soát sau gián đoạn.

## 6. Thanh toán payOS và đối soát COD

**Khách thanh toán được sau khi shop chốt và đã giữ hàng.** Tái sử dụng `lib/pay/qr.js`, `lib/pay/cod.js`, `lib/pay/service.js` và SDK đang khóa trong repo. Hiện trang tra cứu trả mã và trạng thái. Bổ sung cho chủ shop thao tác cấp và sao chép liên kết. Cho đúng khách mở yêu cầu đang hiệu lực từ trang tra cứu hoặc liên kết riêng. Hiển thị số còn phải trả, thời hạn, QR và nút mở trang payOS trên cùng điện thoại. Khách không được cấp quyền gọi API quản trị. Đơn đang chờ xác nhận, đã hủy, đã trả đủ hoặc đã hết giữ không cho thanh toán tiếp.

- Giữ COD và chuyển khoản xác minh thủ công hoạt động khi payOS chưa sẵn sàng. Kiểm tra `PAYOS_ENABLED`, `PAYOS_CHANNEL`, bộ khóa, tài khoản nhận và `PAYOS_PUBLIC_URL` theo README. Kiểm tra tiến trình thực tế nhận đúng cấu hình, không in giá trị khóa. Giữ bí mật ở máy chủ, chỉ cung cấp tệp mẫu trống. Tách bật tạo yêu cầu mới với xử lý các khoản còn treo khi tạm dừng.
- Tạo yêu cầu theo số còn phải thu phía máy chủ sau cọc, đúng shop và phiên bản đơn. Khi sửa đơn, đổi cọc, giao hãng hoặc hết giữ, khóa liên kết cũ trong app, xử lý hủy theo khả năng nhà cung cấp và vẫn nhận diện khoản đến trễ. Mất phản hồi khi tạo link thì tra theo mã đã lưu trước khi tạo thêm. Không gọi dịch vụ ngoài khi giữ khóa DB.
- Xác minh webhook bằng SDK. Kiểm tra kết quả, kênh, tài khoản nhận, mã đơn thanh toán, mã liên kết, VND, số tiền, mã giao dịch và thời điểm. Chỉ báo nhận thành công sau khi kết quả hợp lệ đã xử lý hoặc lưu bền vững để đối chiếu. Không tạo biên nhận từ dữ liệu kiểm tra webhook của nhà cung cấp. Trang quay về chỉ đọc trạng thái máy chủ. Không dùng tham số URL, ảnh chụp hay thông báo của khách để tự xác nhận.
- Một giao dịch chỉ tạo một biên nhận kể cả khi đồng thời có chuyển khoản nhập tay, webhook lặp, khởi động lại hoặc đối soát thủ công. Sai chữ ký không ghi tiền. Sai số tiền, sai đơn, tiền muộn, trạng thái chưa rõ hoặc thiếu webhook vào **Cần đối chiếu** theo bằng chứng. Bổ sung thao tác tra trạng thái với payOS khi mất mạng và cập nhật bằng cùng cơ chế chống trùng. Đổi trạng thái phải phản ánh trên đơn, báo cáo và trang khách.
- COD nhiều lần giao giữ nguyên FIX-01. Trong xem trước hiển thị riêng **COD còn thu hiện tại** và **Tối đa được ghi tại thời điểm đã chọn**. Dòng sai đánh dấu ngay cạnh mã vận đơn, chỉ rõ chênh lệch. Máy chủ kiểm tra lại khi ghi, tính gốc trước phí, tiền cọc, trả hàng, hoàn tiền và các đợt đã phân bổ. Sai một dòng chặn cả đợt. Không tự sửa ngày hoặc số tiền chứng từ cũ. Khi cần, xuất danh sách cần rà soát ở chế độ chỉ đọc.

## 7. Kiểm kê vốn, chốt ngày và phục hồi

**Vốn 10 triệu là mốc lịch sử.** Shop đã nhập và bán nhiều vòng. Khi chuyển sang dùng thật, tạo luồng kiểm kê có ngày bắt đầu, bản xem trước và xác nhận của chủ shop. Ghi số tiền mặt, tiền ngân hàng, hàng còn thuộc shop kể cả đang giao, COD chưa về, phải thu, tiền khách ứng, nợ, vốn góp thêm và khoản đã rút. Không tự cộng 10 triệu vào số dư hiện tại. Không đưa dữ liệu mẫu sang bán. Xác định các chứng từ đã nằm trong số đầu kỳ để tránh ghi trùng. Nếu thiếu lịch sử hoặc giá nhập, nêu phần thiếu và cho theo dõi từ ngày kiểm kê.

- **Chốt ngày** đối chiếu tiền đầu ngày, thu, chi, chuyển quỹ, hoàn, tiền chủ rút và số thực đếm theo từng tài khoản. Hiện chênh lệch, COD chưa nhận, hàng đang giao, đơn chưa xong và các khoản cần đối chiếu. Mở được từng chứng từ. Hỗ trợ lưu kết quả kiểm đếm và xuất bảng đối chiếu. Không tạo thu hoặc chi giả để cân sổ. Ghi nhận muộn phải để lại dấu vết.
- **Dòng tiền** giữ dự toán năm quỹ và tỷ lệ do chủ shop thiết lập. Không tự áp tỷ lệ mẫu. Hiển thị riêng tiền có thể dùng, vốn hàng, COD, tài sản ròng, lãi sau chi phí, trần nhập thêm và trần rút. Không tính COD chờ về là tiền sẵn dùng. Tiền nguyên VND, báo cáo theo `Asia/Ho_Chi_Minh`.
- **Sao lưu** cung cấp lệnh Windows chạy thủ công và cấu hình lịch tự động có thể bật sau khi duyệt. Dùng `pg_dump` dạng custom, ghi phiên bản, thời điểm, kích thước, checksum, trạng thái và chính sách lưu có thể chỉnh. Lập danh mục ảnh, tệp ngoài DB, cấu hình, quyền và thông tin cần phục hồi, bảo quản bí mật riêng. Hỗ trợ lưu bản thứ hai trên nơi khác đã được cấp quyền. Không tự tải ra dịch vụ ngoài, không đưa tệp sao lưu vào Git, không xóa bản cũ ngoài chính sách đã duyệt.
- **Thử phục hồi bắt buộc trên DB giả** dùng `pg_restore` vào DB mới tách biệt, từ chối đích bán hoặc DB đã có dữ liệu. Kiểm tra đúng phiên bản, quyền, số đơn, tổng tiền, tồn từng SKU, COD, tài sản ròng, ảnh và liên kết chứng từ trước/sau. Trong lúc phục hồi khóa gửi in, LIVE, webhook và tác vụ ngoài. Không phát lại lệnh in đang treo hay tự ghi tiền lần nữa. Thử một tệp lỗi trên bản sao, báo lỗi rõ và giữ nguyên nguồn. Ghi thời điểm sao lưu thành công gần nhất, thời gian phục hồi đo được và khoảng dữ liệu cần đối chiếu nếu gặp sự cố.

## 8. Kiểm thử để nghiệm thu

Bắt đầu từ cấu hình thử trong README. Dùng `PGTESTDATABASE` riêng, ví dụ `da_banhang_phase4_test`, khác `PGDATABASE`. Trước khi ghi, xác minh host, tên DB, schema, phiên bản và quyền, không in mật khẩu. Cổng 3012/3013 đang dành cho giai đoạn 3, có thể dùng 3022/3023 nếu trống. Không tác động các phiên đang thử dở.

```powershell
node --version
git status --short --branch
$env:PGTESTDATABASE = 'da_banhang_phase4_test'
$env:PRACTICE_PORT = '3022'
$env:SHOP_PORT = '3023'
npm.cmd run db:setup -- --test --practice
if ($LASTEXITCODE -ne 0) { throw 'Kiểm tra lại đích thử' }
npm.cmd run db:check -- --test --practice
if ($LASTEXITCODE -ne 0) { throw 'Chưa sẵn sàng kiểm thử' }
node --test --test-name-pattern="hai lần giao|nhập bù|chặn cả đợt hai đơn" tests/pay/pay.test.js
npm.cmd run test:pg
npm.cmd test
```

Chạy từng lệnh, kiểm tra mã thoát và xử lý lỗi. Cài phụ thuộc từ lockfile nếu cần trong bản làm việc riêng. Thêm các test mới vào lệnh chạy chung và script PostgreSQL tương ứng. Kiểm tra nâng cấp từ DB 009 có sẵn đơn, cọc, tồn, lịch sử in và COD, chạy migration lần hai vẫn giữ nguyên. Thử đọc lại dữ liệu sau khởi động. Chỉ dùng dữ liệu giả khi chạy tự động. Dùng Chromium hoặc Edge ở 375 px và 1366 px, kiểm tra cả đường thực hành lẫn đường nghiệm thu giống bán. Không tính ca bị bỏ qua là đạt.

### Các tình huống phải lưu kết quả

| Ca | Thao tác và kết quả mong đợi |
|---|---|
| 01 · Quyền | Đăng nhập chủ và nhân viên. Thu hồi phiên giữa chừng. API, tab cũ và socket đều phải từ chối thao tác đã mất quyền. Khách không thấy dữ liệu quản trị hoặc đơn khác. |
| 02 · Xuyên suốt | Khách đặt web trên điện thoại. Quản lý nhận đơn khi đang mở. Xác nhận, giữ kho, in một bill, giao, nhận tiền, xem lãi và truy ngược chứng từ. Thử thêm đơn Zalo và bình luận LIVE nhiều món. |
| 03 · Món cuối | Web và LIVE cùng chốt SKU còn một món. Chỉ một đơn giữ thành công, không âm tồn, không có bill cho đơn thất bại. Gửi lại yêu cầu cũ vẫn cho cùng kết quả. |
| 04 · COD hai lần giao | Hai món giá 120.000đ. Món đầu đã đối soát đủ. Sau khi giao món hai, nhập thêm 120.000đ bằng mã khác tại giây giao đầu. Phải chặn, COD hiện tại còn 120.000đ. Sửa thời điểm đúng mới cho ghi. |
| 05 · Cọc và phí | Món đầu 120.000đ, đã cọc 50.000đ, đã đối soát gốc 40.000đ phí 5.000đ. Sau khi giao món hai, nhập bù tại giây giao đầu trước khoản 40.000đ. Cho 30.000đ, chặn 30.001đ. Đợt gộp hai đơn có một dòng sai giữ nguyên cả quỹ lẫn dư nợ của hai đơn. |
| 06 · Đồng thời | Hai người cùng xem trước hợp lệ và nhập hai mã khác nhau cho cùng hạn mức lịch sử 120.000đ. Chỉ một khoản 120.000đ được ghi. Bổ sung ca tương đương UTC và UTC+7, đã thu 119.999đ thì chỉ nhận thêm 1đ tại mốc đó. |
| 07 · Thanh toán | Thử mất phản hồi, webhook lặp, sai chữ ký, sai số tiền, khách đã chuyển khoản tay, liên kết cũ và thanh toán đến muộn. Tra lại sau khi nối mạng. Không tăng tiền, giữ hàng hoặc in trùng. |
| 08 · Vòng vốn | Tiền 10 triệu, mua 100 món giá vốn 60.000đ, giao 2 món giá 120.000đ, nhận COD gốc 240.000đ trừ phí 20.000đ rồi rút 20.000đ. Kết quả phải là tiền 4.200.000đ, hàng 5.880.000đ, COD 0đ, tài sản ròng 10.080.000đ và lãi 100.000đ. Thử cả trả một món và hoàn theo chứng từ trong ca riêng. |
| 09 · Sự cố | Ngắt mạng, khởi động lại, tắt tự in, mất phản hồi sau commit, khôi phục DB và đối chiếu lại. Không phát lại tác vụ bên ngoài. Thử tắt kênh website mà vẫn xử lý được đơn tại shop. |
| 10 · Đưa lên mạng | Kiểm tra proxy, liên kết khách không chứa localhost khi cấu hình HTTPS, trang tra cứu trên điện thoại và callback. Ghi tách kết quả giả lập, thiết bị vật lý và URL Internet thực tế. |

## 9. Điều kiện mở bán và bàn giao

Tự làm hết phần có thể trên máy phát triển. Không cần chờ máy in hoặc payOS mới cho chủ shop thử phần quản lý, kho, web và COD trên dữ liệu cô lập. Các thao tác tác động bên ngoài chỉ thực hiện trong phạm vi chủ shop đã cấp quyền rõ ràng. Không tự mua dịch vụ, mở Internet, đổi DNS, đăng ký webhook thật, chuyển tiền, in ra giấy hoặc sửa DB bán khi chưa được phép. Nếu thiếu điều kiện, chuẩn bị lệnh, cấu hình mẫu, kiểm tra trước và hướng dẫn đúng một bước tiếp theo cho từng phần còn chờ. Không yêu cầu gửi mật khẩu hoặc khóa qua chat.

| Phạm vi | Điều kiện cần kiểm chứng trước khi bật |
|---|---|
| Bán tại máy | Đúng tài khoản, đúng DB, kiểm kê được chủ shop xác nhận, có bản sao lưu và phục hồi đã thử. Thử một đơn có đủ nhập, giao, thu và đối chiếu. |
| LIVE và in | Xác nhận đúng kênh của shop. Khi có thiết bị, chạy một đơn thử được phép, nhìn thấy đúng một bill đủ dòng trên giấy. Có cách tạm dừng và xem lại hàng đợi. |
| Website công khai | Có địa chỉ HTTPS được cấp, thử từ mạng ngoài, liên kết khách dùng được, quản lý tách riêng. Thông tin liên hệ, giao hàng, đổi trả và sử dụng dữ liệu khách do chủ shop cung cấp. |
| payOS thật | Đúng kênh và tài khoản nhận, đã kiểm tra webhook, một giao dịch được phép khớp giữa ngân hàng, đơn và sổ. Có đường đối chiếu và cách dừng cấp mã mới. |

Bàn giao theo thứ tự sau.

1. Mở bản nghiệm thu cô lập trên máy nếu môi trường cho phép. Cung cấp một lệnh khởi động, URL quản lý và cửa hàng cùng shop, cách tạo chủ đầu tiên và một kịch bản thử 10 phút. Chuẩn bị đơn web, Zalo và LIVE giả để chủ shop thử ngay. Tách khỏi bản chạy bán và báo rõ môi trường ở đầu trang.
2. Cập nhật README và `docs/ROADMAP_Shop_Tre_Em.md` với giai đoạn 4, trạng thái từng phần, kết quả và nhật ký. Tạo hướng dẫn ngắn cho chủ shop về đầu ca, xử lý đơn, cuối ngày, sao lưu và xử lý khi mất mạng, máy in lỗi hoặc tiền chưa khớp.
3. Bàn giao file cấu hình mẫu không chứa bí mật, lệnh kiểm tra, cấu hình HTTPS, quy trình chuyển phiên bản và quay lại an toàn. Nếu có giao dịch mới sau khi nâng cấp, giữ chứng từ và đối chiếu trước khi phục hồi. Không dùng bản sao cũ đè lên dữ liệu mới.
4. Báo nhánh, mã nền, thay đổi, lệnh đã chạy, số ca đạt/lỗi/bỏ qua, ảnh giao diện đã ẩn thông tin nhạy cảm và kết quả phục hồi. Kết luận riêng phần đủ điều kiện gộp mã, phần dùng thử tại máy và phần có thể bật thật. Gom các việc cần chủ shop xác nhận vào một danh sách ngắn ở cuối. Không khẳng định đã chạy dịch vụ thật nếu mới dùng mô phỏng.

### Tài liệu kỹ thuật cần đối chiếu khi triển khai

- [SDK Node.js của payOS](https://payos.vn/docs/sdks/back-end/node/) và [API thanh toán, webhook](https://payos.vn/docs/api/).
- [PostgreSQL 17 · pg_dump](https://www.postgresql.org/docs/17/app-pgdump.html) và [pg_restore](https://www.postgresql.org/docs/17/app-pgrestore.html).
- [Express chạy sau proxy](https://expressjs.com/en/guide/behind-proxies/), [OWASP quản lý phiên](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html) và [lưu mật khẩu](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html).
