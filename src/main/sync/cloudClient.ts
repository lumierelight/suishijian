import { createWorkBuddyCloud } from '@tencent-ai/workbuddy-cloud-sdk';
import type { CloudAuthStorage } from '@tencent-ai/workbuddy-cloud-sdk';
import { APP_ORIGIN, CLOUD_CONFIG } from './cloudConfig';

/** 云端册页行（suishi_vaults）。data 为 suishijian-backup v3 的 data 部分，日记图片只留元数据、图片本体在 suishi_assets。 */
export interface CloudVaultRow {
  id: number;
  revision: number;
  data: any;
  schemaVersion: number;
  updatedAt: string | null;
  deviceLabel: string | null;
}

/** 册页行的轻量元数据（不含 data 正文）：定时核对只看版本号，不反复传输整册正文。 */
export type CloudVaultMeta = Omit<CloudVaultRow, 'data'>;

export interface CloudAsset {
  id: string;
  mime: string;
  width: number;
  height: number;
  byteSize: number;
  data: string;
  thumb: string;
}

export interface CloudConflictRow {
  id: number;
  localRevision: number | null;
  remoteRevision: number | null;
  reason: string | null;
  data: any;
  createdAt: string;
}

export interface SyncCloud {
  sendOtp(email: string): Promise<{ verificationId: string; isExistingUser: boolean }>;
  verifyOtp(email: string, verificationId: string, token: string, isExistingUser: boolean): Promise<{ userId: string; email: string }>;
  session(): Promise<{ userId: string; email: string } | null>;
  signOut(): Promise<void>;
  getVault(): Promise<CloudVaultRow | null>;
  getVaultMeta(): Promise<CloudVaultMeta | null>;
  createVault(data: unknown, deviceLabel: string): Promise<{ id: number; revision: number }>;
  casUpdateVault(id: number, baseRevision: number, data: unknown, deviceLabel: string): Promise<{ id: number; revision: number } | null>;
  listAssetIds(): Promise<string[]>;
  getAsset(id: string): Promise<CloudAsset | null>;
  putAsset(asset: CloudAsset): Promise<void>;
  deleteAsset(id: string): Promise<void>;
  insertConflict(row: { vaultId: number | null; localRevision: number | null; remoteRevision: number | null; reason: string; data: unknown }): Promise<void>;
  listConflicts(): Promise<CloudConflictRow[]>;
  getConflict(id: number): Promise<CloudConflictRow | null>;
  deleteConflict(id: number): Promise<void>;
}

export class SyncCloudError extends Error {
  offline: boolean;
  detail?: unknown;
  constructor(message: string, offline = false, detail?: unknown) {
    super(message);
    this.name = 'SyncCloudError';
    this.offline = offline;
    this.detail = detail;
  }
}

interface CloudResultLike<T = unknown> {
  data?: T;
  error?: unknown;
  status?: number;
  success?: boolean;
}

function describeCloudError(error: unknown): string {
  if (!error) return '未知错误';
  if (typeof error === 'string') return error;
  const record = error as Record<string, unknown>;
  const message = record.message ?? record.error_description ?? record.error ?? record.msg;
  const code = record.code ?? record.error;
  if (typeof message === 'string' && message) return code && String(code) !== message ? `${String(code)}：${message}` : message;
  try {
    return JSON.stringify(error).slice(0, 200);
  } catch {
    return String(error);
  }
}

function looksOffline(error: unknown): boolean {
  if (!error) return false;
  const record = error as Record<string, unknown>;
  const kind = String(record.kind ?? record.type ?? record.name ?? '');
  const message = String(record.message ?? error);
  return (
    /network|offline|timeout|abort/i.test(kind) ||
    /failed to fetch|fetch failed|network|request to .* failed|timeout|aborted|ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT|socket/i.test(message)
  );
}

function unwrap<T>(result: CloudResultLike<T>, what: string): T | undefined {
  if (result && result.error) {
    const offline = looksOffline(result.error);
    throw new SyncCloudError(`${what}失败：${describeCloudError(result.error)}`, offline, result.error);
  }
  return result?.data;
}

/** 桌面端使用的真实云客户端：SDK 在主进程（Node 22 / Electron 45）里运行，自带 fetch 与令牌续期。 */
export function createSdkSyncCloud(options: { storage: CloudAuthStorage; fetchImpl?: typeof fetch }): SyncCloud {
  const baseFetch = options.fetchImpl ?? fetch;
  // 会话刷新句柄绑定 appId + Origin。主进程没有浏览器自动附带的 Origin，这里显式补上已发布域名。
  const withOrigin: typeof fetch = (input, init) => {
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    if (!headers.has('Origin')) headers.set('Origin', APP_ORIGIN);
    return baseFetch(input, { ...init, headers });
  };
  const cloud = createWorkBuddyCloud({
    endpoint: CLOUD_CONFIG.endpoint,
    oauthRelayBaseUrl: CLOUD_CONFIG.oauthRelayBaseUrl,
    publishableKey: CLOUD_CONFIG.publishableKey,
    storage: options.storage,
    fetch: withOrigin
  });
  const db = cloud.database as any;
  const table = (name: string) => db.from(name);

  const sessionUser = async (): Promise<{ userId: string; email: string } | null> => {
    const result = await cloud.auth.getSession();
    const session = unwrap<any>(result as CloudResultLike<any>, '读取登录状态');
    if (!session || !session.user) return null;
    return { userId: String(session.user.id ?? ''), email: String(session.user.email ?? '') };
  };

  return {
    async sendOtp(email) {
      const result = await cloud.auth.sendOtp({ email });
      const data = unwrap<any>(result as CloudResultLike<any>, '发送验证码');
      if (!data || !data.verificationId) throw new SyncCloudError('发送验证码失败：服务未返回校验编号');
      return { verificationId: String(data.verificationId), isExistingUser: Boolean(data.isExistingUser) };
    },
    async verifyOtp(email, verificationId, token, isExistingUser) {
      const result = await cloud.auth.verifyOtp({ email, verificationId, token, isExistingUser });
      const session = unwrap<any>(result as CloudResultLike<any>, '验证码校验');
      if (!session || !session.user) throw new SyncCloudError('登录失败：未取得会话');
      return { userId: String(session.user.id ?? ''), email: String(session.user.email ?? email) };
    },
    session: sessionUser,
    async signOut() {
      const result = await cloud.auth.signOut();
      if (result && (result as CloudResultLike).error) throw new SyncCloudError(describeCloudError((result as CloudResultLike).error), looksOffline((result as CloudResultLike).error));
    },
    async getVault() {
      const result = await table('suishi_vaults')
        .select('id, revision, data, schema_version, updated_at, device_label')
        .limit(1);
      const rows = unwrap<any[]>(result as CloudResultLike<any[]>, '读取云端册页') ?? [];
      const row = rows[0];
      if (!row || row.id === undefined || row.id === null) return null;
      return {
        id: Number(row.id),
        revision: Number(row.revision ?? 1),
        data: row.data ?? {},
        schemaVersion: Number(row.schema_version ?? 3),
        updatedAt: row.updated_at ?? null,
        deviceLabel: row.device_label ?? null
      };
    },
    async getVaultMeta() {
      const result = await table('suishi_vaults')
        .select('id, revision, schema_version, updated_at, device_label')
        .limit(1);
      const rows = unwrap<any[]>(result as CloudResultLike<any[]>, '读取云端册页版本') ?? [];
      const row = rows[0];
      if (!row || row.id === undefined || row.id === null) return null;
      return {
        id: Number(row.id),
        revision: Number(row.revision ?? 1),
        schemaVersion: Number(row.schema_version ?? 3),
        updatedAt: row.updated_at ?? null,
        deviceLabel: row.device_label ?? null
      };
    },
    async createVault(data, deviceLabel) {
      const result = await table('suishi_vaults')
        .insert({ data, revision: 1, schema_version: 3, vault_name: '我的岁时笺', device_label: deviceLabel })
        .select('id, revision');
      const rows = unwrap<any[]>(result as CloudResultLike<any[]>, '创建云端册页') ?? [];
      const row = rows[0];
      if (!row) throw new SyncCloudError('创建云端册页失败：服务未返回记录');
      return { id: Number(row.id), revision: Number(row.revision ?? 1) };
    },
    async casUpdateVault(id, baseRevision, data, deviceLabel) {
      const result = await table('suishi_vaults')
        .update({ data, revision: baseRevision + 1, schema_version: 3, device_label: deviceLabel, updated_at: new Date().toISOString() })
        .eq('id', id)
        .eq('revision', baseRevision)
        .select('id, revision');
      const rows = unwrap<any[]>(result as CloudResultLike<any[]>, '更新云端册页') ?? [];
      const row = rows[0];
      // 0 行 = 版本已被另一台设备推进（CAS 冲突），交给上层走冲突副本流程。
      if (!row) return null;
      return { id: Number(row.id), revision: Number(row.revision ?? baseRevision + 1) };
    },
    async listAssetIds() {
      const result = await table('suishi_assets').select('id');
      const rows = unwrap<any[]>(result as CloudResultLike<any[]>, '读取云端图片目录') ?? [];
      return rows.map((row) => String(row.id));
    },
    async getAsset(id) {
      const result = await table('suishi_assets').select('id, mime, width, height, byte_size, data, thumb').eq('id', id).limit(1);
      const rows = unwrap<any[]>(result as CloudResultLike<any[]>, '读取云端图片') ?? [];
      const row = rows[0];
      if (!row) return null;
      return {
        id: String(row.id),
        mime: String(row.mime ?? 'image/webp'),
        width: Number(row.width ?? 1),
        height: Number(row.height ?? 1),
        byteSize: Number(row.byte_size ?? 0),
        data: String(row.data ?? ''),
        thumb: String(row.thumb ?? '')
      };
    },
    async putAsset(asset) {
      const insert = await table('suishi_assets').insert({
        id: asset.id,
        mime: asset.mime,
        width: asset.width,
        height: asset.height,
        byte_size: asset.byteSize,
        data: asset.data,
        thumb: asset.thumb
      });
      if (!insert || !(insert as CloudResultLike).error) return;
      // 已存在则更新（同一张图片内容变化）。
      const update = await table('suishi_assets')
        .update({ mime: asset.mime, width: asset.width, height: asset.height, byte_size: asset.byteSize, data: asset.data, thumb: asset.thumb, updated_at: new Date().toISOString() })
        .eq('id', asset.id);
      if (update && (update as CloudResultLike).error) {
        throw new SyncCloudError(`上传图片失败：${describeCloudError((insert as CloudResultLike).error)}`, false, insert);
      }
    },
    async deleteAsset(id) {
      const result = await table('suishi_assets').delete().eq('id', id);
      if (result && (result as CloudResultLike).error) unwrap(result as CloudResultLike, '删除云端图片');
    },
    async insertConflict(row) {
      const result = await table('suishi_conflicts')
        .insert({ vault_id: row.vaultId, local_revision: row.localRevision, remote_revision: row.remoteRevision, reason: row.reason, data: row.data })
        .select('id');
      unwrap<any[]>(result as CloudResultLike<any[]>, '保存冲突副本');
    },
    async listConflicts() {
      const result = await table('suishi_conflicts')
        .select('id, local_revision, remote_revision, reason, data, created_at')
        .order('created_at', { ascending: false });
      const rows = unwrap<any[]>(result as CloudResultLike<any[]>, '读取冲突副本') ?? [];
      return rows.map((row) => ({
        id: Number(row.id),
        localRevision: row.local_revision === null || row.local_revision === undefined ? null : Number(row.local_revision),
        remoteRevision: row.remote_revision === null || row.remote_revision === undefined ? null : Number(row.remote_revision),
        reason: row.reason ?? null,
        data: row.data ?? {},
        createdAt: String(row.created_at ?? '')
      }));
    },
    async getConflict(id) {
      const result = await table('suishi_conflicts').select('id, local_revision, remote_revision, reason, data, created_at').eq('id', id).limit(1);
      const rows = unwrap<any[]>(result as CloudResultLike<any[]>, '读取冲突副本') ?? [];
      const row = rows[0];
      if (!row) return null;
      return {
        id: Number(row.id),
        localRevision: row.local_revision === null || row.local_revision === undefined ? null : Number(row.local_revision),
        remoteRevision: row.remote_revision === null || row.remote_revision === undefined ? null : Number(row.remote_revision),
        reason: row.reason ?? null,
        data: row.data ?? {},
        createdAt: String(row.created_at ?? '')
      };
    },
    async deleteConflict(id) {
      const result = await table('suishi_conflicts').delete().eq('id', id);
      if (result && (result as CloudResultLike).error) unwrap(result as CloudResultLike, '删除冲突副本');
    }
  };
}
