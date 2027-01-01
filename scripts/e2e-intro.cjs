// 岁时笺 · 「说明」纸页与首次使用自动播放 e2e。
// 仅使用临时 userData / 临时册页；SUISHI_INTRO_AUTOPLAY=1 让临时环境也能走首启自动弹出路径。
const { _electron: electron } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

function step(name) { console.log(`  ✓ ${name}`); }
function watch(page, errors) {
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' && !/Autofill\.enabled/.test(message.text())) errors.push('console: ' + message.text());
  });
}
async function launchApp(rootDir, userData, dataDir) {
  const app = await electron.launch({
    args: [rootDir, '--no-sandbox', '--disable-gpu'],
    cwd: rootDir,
    env: { ...process.env, SUISHIJIAN_USER_DATA: userData, SUISHIJIAN_DATA_DIR: dataDir, SUISHI_INTRO_AUTOPLAY: '1' },
    timeout: 30000
  });
  const page = await app.firstWindow({ timeout: 30000 });
  return { app, page };
}

(async () => {
  const rootDir = path.resolve(__dirname, '..');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'suishijian-e2e-intro-'));
  const artifacts = path.join(rootDir, 'artifacts');
  fs.mkdirSync(artifacts, { recursive: true });
  const errors = [];
  let app = null;
  try {
    // A. 新用户首次使用：说明纸页自动弹出，自动播放拼接成片。
    let launched = await launchApp(rootDir, path.join(tmp, 'userA'), path.join(tmp, '岁时笺A'));
    app = launched.app; let page = launched.page; watch(page, errors);
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1440, 960));
    await page.waitForSelector('[data-testid="intro-sheet"]', { timeout: 30000 });
    await page.waitForTimeout(300);
    assert.equal(await page.locator('.welcome').count(), 1, '首启时欢迎页仍应在说明纸页后面');
    assert.equal(await page.locator('.intro-film-tab').count(), 0, '影片区不应有切换标签');
    assert.equal(await page.locator('.intro-film-tabs').count(), 0, '影片区不应有标签栏');
    assert.equal(await page.locator('[data-testid="intro-video"]').count(), 1, '只应有一个成片播放器');
    const sheetText = await page.locator('[data-testid="intro-sheet"]').innerText();
    for (const needle of ['写在前面', '德性系统：一件很私人的事', '代码将会开源', '写在最后', '3139887055@qq.com']) assert.ok(sheetText.includes(needle), '说明纸页缺少：' + needle);
    assert.ok(sheetText.includes('作者：lumière'), '说明纸页缺少作者署名 lumière');
    assert.ok(sheetText.includes('我突发奇想') && sheetText.includes('我会继续用它'), '正文应保留第一人称「我」');
    await page.waitForFunction(() => { const v = document.querySelector('[data-testid="intro-video"]'); return !!v && v.readyState >= 2 && Number.isFinite(v.duration) && v.duration > 5; }, null, { timeout: 30000 });
    await page.waitForFunction(() => { const v = document.querySelector('[data-testid="intro-video"]'); return !!v && !v.paused && v.currentTime > 0.4; }, null, { timeout: 20000 });
    const info = await page.evaluate(() => { const v = document.querySelector('[data-testid="intro-video"]'); return { src: v.currentSrc || v.src, duration: v.duration, currentTime: v.currentTime, paused: v.paused }; });
    assert.ok(/combined-film\.mp4/.test(info.src), '首播应为拼接成片：' + info.src);
    assert.ok(info.duration > 55 && info.duration < 65, '拼接成片应约 60 秒，实际 ' + info.duration);
    await page.screenshot({ path: path.join(artifacts, 'intro-sheet-first-run.png') });
    step('新用户首次启动：说明纸页自动弹出（欢迎页在后），默认播放拼接成片且自动开始（' + info.currentTime.toFixed(2) + 's / ' + info.duration.toFixed(2) + 's）');
    await page.locator('.intro-modal .modal-close').click();
    await page.waitForSelector('[data-testid="intro-sheet"]', { state: 'detached' });
    step('关闭说明纸页后回到欢迎页');
    await app.close(); app = null;

    // B. 同一用户再次启动：不再自动弹出；可开卷并手动从设置翻开说明。
    launched = await launchApp(rootDir, path.join(tmp, 'userA'), path.join(tmp, '岁时笺A'));
    app = launched.app; page = launched.page; watch(page, errors);
    await page.waitForSelector('.welcome', { timeout: 30000 });
    await page.waitForTimeout(1600);
    assert.equal(await page.locator('[data-testid="intro-sheet"]').count(), 0, '再次启动不应自动弹出说明');
    step('同一用户再次启动：说明不再自动弹出（introSeen 已记住）');
    await page.locator('.welcome-primary').click();
    await page.waitForSelector('.calendar-card .day-cell.is-selected', { timeout: 30000 });
    await page.waitForTimeout(450);
    await page.locator('button.top-action[title="藏册与设置"]').click();
    await page.locator('[data-testid="intro-entry"]').waitFor({ state: 'attached', timeout: 8000 });
    await page.locator('[data-testid="intro-entry"]').scrollIntoViewIfNeeded();
    assert.ok((await page.locator('[data-testid="intro-entry"]').innerText()).includes('说明'));
    assert.equal(await page.locator('[data-testid="ai-handoff"]').count(), 1, '设置里仍应有 AI 交接');
    await page.locator('[data-testid="open-intro"]').click();
    await page.locator('[data-testid="intro-sheet"]').waitFor({ state: 'attached', timeout: 8000 });
    await page.waitForFunction(() => { const v = document.querySelector('[data-testid="intro-video"]'); return !!v && v.readyState >= 1 && Number.isFinite(v.duration) && v.duration > 5; }, null, { timeout: 20000 });
    assert.equal(await page.locator('.intro-film-tab').count(), 0, '影片区不应有切换标签');
    assert.equal(await page.locator('[data-testid="intro-video"]').count(), 1, '只应有一个成片播放器');
    await page.waitForFunction(() => { const v = document.querySelector('[data-testid="intro-video"]'); return !!v && /combined-film\.mp4/.test(v.currentSrc || v.src) && v.readyState >= 1 && v.duration > 5; }, null, { timeout: 20000 });
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(artifacts, 'intro-sheet.png') });
    await page.locator('.intro-modal .modal-close').click();
    await page.waitForSelector('[data-testid="intro-sheet"]', { state: 'detached' });
    assert.ok((await page.locator('[data-testid="ai-handoff"]').count()) >= 1, '关闭说明后仍应回到设置');
    step('从「设置 → 说明」翻开纸页：介绍全文 + 唯一成片（拼接成片，无切换标签），截图 artifacts/intro-sheet.png；关闭后回到设置');
    await page.locator('.modal-panel .modal-close').first().click();
    await app.close(); app = null;

    // C. 老用户：已有 settings.json 但没有 introSeen 字段 → 不自动弹出。
    const oldUser = path.join(tmp, 'userOld');
    fs.mkdirSync(oldUser, { recursive: true });
    fs.writeFileSync(path.join(oldUser, 'settings.json'), JSON.stringify({ theme: 'chinese' }), 'utf8');
    launched = await launchApp(rootDir, oldUser, path.join(tmp, '岁时笺C'));
    app = launched.app; page = launched.page; watch(page, errors);
    await page.waitForSelector('.welcome', { timeout: 30000 });
    await page.waitForTimeout(1600);
    assert.equal(await page.locator('[data-testid="intro-sheet"]').count(), 0, '旧用户（无 introSeen 字段）不应自动弹出说明');
    step('已有使用记录（旧 settings.json 无 introSeen）的用户不会自动弹出说明');
  } finally {
    assert.deepEqual(errors, [], '不应出现页面错误：' + errors.join(' | '));
    if (app) await app.close().catch(() => undefined);
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
  }
  console.log('E2E_INTRO_OK');
})().catch((error) => { console.error('E2E_INTRO_FAILED'); console.error(error); process.exitCode = 1; });
