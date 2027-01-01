const { _electron: electron } = require('playwright-core');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
(async () => {
  const rootDir = path.resolve(__dirname, '..');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'suishi-diag-'));
  const args = process.argv.slice(2);
  const app = await electron.launch({ args: [rootDir, ...args], cwd: rootDir, env: { ...process.env, SUISHIJIAN_USER_DATA: path.join(tmp, 'user'), SUISHIJIAN_DATA_DIR: path.join(tmp, 'data'), SUISHIJIAN_INTRO_AUTOPLAY: '0' }, timeout: 40000 });
  app.process().stderr.on('data', (d) => console.log('[stderr]', String(d).trim().slice(0, 400)));
  app.on('window', (w) => { console.log('window created'); });
  try {
    const page = await app.firstWindow({ timeout: 30000 });
    page.on('crash', () => console.log('PAGE CRASH EVENT'));
    page.on('console', (m) => console.log('[console]', m.type(), m.text().slice(0, 300)));
    page.on('pageerror', (e) => console.log('[pageerror]', e.message.slice(0, 300)));
    await page.waitForTimeout(4000);
    console.log('URL:', page.url());
    console.log('TITLE:', await page.title().catch((e) => 'ERR ' + e.message));
    console.log('BODY:', (await page.evaluate(() => document.body.innerText.slice(0, 200)).catch((e) => 'ERR ' + e.message)));
    await page.screenshot({ path: path.join(rootDir, 'artifacts', 'diag.png') }).catch((e) => console.log('shot err', e.message));
  } catch (e) { console.log('WAIT ERR', e.message.slice(0, 500)); }
  await app.close().catch(() => {});
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
})();
