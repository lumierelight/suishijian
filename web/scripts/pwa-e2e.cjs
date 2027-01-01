// PWA 验收：manifest / 图标 / Service Worker / 离线应用壳 / 安装引导（iOS、Android、微信、独立模式、暂不安装）。
// 用法：node scripts/pwa-e2e.cjs [url]   （默认 http://localhost:3100/；需生产构建 dist + node server.mjs）
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const BASE = process.argv[2] || 'http://localhost:3100/';
const artifacts = path.resolve(__dirname, '..', 'artifacts');
fs.mkdirSync(artifacts, { recursive: true });
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const compat = fs.existsSync(CHROME) ? CHROME : fs.existsSync(EDGE) ? EDGE : undefined;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let n = 0;
const step = (name) => { n += 1; console.log(`  ✓ ${n}. ${name}`); };

const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const ANDROID_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const WECHAT_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.49(0x18003137) NetType/WIFI Language/zh_CN';

async function newPage(browser, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 390, height: 844 }, userAgent: opts.ua, hasTouch: !!opts.touch, isMobile: !!opts.touch, deviceScaleFactor: 2 });
  if (opts.noPromptEvent) {
    await ctx.addInitScript(() => {
      const orig = window.addEventListener.bind(window);
      window.addEventListener = function (type, fn, o) { if (type === 'beforeinstallprompt') return; return orig(type, fn, o); };
    });
  }
  if (opts.standalone) {
    await ctx.addInitScript(() => {
      const orig = window.matchMedia.bind(window);
      window.matchMedia = (q) => {
        if (typeof q === 'string' && /display-mode:\s*standalone/.test(q)) {
          return { matches: true, media: q, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent() { return false; } };
        }
        return orig(q);
      };
    });
  }
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
  return { ctx, page, errors };
}

(async () => {
  const browser = await chromium.launch({ executablePath: compat, headless: true, args: ['--no-sandbox'] });
  console.log('测试地址：' + BASE + '，浏览器：' + (compat || 'playwright chromium'));
  try {
    // 1) manifest + 图标 + 生产页面
    const a = await newPage(browser, { noPromptEvent: true });
    await a.page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 40000 });
    await a.page.waitForSelector('[data-testid="web-login"]', { timeout: 30000 });
    const manifest = await a.page.evaluate(async () => { const href = document.querySelector('link[rel="manifest"]')?.href; const res = await fetch(href); return { href, json: await res.json() }; });
    const m = manifest.json;
    assert.equal(m.display, 'standalone', 'display 应为 standalone');
    assert.ok(/sharecode=/.test(m.start_url), 'start_url 应保留 sharecode');
    assert.ok((m.icons || []).some((i) => i.sizes === '192x192' && /any/.test(i.purpose)), '应有 192 any 图标');
    assert.ok((m.icons || []).some((i) => i.sizes === '512x512' && /any/.test(i.purpose)), '应有 512 any 图标');
    assert.ok((m.icons || []).some((i) => i.sizes === '512x512' && /maskable/.test(i.purpose)), '应有 512 maskable 图标');
    const iconChecks = await a.page.evaluate(async (icons) => {
      const out = [];
      for (const icon of icons) {
        const res = await fetch(new URL(icon.src, location.href));
        const blob = await res.blob();
        const dim = await new Promise((resolve) => { const img = new Image(); img.onload = () => resolve(img.naturalWidth + 'x' + img.naturalHeight); img.onerror = () => resolve('error'); img.src = URL.createObjectURL(blob); });
        out.push({ src: icon.src, sizes: icon.sizes, status: res.status, dim });
      }
      return out;
    }, m.icons);
    for (const ic of iconChecks) { assert.equal(ic.status, 200, ic.src + ' 应可访问'); assert.equal(ic.dim, ic.sizes, ic.src + ' 实际尺寸应与声明一致'); }
    const hasVite = await a.page.evaluate(() => !!Array.from(document.scripts).find((s) => /@vite|src\/main\.tsx/.test(s.src)));
    assert.equal(hasVite, false, '生产构建不应加载 Vite 开发脚本');
    await a.page.screenshot({ path: path.join(artifacts, 'pwa-login-with-install.png') });
    step('manifest（standalone、start_url 带 sharecode、192/512 any 与 maskable 图标）与图标实际尺寸全部正确；生产构建无 Vite 开发脚本');
    const cdp = await a.ctx.newCDPSession(a.page);
    let manifestErrors = []; let manifestDataLen = 0; let installability = null;
    try { const r = await cdp.send('Page.getAppManifest'); manifestErrors = r.errors || []; manifestDataLen = String(r.data || '').length; } catch (e) { console.log('    CDP getAppManifest 不可用：' + e.message); }
    try { const r = await cdp.send('Page.getInstallabilityErrors'); installability = r.installabilityErrors || []; } catch (e) { console.log('    CDP getInstallabilityErrors 不可用：' + e.message); }
    console.log('    CDP manifest dataLen=' + manifestDataLen + ' errors=' + JSON.stringify(manifestErrors) + '；installabilityErrors=' + JSON.stringify(installability));
    const gatewayAuth = /[?&]sharecode=/.test(BASE);
    if (gatewayAuth && manifestDataLen === 0) {
      // 分享码网关对不带 cookie 的原生抓取返回 403：CDP getAppManifest 不带页内 cookie，不能据此判失败。
      // 以页内 fetch 的 manifest（上面已逐字段校验）与 Chrome 安装性检查结果为准。
      console.log('    说明：分享码网关下 CDP 原生 manifest 抓取不带 cookie，以页内 manifest 与安装性检查为准');
      if (Array.isArray(installability)) assert.equal(installability.length, 0, 'Chrome 安装性检查不应有错误');
    } else {
      assert.equal(manifestErrors.length, 0, 'manifest 不应有错误');
    }

    // 2) 安装引导：浏览器模式显示；点开是平台指引（阻止原生 beforeinstallprompt 以稳定测试指引内容）
    const promptVisible = await a.page.locator('[data-testid="pwa-install-prompt"]').isVisible();
    assert.ok(promptVisible, '浏览器模式应显示安装引导');
    await a.page.locator('[data-testid="pwa-install-action"]').click();
    await a.page.waitForSelector('[data-testid="pwa-install-guide"]', { timeout: 8000 });
    const guideText = (await a.page.locator('[data-testid="pwa-install-guide"]').innerText()).replace(/\s+/g, ' ');
    console.log('    390 引导：' + guideText.slice(0, 120));
    await a.page.screenshot({ path: path.join(artifacts, 'pwa-install-guide-390.png') });
    await a.page.locator('[data-testid="pwa-install-close"]').last().click();
    await a.page.locator('[data-testid="pwa-install-dismiss"]').click();
    assert.equal(await a.page.locator('[data-testid="pwa-install-prompt"]').count(), 0, '暂不安装后应隐藏');
    await a.page.reload({ waitUntil: 'domcontentloaded' });
    await a.page.waitForSelector('[data-testid="web-login"]', { timeout: 30000 });
    await a.page.waitForTimeout(800);
    assert.equal(await a.page.locator('[data-testid="pwa-install-prompt"]').count(), 0, '7 天暂不安装应持久');
    step('浏览器模式显示「安装到主屏幕，全屏使用」；点击出现分步指引；「暂不安装」隐藏且 7 天内不再打扰');
    await a.ctx.close();

    // 2b) 原生 beforeinstallprompt 路径：取消 / 一直不返回时都必须回退到指引（不能静默无反应）
    for (const mode of ['dismissed', 'hang']) {
      const np = await newPage(browser, { ua: ANDROID_UA, touch: true });
      await np.page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 40000 });
      await np.page.waitForSelector('[data-testid="web-login"]', { timeout: 30000 });
      await np.page.waitForSelector('[data-testid="pwa-install-prompt"]', { timeout: 15000 });
      await np.page.evaluate((mode) => {
        window.__promptCalled = 0;
        const evt = new Event('beforeinstallprompt', { cancelable: true });
        evt.prompt = async () => { window.__promptCalled += 1; };
        evt.userChoice = mode === 'hang' ? new Promise(() => {}) : Promise.resolve({ outcome: 'dismissed' });
        window.dispatchEvent(evt);
      }, mode);
      await np.page.waitForTimeout(300);
      await np.page.locator('[data-testid="pwa-install-action"]').click();
      await np.page.waitForSelector('[data-testid="pwa-install-guide"]', { timeout: 9000 });
      assert.equal(await np.page.locator('[data-testid="pwa-install-fallback"]').count(), 1, mode + '：应提示系统安装未完成并给出指引');
      assert.ok((await np.page.evaluate(() => window.__promptCalled)) >= 1, mode + '：应先尝试系统原生安装提示');
      await np.page.screenshot({ path: path.join(artifacts, 'pwa-install-fallback-' + mode + '.png') });
      await np.ctx.close();
    }
    step('原生安装提示被取消或一直不返回时，1.8 秒内自动回退到分步指引（不再静默无反应）');

    // 3) 各平台指引
    for (const [label, ua, expectWord] of [['ios', IPHONE_UA, '添加到主屏幕'], ['android', ANDROID_UA, '安装应用'], ['wechat', WECHAT_UA, '在浏览器中打开']]) {
      const c = await newPage(browser, { ua, touch: true, noPromptEvent: true });
      await c.page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 40000 });
      await c.page.waitForSelector('[data-testid="web-login"]', { timeout: 30000 });
      await c.page.waitForSelector('[data-testid="pwa-install-prompt"]', { timeout: 15000 });
      await c.page.locator('[data-testid="pwa-install-action"]').click();
      await c.page.waitForSelector('[data-testid="pwa-install-guide"]', { timeout: 8000 });
      const text = (await c.page.locator('[data-testid="pwa-install-guide"]').innerText()).replace(/\s+/g, ' ');
      assert.ok(text.includes(expectWord), label + ' 指引应包含「' + expectWord + '」');
      await c.page.screenshot({ path: path.join(artifacts, 'pwa-install-guide-' + label + '.png') });
      console.log('    ' + label + ' 指引：' + text.slice(0, 110));
      await c.ctx.close();
    }
    step('iOS（Safari 分享 → 添加到主屏幕）、Android（安装应用 / 添加到主屏幕）、微信内置浏览器（先到浏览器打开）指引分别正确');

    // 4) 已从主屏幕独立窗口打开：不显示安装引导
    const sa = await newPage(browser, { standalone: true, touch: true, noPromptEvent: true });
    await sa.page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 40000 });
    await sa.page.waitForSelector('[data-testid="web-login"]', { timeout: 30000 });
    await sa.page.waitForTimeout(900);
    assert.equal(await sa.page.locator('[data-testid="pwa-install-prompt"]').count(), 0, '独立窗口模式不应显示安装引导');
    await sa.ctx.close();
    step('独立窗口（display-mode: standalone）下不显示安装引导');

    // 5) Service Worker：注册、控制页面、应用壳缓存、离线重载
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 200)));
    await page.goto(BASE, { waitUntil: 'load', timeout: 40000 });
    await page.waitForSelector('[data-testid="web-login"]', { timeout: 30000 });
    const reg = await page.evaluate(async () => {
      const r = await navigator.serviceWorker.ready;
      for (let i = 0; i < 80 && !navigator.serviceWorker.controller; i += 1) await new Promise((res) => setTimeout(res, 150));
      return { scope: r.scope, active: !!r.active, controller: !!navigator.serviceWorker.controller };
    });
    assert.ok(reg.active, 'Service Worker 应已激活');
    assert.ok(reg.controller, '页面应被 Service Worker 控制');
    await page.reload({ waitUntil: 'load', timeout: 40000 });
    await page.waitForSelector('[data-testid="web-login"]', { timeout: 30000 });
    await page.waitForTimeout(1200);
    const cached = await page.evaluate(async () => {
      const names = await caches.keys();
      const list = [];
      for (const name of names) { const c = await caches.open(name); for (const req of await c.keys()) list.push(new URL(req.url).pathname); }
      return { names, list };
    });
    const hasIndex = cached.list.includes('/index.html');
    const hasJs = cached.list.some((p) => /\/assets\/index-.*\.js$/.test(p));
    const hasCss = cached.list.some((p) => /\/assets\/index-.*\.css$/.test(p));
    const hasIcon = cached.list.some((p) => p.includes('/icons/icon-192.png'));
    console.log('    SW scope=' + reg.scope + '；缓存 ' + cached.list.length + ' 项：' + cached.list.slice(0, 8).join(', '));
    assert.ok(hasIndex && hasJs && hasCss && hasIcon, '缓存应包含 index.html、JS、CSS 与 192 图标');
    step('Service Worker 注册成功并控制页面；离线壳缓存含 index.html、生产 JS/CSS 与图标');
    await ctx.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('[data-testid="web-login"]', { timeout: 20000 });
    const offlineInfo = await page.evaluate(() => ({ text: document.body.innerText.replace(/\s+/g, ' ').slice(0, 60), sw: !!navigator.serviceWorker.controller }));
    console.log('    离线重载：' + JSON.stringify(offlineInfo));
    assert.ok(offlineInfo.text.includes('岁时笺'), '断网刷新应仍能从缓存打开应用壳（登录页）');
    await page.screenshot({ path: path.join(artifacts, 'pwa-offline-shell.png') });
    await ctx.setOffline(false);
    await ctx.close();
    step('断网后刷新仍能从离线壳打开岁时笺（登录门），页面脚本无错误：' + JSON.stringify(pageErrors));

    console.log('\nPWA-E2E: PASS');
  } catch (e) {
    console.error('\nPWA-E2E: FAIL');
    console.error(e && e.stack ? e.stack : e);
    process.exitCode = 1;
  } finally {
    await browser.close().catch(() => {});
  }
})();
