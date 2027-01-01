// 打包产物冒烟：用临时 userData 启动 release/win-unpacked 的 2.2 程序，确认版本号、界面与「账号与同步」入口就位。
const { _electron: electron } = require('playwright-core');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
(async () => {
  const rootDir = path.resolve(__dirname, '..');
  const exe = path.join(rootDir, 'release', 'win-unpacked', '岁时笺.exe');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'suishi-smoke-packaged-'));
  const app = await electron.launch({ executablePath: exe, args: ['--no-sandbox', '--disable-gpu'], env: { ...process.env, SUISHIJIAN_USER_DATA: path.join(tmp, 'user'), SUISHIJIAN_DATA_DIR: path.join(tmp, 'data'), SUISHIJIAN_INTRO_AUTOPLAY: '0' }, timeout: 45000 });
  try {
    const page = await app.firstWindow({ timeout: 40000 });
    await page.waitForSelector('.welcome', { timeout: 40000 });
    await page.locator('.welcome-primary').click();
    await page.waitForSelector('.calendar-card .day-cell', { timeout: 40000 });
    const version = await page.evaluate(async () => (await window.suishi.bootstrap()).appVersion);
    await page.evaluate(() => { const b = [...document.querySelectorAll('.top-actions .top-action')].find((x) => /藏册|设置|册页与/.test((x.getAttribute('title') || '') + (x.textContent || ''))); b.click(); });
    await page.waitForSelector('[data-testid="sync-section"]', { timeout: 15000 });
    const title = await page.locator('.modal-title').first().textContent();
    console.log('PACKAGED appVersion=' + version + '；设置弹窗：' + title.trim() + '；账号与同步区块：' + (await page.locator('[data-testid="sync-section"]').count()));
    if (version !== '2.3.0') throw new Error('版本应为 2.3.0');
    console.log('SMOKE-PACKAGED: PASS');
  } catch (e) { console.error('SMOKE-PACKAGED: FAIL', e.message); process.exitCode = 1; }
  finally { await app.close().catch(() => {}); try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {} }
})();
