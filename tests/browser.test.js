import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import { ControlEvent, UserOfflineError, WebcastEvent } from 'tiktok-live-connector';
import { createLiveServer } from '../lib/server.js';
import { testSource, executablePath } from './fixture.js';
import { testPractice as createPractice } from './engine.js';

const options = { timeout: 35000, skip: !executablePath && 'Cần Chrome, Edge hoặc CHROME_PATH' };
let browser;

before(async () => {
  if (executablePath) browser = await chromium.launch({ executablePath, headless: true });
});
after(async () => browser?.close());

async function startPage(t, width = 1366, height = 768, practice = null) {
  const { connections, createConnection } = testSource();
  const server = createLiveServer({ createConnection, practice });
  const origin = await server.listen(0);
  const context = await browser.newContext({ viewport: { width, height }, timezoneId: 'America/New_York' });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  t.after(async () => {
    await context.close();
    await server.close();
    await practice?.close();
    assert.deepEqual(errors, [], 'Lỗi JavaScript hoặc console');
  });
  const response = await page.goto(origin);
  assert.equal(response.status(), 200);
  const textIs = async (selector, expected) => {
    await page.waitForFunction(([s, text]) => document.querySelector(s)?.textContent.trim() === text, [selector, expected]);
  };
  const enter = async username => {
    await page.fill('#username', username);
    await page.press('#username', 'Enter');
  };
  const nextSource = async index => {
    for (let i = 0; i < 200 && !connections[index]; i++) await delay(20);
    assert.ok(connections[index], 'Chưa mở connector ' + (index + 1));
    return connections[index];
  };
  await textIs('#web-status', 'Đã kết nối');
  const screenshot = async name => {
    if (!process.env.LIVE_TEST_SCREENSHOTS) return;
    mkdirSync('test-results', { recursive: true });
    await page.screenshot({ path: 'test-results/' + name + '.png' });
  };
  return { page, server, connections, textIs, enter, nextSource, screenshot };
}

async function fits(page) {
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
    document.querySelector('#chat-list').scrollWidth <= document.querySelector('#chat-list').clientWidth), true);
}

test('Chrome desktop • xem shop khác, đổi A → B khi B ngoại tuyến, thử lại và kết thúc', options, async t => {
  const { page, connections, textIs, enter, nextSource, screenshot } = await startPage(t);
  assert.equal(connections.length, 0);
  await textIs('#live-status', 'Chưa kết nối LIVE');
  await screenshot('desktop');
  for (const input of ['', 'https://www.tiktok.com/@abc/live', '@@sai']) {
    await enter(input);
    assert.equal(await page.isVisible('#input-error'), true);
    assert.equal(connections.length, 0);
  }
  await enter('  @shop_a ');
  await page.press('#username', 'Enter');
  const a = await nextSource(0);
  assert.equal(a.channel, 'shop_a');
  assert.equal(await page.isDisabled('#submit'), true);
  await textIs('#live-status', 'Đang kết nối LIVE');
  assert.equal(connections.length, 1);
  a.ready('9999999999999000000');
  await textIs('#live-status', 'Đã kết nối LIVE');
  assert.ok(await page.getByText('Đang chờ bình luận mới', { exact: true }).isVisible());
  const html = 'Áo bé gái 💜\n<img src=x onerror="window.bad=true">';
  a.chat('123', html);
  a.chat('123', html);
  a.chat('124', html);
  await textIs('#count', '2');
  assert.deepEqual(await page.locator('.comment').allTextContents(), [html, html]);
  assert.equal(await page.locator('.comment img').count(), 0);
  const rowTime = await page.locator('#chat-list time').last().getAttribute('datetime');
  const localTime = new Date(Date.parse(rowTime) + 7 * 3600_000).toISOString().slice(11, 19);
  await textIs('#last-time', localTime);
  await textIs('#room-id', '9999999999999000000');
  await page.fill('#username', 'shop_b');
  await textIs('#submit', 'Chuyển kênh');
  await textIs('#channel', '@shop_a');
  a.chat('125', 'A vẫn nhận');
  await textIs('#count', '3');
  await enter('@@shop_b');
  assert.equal(await page.isVisible('#input-error'), true, 'Cần báo ID sai ngay cả khi vẫn đang xem A');
  assert.equal(connections.length, 1);
  await textIs('#channel', '@shop_a');
  await enter('shop_b');
  const b = await nextSource(1);
  assert.equal(b.channel, 'shop_b');
  assert.equal(a.closed, 1);
  a.chat('126', 'Tin đến trễ');
  await textIs('#channel', '@shop_b');
  await textIs('#count', '0');
  await textIs('#room-id', '—');
  assert.equal(await page.locator('.comment').count(), 0);
  b.fail(new UserOfflineError('private'));
  await textIs('#live-status', 'Kênh chưa LIVE');
  await textIs('#submit', 'Thử lại');
  assert.equal(await page.locator('#chat-list').textContent(), '');
  await page.click('#submit');
  const retry = await nextSource(2);
  assert.equal(retry.channel, 'shop_b');
  retry.ready('202');
  await textIs('#room-id', '202');
  retry.chat('123', 'B');
  await textIs('#count', '1');
  retry.emit(WebcastEvent.STREAM_END);
  await textIs('#live-status', 'LIVE đã kết thúc');
  assert.deepEqual(await page.locator('.comment').allTextContents(), ['B']);
});

test('Chrome 375 px • đổi khi đang kết nối, giữ chuỗi dài, avatar lỗi và báo giới hạn', options, async t => {
  const { page, connections, textIs, enter, nextSource, screenshot } = await startPage(t, 375, 812);
  await fits(page);
  const fitsHint = await page.locator('#username').evaluate(input => {
    const style = getComputedStyle(input, '::placeholder');
    const canvas = document.createElement('canvas').getContext('2d');
    canvas.font = style.fontSize + ' ' + style.fontFamily;
    return canvas.measureText(input.placeholder).width <= input.clientWidth;
  });
  assert.ok(fitsHint, 'Gợi ý trong ô nhập phải hiển thị trọn vẹn');
  await screenshot('mobile');
  await enter('shop_a');
  const a = await nextSource(0);
  await page.fill('#username', '@shop_b');
  await textIs('#submit', 'Chuyển kênh');
  await page.click('#submit');
  const b = await nextSource(1);
  a.ready();
  b.ready('222');
  await textIs('#live-status', 'Đã kết nối LIVE');
  await page.route('https://avatar.test/**', route => route.fulfill({ status: 200, contentType: 'image/png', body: 'bad' }));
  b.chat('0', 'Bé mặc size nào ạ? 😊', { avatarThumb: { urlList: ['https://avatar.test/pic'] } });
  b.chat(null, 'dài'.repeat(70), { nickname: 'Tên'.repeat(15), displayId: 'a'.repeat(24) });
  await textIs('#count', '2');
  await textIs('#missing-ids', '2');
  await page.locator('#chat-list img').waitFor({ state: 'detached' });
  assert.equal(await page.locator('#chat-list .avatar').count(), 2);
  await fits(page);
  await screenshot('mobile-chat');
  b.emit(ControlEvent.ERROR, { exception: { statusCode: 429, message: 'secret-url' } });
  await textIs('#live-status', 'Đã đạt giới hạn');
  await page.click('summary');
  await page.locator('#diagnostics[open]').waitFor();
  assert.match(await page.textContent('#last-error'), /RATE_LIMIT/);
  assert.doesNotMatch(await page.textContent('body'), /secret-url/);
  assert.equal(connections.length, 2);
  await fits(page);
  await screenshot('mobile-diagnostics');
});

test('Chrome • 1.000 chat, giữ tối đa 500 dòng, giữ chỗ đọc khi bỏ dòng cũ và trở về cuối', options, async t => {
  const { page, enter, nextSource, textIs, screenshot } = await startPage(t);
  await enter('shop_chat');
  const source = await nextSource(0);
  source.ready();
  await textIs('#live-status', 'Đã kết nối LIVE');
  for (let i = 1; i <= 990; i++) source.chat(String(i), 'Bình luận ' + i);
  await textIs('#count', '990');
  const list = page.locator('#chat-list');
  const atEnd = () => list.evaluate(el => el.scrollHeight - el.scrollTop - el.clientHeight < 2);
  await page.waitForFunction(() => {
    const el = document.querySelector('#chat-list');
    return el.scrollHeight - el.scrollTop - el.clientHeight < 2;
  });
  await list.evaluate(el => { el.scrollTop = Math.floor(el.scrollHeight / 2); });
  const reading = () => list.evaluate(el => {
    const { left, top } = el.getBoundingClientRect();
    return document.elementFromPoint(left + 70, top + 55)?.closest('li')?.querySelector('.comment').textContent;
  });
  const anchor = await reading();
  assert.ok(anchor);
  for (let i = 991; i <= 1000; i++) source.chat(String(i), 'Bình luận ' + i);
  await textIs('#count', '1.000');
  await textIs('#new-comments', 'Có 10 bình luận mới');
  assert.equal(await list.locator('li').count(), 500);
  assert.equal(await list.locator('.comment').first().textContent(), 'Bình luận 501');
  assert.equal(await list.locator('.comment').last().textContent(), 'Bình luận 1000');
  assert.equal(await reading(), anchor);
  await screenshot('desktop-chat');
  await page.click('#new-comments');
  assert.ok(await atEnd());
  assert.equal(await page.isVisible('#new-comments'), false);
  await fits(page);
});

test('Chrome • web nối lại đúng một lần, giữ chat và không tự mở lại sau Ngắt', options, async t => {
  const { page, server, connections, enter, nextSource, textIs } = await startPage(t);
  await enter('shop_a');
  const first = await nextSource(0);
  first.ready('300');
  await textIs('#live-status', 'Đã kết nối LIVE');
  first.chat('1', 'trước khi mất kết nối');
  await textIs('#count', '1');
  await page.fill('#username', 'chua_xac_nhan');
  const drop = () => [...server.io.sockets.sockets.values()][0].conn.close();
  drop();
  const second = await nextSource(1);
  assert.equal(second.channel, 'shop_a');
  second.ready('300');
  await textIs('#live-status', 'Đã kết nối LIVE');
  assert.match(await page.innerText('body'), /có thể thiếu bình luận/i);
  second.chat('1');
  second.chat('2', 'sau khi nối lại');
  await textIs('#count', '2');
  assert.equal(connections.length, 2);
  drop();
  await textIs('#web-status', 'Mất kết nối');
  await page.click('#disconnect');
  await textIs('#web-status', 'Đã kết nối');
  await textIs('#live-status', 'Đã ngắt LIVE');
  assert.equal(connections.length, 2);
  await textIs('#count', '2');
});

test('Chrome • chuyển thẳng tới kênh bị giới hạn, bỏ phòng cũ và không tự quay lại', options, async t => {
  const { page, enter, nextSource, connections, textIs } = await startPage(t);
  await enter('shop_a');
  const a = await nextSource(0);
  a.ready('501');
  await textIs('#live-status', 'Đã kết nối LIVE');
  a.chat('1001');
  await textIs('#count', '1');
  await enter('@shop_b');
  const b = await nextSource(1);
  b.fail({ status: 429 });
  await textIs('#live-status', 'Đã đạt giới hạn');
  a.chat('1002', 'A');
  await textIs('#count', '0');
  await textIs('#room-id', '—');
  await textIs('#last-time', '--:--:--');
  await textIs('#channel', '@shop_b');
  assert.deepEqual(await page.locator('.comment').allTextContents(), []);
  assert.equal(connections.length, 2);
});

test('Chrome • 8 biến thể 7 gói CHAT trong prompt, kiểm tra riêng hàng rào phòng ở tab', options, async t => {
  const { page, server, enter, nextSource, textIs } = await startPage(t);
  const long = '7300000000000000001';
  const other = '7300000000000000002';
  const cases = [
    [long, long, '101', 6, 0], [long, other, '101', 7, 0],
    [null, null, '101', 7, 2], [long, null, '101', 7, 1],
    [Number(long), Number(other), '101', 7, 2], [long, long, '202', 6, 0],
    [long, long, '101', 6, 2], [long, '9001', '101', 7, 2]
  ];
  const results = [];
  for (const [index, [first, second, room, count, missing]] of cases.entries()) {
    await enter('shop' + index);
    const source = await nextSource(index);
    source.ready();
    await textIs('#live-status', 'Đã kết nối LIVE');
    const u1 = { id: '1' }, u2 = { id: '2' }, u3 = { id: '3' };
    const input = index < 6 ? [
      ['10', u2], ['11', u3], [first, u1], ['12', u2], [second, u1, room], ['13', u2]
    ] : [[first, u1], ['8201', u2], [second, u1], [other, u1], [null, u3], [null, u3]];
    for (const [id, user, r] of input) source.chat(id, 'Dọn 10', user, r ?? '101');
    source.chat('8202', 'Đã săn', u2);
    await page.getByText('Đã săn', { exact: true }).waitFor();
    results.push([await page.locator('.comment').count(), Number(await page.textContent('#missing-ids'))]);
    assert.equal(Number(await page.textContent('#count')), results.at(-1)[0]);
  }
  t.diagnostic('DOM / thiếu ID: ' + JSON.stringify(results));
  const socket = [...server.io.sockets.sockets.values()][0];
  for (const roomId of ['202','101']) socket.emit('live:chat', {
    id: 8, chat: { roomId, messageId: '8989', receivedAt: new Date().toISOString(), comment: 'Kiểm tra ' + roomId }
  });
  await page.getByText('Kiểm tra 101', { exact: true }).waitFor();
  assert.deepEqual(results, cases.map(row => row.slice(3)));
  assert.equal(await page.getByText('Kiểm tra 202').count(), 0);
  await textIs('#count', '8');
});

test('Chrome • chẩn đoán mặc định tắt, hai bộ 7 tin, hai tab chốt, sửa, tải lại', { ...options, timeout: 55000 }, async t => {
  const training = await createPractice();
  const { page, textIs, screenshot } = await startPage(t, 1366, 812, training);
  assert.ok(await page.locator('#practice-bar').isVisible());
  await page.click('summary');
  assert.equal(await page.isChecked('#trace-enabled'), false);
  await page.check('#trace-enabled');
  await page.click('summary');
  await page.click('#play-seven');
  await textIs('#count', '6');
  for (const [key,n] of Object.entries({input:7,duplicate:1,missing:2,accepted:6,sent:6,browser:6,drawn:6,visible:6})) {
    await textIs('#trace-' + key, String(n));
  }
  await page.click('#play-unique');
  await textIs('#count','7');
  await page.click('#play-examples');
  await textIs('#count','21');
  await textIs('#value','0đ');
  await screenshot('orders');
  const other = await page.context().newPage();
  await other.goto(page.url());
  const row = p => p.locator('#chat-list li').filter({ hasText: 'A01 hồng 90 x2' }).first();
  const quick = p => row(p).getByRole('button',{name:'Tạo đơn nháp'});
  await quick(other).waitFor();
  // Chờ cả hai yêu cầu đến server trước khi trả kết quả. Nếu không, tab nhanh
  // có thể làm mất nút ở tab kia trước khi trình duyệt kịp gửi thao tác.
  const write = training.store.write.bind(training.store);
  const gate = Promise.withResolvers();
  const requests = [], replies = [];
  training.store.write = async (...args) => {
    const request = args[1];
    if (request.op !== 'save') return write(...args);
    requests.push(request);
    if (requests.length === 2) gate.resolve();
    await gate.promise;
    const result = await write(...args);
    replies.push(result.duplicate);
    return result;
  };
  try {
    await Promise.all([quick(other).click(), quick(page).click()]);
    await textIs('#value','130.000đ');
    await row(other).getByText('Đã chốt nháp').waitFor();
    for (let i = 0; i < 100 && replies.length < 2; i++) await delay(20);
    assert.equal(requests.length,2);
    assert.notEqual(requests[0].id,requests[1].id);
    assert.equal(requests[0].data.key,requests[1].data.key);
    assert.deepEqual(replies.sort(),[false,true]);
  } finally {
    gate.resolve();
    training.store.write = write;
  }
  await page.locator('#chat-list li').filter({hasText:'N01 35k'}).first().getByText('Thêm vào đơn').click();
  await textIs('#value','165.000đ');
  await textIs('#items','3');
  await textIs('#customers','1');
  await other.waitForFunction(() => document.querySelector('#value').textContent === '165.000đ');
  await page.reload();
  await textIs('#value','165.000đ');
  await row(page).getByText('Đã chốt nháp').click();
  await screenshot('draft');
  await page.locator('.edit-line').first().click();
  await page.fill('.line-quantity','1');
  await page.click('#save-changes');
  await textIs('#value','100.000đ');
  await other.close();
});

test('Chrome 375 px • chốt tay, thêm món, bỏ và khôi phục, lọc bình luận', { ...options, timeout: 45000 }, async t => {
  const { page, textIs, screenshot } = await startPage(t,375,812,await createPractice());
  page.on('dialog', dialog => dialog.accept());
  await page.click('#play-examples');
  await textIs('#count','14');
  await fits(page);
  await screenshot('orders-mobile');
  await page.getByText('Chị lấy bộ bên trái cho bé 12kg',{exact:true}).click();
  await page.selectOption('.line-sku','');
  await page.fill('.temp-name','Áo thử');
  await page.fill('.line-price','55000');
  await page.click('#add-line');
  await page.locator('.line-sku').nth(1).selectOption('N01');
  await screenshot('edit-mobile');
  await page.click('#save-draft');
  await textIs('#value','90.000đ');
  await page.locator('.remove-line').first().click();
  await textIs('#value','35.000đ');
  await page.locator('.remove-line').first().click();
  await textIs('#value','0đ');
  await textIs('#order-count','0');
  await page.locator('.restore-line').first().click();
  await textIs('#value','55.000đ');
  await page.click('#close-drawer');
  await page.getByRole('button',{name:'Đã chốt',exact:true}).click();
  assert.equal(await page.locator('#chat-list li:visible').count(), 1);
  await fits(page);
});

test('Chrome • phiếu bám khách khi tin nguồn trôi khỏi 500 dòng, lưu qua mã đã ghim', { ...options, timeout: 45000 }, async t => {
  const training = await createPractice();
  const { page, textIs } = await startPage(t,1280,800,training);
  await page.click('#play-examples');
  await page.getByText('Gấu 65',{exact:true}).click();
  await page.selectOption('.line-sku','A01-H-100');
  await page.fill('.line-quantity','2');
  for (let i = 0; i < 71; i++) training.play('101','examples');
  await textIs('#count','1.008');
  assert.equal(await page.locator('#chat-list li').count(),500);
  assert.equal(await page.inputValue('.line-sku'),'A01-H-100');
  await page.click('#save-draft');
  await textIs('#value','130.000đ');
});

test('Chrome • mất DB khi chốt nhanh vẫn giữ giá, khách, nguồn và khóa lưu để thử lại', { ...options,timeout:45000 }, async t => {
  const practice = await createPractice();
  const ids = [];
  const write = practice.store.write;
  practice.store.write = async (...args) => {
    ids.push(args[1].id);
    if (ids.length === 1) throw new Error('Mật khẩu giả');
    return write(...args);
  };
  const { page, textIs } = await startPage(t,1366,800,practice);
  await page.click('#play-examples');
  const row = page.locator('#chat-list li').filter({hasText:'A01 hồng 90 x2'}).first();
  await row.getByText('Tạo đơn nháp').click();
  await page.locator('#draft-error:not([hidden])').waitFor();
  assert.doesNotMatch(await page.textContent('#draft-error'),/Mật khẩu giả/);
  assert.equal(await page.inputValue('.line-quantity'),'2');
  assert.equal(await page.inputValue('.line-price'),'65000');
  assert.equal(await page.locator('.saved').count(),0);
  await textIs('#value','0đ');
  await page.click('#save-draft');
  await textIs('#value','130.000đ');
  assert.equal(ids.length,2);
  assert.equal(ids[0],ids[1]);
});

test('Chrome • danh mục, giá LIVE, A/C chọn size, phân biệt giá, mua thêm và bỏ qua', { ...options,timeout:45000 }, async t => {
  const { page, textIs } = await startPage(t,1366,812,await createPractice());
  const row = text => page.locator('#chat-list li').filter({has:page.getByText(text,{ exact:true })});
  await page.click('#play-examples');
  await row('A01 65').getByText('Xem phiếu').click();
  await page.click('#save-draft');
  await page.locator('#draft-error:not([hidden])').waitFor();
  await textIs('#value','0đ');
  await row('A01 90').click();
  const select = page.locator('#order-body select:not(.line-sku)');
  assert.deepEqual(await select.locator('option').allTextContents(),['Chọn cách hiểu…','Size 90','Giá 90.000đ']);
  await select.selectOption('size');
  assert.equal(await page.inputValue('.line-sku'),'A01-H-90');
  await row('Gấu 65').click();
  await page.selectOption('.line-sku','A01-H-90');
  await page.click('#save-draft');
  await textIs('#value','65.000đ');
  const repeats = row('A01 hồng 90 x2');
  await repeats.first().getByText('So sánh').click();
  await page.getByRole('button',{name:'Bỏ qua'}).click();
  await repeats.last().getByText('So sánh').click();
  await page.getByRole('button',{name:'Mua thêm'}).click();
  await textIs('#value','195.000đ');
  await page.click('#catalog');
  await page.fill('#find-product','non may');
  await page.locator('.product-entry').click();
  await page.fill('[name=livePrice]','40000');
  await page.click('#product-form button');
  await textIs('#catalog-message','Đã lưu biến thể và giá.');
  await page.click('#catalog-close');
  await row('N01 40k').getByText('Tạo đơn nháp').click();
  await textIs('#value','235.000đ');
  await textIs('#customers','2');
  await row('N01 35k').first().click();
  await page.fill('.line-price','34000');
  await page.click('#save-draft');
  await page.locator('#draft-error:not([hidden])').waitFor();
  await textIs('#value','235.000đ');
  await page.fill('.price-reason','Ưu đãi khi mua nhiều');
  await page.check('.confirm-price');
  await page.click('#save-draft');
  await textIs('#value','269.000đ');
  await page.click('#history');
  await page.getByText(/Ưu đãi khi mua nhiều/).waitFor();
});

test('Chrome • mã khách đã chốt giữ nguyên kể cả khi bình luận tới trước khi DB trả đơn', { ...options, timeout:45000 }, async t => {
  const training = await createPractice();
  const context = {channel:'shop_tap', roomId:'101'};
  const old = {key:'m:88', messageId:'88', number:1, userId:'22', comment:'N01 35k', username:'u2', receivedAt:new Date().toISOString()};
  await training.store.write(context,{op:'save',id:crypto.randomUUID(),data:{key:old.key,
    lines:[{sku:'N01',quantity:1,price:35000}]}},old);
  const open = training.store.open;
  const gate = Promise.withResolvers();
  training.store.open = async context => { await gate.promise; return open(context); };
  const { page, textIs } = await startPage(t,1280,800,training);
  await page.click('#play-examples');
  await textIs('#count','14');
  gate.resolve();
  await textIs('#value','35.000đ');
  const code = username => page.locator('#chat-list li').filter({hasText:username}).first().locator('.customer-code').textContent();
  assert.equal(await code('@u2'),'#001');
  assert.notEqual(await code('@u1'),await code('@u2'));
});

test('FIX thực hành • tin khó, chốt hai size và kết thúc đồng thời hai tab, không thể ghi sau F5',
  {...options,timeout:60000},async t=>{
    const {page,textIs,screenshot} = await startPage(t,375,812,await createPractice());
    page.on('dialog',d=>d.accept());
    await page.click('#play-review');
    await textIs('#count','8');
    await fits(page);
    const other = await page.context().newPage();
    other.setDefaultTimeout(7000);
    await other.goto(page.url());
    await other.getByText('A01 hồng size 90 và size 100',{exact:true}).waitFor();
    await page.getByText('A01 hồng size 90 và size 100',{exact:true}).click();
    await page.click('#save-draft');
    await textIs('#value','130.000đ');
    await page.click('#close-drawer');
    await page.click('#end-practice');
    await textIs('#practice-room','LIVE đã kết thúc');
    await other.locator('#practice-room').filter({hasText:'LIVE đã kết thúc'}).waitFor();
    assert.equal(await other.locator('#chat-list .quick').count(),0);
    await page.reload();
    await textIs('#practice-room','LIVE đã kết thúc');
    assert.ok(await page.isDisabled('#play-seven'));
    await page.click('#archive-open');
    await page.locator('.archive-room').filter({hasText:'101'}).click();
    await page.locator('#archive-body .archive-line').first().waitFor();
    const text = await page.textContent('#archive-body');
    assert.match(text,/@shop_tap/);
    assert.match(text,/130.000đ/);
    await screenshot('review-mobile');
    await page.click('#archive-close');
    await page.click('#fresh');
    await page.locator('#play-review:enabled').waitFor();
    await textIs('#value','0đ');
    await fits(page);
    await other.close();
});
test('FIX-03 • Mẹ Na, mở phiếu không ghi, chốt cả hai bằng một lần bấm',options,async t=>{
  const {page,textIs}=await startPage(t,1366,812,await createPractice());
  await page.click('#play-examples');
  await textIs('#count','14');
  const row=page.locator('#chat-list li').filter({hasText:'A01 hồng 90 + N01'});
  await row.locator('.comment').click();
  const lines=await page.locator('.line-sku').evaluateAll(nodes=>nodes.map(n=>n.value));
  assert.deepEqual({lines,hint:await row.locator('.suggestion').textContent().then(s=>/A01.*N01.*100\.000đ/.test(s))},
    {lines:['A01-H-90','N01'],hint:true});
  await textIs('#value','0đ');
  await row.getByRole('button',{name:'Tạo đơn nháp'}).click();
  await textIs('#value','100.000đ');
  await textIs('#items','2');
  await textIs('#order-count','1');
});

test('FIX-03 • Thử nhiều món, 9 khách riêng, xử lý giá, lựa chọn, lặp và chủ động sửa phiếu',
  {...options,timeout:60000},async t=>{
  const training=await createPractice(), {page,textIs,screenshot}=await startPage(t,1366,812,training);
  page.on('dialog',d=>d.accept());
  const row=id=>page.locator('#chat-list li').filter({hasText:'Khách thử '+id});
  const open=id=>row(id).locator('.comment').click();
  await page.click('#play-multi');
  await textIs('#count','9');
  await textIs('#value','0đ');
  assert.equal(new Set(await page.locator('#chat-list .customer-code').allTextContents()).size,9);
  await open('01');
  await screenshot('fix03-thuc-hanh');
  await open('04');
  assert.match(await page.textContent('.group-line .attention'),/Còn thiếu size A01/);
  await page.selectOption('.line-sku:visible','A01-H-100');
  assert.match(await page.textContent('.group-total'),/100\.000đ/);
  await page.click('#save-draft');
  await textIs('#value','100.000đ');
  await open('14');
  assert.equal(await page.locator('.accept-price:visible').count(),1);
  assert.equal(await page.isDisabled('#save-draft'),true);
  await page.check('.accept-price:visible');
  await page.click('#save-draft');
  await textIs('#value','200.000đ');
  await row('17').getByRole('button',{name:'Xem yêu cầu'}).click();
  assert.equal(await page.locator('#save-draft').count(),0);
  await page.getByRole('button',{name:'Chốt tay'}).click();
  assert.equal(await page.locator('.line-sku').nth(1).inputValue(),'N01');
  assert.equal(await page.locator('.line-sku').first().inputValue(),'?');
  await open('19');
  assert.equal(await page.locator('.line-more:visible').count(),1);
  assert.equal(await page.isDisabled('#save-draft'),true);
  await page.check('.line-more:visible');
  await page.click('#save-draft');
  await textIs('#value','270.000đ');
  await open('01');
  await page.locator('.discard-line').first().click();
  await page.click('.edit-group');
  await page.fill('.line-quantity:visible','2');
  await page.fill('.line-price:visible','34000');
  await page.check('.confirm-price:visible');
  await page.fill('.price-reason:visible','Giá thử');
  await page.click('#add-line');
  await page.locator('.line-sku').last().selectOption('A01-H-90');
  assert.equal(await page.locator('.line-quantity').first().inputValue(),'2');
  await page.click('#save-draft');
  await textIs('#value','403.000đ');
  await page.reload();
  await textIs('#value','403.000đ');
  await textIs('#order-count','4');
});
test('FIX-03 • lỗi sau giao dịch, thử lại ca 02 giữ khóa và cả nhóm',options,async t=>{
  const training=await createPractice(),requests=[];
  const write=training.store.write.bind(training.store);
  training.store.write=async(...args)=>{
    requests.push(args[1]);
    const result=await write(...args);
    if(requests.length===1) throw new Error('Mất phản hồi thử');
    return result;
  };
  const {page,textIs}=await startPage(t,1366,812,training);
  await page.click('#play-multi');
  await page.locator('#chat-list li').filter({hasText:'Khách thử 02'}).locator('.quick').click();
  await page.waitForSelector('#draft-error:visible');
  assert.deepEqual(await page.locator('.line-sku').evaluateAll(nodes=>nodes.map(n=>n.value)),['A01-H-90','N01']);
  await page.click('#save-draft');
  await textIs('#value','235.000đ');
  assert.equal(requests.length,2);
  assert.deepEqual(requests[1],requests[0]);
  const saved=await training.store.open({channel:'shop_tap',roomId:'101'});
  assert.equal(saved.events.length,1);
  assert.equal(saved.orders[0].lines.length,2);
});
