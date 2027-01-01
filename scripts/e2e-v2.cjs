// 岁时笺 v2 端到端验收：主题与心语、日记图文、人物近况与关系小笺、桌面小表盘。
// 与 e2e.cjs 一样，临时 userData 与临时册页，绝不触碰正式数据。
const { _electron: electron } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

function step(name) {
  console.log(`  ✓ ${name}`);
}

async function clearToasts(page) {
  for (let guard = 0; guard < 20 && await page.locator('.toast-stack .toast button').count(); guard += 1) {
    await page.locator('.toast-stack .toast button').first().click();
    await page.waitForTimeout(80);
  }
}

(async () => {
  const rootDir = path.resolve(__dirname, '..');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'suishijian-e2e-v2-'));
  const artifacts = path.join(rootDir, 'artifacts');
  fs.mkdirSync(artifacts, { recursive: true });
  let app;
  const pageErrors = [];
  const packagedExecutable = process.env.SUISHI_E2E_EXECUTABLE;
  try {
    app = await electron.launch({
      ...(packagedExecutable ? { executablePath: path.resolve(packagedExecutable) } : {}),
      args: packagedExecutable ? ['--no-sandbox', '--disable-gpu'] : [rootDir, '--no-sandbox', '--disable-gpu'],
      cwd: rootDir,
      env: { ...process.env, SUISHIJIAN_USER_DATA: path.join(tmp, 'user'), SUISHIJIAN_DATA_DIR: path.join(tmp, '岁时笺') },
      timeout: 30000
    });
    const page = await app.firstWindow({ timeout: 30000 });
    page.on('pageerror', (error) => pageErrors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error' && !/Autofill\.enabled/.test(message.text())) pageErrors.push(`console: ${message.text()}`);
    });
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1440, 960));
    await page.waitForSelector('.welcome', { timeout: 30000 });
    await page.locator('.welcome-primary').click();
    await page.waitForSelector('.calendar-card .day-cell.is-selected', { timeout: 30000 });
    await page.waitForTimeout(350);
    const selected = await page.locator('.day-cell.is-selected').getAttribute('data-date');

    // 1. 主题切换：竹窗切换到爱琴海，底色、装饰与可读的中文题签、日签随之变化，并可换句、收藏。
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'chinese');
    const cnQuote = (await page.locator('.quote-copy').innerText()).trim();
    assert.ok(cnQuote.length > 0);
    await page.locator('.theme-action').click();
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'greek');
    await page.waitForTimeout(450);
    assert.equal(await page.locator('.quote-translation').count(), 1);
    const greekQuote = (await page.locator('.quote-copy').innerText()).trim();
    assert.notEqual(greekQuote, cnQuote);
    await page.locator('.quote-cycle').click();
    await page.waitForFunction((previous) => (document.querySelector('.quote-copy')?.textContent ?? '').trim() !== previous, greekQuote);
    const cycledQuote = (await page.locator('.quote-copy').innerText()).trim();
    assert.notEqual(cycledQuote, greekQuote);
    await page.locator('.quote-like').click();
    await page.waitForFunction(() => document.querySelector('.quote-like')?.classList.contains('is-liked'));
    await page.waitForTimeout(350);
    await clearToasts(page);
    await page.screenshot({ path: path.join(artifacts, 'e2e-v2-greek-theme.png') });
step('主题可切换为爱琴海；日签保留希腊原句并配可读中文，语录可换一句并收藏');

    // 2. 先记一件同时关联两位朋友、落在所选日期的纪念，供人物页关系小笺使用。
    await page.locator('.occasions-section .add-btn').click();
    await page.locator('.modal-title', { hasText: /添一件纪念|记一件所记之事/ }).waitFor();
    await page.getByLabel(/与谁有关|与谁同行/).selectOption({ label: '林清和 · 同学' });
    await page.getByLabel(/与谁有关|与谁同行/).selectOption({ label: '陈砚 · 同学' });
    await page.locator('.modal-panel input[id$="-title"]').fill('与清和、陈砚共读的一夜');
    await page.getByLabel('事件时刻（可选）').fill('08:15');
    await page.getByLabel('那日的').fill('08:15');
    await page.locator('.modal-panel select[id$="-sound"]').selectOption('lyre');
    await page.getByRole('button', { name: /收入此册|记入此日/ }).click();
    await page.locator('.modal-panel').waitFor({ state: 'detached' });
    await page.locator(`.day-cell[data-date="${selected}"]`).waitFor();
    assert.ok((await page.locator(`.day-cell[data-date="${selected}"]`).getAttribute('title')).includes('与清和、陈砚共读的一夜'));
    const occasionReminder = await page.locator('.occasion-entry', { hasText: '与清和、陈砚共读的一夜' }).locator('.entry-reminder').innerText();
    assert.ok(occasionReminder.includes('08:15') && occasionReminder.includes('里拉琴'));
    assert.ok((await page.locator('.occasion-entry', { hasText: '与清和、陈砚共读的一夜' }).locator('.occasion-time').innerText()).includes('08:15'));
    step('纪念可同时关联林清和、陈砚两人，并落到所选日期');

    // 3. 日记：从主界面进入独立日记册，写标题与正文，夹入一张图片、题注，保存后重开仍在。
    await page.locator('.diary-action').click();
    await page.locator('.diary-board').waitFor();
    await page.locator('.diary-title').fill('雨夜读柏拉图');
    await page.locator('.diary-editor').fill('夜里下雨，窗外的灯影落在书页上。读到《会饮》，忽然觉得爱是把有限的人引向完整。');
    const pngBase64 = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 160;
      canvas.height = 100;
      const context = canvas.getContext('2d');
      const gradient = context.createLinearGradient(0, 0, 160, 100);
      gradient.addColorStop(0, '#284c58');
      gradient.addColorStop(1, '#b8a88a');
      context.fillStyle = gradient;
      context.fillRect(0, 0, 160, 100);
      context.fillStyle = '#f4ead6';
      context.fillRect(74, 30, 12, 40);
      context.beginPath();
      context.arc(80, 30, 22, 0, Math.PI * 2);
      context.fill();
      return canvas.toDataURL('image/png').split(',')[1];
    });
    await page.locator('.diary-writing input[type="file"]').setInputFiles({ name: '疏窗夜雨.png', mimeType: 'image/png', buffer: Buffer.from(pngBase64, 'base64') });
    await page.locator('.diary-photo img').waitFor({ timeout: 15000 });
    await page.locator('.diary-photo input[aria-label="照片题注"], .diary-photo input[aria-label="影像题辞"]').fill('夜雨疏窗');
    await page.locator('.diary-save').click();
    await page.waitForFunction(() => /已收好|已留存/.test(document.querySelector('.diary-status')?.textContent ?? ''));
    const statusText = await page.locator('.diary-status').innerText();
    assert.ok(statusText.includes('1 张'));
    await page.waitForTimeout(350);
    await clearToasts(page);
    await page.screenshot({ path: path.join(artifacts, 'e2e-v2-diary.png') });
    await page.locator('.diary-close').click();
    await page.locator('.diary-board').waitFor({ state: 'detached' });
    await page.locator(`.day-cell[data-date="${selected}"] .diary-mark`).waitFor();
    step('日记可写标题正文并夹入图片与题注；保存后当天日历出现日记印记');

    await page.reload();
    await page.waitForSelector('.calendar-card .day-cell.is-selected', { timeout: 30000 });
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'greek');
    assert.equal(await page.locator('.quote-like').evaluate((node) => node.classList.contains('is-liked')), true);
    await page.locator(`.day-cell.has-diary[data-date="${selected}"] .diary-mark`).waitFor();
    await page.locator(`.day-cell[data-date="${selected}"]`).click();
    await page.locator(`.day-cell.is-selected[data-date="${selected}"]`).waitFor();
    await page.locator('.diary-action').click();
    await page.locator('.diary-board').waitFor();
    await page.waitForFunction(() => document.querySelector('.diary-title')?.value === '雨夜读柏拉图');
    assert.ok((await page.locator('.diary-editor').innerText()).includes('读到《会饮》'));
    await page.locator('.diary-photo img').waitFor();
    assert.equal(await page.locator('.diary-photo input[aria-label="照片题注"], .diary-photo input[aria-label="影像题辞"]').inputValue(), '夜雨疏窗');
    await page.locator('.diary-close').click();
    await page.locator('.diary-board').waitFor({ state: 'detached' });
    step('重开程序后主题偏好、收藏心语与日记图文仍完整保留');

    // 4. 人物与分组：自定义特别关心的名称和图标，标记林清和；补写近况，在人物页看相关纪念与关系图。
    await page.getByRole('button', { name: /友爱与人物|人物与分组|人物与友爱/ }).click();
    await page.locator('.modal-title', { hasText: /友爱与人物|人物与分组|人物与友爱/ }).waitFor();
    await page.locator('.care-custom input').fill('惦念');
    await page.locator('.care-custom input').press('Tab');
    await page.locator('[aria-label="选择图标：lamp"]').click();
    await page.getByRole('button', { name: '定下', exact: true }).click();
    await page.getByRole('button', { name: '设为惦念：林清和' }).waitFor();
    await page.getByRole('button', { name: '设为惦念：林清和' }).click();
    await page.locator('.person-card.is-cared', { hasText: '林清和' }).waitFor();
    await page.getByRole('button', { name: '编辑人物：林清和' }).click();
    await page.locator('.modal-title', { hasText: /修订人物小传|修订这位同行者/ }).waitFor();
    const editModal = page.locator('.modal-panel').last();
    await editModal.locator('input[id$="-status"]').fill('在苏州写一组关于雨的诗');
    await editModal.locator('input[id$="-occupation"]').fill('编辑');
    await page.getByRole('button', { name: '保存修订' }).click();
    await page.locator('.modal-title', { hasText: /修订人物小传|修订这位同行者/ }).waitFor({ state: 'detached' });
    await page.locator('.person-card', { hasText: '林清和' }).getByText('在苏州写一组关于雨的诗').waitFor();
    await page.locator('.person-card', { hasText: '林清和' }).locator('.person-live').click();
    await page.locator('.person-detail').waitFor();
    const detail = page.locator('.person-detail');
    assert.ok((await detail.locator('h3').innerText()).includes('林清和'));
    assert.ok((await detail.innerText()).includes('在苏州写一组关于雨的诗'));
    assert.ok((await detail.locator('.person-moment-list:not(.common-moment-list)').innerText()).includes('林清和的生日'));
    assert.ok((await detail.locator('.common-moment-list').innerText()).includes('与清和、陈砚共读的一夜'));
    await detail.locator('.relationship-graph').waitFor();
    const graphLabels = await detail.locator('.relationship-graph').textContent();
    assert.ok(graphLabels.includes('林清和') && graphLabels.includes('陈砚'));
    await page.waitForTimeout(400);
    await clearToasts(page);
    await page.screenshot({ path: path.join(artifacts, 'e2e-v2-people.png') });
    await detail.locator('.relationship-graph').scrollIntoViewIfNeeded();
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(artifacts, 'e2e-v2-relation-graph.png') });
    await page.getByRole('button', { name: /收起人物页|收起同行者页/ }).click();
    await page.waitForTimeout(200);
    await page.locator('.modal-panel .modal-close').click();
    await page.locator('.modal-panel').waitFor({ state: 'detached' });
    await page.locator(`.day-cell[data-date="${selected}"] .care-mark`).waitFor();
    assert.ok((await page.locator(`.day-cell[data-date="${selected}"]`).getAttribute('class')).includes('is-cared'));
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(artifacts, 'e2e-v2-care.png') });
    step('特别关心可自定义名称与图标；人物近况、相关纪念和两人关系小笺完整，日期方框被关心色标亮');

    // 5. 从设置开启桌面悬浮小表盘，确认新窗口真的出现、能翻月和收起。
    await page.getByRole('button', { name: /册页与设置|数据与设置|藏册与设置/ }).click();
    await page.locator('.modal-title', { hasText: /册页与设置|数据与设置|藏册与设置/ }).waitFor();
    const widgetSwitch = page.locator('.modal-panel [role="switch"][aria-label="在桌面悬浮小表盘"]');
    await widgetSwitch.waitFor();
    if (await widgetSwitch.getAttribute('aria-checked') === 'true') {
      const existingWidget = app.windows().find((candidate) => candidate.url().includes('widget.html'));
      assert.ok(existingWidget, '桌面小表盘默认开启时应有独立窗口');
      const existingClosed = existingWidget.waitForEvent('close', { timeout: 10000 });
      await existingWidget.locator('.widget-window-actions button').last().click();
      await existingClosed;
      await page.waitForFunction(() => document.querySelector('.modal-panel [role="switch"][aria-label="在桌面悬浮小表盘"]')?.getAttribute('aria-checked') === 'false');
    }
    assert.equal(await widgetSwitch.getAttribute('aria-checked'), 'false');
    const widgetPromise = app.waitForEvent('window', { timeout: 15000 });
    await widgetSwitch.click();
    const widget = await widgetPromise;
    await widget.waitForLoadState('domcontentloaded');
    await widget.waitForSelector('.widget-shell .widget-day', { timeout: 15000 });
    widget.on('pageerror', (error) => pageErrors.push(`widget: ${error.message}`));
    assert.ok((await widget.locator('.widget-shell').innerText()).includes('岁时笺'));
    assert.ok((await widget.locator('.widget-day').count()) >= 28);
    await widget.waitForTimeout(450);
    await widget.screenshot({ path: path.join(artifacts, 'e2e-v2-widget.png') });
    const monthLabel = (await widget.locator('.widget-month-bar').innerText()).trim();
    await widget.locator('[aria-label="下个月"], [aria-label="下一月"]').click();
    await widget.waitForFunction((previous) => (document.querySelector('.widget-month-bar')?.textContent ?? '').trim() !== previous, monthLabel);
    await widget.locator('[aria-label="上个月"], [aria-label="上一月"]').click();
    const closeWidget = widget.waitForEvent('close', { timeout: 10000 });
    await widget.locator('.widget-window-actions button').last().click();
    await closeWidget;
    await page.waitForFunction(() => document.querySelector('.modal-panel [role="switch"][aria-label="在桌面悬浮小表盘"]')?.getAttribute('aria-checked') === 'false');
    const defaultSound = page.locator('#default-reminder-sound');
    await defaultSound.scrollIntoViewIfNeeded();
    await defaultSound.selectOption('lyre');
    await page.waitForFunction(() => document.querySelector('#default-reminder-sound')?.value === 'lyre');
    assert.equal(await page.locator('#reminder-volume').inputValue(), '0.65');
    await page.getByRole('button', { name: '试听', exact: true }).click();
    await page.waitForTimeout(350);
    await clearToasts(page);
    await page.screenshot({ path: path.join(artifacts, 'e2e-v2-sound-settings.png') });
    await page.locator('.modal-panel .modal-close').click();
    await page.locator('.modal-panel').waitFor({ state: 'detached' });
    step('桌面悬浮小表盘可开启、可翻月、可收起；开关状态同步回来');
    step('纪念提醒可改时刻与提示音，并在卡片中回显；默认音、音量与试听可用');

    // 6. 主界面检查：无横向溢出，无页面错误。
    const body = await page.locator('body').evaluate((element) => ({ scrollWidth: element.scrollWidth, clientWidth: element.clientWidth, scrollHeight: element.scrollHeight, clientHeight: element.clientHeight }));
    assert.ok(body.scrollWidth <= body.clientWidth, `横向溢出: ${JSON.stringify(body)}`);
    assert.ok(body.scrollHeight <= body.clientHeight, `纵向溢出: ${JSON.stringify(body)}`);
    assert.deepEqual(pageErrors, []);
    await page.screenshot({ path: path.join(artifacts, 'e2e-v2-final.png') });
    console.log('E2E V2 PASS — 7 组更新验收全部通过');
  } catch (error) {
    console.error('E2E V2 FAILED', error);
    process.exitCode = 1;
  } finally {
    if (app) await app.close().catch(() => {});
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})();
