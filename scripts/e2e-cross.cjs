// 全端互通验收（C1/C2）：真实桌面 2.2（Electron，临时数据）+ 公网网页端（Chrome）同一账号，
// 验证：桌面改 → 网页 10 秒内自动看到；网页改 → 桌面 10 秒内自动看到；字段一致；图片互通。
const { _electron: electron, chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const WEB_URL = process.argv[2] || 'https://suishijian-49635.app.workbuddy.host/?sharecode=HVUB5NUCAG';
const UA = { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' };
const seenMailIds = new Set();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function step(name) { console.log('  ✓ ' + name); }

async function waitMailCode(email, sinceMs, timeoutMs = 40000) {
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

async function waitFor(check, message, timeoutMs = 12000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const value = await check().catch(() => null);
    if (value) return value;
    await sleep(300);
  }
  throw new Error('等待超时：' + message);
}

async function desktopLogin(page, email) {
  await page.fill('#sync-email', email);
  for (let attempt = 0; attempt < 6; attempt += 1) {
    await page.waitForSelector('[data-testid="sync-send-otp"]:not([disabled])', { timeout: 75000 });
    const since = Date.now();
    await page.click('[data-testid="sync-send-otp"]');
    await page.waitForTimeout(1500);
    const errorToast = (await page.locator('.toast.toast-error').count()) > 0;
    if (errorToast) { console.log('    （桌面端发码受限，稍后重试）'); await page.waitForTimeout(8000); continue; }
    let code = null;
    try { code = await waitMailCode(email, since, 25000); } catch { console.log('    （桌面端暂未收到验证码，重发）'); continue; }
    // 邮件到了但发码请求可能仍在路上或界面尚未切到验证码步骤：等输入框出现，超时则下轮重发（不直接失败）。
    const codeBox = await page.waitForSelector('#sync-code', { timeout: 20000, state: 'visible' }).then(() => true).catch(() => false);
    if (!codeBox) { console.log('    （已收到验证码邮件但输入框未出现，稍等后重发）'); await page.waitForTimeout(3000); continue; }
    await page.fill('#sync-code', code);
    await page.click('[data-testid="sync-verify-otp"]');
    await page.waitForSelector('[data-testid="sync-email-shown"]', { timeout: 30000 });
    return;
  }
  throw new Error('桌面端未收到验证码');
}

async function webLogin(page, email) {
  await page.waitForSelector('[data-testid="web-login"]', { timeout: 40000 });
  for (let attempt = 0; attempt < 6; attempt += 1) {
    await page.waitForFunction(() => {
      const b = document.querySelector('[data-testid="web-login-send"]');
      const retry = document.querySelector('.web-login-secondary button');
      if (document.querySelector('#web-login-code')) return retry && !retry.disabled;
      return b && !b.disabled;
    }, null, { timeout: 75000 });
    const since = Date.now();
    if (await page.locator('#web-login-code').count()) await page.locator('.web-login-secondary button').first().click();
    else { await page.fill('#web-login-email', email); await page.click('[data-testid="web-login-send"]'); }
    await page.waitForTimeout(1500);
    if (await page.locator('[data-testid="web-login-error"]').count()) {
      console.log('    （网页端发码受限，稍后重试）' + (await page.textContent('[data-testid="web-login-error"]')).slice(0, 60));
      await page.waitForTimeout(8000);
      continue;
    }
    let code = null;
    try { code = await waitMailCode(email, since, 25000); } catch { console.log('    （网页端暂未收到验证码，重发）'); continue; }
    await page.fill('#web-login-code', code);
    await page.click('[data-testid="web-login-verify"]');
    await page.waitForSelector('.app-page .calendar-card', { timeout: 40000 });
    await page.waitForTimeout(600);
    return;
  }
  throw new Error('网页端未收到验证码');
}

async function snapDesktop(page) { return page.evaluate(async () => (await window.suishi.bootstrap()).vault); }
async function snapWeb(page) { return page.evaluate(async () => (await window.suishi.bootstrap()).vault); }

(async () => {
  const rootDir = path.resolve(__dirname, '..');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'suishijian-e2e-cross-'));
  const artifacts = path.join(rootDir, 'artifacts');
  fs.mkdirSync(artifacts, { recursive: true });
  const email = `ssjcross${Date.now()}@mailto.plus`;
  console.log('桌面：' + rootDir);
  console.log('网页：' + WEB_URL);
  console.log('临时邮箱：' + email);
  let app = null;
  let browser = null;
  try {
    // ── 桌面端：新示例册 → 登录 → 上传绑定 ─────────────────────────────────
    app = await electron.launch({
      args: [rootDir, '--no-sandbox', '--disable-gpu'],
      cwd: rootDir,
      env: { ...process.env, SUISHIJIAN_USER_DATA: path.join(tmp, 'desktop-user'), SUISHIJIAN_DATA_DIR: path.join(tmp, 'desktop-data'), SUISHIJIAN_INTRO_AUTOPLAY: '0' },
      timeout: 40000
    });
    const dpage = await app.firstWindow({ timeout: 40000 });
    await dpage.waitForSelector('.welcome', { timeout: 40000 });
    await dpage.locator('.welcome-primary').click();
    await dpage.waitForSelector('.calendar-card .day-cell', { timeout: 40000 });
    await dpage.waitForTimeout(600);
    await dpage.evaluate(() => {
      const buttons = [...document.querySelectorAll('.top-actions .top-action')];
      const target = buttons.find((b) => /藏册|设置|册页与/.test((b.getAttribute('title') || '') + (b.textContent || '')));
      target.click();
    });
    await dpage.waitForSelector('[data-testid="sync-section"]', { timeout: 20000 });
    await desktopLogin(dpage, email);
    await dpage.click('[data-testid="sync-bind-upload"]');
    await dpage.getByRole('button', { name: '上传并绑定', exact: true }).click();
    await waitFor(async () => { const s = await dpage.evaluate(() => window.suishi.sync.state()); return s.bound && s.status === 'synced' && s.lastSyncedRevision === 1; }, '桌面端上传绑定');
    step('桌面端：真实邮箱登录，示例册上传为云端第 1 版并绑定');
    await dpage.keyboard.press('Escape');
    await dpage.waitForTimeout(400);
    await dpage.screenshot({ path: path.join(artifacts, 'desktop-2.2-main.png') });

    // ── 网页端（公网 HTTPS）：同一邮箱登录 → 自动拉到桌面册页 ───────────────
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const wpage = await ctx.newPage();
    const webErrors = [];
    wpage.on('pageerror', (e) => webErrors.push(e.message));
    wpage.on('console', (m) => { if (m.type() === 'error') webErrors.push(m.text()); });
    await wpage.goto(WEB_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await webLogin(wpage, email);
    const webInitial = await waitFor(async () => {
      const snap = await snapWeb(wpage);
      return snap.people.length >= 3 ? snap : null;
    }, '网页端拉到桌面示例册', 15000);
    assert.ok(webInitial.occasions.length >= 1, '网页端应看到示例册的纪念');
    step(`网页端（公网 HTTPS）同一邮箱登录：自动拉取桌面册页（人物 ${webInitial.people.length}，纪念 ${webInitial.occasions.length}，待办 ${webInitial.todos.length}）`);

    // ── 桌面改 → 网页 10 秒内自动看到 ───────────────────────────────────────
    await dpage.evaluate(async () => {
      await window.suishi.occasion.create({ title: '全端互通纪念', kind: 'other', personId: null, calendar: 'solar', recurrence: 'once', year: 2027, month: 8, day: 15, lunarLeap: false, leapPolicy: 'regular', reminderEnabled: false, reminderOffsetDays: 0, reminderTime: '09:00', virtuePath: 'deed', virtueElement: 'wood', virtueScene: '松', note: '来自桌面 2.2' });
    });
    const t0 = Date.now();
    const webSeen = await waitFor(async () => {
      const snap = await snapWeb(wpage);
      return snap.occasions.find((o) => o.title === '全端互通纪念');
    }, '网页自动看到桌面新增的纪念', 10000);
    const desktopSeconds = ((Date.now() - t0) / 1000).toFixed(1);
    assert.equal(webSeen.virtuePath, 'deed');
    assert.equal(webSeen.virtueElement, 'wood');
    assert.equal(webSeen.virtueScene, '松');
    assert.equal(webSeen.note, '来自桌面 2.2');
    step(`桌面新增纪念（含德性标签 事/木/松）→ 网页 ${desktopSeconds} 秒后自动看到，德性字段与备注一致`);

    // ── 网页改 → 桌面 10 秒内自动看到 ───────────────────────────────────────
    await wpage.evaluate(async () => {
      await window.suishi.todo.create({ title: '全端互通待办', note: '来自网页', startDate: '2027-08-16', endDate: '2027-08-16', allDay: true, startTime: null, endTime: null, reminderEnabled: false, reminderLeadMinutes: 0 });
    });
    const t1 = Date.now();
    const desktopSeen = await waitFor(async () => {
      const snap = await snapDesktop(dpage);
      return snap.todos.find((t) => t.title === '全端互通待办');
    }, '桌面自动看到网页新增的待办', 10000);
    const webSeconds = ((Date.now() - t1) / 1000).toFixed(1);
    assert.equal(desktopSeen.note, '来自网页');
    step(`网页新增待办 → 桌面 ${webSeconds} 秒后自动看到，备注一致`);

    // ── 桌面加图 + 日省 → 网页读回同一张图 ──────────────────────────────────
    const payload = Buffer.from('fake-webp-cross-device-' + 'y'.repeat(80)).toString('base64');
    const thumb = Buffer.from('small-thumb').toString('base64');
    const imgId = await dpage.evaluate(async ({ data, thumbData }) => {
      await window.suishi.diary.save({ date: '2027-04-04', title: '清明记事', html: '<p>雨纷纷</p>' });
      const entry = await window.suishi.diary.addImage({ date: '2027-04-04', data, thumb: thumbData, width: 8, height: 6, caption: '雨后', byteSize: 90 });
      return entry.images[entry.images.length - 1].id;
    }, { data: payload, thumbData: thumb });
    const webImage = await waitFor(async () => wpage.evaluate(async (id) => {
      const entry = await window.suishi.diary.get('2027-04-04');
      if (!entry || !entry.images.some((image) => image.id === id)) return null;
      return window.suishi.diary.image(id, 'full');
    }, imgId), '网页读到桌面新增的日省图片', 15000);
    assert.equal(webImage, `data:image/webp;base64,${payload}`);
    const webDiary = await wpage.evaluate(() => window.suishi.diary.get('2027-04-04'));
    assert.equal(webDiary.title, '清明记事');
    assert.equal(webDiary.images[0].caption, '雨后');
    step('桌面新增带图日省（1 张图）→ 网页自动拉到日省与同一张图片（图片走独立资源行，文档只带元数据）');

    // ── 字段一致性抽查：人物 / 分组顺序 / 纪念 / 待办 / 日省 ─────────────────
    await sleep(1500);
    const [ds, ws] = [await snapDesktop(dpage), await snapWeb(wpage)];
    assert.deepEqual(ws.groups.map((g) => g.name), ds.groups.map((g) => g.name), '分组顺序一致');
    assert.deepEqual(ws.people.map((p) => p.name).sort(), ds.people.map((p) => p.name).sort(), '人物名单一致');
    assert.deepEqual(ws.occasions.map((o) => o.title).sort(), ds.occasions.map((o) => o.title).sort(), '纪念名单一致');
    assert.deepEqual(ws.todos.map((t) => t.title).sort(), ds.todos.map((t) => t.title).sort(), '待办名单一致');
    assert.deepEqual(ws.diary.map((d) => d.date), ds.diary.map((d) => d.date), '日省日期列表一致');
    // 特别关心名称与图标随册同步；createdAt / isDemo 是本机册页的局部元信息，不参与同步。
    assert.equal(ws.meta.careLabel, ds.meta.careLabel, '特别关心名称一致');
    assert.equal(ws.meta.careIcon, ds.meta.careIcon, '特别关心图标一致');
    step(`三端数据一致：分组 ${ws.groups.length} 个、人物 ${ws.people.length} 位、纪念 ${ws.occasions.length} 条、待办 ${ws.todos.length} 条、日省 ${ws.diary.length} 篇、照片 1 张`);

    // 截图证据
    await dpage.keyboard.press('Escape').catch(() => {});
    await dpage.screenshot({ path: path.join(artifacts, 'desktop-2.2-main.png') });
    await wpage.screenshot({ path: path.join(artifacts, 'web-1440-cross.png') });
    assert.deepEqual(webErrors, [], '网页端不应有脚本错误：' + webErrors.join(' | '));
    console.log('\nE2E-CROSS: PASS');
  } catch (error) {
    console.error('\nE2E-CROSS: FAIL');
    console.error((error && error.stack) || error);
    process.exitCode = 1;
  } finally {
    try { if (browser) await browser.close(); } catch {}
    try { if (app) await app.close(); } catch {}
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
  }
})();
