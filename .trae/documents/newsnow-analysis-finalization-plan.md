# NewsNow 仓库分析 — 最终阶段计划

> **背景**：原 11 篇 + README 的分析任务，已完成 8 篇（00 / 01 / 02 / 03 / 04 / 05 / 06 / 08）。本计划聚焦剩余 3 篇正文 + 1 篇 README 索引页，旨在收尾交付。

---

## 一、Summary / 任务摘要

- **目标**：完成最后 4 篇文档，让仓库分析文档集闭环可交付
- **产出位置**：`/Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/`
- **待产出文件**：
  1. `09-key-flows.md` — 关键流程时序图集（综合）
  2. `07-build-and-deploy.md` — 构建与部署
  3. `10-extension-guide.md` — 扩展开发指南
  4. `README.md` — 索引页（最后写）
- **执行顺序**：09 → 07 → 10 → README
- **风格约束**：与已完成的 02-frontend.md / 03-backend.md 等保持一致 — 中文正文 + 英文技术名词、`file:///` 绝对路径链接、内嵌 Mermaid 图、表格 / 要点列表
- **信息源**：仓库已克隆到 `/Users/fh/Develop/trae/newsnow-1/`，所有源码可直接 Read

---

## 二、Current State Analysis / 当前状态

### 2.1 已完成文档（8 篇）

| 文件 | 内容摘要 |
|---|---|
| [00-overview.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/00-overview.md) | 项目总览 / 技术栈 / 启动 / 环境变量 / 目录树 |
| [01-architecture.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/01-architecture.md) | C4 L1/L2 / 模块依赖图 / 6 项关键设计决策 |
| [02-frontend.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/02-frontend.md) | 入口 / 路由 / Jotai / TanStack Query / Hooks / 组件树 / UnoCSS / PWA |
| [03-backend.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/03-backend.md) | Nitro / API 路由 / Middleware / db0 / getters glob |
| [04-data-sources.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/04-data-sources.md) | 三段式架构 / 四工厂 / 47 源分类矩阵 / 6 个典型源剖析 |
| [05-cache-and-state.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/05-cache-and-state.md) | interval/TTL/latest 三参数决策 / 双层缓存 / 失败回退 |
| [06-auth-and-sync.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/06-auth-and-sync.md) | GitHub OAuth / JWT / Middleware 三态 / useSync 双向同步 |
| [08-shared-types-and-metadata.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/08-shared-types-and-metadata.md) | SourceID 类型魔术 / 9 column / metadata 装配算法 |

### 2.2 已确认的关键源文件（本阶段会引用）

| 文件 | 用途 |
|---|---|
| [package.json](file:///Users/fh/Develop/trae/newsnow-1/package.json) | scripts / dependencies / pnpm.overrides / onlyBuiltDependencies |
| [vite.config.ts](file:///Users/fh/Develop/trae/newsnow-1/vite.config.ts) | 插件链顺序：TanStack Router → unimport → UnoCSS → react → pwa → nitro |
| [pwa.config.ts](file:///Users/fh/Develop/trae/newsnow-1/pwa.config.ts) | swx.js 命名 / navigateFallbackDenylist / devOptions |
| [nitro.config.ts](file:///Users/fh/Develop/trae/newsnow-1/nitro.config.ts) | 多 preset 切换矩阵 |
| [tools/rollup-glob.ts](file:///Users/fh/Develop/trae/newsnow-1/tools/rollup-glob.ts) | 自定义 Rollup 插件实现 `glob:` 导入前缀 |
| [scripts/source.ts](file:///Users/fh/Develop/trae/newsnow-1/scripts/source.ts) | presource：genSources + git log → sources.json / pinyin.json / updated-sources.ts |
| [scripts/favicon.ts](file:///Users/fh/Develop/trae/newsnow-1/scripts/favicon.ts) | presource：从 icons.folo.is 下载各源 favicon |
| [index.html](file:///Users/fh/Develop/trae/newsnow-1/index.html) | URL query → localStorage 的 token 注入脚本 |
| [src/main.tsx](file:///Users/fh/Develop/trae/newsnow-1/src/main.tsx) | 入口：QueryClient + Router + Provider |
| [src/routes/__root.tsx](file:///Users/fh/Develop/trae/newsnow-1/src/routes/__root.tsx) | 根布局：useOnReload / useSync / usePWA |
| [Dockerfile](file:///Users/fh/Develop/trae/newsnow-1/Dockerfile) | 两阶段构建 → `node output/server/index.mjs` |
| [docker-compose.yml](file:///Users/fh/Develop/trae/newsnow-1/docker-compose.yml) | 端口 4444 / .data volume / 环境变量 |
| [example.wrangler.toml](file:///Users/fh/Develop/trae/newsnow-1/example.wrangler.toml) | CF Pages + D1 binding=NEWSNOW_DB |
| [example.env.server](file:///Users/fh/Develop/trae/newsnow-1/example.env.server) | 5 个环境变量 |
| [CONTRIBUTING.md](file:///Users/fh/Develop/trae/newsnow-1/CONTRIBUTING.md) | 官方新增源 7 步法 |
| [shared/pre-sources.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/pre-sources.ts) | originSources / genSources / Time 常量 |
| [server/utils/source.ts](file:///Users/fh/Develop/trae/newsnow-1/server/utils/source.ts) | 四工厂 + proxySource |
| [server/sources/bilibili.ts](file:///Users/fh/Develop/trae/newsnow-1/server/sources/bilibili.ts) | 多子源示例（CONTRIBUTING 引用） |

---

## 三、Proposed Changes / 待产出文档规格

### 3.1 `09-key-flows.md` — 关键流程时序图集

**目的**：把分散在前 8 篇的关键流程集中为 8 张 sequenceDiagram，便于通读。每张图前后补一段 200 字以内的解读，标注 lifeline 含义与关键决策点。

**8 张时序图清单**：

| # | 流程 | Lifelines | 信息源（综合引用） |
|---|---|---|---|
| 1 | 应用冷启动流程 | Browser / index.html / SW / main.tsx / Atoms / Nitro API | 02 §1.2 + 06 §token 注入 + [index.html](file:///Users/fh/Develop/trae/newsnow-1/index.html) |
| 2 | Column 切换流程 | User / Router / currentColumnIDAtom / currentSourcesAtom / card.tsx / useQuery | 02 §路由 + 08 §metadata 装配 |
| 3 | 单源刷新流程 | card.tsx / useUpdateQuery / TanStack Query / api/s/index.ts / Cache / getter | 05 §3 + 03 §API |
| 4 | 批量 entire 查询流程 | useEntireQuery / api/s/entire.post.ts / Cache.getEntire / D1 | 05 §4 + 03 §API |
| 5 | 登录流程（OAuth → JWT → localStorage → sync） | Browser / GitHub / Nitro / DB / index.html / useLogin / useSync | 06 全文 + [index.html](file:///Users/fh/Develop/trae/newsnow-1/index.html) |
| 6 | 跨设备同步流程 | DeviceA / useSync.upload / Nitro / DB / DeviceB / useSync.download / primitiveMetadataAtom | 06 §sync + 08 §primitiveMetadataAtom |
| 7 | PWA Service Worker 注册与拦截 | Browser / main.tsx / vite-plugin-pwa / swx.js / Nitro | 02 §PWA + [pwa.config.ts](file:///Users/fh/Develop/trae/newsnow-1/pwa.config.ts) |
| 8 | presource 预构建流程 | pnpm presource / favicon.ts / source.ts / genSources / git log / sources.json | [scripts/source.ts](file:///Users/fh/Develop/trae/newsnow-1/scripts/source.ts) + [scripts/favicon.ts](file:///Users/fh/Develop/trae/newsnow-1/scripts/favicon.ts) |

**结构**：

```markdown
# 09 · 关键流程时序图集 / Key Flow Sequence Diagrams

> 把前 8 篇文档中分散的关键流程集中为 8 张 sequenceDiagram，便于通读与回顾。

## 1. 应用冷启动流程
（200 字解读）
```mermaid
sequenceDiagram
  ...
```

## 2. Column 切换流程
...
```

**注意事项**：
- 每张图前必须标注 lifeline 来源（指向具体文件）
- 关键决策点（如缓存命中分支、506/401 三态）在解读段落中明确指出
- 不重复 02-frontend.md 已有的"启动时序"细节，只做集中化与简化

---

### 3.2 `07-build-and-deploy.md` — 构建与部署

**核心内容清单**：

1. **package.json scripts 速查表**（dev / build / presource / start / preview / deploy / lint / typecheck / release / log / test）
2. **presource 预构建流程**：
   - [scripts/favicon.ts](file:///Users/fh/Develop/trae/newsnow-1/scripts/favicon.ts) — 从 `icons.folo.is` 下载 47 源 favicon → `public/icons/{id}.png`（已存在则跳过）
   - [scripts/source.ts](file:///Users/fh/Develop/trae/newsnow-1/scripts/source.ts) — `genSources()` + git log 探测 → 输出 `shared/sources.json` / `shared/pinyin.json` / `shared/updated-sources.ts`
   - git log 算法：`getVersionBaseRef()` 找上一个版本 tag → `git diff --name-only` 列出 `server/sources` 变更 → `git log -1 --format=%ct` 取时间戳
3. **Vite 插件链顺序与依赖**（基于 [vite.config.ts](file:///Users/fh/Develop/trae/newsnow-1/vite.config.ts)）：
   - TanStack Router Vite → unimport → UnoCSS → @vitejs/plugin-react-swc → vite-plugin-pwa → vite-plugin-with-nitro
   - 顺序原因：路由先于 unimport 生成 routeTree.gen，Nitro 必须最后嵌入
   - alias：`~` → src，`@shared` → shared
   - dotenv 预读 `.env.server`
4. **Nitro 多 preset 切换矩阵**（表格 + 决策 flowchart TD）：

   | Env | preset | DB connector | bindingName |
   |---|---|---|---|
   | (默认) | node-server | better-sqlite3 | — |
   | VERCEL | vercel-edge | 无（用户自配） | — |
   | CF_PAGES | cloudflare-pages | cloudflare-d1 | NEWSNOW_DB |
   | BUN | bun | bun:sqlite | — |

5. **`vite-plugin-with-nitro` + `nitro-go` 替换**：
   - `pnpm.resolutions.nitropack = npm:nitro-go@0.0.3`
   - `pnpm.overrides["vite-plugin-with-nitro>h3"] = npm:h3-nightly@...`
   - 原因：原 nitro 包对 CF Pages preset 支持不完善，作者用 fork 版
6. **`tools/rollup-glob.ts` 自定义 Rollup 插件**：
   - 实现 `glob:` 导入前缀解析
   - 用于 [server/getters.ts](file:///Users/fh/Develop/trae/newsnow-1/server/getters.ts) 的 `import * as x from "glob:./sources/{*.ts,**/index.ts}"`
   - 同时生成 [server/glob.d.ts](file:///Users/fh/Develop/trae/newsnow-1/server/glob.d.ts) 类型声明
7. **PWA 配置**（基于 [pwa.config.ts](file:///Users/fh/Develop/trae/newsnow-1/pwa.config.ts)）：
   - `filename: "swx.js"`（避开默认 sw.js 命名冲突）
   - `navigateFallbackDenylist: [/^\/api/]` — API 请求不经过 SW
   - `devOptions.enabled: process.env.SW_DEV === "true"` — dev 默认关闭
   - manifest：name / short_name / theme_color #F14D42 / 4 个 icon 入口
8. **Docker 部署**（基于 [Dockerfile](file:///Users/fh/Develop/trae/newsnow-1/Dockerfile) + [docker-compose.yml](file:///Users/fh/Develop/trae/newsnow-1/docker-compose.yml)）：
   - 两阶段构建：builder 阶段 `pnpm install + pnpm run build` → 运行阶段 `node output/server/index.mjs`
   - 端口 4444，挂载 `.data` volume 持久化 SQLite
   - 环境变量清单（同 [example.env.server](file:///Users/fh/Develop/trae/newsnow-1/example.env.server)）
9. **Cloudflare Pages 部署步骤**：
   - `pnpm deploy` → `cross-env CF_PAGES=1 npm run build && wrangler pages deploy`
   - `pnpm preview` → 本地预览（CF_PAGES=1 + wrangler pages dev）
   - D1 数据库创建：`wrangler d1 create newsnow-db` → 填入 [example.wrangler.toml](file:///Users/fh/Develop/trae/newsnow-1/example.wrangler.toml) 的 `database_id`
   - binding `NEWSNOW_DB` 必须与代码一致
10. **Vercel 部署注意事项**：preset=vercel-edge，无默认 DB 需用户自配（如 Turso / Supabase）
11. **Node 自托管**：`pnpm build && pnpm start` → `node --env-file .env.server dist/output/server/index.mjs`
12. **环境变量速查表**（5 项）：

    | 变量 | 用途 | 必填 |
    |---|---|---|
    | G_CLIENT_ID | GitHub OAuth client id | 启用登录时必填 |
    | G_CLIENT_SECRET | GitHub OAuth secret | 启用登录时必填 |
    | JWT_SECRET | HS256 签名密钥 | 启用登录时必填 |
    | INIT_TABLE | 启动时建表 | 首次部署 true |
    | ENABLE_CACHE | 启用后端缓存 | 推荐 true |
    | PRODUCTHUNT_API_TOKEN | Product Hunt API | 启用 producthunt 源时必填 |

13. **pnpm patch 与依赖治理**：
    - `patches/dayjs.patch` — dayjs 在 CF 环境的兼容补丁
    - `onlyBuiltDependencies` — 8 个原生包白名单（@napi-rs/pinyin / @parcel/watcher / @swc/core / esbuild / better-sqlite3 / sharp / simple-git-hooks / unrs-resolver / workerd）
    - `resolutions` 锁定版本（dayjs 1.11.13 / db0 ^0.3.4 / nitropack→nitro-go / react ^19 / vite ^7）
14. **simple-git-hooks + lint-staged**：pre-commit → `npx lint-staged` → `eslint --fix`
15. **tsconfig 矩阵**：tsconfig.json / tsconfig.app.json / tsconfig.node.json — 前后端分离编译

**Mermaid 图**：
- 构建流水线图（graph LR）：`pnpm build` → presource → Vite build（插件链） → Nitro build → dist/output/{public,server}
- 多 preset 切换决策图（flowchart TD）：检测 VERCEL / CF_PAGES / BUN env → 选 preset → 选 DB connector

---

### 3.3 `10-extension-guide.md` — 扩展开发指南

**核心内容清单**：

1. **新增数据源 6 步法**（基于 [CONTRIBUTING.md](file:///Users/fh/Develop/trae/newsnow-1/CONTRIBUTING.md) + 实际代码）：
   - **Step 1**：在 [shared/pre-sources.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/pre-sources.ts) 注册元信息
     - 单源形式：`{ name, color, home, column, type?, interval?, disable? }`
     - 多子源形式：`{ name, color, home, sub: { "sub-id": { title, column, type, ... } } }`
     - `redirect` 字段：旧 id 指向新 id（兼容历史）
   - **Step 2**：在 [server/sources/](file:///Users/fh/Develop/trae/newsnow-1/server/sources/) 创建文件
     - 单源：`server/sources/{id}.ts`
     - 多子源或带 utils：`server/sources/{id}/index.ts` + `utils.ts`
   - **Step 3**：选择合适的源工厂（决策树来自 04-data-sources.md §工厂决策树）
     - `defineSource(getter)` — 直接 HTTP API，返回 `NewsItem[]`
     - `defineSource(Record<id, getter>)` — 同一站点多子源
     - `defineRSSSource(url, option?)` — RSS XML
     - `defineRSSHubSource(route, ...)` — 走 RSSHub
     - `proxySource(proxyUrl, source)` — CF 环境代理 fallback
   - **Step 4**：实现 getter 返回 `NewsItem[]`（字段约定见 04 §NewsItem）
     - 必填：`id` / `title` / `url`
     - 可选：`pubDate` / `mobileUrl` / `extra.{hover,date,info,diff,icon}`
     - `extra.icon` 可为 string 或 `{ url, scale }`
   - **Step 5**：运行 `pnpm presource` 重新生成 [shared/sources.json](file:///Users/fh/Develop/trae/newsnow-1/shared/sources.json) / pinyin.json / updated-sources.ts
     - 必须运行否则前端看不到新源
   - **Step 6**：本地 `pnpm dev` 验证 → 提交 PR
     - 创建 feature branch：`git checkout -b feature-{source-name}`
     - 提交规范：`Add new source: {source-name}`

2. **NewsItem 字段约定速查表**（来自 [shared/types.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/types.ts)）：

   | 字段 | 类型 | 必填 | 用途 |
   |---|---|---|---|
   | id | string \| number | ✅ | 唯一标识 |
   | title | string | ✅ | 标题 |
   | url | string | ✅ | 详情链接 |
   | mobileUrl | string | — | 移动端链接 |
   | pubDate | number \| string | — | 发布时间（推荐 ms 时间戳） |
   | extra.hover | string | — | 悬停提示 |
   | extra.date | number \| string | — | 格式化日期 |
   | extra.info | false \| string | — | 附加信息（如热度数） |
   | extra.diff | number | — | 时间差 |
   | extra.icon | false \| string \| {url, scale} | — | 行首图标 |

3. **典型实现示例**（直接引用 CONTRIBUTING.md 的 bilibili-hot-video 示例 + 简化）：
   - 完整代码片段（来自 [CONTRIBUTING.md](file:///Users/fh/Develop/trae/newsnow-1/CONTRIBUTING.md) §3）
   - 关键点：`myFetch` 配置 / `formatNumber` 工具 / `defineSource` export 形式

4. **常见坑与对策**（表格）：

   | 坑 | 对策 |
   |---|---|
   | 反爬 UA 检测 | `myFetch` 默认 UA 已伪装，必要时覆盖 |
   | 中文编码（GBK） | 用 [iconv-lite](file:///Users/fh/Develop/trae/newsnow-1/server/utils/) 解码 |
   | CF 环境限制（如 Node API） | 在 [shared/pre-sources.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/pre-sources.ts) 加 `disable: "cf"` |
   | RSSHub 不稳定 | 配 `proxySource` fallback |
   | Cookie 失效 | 参考 [server/sources/weibo.ts](file:///Users/fh/Develop/trae/newsnow-1/server/sources/weibo.ts) 硬编码 Cookie |
   | 复杂 token 生成 | 参考 [server/sources/coolapk/utils.ts](file:///Users/fh/Develop/trae/newsnow-1/server/sources/coolapk/utils.ts) |
   | interval 过短被风控 | 至少 `Time.Default`（5min），实时类用 `Time.Realtime`（1min） |

5. **新增 column 的步骤**：
   - 在 [shared/metadata.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/metadata.ts) 的 `columns` 对象加新 key
   - 决定是 `fixedColumnIds`（focus/hottest/realtime/updated 之一）还是 `hiddenColumns`（默认）
   - 在 [shared/types.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/types.ts) 的 `ColumnID` 类型扩展
   - 给现有源打上 `column: "new-column"` 或新增源填该 column
   - 注意：metadata 装配的 `default` 分支按 `column === k` 过滤

6. **新增 API 端点的步骤**：
   - 在 [server/api/](file:///Users/fh/Develop/trae/newsnow-1/server/api/) 下创建文件（文件路径即路由路径）
   - 用 h3 的 `defineEventHandler` + `readBody` / `getQuery`
   - 若需鉴权：依赖 [server/middleware/auth.ts](file:///Users/fh/Develop/trae/newsnow-1/server/middleware/auth.ts) 已注入的 `event.context.user`
   - 返回值用 `defineEventHandler(() => ({ ... }))`，h3 自动序列化

7. **修改 PWA manifest 的注意点**：
   - 改 [pwa.config.ts](file:///Users/fh/Develop/trae/newsnow-1/pwa.config.ts) 而非生成的 manifest.webmanifest
   - `includeAssets` 必须包含 `icon.svg` + `apple-touch-icon.png`
   - icon 尺寸：192/512，maskable 需要 `purpose: "maskable"`
   - 改 `theme_color` 需同步 [index.html](file:///Users/fh/Develop/trae/newsnow-1/index.html) 的 `<meta name="theme-color">`

8. **添加新依赖前需更新的配置**：
   - 原生包（含 native binding）必须加入 `pnpm.onlyBuiltDependencies`
   - 若新依赖与 h3 / nitro / vite 版本冲突，用 `pnpm.overrides` 强制对齐
   - `pnpm.resolutions` 用于全局锁定（如 dayjs / db0）
   - 用 `pnpm patch` 修改第三方包源码后，会在 `patches/` 目录生成补丁，需提交

9. **测试**：`pnpm test`（vitest，[vitest.config.ts](file:///Users/fh/Develop/trae/newsnow-1/vitest.config.ts)）

10. **类型检查**：`pnpm typecheck`（前后端分离两个 tsconfig）

**Mermaid 图**：
- 新增数据源 6 步法流程图（graph TD）
- 源工厂决策树（引用 04-data-sources.md，可简化重画）

---

### 3.4 `README.md` — 索引页

**核心内容清单**：

1. **项目摘要**（≤200 字）：NewsNow 是什么 / 核心特性 / 技术栈亮点
2. **顶层系统总览图**（简化版，从 01-architecture.md 引用或重画）：
   - 一张 graph LR：Browser ↔ PWA SW ↔ Vite Frontend ↔ Nitro API ↔ DB（多 preset）
3. **文档导航表**（11 行 + README 自身）：

   | # | 文档 | 一句话摘要 |
   |---|---|---|
   | 00 | [overview](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/00-overview.md) | 项目总览 / 技术栈 / 启动 / 环境变量 |
   | 01 | [architecture](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/01-architecture.md) | C4 L1/L2 架构 / 模块依赖 / 关键设计决策 |
   | 02 | [frontend](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/02-frontend.md) | React 19 SPA / 路由 / 状态 / Hooks / 组件 / 样式 |
   | 03 | [backend](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/03-backend.md) | Nitro / API 路由 / Middleware / db0 / getters glob |
   | 04 | [data-sources](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/04-data-sources.md) | 47 源体系 / 四工厂 / 典型源剖析 |
   | 05 | [cache-and-state](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/05-cache-and-state.md) | 双时间缓存 / 双层缓存 / 失败回退 |
   | 06 | [auth-and-sync](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/06-auth-and-sync.md) | OAuth / JWT / 跨设备同步 / 冲突解决 |
   | 07 | [build-and-deploy](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/07-build-and-deploy.md) | 构建链 / 多 preset / Docker / CF Pages / Vercel |
   | 08 | [shared-types-and-metadata](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/08-shared-types-and-metadata.md) | SourceID 类型 / 9 column / metadata 装配 |
   | 09 | [key-flows](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/09-key-flows.md) | 8 张关键流程时序图集 |
   | 10 | [extension-guide](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/10-extension-guide.md) | 新增源 / column / API / 依赖扩展指南 |

4. **推荐阅读顺序**：
   - 新手：00 → 01 → 02/03 → 04 → 09（建立全貌）
   - 部署者：00 → 07 → 10
   - 二次开发者：00 → 01 → 04 → 08 → 10 → 09
   - 调试缓存：05 → 09
5. **总体结论**（≤200 字）：
   - 提炼 6 项架构亮点：
     1. 47 源自动 glob 装配（无需手写 import）
     2. 三参数缓存决策（interval/TTL/latest）
     3. 双层缓存（前端 TanStack Query + 后端 SQL）
     4. 多 preset 一码多端（CF/Vercel/Node/Bun/Docker）
     5. URL query 替代 Cookie 的 token 注入
     6. `SourceID` 条件类型魔术自动过滤 disable
   - 提炼 2 项可改进点：
     1. `vite-plugin-with-nitro` + `nitro-go` 替换包依赖作者 fork，长期维护风险
     2. `cacheSources` Map 与 TanStack Query 双层状态偶有不一致（已用 `refetchSources` Set 缓解）

---

## 四、Assumptions & Decisions / 假设与决策

| # | 决策 | 理由 |
|---|---|---|
| 1 | 顺序：09 → 07 → 10 → README | 09 综合时序需引用前 8 篇；07 在 10 之前因 10 需引用构建流程；README 最后写以汇总所有产出 |
| 2 | 所有 Mermaid 图内嵌 Markdown，不创建独立 `.mmd` 文件 | 单文件阅读更顺畅 |
| 3 | 风格统一对齐 02-frontend.md | 已完成 8 篇已形成稳定风格，保持一致 |
| 4 | 不修改任何源码 | 仅做分析产出 |
| 5 | 每篇完成后即时更新 TodoWrite | 进度可见 |
| 6 | 09 的 8 张时序图不重复 02 §1.2 已有的"启动时序"全量细节，而是集中化与简化 | 避免内容冗余 |
| 7 | 07 的 Nitro preset 矩阵表格直接引用 03-backend.md 已有内容但补充部署命令 | 避免重复，聚焦部署视角 |
| 8 | 10 的 6 步法以 CONTRIBUTING.md 为骨架，补充实际代码引用 | 兼顾官方文档与代码实证 |
| 9 | README 不重复各篇细节，只做导航 + 总体结论 | 索引页定位 |

---

## 五、Verification / 验证步骤

每篇文档完成后自检：

1. **完整性**：对照本文件第三节"核心内容清单"逐项打勾
2. **准确性**：所有代码引用必须来自实际文件，使用 `file:///` 链接格式
3. **Mermaid 可渲染**：语法正确（用 IDE 预览验证）
4. **交叉引用**：文档间链接互通（如 09 引用 05 的缓存决策、07 引用 03 的 API、10 引用 04 的工厂决策）
5. **最终交付**：
   - `README.md` 索引页可一键跳转所有 11 篇文档
   - 所有 Mermaid 图在 GitHub Markdown 渲染下可见
   - 给出 200 字以内的总体结论放在 README.md 底部

---

## 六、Execution Steps / 执行步骤

1. **创建 TodoWrite**：4 个 todo 项（09 / 07 / 10 / README）
2. **按顺序产出文档**（每篇完成后即时标记 todo 完成）：
   - 09-key-flows → 07-build-and-deploy → 10-extension-guide → README
3. **每篇产出前先 Read 关键源文件**（避免基于记忆撰写，确保引用准确）：
   - 写 09 前：重读 [src/main.tsx](file:///Users/fh/Develop/trae/newsnow-1/src/main.tsx) / [src/routes/__root.tsx](file:///Users/fh/Develop/trae/newsnow-1/src/routes/__root.tsx) / [index.html](file:///Users/fh/Develop/trae/newsnow-1/index.html) / [scripts/source.ts](file:///Users/fh/Develop/trae/newsnow-1/scripts/source.ts) / [pwa.config.ts](file:///Users/fh/Develop/trae/newsnow-1/pwa.config.ts) + 已有文档相关章节
   - 写 07 前：重读 [package.json](file:///Users/fh/Develop/trae/newsnow-1/package.json) / [vite.config.ts](file:///Users/fh/Develop/trae/newsnow-1/vite.config.ts) / [nitro.config.ts](file:///Users/fh/Develop/trae/newsnow-1/nitro.config.ts) / [Dockerfile](file:///Users/fh/Develop/trae/newsnow-1/Dockerfile) / [docker-compose.yml](file:///Users/fh/Develop/trae/newsnow-1/docker-compose.yml) / [example.wrangler.toml](file:///Users/fh/Develop/trae/newsnow-1/example.wrangler.toml) / [tools/rollup-glob.ts](file:///Users/fh/Develop/trae/newsnow-1/tools/rollup-glob.ts) / [scripts/favicon.ts](file:///Users/fh/Develop/trae/newsnow-1/scripts/favicon.ts)
   - 写 10 前：重读 [CONTRIBUTING.md](file:///Users/fh/Develop/trae/newsnow-1/CONTRIBUTING.md) / [shared/pre-sources.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/pre-sources.ts) / [server/utils/source.ts](file:///Users/fh/Develop/trae/newsnow-1/server/utils/source.ts) / [server/sources/bilibili.ts](file:///Users/fh/Develop/trae/newsnow-1/server/sources/bilibili.ts)
   - 写 README 前：LS `.trae/documents/newsnow-analysis/` 确认 11 篇文件齐备
4. **返回最终响应**：列出所有 11 篇产出文件路径 + 一段摘要 + 推荐阅读顺序
