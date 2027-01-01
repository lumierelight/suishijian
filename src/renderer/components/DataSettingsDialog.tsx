import { useState, type ReactNode } from 'react';
import {
  Bell,
  BellOff,
  BookOpen,
  Bot,
  Copy,
  Database,
  Download,
  FileDown,
  FileText,
  FolderOpen,
  HardDrive,
  LoaderCircle,
  MonitorUp,
  Moon,
  Palette,
  Pin,
  Power,
  ShieldCheck,
  Sun,
  Upload
} from 'lucide-react';
import { REMINDER_SOUND_IDS, type AppSettings, type ImportPreview, type ReminderSoundId, type SettingsPatch, type ThemeId } from '../../shared/types';
import { playReminderSound, REMINDER_SOUND_OPTIONS } from '../theme';
import { VOICE, WORLD } from '../themeCulture';
import { cx, errorMessage, Modal, useUi } from '../ui';
import ImportPreviewDialog from './ImportPreviewDialog';
import IntroSheet from './IntroSheet';
import SyncSettingsSection from './SyncSettingsSection';
import ZodiacChart from './ZodiacChart';

function ToggleRow({
  icon,
  title,
  description,
  checked,
  disabled,
  onChange
}: {
  icon: ReactNode;
  title: string;
  description: string;
  checked: boolean;
  disabled: boolean;
  onChange(next: boolean): void;
}) {
  return (
    <div className="setting-row">
      <span className="setting-icon">{icon}</span>
      <div className="setting-copy">
        <strong>{title}</strong>
        <p>{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={title}
        className={cx('switch', checked && 'is-on')}
        disabled={disabled}
        onClick={() => onChange(!checked)}
      >
        <span className="switch-knob" />
      </button>
    </div>
  );
}

export default function DataSettingsDialog({ onClose }: { onClose(): void }) {
  const ui = useUi();
  const { snapshot, bootstrap } = ui;
  const theme = bootstrap.settings.theme;
  const voice = VOICE[theme].data;
  const isGreek = theme === 'greek';
  const extras = isGreek ? {
    themeGroup: '观看世界的方式', current: '此刻', switchTo: '换此',
    statPeople: '同行者', statOccasions: '所记', statTodos: '当行', statGroups: '类别',
    exportBusy: '正在收拢…', importBusy: '正在核对…', rosterBusy: '正在核对名单…',
    backupFallback: '岁时笺备份.json', rosterFallback: '岁时笺名单模板.csv',
    rosterHeading: '列名次序', rosterColumns: '姓名 · 分组 · 所记类型 · 历法 · 日期 · 重复 · 备注', rosterRequired: '只有“姓名”“日期”不可缺',
    remindersIntro: '岁时笺会按册中所定的时刻提醒，不需要联网，也不需要任何密钥。',
    soundChanged: '提示音已更换', allDayChanged: '全日所记的提醒时刻已更改',
    notificationUnavailable: '这台电脑目前没有可用的系统通知。到点的提醒仍会留在提醒信箱里，可以随时打开查看。',
    reminderFootnote: '提醒只在程序运行时触发；若到点时程序没有开着，会在下次打开时节补记到提醒信箱。',
    settingChanged: '设置已收下'
  } : {
    themeGroup: '主题', current: '当前', switchTo: '换此',
    statPeople: '人物', statOccasions: '纪念', statTodos: '待办', statGroups: '分组',
    exportBusy: '正在写出…', importBusy: '正在核对…', rosterBusy: '正在核对名单…',
    backupFallback: '岁时笺备份.json', rosterFallback: '岁时笺名单模板.csv',
    rosterHeading: '表头约定', rosterColumns: '姓名 · 分组 · 纪念类型 · 历法 · 日期 · 重复 · 备注', rosterRequired: '只有“姓名”“日期”必填',
    remindersIntro: '岁时笺本身就会按册中设定的时间提醒，不需要联网，也不需要任何密钥。',
    soundChanged: '默认提示音已更换', allDayChanged: '全天事项的提醒时刻已更改',
    notificationUnavailable: '这台电脑目前没有可用的系统通知。到点的提醒仍会保留在提醒信箱里，你可以打开查看。',
    reminderFootnote: '提醒只在程序运行时触发；若到点时程序没有开着，会在下次打开时节补记到提醒信箱。',
    settingChanged: '设置已收下'
  };
  const [fileBusy, setFileBusy] = useState<string | null>(null);
  const [settingBusy, setSettingBusy] = useState<keyof AppSettings | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [volumeDraft, setVolumeDraft] = useState(bootstrap.settings.reminderVolume);
  const [handoffPath, setHandoffPath] = useState(false);
  const [introOpen, setIntroOpen] = useState(false);
  const [zoomDraft, setZoomDraft] = useState<number | null>(null);
  /** 网页端：桌面专属入口（小表盘、界面缩放、托盘、开机自启、本机文件位置、AI 交接）不出现。 */
  const isWeb = bootstrap.platform === 'web';
  const uiZoomSetting = bootstrap.settings.uiZoom ?? 'auto';
  const isAutoZoom = uiZoomSetting === 'auto';
  const manualZoom = typeof uiZoomSetting === 'number' ? uiZoomSetting : 1;
  const shownZoom = zoomDraft ?? manualZoom;

  const patchSetting = async (key: keyof AppSettings, value: AppSettings[keyof AppSettings], message?: string) => {
    if (settingBusy) return;
    setSettingBusy(key);
    try {
      await window.suishi.settings.update({ [key]: value } as SettingsPatch);
      await ui.refresh();
      ui.notify(message ?? (key === 'launchAtLogin'
        ? value ? (isGreek ? '下次登录 Windows 时，岁时笺会安静开启' : '下次登录 Windows 时会自动翻开岁时笺') : (isGreek ? '已关闭随系统开启' : '已关闭随系统启动')
        : key === 'closeToTray'
          ? value ? (isGreek ? '关闭窗口后，岁时笺会留在托盘里继续守候提醒' : '关闭窗口时，岁时笺会留在托盘里值守提醒') : (isGreek ? '关闭窗口时，退出岁时笺' : '关闭窗口时，将退出岁时笺')
          : extras.settingChanged), 'success');
    } catch (error) {
      ui.notify(errorMessage(error), 'error');
    } finally {
      setSettingBusy(null);
    }
  };

  const commitZoomSlider = () => {
    const value = zoomDraft;
    if (value === null) return;
    if (!isAutoZoom && Math.abs(value - manualZoom) < 0.005) { setZoomDraft(null); return; }
    void patchSetting('uiZoom', value, '界面缩放已调整为 ' + Math.round(value * 100) + '%').then(() => setZoomDraft(null));
  };

  const runFileAction = async (key: string, action: () => Promise<void>) => {
    if (fileBusy) return;
    setFileBusy(key);
    try {
      await action();
    } catch (error) {
      ui.notify(errorMessage(error), 'error');
    } finally {
      setFileBusy(null);
    }
  };

  const exportBackup = () => runFileAction('export', async () => {
    const result = await window.suishi.data.exportBackup();
    if (!result.canceled) ui.notify(isGreek ? `${voice.exportSuccess}：${result.fileName ?? extras.backupFallback}` : `备份已写出：${result.fileName ?? extras.backupFallback}`, 'success');
  });

  const chooseBackup = () => runFileAction('backup', async () => {
    const picked = await window.suishi.data.chooseBackup();
    if (picked) setPreview(picked);
  });

  const chooseRoster = () => runFileAction('roster', async () => {
    const picked = await window.suishi.data.chooseRoster();
    if (picked) setPreview(picked);
  });

  const saveTemplate = () => runFileAction('template', async () => {
    const result = await window.suishi.data.saveRosterTemplate();
    if (!result.canceled) ui.notify(isGreek ? `${voice.templateSuccess}：${result.fileName ?? extras.rosterFallback}` : `名单模板已保存：${result.fileName ?? extras.rosterFallback}`, 'success');
  });

  const reveal = () => runFileAction('reveal', async () => {
    await window.suishi.data.revealVault();
  });

  const copyHandoff = () => runFileAction('handoff-copy', async () => {
    const result = await window.suishi.data.copyAiHandoff({ includeVaultPath: handoffPath });
    if (result.copied) {
      const kb = Math.max(1, Math.round(result.bytes / 1024));
      ui.notify(`AI 交接说明已复制（约 ${kb} KB），可以直接粘贴给另一个 AI`, 'success');
    }
  });

  const exportHandoff = () => runFileAction('handoff-export', async () => {
    const result = await window.suishi.data.exportAiHandoff({ includeVaultPath: handoffPath });
    if (!result.canceled) ui.notify(`AI 交接说明已导出：${result.fileName ?? '岁时笺-AI交接.md'}`, 'success');
  });

  const statItems = [
    [extras.statPeople, snapshot.people.length],
    [extras.statOccasions, snapshot.occasions.length],
    [extras.statTodos, snapshot.todos.length],
    [extras.statGroups, snapshot.groups.length]
  ] as const;

  return (
    <>
      <Modal
        title={voice.title}
        eyebrow={voice.eyebrow}
        size="xl"
        onClose={() => { if (!fileBusy) onClose(); }}
      >
        <div className="settings-layout">
          <section className="settings-section vault-section">
            <div className="settings-section-head">
              <span className="settings-section-icon"><Database size={18} strokeWidth={1.6} /></span>
              <div>
                <h3>{voice.bookSection}</h3>
                <p>{isGreek ? '所有同行者、所记与当行之事，都只存在这只独立的 SQLite 文件里。程序可以更新换代，册页仍属于你。' : '所有人物、纪念、待办都只存在这只独立的 SQLite 文件里。程序可以更新换代，册页仍属于你。'}</p>
              </div>
            </div>
            <div className="vault-plaque">
              <div className="vault-cover-mark"><BookOpen size={28} strokeWidth={1.3} /></div>
              <div className="vault-plaque-copy">
                <span className="field-caption">{voice.currentVault}</span>
                <strong>{snapshot.name}</strong>
                <code title={snapshot.path}>{snapshot.path}</code>
              </div>
              {!isWeb && (
                <button className="btn btn-ghost btn-sm" onClick={() => void reveal()} disabled={fileBusy !== null}>
                  {fileBusy === 'reveal' ? <LoaderCircle size={14} className="spin" /> : <FolderOpen size={14} strokeWidth={1.6} />}
                  {voice.openFolder}
                </button>
              )}
            </div>
            <div className="vault-stats">
              {statItems.map(([label, count]) => (
                <div key={label} className="vault-stat"><strong>{count}</strong><span>{label}</span></div>
              ))}
            </div>
          </section>

          <section className="settings-section">
            <div className="settings-section-head">
              <span className="settings-section-icon"><Palette size={18} strokeWidth={1.6} /></span>
              <div>
                <h3>{voice.appearanceTitle}</h3>
                <p>{voice.appearanceHint}</p>
              </div>
            </div>
            <div className="theme-choice-grid" role="group" aria-label={extras.themeGroup}>
              {([
                { id: 'chinese' as ThemeId, name: WORLD.chinese.name, hint: '松烟、宣纸与一竿疏竹。' + WORLD.chinese.subtitle + '。', Icon: Moon },
                { id: 'greek' as ThemeId, name: WORLD.greek.name, hint: '蓝银大理石、橄榄枝与四时；认识你自己。', Icon: Sun }
              ]).map(({ id, name, hint, Icon }) => (
                <button
                  key={id}
                  type="button"
                  className={cx('theme-choice', `theme-choice-${id}`, bootstrap.settings.theme === id && 'is-active')}
                  aria-pressed={bootstrap.settings.theme === id}
                  disabled={settingBusy !== null}
                  onClick={() => void patchSetting('theme', id, `${isGreek ? '已换上' : '已换上'}${WORLD[id].name}`)}
                >
                  <span className="theme-choice-swatch"><Icon size={18} strokeWidth={1.5} /></span>
                  <span><strong>{name}</strong><small>{hint}</small></span>
                  <i>{bootstrap.settings.theme === id ? extras.current : extras.switchTo}</i>
                </button>
              ))}
            </div>
            {!isWeb && (
            <div className="zoom-setting" data-testid="zoom-setting">
              <div className="zoom-setting-head">
                <div>
                  <strong>界面缩放</strong>
                  <span>{isAutoZoom ? '自动跟随屏幕计算；若觉得偏小或偏大，可切到手动调节' : '手动比例，改完立即生效；放大后可用滚动条上下查看'}</span>
                </div>
                <b>{isAutoZoom ? '自动' : Math.round(shownZoom * 100) + '%'}</b>
              </div>
              <div className="zoom-setting-row">
                <div className="segmented" role="group" aria-label="界面缩放方式">
                  <button
                    type="button"
                    className={cx(isAutoZoom && 'active')}
                    aria-pressed={isAutoZoom}
                    disabled={settingBusy !== null}
                    onClick={() => { setZoomDraft(null); if (!isAutoZoom) void patchSetting('uiZoom', 'auto', '界面缩放已切回自动'); }}
                  >
                    自动
                  </button>
                  <button
                    type="button"
                    className={cx(!isAutoZoom && 'active')}
                    aria-pressed={!isAutoZoom}
                    disabled={settingBusy !== null}
                    onClick={() => { if (isAutoZoom) { setZoomDraft(null); void patchSetting('uiZoom', 1, '界面缩放已设为手动 100%'); } }}
                  >
                    手动
                  </button>
                </div>
                <div className={cx('zoom-slider', isAutoZoom && 'is-disabled')}>
                  <span>75%</span>
                  <input
                    type="range"
                    min={75}
                    max={150}
                    step={5}
                    value={Math.round(shownZoom * 100)}
                    aria-label="手动界面缩放比例"
                    disabled={isAutoZoom || settingBusy !== null}
                    onChange={(event) => setZoomDraft(Number(event.target.value) / 100)}
                    onPointerUp={commitZoomSlider}
                    onTouchEnd={commitZoomSlider}
                    onKeyUp={commitZoomSlider}
                  />
                  <span>150%</span>
                </div>
              </div>
            </div>
            )}
            <p className="settings-footnote">{voice.quoteHint}</p>
            {theme === 'greek' && <ZodiacChart />}
          </section>

          <section className="settings-section">
            <div className="settings-section-head">
              <span className="settings-section-icon"><ShieldCheck size={18} strokeWidth={1.6} /></span>
              <div>
                <h3>{voice.backupTitle}</h3>
                <p>{voice.backupHint}</p>
              </div>
            </div>
            <div className="settings-action-grid">
              <button className="data-action-card" onClick={() => void exportBackup()} disabled={fileBusy !== null}>
                <span className="data-action-icon"><Download size={19} strokeWidth={1.6} /></span>
                <span className="data-action-copy">
                  <strong>{fileBusy === 'export' ? extras.exportBusy : voice.exportButton}</strong>
                  <small>{voice.exportDescription}</small>
                </span>
              </button>
              <button className="data-action-card" onClick={() => void chooseBackup()} disabled={fileBusy !== null}>
                <span className="data-action-icon"><Upload size={19} strokeWidth={1.6} /></span>
                <span className="data-action-copy">
                  <strong>{fileBusy === 'backup' ? extras.importBusy : voice.importButton}</strong>
                  <small>{voice.importDescription}</small>
                </span>
              </button>
            </div>
          </section>

          <SyncSettingsSection />

          {!isWeb && (
          <section className="settings-section" data-testid="intro-entry">
            <div className="settings-section-head">
              <span className="settings-section-icon"><BookOpen size={18} strokeWidth={1.6} /></span>
              <div>
                <h3>说明</h3>
                <p>《岁时笺》是什么、能做什么、两套主题与德性系统、2.2 起的账号与自动同步、网页版与手机主屏幕，以及三支成片（岁时笺 2.0 正片、lumière、拼接品）。点开是一页单独的纸。</p>
              </div>
            </div>
            <div className="settings-inline-actions">
              <button type="button" className="btn btn-primary btn-sm" data-testid="open-intro" onClick={() => setIntroOpen(true)}>
                <BookOpen size={14} strokeWidth={1.7} />
                翻开「说明」
              </button>
            </div>
          </section>
          )}

          {!isWeb && (
          <section className="settings-section" data-testid="ai-handoff">
            <div className="settings-section-head">
              <span className="settings-section-icon"><Bot size={18} strokeWidth={1.6} /></span>
              <div>
                <h3>AI 交接</h3>
                <p>给另一个 AI 助手（或未来的自己）留一份「交接说明」：项目是什么、怎么搭起来、哪些约定不能破、现在到哪一步。</p>
              </div>
            </div>
            <div className="settings-action-grid">
              <button type="button" className="data-action-card" data-testid="handoff-copy" onClick={() => void copyHandoff()} disabled={fileBusy !== null}>
                <span className="data-action-icon">{fileBusy === 'handoff-copy' ? <LoaderCircle size={19} className="spin" /> : <Copy size={19} strokeWidth={1.6} />}</span>
                <span className="data-action-copy">
                  <strong>{fileBusy === 'handoff-copy' ? '正在整理…' : '复制交接说明'}</strong>
                  <small>生成 Markdown 并放进剪贴板，直接贴进另一个 AI 的对话。</small>
                </span>
              </button>
              <button type="button" className="data-action-card" data-testid="handoff-export" onClick={() => void exportHandoff()} disabled={fileBusy !== null}>
                <span className="data-action-icon">{fileBusy === 'handoff-export' ? <LoaderCircle size={19} className="spin" /> : <FileText size={19} strokeWidth={1.6} />}</span>
                <span className="data-action-copy">
                  <strong>{fileBusy === 'handoff-export' ? '正在写出…' : '导出为 Markdown 文件'}</strong>
                  <small>保存一份「岁时笺-AI交接-日期.md」，可附在邮件或项目里。</small>
                </span>
              </button>
            </div>
            <label className="handoff-path-option">
              <input type="checkbox" checked={handoffPath} disabled={fileBusy !== null} onChange={(event) => setHandoffPath(event.target.checked)} />
              <span>包含本机册页文件路径（默认不含；只写路径，不写册页内容）</span>
            </label>
            <p className="settings-footnote">
              <ShieldCheck size={13} strokeWidth={1.6} />
              交接说明只读取程序版本、运行环境、界面偏好与册页的「数量统计」，不读取姓名、备注、日记正文、照片或提醒内容。
            </p>
          </section>
          )}

          <section className="settings-section">
            <div className="settings-section-head">
              <span className="settings-section-icon"><FileDown size={18} strokeWidth={1.6} /></span>
              <div>
                <h3>{voice.namesTitle}</h3>
                <p>{voice.namesHint}</p>
              </div>
            </div>
            <div className="roster-format-line">
              <span>{extras.rosterHeading}</span>
              <code>{extras.rosterColumns}</code>
              <span className="muted-caption">{extras.rosterRequired}</span>
            </div>
            <div className="settings-inline-actions">
              <button className="btn btn-primary btn-sm" onClick={() => void chooseRoster()} disabled={fileBusy !== null}>
                {fileBusy === 'roster' ? <LoaderCircle size={14} className="spin" /> : <Upload size={14} strokeWidth={1.7} />}
                {fileBusy === 'roster' ? extras.rosterBusy : voice.chooseNames}
              </button>
              <button className="btn btn-ghost btn-sm" onClick={() => void saveTemplate()} disabled={fileBusy !== null}>
                {fileBusy === 'template' ? <LoaderCircle size={14} className="spin" /> : <FileDown size={14} strokeWidth={1.6} />}
                {voice.saveTemplate}
              </button>
            </div>
          </section>

          <section className="settings-section">
            <div className="settings-section-head">
              <span className="settings-section-icon"><Bell size={18} strokeWidth={1.6} /></span>
              <div>
                <h3>{voice.remindersTitle}</h3>
                <p>{extras.remindersIntro}</p>
              </div>
            </div>
            <div className="settings-list">
              <ToggleRow
                icon={<Bell size={17} strokeWidth={1.6} />}
                title={voice.soundToggle}
                description={voice.soundToggleHint}
                checked={bootstrap.settings.reminderSoundEnabled}
                disabled={settingBusy !== null}
                onChange={(next) => void patchSetting('reminderSoundEnabled', next)}
              />
              {!isWeb && (
              <ToggleRow
                icon={bootstrap.settings.closeToTray ? <Bell size={17} strokeWidth={1.6} /> : <BellOff size={17} strokeWidth={1.6} />}
                title={voice.trayToggle}
                description={voice.trayHint}
                checked={bootstrap.settings.closeToTray}
                disabled={settingBusy !== null}
                onChange={(next) => void patchSetting('closeToTray', next)}
              />
              )}
              {!isWeb && (
              <ToggleRow
                icon={<Power size={17} strokeWidth={1.6} />}
                title={voice.autoStartToggle}
                description={voice.autoStartHint}
                checked={bootstrap.settings.launchAtLogin}
                disabled={settingBusy !== null}
                onChange={(next) => void patchSetting('launchAtLogin', next)}
              />
              )}
            </div>
            <div className="sound-tuning">
              <div className="field">
                <label htmlFor="default-reminder-sound">{voice.soundDefault}</label>
                <select
                  id="default-reminder-sound"
                  value={bootstrap.settings.defaultReminderSound}
                  disabled={settingBusy !== null || !bootstrap.settings.reminderSoundEnabled}
                  onChange={(event) => {
                    const sound = event.target.value as ReminderSoundId;
                    void patchSetting('defaultReminderSound', sound, extras.soundChanged);
                  }}
                >
                  {REMINDER_SOUND_IDS.map((id) => (
                    <option key={id} value={id}>{REMINDER_SOUND_OPTIONS.find((item) => item.id === id)?.name ?? id}</option>
                  ))}
                </select>
              </div>
              <div className="field sound-volume-field">
                <label htmlFor="reminder-volume">{voice.soundVolume} <span className="optional">{Math.round(volumeDraft * 100)}%</span></label>
                <div className="sound-volume-line">
                  <input
                    id="reminder-volume"
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={volumeDraft}
                    disabled={!bootstrap.settings.reminderSoundEnabled}
                    onChange={(event) => setVolumeDraft(Number(event.target.value))}
                    onPointerUp={() => void patchSetting('reminderVolume', volumeDraft)}
                    onKeyUp={() => void patchSetting('reminderVolume', volumeDraft)}
                  />
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={!bootstrap.settings.reminderSoundEnabled}
                    onClick={() => playReminderSound(bootstrap.settings.defaultReminderSound, true, volumeDraft)}
                  >
                    {voice.tryListen}
                  </button>
                </div>
              </div>
              <div className="field">
                <label htmlFor="allday-time">{voice.allDayTime}</label>
                <input
                  id="allday-time"
                  key={bootstrap.settings.allDayReminderTime}
                  type="time"
                  defaultValue={bootstrap.settings.allDayReminderTime}
                  onBlur={(event) => {
                    if (/^\d{2}:\d{2}$/.test(event.target.value) && event.target.value !== bootstrap.settings.allDayReminderTime) {
                      void patchSetting('allDayReminderTime', event.target.value, extras.allDayChanged);
                    }
                  }}
                />
              </div>
            </div>
            {!isWeb && !bootstrap.notificationSupported && (
              <div className="notice notice-warn settings-notice">
                <BellOff size={16} strokeWidth={1.6} />
                <p>{extras.notificationUnavailable}</p>
              </div>
            )}
            <p className="settings-footnote">
              <HardDrive size={13} strokeWidth={1.6} />
              {extras.reminderFootnote}
            </p>
          </section>

          {!isWeb && (
          <section className="settings-section">
            <div className="settings-section-head">
              <span className="settings-section-icon"><MonitorUp size={18} strokeWidth={1.6} /></span>
              <div>
                <h3>{voice.widgetTitle}</h3>
                <p>{voice.widgetHint}</p>
              </div>
            </div>
            <div className="settings-list">
              <ToggleRow
                icon={<MonitorUp size={17} strokeWidth={1.6} />}
                title={voice.widgetToggle}
                description={voice.widgetToggleHint}
                checked={bootstrap.settings.widgetOpen}
                disabled={settingBusy !== null}
                onChange={(next) => void patchSetting('widgetOpen', next, next ? (isGreek ? '小表盘已留在桌面' : '小表盘已置于桌面') : (isGreek ? '小表盘已收回' : '小表盘已收回'))}
              />
              <ToggleRow
                icon={<Pin size={17} strokeWidth={1.6} />}
                title={voice.widgetPinnedToggle}
                description={voice.widgetPinnedHint}
                checked={bootstrap.settings.widgetPinned}
                disabled={settingBusy !== null || !bootstrap.settings.widgetOpen}
                onChange={(next) => void patchSetting('widgetPinned', next, next ? (isGreek ? '小表盘会留在最前' : '小表盘会留在最前') : (isGreek ? '小表盘已不再置顶' : '小表盘已不再置顶'))}
              />
            </div>
          </section>
          )}

          <footer className="settings-colophon">
            <span>{voice.footer.replace('{version}', bootstrap.appVersion)}</span>
          </footer>
        </div>
      </Modal>

      {preview && (
        <ImportPreviewDialog
          preview={preview}
          onClose={() => setPreview(null)}
          onImported={() => setPreview(null)}
        />
      )}
      {introOpen && <IntroSheet theme={theme} onClose={() => setIntroOpen(false)} />}
    </>
  );
}
