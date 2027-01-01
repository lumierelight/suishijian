# 岁时笺

一册离线、可独立运行的时间之书：农历月历、人物关系、纪念与待办，再加一本带日期的日记手帖。

两套可随时切换的主题：**听竹**（古纸、竹影、四季山水与五行五常的中式案头）与**爱琴海**（银蓝大理石、卫城遗光、四时神轮与四根四德的古典世界）。

![岁时笺 · 听竹](artifacts/formal-chinese.png)

![岁时笺 · 爱琴海](artifacts/formal-greek.png)

## 它是什么

《岁时笺》是一个 Windows 桌面程序（当前正式版 **2.3.0**，Electron + React + TypeScript）。仓库同时包含网页版（`web/`）：在手机、平板或电脑浏览器里打开，就是与桌面同一套界面的岁时笺，可安装到主屏幕（PWA）后像 App 一样全屏使用。

- **本地优先**：默认不登录、不联网，没有遥测；册页保存在你自己的一个 `.suishijian` 文件（SQLite）里。
- **可选云同步（2.2 起）**：在设置里用邮箱验证码登录并绑定后，同一账号的多台电脑与网页端自动同步同一册；冲突不静默覆盖，会留下可恢复的冲突副本。
- **两套主题**：换的不只是颜色——时令、日印、语录和用词都会跟着换一套。
- **开卷方式**：以虚构的示例册开卷、新建空白册，或翻开已有的册。

## 功能

- **月历**：公历、农历、干支生肖、二十四节气与常见节日；点开任意一天，看当天的纪念、待办和日记。
- **纪念与待办**：生日、纪念日与要做的事；可设精确提醒、提前量与提示音，也可给它们设「特别关心」的名称与图标。
- **人物与关系**：分组、近况、小传、生卒年月日与可选时刻；人物页聚拢与 TA 有关的纪念、待办与关系。
- **日记手帖**：独立全屏页面，富文本与多张照片，按日期收在册里。
- **桌面小表盘**：常驻桌面的悬浮小月历——今天是什么日子、有什么要事，抬眼可见。
- **主题**：听竹按立春／立夏／立秋／立冬换季；爱琴海按春分／夏至／秋分／冬至换季，设置页另有黄道十二宫星盘。
- **界面缩放（2.1 起）**：自动按屏幕工作区调整窗口与缩放；也可在 设置 → 外观与气质 → 界面缩放 切到「手动」，在 75%–150% 间调节，改完立即生效、重启保持；屏幕放不下时页面可上下滚动。
- **账号与自动同步（2.2 起，可选）**：藏册与设置 → 账号与同步 → 邮箱验证码登录 → 选择「以本机册页上传」「从云端拉取」或「与云端合并」；改动约 1.2 秒防抖自动上传，前台每 6 秒、失焦每 30 秒核对版本元数据；冲突副本可恢复/导出；日记图片本体单存 `suishi_assets`，不静默丢图。
- **网页版 / 手机主屏幕（PWA，2.2.1 起）**：`web/` 复用桌面渲染层与两套主题；可「安装到主屏幕，全屏使用」，有应用图标、独立窗口、离线应用外壳；安装引导覆盖 Android、iOS、微信/QQ 与电脑浏览器。
- **说明**（设置 →「翻开『说明』」）：一页单独的纸，内嵌成片与程序介绍（文字已更新到 2.3）；新用户首次使用时自动弹出并自动播放一次。
- **AI 交接**（设置）：一键生成或导出给另一个 AI（或未来的自己）的交接说明（Markdown），默认不含册页路径与任何个人内容。
- **德性小印**（可选、很私人）：可给纪念、待办与日记段落贴一枚两级「德性 · 元素 · 情境词」小印；两套主题的类别、元素与词一一对位，自写词原样保留。它只是标签：不测运、不算命，不用它也照样好用。

![「说明」纸页](artifacts/intro-sheet.png)

## 2.3.0 版本说明（2027-01-01）

2.3.0 收拢 **2.1 → 2.2.1** 的全部功能与修复，并更新说明文档与仓库结构；对桌面端没有其它新增功能。安装包命名为 `岁时笺-正式版2.3.exe`。更细的版本记录见 [docs/RELEASE-2.3.md](docs/RELEASE-2.3.md)。

- **2.1**：手动界面缩放（自动 0.90 系数 / 手动 75%–150%）、人物册分组拖拽排序、灵魂三分署名改柏拉图、爱琴海四根圆牌穿模修复、纪念弹窗紧凑化、九条元素释义重写。
- **2.2 账号与自动同步**：邮箱验证码账号（免密码、首次自动注册）、绑定同步册（上传 / 拉取 / 合并）、约 1.2 秒防抖上传、revision 乐观锁、冲突副本可恢复 / 导出、图片外置 `suishi_assets`、会话用 Electron `safeStorage` 加密存储。云端：WorkBuddy 云应用 `wbapp_HF3O81iwKwc1zbAbAegjso`（`https://suishijian-49635.app.workbuddy.host`），表 `suishi_vaults` / `suishi_conflicts` / `suishi_assets`（均启用 RLS，按账号隔离）。
- **2.2.1 修复**：系统安全存储不可用或加密失败时登录会话只保留在内存、不再回退 base64 落盘（旧 `b64:` 条目读取时清除）；桌面失焦时核对降为每 30 秒（回到前台立即核对），网页隐藏时暂停定时核对；网页端 PWA（manifest / 图标 / SW 注册带 `sharecode`，离线壳缓存 JS/CSS/manifest/图标，安装引导覆盖 Android/iOS/微信/电脑）；「安装到主屏幕」点击必有反馈（原生提示取消、不显示或超时 1.8 秒内回退到分步指引）。
- **仓库结构**：网页端源码加入 `web/`（独立 `package.json`、可单独构建与部署）；桌面端仍为仓库根。
- **数据格式**：`.suishijian` = SQLite，schema `user_version = 10`；备份 `suishijian-backup` `formatVersion: 3`（含日记图片）；云端文档与备份 `data` 同构（图片外置）。

## 网页版（手机 / 平板，PWA）

- 在线地址：<https://suishijian-49635.app.workbuddy.host/?sharecode=HVUB5NUCAG>（WorkBuddy 云应用；需带 sharecode）。
- **手机安装**：Android 用 Chrome / Edge / 系统浏览器打开链接 → 点页面底部「安装到主屏幕，全屏使用」→ 按提示「安装」，或点浏览器右上角「⋮」→「安装应用 / 添加到主屏幕」；iPhone / iPad 用 Safari 打开 → 底部「分享」→「添加到主屏幕」；微信 / QQ 里请先点右上角「···」→「在浏览器中打开」。装好后从主屏幕图标打开，就是没有地址栏的全屏窗口；用同一个邮箱验证码登录即可看到桌面端同步的同一册。
- **网页端能力**：复用桌面 `src/renderer` 的同一套 App 与两套主题；月历、纪念、待办、日省（含照片）、人物册、关系、备份 v3 导入导出、设置、德性小印均可用；不提供桌面提醒 / 系统通知、小表盘、窗口缩放与「说明」影片。
- **开发与部署（在 `web/` 目录）**：

```powershell
cd web
npm.cmd install
npm.cmd run build
npm.cmd start          # node server.mjs：读取 PORT（默认 3000、绑定 0.0.0.0），提供 dist/ 静态产物
npm.cmd run e2e:pwa    # PWA 验收（需先 build + start；可传 URL）
```

> 注意：分享码网关对不带 cookie 的请求返回 403，因此 `web/public/manifest.webmanifest` 的 `start_url`、`web/index.html` 的 manifest / 图标链接与 `web/src/web/pwa.ts` 的 SW 注册 URL 都带 `?sharecode=HVUB5NUCAG`；更换分享码或域名时需同步修改这几处。公网发布请使用生产构建：先 `npm run build`，再用 `npm start`（`node server.mjs`，PORT 由平台注入）提供 `dist/`；不要用 `npm run dev` / Vite 开发服务器发布。

## 安装

当前版本 **2.3.0**（Windows 10/11 x64）。从 [GitHub Releases v2.3.0](https://github.com/lumierelight/suishijian/releases/tag/v2.3.0) 下载 **`Suishijian-2.3.0-setup.exe`**（GitHub 附件名用 ASCII；与本地归档的 `K:\岁时笺\02-发布与安装包\岁时笺-正式版2.3.exe` 是同一文件，SHA-256 相同）；校验值见本地 `SHA256SUMS-2.3.txt` 与 Release 附件 `SHA256SUMS-2.3.txt`。

- 安装包未签名：若 SmartScreen 或安全软件提示，请核对校验值后选择「更多信息 → 仍要运行」。
- 首次打开会先看到「说明」纸页并自动播放成片；关闭后是欢迎界面：以例卷开卷、新建空白册，或翻开已有的册。
- 新册默认保存在「文档 / 岁时笺数据 / 岁时笺.suishijian」；欢迎页与设置里都能另选位置，所有个人资料都在这一个文件里。
- 较旧版本（2.0 / 2.1 / 2.2.x）的安装包已随 2.3.0 结档清理；仍可从 GitHub Releases 的历史版本或你自己的备份取回。

## 从源码运行

需要 Windows、Node.js 与 npm（建议 Node.js 22 LTS 或更新；本项目在 Node 26.13 / npm 11.20 下验证）。PowerShell 若拦截 `npm.ps1`，请用 `npm.cmd`。

> 公开仓库不含成片 `media/combined-film.mp4`（约 20 MB）。从源码运行时程序照常可用，只是「说明」页的影片会显示“影片没有找到”。需要时请从 [Releases v2.0.0](https://github.com/lumierelight/suishijian/releases/tag/v2.0.0) 附件下载 `combined-film.mp4`，放到项目根目录的 `media/` 下；安装包已内置该成片。

```powershell
git clone https://github.com/lumierelight/suishijian.git
cd suishijian
npm.cmd install
npm.cmd run build
npm.cmd start
```

测试与打包：

```powershell
npm.cmd test            # 单元/数据测试（86 条）
npm.cmd run test:e2e    # 端到端验收（真实 Electron）
npm.cmd run dist        # 打安装包 → release\岁时笺-正式版2.3.exe
npm.cmd run pack        # 免安装目录 → release\win-unpacked\
```

首次打包需要联网下载 electron-builder 的 NSIS 等工具；测试全部使用临时数据，不会触碰正式册页。网页版的构建与部署见上一节。

## 项目结构

```text
src/main      主进程、SQLite 册页、提醒调度、偏好、IPC 与云同步引擎（src/main/sync/）
src/renderer  React 界面、组件、两套主题与样式（含账号与同步设置区、说明页）
src/shared    日期、农历、周年、提醒、世界观与德性词表、界面缩放等纯函数
tests/        单元 / 数据测试
scripts/      端到端脚本与工具（含双实例真云同步、跨端、外观回归、PWA 等）
web/          网页版 / PWA（复用桌面渲染层 + 浏览器版 window.suishi 适配器 + 云同步 + PWA 资源）
assets/       图标
artifacts/    README 示例截图
docs/         架构、数据格式与版本说明
```

`node_modules/`、`dist/`、`release/`、`web/node_modules/`、`web/dist/` 等依赖与构建产物不入库；`media/` 成片见上。

更细的架构见 [docs/architecture.md](docs/architecture.md)，数据格式与表结构见 [docs/data-format.md](docs/data-format.md)，2.3.0 版本记录见 [docs/RELEASE-2.3.md](docs/RELEASE-2.3.md)。

## 数据与隐私

- **本地优先**：不登录时不联网、没有遥测；农历、提醒、提示音、日记排版、图片压缩与主题场景都在本机完成，没有外链字体。登录并绑定同步后，才会把账号唯一的册页（含图片资源）经 HTTPS 同步到本程序的 WorkBuddy 云应用（行级安全按账号隔离）。
- **册页**：`.suishijian` 是一个 SQLite 文件，包含分组、人物、关系、纪念、待办、提醒投递记录、日记与图片。主题、语录收藏、提示音、悬浮窗位置、界面缩放等偏好存在本机 userData 里，不写进册页。
- **会话**：登录会话用 Electron `safeStorage` 加密后写在 `userData/sync/session.bin`；系统安全存储不可用或加密失败时只在本次运行的内存中保留，不写任何形式的令牌到磁盘；日志不打印册页内容与令牌。
- **备份**：设置 →「导出备份」导出整册 JSON；导入前先预览，正式写入前还会自动保全。
- **注意**：`.suishijian`、备份 JSON 与名单 CSV 含真实姓名、生日、日记与照片，请不要把它们提交到公开仓库或发给不可信的人。
- **不做的承诺**：没有密码锁或端到端加密；请依赖 Windows 账户与磁盘权限保护你的册页与备份。

## 许可

代码以 [MIT](LICENSE) 许可发布。示例册中的姓名、生日、事件与照片均为虚构或生成内容。

开发工具：DeepSeek Harness。联系邮箱：3139887055@qq.com。
