# 岁时笺 · 云同步网页端（2.3.0）

> 本目录是岁时笺仓库的网页版 / PWA 源码（`web/`），随 2.3.0 结档收入；桌面端在仓库根目录。公网地址：<https://suishijian-49635.app.workbuddy.host/?sharecode=HVUB5NUCAG>。

手机 / 平板 / 电脑浏览器上的岁时笺。**界面直接复用桌面 2.2 的 `src/renderer`（同一套 App、`styles.css`、`formal.css`）**，只在其下加了一层浏览器版 `window.suishi` 适配器与一个 2.1 纸感的登录门：听竹 / 爱琴海两套主题、题签、月历小表盘、今日详情、五行 / 四根圆牌、德性小印与桌面完全同源。旧的独立移动版界面（views / components / 旧 lib / 旧样式）已全部移除。

## 目录

```
index.html                  入口（引用 src/main.tsx）
src/main.tsx                引入桌面样式 + web.css → 挂 window.suishi → 渲染 WebRoot
src/shared/                 与桌面 src/shared 同源的纯逻辑（types / calendar / date / recurrence / care / personLife / reminders / themeWorld / uiScale / virtue / zodiac）
src/renderer/               桌面 2.1/2.2 渲染层原样副本（App.tsx、components、styles.css、formal.css、theme*.ts…）
src/main/data/              桌面纯数据校验（validation.ts / roster.ts / csv.ts）——网页与桌面用同一份校验规则
src/web/
  cloud.ts                  WorkBuddy 云 SDK 客户端（publicConfig 与桌面一致）
  idb.ts                    IndexedDB 键值缓存
  sanitize.ts               与桌面 vault.ts 逐字一致的日记净化
  webVault.ts               浏览器版册页数据层（对应桌面 Vault/SQLite 的全部读写语义）
  cloudDoc.ts               云端文档 ↔ 图片资源的拆分 / 组装（与桌面引擎同规则）
  webSync.ts                网页端同步（suishi_vaults 单行文档 + revision CAS + suishi_assets 图片行 + suishi_conflicts 冲突副本）
  webApp.ts                 SuishiApi 实现（window.suishi 浏览器版）
  WebRoot.tsx               登录门（邮箱验证码 / WorkBuddy / 微信 OAuth 回调）→ 桌面 App
  web.css                   仅网页独有的登录门样式 + 手机断点修补（不改桌面两份 CSS）
scripts/web-e2e.cjs         网页端验收（真实邮箱登录、主题、刷新保持、设置、手机 / 平板布局、跨设备同步）
scripts/web-mobile-ui.cjs   390×844 真实手势操作验收（主题、翻月选日、增改待办、写日省、人物册、设置）
```

## 装到主屏幕（PWA，像 App 一样全屏使用）

- `public/manifest.webmanifest`：`display: standalone`、`start_url: ./?sharecode=HVUB5NUCAG`（保留分享码，避免从主屏幕打开时被网关 403；换分享码或域名时改这里）、192/512 普通图标与 maskable 图标、主题色 `#fbf6ea`。`index.html` 另有 apple-touch-icon 与 iOS standalone 元信息。
- `public/sw.js`（缓存名 `suishijian-shell-v3`）：预缓存应用壳与图标；导航请求网络优先，断网或网关返回非 2xx 时回退缓存 `index.html`；`/assets/` 哈希产物缓存优先；`/src/`（开发模式）、图标与 manifest 网络优先回退缓存；`/.cloud/`、`/.well-known/` 一律直连不缓存。`src/web/pwa.ts` 在入口注册 Service Worker 并缓存当前页面 HTML。
- 页面内安装引导（`src/web/PwaInstall.tsx`）：浏览器模式在底部显示「安装到主屏幕，全屏使用」；Android / 桌面 Chrome 有 `beforeinstallprompt` 时直接触发系统安装，否则给出分步指引；iOS Safari 指引「分享 → 添加到主屏幕」；微信 / QQ 内置浏览器提示先「在浏览器中打开」；已是独立窗口（standalone）或弹窗打开时隐藏，点「暂不安装」后 7 天内不再打扰。
- 实测（`npm run e2e:pwa`，需先 `npm run build` 并 `npm start`）：Chrome `getInstallabilityErrors` 为空；Service Worker 接管并缓存应用壳；断网刷新仍能打开登录门；iOS / Android / 微信 / 独立模式指引与隐藏逻辑全部通过（截图 `artifacts/pwa-*.png`）。
- 说明：PWA 安装只在 HTTPS 或 localhost 生效；微信 / QQ 内置浏览器不能直接安装，需先切到系统浏览器；从主屏幕打开是与 App 类似的全屏独立窗口（同一套网页代码，由浏览器内核运行），不是原生安装包。

## 同步协议（与桌面 2.2 相同）

- **文档**：`suishi_vaults` 每账号一行（`owner_id = auth.uid()`），`data` 为 `suishijian-backup` v3 的 `data` 同构 JSON（`diaryImages` 只留元数据）；`revision` 由服务端递增，写入用 `update ... .eq('revision', base)` 做 CAS（0 行 = 冲突）。
- **图片**：`suishi_assets` 每张日记图片一行（`id` 为图片 uuid 主键，含 `data` / `thumb` base64）。先传图片再推文档；删图后同步会清理云端多余图片行；缺资源时明确报错不静默丢图。实测单行 JSONB 4 MB 写入约 17 秒、6 MB 约 26 秒，所以绝不把图片塞进册页文档。
- **冲突**：本机有未上传改动而云端版本已前进时，本机快照（不含图片二进制）写入 `suishi_conflicts`（`vault_id / local_revision / remote_revision / reason / data / created_at`），再采纳云端版本；设置页「账号与同步」里可恢复（合并回当前册并推回云端）或导出备份 JSON。
- **时机**：本地写入后约 1.2 秒防抖上传；启动、刷新、回到前台、恢复联网以及页面可见时每 6 秒（只查 `revision/schema_version` 元数据）核对云端；页面隐藏（切到别的 App / 锁屏）时暂停定时核对，回到前台立即核对；本地待上传改动仍会防抖推送；`schema_version > 3` 时不应用并提示升级。
- **本地缓存**：整册（含图片）存 IndexedDB（`suishijian-web` 库），刷新即时恢复；没有缓存时先拉云端，云端没有册页则把当前册建为第 1 版。
- **会话**：沿用 SDK 的浏览器会话存储（localStorage）；没有手写令牌入源码 / 日志。

## 移动端适配（web.css，只覆盖窄屏）

- `≤ 980px`：工作台改为自然高度纵向滚动、单列堆叠（题签栏隐藏，月历在上、此日详情在下），保留同一套组件 / 配色 / 字体 / 两套主题。
- `≤ 600px`：登录卡片与弹窗贴合窄屏，底部留安全区；全站无横向滚动（390×844、768×1024、1440×900 实测）。
- 桌面专属入口在网页端隐藏：小表盘、界面缩放、托盘 / 开机自启开关、说明影片、AI 交接、在文件夹中查看。`widget.openMain` 等降级为无副作用空操作；提醒调度仅桌面端有（网页端在打开页面时可见日程与纪念，不推送系统通知）。

## 能力边界

- 网页端登录后即自动同步当前账号的唯一册页（不需要绑定步骤）；`sync.bind()` 在网页端不存在对应流程。
- 日记照片：网页端复用桌面 DiaryBoard，可选图（浏览器画布压 WebP）、改题注、删除，与桌面互传。
- 关系编辑、备份 v3 导入 / 导出、花名册导入 / 模板下载、两套主题、德性小印均可用；备份导出为浏览器下载，备份导入为文件选择 + 预览确认。
- 实时协同编辑不做，同字段并发改走冲突副本。

## 云服务

- 应用：`wbapp_HF3O81iwKwc1zbAbAegjso`，域名 `https://suishijian-49635.app.workbuddy.host`（分享链接需带 `?sharecode=HVUB5NUCAG`；裸域名会被网关拒绝）。
- 表：`suishi_vaults`、`suishi_conflicts`（2.1 已有）与 2.2 新增 `suishi_assets`。三表均开启 RLS，策略 `FOR ALL TO authenticated USING/WITH CHECK (owner_id = auth.uid())`，授权仅 `authenticated`（SELECT/INSERT/UPDATE/DELETE）。
- 迁移 / 回滚：`suishi_assets` 只增不改；回滚旧网页版可忽略该表，`suishi_vaults.data` 字段结构未改（仅图片元数据外置，旧版仍能读取其他字段）。

## 开发与构建

```bash
npm install
npm run dev        # 本地开发（Vite，默认 5173）
npm run build      # tsc --noEmit && vite build → dist/
npm start          # 生产：node server.mjs 提供 dist/（读 PORT，默认 3000，绑定 0.0.0.0）
npm run preview    # 也可用 vite preview 预览 dist
```

> **发布（WorkBuddy 云 http-service 等）**：必须先 `npm run build`，再用 `npm start`（即 `node server.mjs`，PORT 由平台注入）运行；不要用 `npm run dev` 发布（Vite 开发服务器不是生产构建）。部署后查看首页源码应引用 `./assets/index-*.js` 与 `./assets/index-*.css`，不应出现 `/@vite/client` 或 `/src/main.tsx`。

验收脚本（需本机 Chrome，使用临时邮箱 `@mailto.plus` 接收真实验证码；不会读取任何真实用户数据）：

```bash
node scripts/web-e2e.cjs "https://suishijian-49635.app.workbuddy.host/?sharecode=HVUB5NUCAG"
node scripts/web-mobile-ui.cjs "http://localhost:5173/"
npm run e2e:pwa   # PWA：manifest/图标/SW/离线壳/安装引导（默认 http://localhost:3100/，可传 URL）
```

## 已知限制

- 微信 / WorkBuddy 第三方登录（OAuth 回调）只在已发布的 HTTPS 域名可用；在 localhost 请用邮箱验证码登录。
- 网页端没有桌面提醒系统的本地通知与提示音、没有桌面小表盘。
- 同一账号同一时间只有一册；云端 `isDemo` / 册页 `createdAt` 等本机元信息不跨端同步。
