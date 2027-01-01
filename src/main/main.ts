import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  net,
  Notification,
  powerMonitor,
  safeStorage,
  screen,
  shell,
  Tray
} from 'electron';
import type { AiHandoffOptions, CarePreferenceInput, DiaryImageInput, DiarySaveInput, OccasionInput, PersonInput, PersonProfilePatch, RelationshipInput, ReminderSoundId, SettingsPatch, SyncBindMode, SyncVerifyInput, TodoInput, GroupInput } from '../shared/types';
import { APP_NAME } from '../shared/types';
import { SyncEngine } from './sync/engine';
import { createSdkSyncCloud } from './sync/cloudClient';
import { EncryptedSessionStorage, FileSyncStore } from './sync/store';
import { planWindowForWorkArea } from '../shared/uiScale';
import { todayIso } from '../shared/date';
import type { ReminderCandidate } from '../shared/reminders';
import { fillCopy, MAIN_COPY } from '../shared/themeWorld';
import { Vault, parseBackupJson, previewBackupAgainstVault } from './data/vault';
import { seedDemo } from './data/seed';
import { parseRosterCsv, rosterJsonToCsv, rosterTemplateCsv, type ParsedRoster } from './data/roster';
import { PreferencesStore } from './settings';
import { ReminderScheduler } from './scheduler';
import { aiHandoffFileName, buildAiHandoff } from './handoff';

let mainWindow: BrowserWindow | null = null;
let widgetWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let preferences: PreferencesStore;
let vault: Vault | null = null;
let scheduler: ReminderScheduler | null = null;
let syncEngine: SyncEngine | null = null;
let quitting = false;
let vaultError: string | null = null;
let pendingNavigation: string | null = null;
const activeNotifications = new Set<Notification>();

function mainCopy() {
  return MAIN_COPY[preferences.preferences.theme];
}

// 端到端测试用：把用户资料与默认册居所引到临时目录，绝不碰真正的个人数据。
if (process.env.SUISHIJIAN_USER_DATA) {
  app.setPath('userData', path.resolve(process.env.SUISHIJIAN_USER_DATA));
}
// 「说明」纸页里的影片要在新用户初次使用时自动播放：放开 Electron 的无手势自动播放策略。
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

type PendingImport =
  | { kind: 'backup'; token: string; fileName: string; data: ReturnType<typeof parseBackupJson>['data']; exportedAt: string }
  | { kind: 'roster'; token: string; fileName: string; parsed: ParsedRoster };
const pendingImports = new Map<string, PendingImport>();

function defaultVaultDir(): string {
  if (process.env.SUISHIJIAN_DATA_DIR) return path.resolve(process.env.SUISHIJIAN_DATA_DIR);
  return path.join(app.getPath('documents'), '岁时笺数据');
}

function vaultFileIn(directory: string): string {
  return path.join(directory, '岁时笺.suishijian');
}

function assetPath(...parts: string[]): string {
  return path.join(app.getAppPath(), 'assets', ...parts);
}

function appBootstrap() {
  return {
    appVersion: app.getVersion(),
    isPackaged: app.isPackaged,
    platform: process.platform,
    notificationSupported: Notification.isSupported(),
    settings: preferences.publicSettings(),
    vault: vault?.snapshot() ?? null,
    vaultError,
    defaultVaultDir: defaultVaultDir(),
    introAutoShow: !preferences.preferences.introSeen && introAutoplayAllowed()
  };
}

function introAutoplayAllowed(): boolean {
  const flag = process.env.SUISHI_INTRO_AUTOPLAY;
  if (flag === '0') return false;
  if (flag === '1') return true;
  // 自动化（端到端测试、视频截图采集）会用 SUISHIJIAN_USER_DATA 指向临时目录；此时不自动弹出「说明」，避免打断流程。
  return !process.env.SUISHIJIAN_USER_DATA;
}

function introMediaUrls(): { combined: string } {
  const dir = app.isPackaged ? path.join(process.resourcesPath, 'media') : path.join(app.getAppPath(), 'media');
  const url = (name: string) => { const file = path.join(dir, name); return fs.existsSync(file) ? pathToFileURL(file).href : ''; };
  return { combined: url('combined-film.mp4') };
}

function sendToRenderer(channel: string, ...args: unknown[]): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.webContents.isDestroyed()) return;
  mainWindow.webContents.send(channel, ...args);
}

function sendToWidget(channel: string, ...args: unknown[]): void {
  if (!widgetWindow || widgetWindow.isDestroyed()) return;
  if (widgetWindow.webContents.isDestroyed()) return;
  widgetWindow.webContents.send(channel, ...args);
}

function broadcast(channel: string, ...args: unknown[]): void {
  sendToRenderer(channel, ...args);
  sendToWidget(channel, ...args);
}

function applyAutoLaunch(): void {
  try {
    app.setLoginItemSettings({
      openAtLogin: preferences.preferences.launchAtLogin,
      path: process.execPath,
      args: app.isPackaged ? [] : [app.getAppPath()]
    });
  } catch {
    // 某些受限环境不支持开机启动；设置页会显示当前选择，但不阻断主程序。
  }
}

function notifyReminder(candidate: ReminderCandidate): boolean {
  if (!Notification.isSupported()) return false;
  const notification = new Notification({
    title: `${APP_NAME} · ${candidate.title}`,
    body: candidate.body,
    silent: false,
    timeoutType: 'default'
  });
  activeNotifications.add(notification);
  notification.on('click', () => {
    showWindow();
    navigateToDate(candidate.navigateDate);
  });
  notification.on('close', () => activeNotifications.delete(notification));
  notification.on('failed', () => activeNotifications.delete(notification));
  notification.show();
  return true;
}

function startScheduler(): void {
  scheduler?.stop();
  scheduler = null;
  if (!vault) return;
  const currentVault = vault;
  scheduler = new ReminderScheduler({
    vault: currentVault,
    notify: notifyReminder,
    onMissedChanged: () => {
      sendToRenderer('reminders:changed');
      sendToWidget('reminders:changed');
    },
    resolveSound: (candidate) => {
      if (!preferences.preferences.reminderSoundEnabled || candidate.sound === 'silent') return null;
      return candidate.sound && candidate.sound !== 'default' ? candidate.sound : preferences.preferences.defaultReminderSound;
    },
    playSound: (sound) => sendToRenderer('reminder:sound', sound as ReminderSoundId | null),
    getAllDayTime: () => preferences.preferences.allDayReminderTime,
    getTheme: () => preferences.preferences.theme
  });
  scheduler.start();
}

function activateVaultFile(filePath: string): void {
  let next: Vault | null = null;
  try {
    next = new Vault(filePath);
    next.snapshot();
  } catch (error) {
    next?.close();
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(fillCopy(mainCopy().error.cannotOpen, { detail }));
  }
  scheduler?.stop();
  vault?.close();
  vault = next;
  vaultError = null;
  preferences.setVaultPath(filePath);
  startScheduler();
  broadcast('vault:changed', vault.snapshot());
  syncWidget();
  void syncEngine?.onVaultSwitch();
}

function createNewVault(seed: boolean, directory?: string | null): void {
  const targetDirectory = directory && path.isAbsolute(directory) ? directory : defaultVaultDir();
  fs.mkdirSync(targetDirectory, { recursive: true });
  const target = vaultFileIn(targetDirectory);
  if (fs.existsSync(target)) {
    throw new Error(mainCopy().error.vaultOccupied);
  }
  let next: Vault | null = null;
  try {
    next = new Vault(target);
    if (seed) seedDemo(next, preferences.preferences.theme);
  } catch (error) {
    next?.close();
    for (const suffix of ['', '-wal', '-shm']) {
      try {
        fs.rmSync(target + suffix, { force: true });
      } catch {
        // 忽略清理失败，保留原始错误。
      }
    }
    throw error;
  }
  scheduler?.stop();
  vault?.close();
  vault = next;
  vaultError = null;
  preferences.setVaultPath(target);
  startScheduler();
  broadcast('vault:changed', vault.snapshot());
  syncWidget();
  void syncEngine?.onVaultSwitch();
}

function navigateToDate(iso: string): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    pendingNavigation = iso;
    return;
  }
  if (mainWindow.webContents.isLoading()) {
    pendingNavigation = iso;
    return;
  }
  mainWindow.webContents.send('app:navigate-date', iso);
}

function showWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function showToday(): void {
  showWindow();
  navigateToDate(todayIso());
}

let screenScaleHooked = false;

/** 当前界面缩放设定：'auto' 或手动比例（0.75–1.5）。 */
function currentUiZoom(): 'auto' | number {
  const value = preferences?.preferences?.uiZoom;
  return typeof value === 'number' && Number.isFinite(value) ? value : 'auto';
}

/**
 * 按窗口所在屏幕的工作区应用缩放（自动或手动比例）。
 * resize=true（用户改了缩放设置）时同时把窗口调整到该比例适合的尺寸，并居中限制在工作区内；
 * 切换显示器 / 分辨率时只重算比例，不动窗口的位置与大小。
 */
function applyUiScale(window: BrowserWindow | null, resize = false): void {
  if (!window || window.isDestroyed()) return;
  try {
    const bounds = window.getBounds();
    const display = screen.getDisplayMatching(bounds);
    const plan = planWindowForWorkArea(display.workAreaSize, currentUiZoom());
    if (resize && !window.isMaximized() && !window.isFullScreen()) {
      const area = display.workArea;
      const x = Math.max(area.x, Math.min(area.x + area.width - plan.width, Math.round(bounds.x + (bounds.width - plan.width) / 2)));
      const y = Math.max(area.y, Math.min(area.y + area.height - plan.height, Math.round(bounds.y + (bounds.height - plan.height) / 2)));
      window.setBounds({ x, y, width: plan.width, height: plan.height });
    }
    window.webContents.setZoomFactor(plan.zoom);
  } catch {
    // 页面尚未加载完成时静默跳过；did-finish-load 会再次应用。
  }
}

function hookAutoScale(): void {
  if (screenScaleHooked) return;
  screenScaleHooked = true;
  const reapply = () => applyUiScale(mainWindow);
  screen.on('display-metrics-changed', reapply);
  screen.on('display-added', reapply);
  screen.on('display-removed', reapply);
}

function createWindow(): void {
  if (mainWindow && !mainWindow.isDestroyed()) return;
  const isWindows = process.platform === 'win32';
  const windowCopy = mainCopy().window;
  // 按所在屏幕的工作区等比规划窗口与界面缩放：小屏不溢出，大屏不局促。
  const plan = planWindowForWorkArea(screen.getPrimaryDisplay().workAreaSize, currentUiZoom());
  mainWindow = new BrowserWindow({
    width: plan.width,
    height: plan.height,
    minWidth: Math.round(1040 * plan.zoom),
    minHeight: Math.round(680 * plan.zoom),
    backgroundColor: windowCopy.background,
    title: APP_NAME,
    icon: assetPath(isWindows ? 'icon.ico' : 'icon.png'),
    show: false,
    autoHideMenuBar: true,
    ...(isWindows
      ? {
          titleBarStyle: 'hidden' as const,
          titleBarOverlay: { color: windowCopy.overlay, symbolColor: windowCopy.symbols, height: 46 }
        }
      : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false
    }
  });
  Menu.setApplicationMenu(null);
  mainWindow.once('ready-to-show', () => mainWindow?.show());
  mainWindow.webContents.on('did-finish-load', () => {
    applyUiScale(mainWindow);
    if (pendingNavigation) {
      const target = pendingNavigation;
      pendingNavigation = null;
      mainWindow?.webContents.send('app:navigate-date', target);
    }
  });
  mainWindow.on('close', (event) => {
    if (!quitting && preferences.preferences.closeToTray) {
      event.preventDefault();
      mainWindow?.hide();
    }
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
    if (!quitting && !preferences.preferences.closeToTray) app.quit();
  });
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, url) => {
    const current = mainWindow?.webContents.getURL();
    if (url !== current) event.preventDefault();
  });
  mainWindow.loadFile(path.join(app.getAppPath(), 'dist', 'renderer', 'index.html')).catch((error) => {
    console.error('加载界面失败', error);
  });
  // 拖到另一块屏幕时也按那块屏幕重新缩放。
  mainWindow.on('moved', () => applyUiScale(mainWindow));
  // 切回前台时核对云端（未登录 / 未绑定 / 正在同步时引擎会自行跳过）。
  mainWindow.on('focus', () => {
    if (vault) void syncEngine?.pull('focus');
  });
  hookAutoScale();
}

function saveWidgetBounds(): void {
  if (!widgetWindow || widgetWindow.isDestroyed() || widgetWindow.isMinimized()) return;
  const bounds = widgetWindow.getBounds();
  preferences.preferences.widgetBounds = { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height };
  try { preferences.save(); } catch { /* 位置保存失败不影响窗口使用 */ }
}

function createWidgetWindow(): void {
  if (widgetWindow && !widgetWindow.isDestroyed()) return;
  const windowCopy = mainCopy().window;
  const area = screen.getPrimaryDisplay().workArea;
  const saved = preferences.preferences.widgetBounds;
  const width = saved?.width ?? 390;
  const height = saved?.height ?? 520;
  const x = saved && saved.x >= area.x - width && saved.x < area.x + area.width ? saved.x : area.x + area.width - width - 22;
  const y = saved && saved.y >= area.y - height && saved.y < area.y + area.height ? saved.y : area.y + area.height - height - 22;
  widgetWindow = new BrowserWindow({
    width, height, x, y,
    minWidth: 320, minHeight: 390,
    frame: false, transparent: true, backgroundColor: '#00000000',
    hasShadow: true, resizable: true, maximizable: false, minimizable: false,
    skipTaskbar: true, show: false, title: windowCopy.widgetTitle,
    icon: assetPath(process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false
    }
  });
  widgetWindow.setAlwaysOnTop(preferences.preferences.widgetPinned, 'floating');
  widgetWindow.once('ready-to-show', () => widgetWindow?.showInactive());
  widgetWindow.on('moved', saveWidgetBounds);
  widgetWindow.on('resized', saveWidgetBounds);
  widgetWindow.on('closed', () => {
    widgetWindow = null;
    if (!quitting && preferences.preferences.widgetOpen) {
      preferences.update({ widgetOpen: false });
      broadcast('settings:changed', preferences.publicSettings());
    }
  });
  widgetWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  widgetWindow.loadFile(path.join(app.getAppPath(), 'dist', 'renderer', 'widget.html'), { query: { widget: '1' } }).catch((error) => console.error('加载小表盘失败', error));
}

function syncWidget(): void {
  const shouldOpen = preferences.preferences.widgetOpen;
  if (!shouldOpen) {
    if (widgetWindow && !widgetWindow.isDestroyed()) widgetWindow.close();
    return;
  }
  if (!widgetWindow || widgetWindow.isDestroyed()) createWidgetWindow();
  else widgetWindow.setAlwaysOnTop(preferences.preferences.widgetPinned, 'floating');
}

function createTray(): void {
  try {
    tray?.destroy();
    tray = null;
    const copy = mainCopy().tray;
    const image = nativeImage.createFromPath(assetPath('tray.png'));
    tray = new Tray(image.isEmpty() ? nativeImage.createEmpty() : image);
    tray.setToolTip(copy.tooltip);
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: copy.open, click: showWindow },
        { label: copy.today, click: showToday },
        { label: copy.widget, click: () => {
          preferences.update({ widgetOpen: !preferences.preferences.widgetOpen });
          syncWidget();
          broadcast('settings:changed', preferences.publicSettings());
        } },
        { type: 'separator' },
        { label: copy.quit, click: () => app.quit() }
      ])
    );
    tray.on('click', showWindow);
    tray.on('double-click', showWindow);
  } catch (error) {
    console.error('创建托盘图标失败', error);
  }
}

/** 主题也写进系统标题栏与悬浮窗标题，而不只是网页里的 CSS。 */
function applyThemeToWindows(): void {
  const windowCopy = mainCopy().window;
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setBackgroundColor(windowCopy.background);
    if (process.platform === 'win32') {
      mainWindow.setTitleBarOverlay({ color: windowCopy.overlay, symbolColor: windowCopy.symbols, height: 46 });
    }
  }
  if (widgetWindow && !widgetWindow.isDestroyed()) widgetWindow.setTitle(windowCopy.widgetTitle);
}

function requireVault(): Vault {
  if (!vault) throw new Error(mainCopy().error.noVault);
  return vault;
}

function afterMutation(mutator: (current: Vault) => unknown): ReturnType<Vault['snapshot']> {
  const current = requireVault();
  const previous = current;
  mutator(current);
  scheduler?.check();
  const snapshot = current.snapshot();
  broadcast('vault:changed', snapshot);
  if (current === previous) syncEngine?.markLocalChange();
  return snapshot;
}

/**
 * 账号与自动同步（2.2）：会话令牌用系统安全存储加密后落在 userData/sync/session.bin，
 * 同步状态（绑定册、已同步版本、设备标识）落在 userData/sync/sync-state.json。日志不打印册页内容与令牌。
 */
function createSyncEngine(): SyncEngine {
  const dir = path.join(app.getPath('userData'), 'sync');
  const sessionStorage = new EncryptedSessionStorage(path.join(dir, 'session.bin'), {
    available: () => {
      try {
        return safeStorage.isEncryptionAvailable();
      } catch {
        return false;
      }
    },
    encrypt: (plain) => safeStorage.encryptString(plain).toString('base64'),
    decrypt: (cipher) => safeStorage.decryptString(Buffer.from(cipher, 'base64'))
  });
  if (!sessionStorage.canPersist()) {
    console.warn('[sync] 系统安全存储不可用：登录会话只保留在本次运行的内存中，不会写入磁盘。');
  }
  const cloud = createSdkSyncCloud({ storage: sessionStorage });
  return new SyncEngine({
    cloud,
    store: new FileSyncStore(path.join(dir, 'sync-state.json')),
    getVaultData: () => (vault ? vault.backupData() : null),
    getVaultPath: () => (vault ? vault.path : null),
    applyRemoteData: (data) => {
      const current = requireVault();
      current.replaceFromBackup(data);
      scheduler?.check();
      broadcast('vault:changed', current.snapshot());
      syncWidget();
    },
    mergeRemoteData: (data) => {
      const current = requireVault();
      current.importBackup(data);
      scheduler?.check();
      broadcast('vault:changed', current.snapshot());
      syncWidget();
    },
    isOnline: () => net.isOnline(),
    isForeground: () => Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isFocused()),
    idlePollMs: 30_000,
    onState: (state) => sendToRenderer('sync:changed', state),
    log: (message) => console.log(message)
  });
}

function token(): string {
  return randomUUID();
}

function openDialog(options: Electron.OpenDialogOptions): Promise<Electron.OpenDialogReturnValue> {
  const parent = mainWindow && !mainWindow.isDestroyed() ? mainWindow : null;
  return parent ? dialog.showOpenDialog(parent, options) : dialog.showOpenDialog(options);
}

function saveDialog(options: Electron.SaveDialogOptions): Promise<Electron.SaveDialogReturnValue> {
  const parent = mainWindow && !mainWindow.isDestroyed() ? mainWindow : null;
  return parent ? dialog.showSaveDialog(parent, options) : dialog.showSaveDialog(options);
}

function registerIpc(): void {
  const buildCurrentHandoff = (options?: AiHandoffOptions) => {
    const settings = preferences.preferences;
    const snapshot = vault ? vault.snapshot() : null;
    const includeVaultPath = Boolean(options && options.includeVaultPath);
    const generatedAt = new Date();
    const markdown = buildAiHandoff({
      generatedAt,
      appVersion: app.getVersion(),
      isPackaged: app.isPackaged,
      platform: process.platform,
      versions: {
        electron: process.versions.electron ?? '',
        chrome: process.versions.chrome ?? '',
        node: process.versions.node ?? ''
      },
      settings: {
        theme: settings.theme,
        closeToTray: settings.closeToTray,
        launchAtLogin: settings.launchAtLogin,
        reminderSoundEnabled: settings.reminderSoundEnabled,
        defaultReminderSound: settings.defaultReminderSound,
        reminderVolume: settings.reminderVolume,
        allDayReminderTime: settings.allDayReminderTime,
        widgetOpen: settings.widgetOpen,
        widgetPinned: settings.widgetPinned,
        quoteFavoritesCount: settings.quoteFavorites.length
      },
      vault: vault && snapshot ? { path: includeVaultPath ? snapshot.path : null, isDemo: Boolean(snapshot.meta && snapshot.meta.isDemo), counts: vault.counts() } : null,
      includeVaultPath
    });
    return { markdown, suggestedName: aiHandoffFileName(generatedAt), bytes: Buffer.byteLength(markdown, 'utf8') };
  };

  ipcMain.handle('app:bootstrap', () => appBootstrap());
  ipcMain.handle('media:intro-urls', () => introMediaUrls());
  ipcMain.handle('intro:ack', () => { preferences.ackIntro(); });

  ipcMain.handle('vault:choose-folder', async () => {
    const copy = mainCopy().dialog;
    const result = await openDialog({
      title: copy.chooseVault,
      defaultPath: defaultVaultDir(),
      properties: ['openDirectory', 'createDirectory']
    });
    return result.canceled ? null : result.filePaths[0] ?? null;
  });
  ipcMain.handle('vault:create', (_event, seed: boolean, directory?: string | null) => {
    createNewVault(Boolean(seed), directory);
    return appBootstrap();
  });
  ipcMain.handle('vault:create-demo', () => {
    createNewVault(true, defaultVaultDir());
    return appBootstrap();
  });
  ipcMain.handle('vault:open-existing', async () => {
    const copy = mainCopy().dialog;
    const result = await openDialog({
      title: copy.openVault,
      defaultPath: preferences.preferences.vaultPath ? path.dirname(preferences.preferences.vaultPath) : defaultVaultDir(),
      filters: [{ name: copy.openVaultFilter, extensions: ['suishijian', 'db', 'sqlite'] }],
      properties: ['openFile']
    });
    if (result.canceled || !result.filePaths[0]) return null;
    activateVaultFile(result.filePaths[0]);
    return appBootstrap();
  });

  ipcMain.handle('group:create', (_event, input: GroupInput) => afterMutation((current) => current.createGroup(input)));
  ipcMain.handle('group:update', (_event, id: string, input: GroupInput) => afterMutation((current) => current.updateGroup(id, input)));
  ipcMain.handle('group:reorder', (_event, ids: string[]) => afterMutation((current) => current.reorderGroups(ids)));
  ipcMain.handle('group:remove', (_event, id: string) => afterMutation((current) => current.removeGroup(id)));
  ipcMain.handle('person:create', (_event, input: PersonInput) => afterMutation((current) => current.createPerson(input)));
  ipcMain.handle('person:update', (_event, id: string, input: PersonInput) => afterMutation((current) => current.updatePerson(id, input)));
  ipcMain.handle('person:update-profile', (_event, id: string, patch: PersonProfilePatch) => afterMutation((current) => current.updatePersonProfile(id, patch)));
  ipcMain.handle('person:remove', (_event, id: string, deleteOccasions: boolean) =>
    afterMutation((current) => current.removePerson(id, Boolean(deleteOccasions)))
  );
  ipcMain.handle('occasion:create', (_event, input: OccasionInput) => afterMutation((current) => current.createOccasion(input)));
  ipcMain.handle('occasion:update', (_event, id: string, input: OccasionInput) => afterMutation((current) => current.updateOccasion(id, input)));
  ipcMain.handle('occasion:remove', (_event, id: string) => afterMutation((current) => current.removeOccasion(id)));
  ipcMain.handle('relationship:create', (_event, input: RelationshipInput) => afterMutation((current) => current.createRelationship(input)));
  ipcMain.handle('relationship:update', (_event, id: string, input: RelationshipInput) => afterMutation((current) => current.updateRelationship(id, input)));
  ipcMain.handle('relationship:remove', (_event, id: string) => afterMutation((current) => current.removeRelationship(id)));
  ipcMain.handle('todo:create', (_event, input: TodoInput) => afterMutation((current) => current.createTodo(input)));
  ipcMain.handle('todo:update', (_event, id: string, input: TodoInput) => afterMutation((current) => current.updateTodo(id, input)));
  ipcMain.handle('todo:toggle', (_event, id: string, completed: boolean) => afterMutation((current) => current.toggleTodo(id, Boolean(completed))));
  ipcMain.handle('todo:remove', (_event, id: string) => afterMutation((current) => current.removeTodo(id)));
  ipcMain.handle('care:update', (_event, input: CarePreferenceInput) => afterMutation((current) => current.updateCare(input)));
  const broadcastVault = () => { broadcast('vault:changed', requireVault().snapshot()); syncEngine?.markLocalChange(); };
  ipcMain.handle('diary:get', (_event, date: string) => requireVault().getDiary(date));
  ipcMain.handle('diary:save', (_event, input: DiarySaveInput) => { const result = requireVault().saveDiary(input); broadcastVault(); return result; });
  ipcMain.handle('diary:add-image', (_event, input: DiaryImageInput) => { const result = requireVault().addDiaryImage(input); broadcastVault(); return result; });
  ipcMain.handle('diary:update-image-caption', (_event, id: string, caption: string) => afterMutation((current) => current.updateDiaryImageCaption(id, caption)));
  ipcMain.handle('diary:remove-image', (_event, id: string) => { const result = requireVault().removeDiaryImage(id); broadcastVault(); return result; });
  ipcMain.handle('diary:remove', (_event, date: string) => afterMutation((current) => current.removeDiary(date)));
  ipcMain.handle('diary:image', (_event, id: string, kind: 'full' | 'thumb') => requireVault().diaryImage(id, kind));
  ipcMain.handle('reminders:dismiss', (_event, key: string) => {
    const snapshot = afterMutation((current) => current.dismissReminder(key));
    sendToRenderer('reminders:changed');
    return snapshot;
  });

  ipcMain.handle('settings:update', (_event, patch: SettingsPatch) => {
    const zoomChanged = Boolean(patch && Object.prototype.hasOwnProperty.call(patch, 'uiZoom'));
    preferences.update(patch);
    applyAutoLaunch();
    syncWidget();
    applyThemeToWindows();
    createTray();
    if (zoomChanged) applyUiScale(mainWindow, true);
    broadcast('settings:changed', preferences.publicSettings());
    return appBootstrap();
  });
  ipcMain.handle('app:show-main', (_event, iso?: string) => {
    showWindow();
    if (iso) navigateToDate(iso);
  });

  // ── 账号与同步 ──────────────────────────────────────────────────────────
  const requireSync = () => {
    if (!syncEngine) throw new Error('同步引擎尚未就绪');
    return syncEngine;
  };
  ipcMain.handle('sync:state', () => requireSync().state());
  ipcMain.handle('sync:send-otp', (_event, email: string) => requireSync().sendOtp(email));
  ipcMain.handle('sync:verify-otp', (_event, input: SyncVerifyInput) => requireSync().verifyOtp(input));
  ipcMain.handle('sync:logout', () => requireSync().logout());
  ipcMain.handle('sync:bind', (_event, mode: SyncBindMode) => requireSync().bind(mode));
  ipcMain.handle('sync:now', () => requireSync().syncNow());
  ipcMain.handle('sync:restore-conflict', (_event, id: number) => requireSync().restoreConflict(Number(id)));
  ipcMain.handle('sync:remove-conflict', (_event, id: number) => requireSync().removeConflict(Number(id)));
  ipcMain.handle('sync:export-conflict', async (_event, id: number) => {
    const data = await requireSync().conflictData(Number(id));
    const copy = mainCopy().dialog;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 16).replace('T', '-');
    const result = await saveDialog({
      title: '导出冲突副本',
      defaultPath: path.join(app.getPath('documents'), `岁时笺-冲突副本-${stamp}.json`),
      filters: [{ name: copy.exportBackupFilter, extensions: ['json'] }]
    });
    if (result.canceled || !result.filePath) return { canceled: true, fileName: null };
    const envelope = {
      format: 'suishijian-backup',
      formatVersion: 3,
      exportedAt: new Date().toISOString(),
      appVersion: app.getVersion(),
      data
    };
    fs.writeFileSync(result.filePath, JSON.stringify(envelope, null, 2), 'utf8');
    return { canceled: false, fileName: path.basename(result.filePath) };
  });

  ipcMain.handle('data:export-backup', async () => {
    const current = requireVault();
    const copy = mainCopy().dialog;
    const result = await saveDialog({
      title: copy.exportBackup,
      defaultPath: fillCopy(copy.exportBackupName, { date: todayIso() }),
      filters: [{ name: copy.exportBackupFilter, extensions: ['json'] }]
    });
    if (result.canceled || !result.filePath) return { canceled: true, fileName: null };
    fs.writeFileSync(result.filePath, JSON.stringify(current.exportBackup(app.getVersion()), null, 2), 'utf8');
    return { canceled: false, fileName: path.basename(result.filePath), counts: current.counts() };
  });

  ipcMain.handle('data:choose-backup', async () => {
    const current = requireVault();
    const copy = mainCopy().dialog;
    const result = await openDialog({
      title: copy.chooseBackup,
      filters: [{ name: copy.backupFilter, extensions: ['json'] }],
      properties: ['openFile']
    });
    if (result.canceled || !result.filePaths[0]) return null;
    const fileName = path.basename(result.filePaths[0]);
    const envelope = parseBackupJson(fs.readFileSync(result.filePaths[0], 'utf8'));
    const comparison = previewBackupAgainstVault(current, envelope.data);
    const id = token();
    pendingImports.set(id, { kind: 'backup', token: id, fileName, data: envelope.data, exportedAt: envelope.exportedAt });
    return {
      kind: 'backup' as const,
      token: id,
      fileName,
      counts: comparison.counts,
      newCounts: comparison.newCounts,
      duplicateTotal: comparison.duplicateTotal,
      exportedAt: envelope.exportedAt
    };
  });

  ipcMain.handle('data:import-backup', (_event, importToken: string) => {
    const current = requireVault();
    const pending = pendingImports.get(importToken);
    if (!pending || pending.kind !== 'backup') throw new Error(mainCopy().error.staleBackupImport);
    const backupsDir = path.join(app.getPath('userData'), '自动备份');
    fs.mkdirSync(backupsDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const safetyFile = path.join(backupsDir, `导入前备份-${stamp}.json`);
    fs.writeFileSync(safetyFile, JSON.stringify(current.exportBackup(app.getVersion()), null, 2), 'utf8');
    const result = current.importBackup(pending.data);
    pendingImports.delete(importToken);
    scheduler?.check();
    const snapshot = current.snapshot();
    broadcast('vault:changed', snapshot);
    syncEngine?.markLocalChange();
    return { result, snapshot };
  });

  ipcMain.handle('data:choose-roster', async () => {
    const current = requireVault();
    const copy = mainCopy().dialog;
    const result = await openDialog({
      title: copy.chooseRoster,
      filters: [{ name: copy.rosterFilter, extensions: ['csv', 'json'] }],
      properties: ['openFile']
    });
    if (result.canceled || !result.filePaths[0]) return null;
    const fileName = path.basename(result.filePaths[0]);
    let text = fs.readFileSync(result.filePaths[0], 'utf8');
    if (path.extname(result.filePaths[0]).toLowerCase() === '.json') text = rosterJsonToCsv(text);
    const parsed = parseRosterCsv(text);
    const preview = current.previewRoster(parsed);
    const id = token();
    pendingImports.set(id, { kind: 'roster', token: id, fileName, parsed });
    return { kind: 'roster' as const, token: id, fileName, rows: preview.rows, summary: preview.summary };
  });

  ipcMain.handle('data:import-roster', (_event, importToken: string) => {
    const pending = pendingImports.get(importToken);
    if (!pending || pending.kind !== 'roster') throw new Error(mainCopy().error.staleRosterImport);
    const result = afterMutation((current) => current.importRoster(pending.parsed));
    pendingImports.delete(importToken);
    return result;
  });

  ipcMain.handle('data:save-roster-template', async () => {
    const copy = mainCopy().dialog;
    const result = await saveDialog({
      title: copy.saveRosterTemplate,
      defaultPath: copy.rosterTemplateName,
      filters: [{ name: copy.rosterTemplateFilter, extensions: ['csv'] }]
    });
    if (result.canceled || !result.filePath) return { canceled: true, fileName: null };
    fs.writeFileSync(result.filePath, rosterTemplateCsv(), 'utf8');
    return { canceled: false, fileName: path.basename(result.filePath) };
  });

  ipcMain.handle('data:reveal-vault', async () => {
    const current = requireVault();
    if (fs.existsSync(current.path)) shell.showItemInFolder(current.path);
    else await shell.openPath(path.dirname(current.path));
  });
  ipcMain.handle('data:ai-handoff', (_event, options?: AiHandoffOptions) => buildCurrentHandoff(options));
  ipcMain.handle('data:copy-ai-handoff', (_event, options?: AiHandoffOptions) => {
    const result = buildCurrentHandoff(options);
    clipboard.writeText(result.markdown);
    return { ...result, copied: true };
  });
  ipcMain.handle('data:export-ai-handoff', async (_event, options?: AiHandoffOptions) => {
    const result = buildCurrentHandoff(options);
    const picked = await saveDialog({
      title: '导出 AI 交接说明',
      defaultPath: result.suggestedName,
      filters: [{ name: 'Markdown 文件', extensions: ['md'] }]
    });
    if (picked.canceled || !picked.filePath) return { canceled: true, fileName: null };
    fs.writeFileSync(picked.filePath, result.markdown, 'utf8');
    return { canceled: false, fileName: path.basename(picked.filePath) };
  });
}

const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
  app.on('window-all-closed', () => {
    // 托盘常驻时不退出；用户从托盘菜单选择“退出岁时笺”即可真正结束。
  });
  app.on('activate', () => {
    if (mainWindow) mainWindow.show();
    else createWindow();
  });
  app.on('before-quit', () => {
    quitting = true;
    syncEngine?.dispose();
    scheduler?.stop();
    for (const notification of activeNotifications) notification.close();
    activeNotifications.clear();
    tray?.destroy();
    tray = null;
    vault?.close();
  });

  app.whenReady().then(() => {
    if (process.platform === 'win32') app.setAppUserModelId('cn.suishijian.app');
    preferences = new PreferencesStore(app.getPath('userData'));
    registerIpc();
    const lastPath = preferences.preferences.vaultPath;
    if (lastPath) {
      if (!fs.existsSync(lastPath)) {
        vaultError = mainCopy().error.missingVault;
      } else {
        try {
          activateVaultFile(lastPath);
        } catch (error) {
          vaultError = error instanceof Error ? error.message : mainCopy().error.readFailed;
        }
      }
    }
    applyAutoLaunch();
    syncEngine = createSyncEngine();
    powerMonitor.on('resume', () => { void syncEngine?.pull('resume'); });
    void syncEngine.init();
    createWindow();
    createTray();
    if (vault) syncWidget();
  });
}
