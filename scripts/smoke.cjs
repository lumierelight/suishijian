const { _electron: electron } = require('playwright-core');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

(async () => {
  const rootDir = path.resolve(__dirname, '..');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'suishijian-smoke-'));
  const artifacts = path.join(rootDir, 'artifacts');
  fs.mkdirSync(artifacts, { recursive: true });
  let app;
  try {
    app = await electron.launch({
      args: [rootDir],
      cwd: rootDir,
      env: { ...process.env, SUISHIJIAN_USER_DATA: path.join(tmp, 'user'), SUISHIJIAN_DATA_DIR: path.join(tmp, '岁时笺') },
      timeout: 30000
    });
    const page = await app.firstWindow({ timeout: 30000 });
    page.on('pageerror', (err) => console.error('PAGEERROR', err.message));
    page.on('console', (msg) => { if (msg.type() === 'error') console.error('CONSOLE', msg.text()); });
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1440, 960));
    await page.waitForSelector('.welcome', { timeout: 30000 });
    await page.screenshot({ path: path.join(artifacts, 'welcome.png') });
    await page.locator('.welcome-primary').click();
    await page.waitForSelector('.calendar-card .day-cell', { timeout: 30000 });
    await page.waitForTimeout(500);
    console.log('TITLE', await page.title());
    console.log('CELLS', await page.locator('.calendar-grid .day-cell').count());
    console.log('DOTS', await page.locator('.event-dot').count());
    console.log('TODOS', await page.locator('.todo-entry').count());
    console.log('OCCASIONS', await page.locator('.occasion-entry').count());
    console.log('SELECTED', await page.locator('.day-cell.is-selected').getAttribute('data-date'));
    console.log('BODY', await page.locator('body').evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth, sh: el.scrollHeight, ch: el.clientHeight })));
    await page.screenshot({ path: path.join(artifacts, 'main.png') });
  } catch (err) {
    console.error('SMOKE_FAILED', err);
    process.exitCode = 1;
  } finally {
    if (app) await app.close().catch(() => {});
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})();
