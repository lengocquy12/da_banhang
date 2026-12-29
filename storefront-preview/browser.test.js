import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createPreview } from './server.js';

const shots = new URL('../test-results/preview/', import.meta.url);
const server = createPreview();
const sample = '/?zalo=A01-H-90:1,N01:2';
let origin;
let browser;

before(async () => {
  await mkdir(shots, { recursive: true });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  origin = 'http://127.0.0.1:' + server.address().port;
  browser = await chromium.launch({ channel: 'chrome', headless: true,
    args: ['--disable-background-networking', '--disable-component-update', '--disable-sync', '--no-first-run'] });
  console.log('Chrome ' + browser.version());
});

after(async () => {
  await browser?.close();
  server.close();
});

async function open(t, width) {
  const page = await browser.newPage({
    viewport: { width, height: width === 375 ? 812 : 768 },
    isMobile: width === 375, hasTouch: width === 375, locale: 'vi-VN', reducedMotion: 'reduce'
  });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', entry => { if (entry.type() === 'error') errors.push(entry.text()); });
  await page.route('**/*', route => {
    if (new URL(route.request().url()).origin === origin) return route.continue();
    errors.push('Yêu cầu ra ngoài');
    return route.abort();
  });
  t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
  const button = name => page.getByRole('button', { name, exact: true });
  const click = name => button(name).click();
  const capture = async name => {
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.equal(await page.locator('dialog[open]').evaluateAll(items => items.every(i =>
      i.scrollWidth <= i.clientWidth && i.getBoundingClientRect().bottom <= innerHeight + 1)), true);
    await page.screenshot({ path: fileURLToPath(new URL(name + '-' + width + '.png', shots)), animations: 'disabled' });
  };
  const total = async expected => assert.equal(await page.locator('dialog [data-total]').innerText(), expected);
  return { page, click, button, capture, total };
}

for (const width of [375, 1366]) {
  test(width + ' px · Chọn size, thêm, sửa, xóa, hai lần bấm chỉ ra một đơn thử', async t => {
    const { page, click, button, capture, total } = await open(t, width);
    await page.goto(origin);
    // Sự kiện load có thể đến trước khi đọc xong danh mục và mô-đun ảnh mẫu.
    await page.locator('[data-product]').first().waitFor({state:'visible'});
    assert.ok(await page.getByText('Bản thử · Không tạo đơn thật', { exact: true }).isVisible());
    assert.equal(await page.locator('[data-product]').count(), 8);
    await capture('shop');
    await page.screenshot({ path: fileURLToPath(new URL('catalog-' + width + '.png', shots)), fullPage: true });
    await click('Xem Bộ Gấu hồng');
    assert.ok(await button('Thêm vào giỏ').isDisabled());
    assert.ok(await button('Size 110').isDisabled());
    await click('Size 90');
    await click('Bảng size');
    await page.getByText('10–12 kg', { exact: true }).last().waitFor();
    await capture('size');
    await click('Thêm vào giỏ');
    await total('65.000đ');
    assert.ok(await button('Tăng A01-H-90').isDisabled());
    await click('Mua thêm');
    await click('Xem Nón mây');
    await click('Thêm vào giỏ');
    await click('Tăng N01');
    await total('135.000đ');
    await click('Giảm N01');
    await total('100.000đ');
    await click('Tăng N01');
    await click('Sửa A01-H-90');
    await click('Size 100');
    await click('Lưu thay đổi');
    await click('Xóa A01-H-100');
    await total('70.000đ');
    await click('Mua thêm');
    await click('Xem Bộ Gấu hồng');
    await click('Size 90');
    await click('Thêm vào giỏ');
    await total('135.000đ');
    await capture('cart');
    await click('Tiếp tục đặt hàng');
    await click('Điền thông tin mẫu');
    await capture('checkout');
    await button('Đặt đơn thử').evaluate(b => { b.click(); b.click(); });
    await page.getByText('THU-0001', { exact: true }).waitFor();
    await total('135.000đ');
    await capture('order');
    await click('Về cửa hàng');
    await click('Giỏ hàng');
    assert.ok(await page.getByText('Giỏ hàng đang trống').isVisible());
  });

  test(width + ' px · Mở lại Zalo, hết hàng giữa hai bước, sửa size, duyệt giá, gửi lại', async t => {
    const { page, click, button, total, capture } = await open(t, width);
    await page.goto(origin + sample);
    await total('135.000đ');
    await click('Liên kết Zalo');
    assert.equal(await page.getByLabel('Liên kết giỏ hàng').inputValue(), origin + sample);
    await page.reload();
    await total('135.000đ');
    await click('Tiếp tục đặt hàng');
    await click('Điền thông tin mẫu');
    const submit = async scenario => {
      await page.getByLabel('Tình huống thử').selectOption(scenario);
      await click('Đặt đơn thử');
    };
    await submit('held');
    await page.getByRole('alert').filter({ hasText: /A01-H-90.*hết/i }).waitFor();
    assert.ok(await button('Tiếp tục đặt hàng').isDisabled());
    await capture('held');
    await click('Sửa A01-H-90');
    await click('Size 100');
    await click('Lưu thay đổi');
    await click('Tiếp tục đặt hàng');
    await submit('price');
    await button('Xác nhận giá mới').waitFor();
    assert.ok(await button('Tiếp tục đặt hàng').isDisabled());
    await click('Xác nhận giá mới');
    await total('140.000đ');
    await click('Tiếp tục đặt hàng');
    await submit('offline');
    await page.getByRole('alert').filter({ hasText: /kết nối/ }).waitFor();
    await total('140.000đ');
    await submit('lost');
    await click('Gửi lại cùng yêu cầu');
    await page.getByText('THU-0001', { exact: true }).waitFor();
    await total('140.000đ');
    assert.ok(await page.getByText(/Zalo/).last().isVisible());
  });
}

test('375 px · Lọc theo mẫu, tìm kiếm, yêu thích, chọn màu và chặn biến thể chưa kiểm', async t => {
  const { page, button, click } = await open(t, 375);
  await page.goto(origin);
  await page.getByLabel('Lọc theo size').selectOption('90');
  await page.getByLabel('Lọc theo cân nặng').selectOption('13');
  assert.equal(await button('Xem Bộ Gấu hồng').count(), 0);
  await click('Xem Yếm Vịt con');
  assert.ok(await button('Size 100').isDisabled());
  assert.ok(await button('Thêm vào giỏ').isDisabled());
  await click('Đóng');
  await click('Xóa bộ lọc');
  await click('Tìm kiếm');
  await page.getByRole('searchbox').fill('v01');
  assert.equal(await page.locator('[data-product]').count(), 1);
  await click('Yêu thích Váy Cúc họa mi');
  await click('Đã thích');
  await click('Xem Váy Cúc họa mi');
  await click('Hồng');
  await click('Size 90');
  await click('Thêm vào giỏ');
  assert.ok(await button('Sửa V01-H-90').isVisible());
});

test('375 px · Sửa số lượng không thay bước duyệt giá mới', async t => {
  const { page, click, total, button } = await open(t, 375);
  await page.goto(origin + '/?zalo=N01:1');
  await click('Tiếp tục đặt hàng');
  await click('Điền thông tin mẫu');
  await page.getByLabel('Tình huống thử').selectOption('price');
  await click('Đặt đơn thử');
  await click('Sửa N01');
  await click('Tăng số lượng');
  await click('Lưu thay đổi');
  assert.ok(await button('Tiếp tục đặt hàng').isDisabled());
  await click('Xác nhận giá mới');
  await total('80.000đ');
});
