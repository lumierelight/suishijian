/** 与桌面端 src/main/data/vault.ts 的 sanitizeDiaryHtml / diaryPlainText 完全一致（逐字复制，保证网页与桌面净化结果相同）。 */
export function sanitizeDiaryHtml(input: string): string {
  if (typeof input !== 'string') throw new Error('日记正文格式不正确');
  if (input.length > 600_000) throw new Error('这篇日记太长了，请分成几篇来写');
  const allowed = new Set(['p', 'br', 'strong', 'em', 'h2', 'h3', 'blockquote', 'ul', 'ol', 'li', 'code', 'pre', 'hr']);
  // 连标签带内容一起丢弃：只删 <script> 标签会把代码正文留下来。
  const tags = input.replace(/<!--[\s\S]*?-->/g, '').split(/(<[^>]*>)/g);
  let result = '';
  let suppressed: string | null = null;
  let openVirtueSpans = 0;
  for (const piece of tags) {
    if (!piece.startsWith('<')) { if (!suppressed) result += piece; continue; }
    const close = /^<\/\s*([a-z0-9]+)\s*>$/i.exec(piece);
    if (close) {
      const name = close[1].toLowerCase();
      if (suppressed) { if (name === suppressed) suppressed = null; continue; }
      if (name === 'span') {
        if (openVirtueSpans > 0) { openVirtueSpans -= 1; result += '</span>'; }
        continue;
      }
      if (allowed.has(name) && name !== 'br' && name !== 'hr') result += `</${name}>`;
      continue;
    }
    const open = /^<\s*([a-z0-9]+)([^>]*)>$/i.exec(piece);
    if (!open) continue;
    const name = open[1].toLowerCase();
    if (suppressed) continue;
    if (name === 'script' || name === 'style' || name === 'template') { suppressed = name; continue; }
    const attrs = open[2];
    if (name === 'img') {
      const src = /\bsrc\s*=\s*"([^"]*)"/i.exec(attrs)?.[1] ?? '';
      const id = src.startsWith('diary-image:') ? src.slice('diary-image:'.length) : '';
      if (/^[a-f0-9-]{36}$/i.test(id)) {
        const alt = /\balt\s*=\s*"([^"]*)"/i.exec(attrs)?.[1]?.replace(/[<>"]/g, '').slice(0, 200) ?? '';
        result += `<img src="diary-image:${id}" alt="${alt}">`;
      }
      continue;
    }
    if (name === 'a') {
      const href = /\bhref\s*=\s*"([^"]*)"/i.exec(attrs)?.[1] ?? '';
      if (/^https?:\/\//i.test(href)) result += `<a href="${href.replace(/"/g, '')}" target="_blank" rel="noreferrer">`;
      continue;
    }
    if (name === 'span') {
      // 只放行德性小印：固定的 data 属性、白名单枚举与短情境词，其余属性与 class 一律丢弃。
      const flagged = /\bdata-virtue-tag\s*=\s*"1"/i.test(attrs);
      const path = /\bdata-virtue-path\s*=\s*"(deed|thought)"/i.exec(attrs)?.[1]?.toLowerCase();
      const element = /\bdata-virtue-element\s*=\s*"(wood|fire|earth|metal|water|air)"/i.exec(attrs)?.[1]?.toLowerCase();
      if (flagged && path && element) {
        const scene = /\bdata-virtue-scene\s*=\s*"([^"<>]{0,12})"/i.exec(attrs)?.[1]?.replace(/&/g, '&amp;') ?? '';
        openVirtueSpans += 1;
        result += `<span data-virtue-tag="1" data-virtue-path="${path}" data-virtue-element="${element}" data-virtue-scene="${scene}">`;
      }
      continue;
    }
    if (allowed.has(name)) result += `<${name}>`;
  }
  return result;
}

export function diaryPlainText(html: string): string {
  return sanitizeDiaryHtml(html).replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
}

/** 浏览器里用 atob 估算 base64 解码后的字节数（用于图片 5 MB 上限校验，不把整张图解码进内存多次）。 */
export function base64ByteLength(raw: string): number {
  const len = raw.length;
  if (!len) return 0;
  let padding = 0;
  if (raw.endsWith('==')) padding = 2;
  else if (raw.endsWith('=')) padding = 1;
  return Math.floor((len * 3) / 4) - padding;
}
