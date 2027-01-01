// 打包产物端到端冒烟：release/win-unpacked 的 2.2 程序真实登录云账号并把示例册传为云端第 1 版（临时 userData/数据，不碰正式数据）。
const { _electron: electron } = require('playwright-core');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const UA = { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitCode(email, since) {
  const end = Date.now() + 45000;
  while (Date.now() < end) {
    const j = await (await fetch(`https://tempmail.plus/api/mails?email=${encodeURIComponent(email)}&limit=5`, { headers: UA })).json();
    for (const m of j.mail_list || []) {
      if ((m.timestamp || 0) * 1000 < since - 5000) continue;
      const d = await (await fetch(`https://tempmail.plus/api/mails/${m.mail_id}?email=${encodeURIComponent(email)}`, { headers: UA })).json();
      const code = (((d.text || '') + ' ' + (d.html || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').match(/\b(\d{6})\b/) || [])[1];
      if (code) return code;
    }
    await sleep(2000);
  }
  throw new Error('未收到验证码邮件');
}
(async () => {
  const rootDir = path.resolve(__dirname, '..');
  const exe = path.join(rootDir, 'release', 'win-unpacked', '岁时笺.exe');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'suishi-smoke-login-'));
  const email = `ssjpkg${Date.now()}@mailto.plus`;
  const app = await electron.launch({ executablePath: exe, args: ['--no-sandbox', '--disable-gpu'], env: { ...process.env, SUISHIJIAN_USER_DATA: path.join(tmp, 'user'), SUISHIJIAN_DATA_DIR: path.join(tmp, 'data'), SUISHIJIAN_INTRO_AUTOPLAY: '0', SUISHIJIAN_SYNC_TMP: tmp }, timeout: 45000 });
  try {
    const page = await app.firstWindow({ timeout: 40000 });
    await page.waitForSelector('.welcome', { timeout: 40000 });
    await page.locator('.welcome-primary').click();
    await page.waitForSelector('.calendar-card .day-cell', { timeout: 40000 });
    await page.waitForTimeout(500);
    await page.evaluate(() => { const b = [...document.querySelectorAll('.top-actions .top-action')].find((x) => /藏册|设置|册页与/.test((x.getAttribute('title') || '') + (x.textContent || ''))); b.click(); });
    await page.waitForSelector('[data-testid="sync-section"]', { timeout: 15000 });
    await page.fill('#sync-email', email);
    await page.waitForSelector('[data-testid="sync-send-otp"]:not([disabled])', { timeout: 15000 });
    const since = Date.now();
    await page.click('[data-testid="sync-send-otp"]');
    const code = await waitCode(email, since);
    await page.waitForSelector('#sync-code', { timeout: 10000 });
    await page.fill('#sync-code', code);
    await page.click('[data-testid="sync-verify-otp"]');
    await page.waitForSelector('[data-testid="sync-email-shown"]', { timeout: 30000 });
    await page.click('[data-testid="sync-bind-upload"]');
    await page.getByRole('button', { name: '上传并绑定', exact: true }).click();
    let state = null;
    for (let i = 0; i < 40; i += 1) {
      state = await page.evaluate(() => window.suishi.sync.state());
      if (state.bound && state.status === 'synced' && state.lastSyncedRevision === 1) break;
      await sleep(300);
    }
    if (!state || !state.bound || state.lastSyncedRevision !== 1) throw new Error('绑定后状态不符：' + JSON.stringify(state).slice(0, 200));
    // 确认会话文件已落盘（加密存储），且非明文令牌
    const sessionFile = path.join(tmp, 'user', 'sync', 'session.bin');
    const exists = fs.existsSync(sessionFile);
    const raw = exists ? fs.readFileSync(sessionFile, 'utf8') : '';
    const encCount = (raw.match(/"enc:/g) || []).length;
    console.log(`PACKAGED-LOGIN email=${email} bound=${state.bound} rev=${state.lastSyncedRevision} sessionFile=${exists} encEntries=${encCount} hasPlainAccessToken=${/accessToken|wbrt_/i.test(raw)}`);
    if (!exists || encCount < 1 || /accessToken|wbrt_/i.test(raw)) throw new Error('会话存储异常（应加密且不含明文令牌名）');
    console.log('SMOKE-PACKAGED-LOGIN: PASS');
  } catch (e) { console.error('SMOKE-PACKAGED-LOGIN: FAIL', e.message); process.exitCode = 1; }
  finally { await app.close().catch(() => {}); try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {} }
})();
