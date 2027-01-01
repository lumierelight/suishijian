import { createHash } from 'node:crypto';
import type {
  BackupData,
  DiaryImageBackup,
  SyncBindMode,
  SyncConflictInfo,
  SyncLoginStart,
  SyncState,
  SyncStatusKind,
  SyncVerifyInput
} from '../../shared/types';
import type { CloudAsset, CloudConflictRow, CloudVaultMeta, CloudVaultRow, SyncCloud } from './cloudClient';
import { SyncCloudError } from './cloudClient';
import { SUPPORTED_SCHEMA_VERSION } from './cloudConfig';
import type { PersistedSyncState, SyncStoreLike } from './store';

export interface SyncTimers {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
  setInterval(fn: () => void, ms: number): unknown;
  clearInterval(handle: unknown): void;
}

const defaultTimers: SyncTimers = {
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
  setInterval: (fn, ms) => setInterval(fn, ms),
  clearInterval: (handle) => clearInterval(handle as ReturnType<typeof setInterval>)
};

/**
 * 把整册备份拆成「云端文档」与「图片资源」两部分：
 * - 文档：与 suishijian-backup v3 的 data 同构，但 diaryImages 只保留元数据（data/thumb 置空）；
 * - 资源：每张日记图片的完整 base64 与原缩略图，另存 suishi_assets 表（单行一次写入只含一张图）。
 * 实测单行 JSONB 超过 4 MB 写入要约 17 秒、6 MB 要约 26 秒，所以绝不把图片塞进册页文档。
 */
export function splitBackupForCloud(data: BackupData): { doc: BackupData; assets: CloudAsset[] } {
  const images = data.diaryImages ?? [];
  const assets: CloudAsset[] = [];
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
      assets.push({
        id: image.id,
        mime: image.mime || 'image/webp',
        width: image.width,
        height: image.height,
        byteSize: image.byteSize,
        data: image.data,
        thumb: image.thumb
      });
    }
  }
  const doc: BackupData = { ...data, diaryImages: metas };
  return { doc, assets };
}

/** 云端文档 + 图片资源 → 可交给 Vault.replaceFromBackup / importBackup 的完整备份数据。 */
export async function assembleBackupFromCloud(
  doc: unknown,
  fetchAsset: (id: string) => Promise<CloudAsset | null>
): Promise<BackupData> {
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
    if (!asset || !asset.data || !asset.thumb) {
      throw new Error(`云端缺少图片（${meta.id}）的数据，请稍后再同步或重新上传这张图片`);
    }
    full.push({ ...meta, mime: asset.mime || meta.mime || 'image/webp', data: asset.data, thumb: asset.thumb });
  }
  clone.diaryImages = full;
  if (!Array.isArray(clone.reminderDeliveries)) clone.reminderDeliveries = [];
  return clone;
}

export function assetDigest(asset: { mime: string; data: string; thumb: string }): string {
  return createHash('sha1').update(asset.mime).update('\n').update(asset.data).update('\n').update(asset.thumb).digest('hex');
}

function countsOfDoc(data: unknown): Record<string, number> {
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

export function isOfflineError(error: unknown): boolean {
  if (!error) return false;
  if (error instanceof SyncCloudError) return error.offline;
  const record = error as { offline?: unknown; kind?: unknown; message?: unknown };
  if (record.offline === true) return true;
  const kind = String(record.kind ?? '');
  const message = String(record.message ?? error);
  return (
    /network|offline|timeout|abort/i.test(kind) ||
    /failed to fetch|fetch failed|network|timeout|aborted|ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT|socket hang up|offline/i.test(message)
  );
}

function errorText(error: unknown): string {
  if (error instanceof SyncCloudError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return String(error);
}

export interface SyncEngineOptions {
  cloud: SyncCloud;
  store: SyncStoreLike;
  /** 取当前本地册页的完整备份数据；没有打开的册页时返回 null。 */
  getVaultData(): BackupData | null;
  getVaultPath(): string | null;
  /** 用远端整册替换本地（主进程里是 Vault.replaceFromBackup + 广播界面刷新）。 */
  applyRemoteData(data: BackupData): void;
  /** 把远端册合并进本地（主进程里是 Vault.importBackup）。 */
  mergeRemoteData?(data: BackupData): void;
  isOnline?: () => boolean;
  /** 窗口是否在前台；失焦时定时核对降为 idlePollMs 一次（回到前台会立刻核对）。默认恒为 true。 */
  isForeground?: () => boolean;
  now?: () => number;
  timers?: SyncTimers;
  debounceMs?: number;
  /** 前台定时核对间隔。只拉版本元数据（很小，不传册页正文）；默认 6 秒，保证另一端 10 秒内可见。 */
  pollMs?: number;
  /** 窗口失焦（后台）时的定时核对间隔；默认 30 秒。 */
  idlePollMs?: number;
  deviceLabel?: string;
  onState?(state: SyncState): void;
  log?(message: string): void;
}

const STATUS_TEXT: Record<SyncStatusKind, string> = {
  signedOut: '',
  idle: '已登录，尚未绑定同步册',
  syncing: '正在同步…',
  synced: '已同步',
  pending: '有改动待同步',
  offline: '当前离线，改动会在联网后自动补传',
  conflict: '云端有新改动，本机改动已另存为冲突副本',
  error: '同步出错'
};

/**
 * 云同步引擎：单账号一册、revision 乐观锁（CAS）、防抖推送、定时 / 前台 / 联网拉取、
 * 冲突不静默覆盖（本机快照写 suishi_conflicts 后采纳云端版本）、离线补传。
 * 不依赖 Electron，便于在单元测试里注入假云端。
 */
export class SyncEngine {
  private readonly cloud: SyncCloud;
  private readonly store: SyncStoreLike;
  private readonly opts: SyncEngineOptions;
  private readonly timers: SyncTimers;
  private readonly debounceMs: number;
  private readonly pollMs: number;
  private readonly idlePollMs: number;
  private lastPollAt = 0;
  private persisted: PersistedSyncState;

  private signedIn = false;
  private email: string | null = null;
  private userId: string | null = null;
  private status: SyncStatusKind = 'signedOut';
  private message = '';
  private lastSyncedRevision: number | null = null;
  private remoteRevision: number | null = null;
  private remoteExists = false;
  private lastSyncedAt: string | null = null;
  private conflicts: SyncConflictInfo[] = [];
  private lastErrorOffline = false;

  private changeSeq = 0;
  private dirty = false;
  private syncing = false;
  private applying = false;
  private disposed = false;
  private debounceHandle: unknown = null;
  private retryHandle: unknown = null;
  private pollHandle: unknown = null;
  private runAgain = false;
  private initializing: Promise<void> | null = null;

  constructor(options: SyncEngineOptions) {
    this.opts = options;
    this.cloud = options.cloud;
    this.store = options.store;
    this.timers = options.timers ?? defaultTimers;
    this.debounceMs = options.debounceMs ?? 1200;
    this.pollMs = options.pollMs ?? 6000;
    this.idlePollMs = options.idlePollMs ?? 30_000;
    this.persisted = options.store.load();
    this.lastPollAt = this.nowMs();
    if (options.deviceLabel) this.persisted.deviceLabel = options.deviceLabel;
    this.email = this.persisted.email;
    this.userId = this.persisted.userId;
    this.lastSyncedRevision = this.persisted.lastSyncedRevision;
    this.lastSyncedAt = this.persisted.lastSyncedAt;
  }

  private log(message: string): void {
    // 只记事件与状态，不记册页内容与令牌。
    try {
      this.opts.log?.(`[sync] ${message}`);
    } catch {
      // 忽略日志失败
    }
  }

  private nowMs(): number {
    return this.opts.now ? this.opts.now() : Date.now();
  }

  private isoNow(): string {
    return new Date(this.nowMs()).toISOString();
  }

  private onlineNow(): boolean {
    try {
      return this.opts.isOnline ? this.opts.isOnline() : true;
    } catch {
      return true;
    }
  }

  private persist(): void {
    this.persisted.email = this.email;
    this.persisted.userId = this.userId;
    this.persisted.lastSyncedRevision = this.lastSyncedRevision;
    this.persisted.lastSyncedAt = this.lastSyncedAt;
    this.store.save(this.persisted);
  }

  /** 当前册页是否就是已绑定的同步册（且已登录）。 */
  isBound(): boolean {
    return Boolean(this.signedIn && this.persisted.boundVaultPath && this.persisted.boundVaultPath === this.opts.getVaultPath());
  }

  state(): SyncState {
    return {
      signedIn: this.signedIn,
      email: this.email,
      userId: this.userId,
      status: this.signedIn ? this.status : 'signedOut',
      message: this.message,
      lastSyncedAt: this.lastSyncedAt,
      lastSyncedRevision: this.lastSyncedRevision,
      remoteRevision: this.remoteRevision,
      remoteExists: this.remoteExists,
      bound: this.isBound(),
      vaultPath: this.opts.getVaultPath(),
      boundVaultPath: this.persisted.boundVaultPath,
      deviceLabel: this.persisted.deviceLabel,
      online: this.onlineNow(),
      conflicts: this.conflicts
    };
  }

  private emit(): void {
    if (this.disposed) return;
    try {
      this.opts.onState?.(this.state());
    } catch {
      // 通知渲染进程失败不影响同步
    }
  }

  private setStatus(status: SyncStatusKind, message?: string): void {
    this.status = status;
    if (message !== undefined) this.message = message;
    else if (status !== 'error' && status !== 'conflict') this.message = STATUS_TEXT[status];
    this.emit();
  }

  private clearTimer(handle: unknown, kind: 'timeout' | 'interval'): void {
    if (handle === null || handle === undefined) return;
    if (kind === 'timeout') this.timers.clearTimeout(handle);
    else this.timers.clearInterval(handle);
  }

  private ensurePolling(): void {
    if (this.disposed || this.pollHandle !== null) return;
    this.pollHandle = this.timers.setInterval(() => { this.tick(); }, this.pollMs);
  }

  /** 启动：恢复登录态、订阅定时拉取；若已绑定则立刻核对一次云端。 */
  async init(): Promise<void> {
    if (this.initializing) return this.initializing;
    this.initializing = (async () => {
      try {
        const session = await this.cloud.session();
        if (session) {
          this.signedIn = true;
          this.email = session.email || this.persisted.email;
          this.userId = session.userId || this.persisted.userId;
          this.status = 'idle';
          this.message = this.isBound() ? '等待同步' : STATUS_TEXT.idle;
          this.persist();
          await this.refreshConflicts();
          await this.refreshRemotePresence();
          if (this.isBound()) await this.pull('startup');
        } else {
          this.signedIn = false;
          this.status = 'signedOut';
          this.message = '';
        }
      } catch (error) {
        this.log(`初始化会话失败：${errorText(error)}`);
        this.status = this.signedIn ? (isOfflineError(error) ? 'offline' : 'error') : 'signedOut';
        this.message = isOfflineError(error) ? STATUS_TEXT.offline : errorText(error);
      }
      this.ensurePolling();
      this.emit();
    })();
    return this.initializing;
  }

  /** 切换 / 新建 / 打开本地册页后调用：重置待同步标记，若新册正是绑定的同步册则立刻核对一次。 */
  async onVaultSwitch(): Promise<void> {
    this.clearTimer(this.debounceHandle, 'timeout');
    this.debounceHandle = null;
    this.dirty = false;
    this.runAgain = false;
    if (!this.signedIn) {
      this.emit();
      return;
    }
    if (this.isBound()) {
      this.status = 'idle';
      this.message = '等待同步';
      this.emit();
      await this.pull('vault-switch');
    } else if (!this.syncing) {
      this.status = 'idle';
      this.message = STATUS_TEXT.idle;
      this.emit();
    }
  }

  dispose(): void {
    this.disposed = true;
    this.clearTimer(this.pollHandle, 'interval');
    this.clearTimer(this.debounceHandle, 'timeout');
    this.clearTimer(this.retryHandle, 'timeout');
    this.pollHandle = null;
    this.debounceHandle = null;
    this.retryHandle = null;
  }

  // ── 账号 ────────────────────────────────────────────────────────────────

  async sendOtp(email: string): Promise<SyncLoginStart> {
    const value = String(email ?? '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) throw new Error('请填写正确的邮箱地址');
    if (!this.onlineNow()) throw new Error('当前离线，请联网后再获取验证码');
    return this.cloud.sendOtp(value);
  }

  async verifyOtp(input: SyncVerifyInput): Promise<SyncState> {
    const email = String(input.email ?? '').trim();
    const token = String(input.token ?? '').trim();
    if (!/^\d{4,8}$/.test(token)) throw new Error('请填写邮件里的数字验证码');
    if (!this.onlineNow()) throw new Error('当前离线，请联网后再验证');
    const session = await this.cloud.verifyOtp(email, input.verificationId, token, Boolean(input.isExistingUser));
    this.signedIn = true;
    this.email = session.email || email;
    this.userId = session.userId;
    this.status = 'idle';
    this.message = STATUS_TEXT.idle;
    this.persist();
    this.log(`登录成功：${this.email}`);
    this.ensurePolling();
    await this.refreshConflicts();
    await this.refreshRemotePresence();
    if (this.isBound()) await this.pull('login');
    this.emit();
    return this.state();
  }

  async logout(): Promise<SyncState> {
    try {
      await this.cloud.signOut();
    } catch (error) {
      this.log(`退出登录时通知云端失败：${errorText(error)}`);
    }
    this.signedIn = false;
    this.email = null;
    this.userId = null;
    this.conflicts = [];
    this.dirty = false;
    this.remoteExists = false;
    this.remoteRevision = null;
    this.status = 'signedOut';
    this.message = '';
    this.persist();
    this.emit();
    return this.state();
  }

  // ── 绑定 ────────────────────────────────────────────────────────────────

  async bind(mode: SyncBindMode): Promise<SyncState> {
    if (!this.signedIn) throw new Error('请先登录再绑定同步');
    const vaultPath = this.opts.getVaultPath();
    const data = this.opts.getVaultData();
    if (!vaultPath || !data) throw new Error('请先打开或新建一册岁时笺');
    if (!this.onlineNow()) throw new Error('当前离线，联网后才能绑定同步');
    if (this.syncing) throw new Error('正在同步，请稍候再试');
    this.syncing = true;
    this.setStatus('syncing', mode === 'download' ? '正在拉取云端册页…' : mode === 'merge' ? '正在合并云端册页…' : '正在上传本机册页…');
    try {
      const meta = await this.cloud.getVaultMeta();
      this.remoteExists = Boolean(meta);
      this.remoteRevision = meta ? meta.revision : null;
      if (mode === 'download' || mode === 'merge') {
        if (!meta) throw new Error('云端还没有这一册，请改用「上传本机册页」');
        if (meta.schemaVersion > SUPPORTED_SCHEMA_VERSION) throw new Error('云端册页来自更新版本的岁时笺，请先升级本程序');
        const remote = await this.cloud.getVault();
        if (!remote) throw new Error('云端册页在绑定途中消失了，请重试');
        if (mode === 'download') {
          await this.downloadAndApply(remote);
        } else {
          const incoming = await this.assemble(remote);
          this.applyingGuard(() => {
            if (this.opts.mergeRemoteData) this.opts.mergeRemoteData(incoming);
            else this.opts.applyRemoteData(incoming);
          });
        }
        this.persisted.boundVaultPath = vaultPath;
        this.lastSyncedRevision = remote.revision;
        this.remoteRevision = remote.revision;
        if (mode === 'merge') {
          this.changeSeq += 1;
          this.dirty = true;
          this.persist();
          this.syncing = false;
          this.setStatus('pending');
          await this.push('bind-merge');
        } else {
          this.dirty = false;
          this.lastSyncedAt = this.isoNow();
          this.persist();
          this.setStatus('synced');
        }
      } else {
        // upload：以本机册页为准覆盖云端（云端没有就新建）。
        const { doc, assets } = splitBackupForCloud(data);
        if (!meta) {
          await this.syncAssets(assets);
          const created = await this.cloud.createVault(doc, this.persisted.deviceLabel);
          this.persisted.boundVaultPath = vaultPath;
          this.lastSyncedRevision = created.revision;
          this.remoteRevision = created.revision;
          this.remoteExists = true;
          this.dirty = false;
          this.lastSyncedAt = this.isoNow();
          this.persist();
          this.setStatus('synced');
        } else {
          this.persisted.boundVaultPath = vaultPath;
          this.lastSyncedRevision = meta.revision;
          this.persist();
          this.dirty = true;
          this.syncing = false;
          await this.push('bind-upload');
          return this.state();
        }
      }
      await this.refreshConflicts();
    } catch (error) {
      this.lastErrorOffline = isOfflineError(error);
      this.log(`绑定同步失败：${errorText(error)}`);
      this.setStatus(this.lastErrorOffline ? 'offline' : 'error', this.lastErrorOffline ? STATUS_TEXT.offline : errorText(error));
      throw error;
    } finally {
      this.syncing = false;
      this.emit();
    }
    return this.state();
  }

  // ── 本地改动通知 ────────────────────────────────────────────────────────

  /** 本地册页发生写入后调用（应用远端导致的写入不会走到这里）。 */
  markLocalChange(): void {
    if (this.disposed || this.applying) return;
    if (!this.isBound()) return;
    this.changeSeq += 1;
    this.dirty = true;
    this.runAgain = false;
    if (this.status !== 'conflict') {
      const online = this.onlineNow();
      this.status = online ? 'pending' : 'pending';
      this.message = online ? STATUS_TEXT.pending : '当前离线，改动会在联网后自动补传';
    }
    this.emit();
    this.schedulePush();
  }

  private schedulePush(delay = this.debounceMs): void {
    if (this.disposed || !this.isBound()) return;
    this.clearTimer(this.debounceHandle, 'timeout');
    this.debounceHandle = this.timers.setTimeout(() => {
      this.debounceHandle = null;
      void this.push('debounce');
    }, delay);
  }

  private scheduleRetry(delay = 15_000): void {
    if (this.disposed || this.retryHandle !== null) return;
    this.retryHandle = this.timers.setTimeout(() => {
      this.retryHandle = null;
      if (!this.signedIn || !this.isBound()) return;
      if (this.dirty) void this.push('retry');
      else void this.pull('retry');
    }, delay);
  }

  /** 窗口切回前台 / 系统唤醒 / 手动立即同步 / 登录后核对。 */
  async pull(reason: string): Promise<SyncState> {
    if (this.disposed || this.syncing || !this.signedIn) return this.state();
    if (!this.isBound()) {
      if (!this.onlineNow()) this.setStatus('idle', STATUS_TEXT.offline);
      return this.state();
    }
    if (!this.onlineNow()) {
      this.dirty ? this.setStatus('pending', '当前离线，改动会在联网后自动补传') : this.setStatus('offline');
      this.scheduleRetry();
      return this.state();
    }
    this.syncing = true;
    this.setStatus('syncing', '正在核对云端…');
    try {
      const meta = await this.cloud.getVaultMeta();
      this.remoteExists = Boolean(meta);
      if (!meta) {
        this.remoteRevision = null;
        // 云端行不存在：本地有数据就补建为云版本。
        this.syncing = false;
        if (this.opts.getVaultData()) {
          this.dirty = true;
          this.changeSeq += 1;
          await this.push(`${reason}-create`);
        }
        return this.state();
      }
      this.remoteRevision = meta.revision;
      if (meta.schemaVersion > SUPPORTED_SCHEMA_VERSION) {
        this.setStatus('error', `云端册页来自更新版本的岁时笺（文档版本 ${meta.schemaVersion}），本程序暂不应用；请先升级软件`);
        return this.state();
      }
      const base = this.lastSyncedRevision ?? 0;
      if (meta.revision > base) {
        if (this.dirty) {
          await this.handleConflict(meta, 'pull_conflict');
        } else {
          await this.downloadAndApply(meta);
          this.lastSyncedRevision = meta.revision;
          this.lastSyncedAt = this.isoNow();
          this.dirty = false;
          this.persist();
          this.setStatus('synced');
        }
      } else if (meta.revision < base) {
        // 云端被重置或回退：以云端当前版本为准重新对齐。
        this.log(`云端版本（${meta.revision}）低于本机记录的已同步版本（${base}），重新对齐`);
        if (this.dirty) {
          await this.handleConflict(meta, 'remote_rollback');
        } else {
          await this.downloadAndApply(meta);
          this.lastSyncedRevision = meta.revision;
          this.lastSyncedAt = this.isoNow();
          this.persist();
          this.setStatus('synced');
        }
      } else if (this.status !== 'conflict' && !this.dirty) {
        this.setStatus('synced');
      }
    } catch (error) {
      this.lastErrorOffline = isOfflineError(error);
      this.log(`拉取失败（${reason}）：${errorText(error)}`);
      if (this.lastErrorOffline) {
        this.dirty ? this.setStatus('pending', '当前离线，改动会在联网后自动补传') : this.setStatus('offline');
        this.scheduleRetry();
      } else {
        this.setStatus('error', `拉取云端册页失败：${errorText(error)}`);
        this.scheduleRetry(30_000);
      }
    } finally {
      this.syncing = false;
      this.emit();
    }
    return this.state();
  }

  /** 防抖到期 / 手动触发：把本地册页推上云端。 */
  async push(reason: string): Promise<SyncState> {
    if (this.disposed || this.syncing || !this.signedIn || !this.isBound()) return this.state();
    if (!this.dirty && reason !== 'manual') return this.state();
    if (!this.onlineNow()) {
      this.dirty = true;
      this.setStatus('pending', '当前离线，改动会在联网后自动补传');
      this.scheduleRetry();
      return this.state();
    }
    this.syncing = true;
    this.runAgain = false;
    this.setStatus('syncing', '正在同步…');
    try {
      for (let attempt = 0; attempt < 4; attempt += 1) {
        const meta = await this.cloud.getVaultMeta();
        this.remoteExists = Boolean(meta);
        if (!meta) {
          const data = this.opts.getVaultData();
          if (!data) break;
          const seq = this.changeSeq;
          const { doc, assets } = splitBackupForCloud(data);
          await this.syncAssets(assets);
          const created = await this.cloud.createVault(doc, this.persisted.deviceLabel);
          this.lastSyncedRevision = created.revision;
          this.remoteRevision = created.revision;
          this.remoteExists = true;
          this.afterPushSuccess(seq);
          break;
        }
        this.remoteRevision = meta.revision;
        if (meta.schemaVersion > SUPPORTED_SCHEMA_VERSION) {
          throw new Error(`云端册页来自更新版本的岁时笺（文档版本 ${meta.schemaVersion}），请先升级软件`);
        }
        if (meta.revision > (this.lastSyncedRevision ?? 0)) {
          // 远端在本地改动之前或同时前进了：不静默覆盖，本机快照另存冲突副本。
          await this.handleConflict(meta, reason === 'manual' ? 'manual_conflict' : 'push_conflict');
          break;
        }
        const data = this.opts.getVaultData();
        if (!data) break;
        const seq = this.changeSeq;
        const { doc, assets } = splitBackupForCloud(data);
        await this.syncAssets(assets);
        const updated = await this.cloud.casUpdateVault(meta.id, meta.revision, doc, this.persisted.deviceLabel);
        if (!updated) {
          // CAS 落空：另一台设备刚写入。重新读取后循环会进入冲突分支。
          continue;
        }
        this.lastSyncedRevision = updated.revision;
        this.remoteRevision = updated.revision;
        this.afterPushSuccess(seq);
        break;
      }
    } catch (error) {
      this.lastErrorOffline = isOfflineError(error);
      this.log(`上传失败（${reason}）：${errorText(error)}`);
      if (this.lastErrorOffline) {
        this.setStatus('pending', '当前离线，改动会在联网后自动补传');
        this.scheduleRetry();
      } else {
        this.setStatus('error', `上传到云端失败：${errorText(error)}`);
        this.scheduleRetry(30_000);
      }
    } finally {
      this.syncing = false;
      this.emit();
      if (this.runAgain && this.isBound() && this.dirty) {
        this.runAgain = false;
        this.schedulePush();
      }
    }
    return this.state();
  }

  private afterPushSuccess(seqAtStart: number): void {
    this.lastSyncedAt = this.isoNow();
    this.persist();
    if (this.changeSeq !== seqAtStart) {
      // 上传期间又有新改动：保持待同步，稍后补推。
      this.dirty = true;
      this.runAgain = true;
      this.status = 'pending';
      this.message = STATUS_TEXT.pending;
      return;
    }
    this.dirty = false;
    this.status = 'synced';
    this.message = STATUS_TEXT.synced;
  }

  /** 手动「立即同步」：先推本地待同步改动，再核对云端。 */
  async syncNow(): Promise<SyncState> {
    if (!this.signedIn || !this.isBound()) return this.state();
    if (this.dirty) await this.push('manual');
    if (this.isBound() && this.status !== 'conflict' && !this.dirty) await this.pull('manual');
    return this.state();
  }

  private tick(): void {
    if (this.disposed || !this.signedIn || !this.isBound() || this.syncing) return;
    if (!this.onlineNow()) {
      if (this.status !== 'conflict') this.dirty ? this.setStatus('pending', '当前离线，改动会在联网后自动补传') : this.setStatus('offline');
      return;
    }
    const foreground = this.opts.isForeground ? this.opts.isForeground() : true;
    const now = this.nowMs();
    if (!foreground && this.idlePollMs > this.pollMs && now - this.lastPollAt < this.idlePollMs) {
      // 窗口在后台：定时核对降频（省请求）；本地尚未上传的改动仍照常推送。
      if (this.dirty) void this.push('tick');
      return;
    }
    this.lastPollAt = now;
    if (this.dirty) void this.push('tick');
    else void this.pull('timer');
  }

  // ── 冲突副本 ────────────────────────────────────────────────────────────

  private async handleConflict(meta: CloudVaultMeta, reason: string): Promise<void> {
    const remote = await this.cloud.getVault();
    if (!remote) throw new Error('云端册页在同步途中被移除，请稍后重试');
    const local = this.opts.getVaultData();
    let localDoc: BackupData | null = null;
    if (local) {
      const { doc, assets } = splitBackupForCloud(local);
      localDoc = doc;
      // 先把本机图片传上去，冲突副本里引用的图片才能在别的设备上恢复。
      try {
        await this.syncAssets(assets);
      } catch (error) {
        this.log(`冲突前上传本机图片失败：${errorText(error)}`);
      }
    }
    try {
      await this.cloud.insertConflict({
        vaultId: remote.id,
        localRevision: this.lastSyncedRevision,
        remoteRevision: remote.revision,
        reason,
        data: localDoc ?? {}
      });
    } catch (error) {
      this.log(`写入冲突副本失败：${errorText(error)}`);
    }
    await this.downloadAndApply(remote);
    this.lastSyncedRevision = remote.revision;
    this.remoteRevision = remote.revision;
    this.lastSyncedAt = this.isoNow();
    this.dirty = false;
    this.persist();
    await this.refreshConflicts();
    this.status = 'conflict';
    this.message = STATUS_TEXT.conflict;
    this.log(`检测到同步冲突（${reason}），已采纳云端第 ${remote.revision} 版并保存本机冲突副本`);
  }

  private applyingGuard(fn: () => void): void {
    this.applying = true;
    try {
      fn();
    } finally {
      this.applying = false;
    }
  }

  private async assemble(remote: CloudVaultRow): Promise<BackupData> {
    return assembleBackupFromCloud(remote.data, (id) => this.cloud.getAsset(id));
  }

  private async downloadAndApply(meta: CloudVaultMeta): Promise<void> {
    if (meta.schemaVersion > SUPPORTED_SCHEMA_VERSION) {
      throw new Error(`云端册页来自更新版本的岁时笺（文档版本 ${meta.schemaVersion}），请先升级软件`);
    }
    const full = await this.cloud.getVault();
    if (!full) throw new Error('云端册页已不存在');
    if (full.revision < meta.revision) throw new Error('云端册页版本在读取时发生变化，请稍后重试');
    const data = await this.assemble(full);
    this.applyingGuard(() => this.opts.applyRemoteData(data));
  }

  /** 已登录但尚未绑定时，查一次云端是否已有这个账号的册页（决定界面给出哪些绑定方式）。 */
  async refreshRemotePresence(): Promise<void> {
    if (!this.signedIn) return;
    try {
      const meta = await this.cloud.getVaultMeta();
      this.remoteExists = Boolean(meta);
      this.remoteRevision = meta ? meta.revision : null;
    } catch (error) {
      this.log(`查询云端册页是否存在失败：${errorText(error)}`);
    }
    this.emit();
  }

  async refreshConflicts(): Promise<void> {
    if (!this.signedIn) {
      this.conflicts = [];
      this.emit();
      return;
    }
    try {
      const rows = await this.cloud.listConflicts();
      this.conflicts = rows.map((row: CloudConflictRow) => ({
        id: row.id,
        localRevision: row.localRevision,
        remoteRevision: row.remoteRevision,
        reason: row.reason,
        createdAt: row.createdAt,
        counts: countsOfDoc(row.data)
      }));
    } catch (error) {
      this.log(`读取冲突副本列表失败：${errorText(error)}`);
    }
    this.emit();
  }

  async restoreConflict(id: number): Promise<SyncState> {
    if (!this.signedIn) throw new Error('请先登录');
    if (!this.isBound()) throw new Error('当前册页尚未绑定同步');
    if (this.syncing) throw new Error('正在同步，请稍候再试');
    const row = await this.cloud.getConflict(id);
    if (!row) throw new Error('冲突副本已不存在');
    const data = await assembleBackupFromCloud(row.data, (assetId) => this.cloud.getAsset(assetId));
    // 恢复 = 把冲突副本合并回当前册页（按编号更新、补回缺失条目），而不是整册覆盖：
    // 这样云端在冲突之后新增的其他改动不会被这份旧副本静默冲掉；恢复结果随后作为新版本推回云端。
    this.applyingGuard(() => {
      if (this.opts.mergeRemoteData) this.opts.mergeRemoteData(data);
      else this.opts.applyRemoteData(data);
    });
    this.changeSeq += 1;
    this.dirty = true;
    try {
      await this.cloud.deleteConflict(id);
    } catch (error) {
      this.log(`删除已恢复的冲突副本失败：${errorText(error)}`);
    }
    await this.refreshConflicts();
    this.setStatus('pending', '已恢复冲突副本，正在同步回云端…');
    this.schedulePush();
    return this.state();
  }

  async conflictData(id: number): Promise<BackupData> {
    const row = await this.cloud.getConflict(id);
    if (!row) throw new Error('冲突副本已不存在');
    const data = await assembleBackupFromCloud(row.data, (assetId) => this.cloud.getAsset(assetId)).catch(() => row.data as BackupData);
    if (!Array.isArray(data.groups)) data.groups = [];
    if (!Array.isArray(data.people)) data.people = [];
    if (!Array.isArray(data.occasions)) data.occasions = [];
    if (!Array.isArray(data.todos)) data.todos = [];
    if (!Array.isArray(data.diaryImages)) data.diaryImages = [];
    if (!Array.isArray(data.diaries)) data.diaries = [];
    return data;
  }

  async removeConflict(id: number): Promise<SyncState> {
    await this.cloud.deleteConflict(id);
    await this.refreshConflicts();
    return this.state();
  }

  // ── 图片资源 ────────────────────────────────────────────────────────────

  private async syncAssets(assets: CloudAsset[]): Promise<void> {
    const wanted = new Map(assets.map((asset) => [asset.id, asset]));
    for (const asset of assets) {
      const digest = assetDigest(asset);
      if (this.persisted.uploadedAssets[asset.id] === digest) continue;
      await this.cloud.putAsset(asset);
      this.persisted.uploadedAssets[asset.id] = digest;
      this.persist();
    }
    const remoteIds = await this.cloud.listAssetIds();
    for (const id of remoteIds) {
      if (wanted.has(id)) continue;
      await this.cloud.deleteAsset(id);
      delete this.persisted.uploadedAssets[id];
      this.persist();
    }
  }
}
