/**
 * 生产静态服务器：监听 PORT（默认 3000）并绑定 0.0.0.0，提供 dist/ 产物。
 * 无第三方依赖；单页应用回退到 index.html。
 */
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'dist');
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2'
};

const INDEX = path.join(ROOT, 'index.html');

async function resolveFile(urlPath) {
  const decoded = decodeURIComponent(urlPath.split('?')[0]);
  let target = path.normalize(path.join(ROOT, decoded));
  if (!target.startsWith(ROOT)) return null;
  try {
    const info = await stat(target);
    if (info.isDirectory()) target = path.join(target, 'index.html');
    const data = await readFile(target);
    return { data, file: target };
  } catch {
    // 带扩展名的静态资源缺失时返回 404（避免把 index.html 当作 JS / CSS / 图标返回）；其余按单页应用回退到 index.html。
    if (path.extname(decoded)) return { missing: true };
    const data = await readFile(INDEX);
    return { data, file: INDEX };
  }
}

const server = http.createServer(async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' });
    res.end('Method Not Allowed');
    return;
  }
  try {
    const result = await resolveFile(req.url || '/');
    if (!result) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }
    if (result.missing) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end('Not Found');
      return;
    }
    const ext = path.extname(result.file).toLowerCase();
    const headers = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin'
    };
    if (ext === '.html' || ext === '.webmanifest' || path.basename(result.file) === 'sw.js') {
      headers['Cache-Control'] = 'no-cache';
    } else if (result.file.includes(`${path.sep}assets${path.sep}`)) {
      headers['Cache-Control'] = 'public, max-age=31536000, immutable';
    } else {
      headers['Cache-Control'] = 'public, max-age=3600';
    }
    res.writeHead(200, headers);
    res.end(req.method === 'HEAD' ? undefined : result.data);
  } catch (error) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Internal Server Error');
  }
});

server.listen(PORT, HOST, () => {
  console.log(`suishijian-cloud static server listening on http://${HOST}:${PORT}`);
});
