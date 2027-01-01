// 岁时笺 1.6 端到端验收：德性两级结构（听竹 知行合一/格物致知，爱琴海 伦理德性/理智德性）、元素+情境词、日记按段小印。
const { _electron: electron } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

function step(name) { console.log('  ✓ ' + name); }
async function clearToasts(page) {
  for (let guard = 0; guard < 20; guard += 1) {
    const clicked = await page.evaluate(() => {
      const button = document.querySelector('.toast-stack .toast button');
      if (!(button instanceof HTMLElement)) return false;
      button.click(); return true;
    });
    if (!clicked) break;
    await page.waitForTimeout(40);
  }
}
async function waitForClass(page, selector, className) {
  await page.waitForFunction(([target, wanted]) => document.querySelector(target)?.classList.contains(wanted), [selector, className], { timeout: 8000 });
}
async function waitModalCount(page, count) {
  await page.waitForFunction((wanted) => document.querySelectorAll('.modal-panel').length === wanted, count, { timeout: 10000 });
}
async function pickVirtue(page, { path, element, scene }) {
  const picker = page.locator('.modal-panel').last();
  await picker.locator('.virtue-picker').waitFor();
  if (path) await picker.locator(`.virtue-path-option[data-virtue-path-option='${path}']`).click();
  if (element) await picker.locator(`.virtue-element-option[data-virtue-element-option='${element}']`).click();
  if (scene) await picker.locator('.virtue-picker-custom input').fill(scene);
  await page.waitForTimeout(120);
  return picker;
}

(async () => {
  const rootDir = path.resolve(__dirname, '..');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'suishijian-e2e-v16-'));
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
    await page.locator('.welcome-primary').click();
    await page.waitForSelector('.calendar-card .day-cell.is-selected', { timeout: 30000 });
    await page.waitForTimeout(500);

    // 1. 纪念：知行合一 · 火 · 新岁（自定义情境词）
    await page.locator('.occasions-section .add-btn').click();
    const occModal = page.locator('.modal-panel').last();
    await occModal.locator('.modal-title').waitFor();
    await occModal.locator("input[id$='-title']").fill('和光同尘的一日');
    await occModal.locator('.virtue-field-open').click();
    const occPicker = await pickVirtue(page, { path: 'deed', element: 'fire', scene: '新岁' });
    const occPreview = await occPicker.locator('.virtue-picker-preview').innerText();
    assert.ok(occPreview.includes('仁') && occPreview.includes('知行合一') && occPreview.includes('火 · 新岁'), occPreview);
    await occPicker.locator('.virtue-picker-confirm').click();
    await page.waitForFunction(() => !document.querySelector('.virtue-picker'));
    assert.ok((await occModal.locator('.virtue-field-set').innerText()).includes('知行合一'));
    // 自写词保护：在听竹写一个恰好等于爱琴海内置词的「力行」时，提示会整枚对位并禁用确认
    await occModal.locator('.virtue-field-open').click();
    const guardPicker = page.locator('.modal-panel').last();
    await guardPicker.locator('.virtue-picker').waitFor();
    await guardPicker.locator('.virtue-picker-custom input').fill('力行');
    await page.waitForTimeout(120);
    const guardWarn = await guardPicker.locator('.virtue-picker-warn').innerText();
    assert.ok(guardWarn.includes('力行') && guardWarn.includes('爱琴海') && guardWarn.includes('金 · 当行'), guardWarn);
    assert.equal(await guardPicker.locator('.virtue-picker-confirm').isDisabled(), true, '同名自写词不能保存');
    await guardPicker.getByRole('button', { name: '取消' }).click();
    await page.waitForFunction(() => !document.querySelector('.virtue-picker'));
    await occModal.locator('.btn-primary').click();
    await waitModalCount(page, 0);
    const occEntry = page.locator('.occasion-entry', { hasText: '和光同尘的一日' }).first();
    await occEntry.waitFor();
    const occChip = await occEntry.locator('.virtue-chip').innerText();
    assert.ok(occChip.includes('知行合一') && occChip.includes('火') && occChip.includes('新岁'), occChip);
    await clearToasts(page);
    step('纪念编辑器可设两级德性标签与自定义情境词，卡片显示「知行合一 · 火 · 新岁」');

    // 2. 待办：格物致知 · 水 · 澄怀
    await page.locator('.todos-section .add-btn').click();
    const todoModal = page.locator('.modal-panel').last();
    await todoModal.locator('.modal-title').waitFor();
    await todoModal.locator("input[id$='-title']").fill('把今日所思写成一页');
    await todoModal.locator('.virtue-field-open').click();
    const todoPicker = await pickVirtue(page, { path: 'thought', element: 'water' });
    const todoPreview = await todoPicker.locator('.virtue-picker-preview').innerText();
    assert.ok(todoPreview.includes('格物致知') && todoPreview.includes('水 · 澄怀'), todoPreview);
    await todoPicker.locator('.virtue-picker-confirm').click();
    await page.waitForFunction(() => !document.querySelector('.virtue-picker'));
    await todoModal.locator('.btn-primary').click();
    await waitModalCount(page, 0);
    const todoEntry = page.locator('.todo-entry', { hasText: '把今日所思写成一页' }).first();
    await todoEntry.waitFor();
    const todoChip = await todoEntry.locator('.virtue-chip').innerText();
    assert.ok(todoChip.includes('格物致知') && todoChip.includes('水') && todoChip.includes('澄怀'), todoChip);
    await clearToasts(page);
    step('待办编辑器可设两级德性标签，卡片显示「格物致知 · 水 · 澄怀」');

    // 2b. 再建一件待办「知行合一 · 金 · 当行」——切爱琴海应整枚对位为「伦理德性 · 火 · 力行」
    await page.locator('.todos-section .add-btn').click();
    const deedModal = page.locator('.modal-panel').last();
    await deedModal.locator('.modal-title').waitFor();
    await deedModal.locator("input[id$='-title']").fill('把明日之行做成一件');
    await deedModal.locator('.virtue-field-open').click();
    const deedPicker = await pickVirtue(page, { path: 'deed', element: 'metal' });
    const deedPreview = await deedPicker.locator('.virtue-picker-preview').innerText();
    assert.ok(deedPreview.includes('知行合一') && deedPreview.includes('金 · 当行'), deedPreview);
    const deedCounterpart = await deedPicker.locator('.virtue-picker-counterpart').innerText();
    assert.ok(deedCounterpart.includes('爱琴海') && deedCounterpart.includes('伦理德性') && deedCounterpart.includes('火 · 力行'), deedCounterpart);
    await deedPicker.locator('.virtue-picker-confirm').click();
    await page.waitForFunction(() => !document.querySelector('.virtue-picker'));
    await deedModal.locator('.btn-primary').click();
    await waitModalCount(page, 0);
    const deedEntry = page.locator('.todo-entry', { hasText: '把明日之行做成一件' }).first();
    await deedEntry.waitFor();
    const deedChip = await deedEntry.locator('.virtue-chip').innerText();
    assert.ok(deedChip.includes('知行合一') && deedChip.includes('金') && deedChip.includes('当行'), deedChip);
    const deedTitle = String(await deedEntry.locator('.virtue-chip').getAttribute('title'));
    assert.ok(deedTitle.includes('爱琴海：伦理德性 › 火 · 力行'), deedTitle);
    await clearToasts(page);
    step('待办可设「知行合一 · 金 · 当行」，选择器给出对位「伦理德性 · 火 · 力行」，悬停说明同显两主题');

    // 3. 日记：同一页（同一天）可插入两枚不同类别、不同元素的小印
    await page.locator('.diary-jump').click();
    await page.waitForSelector('.diary-board');
    await page.waitForSelector('.diary-editor');
    await page.locator('.diary-editor').click();
    await page.keyboard.type('今日写下两枚小印，一段属事，一段属思。');
    await page.locator('.diary-virtue-btn').first().click();
    const sealPicker1 = await pickVirtue(page, { path: 'deed', element: 'fire' });
    await sealPicker1.locator('.virtue-picker-confirm').click();
    await page.waitForFunction(() => !document.querySelector('.virtue-picker'));
    await page.locator('.diary-editor span[data-virtue-tag]').first().waitFor();
    await page.locator('.diary-virtue-btn').first().click();
    const sealPicker2 = await pickVirtue(page, { path: 'thought', element: 'water' });
    await sealPicker2.locator('.virtue-picker-confirm').click();
    await page.waitForFunction(() => !document.querySelector('.virtue-picker'));
    await page.waitForFunction(() => document.querySelectorAll('.diary-editor span[data-virtue-tag]').length === 2);
    const diaryText = await page.locator('.diary-editor').innerText();
    assert.ok(diaryText.includes('知行合一') && diaryText.includes('格物致知'), diaryText);
    assert.ok(diaryText.includes('初度') && diaryText.includes('澄怀'), diaryText);
    await page.locator('.diary-save').click();
    await page.waitForTimeout(700);
    await clearToasts(page);
    await page.screenshot({ path: path.join(artifacts, 'e2e-v16-diary.png') });
    await page.locator('.diary-close').click();
    await page.waitForSelector('.diary-board', { state: 'detached', timeout: 10000 });
    step('日记可按段自由插入多枚小印（知行合一·火·初度 / 格物致知·水·澄怀）并保存');

    // 4. 切换爱琴海：两级名随主题变为 伦理德性／理智德性；元素与情境词（用户内容）保留
    await page.locator('.top-action.theme-action').click();
    await waitForClass(page, '.culture-scene', 'aegean-scene');
    await page.waitForTimeout(500);
    const occChipGreek = await page.locator('.occasion-entry', { hasText: '和光同尘的一日' }).first().locator('.virtue-chip').innerText();
    assert.ok(occChipGreek.includes('伦理德性') && occChipGreek.includes('火') && occChipGreek.includes('新岁'), occChipGreek);
    const todoChipGreek = await page.locator('.todo-entry', { hasText: '把今日所思写成一页' }).first().locator('.virtue-chip').innerText();
    assert.ok(todoChipGreek.includes('理智德性') && todoChipGreek.includes('水') && todoChipGreek.includes('省察'), todoChipGreek);
    const deedChipGreek = await page.locator('.todo-entry', { hasText: '把明日之行做成一件' }).first().locator('.virtue-chip').innerText();
    assert.ok(deedChipGreek.includes('伦理德性') && deedChipGreek.includes('火') && deedChipGreek.includes('力行'), deedChipGreek);
    await page.locator('.diary-jump').click();
    await page.waitForSelector('.diary-board');
    await page.waitForFunction(() => document.querySelectorAll('.diary-editor span[data-virtue-tag]').length === 2);
    const diaryGreek = await page.locator('.diary-editor').innerText();
    assert.ok(diaryGreek.includes('伦理德性 · 火 · 出生'), diaryGreek);
    assert.ok(diaryGreek.includes('理智德性 · 水 · 省察'), diaryGreek);
    // 切主题只改显示解析：已存正文里的数据属性仍是听竹原元组
    const diaryDate = await page.locator('.diary-date-field input').inputValue();
    const storedHtml = await page.evaluate(async (day) => { const saved = await window.suishi.diary.get(day); return saved?.html ?? ''; }, diaryDate);
    assert.ok(storedHtml.includes('data-virtue-element="fire"') && storedHtml.includes('data-virtue-scene="初度"'), storedHtml);
    assert.ok(storedHtml.includes('data-virtue-element="water"') && storedHtml.includes('data-virtue-scene="澄怀"'), storedHtml);
    assert.ok(!storedHtml.includes('data-virtue-scene="出生"') && !storedHtml.includes('data-virtue-scene="省察"'), '切主题不改写已存属性');
    await page.locator('.diary-close').click();
    await page.waitForSelector('.diary-board', { state: 'detached', timeout: 10000 });
    await clearToasts(page);
    await page.screenshot({ path: path.join(artifacts, 'e2e-v16-greek.png') });
    step('切到爱琴海后内置小印整枚对位（金·当行→火·力行、火·初度→火·出生、水·澄怀→水·省察），自写词「新岁」原样保留，已存属性不变');

    // 5. 重开程序：三类标签都在，日记两枚小印仍在
    await page.reload();
    await page.waitForSelector('.calendar-card .day-cell.is-selected', { timeout: 30000 });
    await page.waitForTimeout(600);
    assert.ok((await page.locator('.occasion-entry', { hasText: '和光同尘的一日' }).first().locator('.virtue-chip').innerText()).includes('伦理德性'));
    assert.ok((await page.locator('.todo-entry', { hasText: '把今日所思写成一页' }).first().locator('.virtue-chip').innerText()).includes('理智德性'));
    const deedChipReloaded = await page.locator('.todo-entry', { hasText: '把明日之行做成一件' }).first().locator('.virtue-chip').innerText();
    assert.ok(deedChipReloaded.includes('伦理德性') && deedChipReloaded.includes('火') && deedChipReloaded.includes('力行'), deedChipReloaded);
    await page.locator('.diary-jump').click();
    await page.waitForSelector('.diary-board');
    await page.waitForFunction(() => document.querySelectorAll('.diary-editor span[data-virtue-tag]').length === 2);
    const diaryReloaded = await page.locator('.diary-editor').innerText();
    assert.ok(diaryReloaded.includes('伦理德性 · 火 · 出生') && diaryReloaded.includes('理智德性 · 水 · 省察'), diaryReloaded);
    await page.locator('.diary-close').click();
    await page.waitForSelector('.diary-board', { state: 'detached', timeout: 10000 });
    await clearToasts(page);
    await page.screenshot({ path: path.join(artifacts, 'e2e-v16-after-reload.png') });
    step('重开后纪念、待办、日记三处的德性标签与小印都保留，重开后整枚对位仍随当前主题显示');

    // 6. 切回听竹：内置小印整枚还原成原词；自写词始终原样
    await page.locator('.top-action.theme-action').click();
    await page.waitForFunction(() => { const el = document.querySelector('.culture-scene'); return Boolean(el) && !el.classList.contains('aegean-scene'); }, null, { timeout: 8000 });
    await page.waitForTimeout(500);
    const occChipBack = await page.locator('.occasion-entry', { hasText: '和光同尘的一日' }).first().locator('.virtue-chip').innerText();
    assert.ok(occChipBack.includes('知行合一') && occChipBack.includes('火') && occChipBack.includes('新岁'), occChipBack);
    const todoChipBack = await page.locator('.todo-entry', { hasText: '把今日所思写成一页' }).first().locator('.virtue-chip').innerText();
    assert.ok(todoChipBack.includes('格物致知') && todoChipBack.includes('水') && todoChipBack.includes('澄怀'), todoChipBack);
    const deedChipBack = await page.locator('.todo-entry', { hasText: '把明日之行做成一件' }).first().locator('.virtue-chip').innerText();
    assert.ok(deedChipBack.includes('知行合一') && deedChipBack.includes('金') && deedChipBack.includes('当行'), deedChipBack);
    await page.locator('.diary-jump').click();
    await page.waitForSelector('.diary-board');
    await page.waitForFunction(() => document.querySelectorAll('.diary-editor span[data-virtue-tag]').length === 2);
    const diaryBack = await page.locator('.diary-editor').innerText();
    assert.ok(diaryBack.includes('知行合一 · 火 · 初度') && diaryBack.includes('格物致知 · 水 · 澄怀'), diaryBack);
    await page.locator('.diary-close').click();
    await page.waitForSelector('.diary-board', { state: 'detached', timeout: 10000 });
    await clearToasts(page);
    await page.screenshot({ path: path.join(artifacts, 'e2e-v16-back-chinese.png') });
    step('切回听竹后内置小印整枚还原（金·当行、火·初度、水·澄怀），自写词「新岁」与已存数据保持原样');

    assert.deepEqual(pageErrors, [], '页面不应出现错误');
    console.log('E2E V1.6 PASS');
  } catch (error) {
    console.error('E2E V1.6 FAIL', error?.stack || error);
    try { console.error('--- diagnostics ---', await app?.firstWindow().then((p) => p.locator('body').innerText()).catch(() => '')); } catch {}
    process.exitCode = 1;
  } finally {
    if (app) await app.close().catch(() => {});
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
  }
})();
