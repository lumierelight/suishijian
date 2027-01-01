// 岁时笺 · 正式版 1.1 端到端验收：主题即世界观、定场、物候标记、日记与人物页。
// 仅使用临时 userData 与临时册页，不触碰正式数据。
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
    await page.waitForTimeout(45);
  }
}

async function waitForClass(page, selector, className) {
  await page.waitForFunction(
    ([target, wanted]) => document.querySelector(target)?.classList.contains(wanted),
    [selector, className],
    { timeout: 8000 }
  );
}

(async () => {
  const rootDir = path.resolve(__dirname, '..');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'suishijian-e2e-world-'));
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
    await page.locator('.welcome-kicker img').waitFor();
    const welcomeIcon = await page.locator('.welcome-kicker img').evaluate((image) => ({
      loaded: image.complete && image.naturalWidth >= 128,
      src: image.getAttribute('src')
    }));
    assert.equal(welcomeIcon.loaded, true, '欢迎页应显示与应用一致的正式版图标');
    await page.locator('.welcome-primary').click();
    await page.waitForSelector('.calendar-card .day-cell.is-selected', { timeout: 30000 });
    await page.waitForTimeout(450);

    // 补充要求：桌面悬浮小表盘默认开启，打开册页后自动出现。
    let widget = app.windows().find((candidate) => candidate.url().includes('widget.html'));
    if (!widget) widget = await app.waitForEvent('window', { timeout: 12000 });
    await widget.waitForLoadState('domcontentloaded');
    await widget.waitForSelector('.widget-shell .widget-day', { timeout: 15000 });
    assert.ok((await widget.locator('.widget-shell').innerText()).includes('岁时笺'));
    step('打开册页后桌面悬浮小表盘默认已在桌面，无需先到设置里手动开启');

    // 1. 中国 · 听竹：主句在上、每日一语在下、五行成为今日与日历的解释。
    await page.locator('.culture-scene.bamboo-scene').waitFor();
    const cnHero = (await page.locator('.quote-rail-tagline').innerText()).replace(/\s+/g, '');
    assert.ok(cnHero.includes('逝者如斯夫') && cnHero.includes('不舍昼夜'));
    assert.equal((await page.locator('.quote-hero-seal').innerText()).replace(/\s+/g, ''), '子在川上');
    assert.equal((await page.locator('.quote-hero-main').innerText()).replace(/\s+/g, ''), '逝者如斯夫，不舍昼夜。');
    const cnQuoteHead = (await page.locator('.quote-rail-daily-head').innerText()).trim();
    assert.ok(cnQuoteHead.includes('题签') && cnQuoteHead.includes('每页可换一句'));
    assert.equal(await page.locator('.quote-rail .element-step').count(), 5);
    const dayCells = await page.locator('.day-cell').count();
    assert.equal(await page.locator('.day-cell .cell-element').count(), dayCells, '每个日期格都应有四时物候的小字');
    assert.match(await page.locator('.day-cell .cell-element').first().getAttribute('title'), /当令/);
    const cnCurrent = (await page.locator('.element-step.is-current').getAttribute('aria-label')) ?? '';
    assert.match(cnCurrent, /水/);
    assert.ok((await page.locator('.quote-rail-keepers').innerText()).includes('羲和驭日'));
    assert.ok(await page.locator('.quote-rail-timefigure svg').isVisible());
    await page.locator('.element-step').filter({ hasText: '火' }).click();
    const cnFire = await page.locator('.element-lore.is-open').innerText();
    assert.ok(cnFire.includes('礼') && cnFire.includes('初度') && cnFire.includes('追远'), '火应对应礼、生日与追念，而不是装饰按钮');
    await clearToasts(page);
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(artifacts, 'formal-chinese.png') });

    // 2. 希腊 · 爱琴海：中文仍是主句，希腊原句与四根原词只在需要对照处出现。
    await page.locator('.theme-action').click();
    await waitForClass(page, '.culture-scene', 'aegean-scene');
    await page.waitForTimeout(500);
    const grHero = (await page.locator('.quote-rail-tagline').innerText()).replace(/\s+/g, ' ');
    assert.ok(grHero.includes('万物皆流逝，无物可常驻'));
    const grDaily = (await page.locator('.quote-copy').innerText()).replace(/\s+/g, ' ');
    assert.match(grDaily, /[\u4e00-\u9fff]/, '每日一语应为可读中文');
    assert.ok((await page.locator('.quote-rail-keepers').innerText()).includes('永恒时间'));
    const grRailText = await page.locator('.quote-rail').innerText();
    assert.match(grRailText, /\p{Script=Greek}/u, '爱琴海应在原句与概念处保留希腊语');
    assert.ok((await page.locator('.quote-hero-greek').innerText()).includes('Πάντα ῥεῖ'), '定场原句应显示在中文主句之下');
    assert.deepEqual(await page.locator('.element-step .element-greek').allTextContents(), ['πῦρ', 'ἀήρ', 'ὕδωρ', 'γαῖα']);
    assert.equal(await page.locator('.element-step .element-name').count(), 0, '元素大印只留一个中文字，不再重复小标题');
    assert.ok((await page.locator('.quote-rail-season').innerText()).includes('冬至后'), '爱琴海按二分二至分季（当前冬至后）');
    assert.equal(await page.locator('.quote-rail-timefigure .aion-figure').count(), 1);
    assert.equal(await page.locator('.quote-rail .element-step').count(), 4);
    assert.match(await page.locator('.season-compass-title').innerText(), /四根|τετράδα/);
    assert.equal(await page.locator('.day-cell .cell-element').count(), dayCells);
    const elementLabels = await page.locator('.cell-element').allTextContents();
    assert.equal(elementLabels.length, dayCells);
    assert.ok(elementLabels.every((label) => /[火气水土]/.test(label) && !/\p{Script=Greek}/u.test(label)), '月历格只标中文四根小印');
    await page.locator('.element-step').filter({ hasText: '火' }).click();
    const grFire = await page.locator('.element-lore.is-open').innerText();
    assert.ok(grFire.includes('诞辰') && grFire.includes('热望'), '火应落实为希腊式的热望与诞辰，而不是装饰按钮');
    await page.locator('.element-step').filter({ hasText: '水' }).click();
    assert.ok((await page.locator('.element-lore.is-open').innerText()).includes('心迹'));
    await clearToasts(page);
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(artifacts, 'formal-greek.png') });
    step('听竹五行五常按四立分季、爱琴海四根四德按二分二至分季；希腊语在元素、原句与概念处有分寸地出现');

    // 3. 希腊 · 独立心迹：工具栏、题签、箴言、提示全部换成同一文化语气。
    const themeQuoteTitle = await page.locator('.quote-copy').getAttribute('title');
    await page.locator('.quote-cycle').click();
    await page.waitForFunction((previous) => (document.querySelector('.quote-copy')?.getAttribute('title') ?? '') !== previous, themeQuoteTitle);
    await page.locator('.quote-like').click();
    await waitForClass(page, '.quote-like', 'is-liked');
    await page.locator('.diary-action').click();
    await page.locator('.diary-board').waitFor();
    const diaryText = await page.locator('.diary-board').innerText();
    assert.ok(diaryText.includes('心迹') && diaryText.includes('省察'));
    assert.ok(diaryText.includes('幸福'));
    assert.ok((await page.locator('.diary-ribbon-blocks').innerText()).includes('章法'));
    const diaryForms = await page.locator('.diary-ribbon-forms').innerText();
    assert.ok(diaryForms.includes('着重') && diaryForms.includes('还素') && diaryForms.includes('留存这一页'));
    assert.equal(await page.locator('.diary-prompt-strip').count(), 0);
    const diaryGuide = await page.locator('.diary-board').innerText();
    assert.ok(diaryGuide.includes('德性小印'));
    await page.locator('.diary-close').click();
    await clearToasts(page);
    step('希腊主题的日记不是换成蓝皮的中文日记：章法、着重、还素、心迹、省察与德性小印都进入写作流程');

    // 4. 友爱与人物：以柏拉图的灵魂三分作卷首，理性、血气、欲求各有分寸。
    const peopleAction = page.locator('.top-action').filter({ hasText: /友爱与人物/ });
    await peopleAction.click();
    await page.locator('.modal-title', { hasText: /友爱与人物/ }).waitFor();
    assert.equal(await page.locator('.soul-scene-greek .soul-mark').count(), 3);
    const friendship = await page.locator('.soul-scene-greek').innerText();
    assert.ok(friendship.includes('理性') && friendship.includes('血气') && friendship.includes('欲求'));
    assert.ok(friendship.includes('灵魂'));
    assert.ok(friendship.includes('Ψυχή') && friendship.includes('λόγος') && friendship.includes('θυμός') && friendship.includes('ἐπιθυμία'), '灵魂三分概念应带回希腊原词');
    assert.ok(friendship.includes('柏拉图') && friendship.includes('理想国'), '灵魂三分的署名与出处应为柏拉图《理想国》');
    assert.equal(await page.locator('.sage-cards').count(), 0, '不应再把三位哲学家列成卡片列表');
    await page.locator('.soul-scene-greek').scrollIntoViewIfNeeded();
    await clearToasts(page);
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(artifacts, 'formal-greek-people.png') });
    await page.locator('.modal-panel .modal-close').click();
    await page.waitForFunction(() => !document.querySelector('.modal-panel'));
    step('希腊人物页以三重灵魂活动开卷：中文解释旁带 Ψυχή、λόγος、θυμός、ἐπιθυμία 原词');

    // 5. 纪念与待办：连编辑弹层的语汇、提示和祝福都随主题改变。
    await page.locator('.occasions-section .add-btn').click();
    await page.locator('.modal-title').waitFor();
    const occasionModal = await page.locator('.modal-panel').innerText();
    assert.ok(occasionModal.includes('所记之事') || occasionModal.includes('诞辰'));
    assert.ok(occasionModal.includes('诞辰') && occasionModal.includes('追念'));
    assert.ok(await page.getByLabel(/与谁同行/).isVisible(), '希腊主题的关联选择应称“与谁同行”而不是“与谁有关”');
    await page.locator('.modal-panel .modal-close').click();
    await page.waitForFunction(() => !document.querySelector('.modal-panel'));
    await clearToasts(page);
    step('希腊主题的纪念编辑与关联对象使用同一世界观语汇（诞辰、追念、所记之事、与谁同行）');

    // 6. 任务栏/托盘使用与欢迎页相同的正式图标。
    // 打包后 appPath 位于 app.asar 内；由 Electron 主进程的 fs 读归档，
    // 才能同时覆盖开发运行与绿色/安装后的打包程序。
    const iconInfo = await app.evaluate(({ app: electronApp, nativeImage }) => {
      const fs = process.getBuiltinModule('node:fs');
      const path = process.getBuiltinModule('node:path');
      const assetsDir = path.join(electronApp.getAppPath(), 'assets');
      const iconPaths = {
        png: path.join(assetsDir, 'icon.png'),
        ico: path.join(assetsDir, 'icon.ico'),
        tray: path.join(assetsDir, 'tray.png')
      };
      return {
        assetsDir,
        exists: Object.fromEntries(Object.entries(iconPaths).map(([key, value]) => [key, fs.existsSync(value)])),
        icoSize: fs.existsSync(iconPaths.ico) ? fs.statSync(iconPaths.ico).size : 0,
        trayDecoded: !nativeImage.createFromPath(iconPaths.tray).isEmpty()
      };
    });
    for (const [name, exists] of Object.entries(iconInfo.exists)) {
      assert.ok(exists, `图标文件缺失: ${path.join(iconInfo.assetsDir, name === 'tray' ? 'tray.png' : name === 'ico' ? 'icon.ico' : 'icon.png')}`);
    }
    assert.equal(iconInfo.trayDecoded, true, '托盘图标应可由 Electron 正常解码');
    assert.ok(iconInfo.icoSize > 10000, 'Windows 任务栏与快捷方式图标应为多尺寸 ICO');
    step('任务栏、托盘与窗口共用一套新的正式图标，欢迎页也加载同一图标');

    assert.deepEqual(pageErrors, [], `页面不应有运行错误: ${pageErrors.join(' | ')}`);
    console.log('E2E WORLD PASS — 6 组主题世界观验收全部通过');
  } catch (error) {
    console.error('E2E WORLD FAILED', error);
    process.exitCode = 1;
  } finally {
    if (app) await app.close().catch(() => undefined);
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})();
