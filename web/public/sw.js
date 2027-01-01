/* 岁时笺 · 离线应用壳（只缓存同源静态资源；绝不缓存云服务接口 /.cloud/ 的响应，避免登录态与册页数据被旧缓存污染） */
const CACHE = 'suishijian-shell-v3';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon-180.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await Promise.all(
        SHELL.map(async (url) => {
          try {
            const res = await fetch(url, { cache: 'reload' });
            if (res && res.ok) await cache.put(url, res);
          } catch {
            /* 缺少 sharecode 时网关可能 403：忽略，运行时导航会再缓存 */
          }
        })
      );
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

async function cachedShell() {
  return (await caches.match('./index.html')) || (await caches.match('./')) || null;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // 云服务、鉴权回调等接口一律直连网络。
  if (url.pathname.startsWith('/.cloud/') || url.pathname.startsWith('/.well-known/')) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const res = await fetch(req);
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put('./index.html', copy)).catch(() => undefined);
            return res;
          }
          // 网关在缺少 sharecode 时会返回 403 等：回退到已缓存的应用壳，至少能打开。
          const cached = await cachedShell();
          return cached || res;
        } catch {
          const cached = await cachedShell();
          return cached || Response.error();
        }
      })()
    );
    return;
  }

  const isHashedAsset = /\/assets\//.test(url.pathname);
  const isDevModule = /\/src\//.test(url.pathname);
  const isShellStatic = /\/(icons\/|icon\.png|manifest\.webmanifest|sw\.js)$/.test(url.pathname) || /\/icons\/[^/]+$/.test(url.pathname);
  if (!isHashedAsset && !isDevModule && !isShellStatic) return;

  if (isHashedAsset) {
    // 生产构建产物带内容哈希，可缓存优先。
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => undefined);
          }
          return res;
        });
      })
    );
    return;
  }

  // 开发服务器模块（/src/）、图标、manifest：网络优先，离线回退缓存（开发模式下也避免旧模块被钉死）。
  event.respondWith(
    (async () => {
      try {
        const res = await fetch(req);
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => undefined);
        }
        return res;
      } catch {
        const cached = await caches.match(req);
        return cached || Response.error();
      }
    })()
  );
});
