// 岁时笺 v1.3 端到端验收：完整生卒日期与时刻、纪念自动联动、自动纪念的只读保护、爱琴海橄榄枝。
const { _electron: electron } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

function step(name) {
  console.log(`  ✓ ${name}`);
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
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'suishijian-e2e-v13-'));
  const artifacts = path.join(rootDir, 'artifacts');
  fs.mkdirSync(artifacts, { recursive: true });
  const packagedExecutable = process.env.SUISHI_E2E_EXECUTABLE;
  let app;
  const pageErrors = [];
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

    // 1. 示例册的完整生卒日期与时刻，改期后自动纪念标题、日期与时刻随之更新。
    await page.getByRole('button', { name: '人物与友爱', exact: true }).click();
    await page.locator('.modal-title', { hasText: '人物与友爱' }).waitFor();
    await page.getByRole('button', { name: '编辑人物：林清和' }).click();
    let editor = page.locator('.modal-panel').last();
    await editor.locator('.modal-title', { hasText: '修订人物小传' }).waitFor();
    const birthDate = editor.getByLabel('出生日期', { exact: true });
    const birthTime = editor.getByLabel('出生时刻', { exact: true });
    assert.equal(await birthDate.inputValue(), '1996-04-12');
    assert.equal(await birthTime.inputValue(), '08:30');
    await editor.locator('.life-field').scrollIntoViewIfNeeded();
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(artifacts, 'e2e-v13-life-editor.png') });
    await birthDate.fill('1996-04-13');
    await birthTime.fill('07:20');
    await editor.getByRole('button', { name: '保存修订', exact: true }).click();
    await waitClosed(page, '修订人物小传');
    await clearToasts(page);
    await page.locator('.person-card', { hasText: '林清和' }).first().click();
    let detail = page.locator('.person-detail');
    await detail.waitFor();
    let detailText = await detail.innerText();
    assert.match(detailText, /生于 1996 年 4 月 13 日 · 07:20/);
    assert.match(detailText, /林清和的生日/);
    await page.locator('.modal-close').last().click();
    await page.locator('.modal-panel').waitFor({ state: 'detached' });
    step('完整出生日期与时刻可回填保存，人物页显示日期 · 时刻');

    // 2. 纪念总览读取自动关联的生日/忌日，并显示时刻。
    await page.getByRole('button', { name: '纪念总览', exact: true }).click();
    await page.waitForSelector('.overview-board.occasion-board');
    await page.waitForTimeout(700);
    let card = page.locator('.overview-card.occasion-card', { hasText: '林清和的生日' });
    assert.equal(await card.count(), 1);
    assert.equal(await card.locator('.overview-date-plaque span').innerText(), '4');
    assert.equal(await card.locator('.overview-date-plaque strong').innerText(), '13');
    assert.match(await card.innerText(), /07:20/);
    step('改期后月历生日自动纪念同步到新日期，纪念总览显示 07:20');

    // 3. 自动纪念的日期/时刻来源在编辑器里受保护，但题名、提醒、手记仍可编辑。
    await card.getByRole('button', { name: '编辑纪念：林清和的生日' }).click();
    let nested = page.locator('.modal-panel').last();
    await nested.locator('.modal-title', { hasText: '修订一件纪念' }).waitFor();
    const syncNote = nested.locator('.life-sync-note');
    assert.equal(await syncNote.getAttribute('data-life-source'), 'birth');
    assert.match(await syncNote.innerText(), /自动同步/);
    assert.equal(await nested.getByLabel('事件时刻（可选）', { exact: true }).inputValue(), '07:20');
    assert.equal(await nested.getByLabel('事件时刻（可选）', { exact: true }).isDisabled(), true);
    const kindTabs = nested.locator('.kind-tab');
    assert.equal(await kindTabs.count(), 3);
    assert.equal(await kindTabs.evaluateAll((items) => items.every((item) => item.disabled)), true);
    await syncNote.scrollIntoViewIfNeeded();
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(artifacts, 'e2e-v13-life-managed.png') });
    await nested.locator('.modal-close').click();
    await syncNote.waitFor({ state: 'detached' });
    step('自动纪念标明出生日期来源，类别与时刻锁定，可改题名/提醒/手记');

    // 4. 新人物一次填写生卒完整日期与时刻，享年、生日和忌日自动生成。
    await clearToasts(page);
    await page.locator('.modal-close').last().click();
    await page.locator('.overview-board').waitFor({ state: 'detached' });
    await page.getByRole('button', { name: '人物与友爱', exact: true }).click();
    await page.locator('.modal-title', { hasText: '人物与友爱' }).waitFor();
    await page.getByRole('button', { name: '添一位人物', exact: true }).click();
    editor = page.locator('.modal-panel').last();
    await editor.locator('.modal-title', { hasText: '添一位人物' }).waitFor();
    await editor.locator('input[id$="-name"]').fill('陶然');
    await editor.getByLabel('出生日期', { exact: true }).fill('1950-01-02');
    await editor.getByLabel('出生时刻', { exact: true }).fill('03:04');
    await editor.getByLabel('离世日期', { exact: true }).fill('2020-05-06');
    await editor.getByLabel('离世时刻', { exact: true }).fill('07:08');
    await editor.getByRole('button', { name: '请入册中', exact: true }).click();
    await waitClosed(page, '添一位人物');
    await clearToasts(page);
    await page.locator('.person-card', { hasText: '陶然' }).first().click();
    detail = page.locator('.person-detail', { hasText: '陶然' });
    await detail.waitFor();
    detailText = await detail.innerText();
    assert.match(detailText, /1950 年 1 月 2 日 · 03:04—2020 年 5 月 6 日 · 07:08/);
    assert.match(detailText, /享年 70 岁/);
    assert.match(detailText, /陶然的生日/);
    assert.match(detailText, /陶然的忌日/);
    await detail.scrollIntoViewIfNeeded();
    await page.waitForTimeout(450);
    await page.screenshot({ path: path.join(artifacts, 'e2e-v13-life-detail.png') });
    step('新人物写全生卒日期与时刻，详情显示完整跨度与享年，生日/忌日均自动生成');

    await clearToasts(page);
    await page.locator('.modal-close').last().click();
    await page.locator('.modal-panel').waitFor({ state: 'detached' });
    await page.getByRole('button', { name: '纪念总览', exact: true }).click();
    await page.waitForSelector('.overview-board.occasion-board');
    await page.waitForTimeout(700);
    const bornCard = page.locator('.overview-card.occasion-card', { hasText: '陶然的生日' });
    const goneCard = page.locator('.overview-card.occasion-card', { hasText: '陶然的忌日' });
    assert.equal(await bornCard.count(), 1);
    assert.equal(await goneCard.count(), 1);
    assert.match(await bornCard.innerText(), /03:04/);
    assert.match(await goneCard.innerText(), /07:08/);
    await page.screenshot({ path: path.join(artifacts, 'e2e-v13-occasions-times.png') });
    step('生日与忌日的时刻都进入纪念总览，且各自只有一条自动纪念');

    // 5. 爱琴海页面的左上装饰是希腊橄榄枝，不是听竹的竹子。
    await page.locator('.modal-close').last().click();
    await page.locator('.overview-board').waitFor({ state: 'detached' });
    await page.locator('.top-action.theme-action').click();
    await page.waitForFunction(() => document.querySelector('.aegean-scene .aegean-olive-swag'));
    await page.waitForTimeout(900);
    const swag = page.locator('.aegean-scene .aegean-olive-swag');
    assert.equal(await swag.isVisible(), true);
    assert.ok(await swag.locator('.olive-leaf').count() >= 6);
    await page.screenshot({ path: path.join(artifacts, 'e2e-v13-aegean-olive.png') });
    step('爱琴海左上角上屏橄榄枝纹样，与听竹的竹叶位置呼应');

    assert.deepEqual(pageErrors, [], '页面不应出现错误');
    console.log('E2E V1.3 PASS');
  } catch (error) {
    console.error('E2E V1.3 FAIL', error?.stack || error);
    try { console.error('--- diagnostics ---', await app?.firstWindow().then((p) => p.locator('body').innerText()).catch(() => '')); } catch {}
    process.exitCode = 1;
  } finally {
    if (app) await app.close().catch(() => {});
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
  }
})();
