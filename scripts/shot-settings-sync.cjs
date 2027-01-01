const { _electron: electron } = require('playwright-core');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
(async () => {
  const rootDir = path.resolve(__dirname, '..');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'suishi-shot-'));
  const app = await electron.launch({ args: [rootDir, '--no-sandbox', '--disable-gpu'], cwd: rootDir, env: { ...process.env, SUISHIJIAN_USER_DATA: path.join(tmp, 'user'), SUISHIJIAN_DATA_DIR: path.join(tmp, 'data'), SUISHIJIAN_INTRO_AUTOPLAY: '0' }, timeout: 40000 });
  try {
    const page = await app.firstWindow({ timeout: 40000 });
    await page.waitForSelector('.welcome', { timeout: 40000 });
    await page.locator('.welcome-primary').click();
    await page.waitForSelector('.calendar-card .day-cell', { timeout: 40000 });
    await page.waitForTimeout(400);
    await page.evaluate(() => { const b = [...document.querySelectorAll('.top-actions .top-action')].find((x) => /藏册|设置|册页与/.test((x.getAttribute('title') || '') + (x.textContent || ''))); b.click(); });
    await page.waitForSelector('[data-testid="sync-section"]', { timeout: 15000 });
    await page.locator('[data-testid="sync-section"]').scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(rootDir, 'artifacts', 'desktop-2.2-settings-sync.png') });
    console.log('shot saved');
  } finally { await app.close().catch(() => {}); try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {} }
})();
