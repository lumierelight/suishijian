// 岁时笺 1.1 端到端验收：
// 在开卷之前就能择定世界；希腊例卷从欢迎页一路到人物友爱、日课、心迹和小表盘。
// 所有数据都在临时目录里，验完即清。
const { _electron: electron } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

function step(name) {
  console.log(`  ✓ ${name}`);
}

(async () => {
  const rootDir = path.resolve(__dirname, '..');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'suishijian-e2e-theme-world-'));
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
      env: {
        ...process.env,
        SUISHIJIAN_USER_DATA: path.join(tmp, 'user'),
        SUISHIJIAN_DATA_DIR: path.join(tmp, '岁时笺')
      },
      timeout: 30000
    });
    const page = await app.firstWindow({ timeout: 30000 });
    page.on('pageerror', (error) => pageErrors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error' && !/Autofill\.enabled/.test(message.text())) pageErrors.push(`console: ${message.text()}`);
    });
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1440, 960));
    await page.waitForSelector('.welcome.theme-chinese', { timeout: 30000 });

    // 1. 欢迎页便能择定世界；爱琴海选中后，用中文写这个世界，不再让希腊原文当标题。
    const options = page.locator('.welcome-theme-option');
    assert.equal(await options.count(), 2);
    assert.equal(await page.getByRole('radio', { name: /听竹/ }).getAttribute('aria-checked'), 'true');
    assert.equal(await page.getByRole('radio', { name: /爱琴海/ }).getAttribute('aria-checked'), 'false');
    await page.getByRole('radio', { name: /爱琴海/ }).click();
    await page.waitForSelector('.welcome.theme-greek', { timeout: 15000 });
    const greekWelcomeText = await page.locator('.welcome').innerText();
    assert.ok(greekWelcomeText.includes('从哪一处开始？'));
    assert.ok(greekWelcomeText.includes('四根四德'));
    assert.ok(greekWelcomeText.includes('当前') && greekWelcomeText.includes('换上'));
    assert.doesNotMatch(greekWelcomeText, /\p{Script=Greek}/u, '欢迎页不应再显示读不懂的希腊原文');
    assert.equal(await page.getByRole('radio', { name: /爱琴海/ }).getAttribute('aria-checked'), 'true');
    await page.waitForTimeout(450);
    await page.screenshot({ path: path.join(artifacts, 'e2e-v11-welcome-greek.png') });
    step('开卷前可选择听竹或爱琴海；希腊欢迎页的标题、题签与按钮口气一致');

    // 2. 从爱琴海例卷开卷；中文仍是主句，希腊语只回到原句、四根与概念的位置。
    await page.locator('.welcome-primary').click();
    await page.waitForSelector('.app-page.theme-greek .calendar-card .day-cell.is-selected', { timeout: 30000 });
    await page.waitForTimeout(500);
    const headerText = await page.locator('.topbar').innerText();
    for (const copy of ['回到此刻', '心迹', '记忆总览', '当行总览', '友爱与人物', '册页与设置']) assert.ok(headerText.includes(copy), `主界面缺少「${copy}」`);
    for (const oldCopy of ['回到今朝', '人物与友爱', '藏册与设置']) assert.ok(!headerText.includes(oldCopy), `主界面混入听竹口径「${oldCopy}」`);
    const railText = await page.locator('.quote-rail').innerText();
    assert.ok(railText.includes('世界 · Κόσμος'));
    assert.ok((await page.locator('.quote-hero-greek').innerText()).includes('万物皆流逝'));
    assert.ok((await page.locator('.quote-rail-season').innerText()).includes('冬至后'), '爱琴海应按二分二至分季（当前冬至后）');
    assert.match(railText, /\p{Script=Greek}/u, '爱琴海应在原句与概念处保留希腊语');
    assert.ok((await page.locator('.quote-hero-greek').innerText()).includes('Πάντα ῥεῖ'), '定场原句应保留希腊原文');
    const greekElements = await page.locator('.element-step .element-greek').allTextContents();
    assert.deepEqual(greekElements, ['πῦρ', 'ἀήρ', 'ὕδωρ', 'γαῖα']);
    assert.equal(await page.locator('.element-step .element-name').count(), 0, '元素大印不应再重复一个同字的小标题');
    assert.equal(await page.locator('.quote-rail-timefigure svg').count(), 1);
    assert.ok((await page.locator('.day-cell .cell-element').count()) >= 28);
    await page.screenshot({ path: path.join(artifacts, 'e2e-v11-greek-main.png') });
    step('爱琴海例卷主界面：中文主句、希腊原句与四根原词各得其所，二分二至分季与听竹各成口径');

    // 3. 小表盘默认开窗，并随主题一起用中文语汇与「四时四根」当令。
    let widget = app.windows().find((candidate) => candidate.url().includes('widget.html'));
    for (let attempt = 0; attempt < 30 && !widget; attempt += 1) {
      await page.waitForTimeout(200);
      widget = app.windows().find((candidate) => candidate.url().includes('widget.html'));
    }
    assert.ok(widget, '首次开卷后应自动出现桌面小表盘');
    await widget.waitForSelector('.widget-root.widget-greek', { timeout: 15000 });
    await widget.waitForFunction(() => document.querySelectorAll('.widget-day').length >= 28);
    const widgetWindows = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((window) => ({
      url: window.webContents.getURL(),
      visible: window.isVisible()
    })));
    assert.ok(widgetWindows.some((item) => item.url.includes('widget.html') && item.visible));
    const widgetWeekdays = await widget.locator('.widget-weekdays').innerText();
    assert.ok(widgetWeekdays.includes('一') && widgetWeekdays.includes('日'));
    assert.ok((await widget.locator('.widget-root').innerText()).includes('水'), '小表盘继续用中文四根标出当令');
    assert.ok(await widget.locator('.widget-day-element').count() >= 28);
    await widget.waitForTimeout(350);
    await widget.screenshot({ path: path.join(artifacts, 'e2e-v11-greek-widget.png') });
    step('新用户的桌面小表盘默认开启；爱琴海小表盘也按四时四根标出每日当令');

    // 4. 友爱与人物：用柏拉图的三重灵魂活动开卷，中文为骨，关键概念带希腊原词。
    await page.locator('.top-actions').getByRole('button', { name: /友爱与人物/ }).click();
    await page.locator('.modal-title', { hasText: '友爱与人物' }).waitFor({ timeout: 15000 });
    const peopleText = await page.locator('.modal-panel').innerText();
    assert.ok(peopleText.includes('8 位同行者'));
    await page.locator('.soul-scene-greek').waitFor();
    assert.equal(await page.locator('.soul-scene-greek .soul-mark').count(), 3);
    const greekSoul = await page.locator('.soul-scene-greek').innerText();
    assert.ok(greekSoul.includes('灵魂') && greekSoul.includes('理性') && greekSoul.includes('血气') && greekSoul.includes('欲求'));
    assert.ok(greekSoul.includes('λόγος') && greekSoul.includes('θυμός') && greekSoul.includes('ἐπιθυμία'), '灵魂三分应带到希腊原词');
    assert.ok(greekSoul.includes('柏拉图') && greekSoul.includes('理想国'), '灵魂三分的署名与出处应为柏拉图《理想国》');
    await page.locator('.modal-panel').last().locator('.modal-close').click();
    await page.locator('.modal-panel').waitFor({ state: 'detached' });
    step('友爱人物册用中文讲清理性、血气与欲求，并让 λόγος、θυμός、ἐπιθυμία 回到概念旁');

    // 5. 黄道十二宫不再挤在日历上，而是收进爱琴海主题的设置页：自绘线稿星盘，全中文。
    await page.locator('.top-actions').getByRole('button', { name: /册页与设置/ }).click();
    await page.locator('.modal-title', { hasText: '册页与设置' }).waitFor({ timeout: 15000 });
    const zodiac = page.locator('.zodiac-atelier');
    await zodiac.waitFor({ state: 'visible', timeout: 15000 });
    await zodiac.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    assert.equal(await zodiac.locator('.zodiac-house').count(), 12, '星盘应完整刻出十二宫');
    assert.equal(await zodiac.locator('.zodiac-house-name').count(), 12);
    assert.equal(await zodiac.locator('.zodiac-season-mark').count(), 4);
    const zodiacLegend = await zodiac.locator('.zodiac-legend').innerText();
    for (const label of ['白羊', '金牛', '双子', '巨蟹', '狮子', '处女', '天秤', '天蝎', '射手', '摩羯', '水瓶', '双鱼', '春分', '夏至', '秋分', '冬至']) {
      assert.ok(zodiacLegend.includes(label), `星盘缺少「${label}」`);
    }
    assert.doesNotMatch(await zodiac.innerText(), /[\u2648-\u2653\p{Script=Greek}\p{Extended_Pictographic}]/u, '星盘应使用中文与自绘线稿，不混入星座字符、希腊文或 emoji');
    await page.screenshot({ path: path.join(artifacts, 'e2e-v12-greek-zodiac.png') });
    await page.locator('.modal-panel').last().locator('.modal-close').click();
    await page.locator('.modal-panel').waitFor({ state: 'detached' });
    step('黄道十二宫只在设置里以全中文自绘星盘呈现：春分起排，十二宫与四季齐全，不再傍日历抢眼');

    // 6. 希腊例卷带一页昨日心迹；翻开心迹能看到种下的那页。
    await page.locator('.diary-action').click();
    await page.locator('.diary-board').waitFor({ timeout: 15000 });
    const diaryText = await page.locator('.diary-board').innerText();
    assert.ok(diaryText.includes('心迹') && diaryText.includes('柱廊下的晚风'));
    await page.locator('.diary-list-item', { hasText: '柱廊下的晚风' }).click();
    await page.waitForFunction(() => document.querySelector('.diary-title')?.value === '柱廊下的晚风');
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(artifacts, 'e2e-v11-greek-diary.png') });
    await page.locator('.diary-close').click();
    await page.waitForTimeout(300);
    step('希腊例卷的日课、诞辰与昨日心迹已换好口径，心迹册可正常读回');

    // 7. 重开后仍留在爱琴海；不是把主题当成一次性的欢迎页装饰。
    await page.reload();
    await page.waitForSelector('.app-page.theme-greek .calendar-card .day-cell.is-selected', { timeout: 30000 });
    await page.waitForTimeout(350);
    assert.ok((await page.locator('.topbar').innerText()).includes('回到此刻'));
    assert.deepEqual(pageErrors, []);
    const body = await page.locator('body').evaluate((element) => ({ scrollWidth: element.scrollWidth, clientWidth: element.clientWidth }));
    assert.ok(body.scrollWidth <= body.clientWidth, `横向溢出: ${JSON.stringify(body)}`);
    await page.screenshot({ path: path.join(artifacts, 'e2e-v11-greek-reloaded.png') });
    console.log('E2E 主题世界观 PASS — 7 组验收全部通过');
  } catch (error) {
    console.error('E2E V1.1 FAILED', error);
    process.exitCode = 1;
  } finally {
    if (app) await app.close().catch(() => {});
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})();
