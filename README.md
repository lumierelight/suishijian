# 岁时笺

一册离线、可独立运行的时间之书：农历月历、人物关系、纪念与待办，再加一本带日期的日记手帖。

两套可随时切换的主题：**听竹**（古纸、竹影、四季山水与五行五常的中式案头）与**爱琴海**（银蓝大理石、卫城遗光、四时神轮与四根四德的古典世界）。

![岁时笺 · 听竹](artifacts/formal-chinese.png)

![岁时笺 · 爱琴海](artifacts/formal-greek.png)

## 它是什么

《岁时笺》是一个 Windows 桌面程序（当前版本 2.0.0，Electron + React + TypeScript）。

- **完全离线**：不需要账号、联网或 API Key，没有遥测与云同步。
- **册页归你**：所有个人资料都保存在你自己的一个 `.suishijian` 文件（SQLite）里。
- **两套主题**：换的不只是颜色——时令、日印、语录和用词都会跟着换一套。
- **开卷方式**：以虚构的示例册开卷、新建空白册，或翻开已有的册。

## 功能

- **月历**：公历、农历、干支生肖、二十四节气与常见节日；点开任意一天，看当天的纪念、待办和日记。
- **纪念与待办**：生日、纪念日与要做的事；可设精确提醒、提前量与提示音，也可给它们设「特别关心」的名称与图标。
- **人物与关系**：分组、近况、小传、生卒年月日与可选时刻；人物页聚拢与 TA 有关的纪念、待办与关系。
- **日记手帖**：独立全屏页面，富文本与多张照片，按日期收在册里。
- **桌面小表盘**：常驻桌面的悬浮小月历——今天是什么日子、有什么要事，抬眼可见。
- **主题**：听竹按立春／立夏／立秋／立冬换季；爱琴海按春分／夏至／秋分／冬至换季，设置页另有黄道十二宫星盘。
- **说明**（设置 →「翻开『说明』」）：一页单独的纸，内嵌成片与程序介绍；新用户首次使用时自动弹出并自动播放一次。
- **AI 交接**（设置）：一键生成或导出给另一个 AI（或未来的自己）的交接说明（Markdown），默认不含册页路径与任何个人内容。
- **德性小印**（可选、很私人）：可给纪念、待办与日记段落贴一枚两级「德性 · 元素 · 情境词」小印；两套主题的类别、元素与词一一对位，自写词原样保留。它只是标签：不测运、不算命，不用它也照样好用。

![「说明」纸页](artifacts/intro-sheet.png)

## 安装

前往 [GitHub Releases](https://github.com/lumierelight/suishijian/releases) 下载 **`Suishijian-2.0.0-setup.exe`** 并运行（Windows 10/11 x64）。

- 安装包未签名：若 SmartScreen 或安全软件提示，请核对校验值后选择「更多信息 → 仍要运行」。
- 校验值见 Release 页与 `SHA256SUMS.txt`。
- 首次打开会先看到「说明」纸页并自动播放成片；关闭后是欢迎界面：以例卷开卷、新建空白册，或翻开已有的册。
- 新册默认保存在「文档 / 岁时笺数据 / 岁时笺.suishijian」；欢迎页与设置里都能另选位置，所有个人资料都在这一个文件里。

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
npm.cmd test            # 单元/数据测试
npm.cmd run test:e2e    # 端到端验收（真实 Electron）
npm.cmd run dist        # 打安装包 → release\
npm.cmd run pack        # 免安装目录 → release\win-unpacked\
```

首次打包需要联网下载 electron-builder 的 NSIS 等工具；测试全部使用临时数据，不会触碰正式册页。

## 项目结构

```text
src/main      主进程、SQLite 册页、提醒调度、偏好与 IPC
src/renderer  React 界面、组件、两套主题与样式
src/shared    日期、农历、周年、提醒、世界观与德性词表等纯函数
tests/        测试
scripts/      端到端脚本与工具
assets/       图标
artifacts/    README 示例截图
docs/         架构与数据格式
```

`node_modules/`、`release/` 等依赖与构建产物不入库；`media/` 成片见上。

更细的架构见 [docs/architecture.md](docs/architecture.md)，数据格式与表结构见 [docs/data-format.md](docs/data-format.md)。

## 数据与隐私

- **离线优先**：没有账号、遥测、云同步、外链字体或网络请求；农历、提醒、提示音、日记排版、图片压缩与主题场景都在本机完成。
- **册页**：`.suishijian` 是一个 SQLite 文件，包含分组、人物、关系、纪念、待办、提醒投递记录、日记与图片。主题、语录收藏、提示音、悬浮窗位置等偏好存在本机 userData 里，不写进册页。
- **备份**：设置 →「导出备份」导出整册 JSON；导入前先预览，正式写入前还会自动保全。
- **注意**：`.suishijian`、备份 JSON 与名单 CSV 含真实姓名、生日、日记与照片，请不要把它们提交到公开仓库或发给不可信的人。
- **不做的承诺**：没有密码锁或端到端加密；请依赖 Windows 账户与磁盘权限保护你的册页与备份。

## 许可

代码以 [MIT](LICENSE) 许可发布。示例册中的姓名、生日、事件与照片均为虚构或生成内容。

开发工具：DeepSeek Harness。联系邮箱：3139887055@qq.com。
