import type { BackupData, DiaryImageBackup } from '../shared/types';

export interface WebCloudAsset {
  id: string;
  mime: string;
  width: number;
  height: number;
  byteSize: number;
  data: string;
  thumb: string;
}

/** 与桌面端 splitBackupForCloud 相同的拆分规则：diaryImages 元数据进文档，图片本体进 suishi_assets。 */
export function splitBackupForCloud(data: BackupData): { doc: BackupData; assets: WebCloudAsset[] } {
  const images = data.diaryImages ?? [];
  const assets: WebCloudAsset[] = [];
  const metas: DiaryImageBackup[] = [];
  for (const image of images) {
    metas.push({
      id: image.id,
      date: image.date,
      mime: image.mime || 'image/webp',
      width: image.width,
      height: image.height,
      byteSize: image.byteSize,
      caption: image.caption ?? '',
      createdAt: image.createdAt,
      data: '',
      thumb: ''
    });
    if (typeof image.data === 'string' && image.data && typeof image.thumb === 'string') {
      assets.push({ id: image.id, mime: image.mime || 'image/webp', width: image.width, height: image.height, byteSize: image.byteSize, data: image.data, thumb: image.thumb });
    }
  }
  return { doc: { ...data, diaryImages: metas }, assets };
}

/** 与桌面端 assembleBackupFromCloud 对应：云端文档 + 图片资源 → 完整备份数据；缺图时报错而不静默丢图。 */
export async function assembleBackupFromCloud(doc: unknown, fetchAsset: (id: string) => Promise<WebCloudAsset | null>): Promise<BackupData> {
  if (!doc || typeof doc !== 'object') throw new Error('云端册页内容无法识别');
  const clone = JSON.parse(JSON.stringify(doc)) as BackupData & { schemaVersion?: number };
  delete clone.schemaVersion;
  const metas = Array.isArray(clone.diaryImages) ? clone.diaryImages : [];
  const full: DiaryImageBackup[] = [];
  for (const meta of metas) {
    if (typeof meta.data === 'string' && meta.data && typeof meta.thumb === 'string' && meta.thumb) {
      full.push(meta);
      continue;
    }
    const asset = await fetchAsset(meta.id);
    if (!asset || !asset.data || !asset.thumb) throw new Error(`云端缺少图片（${meta.id}）的数据，请稍后再同步或重新上传这张图片`);
    full.push({ ...meta, mime: asset.mime || meta.mime || 'image/webp', data: asset.data, thumb: asset.thumb });
  }
  clone.diaryImages = full;
  if (!Array.isArray(clone.reminderDeliveries)) clone.reminderDeliveries = [];
  if (!Array.isArray(clone.diaries)) clone.diaries = [];
  if (!Array.isArray(clone.relationships)) clone.relationships = [];
  return clone;
}

/** 浏览器端的轻量摘要（cyrb53 变体，双 32 位），用于判断图片是否变化、避免重复上传。 */
export function webAssetDigest(asset: { mime: string; data: string; thumb: string }): string {
  const text = `${asset.mime}\n${asset.data}\n${asset.thumb}`;
  let h1 = 0xdeadbeef ^ text.length;
  let h2 = 0x41c6ce57 ^ text.length;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0).toString(16).padStart(8, '0')}-${text.length}`;
}

export function countsOfDoc(data: unknown): Record<string, number> {
  const doc = (data ?? {}) as Partial<BackupData>;
  const len = (value: unknown) => (Array.isArray(value) ? value.length : 0);
  return {
    groups: len(doc.groups),
    people: len(doc.people),
    occasions: len(doc.occasions),
    relationships: len(doc.relationships),
    todos: len(doc.todos),
    diaries: len(doc.diaries),
    diaryImages: len(doc.diaryImages)
  };
}
