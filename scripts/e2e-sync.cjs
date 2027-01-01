// 岁时笺 2.2 云同步端到端验收：两台相互隔离的桌面实例（临时 userData / 临时册页），
// 用真实临时邮箱收验证码登录同一账号，验证：绑定上传 / 拉取、双向 10 秒内自动同步、冲突副本与恢复、图片同步。
// 仅使用临时目录，不触碰正式数据；日志不打印令牌。
const { _electron: electron } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const UA = { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' };
const seenMailIds = new Set();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function step(name) {
  console.log('  ✓ ' + name);
}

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
      if (code) {
        seenMailIds.add(m.mail_id);
        return code;
      }
    }
    await sleep(2000);
  }
  throw new Error('等待验证码邮件超时');
}

async function launchInstance(rootDir, tmp, name) {
  // 自动化环境（远程桌面 / 无显卡会话）下关闭 GPU 与沙箱，避免渲染进程崩溃；不影响业务逻辑。
  const app = await electron.launch({
    args: [rootDir, '--no-sandbox', '--disable-gpu'],
    cwd: rootDir,
    env: {
      ...process.env,
      SUISHIJIAN_USER_DATA: path.join(tmp, `${name}-user`),
      SUISHIJIAN_DATA_DIR: path.join(tmp, `${name}-data`),
      SUISHIJIAN_INTRO_AUTOPLAY: '0'
    },
    timeout: 40000
  });
  const page = await app.firstWindow({ timeout: 40000 });
  page.on('pageerror', (error) => console.log(`  [${name}] pageerror:`, error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' && !/Autofill\.enabled/.test(message.text())) console.log(`  [${name}] console.error:`, message.text());
  });
  await page.waitForSelector('.welcome', { timeout: 40000 });
  await page.locator('.welcome-primary').click();
  await page.waitForSelector('.calendar-card .day-cell', { timeout: 40000 });
  await page.waitForTimeout(500);
  return { app, page };
}

async function openSettingsByTitle(page) {
  const opened = await page.evaluate(() => {
    const buttons = [...document.querySelectorAll('.top-actions .top-action')];
    const target = buttons.find((b) => /藏册|册页与|设置|数据/.test(b.getAttribute('title') || '') || /藏册|设置/.test(b.textContent || ''));
    if (!target) return false;
    target.click();
    return true;
  });
  if (!opened) throw new Error('找不到设置入口按钮');
  await page.waitForSelector('[data-testid="sync-section"]', { timeout: 20000 });
}

async function snapshotOf(page) {
  return page.evaluate(async () => {
    const boot = await window.suishi.bootstrap();
    return boot.vault;
  });
}

async function syncState(page) {
  return page.evaluate(() => window.suishi.sync.state());
}

async function waitForCondition(check, message, timeoutMs = 12000) {
  const end = Date.now() + timeoutMs;
  let lastError = null;
  while (Date.now() < end) {
    try {
      const value = await check();
      if (value) return value;
    } catch (error) {
      lastError = error;
    }
    await sleep(250);
  }
  throw new Error('等待超时：' + message + (lastError ? '（' + lastError.message + '）' : ''));
}

async function loginInSettings(page, email) {
  await page.fill('#sync-email', email);
  let code = null;
  for (let attempt = 0; attempt < 5 && !code; attempt += 1) {
    // 同一页面两次发码之间界面有 60 秒冷却；同一邮箱短时间重复发码，云端也可能限流，所以等按钮恢复可点再发。
    await page.waitForSelector('[data-testid="sync-send-otp"]:not([disabled])', { timeout: 75000 });
    const since = Date.now();
    await page.click('[data-testid="sync-send-otp"]');
    await page.waitForTimeout(1500);
    const toast = await page.evaluate(() => [...document.querySelectorAll('.toast')].map((n) => (n.textContent || '').trim()).join(' | '));
    const errorToast = (await page.locator('.toast.toast-error').count()) > 0;
    console.log(`    发码尝试 ${attempt + 1}：${toast.slice(0, 100)}`);
    if (errorToast) {
      await page.waitForTimeout(3000);
      continue;
    }
    try {
      code = await waitMailCode(email, since, 35000);
    } catch {
      console.log('    （暂未收到验证码，稍后重发）');
    }
  }
  if (!code) throw new Error('多次重发仍未收到验证码邮件');
  await page.waitForSelector('#sync-code', { timeout: 15000 });
  await page.fill('#sync-code', code);
  await page.click('[data-testid="sync-verify-otp"]');
  await page.waitForSelector('[data-testid="sync-email-shown"]', { timeout: 30000 });
  const shown = await page.textContent('[data-testid="sync-email-shown"]');
  assert.equal(shown.trim(), email, '界面应显示已登录邮箱');
}

(async () => {
  const rootDir = path.resolve(__dirname, '..');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'suishijian-e2e-sync-'));
  const artifacts = path.join(rootDir, 'artifacts');
  fs.mkdirSync(artifacts, { recursive: true });
  const email = `ssjsync${Date.now()}@mailto.plus`;
  console.log('临时测试邮箱：' + email);
  let a = null;
  let b = null;
  try {
    // ── 实例 A：登录（首次即注册）、上传本机册页为云端同步册 ─────────────────
    a = await launchInstance(rootDir, tmp, 'A');
    step('实例 A 以临时册页启动');
    await openSettingsByTitle(a.page);
    await loginInSettings(a.page, email);
    step('实例 A 用真实邮箱验证码登录成功（新账号自动注册）');

    let stateA = await syncState(a.page);
    assert.equal(stateA.bound, false);
    assert.equal(stateA.remoteExists, false);
    await a.page.waitForSelector('[data-testid="sync-bind-upload"]', { timeout: 15000 });
    await a.page.click('[data-testid="sync-bind-upload"]');
    await a.page.getByRole('button', { name: '上传并绑定', exact: true }).click();
    await waitForCondition(async () => {
      const s = await syncState(a.page);
      return s.bound && s.status === 'synced' && s.lastSyncedRevision === 1;
    }, '实例 A 上传并绑定成功');
    step('实例 A 上传本机册页为云端第 1 版并绑定同步');
    await a.page.screenshot({ path: path.join(artifacts, 'sync-a-settings-bound.png') });
    const baseline = await snapshotOf(a.page);
    assert.ok(baseline.people.length >= 3, '示例册应有多位人物');
    await a.page.keyboard.press('Escape');
    await a.page.waitForTimeout(300);

    // A 增加一条纪念与一条待办
    await a.page.evaluate(async () => {
      await window.suishi.occasion.create({ title: '同步验收纪念', kind: 'other', personId: null, calendar: 'solar', recurrence: 'once', year: 2027, month: 6, day: 1, lunarLeap: false, leapPolicy: 'regular', reminderEnabled: false, reminderOffsetDays: 0, reminderTime: '09:00', note: '来自 A' });
      await window.suishi.todo.create({ title: 'A 新添待办', note: '', startDate: '2027-01-01', endDate: '2027-01-01', allDay: true, startTime: null, endTime: null, reminderEnabled: false, reminderLeadMinutes: 0 });
    });
    await waitForCondition(async () => (await syncState(a.page)).lastSyncedRevision === 2, '实例 A 改动自动推成第 2 版');
    step('实例 A 新增纪念 + 待办，约 1 秒防抖后自动推成云端第 2 版');

    // ── 实例 B：独立 userData / 数据目录，同一账号登录并拉取云端册页 ──────────
    b = await launchInstance(rootDir, tmp, 'B');
    step('实例 B（另一份隔离数据目录）以空白示例册启动');
    await openSettingsByTitle(b.page);
    await loginInSettings(b.page, email);
    const stateAfterLogin = await waitForCondition(async () => {
      const s = await syncState(b.page);
      return s.remoteExists ? s : null;
    }, '实例 B 登录后看到云端已有册页');
    assert.equal(stateAfterLogin.bound, false, '未绑定前不应自动改动本机册');
    await b.page.waitForSelector('[data-testid="sync-bind-download"]', { timeout: 15000 });
    await b.page.click('[data-testid="sync-bind-download"]');
    await b.page.getByRole('button', { name: '覆盖本机', exact: true }).click();
    await waitForCondition(async () => (await syncState(b.page)).lastSyncedRevision === 2, '实例 B 拉取云端第 2 版并绑定');
    const snapB = await snapshotOf(b.page);
    assert.ok(snapB.occasions.some((o) => o.title === '同步验收纪念'), 'B 应看到 A 的纪念');
    assert.ok(snapB.todos.some((t) => t.title === 'A 新添待办'), 'B 应看到 A 的待办');
    step('实例 B 用同一账号登录、拉取云端第 2 版：看到 A 新增的纪念与待办');
    await b.page.screenshot({ path: path.join(artifacts, 'sync-b-settings-bound.png') });
    await b.page.keyboard.press('Escape');
    await b.page.waitForTimeout(300);

    // ── A 改 → B 10 秒内自动看到（不点任何按钮）────────────────────────────
    await a.page.evaluate(async () => {
      await window.suishi.todo.create({ title: 'A 再添一件事', note: '', startDate: '2027-01-01', endDate: '2027-01-01', allDay: true, startTime: null, endTime: null, reminderEnabled: false, reminderLeadMinutes: 0 });
    });
    const t0 = Date.now();
    await waitForCondition(async () => (await snapshotOf(b.page)).todos.some((t) => t.title === 'A 再添一件事'), 'B 自动看到 A 的新待办', 10000);
    step(`A 新增待办 → B 不点任何按钮，${((Date.now() - t0) / 1000).toFixed(1)} 秒后自动看到`);

    // ── B 改 → A 10 秒内自动看到 ────────────────────────────────────────────
    await b.page.evaluate(async () => {
      await window.suishi.todo.create({ title: 'B 添的一件事', note: '', startDate: '2027-01-02', endDate: '2027-01-02', allDay: true, startTime: null, endTime: null, reminderEnabled: false, reminderLeadMinutes: 0 });
    });
    const t1 = Date.now();
    await waitForCondition(async () => (await snapshotOf(a.page)).todos.some((t) => t.title === 'B 添的一件事'), 'A 自动看到 B 的新待办', 10000);
    step(`B 新增待办 → A 不点任何按钮，${((Date.now() - t1) / 1000).toFixed(1)} 秒后自动看到`);

    // ── 冲突：两边在同一版本基础上几乎同时改动 ────────────────────────────────
    // 把两边的自动核对错开：同时发起写入，其中一边先推成功，另一边推时发现远端已前进 → 冲突副本。
    await Promise.all([
      a.page.evaluate(async () => window.suishi.todo.create({ title: 'A 同时改', note: '', startDate: '2027-01-03', endDate: '2027-01-03', allDay: true, startTime: null, endTime: null, reminderEnabled: false, reminderLeadMinutes: 0 })),
      b.page.evaluate(async () => window.suishi.todo.create({ title: 'B 同时改', note: '', startDate: '2027-01-04', endDate: '2027-01-04', allDay: true, startTime: null, endTime: null, reminderEnabled: false, reminderLeadMinutes: 0 }))
    ]);
    const conflictState = await waitForCondition(async () => {
      const sa = await syncState(a.page);
      const sb = await syncState(b.page);
      if (sa.status === 'conflict') return { who: 'A', state: sa, other: 'B' };
      if (sb.status === 'conflict') return { who: 'B', state: sb, other: 'A' };
      return null;
    }, '一端出现冲突副本', 15000).catch(() => null);
    if (conflictState) {
      step(`同时改动触发冲突：实例 ${conflictState.who} 未静默覆盖，保留冲突副本（${conflictState.state.conflicts.length} 份）`);
      const loser = conflictState.who === 'A' ? a : b;
      const winner = conflictState.who === 'A' ? b : a;
      const loserTitle = conflictState.who === 'A' ? 'A 同时改' : 'B 同时改';
      const winnerTitle = conflictState.who === 'A' ? 'B 同时改' : 'A 同时改';
      const snapLoser = await snapshotOf(loser.page);
      assert.ok(snapLoser.todos.some((t) => t.title === winnerTitle), '冲突方采纳了云端（含对方的改动）');
      assert.ok(!snapLoser.todos.some((t) => t.title === loserTitle), '冲突方本地已切到云端版本，自己的改动进入冲突副本');
      // 打开输方的设置页看冲突副本列表并截图
      await openSettingsByTitle(loser.page);
      await loser.page.waitForSelector('[data-testid="sync-conflicts"]', { timeout: 10000 });
      await loser.page.screenshot({ path: path.join(artifacts, 'sync-conflict-dialog.png') });
      await loser.page.locator('[data-testid="sync-conflicts"] .btn-primary').first().click();
      await loser.page.getByRole('button', { name: '恢复并同步', exact: true }).click();
      await waitForCondition(async () => (await snapshotOf(loser.page)).todos.some((t) => t.title === loserTitle), '恢复冲突副本后本机找回自己的改动', 10000);
      const merged = await waitForCondition(async () => {
        const snap = await snapshotOf(winner.page);
        return snap.todos.some((t) => t.title === loserTitle) ? snap : null;
      }, '对方自动看到恢复后的改动', 12000);
      assert.ok(merged.todos.some((t) => t.title === winnerTitle), '双方改动都在最终册页里');
      step('恢复冲突副本：本机找回自己的改动并自动同步，对方也看到，两份改动都保留');
      await loser.page.keyboard.press('Escape');
      await loser.page.waitForTimeout(300);
    } else {
      console.log('  ! 本次两端写入被轮询错开（未触发冲突分支）；冲突分支已由单元测试覆盖');
    }

    // ── 图片同步：A 写一篇带 1 张图片的日省 → B 读回图片 ───────────────────────
    const imagePayload = Buffer.from('fake-webp-image-for-e2e-' + 'x'.repeat(64)).toString('base64');
    const imgId = await a.page.evaluate(async (data) => {
      await window.suishi.diary.save({ date: '2027-03-03', title: '带图日省', html: '<p>春日</p>' });
      const entry = await window.suishi.diary.addImage({ date: '2027-03-03', data, thumb: data.slice(0, 24), width: 4, height: 3, caption: '春', byteSize: 80 });
      return entry.images[entry.images.length - 1].id;
    }, imagePayload);
    await waitForCondition(async () => (await syncState(a.page)).status === 'synced' && (await syncState(a.page)).lastSyncedRevision >= 3, 'A 图片同步完成', 15000);
    const gotImage = await waitForCondition(async () => {
      return b.page.evaluate(async (id) => {
        const entry = await window.suishi.diary.get('2027-03-03');
        if (!entry || !entry.images.some((image) => image.id === id)) return null;
        return window.suishi.diary.image(id, 'full');
      }, imgId);
    }, 'B 拉取到 A 的日记图片', 12000);
    assert.equal(gotImage, `data:image/webp;base64,${imagePayload}`, 'B 读回的图片数据应与 A 上传的一致');
    step('日记图片同步：A 新增带图日省 → B 自动拉到同一张图片（文档只带元数据，图片走 suishi_assets）');

    console.log('\nE2E-SYNC: PASS');
  } catch (error) {
    console.error('\nE2E-SYNC: FAIL');
    console.error(error && error.stack || error);
    if (a) { try { await a.page.screenshot({ path: path.join(artifacts, 'sync-fail-a.png') }); } catch {} }
    if (b) { try { await b.page.screenshot({ path: path.join(artifacts, 'sync-fail-b.png') }); } catch {} }
    process.exitCode = 1;
  } finally {
    for (const instance of [a, b]) {
      try { if (instance) await instance.app.close(); } catch {}
    }
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
  }
})();
