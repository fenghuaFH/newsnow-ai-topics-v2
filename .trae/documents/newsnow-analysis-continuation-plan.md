# NewsNow 仓库分析续接计划

> **背景**：上一会话因上下文丢失中断。原计划文件 [newsnow-repo-analysis-plan.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-repo-analysis-plan.md) 已存在并已被用户批准。11 篇文档已完成 3 篇（00 / 01 / 02），剩余 8 篇正文 + 1 篇 README 索引待撰写。本文件作为续接计划，专注剩余工作。

---

## 一、Summary / 任务摘要

- **目标**：完成剩余 8 篇分析文档 + 1 篇 README 索引页，全部位于 [.trae/documents/newsnow-analysis/](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/)
- **源码**：已克隆到 `/Users/fh/Develop/trae/newsnow-1/`，47 个数据源 + 完整 server / shared / src 目录可用
- **产出形式**：本地 Markdown + 内嵌 Mermaid 图（不创建独立 `.mmd` 文件，统一内嵌以便阅读）
- **语言**：中文正文 + 英文技术名词（"中英混合"）
- **风格**：与已完成的 02-frontend.md 保持一致 — 使用 `file:///` 绝对路径链接源码、Mermaid 内嵌、表格化对照、要点列表

---

## 二、Current State Analysis / 当前状态

### 2.1 已完成产出（3 篇）

| 文件 | 内容 | 状态 |
|---|---|---|
| [00-overview.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/00-overview.md) | 项目总览 / 技术栈 mindmap / 启动命令 / 环境变量 / 目录树 | ✅ |
| [01-architecture.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/01-architecture.md) | C4 L1/L2 / 模块依赖图 / 6 项关键设计决策 | ✅ |
| [02-frontend.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/02-frontend.md) | 入口/路由/Jotai/TanStack Query/11 hooks/组件树/UnoCSS/unimport/PWA | ✅ |

### 2.2 待产出（8 篇正文 + 1 索引）

按原计划"先整体后局部，先核心后支撑"顺序：

| 序号 | 文件 | 优先级 |
|---|---|---|
| 1 | `03-backend.md` | High（核心） |
| 2 | `04-data-sources.md` | High（核心，篇幅最大） |
| 3 | `05-cache-and-state.md` | High（核心） |
| 4 | `06-auth-and-sync.md` | Medium |
| 5 | `08-shared-types-and-metadata.md` | Medium |
| 6 | `09-key-flows.md` | Medium（综合时序图集） |
| 7 | `07-build-and-deploy.md` | Medium |
| 8 | `10-extension-guide.md` | Low |
| 9 | `README.md`（索引页） | 最后 |

---

## 三、Proposed Changes / 每篇文档撰写规格

> 每篇文档需对照原计划第 3.2 节的"内容"清单逐项覆盖；自检包括完整性、源码引用 `file:///` 链接、Mermaid 语法、文档间交叉引用。

### 3.1 `03-backend.md` — 后端架构

**核心内容**：
- Nitro 在本项目中的角色（`vite-plugin-with-nitro` 嵌入 Vite，dev/prod 双模式）
- API 路由树与每个端点契约（含 method / path / 入参 / 返回 / 鉴权要求）：
  - `GET /api/latest` → 版本号
  - `GET /api/login` → 跳转 GitHub
  - `GET /api/enable-login` → 是否启用登录
  - `GET /api/oauth/github?code=` → OAuth 回调 + JWT 签发 + 302 回首页
  - `GET /api/s?id=&latest=` → 单源获取（含缓存判定）
  - `POST /api/s/entire` → 批量缓存查询
  - `GET /api/me` → 占位
  - `GET|POST /api/me/sync` → 用户元数据读写
- Middleware `auth.ts` 的 506（未配置）/ 401（无效 token）策略与 `event.context.user` 注入
- `useDatabase()` 与 db0 抽象、`waitUntil` 在 CF 的使用
- Server utils 速查表：[fetch.ts](file:///Users/fh/Develop/trae/newsnow-1/server/utils/fetch.ts) / [source.ts](file:///Users/fh/Develop/trae/newsnow-1/server/utils/source.ts) / [rss2json.ts](file:///Users/fh/Develop/trae/newsnow-1/server/utils/rss2json.ts) / [crypto.ts](file:///Users/fh/Develop/trae/newsnow-1/server/utils/crypto.ts) / [date.ts](file:///Users/fh/Develop/trae/newsnow-1/server/utils/date.ts) / [base64.ts](file:///Users/fh/Develop/trae/newsnow-1/server/utils/base64.ts) / [logger.ts](file:///Users/fh/Develop/trae/newsnow-1/server/utils/logger.ts)
- `getters.ts` glob 装配机制 + `glob.d.ts` 类型生成原理

**Mermaid 图**：
- API 路由树（graph LR）
- 请求生命周期（middleware → handler → response，sequenceDiagram）
- `getters` 装配流程（graph LR）

**信息源**：[server/api/**](file:///Users/fh/Develop/trae/newsnow-1/server/api/) / [server/middleware/auth.ts](file:///Users/fh/Develop/trae/newsnow-1/server/middleware/auth.ts) / [server/getters.ts](file:///Users/fh/Develop/trae/newsnow-1/server/getters.ts) / [server/utils/*](file:///Users/fh/Develop/trae/newsnow-1/server/utils/) / [server/types.ts](file:///Users/fh/Develop/trae/newsnow-1/server/types.ts) / [server/glob.d.ts](file:///Users/fh/Develop/trae/newsnow-1/server/glob.d.ts) / [nitro.config.ts](file:///Users/fh/Develop/trae/newsnow-1/nitro.config.ts)

---

### 3.2 `04-data-sources.md` — 数据源体系 ★（核心文档，篇幅最大）

**核心内容**：
- 三段式架构图解：
  1. [shared/pre-sources.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/pre-sources.ts) — 元信息（interval/color/column/type/sub/redirect/disable）
  2. [scripts/source.ts](file:///Users/fh/Develop/trae/newsnow-1/scripts/source.ts) — 生成 [shared/sources.json](file:///Users/fh/Develop/trae/newsnow-1/shared/sources.json) + pinyin.json + updated-sources.ts
  3. [server/sources/*.ts](file:///Users/fh/Develop/trae/newsnow-1/server/sources/) — 47 源实现 + [shared/sources.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/sources.ts)（前端读取）
- 四种源工厂 + 一种代理工厂的签名与适用场景：
  1. `defineSource(getter)` — 直接 HTTP API
  2. `defineSource(Record<id, getter>)` — 同一站点多子源
  3. `defineRSSSource(url, option?)` — RSS → JSON
  4. `defineRSSHubSource(route, options?, sourceOptions?)` — 走 RSSHub
  5. `proxySource(proxyUrl, source)` — CF 环境代理 fallback
- `myFetch` 配置详解（UA 伪装、10s 超时、3 次重试、responseType）
- `NewsItem` 字段约定 + `extra` 子字段（hover/date/info/diff/icon）含义
- `Time` 常量分级（Test/Realtime/Fast/Default/Common/Slow，对应 0/1/2/5/10/30 min）
- `disable: "cf"` 与 `redirect` 字段语义
- **47 源分类矩阵**（表格全覆盖，按抓取方式分 6 类）
- **6 个典型源深度剖析**（每个含：接口契约 / 字段映射 / 坑点 / 技巧）：
  - [bilibili.ts](file:///Users/fh/Develop/trae/newsnow-1/server/sources/bilibili.ts) — 多子源 + 数字格式化
  - [weibo.ts](file:///Users/fh/Develop/trae/newsnow-1/server/sources/weibo.ts) — 实时热搜 + Cookie 反爬
  - [zhihu.ts](file:///Users/fh/Develop/trae/newsnow-1/server/sources/zhihu.ts) — API + extra.icon 缩放
  - [solidot.ts](file:///Users/fh/Develop/trae/newsnow-1/server/sources/solidot.ts) 或 [sspai.ts](file:///Users/fh/Develop/trae/newsnow-1/server/sources/sspai.ts) — RSS 解析代表
  - [cls/index.ts](file:///Users/fh/Develop/trae/newsnow-1/server/sources/cls/index.ts) + [cls/utils.ts](file:///Users/fh/Develop/trae/newsnow-1/server/sources/cls/utils.ts) — 子目录封装代表（带 sign 哈希）
  - [coolapk/index.ts](file:///Users/fh/Develop/trae/newsnow-1/server/sources/coolapk/index.ts) + [coolapk/utils.ts](file:///Users/fh/Develop/trae/newsnow-1/server/sources/coolapk/utils.ts) — 复杂 token 生成代表

**Mermaid 图**：
- 源数据流图（pre-sources → scripts → sources.json → 双消费端）
- 四种源工厂决策树（flowchart TD）
- 47 源分类 mindmap
- bilibili 源调用时序图（sequenceDiagram）

**信息源**：[shared/pre-sources.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/pre-sources.ts) / [shared/sources.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/sources.ts) / [shared/sources.json](file:///Users/fh/Develop/trae/newsnow-1/shared/sources.json) / [scripts/source.ts](file:///Users/fh/Develop/trae/newsnow-1/scripts/source.ts) / [server/sources/*](file:///Users/fh/Develop/trae/newsnow-1/server/sources/) / [server/utils/source.ts](file:///Users/fh/Develop/trae/newsnow-1/server/utils/source.ts) / [server/utils/fetch.ts](file:///Users/fh/Develop/trae/newsnow-1/server/utils/fetch.ts) / [server/utils/rss2json.ts](file:///Users/fh/Develop/trae/newsnow-1/server/utils/rss2json.ts) / [server/sources/cls/**](file:///Users/fh/Develop/trae/newsnow-1/server/sources/cls/) / [server/sources/coolapk/**](file:///Users/fh/Develop/trae/newsnow-1/server/sources/coolapk/)

---

### 3.3 `05-cache-and-state.md` — 缓存策略与状态同步

**核心内容**：
- 双时间判定算法详解：
  - `interval`（源级，最低 2min，默认 10min）— 缓存新鲜度
  - `TTL`（全局 30min）— 缓存硬过期
  - `latest` query param — 强制刷新（仅登录用户）
- `Cache` 类四方法：`init / set / get / getEntire`，SQL Schema（`cache(id, data, updated)`）
- CF D1 vs SQLite 返回结构差异（`res.results ?? res`）
- `waitUntil` 在 CF Worker 异步写缓存
- 前端 `cacheSources` Map + TanStack Query `staleTime: 3min` 双层缓存
- `useRefetch` 的 `refetchSources` Set 语义
- 失败回退到旧缓存的容错路径

**Mermaid 图**：
- 缓存决策流程图（flowchart TD，含 6 个分支判定）
- 前后端双层缓存关系图（graph LR）

**信息源**：[server/api/s/index.ts](file:///Users/fh/Develop/trae/newsnow-1/server/api/s/index.ts) / [server/api/s/entire.post.ts](file:///Users/fh/Develop/trae/newsnow-1/server/api/s/entire.post.ts) / [server/database/cache.ts](file:///Users/fh/Develop/trae/newsnow-1/server/database/cache.ts) / [src/hooks/query.ts](file:///Users/fh/Develop/trae/newsnow-1/src/hooks/query.ts) / [src/hooks/useRefetch.ts](file:///Users/fh/Develop/trae/newsnow-1/src/hooks/useRefetch.ts) / [shared/consts.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/consts.ts)

---

### 3.4 `06-auth-and-sync.md` — 认证与跨设备同步

**核心内容**：
- GitHub OAuth 完整流程（`client_id` 无 scope，仅用于 id+name 头像）
- JWT 签发（`jose` + HS256 + 60d 过期）
- [index.html](file:///Users/fh/Develop/trae/newsnow-1/index.html) 内嵌脚本：URL query → localStorage 的 token 注入技巧（解决 CF 上 setCookie bug）
- Middleware 三态：未配置（506）/ 未登录（401）/ 已登录（注入 user）
- `useLogin` hook + `localStorage` 键约定（`jwt` / `user`）
- `useSync` 双向同步：
  - 挂载时 GET 下载 → `preprocessMetadata` 合并
  - `action === "manual"` 时 debounce 10s POST 上传
  - `updatedTime` 冲突解决（仅当 newer 才写入）
- `verifyPrimitiveMetadata` 防篡改校验
- `UserTable` SQL Schema 与 `addUser` 幂等逻辑

**Mermaid 图**：
- OAuth + JWT 时序图（sequenceDiagram，含前端 / GitHub / Nitro / DB 四条 lifeline）
- 同步冲突解决状态图（stateDiagram-v2）

**信息源**：[server/api/oauth/github.ts](file:///Users/fh/Develop/trae/newsnow-1/server/api/oauth/github.ts) / [server/api/login.ts](file:///Users/fh/Develop/trae/newsnow-1/server/api/login.ts) / [server/api/enable-login.ts](file:///Users/fh/Develop/trae/newsnow-1/server/api/enable-login.ts) / [server/middleware/auth.ts](file:///Users/fh/Develop/trae/newsnow-1/server/middleware/auth.ts) / [server/database/user.ts](file:///Users/fh/Develop/trae/newsnow-1/server/database/user.ts) / [src/hooks/useLogin.ts](file:///Users/fh/Develop/trae/newsnow-1/src/hooks/useLogin.ts) / [src/hooks/useSync.ts](file:///Users/fh/Develop/trae/newsnow-1/src/hooks/useSync.ts) / [src/atoms/primitiveMetadataAtom.ts](file:///Users/fh/Develop/trae/newsnow-1/src/atoms/primitiveMetadataAtom.ts) / [shared/verify.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/verify.ts) / [index.html](file:///Users/fh/Develop/trae/newsnow-1/index.html)

---

### 3.5 `08-shared-types-and-metadata.md` — 共享类型与元数据系统

**核心内容**：
- 类型层级推导链：
  - `originSources`（pre-sources.ts）→ `MainSourceID`
  - `SourceID` 类型魔术（自动展开 `bilibili-hot-search` 形式 + 过滤 `disable`）
  - `AllSourceID` vs `SourceID` 的区别
- 9 个 column 分类（china/world/tech/finance/sports/focus/realtime/hottest/updated）
- `fixedColumnIds` vs `hiddenColumns`
- `metadata` 装配算法（4 个分支：focus/hottest/realtime/updated + default）
- `pinyin.json` 在源排序中的角色
- `updated-sources.ts` 的"更新列"特殊逻辑
- `typeSafeObjectEntries` / `typeSafeObjectFromEntries` 类型工具

**Mermaid 图**：
- 类型推导链（graph LR）
- column 与 source 的多对多关系图（graph LR）

**信息源**：[shared/types.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/types.ts) / [shared/pre-sources.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/pre-sources.ts) / [shared/metadata.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/metadata.ts) / [shared/consts.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/consts.ts) / [shared/type.util.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/type.util.ts) / [shared/updated-sources.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/updated-sources.ts) / [shared/verify.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/verify.ts) / [shared/pinyin.json](file:///Users/fh/Develop/trae/newsnow-1/shared/pinyin.json)

---

### 3.6 `09-key-flows.md` — 关键流程时序图集

**核心内容**：把分散在各文档的关键流程集中呈现，便于通读：

1. 应用冷启动流程（加载 main.tsx → 读 localStorage → 初始化 atoms → 首次 query）
2. 用户点击 column 切换流程
3. 单源刷新流程（含缓存判定 + 失败回退）
4. 批量 entire 查询流程
5. 登录流程（OAuth → JWT → 写 localStorage → 同步）
6. 跨设备同步流程（设备 A 修改 → 上传 → 设备 B 拉取 → 合并）
7. PWA Service Worker 注册与拦截
8. presource 预构建流程

**Mermaid 图**：8 张 sequenceDiagram

**信息源**：综合前述所有文档

---

### 3.7 `07-build-and-deploy.md` — 构建与部署

**核心内容**：
- Vite 插件链顺序与依赖（TanStack Router → unimport → UnoCSS → React SWC → PWA → Nitro）
- `presource` 预构建脚本：[scripts/favicon.ts](file:///Users/fh/Develop/trae/newsnow-1/scripts/favicon.ts) + [scripts/source.ts](file:///Users/fh/Develop/trae/newsnow-1/scripts/source.ts)
- Nitro 多 preset 切换矩阵：

  | Env | preset | DB connector |
  |---|---|---|
  | (默认) | node-server | better-sqlite3 |
  | VERCEL | vercel-edge | 无（用户自配） |
  | CF_PAGES | cloudflare-pages | cloudflare-d1 (bindingName=NEWSNOW_DB) |
  | BUN | bun | bun-sqlite |

- `vite-plugin-with-nitro` + `nitro-go` 替换包（pnpm overrides）
- [tools/rollup-glob.ts](file:///Users/fh/Develop/trae/newsnow-1/tools/rollup-glob.ts) 自定义 Rollup 插件实现 `glob:` 导入前缀
- PWA 配置：`swx.js` 命名 / `navigateFallbackDenylist` / dev 开关
- Docker 部署（[Dockerfile](file:///Users/fh/Develop/trae/newsnow-1/Dockerfile) + [docker-compose.yml](file:///Users/fh/Develop/trae/newsnow-1/docker-compose.yml) + [docker-compose.local.yml](file:///Users/fh/Develop/trae/newsnow-1/docker-compose.local.yml)）
- Cloudflare Pages 部署步骤（含 D1 创建、[example.wrangler.toml](file:///Users/fh/Develop/trae/newsnow-1/example.wrangler.toml) 配置）
- Vercel 部署注意事项（无默认 DB）
- 环境变量速查（`G_CLIENT_ID` / `G_CLIENT_SECRET` / `JWT_SECRET` / `INIT_TABLE` / `ENABLE_CACHE`，源：[example.env.server](file:///Users/fh/Develop/trae/newsnow-1/example.env.server)）
- pnpm patch（[patches/dayjs.patch](file:///Users/fh/Develop/trae/newsnow-1/patches/dayjs.patch)）与 `onlyBuiltDependencies` 列表
- `simple-git-hooks` + `lint-staged` pre-commit

**Mermaid 图**：
- 构建流水线图（graph LR）
- 多 preset 切换决策图（flowchart TD）

**信息源**：[package.json](file:///Users/fh/Develop/trae/newsnow-1/package.json) / [vite.config.ts](file:///Users/fh/Develop/trae/newsnow-1/vite.config.ts) / [nitro.config.ts](file:///Users/fh/Develop/trae/newsnow-1/nitro.config.ts) / [pwa.config.ts](file:///Users/fh/Develop/trae/newsnow-1/pwa.config.ts) / [tools/rollup-glob.ts](file:///Users/fh/Develop/trae/newsnow-1/tools/rollup-glob.ts) / [scripts/*](file:///Users/fh/Develop/trae/newsnow-1/scripts/) / [Dockerfile](file:///Users/fh/Develop/trae/newsnow-1/Dockerfile) / [docker-compose*.yml](file:///Users/fh/Develop/trae/newsnow-1/) / [example.env.server](file:///Users/fh/Develop/trae/newsnow-1/example.env.server) / [example.wrangler.toml](file:///Users/fh/Develop/trae/newsnow-1/example.wrangler.toml) / [eslint.config.mjs](file:///Users/fh/Develop/trae/newsnow-1/eslint.config.mjs) / [tsconfig*.json](file:///Users/fh/Develop/trae/newsnow-1/) / [vitest.config.ts](file:///Users/fh/Develop/trae/newsnow-1/vitest.config.ts) / [.github/workflows/*](file:///Users/fh/Develop/trae/newsnow-1/.github/workflows/)

---

### 3.8 `10-extension-guide.md` — 扩展开发指南

**核心内容**：
- 新增数据源的 6 步法（基于 [CONTRIBUTING.md](file:///Users/fh/Develop/trae/newsnow-1/CONTRIBUTING.md) + 实际代码）：
  1. 在 [shared/pre-sources.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/pre-sources.ts) 注册元信息
  2. 在 [server/sources/](file:///Users/fh/Develop/trae/newsnow-1/server/sources/) 创建文件
  3. 选择合适的源工厂
  4. 实现 getter 返回 `NewsItem[]`
  5. 运行 `pnpm presource` 重新生成 [shared/sources.json](file:///Users/fh/Develop/trae/newsnow-1/shared/sources.json)
  6. 本地 `pnpm dev` 验证
- 常见坑：UA 伪装 / 编码（iconv-lite）/ CF 环境限制 / `disable: "cf"` / 反爬
- 新增 column 的步骤
- 新增 API 端点的步骤
- 修改 PWA manifest 的注意点
- 添加新依赖前需更新的 `onlyBuiltDependencies` / `resolutions` / `overrides`

**信息源**：[CONTRIBUTING.md](file:///Users/fh/Develop/trae/newsnow-1/CONTRIBUTING.md) / [shared/pre-sources.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/pre-sources.ts) / [server/sources/bilibili.ts](file:///Users/fh/Develop/trae/newsnow-1/server/sources/bilibili.ts) / [package.json](file:///Users/fh/Develop/trae/newsnow-1/package.json)

---

### 3.9 `README.md` — 索引页

**核心内容**：
- 项目一段摘要（200 字以内）
- 一张顶层系统总览图（从 01-architecture.md 引用或重新绘制简化版）
- 所有文档的导航表（含一句话摘要 + 链接）
- 推荐阅读顺序：00 → 01 → 02/03 并行 → 04 → 05/06 → 08 → 09 → 07 → 10
- 总体结论（200 字以内，提炼关键架构亮点）

---

## 四、Assumptions & Decisions / 假设与决策

| # | 决策 | 理由 |
|---|---|---|
| 1 | 直接续接原计划，不重新探索代码 | 仓库已克隆且 3 篇文档已完成，原计划规格仍准确 |
| 2 | 顺序：03 → 04 → 05 → 06 → 08 → 09 → 07 → 10 → README | 先核心后支撑；04 篇幅最大需先做；07 在 09 之前因 09 综合时序需要引用 07 的构建流程 |
| 3 | 所有 Mermaid 图内嵌 Markdown，不创建独立 `.mmd` 文件 | 单文件阅读更顺畅，避免文件碎片 |
| 4 | 每篇文档保持与 02-frontend.md 一致的风格：`file:///` 链接 / 表格 / 要点列表 / Mermaid 代码块 | 视觉与体例统一 |
| 5 | 不修改任何源码 | 仅做分析产出 |
| 6 | 写完每篇立即标记 todo 完成 | 进度可见 |

---

## 五、Verification / 验证步骤

每篇文档完成后自检：

1. **完整性**：对照本文件第三节"核心内容"清单逐项打勾
2. **准确性**：所有代码引用必须来自实际文件，使用 `file:///` 链接格式
3. **图可渲染**：Mermaid 语法正确（用 IDE 预览验证）
4. **交叉引用**：文档间链接互通（如 04 引用 08 的类型定义、05 引用 03 的 API）
5. **最终交付**：
   - `README.md` 索引页可一键跳转所有 11 篇文档
   - 所有 Mermaid 图在 GitHub Markdown 渲染下可见
   - 给出一段 200 字以内的总体结论放在 `README.md` 顶部

---

## 六、Execution Steps / 执行步骤

1. **创建 TodoList**：把剩余 9 篇文档作为 9 个 todo 项
2. **按顺序产出文档**（每篇完成后即时标记 todo 完成）：
   - 03-backend → 04-data-sources → 05-cache-and-state → 06-auth-and-sync → 08-shared-types-and-metadata → 09-key-flows → 07-build-and-deploy → 10-extension-guide → README
3. **每篇产出前先 Read 关键源文件**（避免基于记忆撰写，确保引用准确）
4. **最后写 README.md 索引**：汇总导航 + 总体结论
5. **返回最终响应**：列出所有 11 篇产出文件路径 + 一段摘要
