import type {
  AiHandoffCopyResult,
  AiHandoffOptions,
  AiHandoffResult,
  AppSettings,
  BackupCounts,
  BackupPreview,
  Bootstrap,
  DiaryImageInput,
  DiarySaveInput,
  ExportResult,
  GroupInput,
  ImportPreview,
  OccasionInput,
  PersonInput,
  PersonProfilePatch,
  RelationshipInput,
  RosterImportResult,
  RosterPreview,
  SaveTemplateResult,
  SettingsPatch,
  SuishiApi,
  SyncState,
  TodoInput,
  VaultSnapshot
} from '../shared/types';
import { rosterJsonToCsv, rosterTemplateCsv } from '../main/data/roster';
import { newId, parseBackupText, parseRosterText, WebVault } from './webVault';
import { downloadBlob, sendOtp as webSendOtp, signOutCloud, WebSync } from './webSync';

const SETTINGS_KEY = 'suishi:settings:v2';
const APP_VERSION = '2.3.0-web';

function defaultSettings(): AppSettings {
  return {
    closeToTray: false,
    launchAtLogin: false,
    theme: 'chinese',
    quoteFavorites: [],
    defaultReminderSound: 'chime',
    reminderSoundEnabled: true,
    reminderVolume: 0.7,
    allDayReminderTime: '09:00',
    widgetOpen: false,
    widgetPinned: false,
    widgetBounds: null,
    uiZoom: 'auto'
  };
}

function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return defaultSettings();
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return { ...defaultSettings(), ...parsed, theme: parsed.theme === 'greek' ? 'greek' : 'chinese' };
  } catch {
    return defaultSettings();
  }
}

function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // 忽略本地存储写失败（隐私模式等），本次会话仍生效。
  }
}

function fileStamp(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
}

function dateStamp(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
}

function pickFile(accept: string): Promise<{ fileName: string; text: string } | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.style.position = 'fixed';
    input.style.left = '-9999px';
    document.body.appendChild(input);
    let settled = false;
    const finish = (value: { fileName: string; text: string } | null) => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(value);
    };
    input.addEventListener('change', () => {
      const file = input.files && input.files[0];
      if (!file) {
        finish(null);
        return;
      }
      file.text().then((text) => finish({ fileName: file.name, text })).catch(() => finish(null));
    });
    input.addEventListener('cancel', () => finish(null));
    input.click();
  });
}

const SIGNED_OUT_STATE: SyncState = {
  signedIn: false,
  email: null,
  userId: null,
  status: 'signedOut',
  message: '',
  lastSyncedAt: null,
  lastSyncedRevision: null,
  remoteRevision: null,
  remoteExists: false,
  bound: false,
  vaultPath: null,
  boundVaultPath: null,
  deviceLabel: '网页端',
  online: true,
  conflicts: []
};

type PendingImport =
  | { kind: 'backup'; token: string; fileName: string; data: ReturnType<typeof parseBackupText>['data']; exportedAt: string }
  | { kind: 'roster'; token: string; fileName: string; parsed: ReturnType<typeof parseRosterText> };

/**
 * 浏览器版 window.suishi：把桌面渲染层用到的全部 SuishiApi 方法落到 WebVault（内存 + IndexedDB）与 WebSync（云端）。
 * 与桌面端相比只少了 Electron 专属能力：小表盘、系统通知、界面缩放、文件夹定位等（界面已隐藏入口，这里做无副作用降级）。
 */
export class WebApp {
  private vault: WebVault | null = null;
  private settings: AppSettings = loadSettings();
  private sync: WebSync | null = null;
  private vaultListeners = new Set<(snapshot: VaultSnapshot) => void>();
  private settingsListeners = new Set<(settings: AppSettings) => void>();
  private syncListeners = new Set<(state: SyncState) => void>();
  private pendingImports = new Map<string, PendingImport>();

  // ── 会话与同步接入（由登录门 WebRoot 调用） ──────────────────────────────

  /** 登录成功后调用：读取本地缓存 → 建立 WebSync → 与云端核对/建册。 */
  async attachSession(session: { userId: string; email: string }): Promise<void> {
    this.detachSync();
    const sync = new WebSync({
      email: session.email,
      userId: session.userId,
      callbacks: {
        getData: () => (this.vault ? this.vault.backupData() : null),
        applyRemote: (data) => {
          this.vault = new WebVault(data);
          this.emitVault();
        },
        mergeRemote: (data) => {
          if (!this.vault) this.vault = new WebVault();
          this.vault.importBackup(data);
          this.emitVault();
        }
      }
    });
    sync.onState((state) => this.emitSync(state));
    const cached = await sync.loadCache();
    this.vault = cached.data ? new WebVault(cached.data) : new WebVault();
    this.sync = sync;
    await sync.start();
    if (sync.state().status !== 'conflict') await sync.push('startup');
  }

  /** 退出登录：通知云端清除会话、停掉同步、清掉本机缓存与内存册页。 */
  async logout(): Promise<void> {
    await signOutCloud();
    this.detachSync();
    this.vault = null;
    try {
      window.dispatchEvent(new Event('suishi:web:logout'));
    } catch {
      // 忽略
    }
  }

  private detachSync(): void {
    if (this.sync) {
      this.sync.dispose();
      this.sync = null;
    }
  }

  private emitVault(): void {
    if (!this.vault) return;
    const snapshot = this.vault.snapshot();
    for (const listener of this.vaultListeners) {
      try {
        listener(snapshot);
      } catch {
        // 忽略单个订阅者错误
      }
    }
  }

  private emitSync(state: SyncState): void {
    for (const listener of this.syncListeners) {
      try {
        listener(state);
      } catch {
        // 忽略
      }
    }
  }

  private buildBootstrap(): Bootstrap {
    return {
      appVersion: APP_VERSION,
      isPackaged: false,
      platform: 'web',
      notificationSupported: false,
      settings: { ...this.settings, quoteFavorites: [...this.settings.quoteFavorites] },
      vault: this.vault ? this.vault.snapshot() : null,
      vaultError: null,
      defaultVaultDir: '',
      introAutoShow: false
    };
  }

  /** 每次本地写入之后：通知界面、写本地缓存、调度云端同步。 */
  private afterMutation(): VaultSnapshot {
    this.emitVault();
    const snapshot = this.vault ? this.vault.snapshot() : this.buildBootstrap().vault!;
    if (this.sync) {
      void this.sync.saveCache();
      this.sync.markDirty();
    }
    return snapshot;
  }

  private mutate(fn: (vault: WebVault) => VaultSnapshot): VaultSnapshot {
    if (!this.vault) this.vault = new WebVault();
    const snapshot = fn(this.vault);
    this.emitVault();
    if (this.sync) {
      void this.sync.saveCache();
      this.sync.markDirty();
    }
    return snapshot;
  }

  private requireVault(): WebVault {
    if (!this.vault) throw new Error('册页尚未就绪，请稍候');
    return this.vault;
  }

  // ── SuishiApi 实现 ──────────────────────────────────────────────────────

  createApi(): SuishiApi {
    const app = this;
    return {
      bootstrap: async () => app.buildBootstrap(),
      vault: {
        create: async () => app.buildBootstrap(),
        createDemo: async () => app.buildBootstrap(),
        openExisting: async () => null,
        chooseFolder: async () => null
      },
      group: {
        create: async (input: GroupInput) => app.mutate((vault) => vault.createGroup(input)),
        update: async (id: string, input: GroupInput) => app.mutate((vault) => vault.updateGroup(id, input)),
        reorder: async (ids: string[]) => app.mutate((vault) => vault.reorderGroups(ids)),
        remove: async (id: string) => app.mutate((vault) => vault.removeGroup(id))
      },
      person: {
        create: async (input: PersonInput) => app.mutate((vault) => vault.createPerson(input)),
        update: async (id: string, input: PersonInput) => app.mutate((vault) => vault.updatePerson(id, input)),
        updateProfile: async (id: string, patch: PersonProfilePatch) => app.mutate((vault) => vault.updatePersonProfile(id, patch)),
        remove: async (id: string, deleteOccasions: boolean) => app.mutate((vault) => vault.removePerson(id, Boolean(deleteOccasions)))
      },
      care: {
        update: async (input) => app.mutate((vault) => vault.updateCare(input))
      },
      occasion: {
        create: async (input: OccasionInput) => app.mutate((vault) => vault.createOccasion(input)),
        update: async (id: string, input: OccasionInput) => app.mutate((vault) => vault.updateOccasion(id, input)),
        remove: async (id: string) => app.mutate((vault) => vault.removeOccasion(id))
      },
      relationship: {
        create: async (input: RelationshipInput) => app.mutate((vault) => vault.createRelationship(input)),
        update: async (id: string, input: RelationshipInput) => app.mutate((vault) => vault.updateRelationship(id, input)),
        remove: async (id: string) => app.mutate((vault) => vault.removeRelationship(id))
      },
      todo: {
        create: async (input: TodoInput) => app.mutate((vault) => vault.createTodo(input)),
        update: async (id: string, input: TodoInput) => app.mutate((vault) => vault.updateTodo(id, input)),
        toggle: async (id: string, completed: boolean) => app.mutate((vault) => vault.toggleTodo(id, Boolean(completed))),
        remove: async (id: string) => app.mutate((vault) => vault.removeTodo(id))
      },
      reminders: {
        dismiss: async (key: string) => app.mutate((vault) => vault.dismissReminder(key))
      },
      diary: {
        get: async (date: string) => app.requireVault().getDiary(date),
        save: async (input: DiarySaveInput) => {
          const entry = app.requireVault().saveDiary(input);
          app.afterMutation();
          return entry;
        },
        addImage: async (input: DiaryImageInput) => {
          const entry = app.requireVault().addDiaryImage(input);
          app.afterMutation();
          return entry;
        },
        updateImageCaption: async (id: string, caption: string) => app.mutate((vault) => vault.updateDiaryImageCaption(id, caption)),
        removeImage: async (id: string) => {
          const entry = app.requireVault().removeDiaryImage(id);
          if (!entry) throw new Error('这张照片已不存在，可能已被移除');
          app.afterMutation();
          return entry;
        },
        remove: async (date: string) => app.mutate((vault) => vault.removeDiary(date)),
        image: async (id: string, kind: 'full' | 'thumb') => app.requireVault().diaryImage(id, kind)
      },
      settings: {
        update: async (patch: SettingsPatch) => {
          const next: AppSettings = { ...app.settings, ...patch };
          if (next.theme !== 'greek' && next.theme !== 'chinese') next.theme = 'chinese';
          if (typeof next.reminderVolume !== 'number' || !Number.isFinite(next.reminderVolume)) next.reminderVolume = 0.7;
          else next.reminderVolume = Math.min(1, Math.max(0, next.reminderVolume));
          app.settings = next;
          saveSettings(next);
          for (const listener of app.settingsListeners) {
            try {
              listener({ ...next, quoteFavorites: [...next.quoteFavorites] });
            } catch {
              // 忽略
            }
          }
          return app.buildBootstrap();
        }
      },
      widget: {
        openMain: async () => undefined
      },
      data: {
        exportBackup: async (): Promise<ExportResult> => {
          const vault = app.requireVault();
          const envelope = vault.exportBackup(APP_VERSION);
          const fileName = `岁时笺备份-${fileStamp()}.json`;
          downloadBlob(new Blob([JSON.stringify(envelope, null, 2)], { type: 'application/json' }), fileName);
          return { canceled: false, fileName, counts: { ...vault.counts() } };
        },
        chooseBackup: async (): Promise<BackupPreview | null> => {
          const picked = await pickFile('.json,application/json');
          if (!picked) return null;
          const envelope = parseBackupText(picked.text);
          const comparison = app.requireVault().previewBackupAgainstVault(envelope.data);
          const token = newId();
          app.pendingImports.set(token, { kind: 'backup', token, fileName: picked.fileName, data: envelope.data, exportedAt: envelope.exportedAt });
          return {
            kind: 'backup',
            token,
            fileName: picked.fileName,
            counts: comparison.counts,
            newCounts: comparison.newCounts,
            duplicateTotal: comparison.duplicateTotal,
            exportedAt: envelope.exportedAt
          };
        },
        importBackup: async (token: string): Promise<{ result: BackupCounts; snapshot: VaultSnapshot }> => {
          const pending = app.pendingImports.get(token);
          if (!pending || pending.kind !== 'backup') throw new Error('这份备份预览已过期，请重新选择备份文件');
          const result = app.requireVault().importBackup(pending.data);
          app.pendingImports.delete(token);
          const snapshot = app.afterMutation();
          return { result, snapshot };
        },
        chooseRoster: async (): Promise<RosterPreview | null> => {
          const picked = await pickFile('.csv,.json,text/csv,application/json');
          if (!picked) return null;
          const text = /\.json$/i.test(picked.fileName) ? rosterJsonToCsv(picked.text) : picked.text;
          const parsed = parseRosterText(text);
          const preview = app.requireVault().previewRoster(parsed);
          const token = newId();
          app.pendingImports.set(token, { kind: 'roster', token, fileName: picked.fileName, parsed });
          return { kind: 'roster', token, fileName: picked.fileName, rows: preview.rows, summary: preview.summary };
        },
        importRoster: async (token: string): Promise<RosterImportResult> => {
          const pending = app.pendingImports.get(token);
          if (!pending || pending.kind !== 'roster') throw new Error('这份名单预览已过期，请重新选择文件');
          const result = app.requireVault().importRoster(pending.parsed);
          app.pendingImports.delete(token);
          app.afterMutation();
          return result;
        },
        saveRosterTemplate: async (): Promise<SaveTemplateResult> => {
          const fileName = '岁时笺名单模板.csv';
          downloadBlob(new Blob([`\uFEFF${rosterTemplateCsv()}`], { type: 'text/csv;charset=utf-8' }), fileName);
          return { canceled: false, fileName };
        },
        revealVault: async () => undefined,
        aiHandoff: async (options?: AiHandoffOptions): Promise<AiHandoffResult> => app.buildHandoff(options),
        copyAiHandoff: async (options?: AiHandoffOptions): Promise<AiHandoffCopyResult> => {
          const result = app.buildHandoff(options);
          let copied = false;
          try {
            await navigator.clipboard.writeText(result.markdown);
            copied = true;
          } catch {
            copied = false;
          }
          return { ...result, copied };
        },
        exportAiHandoff: async (options?: AiHandoffOptions): Promise<{ canceled: boolean; fileName: string | null }> => {
          const result = app.buildHandoff(options);
          downloadBlob(new Blob([result.markdown], { type: 'text/markdown;charset=utf-8' }), result.suggestedName);
          return { canceled: false, fileName: result.suggestedName };
        }
      },
      media: {
        introUrls: async () => ({ combined: '' })
      },
      intro: {
        ack: async () => {
          try {
            localStorage.setItem('suishi:introSeen', '1');
          } catch {
            // 忽略
          }
        }
      },
      sync: {
        state: async () => (app.sync ? app.sync.state() : { ...SIGNED_OUT_STATE }),
        sendOtp: async (email: string) => webSendOtp(email),
        verifyOtp: async () => {
          throw new Error('请在登录页重新登录');
        },
        logout: async () => {
          await app.logout();
          return { ...SIGNED_OUT_STATE };
        },
        bind: async () => {
          throw new Error('网页端登录后即自动同步该账号的册页，无需绑定');
        },
        now: async () => (app.sync ? app.sync.syncNow() : { ...SIGNED_OUT_STATE }),
        restoreConflict: async (id: number) => {
          if (!app.sync) throw new Error('尚未登录');
          return app.sync.restoreConflict(id);
        },
        exportConflict: async (id: number): Promise<ExportResult> => {
          if (!app.sync) throw new Error('尚未登录');
          return app.sync.exportConflict(id, APP_VERSION);
        },
        removeConflict: async (id: number) => {
          if (!app.sync) throw new Error('尚未登录');
          return app.sync.removeConflict(id);
        },
        onStateChanged: (callback: (state: SyncState) => void) => {
          app.syncListeners.add(callback);
          return () => app.syncListeners.delete(callback);
        }
      },
      onRemindersChanged: () => () => undefined,
      onNavigateDate: () => () => undefined,
      onSettingsChanged: (callback: (settings: AppSettings) => void) => {
        app.settingsListeners.add(callback);
        return () => app.settingsListeners.delete(callback);
      },
      onReminderSound: () => () => undefined,
      onVaultChanged: (callback: (snapshot: VaultSnapshot) => void) => {
        app.vaultListeners.add(callback);
        return () => app.vaultListeners.delete(callback);
      }
    };
  }

  private buildHandoff(options?: AiHandoffOptions): AiHandoffResult {
    const vault = this.requireVault();
    const counts = vault.counts();
    const snapshot = vault.snapshot();
    const lines = [
      '# 岁时笺 · 网页端交接说明',
      '',
      `- 版本：${APP_VERSION}（网页端，复用桌面 2.1 渲染层）`,
      `- 导出时间：${new Date().toISOString()}`,
      `- 主题：${this.settings.theme === 'greek' ? '爱琴海' : '听竹'}`,
      options?.includeVaultPath ? `- 册页位置：云端册页（当前账号）` : '- 册页位置：已省略',
      '',
      '## 册页概况',
      '',
      `- 分组 ${counts.groups} 个 · 人物 ${counts.people} 位 · 纪念 ${counts.occasions} 条 · 待办 ${counts.todos} 条`,
      `- 日省 ${counts.diaries} 篇 · 照片 ${counts.diaryImages} 张 · 关系 ${counts.relationships} 条`,
      `- 今日：${snapshot.meta.createdAt ? '册页已建立' : ''}`,
      '',
      '> 本说明只含数量统计与界面偏好，不含姓名、备注、日记正文、照片与提醒内容。'
    ];
    const markdown = lines.join('\n');
    return { markdown, suggestedName: `岁时笺-AI交接-${dateStamp()}.md`, bytes: new Blob([markdown]).size };
  }
}

export const webApp = new WebApp();

/** 把浏览器版适配器挂到 window.suishi（与桌面 preload 暴露的对象同名同形）。 */
export function installWebSuishi(): void {
  (window as unknown as { suishi: SuishiApi }).suishi = webApp.createApi();
}

export { APP_VERSION };
