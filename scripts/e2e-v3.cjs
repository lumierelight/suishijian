// 岁时笺 v3 端到端验收：人物近况与小传、关系管理、共同纪念、特别关心与待办关联。
// 与其它端到端脚本一样，只使用临时 userData 与临时册页，不触碰正式数据。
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
    await page.waitForTimeout(50);
  }
}

(async () => {
  const rootDir = path.resolve(__dirname, '..');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'suishijian-e2e-v3-'));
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
    const selected = await page.locator('.day-cell.is-selected').getAttribute('data-date');

    // 1. 人物册：设定特别关心的名字与图标，给林清和补写近况、在做的事、所在与小传。
    await page.getByRole('button', { name: /人物与友爱/ }).click();
    await page.locator('.modal-title', { hasText: '人物与友爱' }).waitFor();
    await page.locator('.care-custom input').fill('惦念');
    await page.locator('.care-custom input').press('Tab');
    await page.locator('[aria-label="选择图标：lamp"]').click();
    await page.getByRole('button', { name: '定下', exact: true }).click();
    await page.getByRole('button', { name: '设为惦念：林清和' }).waitFor();
    await page.getByRole('button', { name: '设为惦念：林清和' }).click();
    await page.locator('.person-card.is-cared', { hasText: '林清和' }).waitFor();
    await page.getByRole('button', { name: '编辑人物：林清和' }).click();
    await page.locator('.modal-title', { hasText: '修订人物小传' }).waitFor();
    const personEditor = page.locator('.modal-panel').last();
    // Modal 挂载约 40ms 后才把焦点设到 data-autofocus 的姓名框；等它落定再填其它字段，
    // 否则填充文字可能被延迟聚焦抢回姓名框（单击后立刻输入的测试竞态）。
    await page.waitForFunction(() => document.activeElement instanceof HTMLElement && document.activeElement.id.endsWith('-name'));
    await personEditor.locator('input[id$="-status"]').fill('在苏州写一组关于雨的诗');
    await personEditor.locator('input[id$="-occupation"]').fill('编辑');
    await personEditor.locator('input[id$="-location"]').fill('苏州');
    await personEditor.locator('textarea[id$="-bio"]').fill('大学同窗。她读诗很慢，喝茶却很快。');
    await personEditor.locator('textarea[id$="-note"]').fill('每次重逢都约在临窗的位置，各自带一本最近在读的书。');
    // 等受控控件完成这一轮提交，再按一次保存，避免在极快的自动输入里读到旧的 name/status。
    await page.waitForTimeout(160);
    assert.equal(await personEditor.locator('input[id$="-name"]').inputValue(), '林清和');
    assert.equal(await personEditor.locator('input[id$="-status"]').inputValue(), '在苏州写一组关于雨的诗');
    await page.getByRole('button', { name: '保存修订' }).click();
    await page.locator('.modal-title', { hasText: '修订人物小传' }).waitFor({ state: 'detached' });
    await page.locator('.person-card', { hasText: '林清和' }).locator('.person-live').click();
    const detail = page.locator('.person-detail');
    await detail.waitFor();
    const detailText = await detail.innerText();
    assert.ok(detailText.includes('在苏州写一组关于雨的诗'));
    assert.ok(detailText.includes('编辑') && detailText.includes('苏州'));
    assert.ok(detailText.includes('她读诗很慢，喝茶却很快'));
    assert.ok(/约 \d+ 岁/.test(detailText));
    step('人物册可补写近况、职业、所在与小传，人物页显示年龄估算与完整资料');

    // 2. 从人物页添一件共同纪念；它只列在“共同纪念”，不会被当作关系连线。
    await detail.locator('.person-moments .text-btn', { hasText: '添一件' }).click();
    await page.locator('.modal-title', { hasText: '记一件纪念' }).waitFor();
    await page.getByLabel(/与谁有关/).selectOption({ label: '周晚晴 · 同学' });
    await page.locator('.modal-panel input[id$="-title"]').fill('与清和、晚晴的冬至小集');
    const careChips = page.locator('.care-toggle-chip');
    await careChips.filter({ hasText: '林清和' }).click();
    await careChips.filter({ hasText: '周晚晴' }).click();
    assert.deepEqual(await careChips.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('aria-pressed'))), ['true', 'true']);
    await page.getByRole('button', { name: '记入此日' }).click();
    await page.locator('.modal-title', { hasText: '记一件纪念' }).waitFor({ state: 'detached' });
    await detail.locator('.common-moment-list').waitFor();
    assert.ok((await detail.locator('.common-moment-list').innerText()).includes('与清和、晚晴的冬至小集'));
    assert.ok((await detail.locator('.relationship-graph').textContent()).includes('陈砚'));
    assert.ok(!(await detail.locator('.relationship-graph').textContent()).includes('周晚晴'));
    assert.equal(await detail.locator('.relation-legend li').count(), 1);
    await page.waitForFunction((iso) => !!document.querySelector(`.day-cell[data-date="${iso}"]`)?.classList.contains('is-cared'), selected);
    await page.locator(`.day-cell[data-date="${selected}"] .care-mark`).waitFor();
    step('一件共同纪念可同时点亮两位关心的人；共同纪念独立成栏，不参与关系连线');

    // 3. 修订林清和与陈砚的旧关系，再新增一段与母亲的关系；关系小笺与可视图同步更新。
    await detail.getByRole('button', { name: '修订与陈砚的关系' }).click();
    await page.locator('.modal-title', { hasText: '修订这段关系' }).waitFor();
    const editRelation = page.locator('.modal-panel').last();
    assert.equal(await editRelation.locator('select[aria-label="关系中的第一位"]').inputValue() !== '', true);
    await editRelation.getByLabel('第一位对第二位的称呼').fill('同窗旧雨');
    await editRelation.getByLabel('第二位对第一位的称呼').fill('同窗');
    await editRelation.getByLabel('关系小注').fill('一起做过古籍修复，也替彼此留意旧书。');
    await page.getByRole('button', { name: '保存修订' }).click();
    await page.locator('.modal-title', { hasText: '修订这段关系' }).waitFor({ state: 'detached' });
    await page.locator('.relation-legend', { hasText: '同窗旧雨' }).waitFor();
    await page.waitForFunction(() => [...document.querySelectorAll('.person-detail .relation-legend')].some((node) => node.innerText.includes('林清和 称 陈砚')));
    assert.ok((await detail.locator('.relation-legend').innerText()).includes('林清和 称 陈砚'));

    await detail.getByRole('button', { name: '记一段关系' }).click();
    await page.locator('.modal-title', { hasText: '记一段关系' }).waitFor();
    const newRelation = page.locator('.modal-panel').last();
    await newRelation.locator('select[aria-label="关系中的第一位"]').selectOption({ label: '林清和 · 同学' });
    await newRelation.locator('select[aria-label="关系中的第二位"]').selectOption({ label: '母亲 · 亲人' });
    await newRelation.getByLabel('第一位对第二位的称呼').fill('像姐姐一样的人');
    await newRelation.getByLabel('第二位对第一位的称呼').fill('清和');
    await newRelation.getByLabel('关系小注').fill('她照看我在苏州的日子。');
    await page.getByRole('button', { name: '记下这段关系' }).click();
    await page.locator('.modal-title', { hasText: '记一段关系' }).waitFor({ state: 'detached' });
    await page.locator('.relation-legend li', { hasText: '母亲' }).waitFor();
    assert.equal(await detail.locator('.relation-legend li').count(), 2);
    assert.ok((await detail.locator('.relationship-graph').textContent()).includes('母亲'));
    await detail.locator('.relationship-graph').scrollIntoViewIfNeeded();
    await clearToasts(page);
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(artifacts, 'e2e-v3-relation-management.png') });
    step('关系可修订也可新增；关系小笺、可视图与关系数量同步更新，未牵连共同纪念');

    // 4. 给所选日期加一件带关系的待办：关联林清和、陈砚，待办带心记并在人物页出现。
    await page.getByRole('button', { name: '收起人物页' }).click();
    await page.locator('.modal-panel').last().locator('.modal-close').click();
    await page.locator('.modal-panel').waitFor({ state: 'detached' });
    await page.locator('.todos-section .add-btn').click();
    await page.locator('.modal-title', { hasText: '记一件日课' }).waitFor();
    await page.locator('.modal-panel input[placeholder*="整理本月读书笔记"]').fill('把冬至小集的照片洗出来');
    await page.locator('.modal-panel .care-toggle').click();
    assert.equal(await page.locator('.modal-panel .care-toggle').getAttribute('aria-checked'), 'true');
    await page.getByRole('button', { name: '把待办与林清和关联' }).click();
    await page.getByRole('button', { name: '把待办与陈砚关联' }).click();
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(artifacts, 'e2e-v3-todo-care-editor.png') });
    await page.getByRole('button', { name: '记入此日' }).click();
    await page.locator('.modal-panel').waitFor({ state: 'detached' });
    const todo = page.locator('.todo-entry.is-cared', { hasText: '把冬至小集的照片洗出来' });
    await todo.waitFor();
    assert.ok((await todo.innerText()).includes('与 林清和、陈砚 相关'));
    await page.locator(`.day-cell[data-date="${selected}"] .care-mark`).waitFor();
    await clearToasts(page);
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(artifacts, 'e2e-v3-cared-calendar.png') });
    step('待办可设为特别关心并关联多人；月历整格标亮，待办显示关联人名');

    // 5. 重开后，关心设置、关系、带人物的待办都仍在；人物页能检视“与他有关的待办”。
    await page.reload();
    await page.waitForSelector('.calendar-card .day-cell.is-selected', { timeout: 30000 });
    await page.waitForTimeout(450);
    await page.locator(`.todo-entry.is-cared`, { hasText: '把冬至小集的照片洗出来' }).waitFor();
    await page.getByRole('button', { name: /人物与友爱/ }).click();
    await page.locator('.modal-title', { hasText: '人物与友爱' }).waitFor();
    await page.locator('.person-card', { hasText: '林清和' }).locator('.person-live').click();
    await page.locator('.person-detail').waitFor();
    const reloadedDetail = page.locator('.person-detail');
    assert.ok((await reloadedDetail.innerText()).includes('在苏州写一组关于雨的诗'));
    assert.equal(await reloadedDetail.locator('.relation-legend li').count(), 2);
    await reloadedDetail.locator('.person-todos-panel').waitFor();
    assert.ok((await reloadedDetail.locator('.person-todos-panel').innerText()).includes('把冬至小集的照片洗出来'));
    await reloadedDetail.locator('.person-todos-panel').scrollIntoViewIfNeeded();
    await clearToasts(page);
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(artifacts, 'e2e-v3-person-linked-todo.png') });
    step('重开后照片待办的关联仍在；林清和的人物页列出来自待办的事项与两段关系');

    assert.deepEqual(pageErrors, []);
    const body = await page.locator('body').evaluate((element) => ({ scrollWidth: element.scrollWidth, clientWidth: element.clientWidth }));
    assert.ok(body.scrollWidth <= body.clientWidth, `横向溢出: ${JSON.stringify(body)}`);
    console.log('E2E V3 PASS — 5 组新功能验收全部通过');
  } catch (error) {
    console.error('E2E V3 FAILED', error);
    process.exitCode = 1;
  } finally {
    if (app) await app.close().catch(() => {});
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})();
