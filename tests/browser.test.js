import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import { ControlEvent, UserOfflineError, WebcastEvent } from 'tiktok-live-connector';
import { createLiveServer } from '../lib/server.js';
import { testSource } from './fixture.js';

const executablePath = [
  process.env.CHROME_PATH,
  process.env.ProgramFiles + '/Google/Chrome/Application/chrome.exe',
  process.env.LOCALAPPDATA + '/Google/Chrome/Application/chrome.exe',
  process.env['ProgramFiles(x86)'] + '/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
].find(path => path && existsSync(path));
const options = { timeout: 35000, skip: !executablePath && 'Cần Chrome, Edge hoặc CHROME_PATH' };
let browser;

before(async () => {
  if (executablePath) browser = await chromium.launch({ executablePath, headless: true });
});
after(async () => browser?.close());

async function startPage(t, width = 1366, height = 768) {
  const { connections, createConnection } = testSource();
  const server = createLiveServer({ createConnection });
  const origin = await server.listen(0);
  const page = await browser.newPage({ viewport: { width, height }, timezoneId: 'America/New_York' });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  t.after(async () => {
    await page.close();
    await server.close();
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
