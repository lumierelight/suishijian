import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Vault } from '../src/main/data/vault';
import { SyncEngine, splitBackupForCloud, assembleBackupFromCloud, assetDigest } from '../src/main/sync/engine';
import type { CloudAsset, CloudConflictRow, CloudVaultRow, SyncCloud } from '../src/main/sync/cloudClient';
import type { PersistedSyncState, SyncStoreLike } from '../src/main/sync/store';
import { EncryptedSessionStorage, MemorySessionStorage, defaultSyncState } from '../src/main/sync/store';
import type { BackupData, OccasionInput, TodoInput } from '../src/shared/types';

const CODE = '246810';

class MemoryStore implements SyncStoreLike {
  state: PersistedSyncState = defaultSyncState();
  saves = 0;
  load(): PersistedSyncState {
    return JSON.parse(JSON.stringify(this.state));
  }
  save(state: PersistedSyncState): void {
    this.state = JSON.parse(JSON.stringify(state));
    this.saves += 1;
  }
}

interface BackendVault {
  id: number;
  owner: string;
  revision: number;
  data: any;
  schemaVersion: number;
  updatedAt: string;
  deviceLabel: string | null;
}

/** 模拟云端（单账号一册 + CAS + 资产表 + 冲突表），所有设备共享同一个 Backend 实例。 */
class Backend {
  users = new Map<string, { userId: string; email: string }>();
  vaults = new Map<string, BackendVault>();
  assets = new Map<string, Map<string, CloudAsset>>();
  conflicts: { owner: string; row: CloudConflictRow }[] = [];
  networkDown = false;
  vaultWrites = 0;
  assetWrites = 0;
  nextVaultId = 1;
  nextConflictId = 1;

  failNetwork(): never {
    throw new Error('fetch failed: network timeout');
  }
}

class FakeCloud implements SyncCloud {
  user: { userId: string; email: string } | null = null;
  pending: { email: string; verificationId: string; code: string } | null = null;

  constructor(private readonly backend: Backend) {}

  async sendOtp(email: string) {
    if (this.backend.networkDown) this.backend.failNetwork();
    this.pending = { email, verificationId: 'vid-' + email, code: CODE };
    const existing = this.backend.users.has(email);
    return { verificationId: this.pending.verificationId, isExistingUser: existing };
  }

  async verifyOtp(email: string, verificationId: string, token: string) {
    if (this.backend.networkDown) this.backend.failNetwork();
    if (!this.pending || this.pending.email !== email || this.pending.verificationId !== verificationId || token !== this.pending.code) {
      throw new Error('验证码不正确或已过期');
    }
    let user = this.backend.users.get(email);
    if (!user) {
      user = { userId: 'u-' + email, email };
      this.backend.users.set(email, user);
    }
    this.user = user;
    return { ...user };
  }

  async session() {
    return this.user ? { ...this.user } : null;
  }

  async signOut() {
    this.user = null;
  }

  private owner(): string {
    if (!this.user) throw new Error('未登录');
    return this.user.userId;
  }

  private ownVault(): BackendVault | undefined {
    return this.backend.vaults.get(this.owner());
  }

  async getVault(): Promise<CloudVaultRow | null> {
    if (this.backend.networkDown) this.backend.failNetwork();
    const row = this.ownVault();
    if (!row) return null;
    return { id: row.id, revision: row.revision, data: JSON.parse(JSON.stringify(row.data)), schemaVersion: row.schemaVersion, updatedAt: row.updatedAt, deviceLabel: row.deviceLabel };
  }

  async getVaultMeta() {
    if (this.backend.networkDown) this.backend.failNetwork();
    const row = this.ownVault();
    if (!row) return null;
    return { id: row.id, revision: row.revision, schemaVersion: row.schemaVersion, updatedAt: row.updatedAt, deviceLabel: row.deviceLabel };
  }

  async createVault(data: unknown, deviceLabel: string) {
    if (this.backend.networkDown) this.backend.failNetwork();
    if (this.ownVault()) throw new Error('已有册页');
    const row: BackendVault = { id: this.backend.nextVaultId++, owner: this.owner(), revision: 1, data: JSON.parse(JSON.stringify(data)), schemaVersion: 3, updatedAt: new Date().toISOString(), deviceLabel };
    this.backend.vaults.set(row.owner, row);
    this.backend.vaultWrites += 1;
    return { id: row.id, revision: row.revision };
  }

  async casUpdateVault(id: number, baseRevision: number, data: unknown, deviceLabel: string) {
    if (this.backend.networkDown) this.backend.failNetwork();
    const row = this.ownVault();
    if (!row || row.id !== id || row.revision !== baseRevision) return null;
    row.revision = baseRevision + 1;
    row.data = JSON.parse(JSON.stringify(data));
    row.deviceLabel = deviceLabel;
    row.updatedAt = new Date().toISOString();
    this.backend.vaultWrites += 1;
    return { id: row.id, revision: row.revision };
  }

  private ownAssets(): Map<string, CloudAsset> {
    let map = this.backend.assets.get(this.owner());
    if (!map) {
      map = new Map();
      this.backend.assets.set(this.owner(), map);
    }
    return map;
  }

  async listAssetIds() {
    if (this.backend.networkDown) this.backend.failNetwork();
    return [...this.ownAssets().keys()];
  }

  async getAsset(id: string) {
    if (this.backend.networkDown) this.backend.failNetwork();
    const asset = this.ownAssets().get(id);
    return asset ? { ...asset } : null;
  }

  async putAsset(asset: CloudAsset) {
    if (this.backend.networkDown) this.backend.failNetwork();
    this.ownAssets().set(asset.id, { ...asset });
    this.backend.assetWrites += 1;
  }

  async deleteAsset(id: string) {
    if (this.backend.networkDown) this.backend.failNetwork();
    this.ownAssets().delete(id);
  }

  async insertConflict(row: { vaultId: number | null; localRevision: number | null; remoteRevision: number | null; reason: string; data: unknown }) {
    if (this.backend.networkDown) this.backend.failNetwork();
    const stored: CloudConflictRow = {
      id: this.backend.nextConflictId++,
      localRevision: row.localRevision,
      remoteRevision: row.remoteRevision,
      reason: row.reason,
      data: JSON.parse(JSON.stringify(row.data)),
      createdAt: new Date().toISOString()
    };
    this.backend.conflicts.push({ owner: this.owner(), row: stored });
  }

  async listConflicts() {
    if (this.backend.networkDown) this.backend.failNetwork();
    return this.backend.conflicts.filter((item) => item.owner === this.owner()).map((item) => ({ ...item.row }));
  }

  async getConflict(id: number) {
    if (this.backend.networkDown) this.backend.failNetwork();
    const found = this.backend.conflicts.find((item) => item.owner === this.owner() && item.row.id === id);
    return found ? { ...found.row } : null;
  }

  async deleteConflict(id: number) {
    if (this.backend.networkDown) this.backend.failNetwork();
    this.backend.conflicts = this.backend.conflicts.filter((item) => !(item.owner === this.owner() && item.row.id === id));
  }
}

const occasionInput = (title: string): OccasionInput => ({
  title,
  kind: 'other',
  personId: null,
  calendar: 'solar',
  recurrence: 'once',
  year: 2027,
  month: 5,
  day: 20,
  lunarLeap: false,
  leapPolicy: 'regular',
  reminderEnabled: false,
  reminderOffsetDays: 0,
  reminderTime: '09:00',
  note: ''
});

const todoInput = (title: string): TodoInput => ({
  title,
  note: '',
  startDate: '2027-01-02',
  endDate: '2027-01-02',
  allDay: true,
  startTime: null,
  endTime: null,
  reminderEnabled: false,
  reminderLeadMinutes: 0
});

interface Device {
  name: string;
  vault: Vault;
  store: MemoryStore;
  cloud: FakeCloud;
  engine: SyncEngine;
  online: boolean;
  applied: number;
}

function makeDevice(backend: Backend, name: string, options: { debounceMs?: number; pollMs?: number; idlePollMs?: number; isForeground?: () => boolean } = {}): Device {
  const vault = new Vault(':memory:');
  const store = new MemoryStore();
  const cloud = new FakeCloud(backend);
  const device: Device = { name, vault, store, cloud, online: true, applied: 0, engine: null as unknown as SyncEngine };
  device.engine = new SyncEngine({
    cloud,
    store,
    getVaultData: () => vault.backupData(),
    getVaultPath: () => `C:/虚拟/${name}.suishijian`,
    applyRemoteData: (data) => {
      device.applied += 1;
      vault.replaceFromBackup(data);
    },
    mergeRemoteData: (data) => {
      device.applied += 1;
      vault.importBackup(data);
    },
    isOnline: () => device.online,
    isForeground: options.isForeground,
    idlePollMs: options.idlePollMs,
    timers: {
      setTimeout: (fn, ms) => setTimeout(fn, ms),
      clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
      setInterval: (fn, ms) => {
        const handle = setInterval(fn, ms);
        (handle as { unref?: () => void }).unref?.();
        return handle;
      },
      clearInterval: (handle) => clearInterval(handle as ReturnType<typeof setInterval>)
    },
    debounceMs: options.debounceMs ?? 10,
    pollMs: options.pollMs ?? 60_000
  });
  return device;
}

async function waitFor(check: () => boolean, message: string, timeoutMs = 4000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (check()) return;
    await new Promise((resolve) => setTimeout(resolve, 15));
  }
  throw new Error('等待超时：' + message);
}

async function login(device: Device, email: string): Promise<void> {
  const start = await device.engine.sendOtp(email);
  await device.engine.verifyOtp({ email, verificationId: start.verificationId, token: CODE, isExistingUser: start.isExistingUser });
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test('防抖合并：连续多次本地改动只推送一个云端版本', async () => {
  const backend = new Backend();
  const a = makeDevice(backend, 'A', { debounceMs: 40 });
  await login(a, 'debounce@test.dev');
  a.vault.createGroup({ name: '家人', color: '#b9523f' });
  await a.engine.bind('upload');
  assert.equal(backend.vaultWrites, 1);
  for (let i = 0; i < 5; i += 1) {
    a.vault.createTodo(todoInput('合并待办 ' + i));
    a.engine.markLocalChange();
  }
  await waitFor(() => a.engine.state().status === 'synced' && backend.vaults.get('u-debounce@test.dev')?.revision === 2, '防抖后推送到第 2 版');
  await sleep(80);
  assert.equal(backend.vaults.get('u-debounce@test.dev')?.revision, 2, '五次改动应合并为一次推送');
  assert.equal((backend.vaults.get('u-debounce@test.dev')?.data.todos ?? []).length, 5, '合并后的文档应包含全部五次改动');
  assert.equal(a.engine.state().lastSyncedRevision, 2);
  a.engine.dispose();
});

test('同一账号两台设备：上传后另一台拉取，双向自动同步且无回环', async () => {
  const backend = new Backend();
  const a = makeDevice(backend, 'A', { debounceMs: 10, pollMs: 40 });
  const b = makeDevice(backend, 'B', { debounceMs: 10, pollMs: 40 });
  await login(a, 'pair@test.dev');
  a.vault.createGroup({ name: '故人', color: '#547b72' });
  a.vault.createPerson({ name: '林晚', groupId: a.vault.snapshot().groups.find((g) => g.name === '故人')!.id, note: '' });
  await a.engine.bind('upload');
  assert.equal(backend.vaults.get('u-pair@test.dev')?.revision, 1);

  // 第二台设备：同一账号登录、云端已有册页，选择「从云端拉取」绑定。
  await login(b, 'pair@test.dev');
  const stateAfterLogin = b.engine.state();
  assert.equal(stateAfterLogin.signedIn, true);
  assert.equal(stateAfterLogin.remoteExists, true);
  assert.equal(stateAfterLogin.bound, false, '未绑定前不应自动拉取覆盖本地册');
  await b.engine.bind('download');
  assert.equal(b.vault.snapshot().people.length, 1);
  assert.equal(b.vault.snapshot().people[0].name, '林晚');
  assert.equal(b.applied, 1);

  // A 改 → B 在定时核对里自动看到（不点任何按钮）。
  a.vault.createOccasion(occasionInput('立春雅集'));
  a.engine.markLocalChange();
  await waitFor(() => b.vault.snapshot().occasions.some((o) => o.title === '立春雅集'), 'B 自动拉取到 A 的纪念');
  assert.equal(backend.vaults.get('u-pair@test.dev')?.revision, 2);

  // 反向：B 改 → A 自动看到。
  b.vault.createTodo(todoInput('给故人写信'));
  b.engine.markLocalChange();
  await waitFor(() => a.vault.snapshot().todos.some((t) => t.title === '给故人写信'), 'A 自动拉取到 B 的待办');
  assert.equal(backend.vaults.get('u-pair@test.dev')?.revision, 3);

  // 回环抑制：应用远端后两台设备都不应再触发上传。
  await sleep(160);
  assert.equal(backend.vaultWrites, 3, '应用远端版本不应回推新版本');
  assert.equal(a.engine.state().status, 'synced');
  assert.equal(b.engine.state().status, 'synced');
  a.engine.dispose();
  b.engine.dispose();
});

test('冲突：两端同时改动不静默覆盖，后提交方留下冲突副本，恢复后可回传', async () => {
  const backend = new Backend();
  const a = makeDevice(backend, 'A', { debounceMs: 10, pollMs: 600_000 });
  const b = makeDevice(backend, 'B', { debounceMs: 10, pollMs: 600_000 });
  await login(a, 'conflict@test.dev');
  a.vault.createTodo(todoInput('共同待办'));
  await a.engine.bind('upload');
  await login(b, 'conflict@test.dev');
  await b.engine.bind('download');
  assert.equal(b.vault.snapshot().todos.length, 1);

  // A 先改动并推送成功（第 2 版）。
  a.vault.createTodo(todoInput('A 的改动'));
  a.engine.markLocalChange();
  await waitFor(() => backend.vaults.get('u-conflict@test.dev')?.revision === 2, 'A 推送成功');

  // B 仍在本地旧版本（第 1 版）上改动，防抖到点后推不上去 → 走冲突。
  b.vault.createTodo(todoInput('B 的改动'));
  b.engine.markLocalChange();
  await waitFor(() => b.engine.state().status === 'conflict', 'B 进入冲突状态');
  const bState = b.engine.state();
  assert.equal(bState.lastSyncedRevision, 2, '冲突后 B 采纳云端第 2 版');
  assert.equal(backend.vaults.get('u-conflict@test.dev')?.revision, 2, '云端不被静默覆盖');
  assert.equal(bState.conflicts.length, 1, '生成一份冲突副本');
  // B 采纳云端后本地只剩 A 的改动；B 自己的改动在冲突副本里。
  assert.ok(!b.vault.snapshot().todos.some((t) => t.title === 'B 的改动'));
  assert.ok(b.vault.snapshot().todos.some((t) => t.title === 'A 的改动'));
  const conflictId = bState.conflicts[0].id;
  const conflictData = await b.engine.conflictData(conflictId);
  assert.ok(conflictData.todos.some((t) => t.title === 'B 的改动'), '冲突副本保留 B 的改动');
  assert.ok(conflictData.todos.some((t) => t.title === '共同待办'), '冲突副本基于 B 改动前的本机册（含共同的待办）');
  assert.ok(!conflictData.todos.some((t) => t.title === 'A 的改动'), '冲突副本是本机改动时的快照，不含未拉取的 A 版本');

  // 恢复冲突副本：把 B 的改动合并回当前册页（不覆盖云端已有的 A 改动），并推成云端第 3 版。
  await b.engine.restoreConflict(conflictId);
  await waitFor(() => backend.vaults.get('u-conflict@test.dev')?.revision === 3, '恢复后推成第 3 版');
  assert.ok(b.vault.snapshot().todos.some((t) => t.title === 'B 的改动'));
  assert.ok(b.vault.snapshot().todos.some((t) => t.title === 'A 的改动'), '恢复冲突副本不应冲掉已采纳的云端改动');
  await a.engine.pull('test');
  assert.ok(a.vault.snapshot().todos.some((t) => t.title === 'B 的改动'), 'A 拉取到 B 恢复的改动');
  assert.ok(a.vault.snapshot().todos.some((t) => t.title === 'A 的改动'), 'A 自己的改动仍在云端册页里');
  assert.equal(b.engine.state().conflicts.length, 0, '恢复后该冲突副本被移除');
  a.engine.dispose();
  b.engine.dispose();
});

test('离线修改先落本地：恢复联网后自动补传', async () => {
  const backend = new Backend();
  const a = makeDevice(backend, 'A', { debounceMs: 10, pollMs: 60 });
  const b = makeDevice(backend, 'B', { debounceMs: 10, pollMs: 60 });
  await login(a, 'offline@test.dev');
  a.vault.createTodo(todoInput('初始'));
  await a.engine.bind('upload');
  await login(b, 'offline@test.dev');
  await b.engine.bind('download');

  a.online = false;
  backend.networkDown = true;
  a.vault.createTodo(todoInput('离线时写的两件事之一'));
  a.engine.markLocalChange();
  a.vault.createTodo(todoInput('离线时写的两件事之二'));
  a.engine.markLocalChange();
  await sleep(80);
  assert.equal(a.engine.state().status, 'pending', '离线时保持待同步');
  assert.equal(a.engine.state().lastSyncedRevision, 1);
  assert.ok(a.vault.snapshot().todos.some((t) => t.title === '离线时写的两件事之一'), '离线改动仍在本地');
  assert.equal(b.vault.snapshot().todos.length, 1);

  // 恢复联网：无需用户操作，轮询到点即自动补传，B 也自动看到。
  backend.networkDown = false;
  a.online = true;
  await waitFor(() => backend.vaults.get('u-offline@test.dev')?.revision === 2, '恢复联网后自动补传');
  await waitFor(() => b.vault.snapshot().todos.length === 3, 'B 收到离线期间的两条改动');
  assert.equal(a.engine.state().status, 'synced');
  a.engine.dispose();
  b.engine.dispose();
});

test('schema 版本保护：云端文档版本高于本程序时不应用并提示升级', async () => {
  const backend = new Backend();
  const a = makeDevice(backend, 'A');
  await login(a, 'schema@test.dev');
  a.vault.createTodo(todoInput('本机数据'));
  await a.engine.bind('upload');
  const row = backend.vaults.get('u-schema@test.dev')!;
  row.schemaVersion = 4;
  row.revision = 2;
  row.data = { ...row.data, todos: [] };
  await a.engine.pull('test');
  const state = a.engine.state();
  assert.equal(state.status, 'error');
  assert.match(state.message, /升级/);
  assert.ok(a.vault.snapshot().todos.some((t) => t.title === '本机数据'), '本机册页保持原样');
  assert.equal(state.lastSyncedRevision, 1);
  a.engine.dispose();
});

test('日记图片：文档只存元数据，图片走独立资源表，另一台设备可完整读回', async () => {
  const backend = new Backend();
  const a = makeDevice(backend, 'A', { debounceMs: 10, pollMs: 60_000 });
  const b = makeDevice(backend, 'B', { debounceMs: 10, pollMs: 60_000 });
  await login(a, 'image@test.dev');
  const full = Buffer.from('fake-webp-bytes-0123456789').toString('base64');
  const thumb = Buffer.from('thumb').toString('base64');
  let entry = a.vault.saveDiary({ date: '2027-01-01', title: '元旦', html: '<p>今日有雪</p>' })!;
  entry = a.vault.addDiaryImage({ date: '2027-01-01', data: full, thumb, width: 10, height: 8, caption: '雪', byteSize: 24 });
  a.engine.markLocalChange();
  await a.engine.bind('upload');
  await waitFor(() => a.engine.state().status === 'synced', 'A 图片同步完成');

  const docRow = backend.vaults.get('u-image@test.dev')!;
  assert.equal(docRow.data.diaryImages.length, 1);
  assert.equal(docRow.data.diaryImages[0].data, '', '云端文档不应内嵌图片数据');
  assert.equal(docRow.data.diaryImages[0].thumb, '', '云端文档不应内嵌缩略图');
  const assets = backend.assets.get('u-image@test.dev')!;
  assert.equal(assets.size, 1);
  assert.equal(assets.get(entry.images[0].id)?.data, full);

  await login(b, 'image@test.dev');
  await b.engine.bind('download');
  const got = b.vault.getDiary('2027-01-01');
  assert.ok(got);
  assert.equal(got!.images.length, 1);
  assert.equal(got!.images[0].caption, '雪');
  assert.equal(b.vault.diaryImage(got!.images[0].id, 'full'), `data:image/webp;base64,${full}`);
  assert.equal(b.vault.diaryImage(got!.images[0].id, 'thumb'), `data:image/webp;base64,${thumb}`);

  // 删除图片后同步：云端资源随之清理（不遗留占位）。
  a.vault.removeDiaryImage(entry.images[0].id);
  a.vault.saveDiary({ date: '2027-01-01', title: '元旦', html: '<p>今日有雪</p>' });
  a.engine.markLocalChange();
  await waitFor(() => assets.size === 0, '删除图片后云端资源清理');
  a.engine.dispose();
  b.engine.dispose();
});

test('文档拆分与组装：元数据进文档、blob 进资源，回读与原文一致', async () => {
  const vault = new Vault(':memory:');
  const full = Buffer.from('another-image').toString('base64');
  const thumb = Buffer.from('t').toString('base64');
  vault.saveDiary({ date: '2027-02-02', title: '试', html: '<p>字</p>' });
  const entry = vault.addDiaryImage({ date: '2027-02-02', data: full, thumb, width: 3, height: 4, caption: '', byteSize: 13 });
  const data: BackupData = vault.backupData();
  const { doc, assets } = splitBackupForCloud(data);
  assert.equal(assets.length, 1);
  assert.equal(doc.diaryImages?.[0].data, '');
  const assetMap = new Map(assets.map((asset) => [asset.id, asset]));
  const restored = await assembleBackupFromCloud(doc, async (id) => assetMap.get(id) ?? null);
  assert.equal(restored.diaryImages?.[0].data, full);
  assert.equal(restored.diaryImages?.[0].thumb, thumb);
  assert.equal(assetDigest(assets[0]).length, 40);
  // 缺资源时必须报错，而不是静默丢掉图片。
  await assert.rejects(() => assembleBackupFromCloud(doc, async () => null), /缺少图片/);
  assert.ok(entry.images[0]);
  vault.close();
});

test('绑定方式：合并（merge）保留本地既有条目并把远端条目并入后上传', async () => {
  const backend = new Backend();
  const a = makeDevice(backend, 'A', { debounceMs: 10, pollMs: 600_000 });
  await login(a, 'merge@test.dev');
  a.vault.createTodo(todoInput('A 的待办'));
  await a.engine.bind('upload');

  // B 是同账号的另一台设备：先登录，本地已有一条自己的待办；未绑定时云端改动不会覆盖本地。
  const b = makeDevice(backend, 'B', { debounceMs: 10, pollMs: 600_000 });
  await login(b, 'merge@test.dev');
  b.vault.createTodo(todoInput('B 本地原有'));
  assert.equal(b.engine.state().bound, false);
  assert.equal(b.engine.state().remoteExists, true);
  await b.engine.bind('merge');
  await waitFor(() => backend.vaults.get('u-merge@test.dev')?.revision === 2, '合并后上传第 2 版');
  const merged = backend.vaults.get('u-merge@test.dev')!.data.todos.map((t: { title: string }) => t.title).sort();
  assert.deepEqual(merged, ['A 的待办', 'B 本地原有']);
  a.engine.dispose();
  b.engine.dispose();
});

test('窗口失焦：定时核对降为 idlePollMs 一次，本地改动仍立即推送；回到前台恢复 pollMs', async () => {
  const backend = new Backend();
  let foreground = true;
  const a = makeDevice(backend, 'A', { debounceMs: 10, pollMs: 25, idlePollMs: 300, isForeground: () => foreground });
  const b = makeDevice(backend, 'B', { debounceMs: 10, pollMs: 600_000 });
  await login(a, 'idle@test.dev');
  a.vault.createTodo(todoInput('初始'));
  await a.engine.bind('upload');
  await login(b, 'idle@test.dev');
  await b.engine.bind('download');

  // 失焦：B 推新版本，A 不会马上按前台频率（25ms）拉取。
  foreground = false;
  b.vault.createTodo(todoInput('B 的远端改动'));
  b.engine.markLocalChange();
  await waitFor(() => backend.vaults.get('u-idle@test.dev')?.revision === 2, 'B 推送成功');
  await sleep(120);
  assert.ok(!a.vault.snapshot().todos.some((t) => t.title === 'B 的远端改动'), '失焦期间不应按前台频率轮询');

  // 回到前台：下一拍即拉取。
  foreground = true;
  await waitFor(() => a.vault.snapshot().todos.some((t) => t.title === 'B 的远端改动'), '回到前台自动拉取');

  // 失焦足够久（> idlePollMs）仍会做一次低频核对。
  foreground = false;
  b.vault.createTodo(todoInput('B 的第二次改动'));
  b.engine.markLocalChange();
  await waitFor(() => backend.vaults.get('u-idle@test.dev')?.revision === 3, 'B 第二次推送成功');
  await waitFor(() => a.vault.snapshot().todos.some((t) => t.title === 'B 的第二次改动'), '后台低频核对最终也拉到', 3000);

  // 失焦时本地改动仍立即推送。
  a.vault.createTodo(todoInput('A 后台改动'));
  a.engine.markLocalChange();
  await waitFor(() => backend.vaults.get('u-idle@test.dev')?.revision === 4, '后台本地改动仍立即推送');
  a.engine.dispose();
  b.engine.dispose();
});

test('会话存储：整份加密后落盘并还原；安全存储不可用时只留内存、绝不落盘明文/base64', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'suishi-sync-store-'));
  const file = path.join(dir, 'session.bin');
  const box = {
    available: () => true,
    encrypt: (plain: string) => Buffer.from('X' + plain, 'utf8').toString('base64'),
    decrypt: (cipher: string) => {
      const raw = Buffer.from(cipher, 'base64').toString('utf8');
      if (!raw.startsWith('X')) throw new Error('bad');
      return raw.slice(1);
    }
  };
  const storage = new EncryptedSessionStorage(file, box);
  assert.equal(storage.canPersist(), true);
  storage.setItem('session', '{"refreshToken":"secret-refresh"}');
  const onDisk = fs.readFileSync(file, 'utf8');
  assert.ok(!onDisk.includes('secret-refresh'), '磁盘上不应出现明文令牌');
  assert.ok(onDisk.includes('enc:'), '应使用系统安全存储加密');
  const reopened = new EncryptedSessionStorage(file, box);
  assert.equal(reopened.getItem('session'), '{"refreshToken":"secret-refresh"}');
  reopened.removeItem('session');
  assert.equal(new EncryptedSessionStorage(file, box).getItem('session'), null);

  // 旧版本在安全存储不可用时留下的 b64: 条目不应被读取，并会被清除。
  const legacyFile = path.join(dir, 'legacy.bin');
  fs.writeFileSync(legacyFile, JSON.stringify({ session: 'b64:' + Buffer.from('legacy-secret', 'utf8').toString('base64') }), 'utf8');
  const legacy = new EncryptedSessionStorage(legacyFile, box);
  assert.equal(legacy.getItem('session'), null, '旧版 b64 回退条目不应被读取');
  assert.ok(!fs.readFileSync(legacyFile, 'utf8').includes('b64:'), '旧版 b64 回退条目应被清除');

  // 安全存储不可用：只在本次运行内存中可用，不创建/写入会话文件，重启后不保留。
  const fallbackFile = path.join(dir, 'fallback.bin');
  const fallback = new EncryptedSessionStorage(fallbackFile, { ...box, available: () => false });
  assert.equal(fallback.canPersist(), false);
  fallback.setItem('session', 'plain');
  assert.equal(fs.existsSync(fallbackFile), false, '安全存储不可用时不应写会话文件');
  assert.equal(fallback.getItem('session'), 'plain', '本次运行内仍可在内存中使用');
  assert.equal(new EncryptedSessionStorage(fallbackFile, { ...box, available: () => false }).getItem('session'), null, '重启后不保留');

  // 安全存储中途加密失败：不落盘明文，仅内存保留。
  const brokenFile = path.join(dir, 'broken.bin');
  const broken = new EncryptedSessionStorage(brokenFile, { ...box, encrypt: () => { throw new Error('available but failed'); } });
  broken.setItem('session', 'plain2');
  assert.equal(fs.existsSync(brokenFile), false, '加密失败时不应写明文');
  assert.equal(broken.getItem('session'), 'plain2');

  const memory = new MemorySessionStorage();
  memory.setItem('a', 'b');
  assert.equal(memory.getItem('a'), 'b');
  memory.removeItem('a');
  assert.equal(memory.getItem('a'), null);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('读取冲突副本的计数摘要：用于界面展示（人物 / 纪念 / 待办 / 日省 / 图片）', async () => {
  const backend = new Backend();
  const a = makeDevice(backend, 'A', { debounceMs: 10, pollMs: 600_000 });
  await login(a, 'summary@test.dev');
  a.vault.createTodo(todoInput('一'));
  a.vault.createOccasion(occasionInput('二'));
  await a.engine.bind('upload');
  // 直接往冲突表塞一条，验证列表与摘要解析。
  await a.cloud.insertConflict({ vaultId: 1, localRevision: 1, remoteRevision: 2, reason: 'test', data: { ...a.vault.backupData(), diaryImages: [{ id: 'x' }] } });
  await a.engine.refreshConflicts();
  const list = a.engine.state().conflicts;
  assert.equal(list.length, 1);
  assert.equal(list[0].counts.todos, 1);
  assert.equal(list[0].counts.occasions, 1);
  assert.equal(list[0].counts.diaryImages, 1);
  assert.equal(list[0].reason, 'test');
  a.engine.dispose();
});
