/**
 * 岁时笺 · 「AI 交接」说明生成器（纯函数，不依赖 Electron 运行时，可直接单测）。
 *
 * 用途：设置 → AI 交接。把项目是什么、怎么搭起来、哪些约定不能破坏、现在到哪一步，
 * 交给另一个 AI（或未来的自己）接手。只消费程序版本、运行环境、界面偏好与册页「计数」，
 * 绝不读取或写入姓名、备注、日记正文、照片、提醒内容等个人数据。
 */
import type { BackupCounts, ReminderSoundId, ThemeId } from '../shared/types';

export interface AiHandoffSettingsSummary {
  theme: ThemeId;
  closeToTray: boolean;
  launchAtLogin: boolean;
  reminderSoundEnabled: boolean;
  defaultReminderSound: ReminderSoundId;
  reminderVolume: number;
  allDayReminderTime: string;
  widgetOpen: boolean;
  widgetPinned: boolean;
  quoteFavoritesCount: number;
}

export interface AiHandoffVaultSummary {
  /** 仅当用户勾选「包含本机册页文件路径」且文件有路径时才有值；不会包含册页内容。 */
  path: string | null;
  isDemo: boolean;
  counts: BackupCounts;
}

export interface AiHandoffInput {
  generatedAt: Date;
  appVersion: string;
  isPackaged: boolean;
  platform: string;
  versions: { electron: string; chrome: string; node: string };
  settings: AiHandoffSettingsSummary;
  /** null 表示此刻没有打开的册页。 */
  vault: AiHandoffVaultSummary | null;
  includeVaultPath: boolean;
}

const THEME_NAMES: Record<ThemeId, string> = { chinese: '听竹', greek: '爱琴海' };
const SOUND_NAMES: Record<ReminderSoundId, string> = { chime: '檐下风铃', drop: '石上清泉', wood: '木鱼轻叩', lyre: '里拉琴' };
const PLATFORM_NAMES: Record<string, string> = { win32: 'Windows', darwin: 'macOS', linux: 'Linux' };

function pad2(n: number): string { return n < 10 ? '0' + n : String(n); }
export function handoffStamp(d: Date): string {
  return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}-${pad2(d.getHours())}${pad2(d.getMinutes())}`;
}
export function aiHandoffFileName(d: Date): string { return `岁时笺-AI交接-${handoffStamp(d)}.md`; }
export function handoffTimeText(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}
function onOff(v: boolean): string { return v ? '开' : '关'; }
function pct(v: number): string { return Math.round(Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0)) * 100) + '%'; }
function safe(n: number): number { return Number.isFinite(n) ? n : 0; }

export function buildAiHandoff(input: AiHandoffInput): string {
  const s = input.settings;
  const platform = PLATFORM_NAMES[input.platform] ?? input.platform;
  const themeName = THEME_NAMES[s.theme] ?? s.theme;
  const soundName = SOUND_NAMES[s.defaultReminderSound] ?? s.defaultReminderSound;
  const L: string[] = [];
  const push = (...items: string[]) => { for (const item of items) L.push(item); };

  push(
    '# 岁时笺 · AI 交接说明',
    '',
    `> 生成于 ${handoffTimeText(input.generatedAt)}（本机时间） · 岁时笺 ${input.appVersion} · 由岁时笺「设置 → AI 交接」生成`,
    '',
    '这份文件用来把「继续使用、维护或改造岁时笺」交给另一个 AI（或未来的自己）。它只包含程序信息、约定与**数量统计**，**不包含姓名、备注、日记正文、照片或提醒内容**。',
    '',
    '**给接手的 AI**：先通读本文件；然后到源码仓库根目录读 `README.md`、`docs/architecture.md`、`docs/data-format.md`。动手前请确认不会把个人册页、备份或截图提交到任何地方。',
    ''
  );

  push(
    '## 1. 项目概览',
    '',
    `- **名称 / 版本**：岁时笺（正式版 2.0，内部版本 ${input.appVersion}）；${platform} 桌面程序（Electron + React + TypeScript，本地 SQLite）。`,
    '- **一句话**：一册离线、可独立运行的农历月历、人物关系、纪念、待办与日记手帖。',
    '- **两套主题**（一键切换整套世界观，均内置）：',
    '  - **听竹**（chinese）：古纸、竹影、四季山水、五行五常的中式案头；按立春、立夏、立秋、立冬分季。',
    '  - **爱琴海**（greek）：银蓝大理石、卫城遗光、四时神轮、四根四德；按春分、夏至、秋分、冬至分季。',
    '- **开发方式**：设计、编码、测试与打包在 DeepSeek Harness 的协助下完成；成品本身不需要它，也不依赖任何联网服务。',
    ''
  );

  push(
    '## 2. 已实现的功能',
    '',
    '- **月历小表盘**：周一开头的六行月历；公历、农历、干支生肖、二十四节气及常见节日；今天是朱印标记；纪念和待办有圆点；「特别关心」会让日期格带上关心色与自定义图标；有日记的日子另有一枚小印；点任意一天即可在右侧看到该日详情。',
    '- **纪念与待办**：生日、纪念日与其他纪念；待办支持单日 / 跨日 / 具体时段，可完成、边注、修订；可设提前量或精确时刻提醒；四种本机合成提示音（檐下风铃、石上清泉、木鱼轻叩、里拉琴）、音量、试听与每事务静音。',
    '- **人物与关系**：人物可属多个分组并指定主分组；近况、职业、所在、小传；生卒年月日与可选时刻；人物页有「属于 TA 的纪念」「共同纪念」「关联待办」「彼此之间」与一度关系图；同一对人可有多段关系。',
    '- **日记手帖**：独立全屏；Tiptap 富文本（标题、引文、列表、分隔线、…、撤销重做）；多图与题注（本机压缩）；保存与未保存提醒；可按段插入德性小印，旧日记照常读回。',
    '- **德性系统（两级 + 情境词 + 小印）**：总纲（爱琴海「德性 · ἀρετή」 / 听竹「仁」）；第一级为两类（爱琴海「伦理德性 / 理智德性」，听竹「知行合一 / 格物致知」）；第二级为当前主题自己的元素（听竹五行、爱琴海四根），再接一个情境词（候选或自写，最多 12 字）。纪念、待办与日记段落共用这一套，界面显示为紧凑小印。内置情境词在两套主题间一一对位（共 46 对：事 26 对、思 20 对；例如 金·当行 ↔ 火·力行、火·初度 ↔ 火·出生、水·澄怀 ↔ 水·省察），切主题时整枚小印按对位解析；自写词原样保留；数据只存中性功能位（deed / thought）与原元组。它是可选的文化标签，不测运、不做吉凶或人格判定。',
    '- **提醒与常驻**：每 15 秒核对；到点发 Windows 通知；错过补入提醒信箱；可留在托盘、随 Windows 启动；完全退出后不再后台运行。',
    '- **桌面悬浮小表盘**：打开册页后默认出现；无边框、可拖、可调大小、置顶、可收成小签；显示当天公历农历、小月历、特别关心、纪念、待办与主题语录。',
    '- **语录**：听竹 32 则、爱琴海 26 则，带出处与校勘；可换一句、可收藏，收藏按日轮换优先出现。',
    '- **册页与设置**：册页与程序分离，一个 `.suishijian` 就是一个 SQLite 册；可切换主题、导出 / 导入备份（导入先预览、再确认、自动保全）、CSV / JSON 名单请人、声音、托盘、开机启动、悬浮窗；爱琴海在设置页有黄道十二宫星盘。',
    '- **AI 交接**（本说明的出口）：设置页一键复制或导出这份给其它 AI 的交接说明；只读统计，不含个人内容。',
    ''
  );

  push(
    '## 3. 硬约束与设计原则（不要打破）',
    '',
    '1. **离线优先**：没有账号、遥测、云同步、外链字体或网络请求。当前版本没有内置 AI、没有 API Key、不联网。若将来要做「帮我读这周安排 / 拟一段祝语」，那应是另开的选择性功能：用户自己选模型、填 Key、只发亲手选中的内容；不配置时所有功能照常可用。',
    '2. **册页归用户**：`.suishijian` 是一个 SQLite 文件；当前 schema = 10；备份格式为 `suishijian-backup`，formatVersion = 3（整册可读 JSON，**包含日记与图片**）。',
    '3. **个人数据绝不外流**：`.suishijian`、备份 JSON、名单 CSV 含真实姓名、生日、日记与照片；不提交到仓库，不写进测试、示例、截图或任何交接材料。界面与程序代码可以公开。',
    '4. **数据与显示分离**：数据只存中性功能位（如 `deed` / `thought`、元素、情境词原元组）；主题切换只改显示解析，不改写已存数据。内置情境词跨主题的一一对位在 `src/shared/virtue.ts`。',
    '5. **单一语义出处**：主题 / 时令 / 角色语汇以 `src/shared/themeWorld.ts` 为准；德性词表与对位以 `src/shared/virtue.ts` 为准；其它模块不另造名字。',
    '6. **IPC 边界**：renderer 不接触 Node、文件系统或数据库，只通过 preload 暴露的 `window.suishi.*`（`src/main/preload.ts`）；每次改动返回完整 `VaultSnapshot`，界面不直接写库。',
    '7. **没有端到端加密或密码锁**：册页、照片与备份依赖 Windows 账户与磁盘权限保护；如实告知，不承诺加密。',
    '8. **测试隔离**：单测 / 端到端全部使用临时 userData、临时册页与虚构资料；不碰正式册页。',
    '9. **开源与改装**：代码公开后，任何人都可以自行改装、设计自己的主题与功能；请保留这份文件里「个人数据不外流」的边界。',
    ''
  );

  push(
    '## 4. 架构与关键文件（相对源码仓库根目录）',
    '',
    '```text',
    'renderer（React：界面 / 主题 / 纯展示）',
    '        │  window.suishi.*（preload 只暴露这一层 IPC）',
    '        ▼',
    'main（Electron 主窗 / 悬浮窗 / 托盘 / 对话框 / 通知 + SQLite 册页 + 提醒调度 + 偏好设置）',
    '```',
    '',
    '- `src/main/main.ts` — 主进程入口、IPC 处理器（`registerIpc`）、窗口 / 托盘 / 通知 / 提醒调度。',
    '- `src/main/preload.ts` — 用 `contextBridge` 暴露 `window.suishi`（只此一个接口，不开放 Node、文件系统或任意 IPC）。',
    '- `src/main/settings.ts` — userData 里的 `settings.json`：主题、语录收藏、提示音、音量、悬浮窗位置、托盘、开机启动等偏好（**不入册页**）。',
    '- `src/main/data/vault.ts` — 册页（SQLite）的读写、备份导入 / 导出、旧册迁移与迁移保全、`counts()` 数量统计。',
    '- `src/main/data/{validation,seed,roster,csv}.ts` — 输入校验、示例册（虚构）、名单 CSV / JSON。',
    '- `src/main/scheduler.ts` — 提醒核对与错过补报。',
    '- `src/main/handoff.ts` — 本交接说明的生成（纯函数，可单测）。',
    '- `src/shared/` — `types.ts`（共享类型与 `SuishiApi`）、`virtue.ts`（德性两级、情境词与跨主题对位）、`themeWorld.ts`（主题世界观与用词）、`date.ts`、`calendar.ts`、`lunar.d.ts`、`personLife.ts`、`recurrence.ts`、`reminders.ts`、`care.ts`、`zodiac.ts`。',
    '- `src/renderer/App.tsx` 与 `src/renderer/components/` — 界面：`CalendarPanel`、`DayPanel`、`DiaryBoard`、`PeopleDialog`、`OccasionBoard`、`OccasionEditor`、`TodoBoard`、`TodoEditor`、`DataSettingsDialog`（设置，含「AI 交接」）、`VirtueTagPicker`、`ZodiacChart`、`ThemeScene`、`TimeFigure` 等。',
    '- `src/renderer/styles.css` / `formal.css` / `widget.css` — 样式；`src/renderer/theme.ts` — 语录与声音命名；`AppWidget.tsx` — 独立悬浮小表盘。',
    '- `README.md`、`docs/architecture.md`、`docs/data-format.md`、`docs/handoff.md` — 项目说明、架构与数据格式的权威文档（都在源码仓库里）。',
    '- `tests/` — 单元 / 数据测试（`tsx --test`）；`scripts/e2e-*.cjs` — 真实 Electron 的端到端验收（playwright-core `_electron`）。',
    '- 命令（在源码仓库根目录）：`npm.cmd install` → `npm.cmd run build` → `npm.cmd start`（开发运行）；`npm.cmd test`（单元）；`npm.cmd run test:e2e`（端到端）；`npm.cmd run pack` / `npm.cmd run dist`（打包到 `release/`）。PowerShell 若拦截 `npm.ps1`，用 `npm.cmd`。',
    ''
  );

  push(
    '## 5. 这一台机器上的当前状态（只读汇总）',
    '',
    `- 生成时间（本机）：${handoffTimeText(input.generatedAt)}`,
    `- 程序：岁时笺 ${input.appVersion} · ${input.isPackaged ? '打包态（安装版）' : '开发态（源码运行）'} · ${platform}`,
    `- 运行时：Electron ${input.versions.electron || '—'} · Chromium ${input.versions.chrome || '—'} · Node ${input.versions.node || '—'}`,
    `- 当前主题：${themeName}（${s.theme}）`,
    '- 界面偏好（只有开关与数值，不含任何内容）：',
    `  - 关闭窗口后留在托盘：${onOff(s.closeToTray)}；随 Windows 启动：${onOff(s.launchAtLogin)}`,
    `  - 提醒音：${onOff(s.reminderSoundEnabled)}；默认提示音：${soundName}；音量：${pct(s.reminderVolume)}；全日事项提醒时刻：${s.allDayReminderTime}`,
    `  - 桌面悬浮小表盘：${onOff(s.widgetOpen)}；置顶：${onOff(s.widgetPinned)}`,
    `  - 语录收藏夹：${safe(s.quoteFavoritesCount)} 则`,
    ''
  );

  if (!input.vault) {
    push('- **当前册页**：尚未打开册页。以下不涉及任何册页内容。', '');
  } else {
    const v = input.vault;
    const c = v.counts;
    push(
      `- **当前册页**：${v.isDemo ? '示例册（虚构资料）' : '个人册（内容未读取）'}`,
      `- 册页路径：${input.includeVaultPath && v.path ? '`' + v.path + '`' : '未包含（交接时未勾选「包含本机册页文件路径」）'}`,
      '- 册页结构：schema = 10；备份格式 `suishijian-backup`，formatVersion = 3',
      '- 只读计数（不含姓名、标题、正文、照片）：',
      '',
      '| 项目 | 数量 |',
      '| --- | --- |',
      `| 分组 groups | ${safe(c.groups)} |`,
      `| 人物 people | ${safe(c.people)} |`,
      `| 纪念 occasions | ${safe(c.occasions)} |`,
      `| 关系 relationships | ${safe(c.relationships)} |`,
      `| 待办 todos | ${safe(c.todos)} |`,
      `| 日记 diaries | ${safe(c.diaries)} |`,
      `| 日记图片 diaryImages | ${safe(c.diaryImages)} |`,
      `| 提醒投递记录 reminderDeliveries | ${safe(c.reminderDeliveries)} |`,
      ''
    );
  }

  push(
    '## 6. 接手后最该先做的几件事',
    '',
    '1. 读 `README.md`，再读 `docs/architecture.md` 与 `docs/data-format.md`。',
    '2. 在源码仓库根目录依次跑 `npm.cmd install`、`npm.cmd run build`、`npm.cmd test`，确认全绿；需要时跑 `npm.cmd run test:e2e`。',
    '3. 想加功能时，先找已有的同类实现（设置页在 `src/renderer/components/DataSettingsDialog.tsx`；IPC 在 `src/main/main.ts` 的 `registerIpc`；preload 在 `src/main/preload.ts`；类型在 `src/shared/types.ts`），沿用同一约定。',
    '4. 任何新功能先问：会不会写坏旧册？是否需要 schema 迁移（旧册照常打开、旧备份照常读入）？是否引入联网或个人数据外流？改了哪些测试与文档（README、docs/、本说明）？',
    '5. 交付前：`npm.cmd run build`、相应单测与端到端、必要时打包验证；绝不把真实册页、备份、名单或含真实资料的截图放进仓库。',
    ''
  );

  push(
    '## 7. 关于这份交接说明',
    '',
    '- 由岁时笺设置页「AI 交接」生成；只读取程序版本 / 运行环境、界面偏好、册页的只读计数（以及可选的册页路径），不读取、不包含任何姓名、备注、日记正文、照片、提醒内容或个人收藏的语录正文。',
    '- 勾选「包含本机册页文件路径」时，只会多写一行册页文件的本地路径；不写册页内容。',
    '- 更细的架构、数据格式与约定在源码仓库的 `README.md` 与 `docs/` 中；本说明是接手时的入口，不替代它们。',
    ''
  );

  const machine = {
    app: '岁时笺',
    appVersion: input.appVersion,
    isPackaged: input.isPackaged,
    platform: input.platform,
    generatedAt: input.generatedAt.toISOString(),
    theme: s.theme,
    vault: input.vault ? { opened: true, isDemo: input.vault.isDemo, pathIncluded: Boolean(input.includeVaultPath && input.vault.path), counts: input.vault.counts } : { opened: false }
  };
  push('<!-- suishijian-handoff:begin -->', '```json', JSON.stringify(machine, null, 2), '```', '<!-- suishijian-handoff:end -->', '');

  return L.join('\n');
}
