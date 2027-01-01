import fs from 'node:fs';
import path from 'node:path';
import { REMINDER_SOUND_IDS, type AppSettings, type ReminderSoundId, type ThemeId } from '../shared/types';
import { normalizeManualZoom } from '../shared/uiScale';

export interface Preferences extends AppSettings {
  vaultPath: string | null;
  /** 是否已经看过首次使用的「说明」纸页（只存在 userData/settings.json，不进册页）。 */
  introSeen: boolean;
}

export const DEFAULT_PREFERENCES: Preferences = {
  closeToTray: true,
  launchAtLogin: false,
  theme: 'chinese',
  quoteFavorites: [],
  defaultReminderSound: 'chime',
  reminderSoundEnabled: true,
  reminderVolume: 0.65,
  allDayReminderTime: '09:00',
  widgetOpen: true,
  widgetPinned: true,
  widgetBounds: null,
  uiZoom: 'auto',
  vaultPath: null,
  introSeen: false
};

export class PreferencesStore {
  readonly file: string;
  preferences: Preferences;

  constructor(userDataDir: string) {
    this.file = path.join(userDataDir, 'settings.json');
    this.preferences = { ...DEFAULT_PREFERENCES };
    this.load();
  }

  load(): void {
    try {
      if (!fs.existsSync(this.file)) return;
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8')) as Partial<Preferences>;
      const b = (key: keyof AppSettings, fallback: boolean) => typeof raw[key] === 'boolean' ? raw[key] as boolean : fallback;
      this.preferences = {
        closeToTray: b('closeToTray', true),
        launchAtLogin: b('launchAtLogin', false),
        theme: raw.theme === 'greek' ? 'greek' : 'chinese',
        quoteFavorites: Array.isArray(raw.quoteFavorites) ? raw.quoteFavorites.filter((item): item is string => typeof item === 'string').slice(0, 200) : [],
        defaultReminderSound: REMINDER_SOUND_IDS.includes(raw.defaultReminderSound as ReminderSoundId) ? raw.defaultReminderSound as ReminderSoundId : 'chime',
        reminderSoundEnabled: b('reminderSoundEnabled', true),
        reminderVolume: typeof raw.reminderVolume === 'number' && Number.isFinite(raw.reminderVolume) ? Math.min(1, Math.max(0, raw.reminderVolume)) : 0.65,
        allDayReminderTime: typeof raw.allDayReminderTime === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(raw.allDayReminderTime) ? raw.allDayReminderTime : '09:00',
        widgetOpen: b('widgetOpen', true),
        widgetPinned: b('widgetPinned', true),
        widgetBounds: raw.widgetBounds && typeof raw.widgetBounds === 'object' ? raw.widgetBounds : null,
        uiZoom: typeof raw.uiZoom === 'number' && Number.isFinite(raw.uiZoom) ? normalizeManualZoom(raw.uiZoom) : 'auto',
        vaultPath: typeof raw.vaultPath === 'string' && raw.vaultPath ? raw.vaultPath : null
        , introSeen: typeof raw.introSeen === 'boolean' ? raw.introSeen : true
      };
    } catch {
      this.preferences = { ...DEFAULT_PREFERENCES };
    }
  }

  save(): void {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const temp = `${this.file}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(this.preferences, null, 2), 'utf8');
    fs.renameSync(temp, this.file);
  }

  update(patch: Partial<AppSettings>): void {
    if (typeof patch.closeToTray === 'boolean') this.preferences.closeToTray = patch.closeToTray;
    if (typeof patch.launchAtLogin === 'boolean') this.preferences.launchAtLogin = patch.launchAtLogin;
    if (patch.theme === 'chinese' || patch.theme === 'greek') this.preferences.theme = patch.theme as ThemeId;
    if (Array.isArray(patch.quoteFavorites)) this.preferences.quoteFavorites = [...new Set(patch.quoteFavorites.filter((id): id is string => typeof id === 'string').map((id) => id.slice(0, 80)))].slice(0, 200);
    if (REMINDER_SOUND_IDS.includes(patch.defaultReminderSound as ReminderSoundId)) this.preferences.defaultReminderSound = patch.defaultReminderSound as ReminderSoundId;
    if (typeof patch.reminderSoundEnabled === 'boolean') this.preferences.reminderSoundEnabled = patch.reminderSoundEnabled;
    if (typeof patch.reminderVolume === 'number' && Number.isFinite(patch.reminderVolume)) this.preferences.reminderVolume = Math.min(1, Math.max(0, patch.reminderVolume));
    if (typeof patch.allDayReminderTime === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(patch.allDayReminderTime)) this.preferences.allDayReminderTime = patch.allDayReminderTime;
    if (typeof patch.widgetOpen === 'boolean') this.preferences.widgetOpen = patch.widgetOpen;
    if (typeof patch.widgetPinned === 'boolean') this.preferences.widgetPinned = patch.widgetPinned;
    if (patch.uiZoom === 'auto') this.preferences.uiZoom = 'auto';
    else if (typeof patch.uiZoom === 'number' && Number.isFinite(patch.uiZoom)) this.preferences.uiZoom = normalizeManualZoom(patch.uiZoom);
    if (patch.widgetBounds === null) this.preferences.widgetBounds = null;
    else if (patch.widgetBounds && ['x', 'y', 'width', 'height'].every((key) => Number.isFinite(Number((patch.widgetBounds as unknown as Record<string, unknown>)[key])))) {
      const w = patch.widgetBounds;
      this.preferences.widgetBounds = { x: Math.round(w.x), y: Math.round(w.y), width: Math.max(300, Math.min(640, Math.round(w.width))), height: Math.max(340, Math.min(760, Math.round(w.height))) };
    }
    this.save();
  }

  publicSettings(): AppSettings {
    const { vaultPath: _vaultPath, introSeen: _introSeen, ...settings } = this.preferences;
    return settings;
  }

  ackIntro(): void {
    if (!this.preferences.introSeen) { this.preferences.introSeen = true; this.save(); }
  }

  setVaultPath(vaultPath: string | null): void {
    this.preferences.vaultPath = vaultPath;
    this.save();
  }
}
