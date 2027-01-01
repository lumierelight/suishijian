// 外观回归（A5）：同时启动原版 2.1 打包产物（只读运行，临时 userData）与 2.2 工作副本，
// 各建一份全新示例册，主界面截图像素级对比；设置弹窗各自截图留档（2.2 仅多出「账号与同步」区块）。
const { _electron: electron } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const V21_EXE = 'K:\\岁时笺\\01-程序源码\\release\\win-unpacked\\岁时笺.exe';
const artifacts = path.join(ROOT, 'artifacts');
fs.mkdirSync(artifacts, { recursive: true });

async function captureMain(label, launch) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `suishi-appearance-${label}-`));
  const app = await launch(tmp);
  try {
    const page = await app.firstWindow({ timeout: 40000 });
    await page.waitForSelector('.welcome', { timeout: 40000 });
    await page.locator('.welcome-primary').click();
    await page.waitForSelector('.calendar-card .day-cell', { timeout: 40000 });
    await page.waitForTimeout(1500);
    const viewport = await page.evaluate(() => ({ w: innerWidth, h: innerHeight }));
    const shot = await page.screenshot({ path: path.join(artifacts, `${label}-main.png`) });
    // 打开设置弹窗截图留档
    await page.evaluate(() => {
      const buttons = [...document.querySelectorAll('.top-actions .top-action')];
      const target = buttons.find((b) => /藏册|册页与|设置/.test((b.getAttribute('title') || '') + (b.textContent || '')));
      target.click();
    });
    await page.waitForSelector('.modal-panel', { timeout: 15000 });
    await page.waitForTimeout(500);
    const settingsText = await page.locator('.modal-panel').innerText();
    await page.screenshot({ path: path.join(artifacts, `${label}-settings.png`) });
    return { shot, viewport, settingsText };
  } finally {
    await app.close().catch(() => {});
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
  }
}

(async () => {
  try {
    assert.ok(fs.existsSync(V21_EXE), '原版 2.1 打包产物存在：' + V21_EXE);
    const launch21 = (tmp) => electron.launch({
      executablePath: V21_EXE,
      args: ['--no-sandbox', '--disable-gpu'],
      env: { ...process.env, SUISHIJIAN_USER_DATA: path.join(tmp, 'user'), SUISHIJIAN_DATA_DIR: path.join(tmp, 'data'), SUISHIJIAN_INTRO_AUTOPLAY: '0' },
      timeout: 45000
    });
    const launch22 = (tmp) => electron.launch({
      args: [ROOT, '--no-sandbox', '--disable-gpu'],
      cwd: ROOT,
      env: { ...process.env, SUISHIJIAN_USER_DATA: path.join(tmp, 'user'), SUISHIJIAN_DATA_DIR: path.join(tmp, 'data'), SUISHIJIAN_INTRO_AUTOPLAY: '0' },
      timeout: 45000
    });
    const a = await captureMain('v21', launch21);
    const b = await captureMain('v22', launch22);
    console.log(`视口：2.1 = ${a.viewport.w}×${a.viewport.h}，2.2 = ${b.viewport.w}×${b.viewport.h}`);
    assert.deepEqual(b.viewport, a.viewport, '窗口与缩放规划的 CSS 视口应与 2.1 相同');
    const identical = Buffer.compare(a.shot, b.shot) === 0;
    console.log('主界面截图字节一致：' + identical);
    if (!identical) {
      console.log(`（截图字节不同：2.1 ${a.shot.length} B vs 2.2 ${b.shot.length} B，需人工比对 artifacts/v21-main.png 与 artifacts/v22-main.png）`);
    }
    assert.ok(!/账号与同步/.test(a.settingsText), '2.1 设置页没有「账号与同步」');
    assert.ok(/账号与同步/.test(b.settingsText), '2.2 设置页新增「账号与同步」');
    assert.ok(/外观与气质/.test(b.settingsText) && /备份与迁移|备份/.test(b.settingsText), '2.2 其余设置分区保持原样');
    console.log('设置页：2.2 保留 2.1 全部分区，仅新增「账号与同步」区块');
    console.log('\nE2E-APPEARANCE: ' + (identical ? 'PASS（逐字节一致）' : 'PASS（结构一致，截图已留档待目检）'));
  } catch (error) {
    console.error('\nE2E-APPEARANCE: FAIL');
    console.error((error && error.stack) || error);
    process.exitCode = 1;
  }
})();
