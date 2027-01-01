/**
 * PWA：Service Worker 注册、安装提示捕获、独立窗口检测与各平台「添加到主屏幕」指引。
 * 不依赖 React；initPwa() 在应用挂载前调用一次。
 */
export type PwaPlatform = 'ios' | 'android' | 'wechat' | 'qq' | 'desktop';

export interface PwaState {
  installed: boolean;
  canPrompt: boolean;
  platform: PwaPlatform;
  controlled: boolean;
}

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform?: string }>;
}

export interface PwaGuide {
  title: string;
  lead: string;
  steps: string[];
  note: string;
}

const SHELL_CACHE = 'suishijian-shell-v3';
const listeners = new Set<(state: PwaState) => void>();
let deferredPrompt: BeforeInstallPromptEvent | null = null;
let appInstalled = false;
let controlled = false;
let initialized = false;

function standaloneNow(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.matchMedia('(display-mode: standalone)').matches) return true;
    if (window.matchMedia('(display-mode: fullscreen)').matches) return true;
    if ((navigator as Navigator & { standalone?: boolean }).standalone === true) return true;
  } catch {
    /* 忽略 */
  }
  return false;
}

function detectPlatform(): PwaPlatform {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent || '';
  if (/MicroMessenger/i.test(ua)) return 'wechat';
  if (/MQQBrowser/i.test(ua) && /QQ/i.test(ua)) return 'qq';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'ios';
  if (/Macintosh/i.test(ua) && (navigator.maxTouchPoints ?? 0) > 1) return 'ios';
  if (/Android|HarmonyOS|Mobile/i.test(ua)) return 'android';
  return 'desktop';
}

export function getPwaState(): PwaState {
  return { installed: appInstalled || standaloneNow(), canPrompt: deferredPrompt !== null, platform: detectPlatform(), controlled };
}

export function subscribePwa(listener: (state: PwaState) => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function emit(): void {
  const state = getPwaState();
  listeners.forEach((listener) => {
    try {
      listener(state);
    } catch {
      /* 忽略单个订阅者错误 */
    }
  });
}

/** 分享码：公网网关对不带 sharecode / cookie 的请求（如浏览器原生 manifest、CDP 抓取）返回 403，所以链接、manifest、图标、SW 都带上它。 */
export const SHARE_CODE = 'HVUB5NUCAG';

async function putCached(cache: Cache, absUrl: string): Promise<void> {
  try {
    const res = await fetch(absUrl, { credentials: 'same-origin' });
    if (res && res.ok) await cache.put(absUrl, res.clone());
  } catch {
    /* 单个资源失败不影响其余缓存 */
  }
}

/** 把当前页面（带 sharecode 的地址）的 HTML、JS/CSS、manifest 与图标存进缓存，安装后首次离线也能打开应用壳。 */
async function primeShellCache(): Promise<void> {
  try {
    if (!('caches' in window)) return;
    const pageUrl = window.location.href.split('#')[0];
    const res = await fetch(pageUrl, { cache: 'reload', credentials: 'same-origin' });
    if (!res || !res.ok) return;
    const html = await res.clone().text();
    const cache = await caches.open(SHELL_CACHE);
    await cache.put('./index.html', res.clone());
    try { await cache.put('./', res.clone()); } catch { /* 忽略 */ }
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const assets = new Set<string>();
    doc.querySelectorAll('script[src]').forEach((el) => assets.add((el as HTMLScriptElement).src));
    doc.querySelectorAll('link[rel="stylesheet"][href]').forEach((el) => assets.add((el as HTMLLinkElement).href));
    for (const url of assets) await putCached(cache, url);
    const manifestHref = doc.querySelector('link[rel="manifest"]')?.getAttribute('href');
    if (manifestHref) {
      const abs = new URL(manifestHref, document.baseURI).href;
      try {
        const mres = await fetch(abs, { credentials: 'same-origin' });
        if (mres.ok) {
          const json = (await mres.clone().json()) as { icons?: { src?: string }[] };
          await cache.put(abs, mres);
          for (const icon of json.icons || []) {
            if (icon && typeof icon.src === 'string') await putCached(cache, new URL(icon.src, abs).href);
          }
        }
      } catch { /* 忽略 manifest 缓存失败 */ }
    }
  } catch {
    /* 离线或网关拒绝时忽略 */
  }
}

async function setupServiceWorker(): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
  if (!window.isSecureContext && !local) return;
  try {
    await navigator.serviceWorker.register(`./sw.js?sharecode=${SHARE_CODE}`, { scope: './' });
    const mark = () => {
      controlled = Boolean(navigator.serviceWorker.controller);
      emit();
    };
    navigator.serviceWorker.addEventListener('controllerchange', () => { mark(); void primeShellCache(); });
    navigator.serviceWorker.ready.then(() => { mark(); void primeShellCache(); }).catch(() => undefined);
    mark();
  } catch (error) {
    console.warn('[pwa] Service Worker 注册失败：', error);
  }
}

/** 在应用挂载前调用：捕获安装事件、监听独立窗口变化并注册 Service Worker。 */
export function initPwa(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    emit();
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    appInstalled = true;
    emit();
  });
  try {
    window.matchMedia('(display-mode: standalone)').addEventListener('change', emit);
  } catch {
    /* 忽略 */
  }
  void setupServiceWorker();
  emit();
}

/** 触发浏览器原生安装提示；没有可用提示时返回 'unavailable'（调用方改为展示步骤指引）。 */
export async function promptPwaInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  const evt = deferredPrompt;
  if (!evt) return 'unavailable';
  deferredPrompt = null;
  try {
    await evt.prompt();
    const choice = await evt.userChoice;
    emit();
    return choice.outcome === 'accepted' ? 'accepted' : 'dismissed';
  } catch {
    emit();
    return 'unavailable';
  }
}

export function pwaGuide(platform: PwaPlatform): PwaGuide {
  if (platform === 'ios') {
    return {
      title: '把岁时笺装到主屏幕',
      lead: '在 iPhone / iPad 上用 Safari 打开本页，可以像 App 一样全屏使用，不再显示浏览器地址栏。',
      steps: [
        '点 Safari 底部中间的「分享」按钮（方框带向上箭头）。',
        '在弹出菜单里往下滑，找到并点「添加到主屏幕」。',
        '右上角点「添加」。回到主屏幕，点「岁时笺」图标打开即可。'
      ],
      note: '如果本页在微信、QQ 或其他 App 里打开，请先点右上角菜单选择「在 Safari 中打开」，再做上面三步。'
    };
  }
  if (platform === 'android') {
    return {
      title: '把岁时笺装到主屏幕',
      lead: '装到主屏幕后，岁时笺会以独立全屏窗口打开：有应用图标，不显示地址栏，和 App 一样。',
      steps: [
        '点本页的「安装到主屏幕」按钮；若系统弹出安装提示，点「安装」。',
        '若没有弹出提示：点浏览器右上角「⋮」菜单，选择「安装应用」或「添加到主屏幕」。',
        '回到主屏幕，点「岁时笺」图标打开即可（推荐 Chrome、Edge 或系统自带浏览器）。'
      ],
      note: '微信 / QQ 的内置浏览器不能直接安装，请先选择「在浏览器中打开」。'
    };
  }
  if (platform === 'wechat' || platform === 'qq') {
    return {
      title: '在浏览器中打开后再安装',
      lead: '当前是在微信 / QQ 的内置浏览器里，无法直接装到主屏幕。',
      steps: [
        '点右上角「···」菜单。',
        '选择「在浏览器中打开」（iPhone 选 Safari，安卓选系统浏览器或 Chrome）。',
        '打开后再点页面的「安装到主屏幕」按钮，按提示添加到主屏幕。'
      ],
      note: '安装后从主屏幕的「岁时笺」图标打开，就是没有地址栏的全屏界面。'
    };
  }
  return {
    title: '把岁时笺装成独立窗口应用',
    lead: '在电脑浏览器里也可以安装成独立窗口应用：有开始菜单 / 桌面图标，窗口里没有地址栏。',
    steps: [
      'Chrome / Edge：点地址栏右侧的安装图标（带下箭头的显示器或「安装」）。',
      '或打开浏览器菜单，选择「安装岁时笺」/「将页面作为应用安装」。',
      '安装后从开始菜单、桌面或应用列表里的「岁时笺」打开。'
    ],
    note: '安装后应用外壳可离线打开；登录与同步仍需网络。'
  };
}
