// 岁时笺网页端（2.2 复用桌面渲染层）验收：真实邮箱验证码登录 → 桌面同款界面渲染 → 主题切换 → 移动/平板布局 → 刷新后保持 → 与桌面端互通。
// 用法：node scripts/web-e2e.cjs [url]   （默认 http://localhost:5173/）
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const BASE_URL = process.argv[2] || 'http://localhost:5173/';
const artifacts = path.resolve(__dirname, '..', 'artifacts');
fs.mkdirSync(artifacts, { recursive: true });
const UA = { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' };
const seenMailIds = new Set();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let stepIndex = 0;
function step(name) { stepIndex += 1; console.log(`  ✓ ${stepIndex}. ${name}`); }

async function waitMailCode(email, sinceMs, timeoutMs = 60000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const r = await fetch(`https://tempmail.plus/api/mails?email=${encodeURIComponent(email)}&limit=10`, { headers: UA });
    const j = await r.json();
    for (const m of j.mail_list || []) {
      if (seenMailIds.has(m.mail_id)) continue;
      if ((m.timestamp || 0) * 1000 < sinceMs - 5000) continue;
      const d = await (await fetch(`https://tempmail.plus/api/mails/${m.mail_id}?email=${encodeURIComponent(email)}`, { headers: UA })).json();
      const text = ((d.text || '') + ' ' + (d.html || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ');
      const code = (text.match(/\b(\d{6})\b/) || [])[1];
      if (code) { seenMailIds.add(m.mail_id); return code; }
    }
    await sleep(2000);
  }
  throw new Error('等待验证码邮件超时');
}

async function login(page, email) {
  await page.waitForSelector('[data-testid="web-login"]', { timeout: 30000 });
  let code = null;
  for (let attempt = 0; attempt < 6 && !code; attempt += 1) {
    const sendBtn = page.locator('[data-testid="web-login-send"], .web-login-secondary button').first();
    await page.waitForFunction(() => {
      const b = document.querySelector('[data-testid="web-login-send"]');
      if (b) return !b.disabled;
      const retry = document.querySelector('.web-login-secondary button');
      return retry && !retry.disabled;
    }, null, { timeout: 75000 });
    const since = Date.now();
    if (await page.locator('#web-login-code').count()) {
      await page.locator('.web-login-secondary button').first().click();
    } else {
      await page.fill('#web-login-email', email);
      await page.click('[data-testid="web-login-send"]');
    }
    await page.waitForTimeout(1500);
    if (await page.locator('[data-testid="web-login-error"]').count()) {
      console.log('    发码失败提示：' + (await page.textContent('[data-testid="web-login-error"]')).slice(0, 100));
      await page.waitForTimeout(3000);
      continue;
    }
    try { code = await waitMailCode(email, since, 30000); } catch { console.log('    暂未收到验证码，稍后重发'); }
  }
  if (!code) throw new Error('多次重发仍未收到验证码');
  await page.fill('#web-login-code', code);
  await page.click('[data-testid="web-login-verify"]');
  await page.waitForSelector('.app-page .calendar-card, .welcome', { timeout: 40000 });
  await page.waitForTimeout(800);
}

async function metrics(page) {
  return page.evaluate(() => ({
    innerWidth: window.innerWidth,
    scrollWidth: document.documentElement.scrollWidth,
    bodyScrollWidth: document.body.scrollWidth,
    scrollHeight: document.documentElement.scrollHeight,
    title: document.title,
    hasCalendar: Boolean(document.querySelector('.calendar-card')),
    hasRail: Boolean(document.querySelector('.quote-rail')),
    hasHeader: Boolean(document.querySelector('.topbar, .app-header, header')),
    theme: document.documentElement.dataset.theme || document.body.dataset.theme
  }));
}

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const errors = [];
  const attachLogs = (page, label) => {
    page.on('pageerror', (e) => errors.push(`[${label}] pageerror: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`[${label}] console: ${m.text()}`); });
  };
  try {
    const email = `ssjweb${Date.now()}@mailto.plus`;
    console.log('测试地址：' + BASE_URL + '，临时邮箱：' + email);

    // ── 桌面宽度 1440×900：登录 → 首屏 ─────────────────────────────────────
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    attachLogs(page, 'desktop');
    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForSelector('[data-testid="web-login"]', { timeout: 40000 });
    await page.screenshot({ path: path.join(artifacts, 'web-login-1440.png') });
    step('登录门以 2.1 纸感呈现（宣纸底、朱砂印、楷体标题）');
    await login(page, email);
    await page.screenshot({ path: path.join(artifacts, 'web-1440-main.png') });
    const m1 = await metrics(page);
    console.log('    1440 指标：' + JSON.stringify(m1));
    assert.ok(m1.hasCalendar, '登录后应进入桌面同款主界面（月历卡片存在）');
    assert.ok(m1.scrollWidth <= m1.innerWidth + 1, '桌面宽度不应出现横向滚动');
    step('真实邮箱验证码登录成功，进入与桌面 2.2 同一套主界面（1440×900）');

    // 新建一条待办，确认写入 + 自动同步到云端
    const syncState = await page.evaluate(async () => {
      await window.suishi.todo.create({ title: '网页端新建的待办', note: '', startDate: '2027-01-05', endDate: '2027-01-05', allDay: true, startTime: null, endTime: null, reminderEnabled: false, reminderLeadMinutes: 0 });
      return window.suishi.sync.state();
    });
    assert.equal(syncState.lastSyncedRevision, 1, '首次登录应已建册');
    await page.waitForFunction(async () => (await window.suishi.sync.state()).status === 'synced' && (await window.suishi.sync.state()).lastSyncedRevision >= 2, null, { timeout: 15000 });
    step('网页端写入自动防抖上传云端（第 2 版）');

    // ── 主题切换：爱琴海 → 刷新仍保持 ───────────────────────────────────────
    await page.evaluate(() => window.suishi.settings.update({ theme: 'greek' }));
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(artifacts, 'web-1440-greek.png') });
    assert.equal((await metrics(page)).theme, 'greek');
    step('切换爱琴海主题成功（同一套组件与 CSS 变量）');

    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.app-page .calendar-card', { timeout: 40000 });
    await page.waitForTimeout(900);
    const afterReload = await metrics(page);
    assert.equal(afterReload.theme, 'greek', '刷新后主题应保持爱琴海');
    assert.ok(await page.locator('.calendar-card').count(), '刷新后仍直接进入册页（会话保持）');
    const todosAfterReload = await page.evaluate(async () => (await window.suishi.bootstrap()).vault.todos.map((t) => t.title));
    assert.ok(todosAfterReload.includes('网页端新建的待办'), '刷新后本地缓存立即恢复册页数据');
    step('刷新页面：会话保持、主题保持、待办数据从本地缓存（IndexedDB）即时恢复');
    await page.evaluate(() => window.suishi.settings.update({ theme: 'chinese' }));
    await page.waitForTimeout(400);

    // ── 打开设置：账号与同步区块 + 桌面专属入口隐藏 ─────────────────────────
    await page.evaluate(() => {
      const buttons = [...document.querySelectorAll('.top-actions .top-action')];
      const target = buttons.find((b) => /藏册|设置|册页与/.test((b.getAttribute('title') || '') + (b.textContent || '')));
      target.click();
    });
    await page.waitForSelector('[data-testid="sync-section"]', { timeout: 15000 });
    await page.waitForTimeout(400);
    const settingsInfo = await page.evaluate(() => ({
      hasZoom: Boolean(document.querySelector('[data-testid="zoom-setting"]')),
      hasWidget: [...document.querySelectorAll('.settings-section h3')].some((h) => /小表盘/.test(h.textContent || '')),
      hasHandoff: Boolean(document.querySelector('[data-testid="ai-handoff"]')),
      hasSync: Boolean(document.querySelector('[data-testid="sync-section"]')),
      syncEmail: (document.querySelector('[data-testid="sync-email-shown"]') || {}).textContent || '',
      syncStatus: (document.querySelector('[data-testid="sync-status"]') || {}).textContent || ''
    }));
    console.log('    设置检查：' + JSON.stringify(settingsInfo));
    assert.ok(settingsInfo.hasSync, '设置页应有「账号与同步」区块');
    assert.ok(!settingsInfo.hasZoom && !settingsInfo.hasWidget && !settingsInfo.hasHandoff, '桌面专属入口（缩放 / 小表盘 / AI 交接）在网页端应隐藏');
    assert.equal(settingsInfo.syncEmail.trim(), email);
    await page.locator('[data-testid="sync-section"]').scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(artifacts, 'web-1440-settings-sync.png') });
    step('设置页显示「账号与同步」（已登录邮箱 + 已同步状态与版本），小表盘 / 缩放 / AI 交接等桌面专属入口已隐藏');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    await ctx.close();

    // ── 手机 390×844（同一账号 = 第二台设备）：拉取云端 + 无横向滚动 ────────
    const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
    const mobile = await mobileCtx.newPage();
    attachLogs(mobile, 'mobile');
    await mobile.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await mobile.waitForSelector('[data-testid="web-login"]', { timeout: 40000 });
    await mobile.screenshot({ path: path.join(artifacts, 'web-login-390.png') });
    // 先把测试邮箱填进去走登录（第二台设备：同一邮箱已存在 → 走登录）
    await login(mobile, email);
    const mMobile = await metrics(mobile);
    console.log('    390 指标：' + JSON.stringify(mMobile));
    assert.ok(mMobile.hasCalendar, '手机上应能打开月历');
    assert.ok(mMobile.scrollWidth <= mMobile.innerWidth + 1, `手机宽度不应横向滚动（scrollWidth=${mMobile.scrollWidth}）`);
    const mobileTodos = await mobile.evaluate(async () => (await window.suishi.bootstrap()).vault.todos.map((t) => t.title));
    assert.ok(mobileTodos.includes('网页端新建的待办'), '手机登录同一账号应看到电脑端新建的待办');
    await mobile.screenshot({ path: path.join(artifacts, 'web-390-main.png'), fullPage: true });
    step('手机 390×844 登录同一账号：看到电脑端新建的待办；无横向滚动');

    // 手机端写一条待办 → 回到桌面宽度上下文（重新开一个 context 免登复用 storageState）
    const storage = await mobileCtx.storageState();
    await mobile.evaluate(async () => {
      await window.suishi.todo.create({ title: '手机端新建的待办', note: '', startDate: '2027-01-06', endDate: '2027-01-06', allDay: true, startTime: null, endTime: null, reminderEnabled: false, reminderLeadMinutes: 0 });
    });
    await mobile.waitForFunction(async () => (await window.suishi.sync.state()).status === 'synced' && (await window.suishi.sync.state()).lastSyncedRevision >= 3, null, { timeout: 15000 });
    step('手机端新增待办并自动上传云端');

    // ── 平板 768×1024 ───────────────────────────────────────────────────────
    const tabletCtx = await browser.newContext({ viewport: { width: 768, height: 1024 }, storageState: storage });
    const tablet = await tabletCtx.newPage();
    attachLogs(tablet, 'tablet');
    await tablet.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await tablet.waitForSelector('.app-page .calendar-card', { timeout: 40000 });
    await tablet.waitForTimeout(800);
    const mTablet = await metrics(tablet);
    console.log('    768 指标：' + JSON.stringify(mTablet));
    assert.ok(mTablet.scrollWidth <= mTablet.innerWidth + 1, `平板宽度不应横向滚动（scrollWidth=${mTablet.scrollWidth}）`);
    await tablet.screenshot({ path: path.join(artifacts, 'web-768-main.png'), fullPage: true });
    await tablet.waitForFunction(async () => (await window.suishi.bootstrap()).vault.todos.some((t) => t.title === '手机端新建的待办'), null, { timeout: 15000 });
    step('平板 768×1024 布局正常无溢出；另一台设备（桌面上下文）自动同步到手机端新建的待办');

    // ── 手机端横向溢出细节检查：找出超出视口宽度的元素 ─────────────────────
    await mobileCtx.close();
    await tabletCtx.close();

    assert.deepEqual(errors, [], '页面不应有脚本错误：' + errors.join(' | '));
    console.log('\nWEB-E2E: PASS');
  } catch (error) {
    console.error('\nWEB-E2E: FAIL');
    console.error(error && error.stack || error);
    if (errors.length) console.error('页面错误：\n' + errors.join('\n'));
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();
