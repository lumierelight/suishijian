# 岁时笺数据文件与名单格式

## 1. 个人册页 `.suishijian`

它其实是 SQLite 3 数据库文件，不是改了扩展名的 JSON；用 SQLite 浏览器可以只读查看。请不要在应用开着时手工改它；升级或开发前先通过设置页导出备份。

- 默认位置：`文档/岁时笺数据/岁时笺.suishijian`
- 册名：默认取所在目录名。每个文件是一册，互不串联。
- 版本：数据库 `PRAGMA user_version`（正式版 1.0–2.0 迁移到当前为 **10**）。比程序新的 schema 会拒绝打开，要求先升级程序；v1、v2 的旧册会在事务内原位迁移，失败则回滚。升级前仍建议先导出备份。
- 外键：开启；分组和人物被引用时有约束。审计时间用 UTC ISO 字符串；日历日统一用不带时区的 `YYYY-MM-DD`。
- 可读的快照实体见 `src/shared/types.ts`；字段名在数据库用 snake_case，IPC 与备份用 camelCase。

### 表一览

| 表 | 用途 | 关键字段或约束 |
|---|---|---|
| `meta` | 册级键值元数据 | `createdAt`、`isDemo`、`careLabel`、`careIcon`（特别关心的自定义名字和八种图标之一） |
| `groups` | 人物分组和颜色 | id、name（不区分大小写唯一）、color、sort_order、system；`ungrouped` 系统组不可删 |
| `people` | 朋友、亲人等人物 | id、name、group_id（主分组 → groups）、birth_year、death_year、birth_month、birth_day、birth_time、death_month、death_day、death_time、note、status、occupation、location、bio、cared、care_label、care_icon、时间戳；月日成对，时刻须有完整日期；care_label/care_icon 可空，空则沿用全册默认 |
| `person_groups` | 人物可兼属多个分组 | person_id → people、group_id → groups 复合主键；写入时同步保留 people.group_id 主分组 |
| `occasions` | 生日、忌日与其他纪念 | id、title、kind、person_id（兼容旧版的第一个人，可空）、calendar、recurrence、year、month、day、time、life_source、lunar_leap、leap_policy、reminder_enabled、reminder_offset_days、reminder_time、reminder_sound、care_person_ids、care_label、care_icon、virtue_path、virtue_element、virtue_scene、note |
| `occasion_people` | 纪念与多人的多对多关联 | occasion_id、person_id 复合主键；删人或删纪念时关联自动清理；应用以 `personIds` 数组为准 |
| `relationships` | 两个人之间明确记下的关系 | id、person_a_id、person_b_id（均指向 people，删除人物时级联清理）、a_calls_b、b_calls_a、note、created_at、updated_at；两端按 id 排序规范化，同一对人可有多段不同的关系，但不能指向本人 |
| `todos` | 单日、跨日或定时待办 | id、title、note、start_date、end_date、all_day、start_time、end_time、completed、completed_at、reminder_enabled、reminder_lead_minutes、reminder_at、reminder_sound、cared、care_person_ids、care_label、care_icon、virtue_path、virtue_element、virtue_scene、时间戳 |
| `reminder_deliveries` | 提醒投递、错过与收讫记录 | key 主键、entity_type、entity_id、occurrence_date、scheduled_at、delivered_at、status（`delivered`/`missed`）、dismissed_at、title、body、navigate_date |
| `diaries` | 每日日记 | date（`YYYY-MM-DD` 主键）、title、html、created_at、updated_at；一个日期一页 |
| `diary_images` | 日记里的照片与题注 | id、diary_date → diaries(date) ON DELETE CASCADE、mime、width、height、byte_size、caption、created_at、data（压缩后的完整图，base64 WebP）、thumb（缩略图，base64 WebP） |

迁移在单个事务内把旧册带到 schema 10：为 `people` 加上近况、职业、所在、小传和 `cared`，为 `todos` 加上精确提醒时刻、专属提示音、`cared` 与关联人，并建立 `relationships`、`occasion_people`、`diaries`、`diary_images`；v3 还为 `occasions` 与 `todos` 加上 `care_person_ids`。若旧库只有 `occasions.person_id`，迁移会把它复制为一条 `occasion_people` 关联。v6 为 `people` 增加 `birth_year`、`death_year`（对外 `birthYear`、`deathYear`）并建 `person_groups`，从原 `group_id` 回填。v7 重建 `relationships` 去掉旧的一对唯一约束，使同一对人可以记下数段关系。v8 给人物增加公历月、日、时刻（出生与离世各一套），给纪念增加可选时刻 `time`（`HH:mm`）与自动同步来源 `life_source`（`birth`/`death`）；旧行这些字段为空，原有生卒年与手工纪念不变。v9 为 `people`、`occasions`、`todos` 各加可空的 `care_label` 与 `care_icon`；为空即沿用 `meta` 的全册默认，旧行原样保留。v10 为 `occasions`、`todos` 各加可空的 `virtue_path`、`virtue_element`、`virtue_scene`（德性两级标签；旧行一律为空，不自动补写）。迁移前的安全备份仍由设置页的导出备份负责。

提醒投递键把同一事项的同一次发生日绑定为唯一，避免每次轮询重复弹窗。收讫只写 `dismissed_at`，记录不删。

### 德性两级标签与情境词（schema 10）

- `occasions` 与 `todos` 各有三个可空列：`virtue_path`（功能位，`deed`＝事／事件与行动，`thought`＝思／思考与认识）、`virtue_element`（元素枚举 `wood/fire/earth/metal/water/air` 之一）、`virtue_scene`（元素后的具体情境词，最多 12 字）。类别与元素必须成对：两者都为空表示未标注，只填一个会被校验拒绝；`virtue_scene` 可在有类别与元素时为空（界面显示该主题该场景的默认建议）。
- 界面上的两级主词由当前主题提供，不存进数据库：爱琴海总纲「德性 · ἀρετή」下为「伦理德性／理智德性」；听竹总纲「仁」下为「知行合一／格物致知」。同一条记录切换主题时，总纲与两级名自动换成当前主题的词。**内置情境词（最小一层）一一对位**：程序内置的 46 个词（事 26／思 20）在听竹与爱琴海各出现一次，`src/shared/virtue.ts` 的 `VIRTUE_LEAF_PAIRS` 给出对位（元素可以不同：金·当行 ↔ 火·力行、金·决断 ↔ 火·决意、金·收束 ↔ 水·归藏、木·恻隐 ↔ 水·哀矜、火·初度 ↔ 火·出生、水·澄怀 ↔ 水·省察 等；13 个固定对两主题同字同元素：致敬、承生、守念、持守、含哀、体恤、涵容、感念、明照、洞见、积验、载识、温故）。显示时按当前主题解析整枚小印：`resolveVirtueLeaf(theme, path, element, scene)` 把存储元组换成目标主题一侧的 `(element, scene)`；跨对两侧元组互不相同、两侧同元组只允许固定对，因此按元组判定无歧义（单元测试固定这一不变量）。自写情境词不在表内、切主题时原样保留；选择器对与另一主题内置词同名的自写词给出提示并禁用确认。**数据库里不存解析后的结果**：`virtue_element`/`virtue_scene` 保持保存时的原元组，切主题只改显示解析，不改写已存数据；schema 仍 10、备份格式仍 3。
- 日记里的「德性小印」不是独立表，而是 `diaries.html` 中的一个受控行内 span：`<span data-virtue-tag="1" data-virtue-path="deed|thought" data-virtue-element="wood|fire|earth|metal|water|air" data-virtue-scene="…">文字</span>`。一页可有多枚、可混用类别与元素；旧日记不含它时照常读取。清洗器只保留这四个白名单属性（情境词同样限 12 字），`class`、事件属性等一律丢弃，非法元素或缺少 path 的 span 只去标签保留文字。数据属性 `data-virtue-path/element/scene` 仍写存储侧原元组；span 里的文字只是当前主题的显示文本（由 `virtueTagNode` 的 renderHTML/renderText 按当前主题解析内置词），解析不改属性；编辑器保存时也只有用户改过小印才写入新元组。`virtue_scene` 为空时沿用旧行为，按当前主题补默认词写回数据属性。

### 特别关心、提醒声音与可信输入

- `people.cared`、`todos.cared` 为布尔语义（SQLite 存 0/1）；全册默认的名称与图标在 `meta` 中，因此换册后可以不同。自 schema 9 起，人物、纪念、待办各自还可在 `care_label` / `care_icon` 覆盖（名称最多 12 字，图标为 `star/heart/flower/feather/bookmark/moon/bell/lamp` 之一），留空沿用全册默认。
- `occasions.care_person_ids` 与 `todos.care_person_ids` 是 JSON 字符串数组，读取后为 `carePersonIds`。纪念只能把已关联的人列为关心，关联最多两人；待办可关联最多两位人物。待办关联的人若本身是已标为特别关心的人物，相关日期也会整格亮起；没有直接标关心、关联的也只是普通人时，不因此亮格。
- 人际「彼此之间」的图只由 `relationships` 派生，最多画最近直接相连的 6 位；同一对人的多段称呼在图里合并显示，在关系清单里各存一段。多人共同纪念从 `occasion_people` 派生并另列，不参与关系连线。删除人物时，以他为任意一端的 `relationships` 行会被级联删去。
- **完整生卒与自动纪念**：人物有完整公历月日时，`Vault` 会在同一事务里建立（或认领同人、同公历、同年月日、同为每年的既有手工纪念）一条带 `lifeSource` 的生日或忌日纪念；之后改人物日期或时刻会同步过去，修改默认题名之外的内容不会自动被覆盖。带 `lifeSource` 的纪念在编辑界面锁定类别、历法、日期、时刻等会分叉的字段，只能改题名、提醒、手记与特别关心；清空到不足完整月日或删除人物只清理自动认领的纪念。年份只记到年、手工农历纪念及公元前史考年份仍保留在人物记录中，但不会生成周年纪念。每个人最多一条自动生日与一条自动忌日（`lifeSource` 对应 `birth`/`death`）。
- `reminder_sound` 为空表示沿用设置的默认音；`silent` 明示静音；可选的具体声音是 `chime`（檐下风铃）、`drop`（石上清泉）、`wood`（木鱼轻叩）、`lyre`（里拉琴）。
- `todos.reminder_at` 非空时是本地墙上时间 `YYYY-MM-DDTHH:mm`，优先于提前量；为空时沿用 `reminder_lead_minutes`。完成待办会关闭它今后的提醒。
- 日记正文经 Tiptap 保存为受控 HTML，再通过服务端白名单清洗后才入库：只保留段落、换行、粗体、斜体、H2/H3 标题、引用、有序/无序列表、行内代码、代码块与分隔线，以及 1.6 起受控的德性小印 span（仅 `data-virtue-*` 四个白名单属性）；丢弃脚本、事件属性、外部图片等不安全或不需要的标签。单篇正文最大 600,000 字符（HTML）。图片在进入主进程前由界面压为 WebP 完整图与缩略图，界面保存的是 base64 数据而非任意本地文件路径。

### 不要直接编辑数据库的场景

若只是要改一两个人的生日，用设置页的「从名单请人」，或在人物册里改。若要做批量迁移或开源前生成虚构册页，从**导出备份 JSON**入手更安全，不要拿真实册页当模板提交。

## 2. 全册备份 JSON

设置 →「导出备份」生成带格式号的可读 JSON。正式版 1.0–2.0 导出 `formatVersion: 3`；程序仍能读取 v1/v2 的旧备份并把缺少的字段按空值/默认处理。

```json
{
  "format": "suishijian-backup",
  "formatVersion": 3,
  "exportedAt": "2026-12-30T00:00:00.000Z",
  "appVersion": "2.0.0",
  "data": {
    "groups": [],
    "people": [],
    "occasions": [],
    "relationships": [],
    "todos": [],
    "reminderDeliveries": [],
    "diaries": [],
    "diaryImages": [],
    "careLabel": "特别关心",
    "careIcon": "star"
  }
}
```

数组元素的字段与 `src/shared/types.ts` 的 `Group`、`Person`、`Occasion`、`Relationship`、`Todo`、`ReminderDelivery`、`DiaryBackupEntry`、`DiaryImageBackup` 一致。`Occasion.personIds` 取代单个 `personId` 作为主要读法（`personId` 仍保留第一位以兼容旧代码）；`Occasion.reminderSound`、`Todo.reminderAt`、`Todo.reminderSound`、`Todo.cared`、`Person` 的近况/职业/所在/小传/关心字段从 v2 开始存在。v3 新增 `relationships` 以及 `Occasion.carePersonIds`、`Todo.carePersonIds`；旧备份没有这些键时按空数组读入。v1.2 的 `Person` 另含 `birthYear`、`deathYear`、`groupIds`；`birthYear/deathYear` 是可选年号（`null` 或缺失），`groupIds` 是归属分组数组，`groupId` 是其中唯一的主分组。旧备份缺 `groupIds` 时会退回 `[groupId]`。v1.3 的 `Person` 再含完整的公历 `birthMonth/birthDay/birthTime/deathMonth/deathDay/deathTime`（`birthTime/deathTime` 为 `HH:mm` 或 `null`；月日成对、时刻须有完整日期）；`Occasion` 再含 `time`（`HH:mm` 或 `null`）与 `lifeSource`（`birth`/`death`/`null`，只读同步来源）。旧备份缺字段按 `null`，导入后按同样的校验、ID 合并与自动纪念认领规则处理。v1.5 为 `Person`、`Occasion`、`Todo` 各增 `careLabel`（最多 12 字或 `null`）与 `careIcon`（八种图标之一或 `null`）；旧备份缺这两个键时按 `null` 读入。导出仍为 `formatVersion: 3`，schema 升为 9。v1.6 再为 `Occasion` 与 `Todo` 各加 `virtuePath`（`deed`/`thought`/`null`）、`virtueElement`（六种元素之一或 `null`）、`virtueScene`（最多 12 字或 `null`）；旧备份缺这三个键时按 `null` 读入，导入后按同样的校验与合并规则处理。导出仍为 `formatVersion: 3`，schema 升为 10。

`diaries` 是正文 HTML 与日期、标题；`diaryImages` 额外带 `date` 以及完整图 `data`、缩略图 `thumb` 的 base64 内容。**备份包含照片和私人文字，可能比 v1 的备份大很多，请按私密文件保管。** 时间戳、枚举与 ID 导入时都会再校验，不要把 `format`/`formatVersion` 改成别的值来祈求兼容；格式不同或损坏时导入会拒绝并说明原因。

### 导入安全语义

1. 选择备份只做**比较与预览**，不写册。
2. 预览显示各类数量（`groups`、`people`、`occasions`、`relationships`、`todos`、`reminderDeliveries`、新增的 `diaries` 与 `diaryImages`）、将新增的数量与重复数量；重复条目是要被**更新**的记录，确认前会明确提示共有多少条。
3. 确认后首先把当前册导出到程序 userData 目录下的 `自动备份/导入前备份-时间.json`，然后才合并导入。
4. 导入按稳定 ID（日记按日期、图片按 ID）合并：本册缺少的才新增；编号相同的条目会以备份中的版本更新，因此同名或同日期不会多出副本。本册多出来的记录不会被删。`diary_images` 会随备份更新题注和图片数据，若某张图片不在备份里则保留。导入也会把备份中的 `careLabel` / `careIcon`（全册默认）覆盖到本册；各项的 `careLabel` / `careIcon` 随 `Person`/`Occasion`/`Todo` 一起合并，旧备份缺字段为 `null`；`virtuePath` / `virtueElement` / `virtueScene` 随 `Occasion`/`Todo` 一起合并，旧备份缺字段同样为 `null`。同一份备份重复导入不会继续新增副本（测试覆盖整册 roundtrip、v2 数据往返与二次导入），但会把同 ID 条目再次写成备份版本；这不是版本管理，导入前请看清预览和自动安全备份。
5. 名单的「纪念类型」可填生日、忌日、纪念、其他；多人纪念的关心勾选、人物小传与两两关系需要到人物册/纪念编辑器里进行，CSV 模板仍保持简单、可往返。

## 3. 程序偏好 `settings.json`

偏好与册页分离，放在 Electron 的 userData 目录（默认常见为 `%APPDATA%\suishijian`）。当前包括 `closeToTray`、`launchAtLogin`、`theme`（`chinese` 或 `greek`）、`quoteFavorites`、`defaultReminderSound`、`reminderSoundEnabled`、`reminderVolume`、`allDayReminderTime`、`widgetOpen`、`widgetPinned`、`widgetBounds` 以及上次册页路径。前几项主题、声音和悬浮窗位置不属于个人册页；换册时保留。程序对缺省、非法枚举与越界值有回退/夹取，手工改坏不会导致主体数据损坏。自动安全备份也在 userData 下的 `自动备份/`。

## 4. 名单 CSV / JSON（一次请入朋友和生日）

在设置页的「从名单请人」选择 CSV 或 JSON。CSV 第一行必须是表头；字段中用逗号或引号时按 CSV 规则加引号；UTF-8（带 BOM 的 Excel CSV 可识别）。

模板列：

```csv
姓名,分组,纪念类型,历法,日期,重复,备注
林清和,同学,生日,公历,1996-04-12,每年,每年这一天记得问候
周晚晴,同学,生日,农历,1998-08-15,每年,中秋前后的生日
外婆,亲人,忌日,农历,2020-03-12,每年,忌日从这一年开始计算
与阿棠初识,故友,纪念,公历,2023-09-01,每年,年份可省略
还书给沈老师,故友,其他,公历,2027-01-10,一次,只发生一次要写完整日期
```

| 列 | 必须 | 可填值 | 说明 |
|---|---|---|---|
| 姓名 | 是 | 文本 | 导入后成为人物；同名记录按规则判定重复，不盲目新建 |
| 分组 | 否 | 任意组名 | 组不存在会新建；留空进「未分组」 |
| 纪念类型 | 否，默认生日 | 生日 / 忌日 / 纪念 / 其他（或 birthday、memorial、anniversary、event 等英文别名） | 导入的是「人的纪念」，也可只写名字与日期 |
| 历法 | 否，默认公历 | 公历 / 农历（或 solar / lunar） | 农历日期按农历月、日解释 |
| 日期 | 是 | `YYYY-MM-DD` 或 `MM-DD`；农历日期前可加「闰」，如 `闰1984-04-15` 表示农历 1984 年闰四月十五 | 一次事件须有完整合法日期；周年可省略年份，但农历校验仍需合法月日 |
| 重复 | 否，默认每年 | 每年 / 一次（或 yearly / once） | 「一次」用于某天发生的事，不参与周年 |
| 备注 | 否 | 文本 | 解释、提醒自己的话等 |

JSON 名单可以是对象数组，或 `{ "rows": [ ... ] }`。键名与上述 CSV 表头一致，也接受 `name/group/kind/calendar/date/recurrence/note` 等英文别名；闰月另可用 `闰月: true` 或 `lunarLeap: true`。

预览逐行归为三类：**新增**、**重复（跳过）**、**需修正**。需修正行会指出行号与原因（例如农历本月没有三十、纪念类型写错、一次事件缺完整日期），不会因坏行阻塞其他正确行。

### 节日与农历的准确性

算法来自 `lunar-javascript` 数据；程序显示的是历法节气与常见传统/公历节日，不包含法定节假日调休表的动态同步，也不擅自为某地民俗作校准。发现具体某年的节气、农历转换有分歧时，先以库与测试为基准确认，再提交可复现的修正；不要在界面硬写只对一年有效的日期表。
