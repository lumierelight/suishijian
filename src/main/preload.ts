import { contextBridge, ipcRenderer } from 'electron';
import type {
  BackupCounts,
  BackupPreview,
  Bootstrap,
  AppSettings,
  DiaryImageInput,
  DiarySaveInput,
  ExportResult,
  GroupInput,
  ImportPreview,
  OccasionInput,
  PersonInput,
  PersonProfilePatch,
  CarePreferenceInput,
  ReminderSoundId,
  ReminderDelivery,
  RosterImportResult,
  RosterPreview,
  RelationshipInput,
  SaveTemplateResult,
  SettingsPatch,
  SuishiApi,
  TodoInput,
  VaultSnapshot,
  AiHandoffOptions,
  AiHandoffResult,
  AiHandoffCopyResult,
  AiHandoffExportResult,
  IntroMediaUrls,
  SyncBindMode,
  SyncLoginStart,
  SyncState,
  SyncVerifyInput
} from '../shared/types';

const invoke = <T>(channel: string, ...args: unknown[]): Promise<T> => ipcRenderer.invoke(channel, ...args);
const subscribe = (channel: string, callback: (...args: unknown[]) => void): (() => void) => {
  const listener = (_event: Electron.IpcRendererEvent, ...args: unknown[]) => callback(...args);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
};

const api: SuishiApi = {
  bootstrap: () => invoke<Bootstrap>('app:bootstrap'),
  vault: {
    create: (seedDemo: boolean, directory?: string | null) => invoke<Bootstrap>('vault:create', seedDemo, directory),
    createDemo: () => invoke<Bootstrap>('vault:create-demo'),
    openExisting: () => invoke<Bootstrap | null>('vault:open-existing'),
    chooseFolder: () => invoke<string | null>('vault:choose-folder')
  },
  group: {
    create: (input: GroupInput) => invoke<VaultSnapshot>('group:create', input),
    update: (id: string, input: GroupInput) => invoke<VaultSnapshot>('group:update', id, input),
    reorder: (ids: string[]) => invoke<VaultSnapshot>('group:reorder', ids),
    remove: (id: string) => invoke<VaultSnapshot>('group:remove', id)
  },
  person: {
    create: (input: PersonInput) => invoke<VaultSnapshot>('person:create', input),
    update: (id: string, input: PersonInput) => invoke<VaultSnapshot>('person:update', id, input),
    updateProfile: (id: string, patch: PersonProfilePatch) => invoke<VaultSnapshot>('person:update-profile', id, patch),
    remove: (id: string, deleteOccasions: boolean) => invoke<VaultSnapshot>('person:remove', id, deleteOccasions)
  },
  care: {
    update: (input: CarePreferenceInput) => invoke<VaultSnapshot>('care:update', input)
  },
  occasion: {
    create: (input: OccasionInput) => invoke<VaultSnapshot>('occasion:create', input),
    update: (id: string, input: OccasionInput) => invoke<VaultSnapshot>('occasion:update', id, input),
    remove: (id: string) => invoke<VaultSnapshot>('occasion:remove', id)
  },
  relationship: {
    create: (input: RelationshipInput) => invoke<VaultSnapshot>('relationship:create', input),
    update: (id: string, input: RelationshipInput) => invoke<VaultSnapshot>('relationship:update', id, input),
    remove: (id: string) => invoke<VaultSnapshot>('relationship:remove', id)
  },
  todo: {
    create: (input: TodoInput) => invoke<VaultSnapshot>('todo:create', input),
    update: (id: string, input: TodoInput) => invoke<VaultSnapshot>('todo:update', id, input),
    toggle: (id: string, completed: boolean) => invoke<VaultSnapshot>('todo:toggle', id, completed),
    remove: (id: string) => invoke<VaultSnapshot>('todo:remove', id)
  },
  reminders: {
    dismiss: (key: string) => invoke<VaultSnapshot>('reminders:dismiss', key)
  },
  diary: {
    get: (date: string) => invoke('diary:get', date),
    save: (input: DiarySaveInput) => invoke('diary:save', input),
    addImage: (input: DiaryImageInput) => invoke('diary:add-image', input),
    updateImageCaption: (id: string, caption: string) => invoke<VaultSnapshot>('diary:update-image-caption', id, caption),
    removeImage: (id: string) => invoke('diary:remove-image', id),
    remove: (date: string) => invoke<VaultSnapshot>('diary:remove', date),
    image: (id: string, kind: 'full' | 'thumb') => invoke<string | null>('diary:image', id, kind)
  },
  settings: {
    update: (patch: SettingsPatch) => invoke<Bootstrap>('settings:update', patch)
  },
  widget: {
    openMain: (iso?: string) => invoke<void>('app:show-main', iso)
  },
  data: {
    exportBackup: () => invoke<ExportResult>('data:export-backup'),
    chooseBackup: () => invoke<BackupPreview | null>('data:choose-backup'),
    importBackup: (token: string) => invoke<{ result: BackupCounts; snapshot: VaultSnapshot }>('data:import-backup', token),
    chooseRoster: () => invoke<RosterPreview | null>('data:choose-roster'),
    importRoster: (token: string) => invoke<RosterImportResult>('data:import-roster', token),
    saveRosterTemplate: () => invoke<SaveTemplateResult>('data:save-roster-template'),
    revealVault: () => invoke<void>('data:reveal-vault'),
    aiHandoff: (options?: AiHandoffOptions) => invoke<AiHandoffResult>('data:ai-handoff', options),
    copyAiHandoff: (options?: AiHandoffOptions) => invoke<AiHandoffCopyResult>('data:copy-ai-handoff', options),
    exportAiHandoff: (options?: AiHandoffOptions) => invoke<AiHandoffExportResult>('data:export-ai-handoff', options)
  },
  media: {
    introUrls: () => invoke<IntroMediaUrls>('media:intro-urls')
  },
  intro: {
    ack: () => invoke<void>('intro:ack')
  },
  sync: {
    state: () => invoke<SyncState>('sync:state'),
    sendOtp: (email: string) => invoke<SyncLoginStart>('sync:send-otp', email),
    verifyOtp: (input: SyncVerifyInput) => invoke<SyncState>('sync:verify-otp', input),
    logout: () => invoke<SyncState>('sync:logout'),
    bind: (mode: SyncBindMode) => invoke<SyncState>('sync:bind', mode),
    now: () => invoke<SyncState>('sync:now'),
    restoreConflict: (id: number) => invoke<SyncState>('sync:restore-conflict', id),
    exportConflict: (id: number) => invoke<ExportResult>('sync:export-conflict', id),
    removeConflict: (id: number) => invoke<SyncState>('sync:remove-conflict', id),
    onStateChanged: (callback: (state: SyncState) => void) => subscribe('sync:changed', (state) => callback(state as SyncState))
  },
  onRemindersChanged: (callback: () => void) => subscribe('reminders:changed', callback),
  onNavigateDate: (callback: (iso: string) => void) => subscribe('app:navigate-date', (iso) => callback(String(iso))),
  onSettingsChanged: (callback: (settings: AppSettings) => void) => subscribe('settings:changed', (settings) => callback(settings as AppSettings)),
  onReminderSound: (callback: (sound: ReminderSoundId | null) => void) => subscribe('reminder:sound', (sound) => callback((sound as ReminderSoundId | null) ?? null)),
  onVaultChanged: (callback: (snapshot: VaultSnapshot) => void) => subscribe('vault:changed', (snapshot) => callback(snapshot as VaultSnapshot))
};

// 只向页面暴露这一个有明确边界的接口，不开放 Node、文件系统或任意 IPC。
contextBridge.exposeInMainWorld('suishi', api);

export type { ImportPreview, ReminderDelivery };
