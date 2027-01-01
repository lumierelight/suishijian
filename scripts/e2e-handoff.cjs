// 岁时笺 · 「AI 交接」（设置 → AI 交接）端到端验收。
// 仅使用临时 userData 与临时册页（示例册，虚构资料），不触碰正式册页。
const { _electron: electron } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

function step(name) { console.log(`  ✓ ${name}`); }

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

async function waitForFile(file, timeoutMs = 8000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (fs.existsSync(file) && fs.statSync(file).size > 100) return true;
    await new Promise((resolve) => setTimeout(resolve, 80));
  }
  return false;
}

(async () => {
  const rootDir = path.resolve(__dirname, '..');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'suishijian-e2e-handoff-'));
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
    await page.waitForTimeout(450);

    const boot = await page.evaluate(() => window.suishi.bootstrap());
    assert.ok(boot && boot.vault && boot.vault.people.length > 0, '示例册应已打开');
    const demoName = boot.vault.people[0].name;
    const demoVaultPath = boot.vault.path;
    assert.ok(demoVaultPath && demoVaultPath.includes(tmp), '示例册应位于临时目录');
    step('临时示例册已打开（不发生任何正式数据读写）');

    await page.locator('button.top-action[title="藏册与设置"]').click();
    await page.locator('[data-testid="ai-handoff"]').waitFor({ state: 'attached', timeout: 8000 });
    const section = page.locator('[data-testid="ai-handoff"]');
    await section.scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);
    assert.ok((await section.innerText()).includes('AI 交接'));
    assert.equal(await page.locator('[data-testid="handoff-copy"]').count(), 1);
    assert.equal(await page.locator('[data-testid="handoff-export"]').count(), 1);
    step('设置页出现「AI 交接」分区：复制 / 导出按钮与隐私说明');

    await page.locator('[data-testid="handoff-copy"]').click();
    await page.waitForFunction(() => { const t = document.querySelector('.toast-stack'); return !!(t && t.textContent && t.textContent.includes('AI 交接说明已复制')); }, null, { timeout: 8000 });
    const copied = await app.evaluate(({ clipboard }) => clipboard.readText());
    assert.ok(copied.length > 2500, '交接说明应是一份完整 Markdown');
    for (const needle of ['# 岁时笺 · AI 交接说明', '## 2. 已实现的功能', '## 3. 硬约束与设计原则', 'schema = 10', 'formatVersion = 3', 'src/main/data/vault.ts', 'npm.cmd test', 'suishijian-handoff:begin']) assert.ok(copied.includes(needle), '剪贴板交接说明缺少：' + needle);
    assert.ok(copied.includes('不包含姓名、备注、日记正文、照片'), '应有隐私声明');
    assert.ok(copied.includes('未包含（交接时未勾选'), '默认不应包含册页路径');
    assert.ok(!copied.includes(demoName), '交接说明默认不应包含示例人物姓名：' + demoName);
    assert.ok(copied.includes('| 人物 people |'), '应包含只读计数表');
    step('复制交接说明：剪贴板得到完整 Markdown，含约定/架构/计数，默认不含册页路径与人物姓名');
    await clearToasts(page);

    // 勾选「包含本机册页文件路径」后再复制：只多一行路径，仍不含人名。
    await page.locator('[data-testid="ai-handoff"] input[type="checkbox"]').check();
    await page.locator('[data-testid="handoff-copy"]').click();
    await page.waitForFunction(() => { const t = document.querySelector('.toast-stack'); return !!(t && t.textContent && t.textContent.includes('AI 交接说明已复制')); }, null, { timeout: 8000 });
    const copiedWithPath = await app.evaluate(({ clipboard }) => clipboard.readText());
    assert.ok(copiedWithPath.includes(demoVaultPath), '勾选后应包含本机册页路径');
    assert.ok(copiedWithPath.includes('"pathIncluded": true'));
    assert.ok(!copiedWithPath.includes(demoName), '即使包含路径，也不应包含人物姓名');
    step('勾选“包含本机册页文件路径”：只多出路径，仍不含个人内容');
    await clearToasts(page);

    // 截图：设置里的「AI 交接」分区。
    await page.locator('[data-testid="ai-handoff"]').scrollIntoViewIfNeeded();
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(artifacts, 'formal-ai-handoff.png') });
    step('已截图 artifacts/formal-ai-handoff.png');

    // 导出为 Markdown：先取消勾选（恢复不含路径），Stub 保存对话框，再读回文件。
    await page.locator('[data-testid="ai-handoff"] input[type="checkbox"]').uncheck();
    const exportPath = path.join(tmp, '岁时笺-AI交接-e2e.md');
    await app.evaluate(({ dialog }, target) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: target }); }, exportPath);
    await page.locator('[data-testid="handoff-export"]').click();
    await page.waitForFunction(() => { const t = document.querySelector('.toast-stack'); return !!(t && t.textContent && t.textContent.includes('AI 交接说明已导出')); }, null, { timeout: 8000 });
    assert.equal(await waitForFile(exportPath), true, '导出的交接说明文件应已写出');
    const exported = fs.readFileSync(exportPath, 'utf8');
    for (const needle of ['# 岁时笺 · AI 交接说明', '当前主题：听竹（chinese）', '未包含（交接时未勾选', 'suishijian-handoff:end']) assert.ok(exported.includes(needle), '导出文件缺少：' + needle);
    assert.ok(!exported.includes(demoName), '导出文件不应包含示例人物姓名');
    step('导出为 Markdown：保存对话框落盘、内容与剪贴板版一致且不含人物姓名');
    await clearToasts(page);

    // 爱琴海主题下分区同样存在（只换显示，不改数据）。
    await page.locator('.modal-panel .modal-close').first().click();
    await page.locator('.theme-action').click();
    await page.waitForTimeout(350);
    await page.locator('button.top-action[title="册页与设置"]').click();
    await page.locator('[data-testid="ai-handoff"]').waitFor({ state: 'attached', timeout: 8000 });
    await page.locator('[data-testid="ai-handoff"]').scrollIntoViewIfNeeded();
    await page.locator('[data-testid="handoff-copy"]').click();
    await page.waitForFunction(() => { const t = document.querySelector('.toast-stack'); return !!(t && t.textContent && t.textContent.includes('AI 交接说明已复制')); }, null, { timeout: 8000 });
    const greek = await app.evaluate(({ clipboard }) => clipboard.readText());
    assert.ok(greek.includes('当前主题：爱琴海（greek）'), '切换主题后交接说明应反映当前主题');
    step('切到爱琴海后：设置页仍有「AI 交接」，交接说明的当前主题变为爱琴海（greek）');
  } finally {
    assert.deepEqual(pageErrors, [], '不应出现页面错误：' + pageErrors.join(' | '));
    if (app) await app.close().catch(() => undefined);
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
  }
  console.log('E2E_AI_HANDOFF_OK');
})().catch((error) => { console.error('E2E_AI_HANDOFF_FAILED'); console.error(error); process.exitCode = 1; });
