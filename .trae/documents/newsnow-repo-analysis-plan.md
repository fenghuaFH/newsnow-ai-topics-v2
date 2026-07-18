# NewsNow 仓库深度分析计划

> 目标：对 `https://github.com/ourongxing/newsnow` 仓库进行彻底的源码级分析，输出一套结构化、带 Mermaid 架构图的中文（技术名词保留英文）文档，便于快速理解每一处实现细节。

---

## 一、Summary / 任务摘要

- **仓库**：[ourongxing/newsnow](https://github.com/ourongxing/newsnow)（v0.0.41，MIT，~21k★，TypeScript 99%）
- **定位**：Elegant reading of real-time and hottest news — 一个聚合 47+ 中文/国际新闻热榜的实时阅读 PWA
- **技术栈核心**：React 19 + TanStack Router/Query + Jotai + UnoCSS + Vite 7 + Nitro（多 preset）+ db0（多 DB 抽象）+ GitHub OAuth/JWT + PWA + Mermaid 图
- **本地状态**：`/Users/fh/Develop/trae/newsnow-1` 当前为空目录，需先 `gh repo clone` 拉取代码再分析
- **产出形式**：本地 Markdown + Mermaid 图，全部位于 `.trae/documents/newsnow-analysis/` 目录下
- **分析深度**：每个模块讲清楚 "what / why / how"，数据源按"抓取方式分类 + 典型示例详解 + 其余表格汇总"处理

---

## 二、Current State Analysis / 当前状态分析（Phase 1 探索结论）

### 2.1 仓库顶层结构

```
newsnow/
├── src/                  # React 19 前端 SPA
│   ├── components/       # column / common / header / footer / navbar
│   ├── hooks/            # 11 个自定义 hook（query/useSync/useRefetch/usePWA 等）
│   ├── atoms/            # Jotai 状态（primitiveMetadataAtom 等）
│   ├── routes/           # TanStack Router 文件路由：__root / index / c.$column
│   ├── styles/  utils/   # 样式与工具
│   └── main.tsx          # 入口（RouterProvider + QueryClientProvider）
├── server/               # Nitro 后端
│   ├── api/              # latest / login / enable-login / oauth/github / s/ / me/
│   ├── database/         # cache.ts / user.ts（基于 db0）
│   ├── middleware/       # auth.ts（JWT 校验）
│   ├── sources/          # 47 个数据源文件 + cls/ coolapk/ 子目录
│   ├── utils/            # fetch / source / rss2json / crypto / date / base64 / logger
│   ├── getters.ts        # 通过 glob 自动装配所有源
│   └── glob.d.ts         # glob import 类型声明
├── shared/               # 前后端共享
│   ├── types.ts          # Source / NewsItem / Column / Metadata 类型
│   ├── pre-sources.ts    # 源定义元信息（interval/color/column/type/sub）
│   ├── sources.json      # 由 scripts/source.ts 生成的最终源配置
│   ├── sources.ts        # 读取 sources.json 并导出
│   ├── metadata.ts       # 9 个 column 定义 + metadata 装配
│   ├── consts.ts         # TTL=30min / Interval=10min / Version
│   ├── updated-sources.ts/ pinyin.json/ verify.ts/ type.util.ts/ utils.ts
├── tools/rollup-glob.ts  # 自定义 Rollup 插件（实现 glob: 前缀导入）
├── scripts/              # favicon.ts / source.ts（presource 预生成脚本）
├── patches/dayjs.patch   # pnpm patch
├── test/common.test.ts   # 单测
├── public/  screenshots/ .github/  .vscode/
├── nitro.config.ts       # 多 preset（node/vercel/cf-pages/bun）+ 多 DB connector
├── vite.config.ts        # Vite 插件链：TanStack Router / unimport / UnoCSS / React SWC / PWA / Nitro
├── uno.config.ts         # presetWind3 + presetIcons + 自定义 sprinkle-* 规则 + safelist（动态颜色）
├── pwa.config.ts         # Workbox + Manifest
├── docker-compose.yml    # 容器化部署
└── package.json          # pnpm 10.30 + 30+ 依赖
```

### 2.2 已确认的关键架构事实

| 维度 | 事实 |
|---|---|
| 路由 | 文件式路由（`__root.tsx` / `index.tsx` / `c.$column.tsx`）由 `@tanstack/router-plugin` 自动生成 `routeTree.gen.ts` |
| 状态 | Jotai 双层 atom：`primitiveMetadataAtom`（持久化到 localStorage）派生 `focusSourcesAtom` / `currentSourcesAtom` |
| 自动导入 | `unimport` 同时配置前后端：FE 导入 `src/{hooks,utils,atoms}` + `shared/*`；BE 导入 `server/utils` + `shared/*` |
| 源装载 | `server/getters.ts` 用 `glob:./sources/{*.ts,**/index.ts}` 自动收集 47 源 |
| 源工厂 | `defineSource` / `defineRSSSource` / `defineRSSHubSource` / `proxySource` 四种模式 |
| 缓存 | SQLite 表 `cache(id, data, updated)`；双重时间判定：`interval`（源级，默认 10min）+ `TTL`（全局，30min） |
| 鉴权 | GitHub OAuth → `jose` 签发 60 天 JWT → 前端 localStorage → `Authorization: Bearer` 头 |
| 同步 | `useSync` hook：挂载时 GET /me/sync 下载；`action === "manual"` 时 debounce 10s 上传 |
| 多平台 | `nitro.config.ts` 按 `VERCEL` / `CF_PAGES` / `BUN` 环境变量切换 preset 与 DB connector |
| PWA | `vite-plugin-pwa` 生成 `swx.js`，`navigateFallbackDenylist: [/^\/api/]` |
| 颜色系统 | UnoCSS safelist 由 `sources` 的 color 字段动态生成 `bg-/color-/border-/sprinkle-/shadow-` 工具类 |

### 2.3 数据源分类（基于已读源码）

| 类型 | 数量 | 代表 |
|---|---|---|
| HTTP API + JSON 解析 | ~35 | bilibili / weibo / zhihu / douyin / toutiao |
| RSS（自实现 rss2json） | ~5 | sspai / solidot / v2ex 部分子源 |
| RSSHub（远程聚合） | ~3 | 部分源通过 `defineRSSHubSource` 接 `rsshub.rssforever.com` |
| HTML 抓取（cheerio） | ~4 | ghxi / cankaoxiaoxi 等 |
| 子目录封装（带 utils） | 2 | cls/ coolapk/ |
| 代理 fallback（CF 环境） | 多个 | 通过 `proxySource` 切换 |

---

## 三、Proposed Changes / 产出方案

### 3.1 输出目录结构

```
.trae/documents/newsnow-analysis/
├── README.md                        # 索引页（含总览图）
├── 00-overview.md                   # 项目总览
├── 01-architecture.md               # 整体架构 + C4 图
├── 02-frontend.md                   # 前端架构
├── 03-backend.md                    # 后端架构（Nitro + API）
├── 04-data-sources.md               # 数据源体系
├── 05-cache-and-state.md            # 缓存策略与状态同步
├── 06-auth-and-sync.md              # 认证与跨设备同步
├── 07-build-and-deploy.md           # 构建与部署
├── 08-shared-types-and-metadata.md  # 共享类型与元数据系统
├── 09-key-flows.md                  # 关键流程时序图
├── 10-extension-guide.md            # 扩展开发指南
└── diagrams/                        # 大图单独存放，避免文档过长
    ├── system-context.mmd
    ├── component-tree.mmd
    ├── api-routing.mmd
    ├── cache-decision.mmd
    ├── oauth-jwt-sequence.mmd
    └── sync-sequence.mmd
```

### 3.2 文档清单与每篇内容规格

#### `README.md` — 索引页
- 所有文档的导航表 + 一段项目摘要 + 一张顶层系统总览图
- 推荐阅读顺序：00 → 01 → 02/03 并行 → 04 → 05/06 → 08 → 09 → 07 → 10

#### `00-overview.md` — 项目总览
**内容**：项目背景、核心特性（6 条来自 README）、技术栈表（前端/后端/共享/构建/部署）、本地启动命令、环境变量说明、目录树速查
**关键图**：技术栈思维导图（Mermaid mindmap）
**信息源**：`README.md` / `README.zh-CN.md` / `package.json` / `shared/consts.ts`

#### `01-architecture.md` — 整体架构
**内容**：分层架构（Client / Edge / Nitro Server / DB / External APIs）、模块依赖关系、构建期 vs 运行期职责划分、关键设计决策（为什么选 Nitro、为什么 glob 自动装配、为什么双时间判定）
**关键图**：
- C4-Context 图（System Context）
- C4-Container 图（Container View）
- 模块依赖图（graph LR）
**信息源**：`vite.config.ts` / `nitro.config.ts` / `server/getters.ts` / `tools/rollup-glob.ts`

#### `02-frontend.md` — 前端架构
**内容**：
- 入口与路由：`main.tsx` + `routes/__root.tsx` + 文件路由约定
- 状态管理：Jotai atom 层级（`primitiveMetadataAtom` 派生链）+ localStorage 持久化策略 + `preprocessMetadata` 兼容性处理
- 数据获取：TanStack Query 双 query（`source` / `entire`）+ `useUpdateQuery` + `cacheSources` Map
- 11 个 hooks 职责表（query/useDark/useFocus/useLogin/useOnReload/usePWA/useRefetch/useRelativeTime/useSearch/useSync/useToast）
- 组件树：`Header` / `Column` / `Card` / `DnD` / `Toast` / `SearchBar` / `OverlayScrollbar`
- 样式系统：UnoCSS presetWind3 + 自定义 `sprinkle-*` 规则 + 动态 safelist + `font-brand`
- 自动导入配置（`unimport` dirs）
**关键图**：
- 前端组件树（graph TD）
- Jotai atom 依赖图
- 前端启动流程时序图
**信息源**：`src/main.tsx` / `src/routes/*` / `src/atoms/*` / `src/hooks/*` / `src/components/**` / `vite.config.ts` / `uno.config.ts`

#### `03-backend.md` — 后端架构
**内容**：
- Nitro 在本项目中的角色（通过 `vite-plugin-with-nitro` 嵌入 Vite）
- API 路由树与每个端点的契约：
  - `GET /api/latest` → 版本号
  - `GET /api/login` → 跳转 GitHub
  - `GET /api/enable-login` → 是否启用登录
  - `GET /api/oauth/github?code=` → OAuth 回调，签发 JWT，302 回首页
  - `GET /api/s?id=&latest=` → 单源获取（含缓存判定）
  - `POST /api/s/entire` → 批量缓存查询
  - `GET /api/me` → 占位
  - `GET|POST /api/me/sync` → 用户元数据读写
- Middleware `auth.ts` 的 506/401 策略与 `event.context.user` 注入
- `useDatabase()` 与 db0 抽象、`waitUntil` 在 CF 的使用
- Server utils 速查表（fetch/source/rss2json/crypto/date/base64/logger）
- `getters.ts` glob 装配机制 + `glob.d.ts` 类型生成
**关键图**：
- API 路由树（graph LR）
- 请求生命周期（middleware → handler → response）
- `getters` 装配流程图
**信息源**：`server/api/**` / `server/middleware/auth.ts` / `server/getters.ts` / `server/utils/*` / `server/types.ts` / `server/glob.d.ts` / `nitro.config.ts`

#### `04-data-sources.md` — 数据源体系 ★（核心文档）
**内容**：
- 三段式架构：`shared/pre-sources.ts`（元信息）→ `scripts/source.ts`（生成 `sources.json`）→ `server/sources/*.ts`（实现）+ `shared/sources.ts`（前端读取）
- 四种源工厂签名与适用场景：
  1. `defineSource(getter)` — 直接 HTTP API
  2. `defineSource(Record<id, getter>)` — 同一站点多子源
  3. `defineRSSSource(url, option?)` — RSS → JSON
  4. `defineRSSHubSource(route, options?, sourceOptions?)` — 走 RSSHub
  5. `proxySource(proxyUrl, source)` — CF 环境代理 fallback
- `myFetch` 配置（UA 伪装、10s 超时、3 次重试）
- `NewsItem` 字段约定与 `extra` 子字段（hover/date/info/diff/icon）含义
- 按抓取方式分类的源矩阵（表格，47 源全覆盖）
- 6 个典型源深度剖析（每个含：接口契约、字段映射、坑点、技巧）：
  - `bilibili.ts` — 多子源 + 数字格式化
  - `weibo.ts` — 实时热搜 + 反爬
  - `zhihu.ts` — 热榜 + extra.icon 缩放
  - `sspai.ts` 或 `solidot.ts` — RSS 解析代表
  - `cls/index.ts` + `cls/utils.ts` — 子目录封装代表
  - `coolapk/index.ts` + `coolapk/utils.ts` — 带 utils 的复杂源
- `Time` 常量分级（Test/Realtime/Fast/Default/Common/Slow）
- `disable: "cf"` 与 `redirect` 字段的语义
**关键图**：
- 源数据流图（pre-sources → source.ts → sources.json → 双消费端）
- 四种源工厂决策树
- 47 源分类 mindmap
- bilibili 源调用时序图
**信息源**：`shared/pre-sources.ts` / `shared/sources.ts` / `shared/sources.json` / `scripts/source.ts` / `server/sources/*` / `server/utils/source.ts` / `server/utils/fetch.ts` / `server/utils/rss2json.ts` / `server/sources/cls/**` / `server/sources/coolapk/**`

#### `05-cache-and-state.md` — 缓存策略与状态同步
**内容**：
- 双时间判定算法详解：
  - `interval`（源级，最低 2min，默认 10min）— 缓存新鲜度
  - `TTL`（全局 30min）— 缓存硬过期
  - `latest` query param — 强制刷新（仅登录用户）
- `Cache` 类四方法：`init / set / get / getEntire`，SQL Schema
- CF D1 vs SQLite 返回结构差异（`res.results ?? res`）
- `waitUntil` 在 CF Worker 异步写缓存
- 前端 `cacheSources` Map + TanStack Query `staleTime: 3min` 双层缓存
- `useRefetch` 的 `refetchSources` Set 语义
- 失败回退到旧缓存的容错路径
**关键图**：
- 缓存决策流程图（flowchart，含 6 个分支判定）
- 前后端双层缓存关系图
**信息源**：`server/api/s/index.ts` / `server/api/s/entire.post.ts` / `server/database/cache.ts` / `src/hooks/query.ts` / `src/hooks/useRefetch.ts` / `shared/consts.ts`

#### `06-auth-and-sync.md` — 认证与跨设备同步
**内容**：
- GitHub OAuth 完整流程（含 `client_id` 无 scope）
- JWT 签发（`jose` + HS256 + 60d 过期）
- `index.html` 内嵌脚本：URL query → localStorage 的 token 注入技巧（解决 CF 上 setCookie bug）
- Middleware 三态：未配置 / 未登录 / 已登录
- `useLogin` hook + `localStorage` 键约定（`jwt` / `user`）
- `useSync` 双向同步：
  - 挂载时 GET 下载 → `preprocessMetadata` 合并
  - `action === "manual"` 时 debounce 10s POST 上传
  - `updatedTime` 冲突解决（仅当 newer 才写入）
- `verifyPrimitiveMetadata` 防篡改校验
- `UserTable` SQL Schema 与 `addUser` 幂等逻辑
**关键图**：
- OAuth + JWT 时序图（sequenceDiagram，含前端 / GitHub / Nitro / DB 四条 lifeline）
- 同步冲突解决状态图
**信息源**：`server/api/oauth/github.ts` / `server/api/login.ts` / `server/api/enable-login.ts` / `server/middleware/auth.ts` / `server/database/user.ts` / `src/hooks/useLogin.ts` / `src/hooks/useSync.ts` / `src/atoms/primitiveMetadataAtom.ts` / `shared/verify.ts` / `index.html`

#### `07-build-and-deploy.md` — 构建与部署
**内容**：
- Vite 插件链顺序与依赖（TanStack Router → unimport → UnoCSS → React SWC → PWA → Nitro）
- `presource` 预构建脚本：`scripts/favicon.ts` + `scripts/source.ts`
- Nitro 多 preset 切换矩阵：
  | Env | preset | DB connector |
  |---|---|---|
  | (默认) | node-server | better-sqlite3 |
  | VERCEL | vercel-edge | 无（用户自配） |
  | CF_PAGES | cloudflare-pages | cloudflare-d1 (bindingName=NEWSNOW_DB) |
  | BUN | bun | bun-sqlite |
- `vite-plugin-with-nitro` + `nitro-go` 替换包（pnpm overrides）
- `tools/rollup-glob.ts` 自定义 Rollup 插件实现 `glob:` 导入前缀
- PWA 配置：`swx.js` 命名 / `navigateFallbackDenylist` / dev 开关
- Docker 部署（Dockerfile + docker-compose.yml + docker-compose.local.yml）
- Cloudflare Pages 部署步骤（含 D1 创建、wrangler.toml 配置）
- Vercel 部署注意事项（无默认 DB）
- 环境变量速查（`G_CLIENT_ID` / `G_CLIENT_SECRET` / `JWT_SECRET` / `INIT_TABLE` / `ENABLE_CACHE`）
- pnpm patch（`patches/dayjs.patch`）与 `onlyBuiltDependencies` 列表
- `simple-git-hooks` + `lint-staged` pre-commit
**关键图**：
- 构建流水线图（presource → vite build → nitro build → output/dist）
- 多 preset 切换决策图
**信息源**：`package.json` / `vite.config.ts` / `nitro.config.ts` / `pwa.config.ts` / `tools/rollup-glob.ts` / `scripts/*` / `Dockerfile` / `docker-compose*.yml` / `example.env.server` / `example.wrangler.toml` / `eslint.config.mjs` / `tsconfig*.json` / `vitest.config.ts`

#### `08-shared-types-and-metadata.md` — 共享类型与元数据系统
**内容**：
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
**关键图**：
- 类型推导链（graph LR）
- column 与 source 的多对多关系图
**信息源**：`shared/types.ts` / `shared/pre-sources.ts` / `shared/metadata.ts` / `shared/consts.ts` / `shared/type.util.ts` / `shared/updated-sources.ts` / `shared/verify.ts` / `shared/pinyin.json`

#### `09-key-flows.md` — 关键流程时序图
**内容**：把分散在各文档的关键流程集中呈现，便于通读：
1. 应用冷启动流程（加载 main.tsx → 读 localStorage → 初始化 atoms → 首次 query）
2. 用户点击 column 切换流程
3. 单源刷新流程（含缓存判定 + 失败回退）
4. 批量 entire 查询流程
5. 登录流程（OAuth → JWT → 写 localStorage → 同步）
6. 跨设备同步流程（设备 A 修改 → 上传 → 设备 B 拉取 → 合并）
7. PWA Service Worker 注册与拦截
8. presource 预构建流程
**关键图**：8 张 sequenceDiagram
**信息源**：综合前述所有文档

#### `10-extension-guide.md` — 扩展开发指南
**内容**：
- 新增数据源的 6 步法（基于 CONTRIBUTING.md + 实际代码）：
  1. 在 `shared/pre-sources.ts` 注册元信息
  2. 在 `server/sources/` 创建文件
  3. 选择合适的源工厂
  4. 实现 getter 返回 `NewsItem[]`
  5. 运行 `pnpm presource` 重新生成 `sources.json`
  6. 本地 `pnpm dev` 验证
- 常见坑：UA 伪装 / 编码（iconv-lite）/ CF 环境限制 / `disable: "cf"` / 反爬
- 新增 column 的步骤
- 新增 API 端点的步骤
- 修改 PWA manifest 的注意点
- 添加新依赖前需更新的 `onlyBuiltDependencies` / `resolutions` / `overrides`
**信息源**：`CONTRIBUTING.md` / `shared/pre-sources.ts` / `server/sources/bilibili.ts` / `package.json`

### 3.3 Mermaid 图清单（共 ~15 张）

| ID | 图名 | 类型 | 所在文档 |
|---|---|---|---|
| D1 | System Context | C4 Context (graph) | 01 |
| D2 | Container View | C4 Container (graph) | 01 |
| D3 | 模块依赖图 | graph LR | 01 |
| D4 | 技术栈思维导图 | mindmap | 00 |
| D5 | 前端组件树 | graph TD | 02 |
| D6 | Jotai atom 依赖图 | graph LR | 02 |
| D7 | API 路由树 | graph LR | 03 |
| D8 | getters 装配流程 | graph LR | 03 |
| D9 | 源数据流图 | graph LR | 04 |
| D10 | 四种源工厂决策树 | flowchart TD | 04 |
| D11 | 47 源分类 mindmap | mindmap | 04 |
| D12 | bilibili 调用时序 | sequenceDiagram | 04 |
| D13 | 缓存决策流程 | flowchart TD | 05 |
| D14 | OAuth+JWT 时序 | sequenceDiagram | 06 |
| D15 | 同步冲突状态图 | stateDiagram-v2 | 06 |
| D16 | 构建流水线 | graph LR | 07 |
| D17 | 多 preset 切换 | flowchart TD | 07 |
| D18 | 类型推导链 | graph LR | 08 |
| D19~D26 | 8 张关键流程时序图 | sequenceDiagram | 09 |

---

## 四、Assumptions & Decisions / 假设与决策

| # | 决策 | 理由 |
|---|---|---|
| 1 | 先 `gh repo clone ourongxing/newsnow .` 到当前目录 | 本地目录为空，需先有源码才能深入分析 |
| 2 | 所有产出存放于 `.trae/documents/newsnow-analysis/` | 与计划文件同根，便于版本管理与索引 |
| 3 | 文档语言：中文正文 + 英文技术名词 | 与用户偏好一致 |
| 4 | 图表用 Mermaid 内嵌（大图单独 `.mmd` 文件并 `import`） | 用户选择"本地 Markdown + Mermaid" |
| 5 | 47 源采用"分类 + 6 个典型详解 + 全量表格" | 用户选择；避免每个源单独文档导致冗余 |
| 6 | 不创建 README.md 之外的顶层 markdown 文件 | 避免污染仓库根目录 |
| 7 | 不修改任何源码 | 仅做分析产出 |
| 8 | 分析文档完成后不调用 NotifyUser 二次 | 一次性交付 |

---

## 五、Verification / 验证步骤

每篇文档完成后自检：

1. **完整性**：对照本文档第 3.2 节的"内容"清单逐项打勾
2. **准确性**：所有代码引用必须来自实际文件，使用 `file:///` 链接格式（如 [server/api/s/index.ts](file:///Users/fh/Develop/trae/newsnow-1/server/api/s/index.ts)）
3. **图可渲染**：Mermaid 语法正确（用 mermaid CLI 或 IDE 预览验证）
4. **交叉引用**：文档间链接互通（如 04 引用 08 的类型定义、05 引用 03 的 API）
5. **最终交付**：
   - `newsnow-analysis/README.md` 索引页可一键跳转所有文档
   - 所有 Mermaid 图在 GitHub Markdown 渲染下可见
   - 给出一段 200 字以内的总体结论放在 `README.md` 顶部

---

## 六、Execution Steps / 执行步骤

1. **拉取仓库**：`gh repo clone ourongxing/newsnow .`（在 `/Users/fh/Develop/trae/newsnow-1` 执行）
2. **建立产出目录**：`.trae/documents/newsnow-analysis/` + `diagrams/`
3. **按顺序产出文档**（每篇完成后即时标记 todo 完成）：
   - 00-overview → 01-architecture → 02-frontend → 03-backend → 04-data-sources → 05-cache-and-state → 06-auth-and-sync → 08-shared-types-and-metadata → 09-key-flows → 07-build-and-deploy → 10-extension-guide
   - 顺序原则：先整体后局部，先核心（数据源/缓存）后支撑（构建/扩展）
4. **最后写 README.md 索引**：汇总导航 + 总体结论
5. **返回最终响应**：列出所有产出文件路径 + 一段摘要
