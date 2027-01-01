// 岁时笺 2.1 端到端验收：自动缩放、分组拖拽排序、元素释义与圆牌、纪念弹窗紧凑版面。
// 仅使用临时 userData 与临时册页，不触碰正式数据。
const { _electron: electron } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

function step(name) {
  console.log('  ✓ ' + name);
}

(async () => {
  const rootDir = path.resolve(__dirname, '..');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'suishijian-e2e-v21-'));
  const artifacts = path.join(rootDir, 'artifacts');
  fs.mkdirSync(artifacts, { recursive: true });
  let app;
  const pageErrors = [];
  try {
    app = await electron.launch({
      args: [rootDir, '--no-sandbox', '--disable-gpu'],
      cwd: rootDir,
      env: { ...process.env, SUISHIJIAN_USER_DATA: path.join(tmp, 'user'), SUISHIJIAN_DATA_DIR: path.join(tmp, '岁时笺') },
      timeout: 30000
    });
    const page = await app.firstWindow({ timeout: 30000 });
    page.on('pageerror', (error) => pageErrors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error' && !/Autofill\.enabled/.test(message.text())) pageErrors.push('console: ' + message.text());
    });
    await page.waitForSelector('.welcome', { timeout: 30000 });

    // 1. 自动缩放：按工作区求缩放因子，窗口不超屏，CSS 视口维持 1360×900 的设计比例。
    const launch = await app.evaluate(({ BrowserWindow, screen }) => {
      const win = BrowserWindow.getAllWindows().find((w) => !w.webContents.getURL().includes('widget'));
      const wa = screen.getPrimaryDisplay().workAreaSize;
      return { bounds: win.getBounds(), zoom: win.webContents.getZoomFactor(), wa };
    });
    const expectedZoom = Math.min(1.35, Math.max(0.7, Math.round(Math.min(launch.wa.width * 0.98 / 1360, launch.wa.height * 0.98 / 900) * 100) / 100));
    assert.ok(Math.abs(launch.zoom - expectedZoom) < 0.005, '缩放因子 ' + launch.zoom + ' 应等于按工作区算出的 ' + expectedZoom);
    assert.ok(launch.bounds.width <= launch.wa.width && launch.bounds.height <= launch.wa.height, '窗口应完全在屏幕工作区内');
    const view = await page.evaluate(() => ({ iw: innerWidth, ih: innerHeight }));
    assert.ok(Math.abs(view.iw - 1360) <= 4 && Math.abs(view.ih - 900) <= 4, '缩放后 CSS 视口应贴近 1360×900，实际 ' + view.iw + '×' + view.ih);
    step('自动缩放生效：工作区 ' + launch.wa.width + '×' + launch.wa.height + '，缩放 ' + launch.zoom + '，窗口 ' + launch.bounds.width + '×' + launch.bounds.height + '，CSS 视口 ' + view.iw + '×' + view.ih);

    await page.locator('.welcome-primary').click();
    await page.waitForSelector('.calendar-card .day-cell.is-selected', { timeout: 30000 });
    await page.waitForTimeout(400);

    // 2. 人物册：分组拖拽排序，关闭/重开后保持，月历图例跟随；键盘 ↑↓ 也可移动。
    await page.locator('.top-actions').getByRole('button', { name: /人物与友爱|友爱与人物/ }).click();
    await page.locator('.modal-title', { hasText: /人物与友爱|友爱与人物/ }).waitFor({ timeout: 15000 });
    await page.waitForTimeout(450);
    const namesBefore = await page.locator('.group-panel .group-item .group-row-name').allTextContents();
    assert.ok(namesBefore.length >= 3, '示例册应有多个分组');
    assert.equal(await page.locator('.group-panel .group-item .group-drag-handle[draggable="true"]').count(), namesBefore.length, '每个分组都应有拖拽手柄');
    await page.locator('.group-panel .group-item .group-drag-handle').first().dragTo(page.locator('.group-panel .group-item').last());
    await page.waitForFunction((before) => {
      const now = [...document.querySelectorAll('.group-panel .group-item .group-row-name')].map((n) => n.textContent);
      return now.length === before.length && now.join('|') !== before.join('|');
    }, namesBefore, { timeout: 10000 });
    const namesAfter = await page.locator('.group-panel .group-item .group-row-name').allTextContents();
    console.log('  group order before:', JSON.stringify(namesBefore), 'after:', JSON.stringify(namesAfter));
    assert.deepEqual(namesAfter, [...namesBefore.slice(1), namesBefore[0]], '把第一组拖到最后一组，其余分组应依次前移');
    await page.locator('.modal-panel .modal-close').click();
    await page.locator('.modal-panel').waitFor({ state: 'detached' });
    const legendOrder = await page.locator('.calendar-foot .legend .legend-item').evaluateAll(
      (nodes, names) => nodes.map((n) => (n.textContent ?? '').trim()).filter((t) => names.includes(t)),
      namesAfter
    );
    assert.deepEqual(legendOrder, namesAfter, '月历图例应跟随新分组顺序');
    await page.locator('.top-actions').getByRole('button', { name: /人物与友爱|友爱与人物/ }).click();
    await page.locator('.modal-title', { hasText: /人物与友爱|友爱与人物/ }).waitFor({ timeout: 15000 });
    await page.waitForTimeout(450);
    assert.deepEqual(await page.locator('.group-panel .group-item .group-row-name').allTextContents(), namesAfter, '重开人物册后分组顺序应保持');
    await page.locator('.group-panel .group-item .group-drag-handle').last().focus();
    await page.keyboard.press('ArrowUp');
    await page.waitForFunction((prev) => [...document.querySelectorAll('.group-panel .group-item .group-row-name')].map((n) => n.textContent).join('|') !== prev.join('|'), namesAfter, { timeout: 8000 });
    const namesMoved = await page.locator('.group-panel .group-item .group-row-name').allTextContents();
    const expectedSwap = [...namesAfter.slice(0, -2), namesAfter[namesAfter.length - 1], namesAfter[namesAfter.length - 2]];
    assert.deepEqual(namesMoved, expectedSwap, '聚焦手柄按 ↑ 应与上一组交换');
    await page.locator('.modal-panel .modal-close').click();
    await page.locator('.modal-panel').waitFor({ state: 'detached' });
    step('分组拖拽排序已写入册页（' + namesBefore.join(' / ') + ' → ' + namesAfter.join(' / ') + '），键盘上下移动可用，月历图例跟随');

    // 3. 听竹五行释义：逐个点开，释义充实且格式统一（时令 → 配德 → 今日一问）。
    const chineseNotes = [];
    for (const mark of ['木', '火', '土', '金', '水']) {
      await page.locator('.quote-rail .element-step').filter({ hasText: mark }).click();
      const lore = await page.locator('.element-lore.is-open').innerText();
      const note = await page.locator('.element-lore.is-open > p').first().innerText();
      chineseNotes.push(mark + ':' + note.length);
      assert.ok(note.length >= 60, '听竹「' + mark + '」释义应充实（当前 ' + note.length + ' 字）');
      assert.ok(/今日|可问|不妨/.test(lore), '释义应有一句今日可问的话');
    }
    console.log('  chinese notes:', JSON.stringify(chineseNotes));
    step('听竹五行逐项释义均 ≥60 字，均以“今日一问”收束');

    // 4. 记一件纪念：默认状态一屏放下、不滚动；历法/多久一次/年/月/日/时刻同一行。
    await page.locator('.occasions-section .add-btn').click();
    await page.locator('.modal-title', { hasText: '记一件纪念' }).waitFor({ timeout: 10000 });
    await page.waitForTimeout(350);
    const modal = await page.evaluate(() => {
      const body = document.querySelector('.occasion-modal .modal-body');
      const panel = document.querySelector('.occasion-modal');
      const fields = [...document.querySelectorAll('.occasion-modal .date-row .field')].map((f) => Math.round(f.getBoundingClientRect().bottom));
      return {
        scrollH: body ? body.scrollHeight : 0, clientH: body ? body.clientHeight : 0,
        panelH: panel ? Math.round(panel.getBoundingClientRect().height) : 0,
        fields, viewportH: innerHeight
      };
    });
    console.log('  occasion modal:', JSON.stringify(modal));
    assert.equal(modal.fields.length, 6, '历法/多久一次/年/月/日/时刻应为六个字段');
    assert.ok(modal.fields.every((t) => Math.abs(t - modal.fields[0]) <= 1), '六个字段应在同一行（底边对齐）');
    assert.ok(modal.scrollH <= modal.clientH + 1, '默认状态弹窗不应需要滚动（内容 ' + modal.scrollH + ' / 可视 ' + modal.clientH + '）');
    assert.ok(modal.panelH <= modal.viewportH, '弹窗不应超出视口');
    await page.screenshot({ path: path.join(artifacts, 'e2e-v21-occasion-compact.png') });
    await page.locator('.modal-panel .modal-close').click();
    await page.locator('.modal-panel').waitFor({ state: 'detached' });
    step('记一件纪念一屏放下（内容 ' + modal.scrollH + ' = 可视 ' + modal.clientH + '），依何历六个字段同一行、底边对齐');

    // 5. 切到爱琴海：四根圆牌的中文描述在圆环之外，不穿模；释义同样充实。
    await page.locator('.theme-action').click();
    await page.waitForFunction(() => document.querySelector('.culture-scene')?.classList.contains('aegean-scene'), null, { timeout: 10000 });
    await page.waitForTimeout(500);
    const chips = await page.evaluate(() => [...document.querySelectorAll('.quote-rail .element-step')].map((s) => {
      const mark = s.querySelector('.element-mark')?.getBoundingClientRect();
      const greek = s.querySelector('.element-greek')?.getBoundingClientRect();
      const virtue = s.querySelector('.element-virtue')?.getBoundingClientRect();
      return { markBottom: mark ? mark.bottom : null, greekTop: greek ? greek.top : null, virtueTop: virtue ? virtue.top : null, markW: mark ? mark.width : null, markH: mark ? mark.height : null };
    }));
    assert.equal(chips.length, 4, '爱琴海应有四根');
    for (const s of chips) {
      assert.ok(s.greekTop !== null && s.virtueTop !== null, '每根应显示希腊名与中文配德');
      assert.ok(s.greekTop >= s.markBottom - 0.5, '希腊名应在圆印下方，不压圆环');
      assert.ok(s.virtueTop >= s.greekTop - 0.5, '中文配德应在希腊名下方');
      assert.ok(Math.abs(s.markW - s.markH) <= 1, '象形字圆印应为正圆');
    }
    const greekNotes = [];
    for (const mark of ['火', '气', '水', '土']) {
      await page.locator('.quote-rail .element-step').filter({ hasText: mark }).click();
      const note = await page.locator('.element-lore.is-open > p').first().innerText();
      greekNotes.push(mark + ':' + note.length);
      assert.ok(note.length >= 60, '四根「' + mark + '」释义应充实（当前 ' + note.length + ' 字）');
    }
    console.log('  greek notes:', JSON.stringify(greekNotes));
    await page.screenshot({ path: path.join(artifacts, 'e2e-v21-greek-elements.png') });
    step('爱琴海四根的希腊名与中文配德都在圆印下方，不再穿过圆环；四根释义均 ≥60 字');

    // 6. 界面缩放：自动 → 手动 100% → 滑块 105%（窗口随比例放大、不超屏、写入 settings.json）→ 切回自动。
    const getWinState = () => app.evaluate(({ BrowserWindow, screen }) => {
      const win = BrowserWindow.getAllWindows().find((w) => !w.webContents.getURL().includes('widget'));
      return { zoom: win.webContents.getZoomFactor(), bounds: win.getBounds(), wa: screen.getPrimaryDisplay().workAreaSize };
    });
    const waitWinState = async (predicate, tries = 50) => {
      let state = await getWinState();
      for (let i = 0; i < tries && !predicate(state); i += 1) { await page.waitForTimeout(150); state = await getWinState(); }
      return state;
    };
    const openSettings = async () => {
      await page.locator('.top-actions').getByRole('button', { name: /藏册与设置|册页与设置/ }).click();
      await page.locator('.modal-title', { hasText: /藏册与设置|册页与设置/ }).waitFor({ timeout: 15000 });
      await page.waitForTimeout(350);
    };
    await openSettings();
    const zoomBlock = page.locator('.zoom-setting');
    await zoomBlock.scrollIntoViewIfNeeded();
    assert.ok((await zoomBlock.innerText()).includes('界面缩放'), '设置页应有界面缩放控件');
    assert.ok(Math.abs((await getWinState()).zoom - expectedZoom) < 0.011, '默认应为自动缩放');
    await page.locator('.zoom-setting .segmented button', { hasText: '手动' }).click();
    let st = await waitWinState((s) => Math.abs(s.zoom - 1) < 0.011);
    assert.ok(Math.abs(st.zoom - 1) < 0.011, '点手动后应变为 100%，实际 ' + st.zoom);
    assert.ok(st.bounds.width <= st.wa.width + 2 && st.bounds.height <= st.wa.height + 2, '手动缩放后窗口不应超出工作区');
    await page.waitForFunction(() => { const el = document.querySelector('.zoom-setting input[type="range"]'); return Boolean(el) && !el.disabled; }, null, { timeout: 8000 });
    await page.locator('.zoom-setting input[type="range"]').focus();
    await page.keyboard.press('ArrowRight');
    st = await waitWinState((s) => Math.abs(s.zoom - 1.05) < 0.011);
    assert.ok(Math.abs(st.zoom - 1.05) < 0.011, '滑块应能调到 105%，实际 ' + st.zoom);
    assert.ok((await zoomBlock.innerText()).includes('105%'), '设置页应显示 105%');
    await page.screenshot({ path: path.join(artifacts, 'e2e-v21-zoom-setting.png') });
    const savedSettings = JSON.parse(fs.readFileSync(path.join(tmp, 'user', 'settings.json'), 'utf8'));
    assert.ok(Math.abs(Number(savedSettings.uiZoom) - 1.05) < 0.001, '手动缩放应写入 settings.json');
    await page.locator('.modal-panel .modal-close').click();
    await page.locator('.modal-panel').waitFor({ state: 'detached' });
    await page.waitForTimeout(500);
    const scroller = await page.evaluate(() => ({ sh: document.documentElement.scrollHeight, ih: innerHeight, ov: getComputedStyle(document.body).overflowY }));
    assert.ok(scroller.ov === 'auto' || scroller.sh <= scroller.ih + 1, '放大后若内容高于窗口，页面应可滚动（实际 ' + JSON.stringify(scroller) + '）');
    await openSettings();
    await page.locator('.zoom-setting .segmented button', { hasText: '自动' }).click();
    st = await waitWinState((s) => Math.abs(s.zoom - expectedZoom) < 0.011);
    assert.ok(Math.abs(st.zoom - expectedZoom) < 0.011, '切回自动后应恢复按屏幕缩放，实际 ' + st.zoom);
    await page.locator('.modal-panel .modal-close').click();
    await page.locator('.modal-panel').waitFor({ state: 'detached' });
    step('界面缩放：自动 ' + expectedZoom + ' → 手动 100% → 滑块 105%（窗口随比例放大且不超屏、可滚动、写入 settings.json）→ 切回自动');

    if (pageErrors.length) throw new Error('页面出现错误: ' + pageErrors.join(' | '));
    console.log('E2E V21 PASS — 自动/手动界面缩放、分组拖拽、元素圆牌与释义、纪念弹窗紧凑化全部通过');
  } finally {
    if (app) await app.close().catch(() => {});
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
  }
})().catch((error) => { console.error(error); process.exit(1); });
