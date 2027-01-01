export const APP_NAME = '岁时笺';
export const GROUP_COLORS = [
  { name: '朱砂', value: '#b9523f' },
  { name: '青瓷', value: '#547b72' },
  { name: '黛蓝', value: '#526986' },
  { name: '藤黄', value: '#b5893d' },
  { name: '藕荷', value: '#926780' },
  { name: '竹青', value: '#697d4d' },
  { name: '赭石', value: '#9a674b' },
  { name: '松烟', value: '#68727b' }
] as const;

export type CalendarKind = 'solar' | 'lunar';
export type OccasionKind = 'birthday' | 'memorial' | 'other';
export type OccasionLifeSource = 'birth' | 'death';
export type Recurrence = 'yearly' | 'once';
export type LunarLeapPolicy = 'regular' | 'leap_only';
export type ThemeId = 'chinese' | 'greek';
/** 界面缩放设定：auto 按屏幕工作区自动；number 为手动缩放比例。 */
export type UiZoomSetting = 'auto' | number;
export type ReminderSoundId = 'chime' | 'drop' | 'wood' | 'lyre';
export type ReminderSoundChoice = ReminderSoundId | 'default' | 'silent';
export type CareIconId = 'star' | 'heart' | 'flower' | 'feather' | 'bookmark' | 'moon' | 'bell' | 'lamp';
export const REMINDER_SOUND_IDS: ReminderSoundId[] = ['chime', 'drop', 'wood', 'lyre'];
export const CARE_ICON_IDS: CareIconId[] = ['star', 'heart', 'flower', 'feather', 'bookmark', 'moon', 'bell', 'lamp'];
export type VirtuePath = 'deed' | 'thought';
export type VirtueElement = 'wood' | 'fire' | 'earth' | 'metal' | 'water' | 'air';
export const VIRTUE_PATHS: VirtuePath[] = ['deed', 'thought'];
export const VIRTUE_ELEMENTS: VirtueElement[] = ['wood', 'fire', 'earth', 'metal', 'water', 'air'];

export interface Group {
  id: string;
  name: string;
  color: string;
  sortOrder: number;
  system: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface GroupInput {
  name: string;
  color: string;
}

export interface Person {
  id: string;
  name: string;
  /** 主要分组：人物在汇总和月历里归入的那一组。 */
  groupId: string;
  /** 所有所属分组（含主要分组）。汇总、计数以 groupId 为准。 */
  groupIds: string[];
  /** 出生年；负数表示公元前。 */
  birthYear: number | null;
  /** 出生公历月份；为空表示只记得年份，或尚未填写。 */
  birthMonth: number | null;
  /** 出生公历日期；与 birthMonth 成对出现。 */
  birthDay: number | null;
  /** 出生时刻（本地 HH:mm）；为空表示未填写。 */
  birthTime: string | null;
  /** 卒年；为空表示仍在世或未知。 */
  deathYear: number | null;
  /** 去世公历月份；为空表示只记得年份，或尚未填写。 */
  deathMonth: number | null;
  /** 去世公历日期；与 deathMonth 成对出现。 */
  deathDay: number | null;
  /** 去世时刻（本地 HH:mm）；为空表示未填写。 */
  deathTime: string | null;
  note: string;
  status: string;
  occupation: string;
  location: string;
  bio: string;
  cared: boolean;
  /** 本项特别关心的名称覆盖；null 表示沿用册页的默认名称。 */
  careLabel: string | null;
  /** 本项特别关心的图标覆盖；null 表示沿用册页的默认图标。 */
  careIcon: CareIconId | null;
  createdAt: string;
  updatedAt: string;
}

export interface PersonInput {
  name: string;
  groupId: string;
  groupIds?: string[];
  birthYear?: number | null;
  deathYear?: number | null;
  birthMonth?: number | null;
  birthDay?: number | null;
  birthTime?: string | null;
  deathMonth?: number | null;
  deathDay?: number | null;
  deathTime?: string | null;
  note: string;
  status?: string;
  occupation?: string;
  location?: string;
  bio?: string;
  cared?: boolean;
  careLabel?: string | null;
  careIcon?: CareIconId | null;
}

export interface PersonProfilePatch {
  birthYear?: number | null;
  deathYear?: number | null;
  birthMonth?: number | null;
  birthDay?: number | null;
  birthTime?: string | null;
  deathMonth?: number | null;
  deathDay?: number | null;
  deathTime?: string | null;
  status?: string;
  occupation?: string;
  location?: string;
  bio?: string;
  cared?: boolean;
  careLabel?: string | null;
  careIcon?: CareIconId | null;
}

/**
 * 人与人的直接关系，与“共同纪念”分开存放。
 * 两个人按 id 排定甲、乙；aCallsB 是甲对乙的称呼，bCallsA 是乙对甲的称呼。
 */
export interface Relationship {
  id: string;
  personAId: string;
  personBId: string;
  aCallsB: string;
  bCallsA: string;
  note: string;
  createdAt: string;
  updatedAt: string;
}

export type RelationshipInput = Omit<Relationship, 'id' | 'createdAt' | 'updatedAt'>;

export interface Occasion {
  id: string;
  title: string;
  kind: OccasionKind;
  personId: string | null;
  /** 2.0 起以这个数组为准；personId 保留为第一位，兼容旧数据。 */
  personIds: string[];
  /** 3.0：这件纪念要为哪些已关联人物点亮“特别关心”。必须是 personIds 的子集。 */
  carePersonIds: string[];
  /** 本项特别关心的名称覆盖；null 表示沿用默认（或关联人物的设置）。 */
  careLabel: string | null;
  /** 本项特别关心的图标覆盖；null 表示沿用默认（或关联人物的设置）。 */
  careIcon: CareIconId | null;
  /** 德性两级结构的功能位：deed＝事（事件/行动），thought＝思（思考/认识）；null 表示未标注。 */
  virtuePath: VirtuePath | null;
  /** 本标签所选的元素；与 virtuePath 成对出现。 */
  virtueElement: VirtueElement | null;
  /** 元素后的具体情境词；null 时界面按场景取默认建议。 */
  virtueScene: string | null;
  calendar: CalendarKind;
  recurrence: Recurrence;
  /** 出生年、起始年，或一次性日期的所在年份。 */
  year: number | null;
  month: number;
  day: number;
  lunarLeap: boolean;
  leapPolicy: LunarLeapPolicy;
  reminderEnabled: boolean;
  reminderOffsetDays: number;
  reminderTime: string;
  reminderSound: ReminderSoundChoice | null;
  /** 纪念日当天的时刻（本地 HH:mm）；为空表示只记日期。 */
  time: string | null;
  /** 由人物生卒信息自动管理的来源；为空表示用户手工纪念。 */
  lifeSource: OccasionLifeSource | null;
  note: string;
  createdAt: string;
  updatedAt: string;
}

export type OccasionInput = Omit<Occasion, 'id' | 'createdAt' | 'updatedAt' | 'personIds' | 'carePersonIds' | 'reminderSound' | 'time' | 'lifeSource' | 'careLabel' | 'careIcon' | 'virtuePath' | 'virtueElement' | 'virtueScene'> & {
  personIds?: string[];
  carePersonIds?: string[];
  reminderSound?: ReminderSoundChoice | null;
  time?: string | null;
  lifeSource?: OccasionLifeSource | null;
  careLabel?: string | null;
  careIcon?: CareIconId | null;
  virtuePath?: VirtuePath | null;
  virtueElement?: VirtueElement | null;
  virtueScene?: string | null;
};

export interface Todo {
  id: string;
  title: string;
  note: string;
  startDate: string;
  endDate: string;
  allDay: boolean;
  startTime: string | null;
  endTime: string | null;
  completed: boolean;
  completedAt: string | null;
  reminderEnabled: boolean;
  reminderLeadMinutes: number;
  cared: boolean;
  /** 3.0：这件事和哪些特别关心的人有关，最多两位。 */
  carePersonIds: string[];
  /** 本项特别关心的名称覆盖；null 表示沿用默认（或关联人物的设置）。 */
  careLabel: string | null;
  /** 本项特别关心的图标覆盖；null 表示沿用默认（或关联人物的设置）。 */
  careIcon: CareIconId | null;
  /** 德性两级结构的功能位：deed＝事（事件/行动），thought＝思（思考/认识）；null 表示未标注。 */
  virtuePath: VirtuePath | null;
  /** 本标签所选的元素；与 virtuePath 成对出现。 */
  virtueElement: VirtueElement | null;
  /** 元素后的具体情境词；null 时界面按场景取默认建议。 */
  virtueScene: string | null;
  /** 非空时按这个本地时刻提醒（YYYY-MM-DDTHH:mm）；为空沿用提前量。 */
  reminderAt: string | null;
  reminderSound: ReminderSoundChoice | null;
  createdAt: string;
  updatedAt: string;
}

type TodoInputBase = Pick<
  Todo,
  | 'title'
  | 'note'
  | 'startDate'
  | 'endDate'
  | 'allDay'
  | 'startTime'
  | 'endTime'
  | 'reminderEnabled'
  | 'reminderLeadMinutes'
>;
export type TodoInput = TodoInputBase & {
  cared?: boolean;
  carePersonIds?: string[];
  careLabel?: string | null;
  careIcon?: CareIconId | null;
  virtuePath?: VirtuePath | null;
  virtueElement?: VirtueElement | null;
  virtueScene?: string | null;
  reminderAt?: string | null;
  reminderSound?: ReminderSoundChoice | null;
};

export interface ReminderDelivery {
  key: string;
  entityType: 'occasion' | 'todo';
  entityId: string;
  occurrenceDate: string;
  scheduledAt: string;
  deliveredAt: string;
  status: 'delivered' | 'missed';
  dismissedAt: string | null;
  title: string;
  body: string;
  navigateDate: string;
}

export interface VaultMeta {
  createdAt: string;
  isDemo: boolean;
  careLabel: string;
  careIcon: CareIconId;
}

export interface CarePreferenceInput {
  label: string;
  icon: CareIconId;
}

export interface DiarySummary {
  date: string;
  title: string;
  excerpt: string;
  imageCount: number;
  updatedAt: string;
}

export interface DiaryImage {
  id: string;
  mime: string;
  width: number;
  height: number;
  byteSize: number;
  caption: string;
  createdAt: string;
}

export interface DiaryEntry extends DiarySummary {
  id: string;
  html: string;
  images: DiaryImage[];
}

export interface DiarySaveInput {
  date: string;
  title: string;
  html: string;
}

export interface DiaryImageInput {
  date: string;
  /** 已由画笔压至 WebP 的完整图与缩略图，不含 data: 前缀。 */
  data: string;
  thumb: string;
  width: number;
  height: number;
  caption: string;
  byteSize: number;
}

export interface DiaryImageBackup extends DiaryImage {
  date: string;
  data: string;
  thumb: string;
}

export interface DiaryBackupEntry {
  id: string;
  date: string;
  title: string;
  html: string;
  createdAt: string;
  updatedAt: string;
}

export interface VaultSnapshot {
  path: string;
  name: string;
  meta: VaultMeta;
  groups: Group[];
  people: Person[];
  occasions: Occasion[];
  relationships: Relationship[];
  todos: Todo[];
  missedReminders: ReminderDelivery[];
  diary: DiarySummary[];
}

export interface AppSettings {
  closeToTray: boolean;
  launchAtLogin: boolean;
  theme: ThemeId;
  quoteFavorites: string[];
  defaultReminderSound: ReminderSoundId;
  reminderSoundEnabled: boolean;
  reminderVolume: number;
  allDayReminderTime: string;
  widgetOpen: boolean;
  widgetPinned: boolean;
  widgetBounds: WidgetBounds | null;
  /** 界面缩放：'auto' 按屏幕工作区自动；number 为手动比例（0.75–1.5）。 */
  uiZoom: UiZoomSetting;
}

export interface WidgetBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Bootstrap {
  appVersion: string;
  isPackaged: boolean;
  platform: string;
  notificationSupported: boolean;
  settings: AppSettings;
  vault: VaultSnapshot | null;
  vaultError: string | null;
  defaultVaultDir: string;
  /** 是否在本次启动时自动打开「说明」纸页并播放影片（只对新用户首次使用为真）。 */
  introAutoShow: boolean;
}

export interface SettingsPatch {
  closeToTray?: boolean;
  launchAtLogin?: boolean;
  theme?: ThemeId;
  quoteFavorites?: string[];
  defaultReminderSound?: ReminderSoundId;
  reminderSoundEnabled?: boolean;
  reminderVolume?: number;
  allDayReminderTime?: string;
  widgetOpen?: boolean;
  widgetPinned?: boolean;
  widgetBounds?: WidgetBounds | null;
  uiZoom?: UiZoomSetting;
}

export interface BackupData {
  groups: Group[];
  people: Person[];
  occasions: Occasion[];
  relationships?: Relationship[];
  todos: Todo[];
  reminderDeliveries: ReminderDelivery[];
  diaries?: DiaryBackupEntry[];
  diaryImages?: DiaryImageBackup[];
  careLabel?: string;
  careIcon?: CareIconId;
}

export interface BackupEnvelope {
  format: 'suishijian-backup';
  formatVersion: 1 | 2 | 3;
  exportedAt: string;
  appVersion: string;
  data: BackupData;
}

export interface ExportResult {
  canceled: boolean;
  fileName: string | null;
  counts?: Record<string, number>;
}

export interface AiHandoffOptions {
  /** 是否把本机册页文件路径写进交接说明；默认 false。 */
  includeVaultPath?: boolean;
}

export interface AiHandoffResult {
  markdown: string;
  suggestedName: string;
  bytes: number;
}

export interface AiHandoffCopyResult extends AiHandoffResult {
  copied: boolean;
}

export interface AiHandoffExportResult {
  canceled: boolean;
  fileName: string | null;
}

export interface IntroMediaUrls {
  combined: string;
}

export interface BackupCounts {
  groups: number;
  people: number;
  occasions: number;
  relationships: number;
  todos: number;
  reminderDeliveries: number;
  diaries: number;
  diaryImages: number;
}

export interface BackupPreview {
  kind: 'backup';
  token: string;
  fileName: string;
  counts: BackupCounts;
  newCounts: BackupCounts;
  duplicateTotal: number;
  exportedAt: string;
}

export type RosterRowAction = 'new' | 'duplicate' | 'invalid';

export interface RosterPreviewRow {
  row: number;
  name: string;
  group: string;
  birthday: string;
  calendar: string;
  action: RosterRowAction;
  message: string;
}

export interface RosterPreview {
  kind: 'roster';
  token: string;
  fileName: string;
  rows: RosterPreviewRow[];
  summary: {
    total: number;
    new: number;
    duplicate: number;
    invalid: number;
  };
}

export interface RosterImportResult {
  addedGroups: number;
  addedPeople: number;
  addedOccasions: number;
  skipped: number;
}

export interface SaveTemplateResult {
  canceled: boolean;
  fileName: string | null;
}

export type ImportPreview = BackupPreview | RosterPreview;

/**
 * 账号与同步（2.2）：桌面主进程内置的云同步引擎对外暴露的状态与操作。
 * 网页端由浏览器适配器实现同一接口，界面层无需区分两端。
 */
export type SyncStatusKind = 'signedOut' | 'idle' | 'syncing' | 'synced' | 'pending' | 'offline' | 'conflict' | 'error';

export interface SyncConflictInfo {
  id: number;
  localRevision: number | null;
  remoteRevision: number | null;
  reason: string | null;
  createdAt: string;
  counts: Record<string, number>;
}

export interface SyncState {
  signedIn: boolean;
  email: string | null;
  userId: string | null;
  status: SyncStatusKind;
  message: string;
  lastSyncedAt: string | null;
  lastSyncedRevision: number | null;
  remoteRevision: number | null;
  /** 云端是否已有这一册。 */
  remoteExists: boolean;
  /** 当前打开的册页是否已绑定为同步册。 */
  bound: boolean;
  vaultPath: string | null;
  boundVaultPath: string | null;
  deviceLabel: string;
  online: boolean;
  conflicts: SyncConflictInfo[];
}

export interface SyncLoginStart {
  verificationId: string;
  isExistingUser: boolean;
}

export interface SyncVerifyInput {
  email: string;
  verificationId: string;
  token: string;
  isExistingUser: boolean;
}

export type SyncBindMode = 'upload' | 'download' | 'merge';

/**
 * 暴露给渲染进程的唯一接口。每个改动都重新返回完整快照，界面不直接接触数据库。
 */
export interface SuishiApi {
  bootstrap(): Promise<Bootstrap>;
  vault: {
    create(seedDemo: boolean, directory?: string | null): Promise<Bootstrap>;
    createDemo(): Promise<Bootstrap>;
    openExisting(): Promise<Bootstrap | null>;
    chooseFolder(): Promise<string | null>;
  };
  group: {
    create(input: GroupInput): Promise<VaultSnapshot>;
    update(id: string, input: GroupInput): Promise<VaultSnapshot>;
    reorder(ids: string[]): Promise<VaultSnapshot>;
    remove(id: string): Promise<VaultSnapshot>;
  };
  person: {
    create(input: PersonInput): Promise<VaultSnapshot>;
    update(id: string, input: PersonInput): Promise<VaultSnapshot>;
    updateProfile(id: string, patch: PersonProfilePatch): Promise<VaultSnapshot>;
    remove(id: string, deleteOccasions: boolean): Promise<VaultSnapshot>;
  };
  care: {
    update(input: CarePreferenceInput): Promise<VaultSnapshot>;
  };
  occasion: {
    create(input: OccasionInput): Promise<VaultSnapshot>;
    update(id: string, input: OccasionInput): Promise<VaultSnapshot>;
    remove(id: string): Promise<VaultSnapshot>;
  };
  relationship: {
    create(input: RelationshipInput): Promise<VaultSnapshot>;
    update(id: string, input: RelationshipInput): Promise<VaultSnapshot>;
    remove(id: string): Promise<VaultSnapshot>;
  };
  todo: {
    create(input: TodoInput): Promise<VaultSnapshot>;
    update(id: string, input: TodoInput): Promise<VaultSnapshot>;
    toggle(id: string, completed: boolean): Promise<VaultSnapshot>;
    remove(id: string): Promise<VaultSnapshot>;
  };
  reminders: {
    dismiss(key: string): Promise<VaultSnapshot>;
  };
  diary: {
    get(date: string): Promise<DiaryEntry | null>;
    save(input: DiarySaveInput): Promise<DiaryEntry | null>;
    addImage(input: DiaryImageInput): Promise<DiaryEntry>;
    updateImageCaption(id: string, caption: string): Promise<VaultSnapshot>;
    removeImage(id: string): Promise<DiaryEntry>;
    remove(date: string): Promise<VaultSnapshot>;
    image(id: string, kind: 'full' | 'thumb'): Promise<string | null>;
  };
  settings: {
    update(patch: SettingsPatch): Promise<Bootstrap>;
  };
  widget: {
    openMain(iso?: string): Promise<void>;
  };
  data: {
    exportBackup(): Promise<ExportResult>;
    chooseBackup(): Promise<BackupPreview | null>;
    importBackup(token: string): Promise<{ result: BackupCounts; snapshot: VaultSnapshot }>;
    chooseRoster(): Promise<RosterPreview | null>;
    importRoster(token: string): Promise<RosterImportResult>;
    saveRosterTemplate(): Promise<SaveTemplateResult>;
    revealVault(): Promise<void>;
    aiHandoff(options?: AiHandoffOptions): Promise<AiHandoffResult>;
    copyAiHandoff(options?: AiHandoffOptions): Promise<AiHandoffCopyResult>;
    exportAiHandoff(options?: AiHandoffOptions): Promise<AiHandoffExportResult>;
  };
  media: {
    introUrls(): Promise<IntroMediaUrls>;
  };
  intro: {
    ack(): Promise<void>;
  };
  sync: {
    state(): Promise<SyncState>;
    sendOtp(email: string): Promise<SyncLoginStart>;
    verifyOtp(input: SyncVerifyInput): Promise<SyncState>;
    logout(): Promise<SyncState>;
    /** 把当前册页绑定为同步册：upload 以本机为准上传；download 以云端为准覆盖本机；merge 合并后上传。 */
    bind(mode: SyncBindMode): Promise<SyncState>;
    now(): Promise<SyncState>;
    restoreConflict(id: number): Promise<SyncState>;
    exportConflict(id: number): Promise<ExportResult>;
    removeConflict(id: number): Promise<SyncState>;
    onStateChanged(callback: (state: SyncState) => void): () => void;
  };
  onRemindersChanged(callback: () => void): () => void;
  onNavigateDate(callback: (iso: string) => void): () => void;
  onSettingsChanged(callback: (settings: AppSettings) => void): () => void;
  onReminderSound(callback: (sound: ReminderSoundId | null) => void): () => void;
  onVaultChanged(callback: (snapshot: VaultSnapshot) => void): () => void;
}

export const UNGROUPED_ID = 'ungrouped';
