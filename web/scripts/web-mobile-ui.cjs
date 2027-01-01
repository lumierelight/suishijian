// 手机宽度（390×844）真实手势操作验收：切主题、翻月历选日、新增/完成待办、新增纪念、写日省、打开人物册与设置。
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const BASE_URL = process.argv[2] || 'http://localhost:5173/';
const artifacts = path.resolve(__dirname, '..', 'artifacts');
fs.mkdirSync(artifacts, { recursive: true });
const UA = { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let n = 0;
const step = (name) => { n += 1; console.log(`  ✓ ${n}. ${name}`); };

async function getCode(email, since) {
  const end = Date.now() + 40000;
  while (Date.now() < end) {
    const j = await (await fetch(`https://tempmail.plus/api/mails?email=${encodeURIComponent(email)}&limit=5`, { headers: UA })).json();
    for (const m of j.mail_list || []) {
      if ((m.timestamp || 0) * 1000 < since - 5000) continue;
      const d = await (await fetch(`https://tempmail.plus/api/mails/${m.mail_id}?email=${encodeURIComponent(email)}`, { headers: UA })).json();
      const text = ((d.text || '') + ' ' + (d.html || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ');
      const code = (text.match(/\b(\d{6})\b/) || [])[1];
      if (code) return code;
    }
    await sleep(2000);
  }
  throw new Error('等待验证码超时');
}

async function login(page, email) {
  await page.waitForSelector('[data-testid="web-login"]', { timeout: 40000 });
  let ok = false;
  for (let attempt = 0; attempt < 5 && !ok; attempt += 1) {
    await page.waitForFunction(() => {
      const b = document.querySelector('[data-testid="web-login-send"]');
      const retry = document.querySelector('.web-login-secondary button');
      return document.querySelector('#web-login-code') ? retry && !retry.disabled : b && !b.disabled;
    }, null, { timeout: 75000 });
    const since = Date.now();
    if (await page.locator('#web-login-code').count()) await page.locator('.web-login-secondary button').first().click();
    else { await page.fill('#web-login-email', email); await page.click('[data-testid="web-login-send"]'); }
    await page.waitForTimeout(1500);
    if (await page.locator('[data-testid="web-login-error"]').count()) { console.log('    发码受限，重试'); await page.waitForTimeout(8000); continue; }
    let code = null;
    try { code = await getCode(email, since); } catch { console.log('    没收到验证码，重发'); continue; }
    await page.fill('#web-login-code', code);
    await page.click('[data-testid="web-login-verify"]');
    await page.waitForSelector('.calendar-card', { timeout: 40000 });
    ok = true;
  }
  if (!ok) throw new Error('登录失败');
  await page.waitForTimeout(800);
}

const snapshot = (page) => page.evaluate(async () => (await window.suishi.bootstrap()).vault);
async function waitFor(check, message, timeoutMs = 8000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const v = await check().catch(() => null);
    if (v) return v;
    await sleep(200);
  }
  throw new Error('等待超时：' + message);
}
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  try {
    const email = `ssjmob${Date.now()}@mailto.plus`;
    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await login(page, email);
    assert.ok(await noOverflow(page), '首屏无横向滚动');
    step('手机 390×844 登录进入桌面同款界面，无横向滚动');

    // 1) 切换主题（听竹 ↔ 爱琴海）
    const themeOf = () => page.evaluate(() => document.documentElement.dataset.theme || document.body.dataset.theme);
    assert.equal(await themeOf(), 'chinese');
    await page.locator('.top-actions .top-action').filter({ hasText: '去爱琴海' }).click();
    await waitFor(async () => (await themeOf()) === 'greek', '切到爱琴海');
    assert.ok(await noOverflow(page), '爱琴海主题下无横向滚动');
    await page.screenshot({ path: path.join(artifacts, 'web-390-greek.png'), fullPage: true });
    await page.locator('.top-actions .top-action').filter({ hasText: '回听竹' }).click();
    await waitFor(async () => (await themeOf()) === 'chinese', '切回听竹');
    step('手指点主题按钮：听竹 ↔ 爱琴海来回切换正常，无溢出');

    // 2) 翻月历并选日
    const titleBefore = await page.locator('.calendar-card .month-title, .calendar-card h2, .calendar-card h3').first().textContent().catch(() => '');
    await page.locator('[aria-label="下个月"]').first().click();
    await page.waitForTimeout(500);
    await page.locator('.calendar-card .day-cell').filter({ hasText: /^15/ }).first().click();
    await page.waitForTimeout(600);
    // 窄屏点选日期若弹出了「一日之笺」详情纸页，先合上再在页面下方操作。
    if (await page.locator('.modal-backdrop').count()) {
      await page.locator('.modal-backdrop .modal-close').first().click();
      await page.waitForTimeout(400);
    }
    const dayHeading = await page.locator('.day-card h2').first().textContent();
    assert.match(dayHeading || '', /十五日/, '点击日格后右侧/下方详情切到十五日');
    const selectedSnap = await page.evaluate(async () => (await window.suishi.bootstrap()).vault);
    assert.ok(selectedSnap && Array.isArray(selectedSnap.todos));
    step(`翻月并点选 15 日：当日详情切到「${dayHeading.trim()}」`);

    // 3) 新增待办（真实弹窗表单）
    await page.locator('.todos-section button').filter({ hasText: /记一件|添一事/ }).first().click();
    await page.waitForSelector('.modal-panel input[type="text"]', { timeout: 8000 });
    await page.locator('.modal-panel input[type="text"]').first().fill('手机界面加的待办');
    await page.locator('.modal-panel .modal-footer .btn-primary, .modal-panel .footer-actions .btn-primary').first().click();
    await waitFor(async () => (await snapshot(page)).todos.some((t) => t.title === '手机界面加的待办' && !t.completed), '待办已保存');
    step('点「记一件」→ 弹窗填写 → 保存：新增待办成功');

    // 4) 完成待办（点勾选圆钮）
    await page.locator('.day-card .todo-check').first().click();
    await waitFor(async () => (await snapshot(page)).todos.some((t) => t.title === '手机界面加的待办' && t.completed), '待办已完成');
    step('点待办勾选钮：待办标记完成');

    // 5) 新增纪念
    await page.locator('.occasions-section button').filter({ hasText: /添一件|记一件/ }).first().click();
    await page.waitForSelector('.modal-panel input[type="text"]', { timeout: 8000 });
    await page.locator('.modal-panel input[type="text"]').first().fill('手机界面加的纪念');
    await page.locator('.modal-panel .modal-footer .btn-primary, .modal-panel .footer-actions .btn-primary').first().click();
    await waitFor(async () => (await snapshot(page)).occasions.some((o) => o.title === '手机界面加的纪念'), '纪念已保存');
    step('点「添一件」→ 弹窗填写 → 保存：新增纪念成功');

    // 6) 写日省
    await page.locator('.diary-jump').first().click();
    await page.waitForSelector('.ProseMirror', { timeout: 10000 });
    await page.locator('.ProseMirror').click();
    await page.keyboard.type('手机屏幕上写下的一小段日省。');
    await page.locator('.diary-save').click();
    await waitFor(async () => (await snapshot(page)).diary.some((d) => d.excerpt.includes('手机屏幕上写下')), '日省已保存');
    await page.screenshot({ path: path.join(artifacts, 'web-390-diary.png'), fullPage: false });
    await page.locator('.diary-close').click();
    await page.waitForTimeout(600);
    step('打开日省 → 键入正文 → 保存：日省已写入并出现在目录');

    // 7) 打开人物册
    await page.locator('.top-actions .top-action').filter({ hasText: '人物与友爱' }).click();
    await page.waitForSelector('.group-panel', { timeout: 10000 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(artifacts, 'web-390-people.png'), fullPage: false });
    await page.locator('.modal-panel .modal-close').first().click();
    await page.waitForTimeout(400);
    step('打开人物册弹窗正常显示（分组栏可见）');

    // 8) 打开设置
    await page.locator('.top-actions .top-action').filter({ hasText: '藏册与设置' }).click();
    await page.waitForSelector('[data-testid="sync-section"]', { timeout: 10000 });
    await page.locator('[data-testid="sync-section"]').scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(artifacts, 'web-390-settings-sync.png'), fullPage: false });
    await page.locator('.modal-panel .modal-close').first().click();
    await page.waitForTimeout(400);
    step('打开设置弹窗：账号与同步区块可见，可滚动操作');

    // 9) 等自动同步完成，确认全部写入上传到云端
    await page.waitForFunction(async () => (await window.suishi.sync.state()).status === 'synced' && (await window.suishi.sync.state()).lastSyncedRevision >= 2, null, { timeout: 15000 });
    assert.ok(await noOverflow(page), '操作后仍无横向滚动');
    const sync = await page.evaluate(() => window.suishi.sync.state());
    assert.equal(sync.status, 'synced');
    step('以上手机端改动自动同步到云端（已同步状态，版本号已推进）');
    assert.deepEqual(errors, [], '不应有脚本错误：' + errors.join(' | '));
    console.log('\nWEB-MOBILE-UI: PASS');
  } catch (error) {
    console.error('\nWEB-MOBILE-UI: FAIL');
    console.error((error && error.stack) || error);
    if (errors.length) console.error('页面错误：\n' + errors.join('\n'));
    try { await page.screenshot({ path: path.join(artifacts, 'web-mobile-ui-fail.png'), fullPage: true }); } catch {}
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();
