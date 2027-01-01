# 岁时笺架构与实现边界

## 1. 设计目标

1. **个人册页与程序解耦**：程序是通用空册，好友、生日、私事、日记与照片全在独立的册页文件里。升级、分发、开源代码不会顺带带走私数据。
2. **日历是入口，不是装饰**：先选定一天，再从右笺看/添那天的纪念、待办与日记。小格上显示公历、农历或节俗，以及属于当天的提示圆点、待办小印和日记印。
3. **离线可用是硬约束**：日历、提醒、声音、日记排版与图片压缩都不依赖网络，也没有 API Key。两套世界观是「听竹」与「爱琴海」，功能等价，质感不同。
4. **本地提醒可信但不夸大**：到点提醒、错过补报、投递去重都有显式状态记录；不宣称程序退出后仍在后台守候。
5. **界面不只有大打字框**：人物册、关系图、编辑笺、提醒信箱、日记手帖与悬浮小表盘各有自己的交互版式。

## 2. 技术栈与进程

| 层 | 位置 | 技术 | 责任 |
|---|---|---|---|
| 渲染界面 | `src/renderer` | React 19、TypeScript、Vite、lucide-react、TipTap | 画界面、切换主题、接受操作、调用 preload；不直接访问 Node、SQLite 或文件系统 |
| 预加载桥 | `src/main/preload.ts` | Electron `contextBridge` | 只向 `window.suishi` 暴露白名单方法；`contextIsolation` 开、`nodeIntegration` 关、`sandbox: true` |
| 主进程 | `src/main/main.ts` | Electron 45 | 主窗与悬浮窗生命周期、托盘、系统通知、文件对话框、IPC、偏好设置、册页 |
| 偏好 | `src/main/settings.ts` | JSON 偏好存储 | 主题、收藏语录、提示音、音量、默认全天提醒时刻、悬浮窗开关/位置、托盘、开机启动 |
| 册页层 | `src/main/data/vault.ts` | Node 内置 SQLite（同步 API）、事务 | schema v10、约束、增删改、多分组人物、完整生卒日期时刻与自动纪念、多人纪念关联、多段两两关系、关心名单与逐项关心覆盖、德性标签与情境词、日记与图片（含受控德性小印）、备份合并与预演 |
| 数据辅助 | `src/main/data/validation.ts`、`roster.ts`、`csv.ts`、`seed.ts` | 纯 TypeScript | 输入约束、名单 CSV/JSON、示例数据 |
| 领域纯函数 | `src/shared/*` | 无 UI 无 IO | 日期、月历、农历与节俗、周年、提醒候选、德性词汇与情境词 |
| 调度器 | `src/main/scheduler.ts` | 可注入时钟的逻辑 | 到点核对、去重、错过信箱、通知失败降级与声音派发 |

`src/shared/types.ts` 的 `SuishiApi` 是唯一对外契约。每次写操作返回**新的完整 `VaultSnapshot`**；界面不持数据库句柄。主窗的两个核心视图是 `App.tsx` 和独立的 `AppWidget.tsx`，它们共享同一个 preload 和主进程册页。

安全上渲染进程不可 `require`，外部链接与弹窗被拒，IPC 在 main 中校验输入。没有遥测、远端脚本、外链字体或网络请求。

## 3. 目录与职责

```text
src/
  main/
    main.ts             应用生命周期、主窗/悬浮窗、IPC、托盘、通知、声音路由
    preload.ts          window.suishi 白名单
    scheduler.ts        ReminderScheduler
    settings.ts         PreferencesStore（userData/settings.json；introSeen 等内部偏好不进册页、不进公开设置）
    handoff.ts          「AI 交接」说明生成（纯函数；只读程序信息/偏好/册页计数，可按选项含本机册页路径，从不含个人内容）
    data/
      vault.ts          Vault、迁移、事务、关系/关心名单、备份比较/合并、日记清洗与图片
      validation.ts     字段长度、日期/时刻合法性
      roster.ts         CSV/JSON 名单解析、预览、导入
      csv.ts            CSV 解析/生成
      seed.ts           示例册（人物、事件、示例日记所用图片均为虚构/生成内容）
    renderer/
    App.tsx             主应用状态、面板与弹层路由、toast、主题外壳
    AppWidget.tsx       桌面独立悬浮小表盘
    theme.ts            听竹 32 则 / 爱琴海 26 则语录、收藏算法、提示音元数据、合成提示音
    themeCulture.ts     兼容旧导入路径，重导出 shared/themeWorld
    formal.css          主题场景、题签、小印、人物卷首、动效与细部界面
    ui.tsx              通用弹层、字段、按钮、图标、主题上下文（Modal 可显式传 theme，供无 UiContext 的欢迎页用）
    introContent.ts     「说明」纸页的程序介绍正文（结构化；正文第一人称「我」，署名 lumière）
    widget.css          小表盘装饰与布局
    components/
      Welcome，CalendarPanel，DayPanel，Header
      PeopleDialog，OccasionEditor，TodoEditor，MissedInbox
      VirtueTagChip，VirtueTagPicker，virtueTagNode（日记小印 Tiptap 节点）
      ThemeScene，DiaryBoard，DataSettingsDialog，ImportPreviewDialog
      IntroSheet（「说明」纸页：一页单独的纸，内嵌唯一成片 + 介绍全文；不做影片拆分）
      QuoteFooter，TimeFigure，FriendshipScene，RelationshipEditor
      ZodiacChart（仅爱琴海设置页的黄道星盘）
    styles.css          听竹 + 爱琴海基础视觉、弹层、响应式
  shared/
    types.ts            API、实体类型、枚举与计数
    date.ts             无时区漂移的 ISO 日期工具
    calendar.ts         月历格与每日摘要
    recurrence.ts       公历/农历周年、闰日、闰月策略
    reminders.ts        候选计算、提醒正文、投递键
    lunar.d.ts          lunar-javascript 本地类型声明
    themeWorld.ts       两套主题的世界观：时令、五行／四根、每日元素与世界语义、各页用词
    virtue.ts           德性两级结构：总纲／两级名（主题词）、元素、情境词库、默认建议、显示文本，以及最小一层跨主题对位表（VIRTUE_LEAF_PAIRS）与 resolveVirtueLeaf／resolveVirtueValueForTheme／virtueCounterpart
    care.ts             逐项特别关心的显示解析（本项覆盖 → 关联人物 → 全册默认）
    zodiac.ts           黄道十二宫与四季纯数据（春分起排；不含 emoji／希腊文文案）
tests/                  核心、册页、调度器、v2/v3、正式版文化与日记、迁移测试
scripts/e2e-welcome-regression.cjs 欢迎页与 v1 回归：6 组
scripts/e2e-v2.cjs      v2 验收：7 组
scripts/e2e-v3.cjs      v3 验收：5 组
scripts/e2e-formal.cjs  正式版日记、关系图、时令与响应式验收：6 组
scripts/e2e-theme-world.cjs 主题世界观验收（含设置页黄道星盘）：7 组
scripts/e2e-v12.cjs      正式版 1.2 人物、总览与日记来回验收：5 组
scripts/e2e-v15.cjs     二分二至与逐项特别关心验收：5 组
scripts/e2e-v13.cjs     完整生卒日期、时刻与自动纪念验收：6 组
scripts/e2e-v16.cjs     德性两级结构、情境词与日记小印、最小一层跨主题对位验收：7 组
scripts/e2e-handoff.cjs AI 交接（复制/导出/隐私边界/主题）：7 步
scripts/e2e-intro.cjs   「说明」纸页：首启自动弹出并自动播放成片、再启不弹、设置翻开、老用户不弹：5 步
scripts/smoke.cjs       主窗截图冒烟
docs/                   本架构与数据格式
media/combined-film.mp4 「说明」纸页内嵌的唯一成片（岁时笺 2.0 正片 + lumière 短片；开发态 `media/`，打包进 `resources/media/`）
```

## 4. 领域模型与关键规则

### 日期、日历与主题

- 日期键统一是本地日历日 `YYYY-MM-DD`，不转 UTC；创建/更新时间用 ISO 字符串。
- 月历固定六行七列、周一起始，补足上月尾/下月头；月外日期淡墨但仍可点。
- `buildMonthDayMap` 汇总当日纪念、待办跨越、完成状态与特别关心。纪念颜色来自关联人物所属分组（多人时可呈现多色）；`cared` 的纪念或待办会让日格用关心色描边/染底。待办若关联了已标为关心的人，主窗与悬浮窗也会按关心日显示；纪念的 `carePersonIds` 只从已关联人物中选。圆点比 v1 大；有日记的日期另有 `.diary-mark` 小印。
- 农历与节气来自 `lunar-javascript`；听竹 32 则，爱琴海 26 则，按日轮换。收藏的语录若属于当前主题则优先轮换；不在当前主题时仍保留在偏好里。听竹以经史与诗文为源；界面文字统一为中文，来源里区分馆藏残篇、对话转述与后世辑录。
- 主题是偏好，不是册页数据。`theme` 为 `chinese` 或 `greek`，同时作用于主窗与 via `Modal` 的所有弹层（弹层用 React context 读主题，因为 portal 到 body）。
- 「说明」纸页是程序自带的一页单独的纸（`IntroSheet`，经 `Modal` portal 到 body）：页眉与文末署「lumière」，正文保持第一人称「我」；影片区**只有一个播放器**，播放打包在 `resources/media/combined-film.mp4` 的拼接成片（岁时笺 2.0 正片 + lumière 短片），不拆分、不设切换标签。媒体地址由主进程 `media:intro-urls` 给出（只返回 `{ combined }` 的 `file://` 地址，本地离线）；「说明」已看过标记 `introSeen` 只存在 userData/settings.json（新装默认 false；已有 settings 文件而缺该字段按 true 处理，不打扰老用户），公开设置与册页都看不到它。首启自动弹出的判定在主进程 `appBootstrap().introAutoShow`；`SUISHIJIAN_USER_DATA` 指向临时目录的自动化环境（e2e、采集）默认不自动弹出，`SUISHI_INTRO_AUTOPLAY=1/0` 可强制开/关。
- `src/shared/themeWorld.ts` 是主题世界观的唯一词表：`seasonalContextFor` 依据日期与钟点产生 `season` 与 `hourTone`（晨/昼/昏/夜），并由 `elementOf`、`dayElementFor`、`themeWorldFor` 给出当日五行／四根、世界名、时神题记与每日格小印。世界的「五行五常」与「四根四德」同日历并排，但只作观物与自省的语言，不测运、不给日期或人物打分；每日所用元素与每个主题面（生日、追念、日记、待办、友爱等）的文化语汇都有显式映射。切换主题只更换本程序提供的文案与外观，不改动你自己写下的姓名、标题与正文。
- `ThemeScene` 负责两套可切换的场景层：听竹的山水长卷、竹影、园林月洞窗、日晷与四时；爱琴海的卫城刻线、大理石台面、海光与月桂。`QuoteFooter` 上方放大显示不随日更换的主题定场句，下方每日题签才是可换、可收藏的部分。`TimeFigure` 是程序绘制的羲和／时神线描；`FriendshipScene` 以「心性 · 四端」与「灵魂 · 三分」为人物册卷首，不再列哲学家名片。可见文案以中文为骨；爱琴海只在四根、定场与每日原句、灵魂三分等概念旁保留希腊原词作对照。CSS 以 `data-season` 与 `data-tone` 调色，为选日、弹层、切换主题和日笺更新提供短暂过渡，在 `prefers-reduced-motion` 下停止这些动效；装饰层不拦截指针，月历与书写层永远清晰可读。
- 五行环／四根环及日签取意自《尚书·洪范》《黄帝内经》《周易》与恩培多克勒四根、赫拉克利特与外名哲人的传世残篇；出于时代与成说差异会标明来源，不作出行／吉凶判断，也不伪托古希腊七贤格言。界面以中文为骨，爱琴海在元素、原句与概念处保留少量希腊原词。日签是 32/26 则馆藏语录之外的独立小型自省文本。五行／四根的自省小印可点开读当日含义；它们不是独立的装饰挂件，而是覆盖主笺、月历每日格、日记四根省察和各自主题操作用词的一套表达。

### 人物、分组、近况与特别关心

- `groups` 有固定 `ungrouped` 系统组，不可删；其余组可增删改色，使用中的组不能删。
- `people` 必须有一个主分组（`groupId`），并可通过 `person_groups` 兼属多个分组；主分组决定日历色点与分组统计，其他分组只作归属。可存 `birthYear` 出生年、`deathYear` 卒年、`status` 近况、`occupation` 职业、`location` 所在城市、`bio` 小传和 `cared`。人物页据生卒年显示约岁、享年或生卒范围；近况为非空的卡会带摇曳标点。
- 删人时显式选择「只移去人物（纪念保留，关联被清理）」或「连同纪念一并删除」；人物删除时 `occasion_people` 关联由外键清理。
- 「特别关心」的显示名（最多 12 字）和图标存在册页 `meta`：`star/heart/flower/feather/bookmark/moon/bell/lamp` 八种之一；默认「特别关心 · 星」。人物与待办都有 `cared`；纪念与待办另有 `carePersonIds`，前者只能从纪念已关联的人里选，后者最多关联两位。自 schema 9 起，`people`、`occasions`、`todos` 各有两个可空覆盖列 `care_label` / `care_icon`（名称最多 12 字；图标为八种之一）；为空沿用全册默认。显示解析在 `src/shared/care.ts`：人物是本项覆盖→全册默认；纪念是本项覆盖→第一位被点亮的人物→全册默认；待办是本项覆盖→第一位已标为关心的关联人物→全册默认。月历只消费这些数据，不改实体。
- `occasions.kind` 为 `birthday / memorial / other`。纪念可以没有关联人；`personIds` 数组最多同时关联两人，`occasions.person_id` 保留第一位作兼容，读取以数组为准。
- 人物页会列出单独属于他的纪念、与他人的共同纪念、与他的近况/职业/所在/小传，以及关联他的待办，并能直接添纪念或添日课（新日课自动带上这位人物）。**关系不是从共同纪念推断的**：关系来自 `relationships` 的显式记录，由「记一段关系」维护彼此称呼与说明，两端按 id 规范化。同一对人可分别记下多段关系；关系图把同两人的称呼合并显示。图以当前人物为中心，最多显示直接相连的 6 位，邻居旁写彼此称呼；共同纪念单独成栏，不参与连线。删人物会级联删除涉及他的关系，曾共同参加的纪念继续归其余参与者。
- `calendar`、`recurrence`、`lunarLeap`、`leapPolicy` 同 v1；闰月、2 月 29 日、起年规则由纯函数和测试维护。未知年份不编造年龄。

### 待办

- `startDate..endDate` 两端包含；月历显示 `始 / 终 / 续`（按位置派生而非写死）。跨日中部都在。
- 全天可无时刻；定时段必须同一天且结束晚于开始。完成状态与 `completedAt` 落库，已完成项淡墨排在后面且不再产生新提醒。
- 提醒默认按 `reminderLeadMinutes` 提前量；v2 起可设 `reminderAt`（本地墙上时间 `YYYY-MM-DDTHH:mm`）覆盖提前量。全天待办默认 09:00 到期，可由偏好 `allDayReminderTime` 改。
- `reminderSound` 每事项可覆盖，空为默认音，`silent` 明示静音；`cared` 与 `carePersonIds` 供月历高亮与人物页关联，不影响是否产生提醒候选。

### 日记手帖

- 按日期一页：`diaries(date PK, title, html, ...)`，空白标题/正文且无图片的页面在保存时会被清理（具体以 Vault 为准）。
- 界面用 Tiptap `useEditor` + `StarterKit`（标题级别限于 H2/H3）、`Placeholder`，1.6 起另加自定义行内原子节点 `virtueTag`（`src/renderer/components/virtueTagNode.ts`）：工具栏的「德性小印」在光标处插入两级德性 + 元素 + 情境词，保存成受控 `<span data-virtue-tag="1" data-virtue-path data-virtue-element data-virtue-scene>`，读回时按当前主题整枚解析：两级名随主题；内置情境词按对位表换到对位元素与词（如 `金·当行 ↔ 火·力行`、`火·初度 ↔ 火·出生`、`水·澄怀 ↔ 水·省察`），自写词原样保留；显示文本（渲染与纯文本）按当前主题重算，`data-virtue-element`/`data-virtue-scene` 仍写存储侧原元组，切主题保存正文不改写原标签（空情境词沿用旧行为补默认词）。小印不受「一天一种元素主题」限制，一段可插多枚、混用类别与元素；2.0 起旧的四时／四根题签提示条已整体移除（不再有写作提示按钮与问句），日记只留德性小印，页脚语录题签不受影响。工具栏每个按钮可见文字并带 `aria-label/aria-pressed`，分别控制正文、H2 标题、H3 小标题、引文块、粗体、斜体、行内代码、有序/无序列表、分隔线、清除格式、撤销、重做。粘贴经清洗，不把脚本或外链图片带进正文。正文提交主进程之前再由 `sanitizeDiaryHtml` 作最终白名单，长度上限 600,000 字符。
- 图片先由界面 Canvas 压成大小适当的 WebP 完整图与缩略图，base64 发给主进程；`diary_images` 保存字节数、宽高、题注、完整图与缩略图。渲染时通过 `window.suishi.diary.image(id, kind)` 取数据；不暴露任意本地文件路径。
- 删图有确认并随 `ON DELETE CASCADE` 清理；删整页/清空正文有不同的确认提示。离开有未保存改动时询问，Ctrl+S 保存。保存或重新载入某一页时用 `applyingEntryRef` 防止编辑器 `setContent` 产生的更新被误记为“尚有未保存改动”。
- 日记入口在顶栏与当日侧笺；打开的是覆盖整个主窗的手帖面板（`diary-board-backdrop`），不是挤在日笺里的大文本框。日省顶栏可带着当前日期打开纪念总览／待办总览，总览的日期范围随之定位；「看日历中的此日」关闭手帖、回到月历并选中同一个 `date`。

### 提醒、声音与悬浮窗

`ReminderScheduler.check(at)` 每 15 秒核对并与变更后立即调用（`afterMutation`）。

1. `computeDueReminderCandidates(occasions, todos, at, allDayTime?)` 取开启提醒、未完成、已到点的候选（回看窗 7 天）。每个候选带确定的发生日键。
2. `key` 由实体类型 + 实体 id + 发生日组成，`reminder_deliveries.key` 主键防同一次发生重复广播。到点且有启动宽限（30 秒）才交桌面通知；其他落为 `missed` 供提醒信箱补报。
3. 通知不可用/抛错时降级为信箱记录，不丢事项。收讫只写 `dismissed_at`，不删记录。
4. 每次候选实际发出时，主进程向主窗渲染进程发 `reminder:sound`，带要播的音（候选覆盖/默认），界面用 WebAudio 合成；若全局关闭、候选 `silent` 或主窗已销毁则不播。关窗到托盘时主窗仍存活但隐藏，所以仍可发声；通知是否被系统静音不阻塞播放尝试。
5. 偏好里可调默认声音、音量、全天提醒时刻、提示音总开关，并可点「试听」。

**已知语义**：应用完全没有运行时不能发 Windows 通知，也不能播提示音；下次启动能补进信箱。关闭到托盘（默认开）保持进程。随手跑的小铃是普通 Windows 通知，不具备系统级闹钟的可靠性保证。

**悬浮窗**：`widgetOpen` 偏好控制第二个 `BrowserWindow`，首次开册默认开启并可在设置或小窗标题栏收起。小窗加载 `dist/renderer/widget.html`，无边框、置顶由 `widgetPinned` 控制；位置尺寸存 `widgetBounds`，主进程 clamp 到安全范围。小窗经同一 preload 读同一个册页的 `VaultSnapshot`，翻月/看日/打开主窗操作走 IPC，主进程向小窗推送 `vault:changed`、`settings:changed`、`reminders:changed`。悬浮窗与主窗都只是界面，不能绕过 Vault 校验。

### 册页、备份与迁移

- Vault 打开时用 `PRAGMA user_version` 判 schema：当前 `SCHEMA_VERSION = 10`；新于程序的拒绝打开，旧版在单个事务中做幂等迁移（v1/v2 旧册补齐近况/关心字段、关系表、日记表与 `occasion_people` 回填，再补 `occasions.care_person_ids`、`todos.care_person_ids`）。v6 为人物补 `birth_year`、`death_year` / `birthYear`、`deathYear` 并建 `person_groups`（把原 `group_id` 复制为第一段归属，原主分组仍保留）；v7 重建 `relationships` 移除旧的一对唯一约束，使同一对人可记多段关系；v8 为人物补 `birth_month/birth_day/birth_time/death_month/death_day/death_time`，为 `occasions` 补 `time` 与 `life_source`（`birth`／`death`，手工纪念为空）；v9 为 `people`、`occasions`、`todos` 各补可空的 `care_label` 与 `care_icon`（逐项覆盖；为空沿用 `meta` 的全册默认）；v10 为 `occasions`、`todos` 各补可空的 `virtue_path`、`virtue_element`、`virtue_scene`（功能位 `deed`/`thought`、元素枚举、情境词，旧行一律为空、不自动补写；校验要求类别与元素成对）。外键开启，失败回滚并返回可读错误。
- **生卒与纪念同步**：`updatePerson`／`updateProfile` 的写入在一个事务里完成。完整公历生日与公历忌日会同步建出由 `lifeSource` 标记的纪念；匹配到同名同人、同为公历每年、同年月日的手工纪念时认领它而不覆盖原题名与手记。之后人物改名，默认题名会跟着改，自定义题名保持；改动日期或可选时刻会同步到被认领的纪念。清空到不足完整月日只清理自动认领的纪念，年份、手工农历纪念、手工其他事件不动；删除人物则清理其自动纪念。渲染层对带 `lifeSource` 的纪念禁用那些会与人物资料分叉的字段，并显示来源提示；需要改生卒请回人物页。只记年、无完整月日的旧资料，以及公元前（公历 1 年以前）的史考年份，保留在人物记录中，但不凭它们生成周年纪念。
- 位置：默认 `文档/岁时笺数据/岁时笺.suishijian`；可用欢迎页/设置另选；每文件独立一册。`SUISHIJIAN_USER_DATA` 与 `SUISHIJIAN_DATA_DIR` 只供测试/开发重定向。
- 备份格式 `suishijian-backup` 当前写 `formatVersion: 3`，读 1、2 或 3；包含全部册数据，含 `relationships`、纪念与待办的 `carePersonIds`、`diaries`、`diaryImages` 的 base64 图片、`careLabel`、`careIcon`。1.3 仍用格式 3 的兼容容器，另带 `Person` 的完整公历生卒字段以及 `Occasion.time/lifeSource`；承载它们的备份由 1.3 读写，旧程序不承诺理解新字段。1.5 仍用格式 3，又带 `Person`、`Occasion`、`Todo` 的可空 `careLabel`/`careIcon`；1.6 仍用格式 3，再带 `Occasion`、`Todo` 的可空 `virtuePath`/`virtueElement`/`virtueScene`，旧备份缺字段按 `null` 读入。日记正文中的受控德性小印 span 随 `diaries` 的 HTML 原样随备份往返。读前校验 ID/日期/正文白名单/图片范围等，导入后若引用已删人物不会残留非法关系，并会重新料理自动认领的纪念。
- 导入是**按稳定 ID 的合并更新**：缺少的记录新增；已有同 id（日记按日期、图片按 id）以备份版本更新，预览对此有明确提醒；目标册多出来的记录不删。`careLabel/careIcon` 也以备份覆盖（这是全册默认；各项的 `careLabel`/`careIcon` 随条目合并，旧备份缺字段为 `null`）。导入前自动导出当前册到 `userData/自动备份/导入前备份-时间.json`。导入在事务中完成。
- 名单导入先解析、校验与重复判定，再预览（新增/重复/需修正）；主进程用一次性 token 暂存已预览数据，过期或已使用则要求重选。CSV 支持引号/逗号/换行往返。

## 5. 数据流示例

添一件纪念：

```text
右笺「添一件」→ OccasionEditor 基本校验（可多选人物、选提醒时刻与声音）
 → window.suishi.occasion.create(input) → preload IPC → Vault.createOccasion
 → 事务内 validation / personIds 关联 → 返回完整 snapshot + 可读错误
 → afterMutation 跑调度核对 → 广播到主窗与悬浮窗
 → setSnapshot：月历圆点/关心高亮、日笺卡、提醒角标、小表盘同时刷新
```

日记保存：

```text
DiaryBoard 富文本 + 已压缩图片 → diary.save / diary.addImage（先确认与限制）
 → 主进程清洗 HTML / 校验图片与日期 → SQLite diaries / diary_images
 → 返回 DiaryEntry 与 snapshot → 图标/印记刷新
```

## 6. 如何扩展而不伤数据

- **加字段/表**：升 `SCHEMA_VERSION`，在 `Vault.migrate()` 写幂等迁移，并更新 `types.ts`、snapshot 映射、备份格式（旧格式尽量可读）。新独立功能优先作为可导出字段，不要把私数据混进程序或主题 CSS。
- **加提醒来源**：只在主进程实体层新增类型，接入候选计算并给稳定投递键；走 `reminder_deliveries`。渲染层只负责收到声音事件后合成播放。
- **加视图**：只消费 `Bootstrap/VaultSnapshot`；不要从 React 直接访问 Node/SQLite/文件路径。弹层若 portal 到 body，必须从 `UiContext` 取主题。
- **加图片附件**：走 `diary.image` IPC 或新的受控 IPC，坚持不可信输入校验、大小限制、缩略图/完整图分离；不要把任意路径直接交给 `<img src>`。
- **可选 AI**：主进程新增独立设置区与调用适配器，按次征得发送范围，只发所选日期最小内容，单独安全存 Key；所有基础功能不联网、不依赖 Key。当前版本没有实现 AI。 设置页的「AI 交接」只是把项目说明与只读计数写成 Markdown 供其它 AI 接手，不调用任何模型、不联网。

## 7. 验证与已知边界

- `npm.cmd test`：用 `tsx --test` 跑 core/vault/scheduler/v2/v3/formal/migration/people-profile/life-dates/care-style/virtue/handoff/intro 十三个文件，共 67 项。覆盖公历月历、农历与节气、两种周年与闰月、待办、提醒与调度、分组/人物/纪念约束、备份幂等、输入校验、CSV/名单；v2 增补多人纪念、近况与关心、声音选择与提前量/精确时刻、日记正文清洗、图片备份往返、主题/偏好验证；v3 增补关系规范化、关心名单约束、多人纪念与待办关联删除清理、旧备份读入、旧册迁移到 schema 5；正式版增补 58 则语录与日签的典籍/校勘测试、五行四根与时令、Tiptap 白名单 HTML 与粘贴清洗；v1.1 再增主题语汇与两套示例册数据的断言；1.2 的 people-profile 测试覆盖多分组、主分组、生卒年、年龄推导与 v6/v7 迁移，另核验黄道十二宫的起算度数、四季分组和中文文案，避免星座字符与 emoji 回到界面。1.3 的 life-dates 测试覆盖完整生卒年月日、可选时刻、闰年与先后校验、自动纪念的建立/认领/改名/改时/清理、旧册 v7→v8 迁移与旧备份读入。1.5 的 care-style 测试覆盖逐项关心的名称/图标解析优先级（本项→关联人物→全册默认）、人物/纪念/待办持久化、旧调用保留覆盖、显式清空、备份往返与 v8→v9 迁移。1.6 的 virtue 测试覆盖两套主题的两级词与情境词库、默认建议、纪念与待办的持久化/改/清与非法组合拒绝、备份往返与旧备份缺字段、日记小印清洗（只放行受控 span）、v9→v10 迁移。2.0 修订的 virtue 测试另覆盖最小一层跨主题对位：事 26 对／思 20 对，两侧内置词各出现一次且无重复、任一跨主题元组只属于一侧（固定对两侧相同）、对位整枚双向可逆、跨元素例子（金·当行↔火·力行、金·决断↔火·决意、金·收束↔水·归藏、木·恻隐↔水·哀矜等）、固定对稳定、五类默认建议两两成对、自写词与未知词及空情境词原样保留、显示函数（virtueCompactText/virtueTitle 含另一主题对位）、解析不改写已存数据。 `handoff` 测试（5 项）覆盖 AI 交接说明：文件名/时间戳、约定与架构要点、只读计数、默认不含路径、勾选才含、未开册、主题与声音文案、不出现个人内容字段。说明纸页的 `intro` 测试（4 项）覆盖：新 userData 默认 `introSeen=false` 且公开设置不含内部字段、`ackIntro` 后持久化；已有 settings 无 `introSeen` 视为已看过；写入的 `introSeen=false` 会保留；说明正文七个小节、作者署名 `lumière` 与第一人称「我」。
- `npm.cmd run test:e2e`：依次跑欢迎回归 6 组、v2 验收 7 组、v3 验收 5 组、正式版主题验收 6 组、主题世界观验收 7 组、v1.2 验收 5 组、v1.3 验收 6 组、v1.5 验收 5 组、v1.6 验收 7 组、AI 交接 7 步、说明 5 步，共 66 组。正式版主题验收覆盖：打开册页后默认出现悬浮小表盘；听竹五行五常、爱琴海四根四德与每格日印；日记的章法、辞采、德性小印（旧题签提示条已移除）；爱琴海在元素、原句与概念处有分寸地出现希腊原词，同时中文仍是主句；人物页心性与灵魂卷首；纪念编辑与关联对象等中文语汇；任务栏、托盘、窗口与欢迎页共用新图标。主题世界观七组另覆盖：欢迎页选择并预览听竹／爱琴海，爱琴海例卷主界面的定场与日课，四根原词与 Αἰών 时神，例卷的日课、诞辰与心迹读回，默认开启的小表盘，人物卷首页，设置页的黄道星盘（十二宫、四季、无星座字符／emoji），以及主题切换后世界观文字与数据仍保持。v1.2 五组覆盖：多分组与主分组、生卒年和享年、人物页直接添纪念、人物页直接添日课、日省带日期进总览及回日历。v1.3 六组覆盖：人物编辑完整生卒日期与时刻、自动生日纪念的来源提示与锁定、总览的纪念时刻、新人物生卒日期、忌日及享年、爱琴海橄榄枝叶装饰。v1.5 五组覆盖：爱琴海按二分二至分季、听竹按四立分季；人物逐项名称图标（一人自定义、他人沿用默认）；纪念逐项名称图标；待办逐项名称图标；重开后三类覆盖与默认仍在。v1.6 七组覆盖：听竹主题下新建纪念并设「知行合一 · 火 · 新岁（自定义情境词）」，并在选择器里验证同名自写词「力行」被提示且禁用确认；新建待办设「格物致知 · 水 · 澄怀」；再建待办设「知行合一 · 金 · 当行」，选择器显示对位「伦理德性 · 火 · 力行」、悬停说明同显两主题；日记同页插入两枚不同类别与元素的小印；切到爱琴海后内置小印整枚对位（当行→力行、初度→出生、澄怀→省察），自写词「新岁」保留，已存正文属性仍是听竹原元组；重开后三类标签与两枚小印仍在且仍按当前主题对位；切回听竹整枚还原（金·当行、火·初度、水·澄怀）。说明五步另覆盖：新用户首启说明纸页自动弹出（欢迎页在后）并只放一个成片（无切换标签、只有一个 `<video>`、源为 combined-film.mp4）自动开始播放；关闭后回欢迎页；同用户再启不自动弹出；开卷后从设置翻开说明（介绍全文、作者署名 lumière、正文保留「我」、唯一成片可载入、AI 交接仍在）并截图 artifacts/intro-sheet.png；旧 settings（无 introSeen）不自动弹出。
- `npm.cmd run test:e2e:v12`／`test:e2e:v13`／`test:e2e:v15`／`test:e2e:v16` 可只跑对应版本验收，`test:e2e:formal` 与 `test:e2e:theme-world` 可分别只跑对应六组／七组。`SUISHI_E2E_EXECUTABLE` 可以把整套验收指向 `release/win-unpacked/岁时笺.exe`。所有测试只使用临时 userData、临时册页和虚构样本，不触碰正式数据。最终以实际执行结果为准；未实测的边界不要写成已实现。
- v1.3 的更新只沿用册页与偏好：旧册在事务内原位迁移到 schema 8，不改写用户手写标题、日记正文或自定义姓名；自动同步只会料理完整公历生卒所对应的生日／忌日，旧册只记生卒年或手工农历纪念的条目仍按原样保留。升级前仍应先从设置导出备份；打包态的最终结果以本次实际执行记录为准。
- v1.4 不新增册页字段：只统一时令的计算口径、调整爱琴海文案与样式，数据格式仍是 schema 8 / 备份格式 3。两主题共用立春、立夏、立秋、立冬分季；爱琴海再把季节配到气、火、土、水四根。希腊语是经过挑选的双语层次，不是界面回退到全外文。
- v1.5 把爱琴海改回二分二至分季（春分、夏至、秋分、冬至），听竹仍按四立；特别关心的名称与图标支持人物、纪念、待办逐项覆盖（`care.ts` 解析本项→关联人物→全册默认）；schema 升到 9，旧册原位为三表各补两列（为空沿用全册默认），不改用户数据；备份格式仍为 3。
- v1.6 新增德性两级结构与日记小印：总纲（爱琴海「德性 · ἀρετή」／听竹「仁」）和两级主词（伦理德性／理智德性；知行合一／格物致知）是随主题显示的程序语汇，数据只存中性功能位 `deed`（事）/`thought`（思）；元素与情境词是用户内容，切主题不改写。元素层不互译。不做自动回应、德性回响、自动回望或统计，不测运、不按生日贴性格标签；旧册不自动补写标签。**（2.0 修订起：内置情境词改为最小一层整枚一一对位，元素可以不同；自写词仍原样保留。见下一条。）**
- v2.0 收关：日记移除旧的四时题签／四根省察写作提示条（含 `DIARY_PROMPTS` 数据、相关文案与样式），只保留德性小印；版本命名升为 2.0，schema 10 与备份格式 3 不变，没有新增数据迁移。
- v2.0 修订（2027-01-01，版本号仍为 2.0.0）：德性小印**最小一层（内置情境词）一一对位**。`src/shared/virtue.ts` 新增 `VIRTUE_LEAF_PAIRS`（事 26 对、思 20 对）并把两套词表补齐到各 46 个内置词：听竹新增 火·向光、水·咏怀、水·萦怀、水·返照（替换原 水·省察）；爱琴海新增 火·决意、气·践言、水·归藏、水·哀矜、土·持重、土·养育、火·断制、气·分理、气·别同、水·融贯。元素可以不同（金·当行↔火·力行、火·初度↔火·出生、水·澄怀↔水·省察 等）；13 个固定对两主题同字同元素。`resolveVirtueLeaf` 按元组把存储值解析到目标主题的一侧（跨对两侧元组不同、两侧同元组只允许固定对，测试保证无歧义）；`VirtueTagChip`、`virtueTitle`/`virtueCompactText`/`virtueSceneOf`、日记 `virtueTag` 节点渲染与纯文本、`VirtueTagPicker` 初始值均按当前主题解析；选择器预览附另一主题对位；自写词不在表内、原样保留，与另一主题内置词同名的自写词会被提示并禁用确认（避免保存后显示成对位词）。schema 仍 10、备份仍 3：存储只仍是 `(virtue_path, virtue_element, virtue_scene)` 原元组，切主题只改显示解析、不改写数据；旧日记/旧备份可读。唯一兼容注意：2.0 早先的听竹 `思·水·省察` 元组与爱琴海侧同元组，现按对位在听竹显示为 `思·水·澄怀`（爱琴海仍显示「省察」）；现有正式册页没有德性标签（旧行为 null），无实际影响。修复任务栏图标：清理 Windows 图标缓存并重启 Explorer 后，运行中任务栏按钮显示岁笺红章「岁」图标（exe 图标资源、窗口 HICON 与快捷方式 AUMID `cn.suishijian.app` 原本已正确；先前任务栏显示的是缓存的旧 Electron 图）。
- 边界：仅 Windows x64 且未签名；无云同步/多写者合并、无密码锁或端到端加密；无后台守护服务，应用全退则无法主动提醒或发声；悬浮窗多显示器换位需重拖；所有数据依赖当前 Windows 用户与磁盘权限保护。
