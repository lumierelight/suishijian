import type { BackupData, ExportResult, SyncBindMode, SyncConflictInfo, SyncLoginStart, SyncState, SyncStatusKind, SyncVerifyInput } from '../shared/types';
import { cloud, db } from './cloud';
import { assembleBackupFromCloud, countsOfDoc, splitBackupForCloud, webAssetDigest, type WebCloudAsset } from './cloudDoc';
import { idbDel, idbGet, idbSet } from './idb';

const SUPPORTED_SCHEMA_VERSION = 3;
const DEBOUNCE_MS = 1200;
/** 页面可见时的定时核对间隔（页面隐藏时暂停，回前台立即核对）。 */
const POLL_MS = 6000;

interface CachedVault {
  data: BackupData | null;
  dirty: boolean;
  syncedRevision: number | null;
  syncedAt: string | null;
  uploadedAssets: Record<string, string>;
  savedAt: number;
}

interface CloudVaultMeta {
  id: number;
  revision: number;
  schemaVersion: number;
  updatedAt: string | null;
  deviceLabel: string | null;
}

interface CloudVaultRow extends CloudVaultMeta {
  data: any;
}

interface CloudConflictRow {
  id: number;
  localRevision: number | null;
  remoteRevision: number | null;
  reason: string | null;
  data: any;
  createdAt: string;
}

function describeError(error: unknown): string {
  if (!error) return '未知错误';
  if (typeof error === 'string') return error;
  const record = error as Record<string, unknown>;
  const message = record.message ?? record.error_description ?? record.error ?? record.msg;
  if (typeof message === 'string' && message) return message;
  try {
    return JSON.stringify(error).slice(0, 200);
  } catch {
    return String(error);
  }
}

function isOffline(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const text = error instanceof Error ? error.message : describeError(error);
  return /failed to fetch|fetch failed|network|timeout|aborted|offline|load failed/i.test(text);
}

function unwrap<T>(result: any, what: string): T | undefined {
  if (result && result.error) {
    const offline = isOffline(result.error);
    const error = new Error(`${what}失败：${describeError(result.error)}`) as Error & { offline?: boolean };
    error.offline = offline;
    throw error;
  }
  return result?.data as T | undefined;
}

function webDeviceLabel(): string {
  try {
    const ua = navigator.userAgent || '';
    const touch = typeof navigator !== 'undefined' && (navigator.maxTouchPoints ?? 0) > 1;
    if (/iPad/i.test(ua) || (/Macintosh/i.test(ua) && touch)) return '平板 · 网页';
    if (/Android|iPhone|Mobile|HarmonyOS/i.test(ua)) return '手机 · 网页';
    return '电脑 · 网页';
  } catch {
    return '网页端';
  }
}

export interface WebSyncCallbacks {
  getData(): BackupData | null;
  /** 用远端/冲突册页替换当前本地册页（同时刷新界面）。 */
  applyRemote(data: BackupData): void;
  /** 把冲突副本合并进当前本地册页（与桌面端恢复冲突副本一致，不整册覆盖）。 */
  mergeRemote(data: BackupData): void;
}

const STATUS_TEXT: Record<SyncStatusKind, string> = {
  signedOut: '',
  idle: '已登录，正在准备同步',
  syncing: '正在同步…',
  synced: '已同步',
  pending: '有改动待同步',
  offline: '当前离线，改动会在联网后自动补传',
  conflict: '云端有新改动，本机改动已另存为冲突副本',
  error: '同步出错'
};

/**
 * 网页端云同步：与桌面端同一套协议（suishi_vaults 单行全量文档 + revision CAS + suishi_assets 图片行 + suishi_conflicts 冲突副本）。
 * 登录即自动绑定当前账号的册页；本地修改先写 IndexedDB 缓存，约 1.2 秒防抖后上传。
 */
export class WebSync {
  private readonly callbacks: WebSyncCallbacks;
  private readonly cacheKey: string;
  private email: string;
  private userId: string;
  private status: SyncStatusKind = 'idle';
  private message = STATUS_TEXT.idle;
  private lastSyncedRevision: number | null = null;
  private remoteRevision: number | null = null;
  private remoteExists = false;
  private lastSyncedAt: string | null = null;
  private conflicts: SyncConflictInfo[] = [];
  private uploadedAssets: Record<string, string> = {};
  private dirty = false;
  private syncing = false;
  private applying = false;
  private disposed = false;
  private debounceHandle: number | null = null;
  private retryHandle: number | null = null;
  private pollHandle: number | null = null;
  private runAgain = false;
  private changeSeq = 0;
  private listeners = new Set<(state: SyncState) => void>();
  private hasCache = false;
  private onLogout: (() => void) | null = null;

  constructor(options: { email: string; userId: string; callbacks: WebSyncCallbacks; onLogout?: () => void }) {
    this.email = options.email;
    this.userId = options.userId;
    this.callbacks = options.callbacks;
    this.cacheKey = `vault:${options.userId}`;
    this.onLogout = options.onLogout ?? null;
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => { void this.pull('online'); });
      window.addEventListener('offline', () => { this.setStatus('offline'); });
      window.addEventListener('focus', () => { void this.pull('focus'); });
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void this.pull('visible'); });
    }
  }

  // ── 状态 ────────────────────────────────────────────────────────────────

  state(): SyncState {
    const online = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
    return {
      signedIn: true,
      email: this.email,
      userId: this.userId,
      status: this.status,
      message: this.message,
      lastSyncedAt: this.lastSyncedAt,
      lastSyncedRevision: this.lastSyncedRevision,
      remoteRevision: this.remoteRevision,
      remoteExists: this.remoteExists,
      bound: true,
      vaultPath: '云端册页',
      boundVaultPath: '云端册页',
      deviceLabel: webDeviceLabel(),
      online,
      conflicts: this.conflicts
    };
  }

  private emit(): void {
    const state = this.state();
    for (const listener of this.listeners) {
      try {
        listener(state);
      } catch {
        // 忽略单个订阅者的错误
      }
    }
  }

  onState(listener: (state: SyncState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private setStatus(status: SyncStatusKind, message?: string): void {
    this.status = status;
    if (message !== undefined) this.message = message;
    else if (status !== 'error' && status !== 'conflict') this.message = STATUS_TEXT[status];
    this.emit();
  }

  // ── 本地缓存 ────────────────────────────────────────────────────────────

  /** 读取上次缓存的册页（离线 / 刷新后秒开）；返回是否存在缓存。 */
  async loadCache(): Promise<{ data: BackupData | null; dirty: boolean }> {
    const cached = await idbGet<CachedVault>(this.cacheKey);
    if (!cached) {
      this.hasCache = false;
      return { data: null, dirty: false };
    }
    this.hasCache = true;
    this.dirty = Boolean(cached.dirty);
    this.lastSyncedRevision = cached.syncedRevision ?? null;
    this.lastSyncedAt = cached.syncedAt ?? null;
    this.uploadedAssets = { ...(cached.uploadedAssets ?? {}) };
    return { data: cached.data, dirty: this.dirty };
  }

  async saveCache(): Promise<void> {
    const record: CachedVault = {
      data: this.callbacks.getData(),
      dirty: this.dirty,
      syncedRevision: this.lastSyncedRevision,
      syncedAt: this.lastSyncedAt,
      uploadedAssets: this.uploadedAssets,
      savedAt: Date.now()
    };
    await idbSet(this.cacheKey, record);
  }

  static async clearCache(userId: string): Promise<void> {
    await idbDel(`vault:${userId}`);
  }

  // ── 云端原子操作 ────────────────────────────────────────────────────────

  private async getVaultMeta(): Promise<CloudVaultMeta | null> {
    const result = await db.from('suishi_vaults').select('id, revision, schema_version, updated_at, device_label').limit(1);
    const rows = unwrap<any[]>(result, '读取云端册页版本') ?? [];
    const row = rows[0];
    if (!row || row.id === undefined || row.id === null) return null;
    return { id: Number(row.id), revision: Number(row.revision ?? 1), schemaVersion: Number(row.schema_version ?? 3), updatedAt: row.updated_at ?? null, deviceLabel: row.device_label ?? null };
  }

  private async getVault(): Promise<CloudVaultRow | null> {
    const result = await db.from('suishi_vaults').select('id, revision, data, schema_version, updated_at, device_label').limit(1);
    const rows = unwrap<any[]>(result, '读取云端册页') ?? [];
    const row = rows[0];
    if (!row || row.id === undefined || row.id === null) return null;
    return { id: Number(row.id), revision: Number(row.revision ?? 1), schemaVersion: Number(row.schema_version ?? 3), updatedAt: row.updated_at ?? null, deviceLabel: row.device_label ?? null, data: row.data ?? {} };
  }

  private async createVault(data: unknown): Promise<{ id: number; revision: number }> {
    const result = await db.from('suishi_vaults').insert({ data, revision: 1, schema_version: 3, vault_name: '我的岁时笺', device_label: webDeviceLabel() }).select('id, revision');
    const rows = unwrap<any[]>(result, '创建云端册页') ?? [];
    const row = rows[0];
    if (!row) throw new Error('创建云端册页失败：服务未返回记录');
    return { id: Number(row.id), revision: Number(row.revision ?? 1) };
  }

  private async casUpdateVault(id: number, baseRevision: number, data: unknown): Promise<{ id: number; revision: number } | null> {
    const result = await db
      .from('suishi_vaults')
      .update({ data, revision: baseRevision + 1, schema_version: 3, device_label: webDeviceLabel(), updated_at: new Date().toISOString() })
      .eq('id', id)
      .eq('revision', baseRevision)
      .select('id, revision');
    const rows = unwrap<any[]>(result, '更新云端册页') ?? [];
    const row = rows[0];
    if (!row) return null;
    return { id: Number(row.id), revision: Number(row.revision ?? baseRevision + 1) };
  }

  private async listAssetIds(): Promise<string[]> {
    const rows = unwrap<any[]>(await db.from('suishi_assets').select('id'), '读取云端图片目录') ?? [];
    return rows.map((row) => String(row.id));
  }

  private async getAsset(id: string): Promise<WebCloudAsset | null> {
    const rows = unwrap<any[]>(await db.from('suishi_assets').select('id, mime, width, height, byte_size, data, thumb').eq('id', id).limit(1), '读取云端图片') ?? [];
    const row = rows[0];
    if (!row) return null;
    return { id: String(row.id), mime: String(row.mime ?? 'image/webp'), width: Number(row.width ?? 1), height: Number(row.height ?? 1), byteSize: Number(row.byte_size ?? 0), data: String(row.data ?? ''), thumb: String(row.thumb ?? '') };
  }

  private async putAsset(asset: WebCloudAsset): Promise<void> {
    const insert = await db.from('suishi_assets').insert({ id: asset.id, mime: asset.mime, width: asset.width, height: asset.height, byte_size: asset.byteSize, data: asset.data, thumb: asset.thumb });
    if (!insert || !insert.error) return;
    const update = await db.from('suishi_assets').update({ mime: asset.mime, width: asset.width, height: asset.height, byte_size: asset.byteSize, data: asset.data, thumb: asset.thumb, updated_at: new Date().toISOString() }).eq('id', asset.id);
    if (update && update.error) throw new Error(`上传图片失败：${describeError(insert.error)}`);
  }

  private async deleteAsset(id: string): Promise<void> {
    const result = await db.from('suishi_assets').delete().eq('id', id);
    if (result && result.error) unwrap(result, '删除云端图片');
  }

  private async insertConflict(payload: { vaultId: number | null; localRevision: number | null; remoteRevision: number | null; reason: string; data: unknown }): Promise<void> {
    unwrap(await db.from('suishi_conflicts').insert({ vault_id: payload.vaultId, local_revision: payload.localRevision, remote_revision: payload.remoteRevision, reason: payload.reason, data: payload.data }).select('id'), '保存冲突副本');
  }

  private async listConflicts(): Promise<CloudConflictRow[]> {
    const rows = unwrap<any[]>(await db.from('suishi_conflicts').select('id, local_revision, remote_revision, reason, data, created_at').order('created_at', { ascending: false }), '读取冲突副本') ?? [];
    return rows.map((row) => ({ id: Number(row.id), localRevision: row.local_revision ?? null, remoteRevision: row.remote_revision ?? null, reason: row.reason ?? null, data: row.data ?? {}, createdAt: String(row.created_at ?? '') }));
  }

  private async getConflict(id: number): Promise<CloudConflictRow | null> {
    const rows = unwrap<any[]>(await db.from('suishi_conflicts').select('id, local_revision, remote_revision, reason, data, created_at').eq('id', id).limit(1), '读取冲突副本') ?? [];
    const row = rows[0];
    if (!row) return null;
    return { id: Number(row.id), localRevision: row.local_revision ?? null, remoteRevision: row.remote_revision ?? null, reason: row.reason ?? null, data: row.data ?? {}, createdAt: String(row.created_at ?? '') };
  }

  private async deleteConflict(id: number): Promise<void> {
    const result = await db.from('suishi_conflicts').delete().eq('id', id);
    if (result && result.error) unwrap(result, '删除冲突副本');
  }

  // ── 启动与同步主流程 ────────────────────────────────────────────────────

  /** 登录后调用：有本地缓存先恢复，再与云端核对（首次登录会把云端册页拉下来，云端没有则用当前册页建册）。 */
  async start(): Promise<void> {
    this.pollHandle = window.setInterval(() => { void this.tick(); }, POLL_MS);
    await this.refreshConflicts();
    await this.pull('startup');
  }

  dispose(): void {
    this.disposed = true;
    if (this.pollHandle !== null) window.clearInterval(this.pollHandle);
    if (this.debounceHandle !== null) window.clearTimeout(this.debounceHandle);
    if (this.retryHandle !== null) window.clearTimeout(this.retryHandle);
    this.pollHandle = null;
    this.debounceHandle = null;
    this.retryHandle = null;
  }

  private ensurePolling(): void {
    if (this.pollHandle === null && !this.disposed) this.pollHandle = window.setInterval(() => { void this.tick(); }, POLL_MS);
  }

  private schedulePush(delay = DEBOUNCE_MS): void {
    if (this.disposed) return;
    if (this.debounceHandle !== null) window.clearTimeout(this.debounceHandle);
    this.debounceHandle = window.setTimeout(() => {
      this.debounceHandle = null;
      void this.push('debounce');
    }, delay);
  }

  private scheduleRetry(delay = 15000): void {
    if (this.disposed || this.retryHandle !== null) return;
    this.retryHandle = window.setTimeout(() => {
      this.retryHandle = null;
      if (this.dirty) void this.push('retry');
      else void this.pull('retry');
    }, delay);
  }

  /** 本地册页发生写入（由适配器在每次成功写操作后调用）。 */
  markDirty(): void {
    if (this.disposed || this.applying) return;
    this.changeSeq += 1;
    this.dirty = true;
    if (this.status !== 'conflict') {
      this.status = 'pending';
      this.message = STATUS_TEXT.pending;
    }
    this.emit();
    void this.saveCache();
    this.schedulePush();
  }

  private async tick(): Promise<void> {
    if (this.disposed || this.syncing) return;
    // 页面隐藏时暂停定时核对（省流量/电量）；回到前台由 visibilitychange 立即核对，本地待同步改动仍走防抖推送。
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden' && !this.dirty) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      if (this.status !== 'conflict') this.setStatus(this.dirty ? 'pending' : 'offline', this.dirty ? '当前离线，改动会在联网后自动补传' : STATUS_TEXT.offline);
      return;
    }
    if (this.dirty) await this.push('tick');
    else await this.pull('timer');
  }

  /** 核对云端版本并按需拉取。 */
  async pull(reason: string): Promise<SyncState> {
    if (this.disposed || this.syncing) return this.state();
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      if (this.status !== 'conflict') this.setStatus(this.dirty ? 'pending' : 'offline', this.dirty ? '当前离线，改动会在联网后自动补传' : STATUS_TEXT.offline);
      this.scheduleRetry();
      return this.state();
    }
    this.syncing = true;
    try {
      const meta = await this.getVaultMeta();
      this.remoteExists = Boolean(meta);
      if (!meta) {
        this.remoteRevision = null;
        // 云端还没有册页：把本机册页（缓存或空册）作为第 1 版建册。
        this.syncing = false;
        this.dirty = true;
        const data = this.callbacks.getData();
        if (data) {
          const { doc, assets } = splitBackupForCloud(data);
          await this.syncAssets(assets);
          const created = await this.createVault(doc);
          this.lastSyncedRevision = created.revision;
          this.remoteRevision = created.revision;
          this.remoteExists = true;
          this.dirty = false;
          this.lastSyncedAt = new Date().toISOString();
          await this.saveCache();
          this.setStatus('synced');
        }
        return this.state();
      }
      this.remoteRevision = meta.revision;
      if (meta.schemaVersion > SUPPORTED_SCHEMA_VERSION) {
        this.setStatus('error', `云端册页来自更新版本的岁时笺（文档版本 ${meta.schemaVersion}），本页面暂不应用；请刷新或升级后再用`);
        return this.state();
      }
      const base = this.lastSyncedRevision ?? 0;
      if (meta.revision !== base) {
        if (this.dirty) {
          await this.handleConflict(meta, reason === 'startup' ? 'startup_conflict' : 'pull_conflict');
        } else {
          await this.downloadAndApply(meta);
          this.lastSyncedRevision = meta.revision;
          this.lastSyncedAt = new Date().toISOString();
          this.dirty = false;
          await this.saveCache();
          this.setStatus('synced');
        }
      } else if (this.status !== 'conflict' && !this.dirty) {
        if (this.status === 'syncing' || this.status === 'offline' || this.status === 'pending') this.setStatus('synced');
      }
    } catch (error) {
      const offline = isOffline(error);
      const text = error instanceof Error ? error.message : describeError(error);
      console.warn('[sync] 拉取失败：', text);
      if (offline) {
        this.setStatus(this.dirty ? 'pending' : 'offline', this.dirty ? '当前离线，改动会在联网后自动补传' : STATUS_TEXT.offline);
        this.scheduleRetry();
      } else {
        this.setStatus('error', `拉取云端册页失败：${text}`);
        this.scheduleRetry(30000);
      }
    } finally {
      this.syncing = false;
      this.emit();
    }
    return this.state();
  }

  /** 把本地册页推上云端（CAS）。 */
  async push(reason: string): Promise<SyncState> {
    if (this.disposed || this.syncing) return this.state();
    if (!this.dirty && reason !== 'manual') return this.state();
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      this.dirty = true;
      this.setStatus('pending', '当前离线，改动会在联网后自动补传');
      this.scheduleRetry();
      return this.state();
    }
    this.syncing = true;
    this.runAgain = false;
    this.setStatus('syncing');
    let pushed = false;
    try {
      for (let attempt = 0; attempt < 4; attempt += 1) {
        const meta = await this.getVaultMeta();
        this.remoteExists = Boolean(meta);
        if (!meta) {
          const data = this.callbacks.getData();
          if (!data) break;
          const seq = this.changeSeq;
          const { doc, assets } = splitBackupForCloud(data);
          await this.syncAssets(assets);
          const created = await this.createVault(doc);
          this.lastSyncedRevision = created.revision;
          this.remoteRevision = created.revision;
          this.remoteExists = true;
          pushed = await this.afterPushSuccess(seq);
          break;
        }
        this.remoteRevision = meta.revision;
        if (meta.schemaVersion > SUPPORTED_SCHEMA_VERSION) throw new Error(`云端册页来自更新版本的岁时笺（文档版本 ${meta.schemaVersion}），请先升级页面`);
        if (meta.revision > (this.lastSyncedRevision ?? 0)) {
          await this.handleConflict(meta, reason === 'manual' ? 'manual_conflict' : 'push_conflict');
          pushed = false;
          break;
        }
        const data = this.callbacks.getData();
        if (!data) break;
        const seq = this.changeSeq;
        const { doc, assets } = splitBackupForCloud(data);
        await this.syncAssets(assets);
        const updated = await this.casUpdateVault(meta.id, meta.revision, doc);
        if (!updated) continue; // CAS 落空：重新读取后会进入冲突分支
        this.lastSyncedRevision = updated.revision;
        this.remoteRevision = updated.revision;
        pushed = await this.afterPushSuccess(seq);
        break;
      }
    } catch (error) {
      const offline = isOffline(error);
      const text = error instanceof Error ? error.message : describeError(error);
      console.warn('[sync] 上传失败：', text);
      if (offline) {
        this.setStatus('pending', '当前离线，改动会在联网后自动补传');
        this.scheduleRetry();
      } else {
        this.setStatus('error', `上传到云端失败：${text}`);
        this.scheduleRetry(30000);
      }
    } finally {
      this.syncing = false;
      this.emit();
      if (this.runAgain && this.dirty) {
        this.runAgain = false;
        this.schedulePush();
      }
    }
    void pushed;
    return this.state();
  }

  private async afterPushSuccess(seqAtStart: number): Promise<boolean> {
    this.lastSyncedAt = new Date().toISOString();
    if (this.changeSeq !== seqAtStart) {
      // 上传期间又有新改动：保持待同步，稍后补推。
      this.dirty = true;
      this.runAgain = true;
      this.status = 'pending';
      this.message = STATUS_TEXT.pending;
      await this.saveCache();
      return false;
    }
    this.dirty = false;
    this.status = 'synced';
    this.message = STATUS_TEXT.synced;
    await this.saveCache();
    return true;
  }

  async syncNow(): Promise<SyncState> {
    if (this.dirty) await this.push('manual');
    if (this.status !== 'conflict' && !this.dirty) await this.pull('manual');
    return this.state();
  }

  private async handleConflict(meta: CloudVaultMeta, reason: string): Promise<void> {
    const remote = await this.getVault();
    if (!remote) throw new Error('云端册页在同步途中被移除，请稍后重试');
    const local = this.callbacks.getData();
    let localDoc: BackupData | null = null;
    if (local) {
      const { doc, assets } = splitBackupForCloud(local);
      localDoc = doc;
      try {
        await this.syncAssets(assets);
      } catch (error) {
        console.warn('[sync] 冲突前上传本机图片失败：', describeError(error));
      }
    }
    try {
      await this.insertConflict({ vaultId: remote.id, localRevision: this.lastSyncedRevision, remoteRevision: remote.revision, reason, data: localDoc ?? {} });
    } catch (error) {
      console.warn('[sync] 写入冲突副本失败：', describeError(error));
    }
    await this.downloadAndApply(remote);
    this.lastSyncedRevision = remote.revision;
    this.remoteRevision = remote.revision;
    this.lastSyncedAt = new Date().toISOString();
    this.dirty = false;
    await this.saveCache();
    await this.refreshConflicts();
    this.status = 'conflict';
    this.message = STATUS_TEXT.conflict;
    console.info('[sync] 检测到同步冲突，已采纳云端版本并保存本机冲突副本');
  }

  private async downloadAndApply(meta: CloudVaultMeta | CloudVaultRow): Promise<void> {
    if (meta.schemaVersion > SUPPORTED_SCHEMA_VERSION) throw new Error(`云端册页来自更新版本的岁时笺（文档版本 ${meta.schemaVersion}），请先升级页面`);
    const full = 'data' in meta ? (meta as CloudVaultRow) : await this.getVault();
    if (!full) throw new Error('云端册页已不存在');
    const data = await assembleBackupFromCloud(full.data, (id) => this.getAsset(id));
    this.applying = true;
    try {
      this.callbacks.applyRemote(data);
    } finally {
      this.applying = false;
    }
  }

  async refreshConflicts(): Promise<void> {
    try {
      const rows = await this.listConflicts();
      this.conflicts = rows.map((row) => ({ id: row.id, localRevision: row.localRevision, remoteRevision: row.remoteRevision, reason: row.reason, createdAt: row.createdAt, counts: countsOfDoc(row.data) }));
    } catch (error) {
      console.warn('[sync] 读取冲突副本列表失败：', describeError(error));
    }
    this.emit();
  }

  async restoreConflict(id: number): Promise<SyncState> {
    if (this.syncing) throw new Error('正在同步，请稍候再试');
    const row = await this.getConflict(id);
    if (!row) throw new Error('冲突副本已不存在');
    const data = await assembleBackupFromCloud(row.data, (assetId) => this.getAsset(assetId));
    this.applying = true;
    try {
      this.callbacks.mergeRemote(data);
    } finally {
      this.applying = false;
    }
    this.dirty = true;
    try {
      await this.deleteConflict(id);
    } catch (error) {
      console.warn('[sync] 删除已恢复的冲突副本失败：', describeError(error));
    }
    await this.refreshConflicts();
    await this.saveCache();
    this.setStatus('pending', '已恢复冲突副本，正在同步回云端…');
    this.schedulePush();
    return this.state();
  }

  async conflictData(id: number): Promise<BackupData> {
    const row = await this.getConflict(id);
    if (!row) throw new Error('冲突副本已不存在');
    const data = await assembleBackupFromCloud(row.data, (assetId) => this.getAsset(assetId)).catch(() => row.data as BackupData);
    if (!Array.isArray(data.groups)) data.groups = [];
    if (!Array.isArray(data.people)) data.people = [];
    if (!Array.isArray(data.occasions)) data.occasions = [];
    if (!Array.isArray(data.todos)) data.todos = [];
    if (!Array.isArray(data.diaries)) data.diaries = [];
    if (!Array.isArray(data.diaryImages)) data.diaryImages = [];
    return data;
  }

  async exportConflict(id: number, appVersion: string): Promise<ExportResult> {
    const data = await this.conflictData(id);
    const envelope = { format: 'suishijian-backup', formatVersion: 3, exportedAt: new Date().toISOString(), appVersion, data };
    const stamp = new Date().toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-');
    const fileName = `岁时笺-冲突副本-${stamp}.json`;
    downloadBlob(new Blob([JSON.stringify(envelope, null, 2)], { type: 'application/json' }), fileName);
    return { canceled: false, fileName };
  }

  async removeConflict(id: number): Promise<SyncState> {
    await this.deleteConflict(id);
    await this.refreshConflicts();
    return this.state();
  }

  // ── 图片资源 ────────────────────────────────────────────────────────────

  private async syncAssets(assets: WebCloudAsset[]): Promise<void> {
    const wanted = new Map(assets.map((asset) => [asset.id, asset]));
    for (const asset of assets) {
      const digest = webAssetDigest(asset);
      if (this.uploadedAssets[asset.id] === digest) continue;
      await this.putAsset(asset);
      this.uploadedAssets[asset.id] = digest;
      await this.saveCache();
    }
    const remoteIds = await this.listAssetIds();
    for (const id of remoteIds) {
      if (wanted.has(id)) continue;
      await this.deleteAsset(id);
      delete this.uploadedAssets[id];
      await this.saveCache();
    }
  }
}

export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

// ── 账号操作（登录页/设置页共用） ─────────────────────────────────────────

export async function sendOtp(email: string): Promise<SyncLoginStart> {
  const value = String(email ?? '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) throw new Error('请填写正确的邮箱地址');
  const result = await cloud.auth.sendOtp({ email: value });
  if (result.error) throw new Error(`发送验证码失败：${describeError(result.error)}`);
  const data = result.data as { verificationId?: string; isExistingUser?: boolean } | undefined;
  if (!data?.verificationId) throw new Error('发送验证码失败：服务未返回校验编号');
  return { verificationId: data.verificationId, isExistingUser: Boolean(data.isExistingUser) };
}

export async function verifyOtp(input: SyncVerifyInput): Promise<{ userId: string; email: string }> {
  const email = String(input.email ?? '').trim();
  const token = String(input.token ?? '').trim();
  if (!/^\d{4,8}$/.test(token)) throw new Error('请填写邮件里的数字验证码');
  const result = await cloud.auth.verifyOtp({ email, verificationId: input.verificationId, token, isExistingUser: Boolean(input.isExistingUser) });
  if (result.error) throw new Error(`验证码校验失败：${describeError(result.error)}`);
  const session = result.data as { user?: { id?: string; email?: string } } | null | undefined;
  if (!session?.user?.id) throw new Error('登录失败：未取得会话');
  const resolvedEmail = String(session.user.email || email);
  try {
    localStorage.setItem('suishi:lastEmail', resolvedEmail);
  } catch {
    // 忽略
  }
  return { userId: String(session.user.id), email: resolvedEmail };
}

function rememberedEmail(): string {
  try {
    return localStorage.getItem('suishi:lastEmail') || '';
  } catch {
    return '';
  }
}

export async function currentSession(): Promise<{ userId: string; email: string } | null> {
  try {
    const result = await cloud.auth.getSession();
    if (result.error) return null;
    const session = result.data as { user?: { id?: string; email?: string } } | null | undefined;
    if (!session?.user?.id) return null;
    return { userId: String(session.user.id), email: String(session.user.email || rememberedEmail()) };
  } catch {
    return null;
  }
}

export async function signOutCloud(): Promise<void> {
  try {
    await cloud.auth.signOut();
  } catch {
    // 忽略退出时的网络错误
  }
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key && /workbuddy|wb_|genie|cloud/i.test(key)) keys.push(key);
    }
    for (const key of keys) localStorage.removeItem(key);
  } catch {
    // 忽略
  }
}

/** 兼容旧接口：网页端不再保留旧移动版绑定/登出通道，绑定即登录自动完成。 */
export async function bindOnWeb(_mode: SyncBindMode): Promise<null> {
  return null;
}

export { webDeviceLabel };
