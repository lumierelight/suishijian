// 岁时笺 1.5 端到端验收：爱琴海二分二至分季；特别关心可按人物、纪念、待办逐项设名称与图标；重开仍保留。
const { _electron: electron } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

function step(name) {
  console.log('  ✓ ' + name);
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

async function waitForClass(page, selector, className) {
  await page.waitForFunction(
    ([target, wanted]) => document.querySelector(target)?.classList.contains(wanted),
    [selector, className],
    { timeout: 8000 }
  );
}

async function waitModalCount(page, count) {
  await page.waitForFunction((wanted) => document.querySelectorAll('.modal-panel').length === wanted, count, { timeout: 10000 });
}

(async () => {
  const rootDir = path.resolve(__dirname, '..');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'suishijian-e2e-v15-'));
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
      if (message.type() === 'error' && !/Autofill\.enabled/.test(message.text())) pageErrors.push('console: ' + message.text());
    });
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1440, 960));
    await page.waitForSelector('.welcome', { timeout: 30000 });
    await page.getByRole('radio', { name: /爱琴海/ }).click();
    await page.waitForSelector('.welcome.theme-greek', { timeout: 15000 });
    await page.locator('.welcome-primary').click();
    await page.waitForSelector('.app-page.theme-greek .calendar-card .day-cell.is-selected', { timeout: 30000 });
    await page.waitForTimeout(600);

    // 1. 爱琴海回到二分二至分季；听竹仍按四立。
    assert.ok((await page.locator('.quote-rail-season').innerText()).includes('冬至后'), '爱琴海应按二分二至显示冬至后');
    await page.locator('.top-action.theme-action').click();
    await waitForClass(page, '.culture-scene', 'bamboo-scene');
    await page.waitForTimeout(450);
    assert.ok((await page.locator('.quote-rail-season').innerText()).includes('立冬后'), '听竹仍应按四立显示立冬后');
    await page.locator('.top-action.theme-action').click();
    await waitForClass(page, '.culture-scene', 'aegean-scene');
    await page.waitForTimeout(450);
    assert.ok((await page.locator('.quote-rail-season').innerText()).includes('冬至后'), '切回爱琴海仍是冬至后');
    await clearToasts(page);
    await page.screenshot({ path: path.join(artifacts, 'e2e-v15-greek-season.png') });
    step('爱琴海按二分二至分季（当前“冬至后”），听竹仍按四立分季（当前“立冬后”）');

    // 2. 人物逐项：索菲娅改成“海上故人 + 月”，阿伽通与尼科斯仍用全局默认“系念”。
    await page.getByRole('button', { name: '友爱与人物', exact: true }).click();
    await page.locator('.modal-title', { hasText: '友爱与人物' }).waitFor();
    assert.equal((await page.locator('.care-group-row .group-row-name').innerText()).trim(), '系念', '分组名仍是全局默认');
    await page.getByRole('button', { name: '编辑人物：索菲娅' }).click();
    let editor = page.locator('.modal-panel').last();
    await editor.locator('.modal-title', { hasText: /修订这位同行者|修订人物小传/ }).waitFor();
    await editor.locator("input[id$='-care-label']").fill('海上故人');
    await editor.locator('.care-style-fields button[aria-label="使用图标：moon"]').click();
    await page.waitForTimeout(160);
    await editor.getByRole('button', { name: '保存修订', exact: true }).click();
    await waitModalCount(page, 1);
    await page.locator('.person-card', { hasText: '索菲娅' }).locator('.care-badge', { hasText: '海上故人' }).waitFor();
    assert.ok((await page.locator('.person-card', { hasText: '阿伽通' }).locator('.care-badge').innerText()).includes('系念'), '阿伽通未单独设置，应沿用全局默认');
    await page.getByRole('button', { name: '设为系念：尼科斯' }).click();
    await page.locator('.person-card', { hasText: '尼科斯' }).locator('.care-badge', { hasText: '系念' }).waitFor();
    assert.ok((await page.locator('.person-card', { hasText: '索菲娅' }).locator('.care-badge').innerText()).includes('海上故人'), '索菲娅的覆盖不应被全局默认覆盖');
    await clearToasts(page);
    await page.screenshot({ path: path.join(artifacts, 'e2e-v15-people-care.png') });
    step('特别关心可按人物单独设名称和图标：索菲娅为“海上故人”，阿伽通与尼科斯仍用全局默认“系念”');

    // 3. 纪念逐项：从索菲娅人物页添一件今日的纪念，设自己的名称与图标。
    await page.locator('.person-card', { hasText: '索菲娅' }).locator('.person-live').click();
    const detail = page.locator('.person-detail');
    await detail.waitFor();
    await detail.locator('.person-moments .text-btn', { hasText: '添一件' }).click();
    const occEditor = page.locator('.modal-panel').last();
    await occEditor.locator('.care-style-fields').waitFor();
    await occEditor.locator("input[id$='-title']").fill('与索菲娅的冬夜清谈');
    await occEditor.locator(".care-style-fields input[id$='-care-label']").fill('此夜');
    await occEditor.locator('.care-style-fields button[aria-label="使用图标：star"]').click();
    await page.waitForTimeout(160);
    await occEditor.locator('.btn-primary').click();
    await waitModalCount(page, 1);
    await page.locator('.modal-panel').last().locator('.modal-close').click();
    await waitModalCount(page, 0);
    const occEntry = page.locator('.occasion-entry', { hasText: '与索菲娅的冬夜清谈' }).first();
    await occEntry.waitFor({ timeout: 10000 });
    assert.ok((await occEntry.locator('.care-inline').innerText()).includes('此夜'), '纪念条目应显示自己的名称“此夜”');
    assert.ok((await page.locator('.calendar-card .day-cell.is-selected').getAttribute('class')).includes('is-cared'), '纪念落在今日，方格应标亮');
    await clearToasts(page);
    step('纪念可单独设名称和图标：“与索菲娅的冬夜清谈”显示“此夜”，落点与月历立即联动');

    // 4. 待办逐项：新待办设自己的名称与图标，与纪念的“此夜”互不相同。
    await page.locator('.todos-section .add-btn').click();
    const todoEditor = page.locator('.modal-panel').last();
    await todoEditor.locator('.care-toggle').waitFor();
    await todoEditor.locator("input[id$='-title']").fill('给索菲娅写一封回信');
    await todoEditor.locator('.care-toggle').click();
    assert.equal(await todoEditor.locator('.care-toggle').getAttribute('aria-checked'), 'true');
    await todoEditor.locator('.care-style-fields').waitFor();
    await todoEditor.locator(".care-style-fields input[id$='-care-label']").fill('心上事');
    await todoEditor.locator('.care-style-fields button[aria-label="使用图标：bell"]').click();
    await page.waitForTimeout(160);
    await todoEditor.locator('.btn-primary').click();
    await waitModalCount(page, 0);
    const todoEntry = page.locator('.todo-entry.is-cared', { hasText: '给索菲娅写一封回信' });
    await todoEntry.waitFor();
    assert.ok((await todoEntry.locator('.care-inline').innerText()).includes('心上事'), '待办应显示自己的名称“心上事”');
    const dayLabel = await page.locator('.calendar-card .day-cell.is-selected').getAttribute('aria-label');
    assert.ok(dayLabel.includes('此夜') && dayLabel.includes('心上事'), '日历应同时显示纪念与待办各自的名称：' + dayLabel);
    await clearToasts(page);
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(artifacts, 'e2e-v15-care-main.png') });
    step('纪念与待办可分别设名称和图标：“此夜”与“心上事”各归各项，右栏、月历与无障碍文案即时更新');

    // 5. 重开后三类逐项覆盖仍在，全局默认仍为“系念”。
    await page.reload();
    await page.waitForSelector('.calendar-card .day-cell.is-selected', { timeout: 30000 });
    await page.waitForTimeout(600);
    await page.locator('.todo-entry.is-cared', { hasText: '给索菲娅写一封回信' }).waitFor();
    assert.ok((await page.locator('.todo-entry.is-cared', { hasText: '给索菲娅写一封回信' }).locator('.care-inline').innerText()).includes('心上事'));
    const reloadedOcc = page.locator('.occasion-entry', { hasText: '与索菲娅的冬夜清谈' }).first();
    await reloadedOcc.waitFor();
    assert.ok((await reloadedOcc.locator('.care-inline').innerText()).includes('此夜'));
    await page.getByRole('button', { name: '友爱与人物', exact: true }).click();
    await page.locator('.modal-title', { hasText: '友爱与人物' }).waitFor();
    assert.ok((await page.locator('.person-card', { hasText: '索菲娅' }).locator('.care-badge').innerText()).includes('海上故人'));
    assert.ok((await page.locator('.person-card', { hasText: '尼科斯' }).locator('.care-badge').innerText()).includes('系念'));
    await clearToasts(page);
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(artifacts, 'e2e-v15-after-reload.png') });
    step('重开后人物、纪念、待办三处的逐项名称与图标仍在，互不覆盖，全局默认仍是“系念”');

    assert.deepEqual(pageErrors, [], '页面不应出现错误');
    console.log('E2E V1.5 PASS');
  } catch (error) {
    console.error('E2E V1.5 FAIL', error?.stack || error);
    try { console.error('--- diagnostics ---', await app?.firstWindow().then((p) => p.locator('body').innerText()).catch(() => '')); } catch {}
    process.exitCode = 1;
  } finally {
    if (app) await app.close().catch(() => {});
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
  }
})();
