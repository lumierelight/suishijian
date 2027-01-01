// 岁时笺 v1.2 端到端验收：多分组/主归属、生卒年、人物页直接添纪念与待办、日记回日历与总览。
const { _electron: electron } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

function step(name) {
  console.log(`  ✓ ${name}`);
}

function localIso(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

async function clearToasts(page) {
  for (let guard = 0; guard < 20; guard += 1) {
    const clicked = await page.evaluate(() => {
      const button = document.querySelector('.toast-stack .toast button');
      if (!(button instanceof HTMLElement)) return false;
      button.click();
      return true;
    });
    if (!clicked) break;
    await page.waitForTimeout(40);
  }
}

async function waitClosed(page, title) {
  await page.locator('.modal-title', { hasText: title }).waitFor({ state: 'detached', timeout: 10000 });
}

(async () => {
  const rootDir = path.resolve(__dirname, '..');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'suishijian-e2e-v12-'));
  const artifacts = path.join(rootDir, 'artifacts');
  fs.mkdirSync(artifacts, { recursive: true });
  const packagedExecutable = process.env.SUISHI_E2E_EXECUTABLE;
  let app;
  const pageErrors = [];
  const launchedToday = localIso(new Date());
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
    const today = await page.locator('.day-cell.is-selected').getAttribute('data-date');
    // 「当天」按启动时的系统日期算；若恰好跨过午夜，也接受新的系统当天。
    assert.ok(today && (today === launchedToday || today === localIso(new Date())), `示例册应以系统当天为起始日（实际 ${today}，启动时 ${launchedToday}）`);

    // 1. 多分组、主要分组与名册计数；主归属决定月历圆点与分组名册。
    await page.getByRole('button', { name: /人物与友爱/ }).click();
    await page.locator('.modal-title', { hasText: '人物与友爱' }).waitFor();
    await page.getByRole('button', { name: '编辑人物：林清和' }).click();
    let editor = page.locator('.modal-panel').last();
    await editor.locator('.modal-title', { hasText: '修订人物小传' }).waitFor();
    // 示例册里的林清和起初主要归同学、同时兼属故友；这里不改归属，只把主分组改为故友。
    await editor.locator('.group-check[aria-pressed="true"]', { hasText: '故友' }).waitFor();
    await editor.locator('select[id$="-primary"]').selectOption({ label: '故友' });
    await editor.getByLabel('出生日期', { exact: true }).fill('1990-04-12');
    assert.equal(await editor.locator('input[id$="-name"]').inputValue(), '林清和');
    assert.equal(await editor.getByLabel('出生日期', { exact: true }).inputValue(), '1990-04-12');
    await editor.getByRole('button', { name: '保存修订', exact: true }).click();
    await waitClosed(page, '修订人物小传');
    await clearToasts(page);
    await page.locator('.group-item', { hasText: '故友' }).locator('.group-row').click();
    assert.equal((await page.locator('.group-item', { hasText: '故友' }).locator('.group-count').innerText()).trim(), '3');
    assert.equal(await page.locator('.person-card', { hasText: '林清和' }).count(), 1);
    assert.match(await page.locator('.person-card', { hasText: '林清和' }).innerText(), /故友/);
    await page.locator('.group-item', { hasText: '同学' }).locator('.group-row').click();
    assert.equal(await page.locator('.person-card', { hasText: '林清和' }).count(), 0, '主要分组改为故友后，不应再被算在同学名下');
    assert.equal((await page.locator('.group-item', { hasText: '同学' }).locator('.group-count').innerText()).trim(), '2');
    await page.locator('.group-item', { hasText: '故友' }).locator('.group-row').click();
    await page.locator('.person-card', { hasText: '林清和' }).locator('.person-name-line h4').click();
    let detail = page.locator('.person-detail');
    await detail.waitFor();
    let detailText = await detail.innerText();
    assert.match(detailText, /生于 1990 年 4 月 12 日/);
    assert.match(detailText, /约 \d+ 岁/);
    assert.match(detailText, /兼属 同学/);
    step('人物可同时属于多组，主要分组独立保存；年龄出生年与分组名册随主要归属更新');

    // 2. 生卒年与已故者的享年；新人物保存后直接进入人物页。
    await clearToasts(page);
    await page.getByRole('button', { name: '添一位人物', exact: true }).click();
    editor = page.locator('.modal-panel').last();
    await editor.locator('.modal-title', { hasText: '添一位人物' }).waitFor();
    await editor.locator('input[id$="-name"]').fill('乔松');
    if ((await editor.locator('.group-check', { hasText: '故友' }).getAttribute('aria-pressed')) !== 'true') {
      await editor.locator('.group-check', { hasText: '故友' }).click();
    }
    await editor.locator('.group-check[aria-pressed="true"]', { hasText: '故友' }).waitFor();
    await editor.locator('select[id$="-primary"]').selectOption({ label: '故友' });
    await editor.getByLabel('出生日期', { exact: true }).fill('1940-06-15');
    await editor.getByLabel('离世日期', { exact: true }).fill('2020-03-10');
    assert.equal(await editor.locator('input[id$="-name"]').inputValue(), '乔松');
    await editor.getByRole('button', { name: '请入册中', exact: true }).click();
    await waitClosed(page, '添一位人物');
    await clearToasts(page);
    await page.locator('.person-card', { hasText: '乔松' }).click();
    await page.locator('.person-detail', { hasText: '乔松' }).waitFor();
    detail = page.locator('.person-detail');
    detailText = await detail.innerText();
    assert.match(detailText, /1940 年 6 月 15 日—2020 年 3 月 10 日/);
    assert.match(detailText, /享年 80 岁/);
    step('人物可记生卒年，逝者显示享年；新添人物可在册中打开其人物页');

    // 3. 人物页直接添纪念，自动归到此人，不用在表单里再选一次。
    await clearToasts(page);
    const momentPanel = page.locator('.person-detail .person-moments');
    await momentPanel.locator('.detail-block-head .text-btn').click();
    let nested = page.locator('.modal-panel').last();
    await nested.locator('.modal-title', { hasText: '记一件纪念' }).waitFor();
    await nested.locator('input[id$="-title"]').fill('乔松先生留下的旧书');
    await nested.getByRole('button', { name: '记入此日', exact: true }).click();
    await waitClosed(page, '记一件纪念');
    await page.waitForTimeout(150);
    await page.locator('.person-detail .person-moment-list', { hasText: '乔松先生留下的旧书' }).waitFor();
    step('在人物页直接添纪念，保存后自动出现在该人物名下');

    // 4. 人物页直接添待办，自动关联此人。
    await clearToasts(page);
    await page.locator('.person-detail .person-todos-panel .detail-block-head .text-btn').click();
    nested = page.locator('.modal-panel').last();
    await nested.locator('.modal-title', { hasText: '记一件日课' }).waitFor();
    await nested.locator('input[id$="-title"]').fill('为乔松先生补一页读书札记');
    await nested.getByRole('button', { name: '记入此日', exact: true }).click();
    await waitClosed(page, '记一件日课');
    await page.waitForTimeout(150);
    await page.locator('.person-detail .person-linked-todos', { hasText: '为乔松先生补一页读书札记' }).waitFor();
    await page.waitForTimeout(550);
    await page.screenshot({ path: path.join(artifacts, 'e2e-v12-person-detail.png') });
    step('在人物页直接添待办，默认与这位人物相关，不再回到日历重新关联');

    // 5. 日记的日期可以回到日历；也能带着该日期进入纪念／待办总览。
    await clearToasts(page);
    await page.locator('.modal-close').last().click();
    await page.waitForSelector('.modal-panel', { state: 'detached' });
    await page.locator('.top-action.diary-action').evaluate((element) => element.click());
    await page.waitForSelector('.diary-board');
    let dateInput = page.locator('.diary-date-field input[type="date"]');
    await dateInput.fill('2026-12-30');
    await page.waitForFunction(() => document.querySelector('.diary-date-field input[type="date"]')?.value === '2026-12-30');
    await page.waitForTimeout(150);
    await page.locator('.diary-quick-occasions').click();
    await page.waitForSelector('.overview-board.occasion-board');
    assert.equal(await page.locator('.overview-board.occasion-board .overview-date-input input').inputValue(), '2026-12-30');
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(artifacts, 'e2e-v12-diary-occasions.png') });
    await page.locator('.modal-close').last().click();
    await page.waitForSelector('.overview-board', { state: 'detached' });

    await page.locator('.top-action.diary-action').evaluate((element) => element.click());
    await page.waitForSelector('.diary-board');
    dateInput = page.locator('.diary-date-field input[type="date"]');
    await dateInput.fill('2026-12-30');
    await page.waitForFunction(() => document.querySelector('.diary-date-field input[type="date"]')?.value === '2026-12-30');
    await page.waitForTimeout(150);
    await page.locator('.diary-quick-todos').click();
    await page.waitForSelector('.overview-board.todo-board');
    assert.equal(await page.locator('.overview-board.todo-board .overview-date-input input').inputValue(), '2026-12-30');
    await page.locator('.modal-close').last().click();
    await page.waitForSelector('.overview-board', { state: 'detached' });

    await page.locator('.top-action.diary-action').evaluate((element) => element.click());
    await page.waitForSelector('.diary-board');
    dateInput = page.locator('.diary-date-field input[type="date"]');
    await dateInput.fill('2026-12-30');
    await page.waitForFunction(() => document.querySelector('.diary-date-field input[type="date"]')?.value === '2026-12-30');
    await page.waitForTimeout(150);
    await page.locator('.diary-quick-calendar').click();
    await page.waitForSelector('.diary-board', { state: 'detached' });
    await page.waitForSelector('.day-cell.is-selected[data-date="2026-12-30"]');
    assert.ok((await page.locator('.day-cell.is-selected').getAttribute('data-date')) === '2026-12-30');
    await page.waitForTimeout(750);
    await page.screenshot({ path: path.join(artifacts, 'e2e-v12-diary-back-calendar.png') });
    step('日记里的日期可回到日历并原地选中；可带该日进入纪念总览与待办总览');

    assert.deepEqual(pageErrors, [], '页面不应出现错误');
    console.log('E2E V1.2 PASS');
  } catch (error) {
    console.error('E2E V1.2 FAIL', error?.stack || error);
    try { console.error('--- diagnostics ---', await app?.firstWindow().then((p) => p.locator('body').innerText()).catch(() => '')); } catch {}
    process.exitCode = 1;
  } finally {
    if (app) await app.close().catch(() => {});
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
  }
})();
