# Tiệm Sữa Kid · GO-LIVE-01 · Tự nhận cọc qua payOS

**Đây là bản thay thế prompt GO-LIVE-01 dùng VietQR local.** Dùng duy nhất tài liệu này cho bước triển khai sau bản sửa payOS. Không kích hoạt phương án thu cọc thủ công, kể cả khi dịch vụ gặp lỗi. Giữ lịch sử giao dịch và công cụ xử lý ngoại lệ.

Hãy trực tiếp kiểm tra, tích hợp đúng bản sửa đã bàn giao, chạy thử rồi triển khai trên máy Windows của shop theo phạm vi được giao. Tự làm các việc độc lập trước. Nếu thiếu hạ tầng, quyền hoặc xác nhận giao dịch thật, báo chính xác phần còn thiếu và trạng thái hiện tại. Không báo bán được chỉ dựa vào bộ test.

## 1. Đích đến của chủ shop

**Xác nhận đơn → gửi link cọc riêng → khách chuyển khoản → phần mềm tự ghi cọc và tính COD → soạn hàng.**

- Zalo, nhập tay, TikTok LIVE của shop dùng chung quy trình. Một bình luận nhiều món chỉ bổ sung thông tin còn thiếu. Một lần **Xác nhận đơn** giữ đủ hàng, tạo yêu cầu cọc payOS đúng đơn và tự in đúng một bill khi máy sẵn sàng. Không bắt bấm thêm nút tạo QR, kiểm tra sao kê hoặc ghi tay cho khoản khớp.
- Chủ shop đặt một mức cọc cố định. Số phải cọc tối đa bằng tổng đơn, trừ phần đã nhận hợp lệ. Khách chỉ thấy số cần chuyển và số thu khi giao. Giữ **Sao chép tin cọc** để chủ shop gửi riêng cho đúng người. Không tự nhắn khách, không thêm lựa chọn phương thức, không hứa đã tích hợp gửi Zalo tự động.
- Khi webhook hợp lệ hoặc lần tra lại có đầy đủ bằng chứng khớp yêu cầu, hệ thống tự ghi một biên nhận, cập nhật quỹ, COD, màn hình shop và khách. Ngừng hiển thị QR đã trả. Không tự in bill lần hai. Chỉ cho soạn khi giữ đủ hàng, đủ cọc và không còn khoản phải đối chiếu.
- Khoản thiếu, dư, muộn, nhiều lần chuyển chưa xác minh, sai thông tin hoặc chưa rõ kết quả vào **Cần đối chiếu**. Đó là ngoại lệ cần xử lý. Không tự ghi theo tổng, tự miễn cọc, chuyển sang COD toàn bộ hay tự phát mã ngân hàng khác. Khi payOS không sẵn sàng, giữ nháp hoặc đúng trạng thái chờ của đơn đã chốt, không yêu cầu khách trả lần nữa.

## 2. Phối hợp với agent đang sửa payOS

Repo [lengocquy12/da_banhang](https://github.com/lengocquy12/da_banhang). Tại lần kiểm tra ngày 29/12/2026, `main` và `ux/UX-01` cùng ở [0d42ea0](https://github.com/lengocquy12/da_banhang/commit/0d42ea042186fdd1cf83df420c95337d3f236185). UX-01 FIX-02 đã có trên main. Đây là mốc trước bản sửa tra cứu nhiều giao dịch payOS.

1. Kiểm tra remote, tình trạng worktree và phiên bản trên máy. Chạy `git status --short --branch`, `git worktree list --porcelain` và `git fetch origin`. Xác nhận commit trên thuộc lịch sử main bằng `git merge-base --is-ancestor 0d42ea042186fdd1cf83df420c95337d3f236185 origin/main`. Không merge lại UX, không tự lấy nhánh mới nhất.
2. Nếu agent khác còn đang sửa, giữ nguyên worktree, DB thử, tiến trình và các thay đổi của họ. Dùng thư mục và cụm PostgreSQL riêng để chuẩn bị QA, kiểm tra hạ tầng, thiết bị và sao lưu. Không chạy trùng bộ test trên cùng DB. Chưa có commit sửa thì chưa triển khai thu tiền thật.
3. Xác định chính xác SHA bản sửa bằng Git hoặc bàn giao của agent. So diff với main, kiểm tra mã nguồn và bài tái hiện (`lib/pay/reconcile.js`, `lib/pay/qr.js`, `tests/pay/ux-qr.test.js` và các tệp thay đổi). Không kết luận đã sửa dựa vào tên nhánh. Nếu đã tích hợp, dùng đúng SHA main chứa bản sửa. Nếu chưa, thử tích hợp trên bản sao sạch, lưu SHA main cũ và SHA dự kiến phát hành. Không đưa thay đổi ngoài nhiệm vụ vào main.
4. Chỉ sau mục 3 đạt, fetch lại, xác minh hai SHA không đổi. Khi được giao tích hợp chính bản sửa đó, dùng main sạch, ưu tiên `git merge --ff-only <SHA-đã-thử>` rồi `git push origin refs/heads/main:refs/heads/main`. Nếu cần PR thì tuân thủ quy trình repo. Không đẩy khi có commit local lạ, xung đột, chưa rõ quyền hoặc có cơ chế tự triển khai ngoài ý muốn. Không force push, xóa nhánh hay reset. Không đổi mã trong thư mục đang chạy. Xác minh `git ls-remote origin refs/heads/main` và SHA bản cài. Nếu nội dung tích hợp thay đổi, chạy lại QA trên bản sẽ phát hành.

Đọc `README.md`, `docs/UX_01_FIX_02_KIEM_THU.md`, `docs/GD4_VAN_HANH.md`, `docs/GD4_TIEN.md`, `docs/GD4_DON_IN.md`, `lib/pay/README.md` và `deploy/shop.env.example`. Kiểm tra lại hành vi nếu mã mới khác mốc nêu trên. Hướng dẫn dự phòng chuyển tay trong tài liệu cũ không áp dụng cho đơn mới đợt này.

## 3. Kiểm thử độc lập trước khi tích hợp

Dùng Node 24 có Argon2, npm theo Node đó, Chrome, PostgreSQL 17 kèm công cụ client. Đọc `scripts/setup.js` và `lib/orders/database.js`. Dùng cấu hình QA tách biệt, ưu tiên cụm PostgreSQL riêng. Bảo đảm có mật khẩu quản trị riêng phục vụ khởi tạo QA và thử phục hồi. Biến môi trường của tiến trình có thể ghi đè `.env`. Xác minh host, cổng, tên DB, schema và role trước khi ghi. Không dùng cấu hình, dữ liệu, máy in hoặc khóa thanh toán của shop để chạy test.

Trong cửa sổ QA, đặt `PGDATABASE` là tên đích giả tách biệt, `PGTESTDATABASE` là DB test riêng. Hai bài trial và recovery chỉ định cứng `da_banhang_phase4_qa_acceptance`. Kiểm tra DB này dành riêng cho QA và không dùng chung với bản thực hành của chủ shop. Chạy tuần tự, không cho hai bộ test dùng chung hàng đợi in cùng lúc.

```powershell
npm.cmd ci
$env:PGACCEPTDATABASE = 'da_banhang_phase4_qa_acceptance'
npm.cmd run db:setup -- --test --practice --acceptance
npm.cmd run db:check -- --test --practice --acceptance
$env:ORDER_PG_TEST = '0'
npm.cmd test
node --test tests/phase4/ux-fix02.clock.js
npm.cmd run test:pg
$env:ORDER_PG_TEST = '1'
node --test tests/phase4/ux-fix02.clock.js
Remove-Item Env:ORDER_PG_TEST
npm.cmd run test:trial
npm.cmd run test:recovery
```

Không gọi `db:setup` thiếu cờ đích vì mặc định có cả live. Không chạy `shop:trial` vào DB tự động ở trên. Khi cần thực hành UI, dùng DB nghiệm thu riêng đã khởi tạo và đọc URL in ra.

Kiểm tra mã thoát từng lệnh. Trong QA dùng SDK đã cài với phản hồi và thông báo ký thử, dữ liệu giả và máy in mô phỏng. Dùng thử nghiệm HTTPS cô lập của repo. Tách rõ kết quả PGlite, PostgreSQL và phần chưa kiểm thử thực tế. Không chỉnh kỳ vọng test để cho qua.

### Bằng chứng tối thiểu

Các con số dưới đây chỉ dùng thử. Mức cọc thật do chủ shop chọn.

| Tình huống | Kết quả bắt buộc |
|---|---|
| Đơn nhiều món 240.000đ, cọc 50.000đ, bấm chốt lặp rồi tải lại | Một đơn, một lượt giữ đúng từng SKU, một yêu cầu cọc có hiệu lực, một bill cho đơn chat. Chưa tự ghi thu khi chỉ tạo mã. |
| Đơn 35.000đ với mức cọc 50.000đ | Chỉ yêu cầu 35.000đ. Nhận đủ thì COD 0đ. |
| Một giao dịch 50.000đ đúng tài khoản, liên kết, đơn, tiền tệ, thời hạn và mã giao dịch | Webhook đã xác minh tự ghi một lần, COD còn 190.000đ. Giao diện tự cập nhật. Chủ shop không cần thao tác ghi tiền. |
| Webhook đến hai lần, hai tab, khởi động lại hoặc webhook về sau lần tra tự động | Vẫn một biên nhận, quỹ tăng 50.000đ, không in lặp. Mất webhook thì tác vụ nền tra yêu cầu cũ, tự ghi nếu đủ điều kiện. Không tạo link trùng. |
| Một lần tra payOS trả GD-A 20.000đ và GD-B 30.000đ | Hiện đúng hai khoản riêng để xác minh. Không tạo biên nhận tổng. Tra lại, đảo thứ tự, xác minh ngược, xử lý sau hạn hoặc đã có một biên nhận đều không thu trùng. Khi xác minh đủ có hai biên nhận, tổng 50.000đ, COD 190.000đ. |
| Chữ ký sai, webhook mẫu, người dùng mở trang trả về, tham số thành công trên URL | Không tăng tiền, không in, không đổi đơn thành đã cọc. Xác minh dữ liệu trên máy chủ bằng SDK. |
| Chuyển sai số tiền, sai liên kết, quá hạn, thiếu mã, giao dịch mâu thuẫn, tiền vượt nợ | Giữ bằng chứng theo đúng giao dịch. Không tự ghi theo nhãn PAID, không cho giao khi còn nghi vấn, không tự hoàn tiền. |
| Đã cọc, qua hạn giữ cũ, còn giữ hàng và nhận thêm 30.000đ hoặc 190.000đ đã xác minh | COD tương ứng 160.000đ hoặc 0đ. Chặn giao nếu vận đơn cũ chưa được cập nhật. Không tự in lại. |
| Mất kết nối lúc tạo mã hoặc trả kết quả | Tìm lại đúng yêu cầu cũ. Không chuyển sang kênh khác, không giục chuyển lại. Hiển thị trạng thái rõ ràng và cảnh báo nếu hết lượt tra. |

Chạy lại hai ca FIX-02 qua hạn và đơn web nhiều khoản trên môi trường mô phỏng. Đơn web chỉ xác nhận và in một lần sau khi đủ cọc và hết cảnh báo. Kiểm tra mobile 375 px lẫn desktop. Không dùng môi trường thật để tái hiện lỗi.

## 4. Chuẩn bị thanh toán tự động

Đối chiếu `lib/pay/provider.js`, `lib/pay/request.js`, `lib/pay/guest.js`, `lib/web/edge.js`, `lib/web/service.js`, `lib/operations/runtime.js`, `scripts/shop.js` và `deploy/guest-https.js`. Tài liệu chính thức có [hướng dẫn tạo kênh payOS](https://payos.vn/docs/huong-dan-su-dung/kenh-thu/tao-kenh-thanh-toan/), [webhook thanh toán](https://payos.vn/docs/du-lieu-tra-ve/webhook/) và [API xác nhận webhook](https://payos.vn/docs/api/).

### Thông tin cần thiết tại máy

- Kiểm tra shop đã có kênh thu payOS xác thực, liên kết đúng ngân hàng, tên quỹ nhận, số tài khoản, kênh TikTok, tên miền HTTPS ổn định và proxy chuyển đến dịch vụ khách. Gom phần còn thiếu để chủ shop điền một lượt ngay trên máy. Không yêu cầu gửi khóa bí mật qua chat hoặc ảnh chụp.
- Đọc cấu hình hiệu lực, kể cả biến môi trường ghi đè `.env`. Giữ `PAYOS_CLIENT_ID`, `PAYOS_API_KEY`, `PAYOS_CHECKSUM_KEY` tại máy chủ. `PAYOS_CHANNEL` khớp mã shop trong ứng dụng, `PAYOS_ACCOUNT` là tên quỹ, `PAYOS_ACCOUNT_NUMBER` là số tài khoản nhận dạng chuỗi. Bảo toàn số 0 đầu. Không in giá trị bí mật hoặc ghi chúng vào Git, trình duyệt, đối số lệnh hay báo cáo.
- `SHOP_PUBLIC_URL` và `PAYOS_PUBLIC_URL` cùng một địa chỉ gốc HTTPS thật, không kèm đường dẫn. `SHOP_TRUSTED_PROXY` là IP thực tế của proxy liền kề đã kiểm tra. Khi dùng proxy kèm repo, kiểm tra riêng biến của tiến trình proxy, gồm `SHOP_PAYMENT_ROUTES=1`, `SHOP_PORT`, `SHOP_TLS_CERT`, `SHOP_TLS_KEY` và `SHOP_TLS_BIND`. `node deploy/guest-https.js --check` chỉ kiểm tra cấu hình, không chứng minh payOS đã gọi được từ ngoài.

### Mở trang cọc, giữ cửa hàng trực tuyến đóng nhận đơn

Theo mốc đã xem, `SHOP_WEB_ENABLED=0` chặn cấp mã payOS mới và chặn trang cọc. Khi kích hoạt cần `SHOP_WEB_ENABLED=1`. Giữ công tắc nhận đơn trong **Cài đặt → Cửa hàng** đóng cho đợt bán qua LIVE, Zalo và nhập tay. Kiểm tra đúng trạng thái đã lưu và xác nhận từ ngoài không đặt được đơn mới trên web. Nếu shop đang bán web thật, không tự đóng kênh đang hoạt động, cần thống nhất trước khi chuyển.

- Chỉ công khai qua HTTPS những tuyến khách cần thiết. Hỗ trợ `POST /payos/webhook`, `GET /payos/return/:token` và link riêng `/shop/#pay=…` gồm tài nguyên giao diện cần dùng, đọc catalog ở trạng thái đóng và `POST /shop/api/payment`. Phần sau dấu # do trình duyệt xử lý. Kiểm tra bằng điện thoại qua mạng di động. Link phải mở đúng QR, số tiền và trạng thái, không bắt khách chọn phương thức hoặc nhập lại đơn. Kiểm tra không lộ dữ liệu đơn khác. Nếu cấu hình đang làm hỏng link cọc, xử lý trong QA trước, không tự mở toàn bộ gian hàng.
- Giữ cổng quản lý, `/desk-api`, Socket.IO quản lý và PostgreSQL trên loopback. Không public trực tiếp cổng nội bộ. Giữ kiểm tra tên miền, TLS, IP proxy, header chuyển tiếp và chữ ký. Không nới kiểm tra để chạy qua tunnel. Nếu thiếu hạ tầng, chuẩn bị cấu hình mẫu không có khóa, nêu chính xác bước còn thiếu. Không tự mua dịch vụ, thay DNS, mở cổng hay sửa kênh đang sử dụng ngoài phạm vi được phép.
- Máy chạy ứng dụng, PostgreSQL, mạng và proxy cần hoạt động để nhận thông báo tức thời. Thử mất kết nối rồi phục hồi trong QA. Kiểm tra tiến trình tự tra cứu còn chạy khi đóng tab. Tại mốc gốc, `scripts/shop.js` chạy đồng bộ lúc khởi động và mỗi 60 giây, còn `lib/pay/reconcile.js` có giới hạn lượt tra và khoảng chờ. Không hứa ghi nhận tức thời khi máy tắt.

## 5. Sao lưu và chuyển bản trên Windows

Mở cửa sổ Windows riêng, loại bỏ giá trị QA trong phiên đó. Xác định đúng tiến trình ứng dụng, thư mục đang chạy, shortcut, tài khoản Windows, cổng và cụm PostgreSQL. Không dừng toàn bộ Node hay PostgreSQL. Dùng DB của dự án trên loopback, tuyệt đối không đụng các kết nối DBeaver của đơn vị khác.

1. Đối chiếu `PGDATABASE` với `SHOP_SALES_DATABASE`, schema `shop_live`, role ứng dụng ít quyền, admin riêng và đúng kênh của shop. `PGTESTDATABASE` vẫn cần tên hợp lệ, khác đích bán, kể cả khi setup live. Nếu không tìm thấy DB dự kiến, kiểm tra lại máy và cổng. Chỉ tạo DB bán mới khi xác định shop thực sự bắt đầu với DB trống.
2. Kiểm kê đơn mở, hàng giữ, bill, quỹ, COD và mọi QR, kể cả mã đã gửi cho khách trước khi đổi kênh. Giữ nguyên chứng từ gốc. Không tự hủy, thay mã hoặc yêu cầu khách chuyển lần hai. Nếu đang có payOS, bảo toàn luồng nhận và tra cứu cũ, không ghi đè webhook đang phục vụ hệ thống khác.
3. Khi shop sẵn sàng ngừng ghi, hoàn tất thao tác đang dở, tạm dừng tự in, ngắt LIVE và đóng đúng ứng dụng cũ. Giữ riêng bản chạy cũ, SHA, lockfile, cấu hình và quyền truy cập. Ghi mốc ngừng ghi theo giờ Việt Nam.
4. Với DB có sẵn, tạo bản sao nhất quán trước nâng cấp bằng công cụ tương thích bản cũ, hoặc `pg_dump` 17 dạng custom qua dòng lệnh hay DBeaver. Giữ ngoài repo tại nơi riêng tư, kiểm tra kích thước và SHA-256. Phục hồi thử vào DB trống khác tên, không nối máy in hoặc kênh thanh toán. So số đơn, dòng hàng, tồn và hàng giữ theo SKU, số dư từng quỹ, cọc, COD, QR, ảnh, tài khoản và lệnh in với nguồn. Chỉ liệt kê nội dung dump chưa đủ. Nếu cần, diễn tập nâng cấp trên một bản sao tách biệt không kết nối dịch vụ thật.
5. Có lỗi phục hồi, dữ liệu lệch, phiên bản không xác định hoặc chưa chắc đúng shop thì dừng ghi. Bảo toàn nguồn. Không reset DB, xóa dữ liệu cũ hay tự tạo DB trắng để bỏ qua lỗi.

Dùng thư mục phát hành đúng SHA main đã thử. Chạy `npm.cmd ci`, giữ đúng Node 24. Đặt `PG_BIN` nếu cần và `SHOP_BACKUP_DIR` là đường dẫn tuyệt đối bảo mật ngoài repo. Nếu có ổ riêng phù hợp thì thêm `SHOP_BACKUP_COPY_DIR`. Bổ sung đúng `SHOP_TIKTOK_ID` và `SHOP_OWNER_ID` số đã xác minh, không đoán. Tách quyền admin khỏi role ứng dụng.

- Bản gốc ở migration 013. Đọc lại migration của bản sửa được bàn giao. Nếu đã đúng phiên bản và hợp lệ thì bỏ qua setup. Chỉ chạy `npm.cmd run db:setup -- --live` cho DB mới đã xác minh hoặc nâng cấp trên đường đã diễn tập và có phục hồi đạt. Giữ nguyên nghĩa vụ các đơn cũ. Chạy `npm.cmd run db:check -- --live` và đối chiếu số liệu.
- Chỉ khi chưa có chủ shop mới chạy `npm.cmd run shop:owner -- --live` cho chủ tự nhập mật khẩu ẩn. Chạy `npm.cmd run printer:build`, `npm.cmd run printer:doctor` rồi `npm.cmd run shop:doctor -- --live`. Đọc từng mục. Mở đúng một tiến trình bằng `Mo-Goc-Shop.cmd` hoặc `npm.cmd run shop:start`. Kiểm tra nhãn bán hàng, đúng shop, địa chỉ quản lý mặc định `http://127.0.0.3:3032/`. Không sử dụng bản thực hành để nhận tiền.

**Kho và tiền** — Đối chiếu số lượng bán được, hàng đang giữ và giá vốn theo SKU. Kiểm đếm tiền mặt, tài khoản ngân hàng, COD chưa về, hàng đang giao, cọc đã nhận, công nợ, vốn góp và tiền đã rút. Với sổ mới, cho chủ shop xem trước và xác nhận số đầu kỳ theo số thực. Nếu đã mở sổ, không mở lại. Vốn ban đầu 10 triệu đã luân chuyển, không tự cộng lại 10 triệu vào quỹ hoặc coi COD chưa về là tiền sẵn có.

**Máy in FLive** — Xác định đúng máy vật lý qua tên hàng đợi, driver, cổng và khổ giấy thực tế. Không đoán theo thương hiệu. Vào **Cài đặt → Máy in bill**, chọn đúng máy và khổ 58 hoặc 80 mm theo giấy đang lắp. In thử bằng chức năng của app khi có người tại máy. Kiểm tra tiếng Việt, mép giấy, nội dung, số bản. Chỉ sau khi giấy đạt mới bật **Tự in khi xác nhận** trên một ứng dụng duy nhất. Nếu chưa thử giấy, để tắt tự in và báo rõ tình trạng. Không đánh dấu in đạt bằng kết quả mô phỏng. Khi kết quả in chưa rõ, đối chiếu giấy, lịch sử và hàng đợi trước khi in lại có lý do.

## 6. Kích hoạt theo thứ tự

1. **Chưa cấp mã mới.** Nếu đang chuyển từ cách thu khác, kiểm kê mã cũ trước khi bật. Với cấu hình payOS đúng kênh và HTTPS đã chuẩn bị, dùng `PAYOS_ENABLED=0` và `PAYOS_RECONCILE=1` để thử tiếp nhận mà chưa cấp mã mới. Kiểm tra máy chủ nhận đúng cấu hình. Trước lần khởi động, kiểm tra cả chính sách cọc cũ và hàng đợi. Nếu từng bật thu cọc local thì tạm dừng cấp mã theo công cụ của bản đang chạy, xử lý riêng yêu cầu dở. Cờ dừng payOS không tự tắt chính sách local. Giữ đơn mới ở nháp.
2. **Xác minh webhook.** Chủ shop hoặc người được cấp quyền cấu hình URL HTTPS kết thúc bằng `/payos/webhook` tại đúng kênh trên [my.payos.vn](https://my.payos.vn/). Kiểm tra URL đang dùng trước khi thay. Xác minh webhook mẫu có chữ ký hợp lệ nhận phản hồi 2xx, không sinh biên nhận hay thay đổi đơn. Đừng coi trang quay về hoặc phép thử đăng ký là bằng chứng giao dịch thành công.
3. **Bật cấp mã cho lần thử có kiểm soát.** Khi các điều kiện trên đạt, dùng `SHOP_WEB_ENABLED=1`, `PAYOS_ENABLED=1`, `PAYOS_RECONCILE=1`. Khởi động lại đúng tiến trình khi thay biến môi trường. Chủ shop vào **Cài đặt → Cọc và thanh toán → payOS · Tự đối chiếu**, đặt mức cọc thật, kiểm tra tài khoản, bật **Tự động tạo yêu cầu cọc cho đơn mới** và lưu. Kiểm tra lại sau tải trang. Không ghi thẳng DB. Không bật công tắc bán hàng web. Nếu chưa có đủ điều kiện, không phát mã cho khách.
4. **Kiểm tra khả năng khôi phục.** Chạy `npm.cmd run shop:backup -- --live`, dùng đúng cặp dump và manifest đó với `npm.cmd run shop:restore -- --live --file "<đường dẫn tuyệt đối tới tệp .dump>"`. Xác minh DB phục hồi mới, cô lập và đối chiếu đạt. Không nối DB phục hồi với payOS hoặc máy in thật.
5. **Một giao dịch thật do chủ shop kiểm soát.** Chỉ dùng đơn hợp lệ được chủ shop đồng ý. Không tự tạo giao dịch, không thao tác ứng dụng ngân hàng hoặc chuyển tiền thay shop. Chủ shop kiểm tra link riêng trên 4G, đúng người nhận, số tiền và nội dung. Sau khi chuyển, quan sát tự cập nhật khi không bấm xác nhận thu. Đối chiếu lần nghiệm thu này với báo có ngân hàng, mã giao dịch, một biên nhận, một lần tăng quỹ, COD, hàng giữ, bill và trạng thái trên điện thoại. Không nhập thu lần nữa. Nếu chưa thể thử thật, ghi rõ đang chờ nghiệm thu, không tuyên bố đã vận hành tự động.
6. **Bán với 5–10 đơn đầu.** Sau khi ca thật đạt, chỉ xem hàng đợi ngoại lệ và tổng kết ca. Khi COD đổi, cập nhật ở hãng và trên đơn trước khi giao, kể cả về 0đ. Thu cọc payOS và đối soát COD từ hãng là hai nghiệp vụ riêng. Ví dụ hãng thu 190.000đ trừ phí 20.000đ, shop nhận thêm 170.000đ. Cộng cọc 50.000đ được 220.000đ tiền về. Không ghi lại doanh thu hay coi toàn bộ tiền về là lãi. Cuối ca kiểm quỹ, đơn dở, hàng hoàn, phí và sao lưu.

## 7. Khi có sự cố và lúc bàn giao

- Chưa rõ tiền đã về thì dừng giao đơn liên quan, giữ yêu cầu cũ để tra. Không tự cấp QR khác hoặc chuyển về thu cọc thủ công. Khi cần dừng cấp mới, giữ đúng tài khoản, webhook và địa chỉ cũ, chuyển `PAYOS_ENABLED=0`, `PAYOS_RECONCILE=1`, khởi động lại có kiểm soát. Rà các mã đã phát. Chưa đối chiếu xong thì không tắt kênh nhận báo có.
- Nếu phải quay lại bản cũ, dừng ghi, sao lưu hiện trạng và bảo toàn giao dịch phát sinh. Chỉ thử bản cũ trên schema tương thích, không phục hồi đè và không ép GitHub quay lùi. Tránh để hai ứng dụng cùng nhận tiền hoặc cùng in.
- Báo riêng **Bản sửa đã tích hợp**, **PayOS đã cấu hình**, **Webhook đã xác minh**, **Đã kiểm chứng một giao dịch thật** và **Sẵn sàng cho khách**. Mỗi mục kèm đạt, chưa đạt hoặc chưa thử và bằng chứng đã che dữ liệu. Ghi SHA thực, kết quả QA, tình trạng backup, máy in, link khách, COD và việc còn thiếu. Nếu chưa sẵn sàng, nêu một bước tiếp theo cụ thể. Không đưa khóa, mã riêng, ảnh QR hoặc dữ liệu khách vào báo cáo.
- Kết thúc bằng tối đa năm dòng hướng dẫn chủ shop mở ứng dụng, chốt đơn, gửi link, xem **Cần đối chiếu** và chốt ngày.
