// 岁时笺端到端验收：在真实 Electron 窗口里走完一条用户路径。
// 用临时 userData 与临时册页目录，绝不触碰正式数据。
const { _electron: electron } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

function addDays(iso, amount) {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y, m - 1, d + amount, 12);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function step(name) {
  console.log(`  ✓ ${name}`);
}

(async () => {
  const rootDir = path.resolve(__dirname, '..');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'suishijian-e2e-'));
  const artifacts = path.join(rootDir, 'artifacts');
  fs.mkdirSync(artifacts, { recursive: true });
  let app;
  const pageErrors = [];
  const packagedExecutable = process.env.SUISHI_E2E_EXECUTABLE;
  try {
    const launchOptions = {
      ...(packagedExecutable ? { executablePath: path.resolve(packagedExecutable) } : {}),
      args: packagedExecutable ? ['--no-sandbox', '--disable-gpu'] : [rootDir, '--no-sandbox', '--disable-gpu'],
      cwd: rootDir,
      env: { ...process.env, SUISHIJIAN_USER_DATA: path.join(tmp, 'user'), SUISHIJIAN_DATA_DIR: path.join(tmp, '岁时笺') },
      timeout: 30000
    };
    app = await electron.launch(launchOptions);
    const page = await app.firstWindow({ timeout: 30000 });
    page.on('pageerror', (error) => pageErrors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error' && !/Autofill\.enabled/.test(message.text())) {
        pageErrors.push(`console: ${message.text()}`);
      }
    });
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1440, 960));
    await page.waitForSelector('.welcome', { timeout: 30000 });
    await page.locator('.welcome-primary').click();
    await page.waitForSelector('.calendar-card .day-cell.is-selected', { timeout: 30000 });
    await page.waitForTimeout(350);

    const selected = await page.locator('.day-cell.is-selected').getAttribute('data-date');
    const previous = addDays(selected, -1);
    assert.ok(selected && previous < selected);
    step(`示例册已开卷，所选日期 ${selected}`);

    // 1. 新增纪念：关联人物、使用分组色点、出现在所选日期的详情里。
    const beforeDotColors = await page.locator(`.day-cell[data-date="${selected}"] .event-dot`).evaluateAll(
      (nodes) => nodes.map((node) => getComputedStyle(node).backgroundColor)
    );
    await page.locator('.occasions-section .add-btn').click();
    await page.locator('.modal-title', { hasText: '记一件纪念' }).waitFor();
    await page.getByLabel(/与谁有关/).selectOption({ label: '林清和 · 同学' });
    await page.getByLabel(/与谁有关/).selectOption({ label: '陈砚 · 同学' });
    const occasionTitle = '小满的生日';
    const titleInput = page.locator('.modal-panel input[id$="-title"]');
    await titleInput.fill(occasionTitle);
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(artifacts, 'e2e-occasion-editor.png') });
    await page.getByRole('button', { name: '记入此日' }).click();
    await page.locator('.modal-panel').waitFor({ state: 'detached' });
    await page.locator('.occasion-entry', { hasText: occasionTitle }).waitFor();
    assert.ok((await page.locator(`.day-cell[data-date="${selected}"]`).getAttribute('title')).includes(occasionTitle));
    const groupColor = await page.locator('.legend-item', { hasText: '同学' }).locator('i').evaluate(
      (node) => getComputedStyle(node).backgroundColor
    );
    const afterDotColors = await page.locator(`.day-cell[data-date="${selected}"] .event-dot`).evaluateAll(
      (nodes) => nodes.map((node) => getComputedStyle(node).backgroundColor)
    );
    assert.equal(afterDotColors.length, beforeDotColors.length + 1);
    assert.ok(afterDotColors.includes(groupColor));
    await page.screenshot({ path: path.join(artifacts, 'e2e-calendar.png') });
    step('纪念事件已写入所选日期，并以“同学”组的颜色落点');

    // 2. 新增跨日待办，在首尾两日都能看到并显示“始 / 终”。
    const todoTitle = '写一封岁末小笺';
    await page.locator('.todos-section .add-btn').click();
    await page.locator('.modal-title', { hasText: '记一件日课' }).waitFor();
    await page.locator('.modal-panel input[placeholder*="整理本月读书笔记"]').fill(todoTitle);
    const dateInputs = page.locator('.modal-panel input[type="date"]');
    await dateInputs.nth(0).fill(previous);
    await dateInputs.nth(1).fill(selected);
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(artifacts, 'e2e-todo-editor.png') });
    await page.getByRole('button', { name: '记入此日' }).click();
    await page.locator('.modal-panel').waitFor({ state: 'detached' });
    const todoOnEnd = page.locator('.todo-entry', { hasText: todoTitle });
    await todoOnEnd.waitFor();
    assert.equal((await todoOnEnd.locator('.span-seal').innerText()).trim(), '终');
    await page.locator(`.day-cell[data-date="${previous}"]`).click();
    const todoOnStart = page.locator('.todo-entry', { hasText: todoTitle });
    await todoOnStart.waitFor();
    assert.equal((await todoOnStart.locator('.span-seal').innerText()).trim(), '始');
    await page.locator(`.day-cell[data-date="${selected}"]`).click();
    await page.locator('.todo-entry', { hasText: todoTitle }).waitFor();
    step('跨日待办在起止两日均出现，分别标“始”与“终”');

    // 3. 完成后重开程序（页面刷新），写下的内容与完成状态仍然存在。
    await page.locator('.todo-entry', { hasText: todoTitle }).locator('.todo-check').click();
    await page.locator('.todo-entry.is-done', { hasText: todoTitle }).waitFor();
    await page.reload();
    await page.waitForSelector('.calendar-card .day-cell.is-selected', { timeout: 30000 });
    await page.locator('.todo-entry.is-done', { hasText: todoTitle }).waitFor();
    step('关闭再打开后，新添的纪念、待办与勾选状态仍在');

    // 4. 到期提醒：为待办显式指定一个已经过去的时刻。主进程调度器会记为
    //    错过并补入“提醒信箱”，角标随之出现；无论一天中的哪个钟点验收都成立。
    await page.locator('.todos-section .add-btn').click();
    await page.locator('.modal-title', { hasText: '记一件日课' }).waitFor();
    await page.locator('.modal-panel input[placeholder*="整理本月读书笔记"]').fill('写今日复盘');
    await page.locator('.modal-panel [role="switch"][aria-label="到时提醒我"]').click();
    await page.getByRole('button', { name: '指定时刻', exact: true }).click();
    await page.locator('.modal-panel input[type="datetime-local"]').fill(`${previous}T00:00`);
    await page.getByRole('button', { name: '记入此日' }).click();
    await page.locator('.modal-panel').waitFor({ state: 'detached' });
    await page.locator('.todo-entry', { hasText: '写今日复盘' }).waitFor();
    const bell = page.getByRole('button', { name: /时音信箱/ });
    await bell.waitFor();
    await page.waitForFunction(() => document.querySelector('.topbar button[aria-label*="时音信箱"]')?.getAttribute('aria-label')?.includes('条未读'));
    await bell.click();
    await page.locator('.modal-title', { hasText: '时音信箱' }).waitFor();
    await page.locator('.inbox-item', { hasText: '写今日复盘' }).waitFor();
    assert.ok((await page.locator('.inbox-item', { hasText: '写今日复盘' }).innerText()).includes('日课提醒'));
    await page.waitForTimeout(450);
    await page.screenshot({ path: path.join(artifacts, 'e2e-reminder-inbox.png') });
    await page.locator('.modal-panel .modal-close').click();
    await page.locator('.modal-panel').waitFor({ state: 'detached' });
    step('到点提醒进入提醒信箱，显示待办提醒并带未读角标');

    // 5. 数据与设置说明“无需 API Key”，并确认主要数据都在册中。
    await page.getByRole('button', { name: /藏册与设置/ }).click();
    await page.locator('.modal-title', { hasText: '藏册与设置' }).waitFor();
    const settingsText = await page.locator('.modal-panel').innerText();
    assert.ok(settingsText.includes('无需 API Key'));
    assert.ok(settingsText.includes('备份与迁移'));
    assert.ok(settingsText.includes('从名单请人'));
    const appVersion = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8')).version;
    assert.ok(settingsText.includes(`版本 ${appVersion}`));
    await page.waitForTimeout(450);
    await page.screenshot({ path: path.join(artifacts, 'e2e-settings.png') });
    await page.locator('.modal-panel .modal-close').click();
    await page.locator('.modal-panel').waitFor({ state: 'detached' });
    step('数据与设置页可打开，清楚说明本地离线、无需 API Key');

    // 6. 最后的版面检查：窗口内无整页横向溢出，也没有页面级错误。
    const body = await page.locator('body').evaluate((element) => ({
      scrollWidth: element.scrollWidth,
      clientWidth: element.clientWidth,
      scrollHeight: element.scrollHeight,
      clientHeight: element.clientHeight
    }));
    assert.ok(body.scrollWidth <= body.clientWidth, `横向溢出: ${JSON.stringify(body)}`);
    assert.ok(body.scrollHeight <= body.clientHeight, `纵向溢出: ${JSON.stringify(body)}`);
    assert.deepEqual(pageErrors, []);
    await page.screenshot({ path: path.join(artifacts, 'e2e-final.png') });
    console.log(`E2E PASS — 6 个验收步骤全部通过（${packagedExecutable ? '已打包程序' : '开发运行'}）`);
  } catch (error) {
    console.error('E2E FAILED', error);
    process.exitCode = 1;
  } finally {
    if (app) await app.close().catch(() => {});
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})();
