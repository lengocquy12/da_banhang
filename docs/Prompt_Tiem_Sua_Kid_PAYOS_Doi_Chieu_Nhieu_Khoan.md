# Tiem Sua Kid · Đối chiếu nhiều giao dịch trong một lần tra payOS

**Lệnh cho agent** · 29/12/2026 · [lengocquy12/da_banhang @ 0d42ea0](https://github.com/lengocquy12/da_banhang/commit/0d42ea042186fdd1cf83df420c95337d3f236185)

Hãy sửa riêng đường tra cứu payOS có nhiều dòng giao dịch. Dùng bản đã có UX-01 FIX-02. Kiểm tra nhánh hiện tại, giữ thay đổi cục bộ và đọc `docs/UX_01_FIX_02_KIEM_THU.md` cùng `lib/pay/README.md`. Tự tái hiện, sửa mã, kiểm thử rồi bàn giao. Chỉ làm trên dữ liệu giả và cổng mô phỏng trong repo. Không đổi cấu hình bán, không truy cập dữ liệu khách hoặc ngân hàng thật, không tự push, merge hoặc triển khai.

## 1. Vấn đề đã xác minh

Đơn web 240.000đ, cọc 50.000đ. Mô phỏng mất thông báo riêng từng giao dịch. Khi chủ shop tra lại cùng một mã, phản hồi thử đã ký có trạng thái `PAID` và mảng `transactions` gồm `GD-A` 20.000đ và `GD-B` 30.000đ. Chưa có khoản nào ghi sổ.

- Trên PostgreSQL 17.9 và PGlite, ứng dụng tạo một cảnh báo 50.000đ gắn mã yêu cầu thanh toán. Không có hai mã giao dịch tương ứng trên chi tiết đơn. Lệnh `reviewReceipt` và `manual` cho GD-A đều bị `REVIEW`. Sau hạn, `continueOrder` cũng bị `REVIEW`. Đơn vẫn giữ hàng, số đã thu bằng 0, khách được yêu cầu chờ. Không có việc tự ghi trùng tiền.
- FIX-02 đã xử lý được hai thông báo riêng tới cùng đơn. Trường hợp bổ sung ở đây chỉ có **một phản hồi tra cứu chứa hai khoản**. Đây là kiểm thử mô phỏng, chưa xác nhận tần suất hoặc dữ liệu của tài khoản payOS thật.
- Đối chứng VietQR local với chủ shop kiểm tra sao kê rồi ghi từng khoản trước hoặc sau hạn đều đạt. Giữ nguyên luồng đó. Không thêm bước cho đơn thông thường, không mở lựa chọn thanh toán cho khách.

## 2. Tái hiện trước khi sửa

Bổ sung bài dưới vào `tests/pay/ux-qr.test.js`, tận dụng `gateway(t)` và các hàm thử hiện có. Nếu tệp đã nhập cùng mô-đun, gộp import. Đoạn này đã cho kết quả thất bại ở phép so sánh cuối trên bản 0d42ea0. Bài cũ kiểm tra nhiều dòng không được tự động ghi tiền phải tiếp tục đạt.

```js
import {context as orderContext} from '../../lib/phase3/context.js'
import {web as adminWeb, checkout as webOrder} from '../../lib/web/service.js'

test('Một lần tra có hai giao dịch, cần giữ đủ hai dòng trước khi xác minh', async t => {
  const {ctx,run,state,queue}=await gateway(t)
  const guest=orderContext(ctx.db,ctx.channel,{...ctx,role:'guest'})
  const policy={contact:'Liên hệ mẫu',privacy:'Dữ liệu giả',delivery:'Hàng thử',returns:'Hàng thử'}
  await adminWeb({...ctx,requestId:uuid()},'save',{
    name:'Shop thử',version:0,enabled:true,policy,
    products:[{code:'A1',variants:[{sku:'A01',enabled:true,price:null}]}]
  })
  const {orderId:id}=await webOrder(guest,'web',{
    requestId:uuid(),lines:[{sku:'A01',quantity:2,price:120000}],
    contact:{recipient:'Khách mẫu',phone:'0900000011',address:'Địa chỉ thử',note:''},
    policyRevision:1
  })
  const detail=()=>orders({...ctx,requestId:uuid()},'detail',{id})
  await queue()
  const requestId=(await detail()).deposit.requestId
  state.status='PAID'
  state.mutate=d=>{
    const base=d.transactions[0]
    d.transactions=[{...base,reference:'GD-A',amount:20000},
                    {...base,reference:'GD-B',amount:30000}]
  }
  await run('reconcile',{requestId})
  await run('reconcile',{requestId})
  const o=await detail()
  assert.equal(o.net,0)
  assert.equal(o.deposit.review,true)
  assert.deepEqual(o.signals.map(x=>[x.reference,Number(x.amount)]).sort(),
    [['GD-A',20000],['GD-B',30000]])
})
```

## 3. Vị trí và hành vi cần sửa

- Đọc `lib/pay/reconcile.js`, nhất là `review` và nhánh kiểm tra `transactions.length === 1`. Các đường còn lại nằm ở `lib/pay/qr.js`, `lib/pay/transfers.js`, `lib/pay/deposit.js`, `lib/phase3/orders.js` và `public/desk/handling.js`. Kiểm tra cả thao tác tra tay lẫn tác vụ nền.
- Với dữ liệu nhiều dòng hợp lệ, giữ từng khoản chờ xác minh theo đúng đơn, yêu cầu, kênh, mã giao dịch chuẩn hóa, số tiền và thời gian. Kiểm tra liên kết, chữ ký, tài khoản, trạng thái, đơn vị tiền, số tiền từng dòng và tổng như nghiệp vụ hiện có. Thiếu bằng chứng hoặc không khớp thì báo rõ cần kiểm tra, khóa các thao tác không đủ cơ sở. Không tự coi nhãn `PAID`, tổng tiền hoặc ảnh khách gửi là biên nhận.
- Mỗi dòng đủ bằng chứng cho phép chủ shop đối chiếu, ghi đúng biên nhận hoặc nối với biên nhận đã ghi. Giữ xác minh riêng cho tiền đến muộn và quyết định không thuộc đơn. Không buộc shop khai sai rằng khoản thật không thuộc đơn. Không ghi thêm một biên nhận 50.000đ cho dòng tổng.
- Tận dụng luồng FIX-02. Dùng khóa và cơ chế chống lặp hiện có cho tra lại, thứ tự dòng thay đổi, hai tab và webhook đến muộn. Nếu đã có cảnh báo tổng cũ, chỉ đóng hoặc thay thế khi có đủ căn cứ của cùng yêu cầu. Giữ nhật ký. Tránh cảnh báo tổng tồn tại vĩnh viễn sau khi các dòng đã được xử lý.
- Không hiển thị QR mới hay nhắc chuyển thêm, không nhả hàng, không soạn, không bàn giao và không in bill web khi còn khoản chưa rõ. Với giao dịch vượt nợ hoặc tài khoản không khớp, giữ quy trình xử lý ngoại lệ, không tự khấu trừ hay hoàn tiền. Không làm mất kiểm tra quyền chủ shop hoặc làm lộ chứng từ trên trang khách.

## 4. Điều kiện nghiệm thu

| Ca thử | Kết quả yêu cầu |
|---|---|
| Tra lại hai lần, đảo thứ tự GD-A và GD-B | Đúng hai khoản cần kiểm tra. Không ghi thu tự động. |
| Xác minh 20.000đ, chờ qua hạn rồi xác minh 30.000đ | Sau lần đầu vẫn khóa giao. Sau lần hai đã nhận 50.000đ, COD 190.000đ, hai biên nhận, một bill tự động khi đã bật. |
| Cả hai khoản đã về trước hạn, nhập sổ sau hạn, xử lý ngược | Dùng giờ tiền về và giữ lịch sử đối chiếu. Cùng số thu, cùng COD. |
| Một khoản về sau hạn | Chủ shop phải xác nhận khoản muộn. Ghi chú không tự ghi tiền. |
| Đã ghi GD-A bằng tay, sau đó nhận báo có và tra lại | Nối đúng biên nhận, chỉ tăng sổ thêm GD-B sau khi xác minh. |
| Hai tab xác nhận cùng giao dịch hoặc webhook tới muộn | Tuyệt đối không tạo tiền hoặc bill trùng. |
| Mã trùng nhưng tiền khác, thiếu mã, sai tài khoản, tổng không khớp, vượt nợ | Không tự gán, giữ lý do để kiểm tra. |
| Đơn đã có vận đơn, khoản mới thay đổi COD | Chặn giao với số cũ đến khi cập nhật lại tại hãng và trên đơn. |

Chạy bài mới trên PGlite và PostgreSQL thử. Kiểm tra giao diện chủ shop, nhân viên và khách ở 375 px và 1366 px. Chạy các bộ `npm test`, `npm run test:pg`, `npm run test:trial` và `npm run test:recovery`. Chạy riêng `node --test tests/phase4/ux-fix02.clock.js` để tránh các lượt thử cùng giành máy in mô phỏng. Báo kết quả trước và sau, các giới hạn chưa kiểm chứng, tệp thay đổi và cập nhật tài liệu. Không mở payOS thật để chạy các bài này.
