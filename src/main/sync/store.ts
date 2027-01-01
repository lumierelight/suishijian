import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { CloudAuthStorage } from '@tencent-ai/workbuddy-cloud-sdk';

/** 同步引擎需要持久化的非敏感状态（不含任何令牌）。 */
export interface PersistedSyncState {
  deviceId: string;
  deviceLabel: string;
  boundVaultPath: string | null;
  lastSyncedRevision: number | null;
  lastSyncedAt: string | null;
  email: string | null;
  userId: string | null;
  /** 已上传到云端的图片：id → 内容摘要（避免重复上传未变化的图片）。 */
  uploadedAssets: Record<string, string>;
}

export interface SyncStoreLike {
  load(): PersistedSyncState;
  save(state: PersistedSyncState): void;
}

export function defaultDeviceLabel(): string {
  let host = '';
  try {
    host = os.hostname().slice(0, 24);
  } catch {
    host = '';
  }
  return host ? `${host} · 桌面` : '桌面端';
}

export function defaultSyncState(): PersistedSyncState {
  return {
    deviceId: randomUUID(),
    deviceLabel: defaultDeviceLabel(),
    boundVaultPath: null,
    lastSyncedRevision: null,
    lastSyncedAt: null,
    email: null,
    userId: null,
    uploadedAssets: {}
  };
}

/** 把 sync-state.json 存在 userData/sync/ 下；损坏时回到默认值，不影响本地册页。 */
export class FileSyncStore implements SyncStoreLike {
  constructor(private readonly file: string) {}

  load(): PersistedSyncState {
    const base = defaultSyncState();
    try {
      if (!fs.existsSync(this.file)) return base;
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8')) as Partial<PersistedSyncState>;
      return {
        deviceId: typeof raw.deviceId === 'string' && raw.deviceId ? raw.deviceId : base.deviceId,
        deviceLabel: typeof raw.deviceLabel === 'string' && raw.deviceLabel ? raw.deviceLabel : base.deviceLabel,
        boundVaultPath: typeof raw.boundVaultPath === 'string' && raw.boundVaultPath ? raw.boundVaultPath : null,
        lastSyncedRevision: typeof raw.lastSyncedRevision === 'number' && Number.isFinite(raw.lastSyncedRevision) ? raw.lastSyncedRevision : null,
        lastSyncedAt: typeof raw.lastSyncedAt === 'string' ? raw.lastSyncedAt : null,
        email: typeof raw.email === 'string' ? raw.email : null,
        userId: typeof raw.userId === 'string' ? raw.userId : null,
        uploadedAssets: raw.uploadedAssets && typeof raw.uploadedAssets === 'object' ? { ...raw.uploadedAssets } : {}
      };
    } catch {
      return base;
    }
  }

  save(state: PersistedSyncState): void {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = `${this.file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8');
      fs.renameSync(tmp, this.file);
    } catch {
      // 写入失败不阻断同步与本地使用（下次状态变化会再试）。
    }
  }
}

/** 系统安全存储适配（Electron safeStorage 在运行时注入；测试可换成假实现）。 */
export interface SecretBox {
  available(): boolean;
  encrypt(plain: string): string;
  decrypt(cipher: string): string;
}

/**
 * SDK 的凭据存储：会话（access/refresh 令牌）整份加密后落在 userData/sync/session.bin。
 * 系统安全存储不可用或加密失败时，会话只保留在本次运行的内存里，绝不回退为明文 / base64 落盘；
 * 旧版本可能留下的 b64: 条目在读取时会被丢弃。绝不写日志、绝不入源码。
 */
export class EncryptedSessionStorage implements CloudAuthStorage {
  private cache: Record<string, string> | null = null;
  private transient = new Map<string, string>();

  constructor(private readonly file: string, private readonly box: SecretBox) {}

  /** 系统安全存储是否可用（决定会话能否跨重启保留）。 */
  canPersist(): boolean {
    try {
      return this.box.available();
    } catch {
      return false;
    }
  }

  private read(): Record<string, string> {
    if (this.cache) return this.cache;
    try {
      const raw = fs.existsSync(this.file) ? (JSON.parse(fs.readFileSync(this.file, 'utf8')) as Record<string, unknown>) : {};
      const clean: Record<string, string> = {};
      let dropped = false;
      for (const [key, value] of Object.entries(raw)) {
        if (typeof value === 'string' && value.startsWith('enc:')) clean[key] = value;
        else dropped = true;
      }
      this.cache = clean;
      if (dropped) this.write();
    } catch {
      this.cache = {};
    }
    return this.cache;
  }

  private write(): void {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = `${this.file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.read()), 'utf8');
      fs.renameSync(tmp, this.file);
    } catch {
      // 忽略磁盘写失败：本进程内仍可继续使用内存中的会话。
    }
  }

  private seal(value: string): string | null {
    if (!this.canPersist()) return null;
    try {
      return `enc:${this.box.encrypt(value)}`;
    } catch {
      return null;
    }
  }

  private open(value: string): string {
    if (!value.startsWith('enc:')) return '';
    try {
      return this.box.decrypt(value.slice(4));
    } catch {
      return '';
    }
  }

  getItem(key: string): string | null {
    if (this.transient.has(key)) return this.transient.get(key) as string;
    const store = this.read();
    if (!(key in store)) return null;
    const opened = this.open(store[key]);
    return opened || null;
  }

  setItem(key: string, value: string): void {
    const sealed = this.seal(value);
    if (!sealed) {
      // 系统安全存储不可用：只在本次运行内存中保留，不把任何形式的令牌落盘。
      this.transient.set(key, value);
      const store = this.read();
      if (key in store) {
        delete store[key];
        this.write();
      }
      return;
    }
    this.transient.delete(key);
    const store = this.read();
    store[key] = sealed;
    this.write();
  }

  removeItem(key: string): void {
    this.transient.delete(key);
    const store = this.read();
    if (key in store) {
      delete store[key];
      this.write();
    }
  }

  clear(): void {
    this.transient.clear();
    this.cache = {};
    this.write();
  }
}

/** 内存实现：单元测试与无法落盘时使用。 */
export class MemorySessionStorage implements CloudAuthStorage {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.has(key) ? (this.map.get(key) as string) : null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}
