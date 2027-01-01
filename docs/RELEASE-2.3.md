# 岁时笺 2.3.0 版本说明（2027-01-01）

2.3.0 是岁时笺的结档版本：收拢 2.1 → 2.2.1 的全部功能与修复，更新说明文档与仓库结构；对桌面端没有其它新增功能。

## 交付物

- Windows 安装包：本地归档 `K:\岁时笺\02-发布与安装包\岁时笺-正式版2.3.exe`；GitHub Release v2.3.0 附件名为 `Suishijian-2.3.0-setup.exe`（同一文件，SHA-256 相同），未签名；SHA-256 见 `SHA256SUMS-2.3.txt`。
- 桌面源码：仓库根（Electron 45.8.3 + React 19 + TypeScript + Vite 8；`node:sqlite`）。
- 网页端 / PWA 源码：`web/`（独立 `package.json`；复用桌面 `src/renderer` 与 `src/shared`，加浏览器版 `window.suishi` 适配器与云同步）。

## 2.1 → 2.2.1 内容汇总

### 2.1
- 自动 / 手动界面缩放（`src/shared/uiScale.ts`、`settings.uiZoom = 'auto' | 0.75–1.5`；设置 → 外观与气质 → 界面缩放；短视口可滚动）。
- 人物册分组拖拽排序（`vault.reorderGroups`、`group:reorder`）。
- 灵魂三分署名改柏拉图；爱琴海四根圆牌穿模修复；纪念弹窗紧凑化；九条元素释义重写。

### 2.2 账号与自动同步
- 桌面端：`src/main/sync/{cloudConfig,cloudClient,store,engine}.ts`、`src/renderer/components/SyncSettingsSection.tsx`、`SuishiApi.sync`。
- 功能：邮箱验证码登录（免密码、首次自动注册）；绑定同步册（上传 / 拉取 / 合并）；约 1.2 秒防抖上传；`revision` 乐观锁；冲突副本 `suishi_conflicts` 可恢复 / 导出；图片外置 `suishi_assets`；离线补传；会话用 Electron `safeStorage` 加密。
- 云端：WorkBuddy 云应用 `wbapp_HF3O81iwKwc1zbAbAegjso`，域 `https://suishijian-49635.app.workbuddy.host`；表 `suishi_vaults`、`suishi_conflicts`、`suishi_assets`（RLS：`owner_id = auth.uid()`，仅 `authenticated`）。

### 2.2.1 修复与网页版 PWA
- 会话存储：`safeStorage` 不可用或加密失败时只在内存保留，不再回退 base64 落盘；旧 `b64:` 条目读取时清除。
- 轮询：桌面前台 6 秒 / 失焦 30 秒、回到前台立即核对；网页隐藏时暂停定时核对；本地改动约 1.2 秒防抖推送。
- 网页版 PWA：manifest（`standalone`、`start_url` 含 `?sharecode=HVUB5NUCAG`、192/512 普通与 maskable 图标、apple-touch 图标）；Service Worker（缓存 `suishijian-shell-v3`，预缓存并解析页面 HTML 缓存 JS/CSS/manifest/图标，离线可打开应用壳）；页面底部「安装到主屏幕，全屏使用」及 iOS / Android / 微信 / 电脑指引；原生安装提示取消 / 不返回时 1.8 秒内回退到分步指引。
- 分享码网关：`index.html` 的 manifest / 图标链接、manifest 的 icons、SW 注册 URL 统一带 `?sharecode=HVUB5NUCAG`，使浏览器原生抓取（不带 cookie）也能 200。
- 生产部署：`web/` 的 `npm start` 改为 `node server.mjs`（读取 `PORT`、静态提供 `dist/`，未知静态资源 404），`npm run dev` 仅供本地开发。

## 数据格式

- 册页：`.suishijian`（SQLite），`PRAGMA user_version = 10`，11 张表。
- 备份：`suishijian-backup`、`formatVersion: 3`（整册 JSON，含日记图片）。
- 云快照与备份 `data` 同构（日记图片外置到 `suishi_assets`）。

## 验证记录（2027-01-01）

- 桌面单测 `npm test`：86 / 86 通过（原 74 条 + 同步 10 条 + 网页一致性 1 条 + 失焦轮询 1 条）。
- 桌面构建、`npm run dist` 生成 2.3.0 安装包并冒烟。
- 公网网页端（2.2.1 构建 `index-ogkwFU99.js`）：`pwa-e2e` 7 组、`web-e2e` 9 步、`web-mobile-ui` 10 步全部通过（含安装引导回退与断网壳）。
