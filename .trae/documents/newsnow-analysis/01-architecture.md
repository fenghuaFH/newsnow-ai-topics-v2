# 01 · 整体架构 / Architecture

> 本文档阐述 NewsNow 的分层架构、模块依赖关系、构建期/运行期职责，以及几个关键设计决策的"为什么"。

---

## 1. System Context（C4 Level 1）

```mermaid
graph TB
    User([最终用户 / End User])
    NewsNow[NewsNow PWA<br/>React SPA + Nitro Server]
    GitHubOAuth[GitHub OAuth<br/>login/oauth/authorize<br/>api.github.com/user]
    RSSHub[RSSHub 公共实例<br/>rsshub.rssforever.com]
    External[47+ 新闻站点<br/>bilibili / weibo / zhihu / ...]
    D1[(Cloudflare D1<br/>或 SQLite / bun-sqlite)]
    FoloIcons[icons.folo.is<br/>favicon CDN]

    User -->|Browser / PWA| NewsNow
    NewsNow -->|OAuth redirect| GitHubOAuth
    GitHubOAuth -->|callback ?code| NewsNow
    NewsNow -->|scraping / API| External
    NewsNow -->|RSS aggregation| RSSHub
    NewsNow -->|CRUD| D1
    NewsNow -->|build-time only| FoloIcons

    classDef external fill:#fef3c7,stroke:#d97706
    classDef storage fill:#dbeafe,stroke:#2563eb
    class GitHubOAuth,External,RSSHub,FoloIcons external
    class D1 storage
```

**关键交互**：

- 用户通过浏览器/PWA 访问 NewsNow SPA，SPA 直接调用同源 `/api/*` 端点
- 登录跳转到 GitHub，回调时 Nitro 用 `code` 换 `access_token` 再换用户信息，签发 JWT
- 数据源抓取：大多数源直接请求第三方站点 API/HTML；少数源走 RSSHub 聚合
- 构建期通过 `icons.folo.is` 拉取每个源的 favicon，运行期不再依赖

## 2. Container View（C4 Level 2）

```mermaid
graph LR
    subgraph Browser[Browser / PWA]
        SPA[React 19 SPA<br/>src/]
        SW[Service Worker<br/>swx.js]
    end

    subgraph NitroContainer[Nitro Server · 同源部署]
        API[API Routes<br/>server/api/]
        MW[Middleware<br/>auth.ts]
        Getters[getters.ts<br/>glob 装配]
        Sources[47 Source Files<br/>server/sources/]
        Utils[Server Utils<br/>fetch/source/rss2json/...]
        DBLayer[Cache + UserTable<br/>server/database/]
    end

    subgraph Storage
        SQLite[(SQLite / D1<br/>cache + user 表)]
        LS[Browser localStorage<br/>jwt / user / metadata]
    end

    subgraph External
        ThirdParty[47+ 第三方站点]
        GitHub[GitHub OAuth]
        RSSHub[RSSHub]
    end

    SPA -->|fetch /api/*| API
    SPA --> SW
    SW -.->|不拦截 /api| API
    API --> MW
    MW --> API
    API --> Getters
    Getters --> Sources
    Sources --> Utils
    Sources --> ThirdParty
    Sources --> RSSHub
    API --> DBLayer
    DBLayer --> SQLite
    SPA <-->|jwt/user/metadata| LS
    API <-->|OAuth callback| GitHub
```

## 3. 模块依赖图

```mermaid
graph LR
    subgraph Build[构建期]
        PreSources[shared/pre-sources.ts<br/>originSources + genSources]
        ScriptSource[scripts/source.ts<br/>生成 sources.json + pinyin.json + updated-sources.ts]
        ScriptFavicon[scripts/favicon.ts<br/>下载 icons]
    end

    subgraph Shared[shared/ 运行期共享]
        Types[types.ts]
        SourcesJSON[sources.json]
        Sources[sources.ts<br/>读取 JSON]
        Metadata[metadata.ts<br/>column 装配]
        Consts[consts.ts<br/>TTL/Interval]
        Utils[utils.ts / type.util.ts / verify.ts]
    end

    subgraph Frontend[src/]
        Main[main.tsx]
        Routes[routes/*]
        Atoms[atoms/*]
        Hooks[hooks/*]
        Components[components/*]
    end

    subgraph Backend[server/]
        ServerAPI[api/*]
        ServerMW[middleware/auth.ts]
        ServerGetters[getters.ts]
        ServerSources[sources/*.ts]
        ServerDB[database/*]
        ServerUtils[utils/*]
    end

    PreSources --> ScriptSource
    ScriptSource --> SourcesJSON
    ScriptSource --> Shared
    PreSources --> ScriptFavicon
    ScriptFavicon --> Frontend

    SourcesJSON --> Sources
    Sources --> Metadata
    Types --> Sources
    Types --> Metadata

    Main --> Routes
    Routes --> Components
    Components --> Hooks
    Components --> Atoms
    Hooks --> Atoms
    Atoms --> Metadata
    Atoms --> Sources
    Components --> Sources

    ServerAPI --> ServerMW
    ServerAPI --> ServerGetters
    ServerAPI --> ServerDB
    ServerGetters --> ServerSources
    ServerSources --> ServerUtils
    ServerSources --> Sources
    ServerDB --> SQLite[(SQLite/D1)]
    ServerMW --> Consts
```

## 4. 构建期 vs 运行期职责

### 4.1 构建期（`pnpm presource` → `vite build`）

```mermaid
graph LR
    A[originSources<br/>shared/pre-sources.ts] -->|genSources| B[sources Map]
    B -->|filter disable| C[sources.json]
    B -->|pinyin()| D[pinyin.json]
    B -->|git log diff| E[updated-sources.ts]
    F[originSources.home] -->|fetch icons.folo.is| G[public/icons/*.png]

    C --> H[shared/sources.ts<br/>运行期读取]
    D --> I[src/components/common/search-bar<br/>运行期搜索]
    E --> J[shared/metadata.ts<br/>updated column]
```

| 产物 | 由谁生成 | 消费者 |
|---|---|---|
| `shared/sources.json` | `scripts/source.ts` → `genSources()` | 前后端共享的源配置 |
| `shared/pinyin.json` | `scripts/source.ts` → `@napi-rs/pinyin` | 前端搜索栏中文模糊匹配 |
| `shared/updated-sources.ts` | `scripts/source.ts` → `git log` | "更新"列展示最近变更的源 |
| `public/icons/*.png` | `scripts/favicon.ts` → `icons.folo.is` | 源卡片头像 |
| `server/glob.d.ts` | `tools/rollup-glob.ts` | `glob:` 导入类型声明 |
| `imports.app.d.ts` | `unimport` 插件 | 自动导入类型 |
| `src/routeTree.gen.ts` | `@tanstack/router-plugin` | 文件路由树 |
| `dist/output/public` + `dist/output/server` | `vite build` + `nitro build` | 部署产物 |

### 4.2 运行期

- **前端 SPA**：挂在 `dist/output/public/index.html`，由 Nitro 静态托管
- **Nitro 服务端**：根据 preset 输出到 `dist/output/server/index.mjs`（Node）/ CF Pages Functions / Vercel Edge Function / Bun bundle
- **DB**：CF Pages 用 D1（binding `NEWSNOW_DB`），其它用 better-sqlite3 / bun-sqlite，文件持久化到 volume 或 `.data/` 目录

## 5. 关键设计决策

### 5.1 为什么用 Nitro（而不是 Express / Fastify / 独立 Vite SSR）

Nitro 是 Nuxt 团队抽出的通用 server engine，本项目通过 [`vite-plugin-with-nitro`](file:///Users/fh/Develop/trae/newsnow-1/nitro.config.ts) 把它**嵌入 Vite 构建链**，获得：

1. **同一份代码多平台部署**：仅切换 preset 即可输出 Node / CF Pages / Vercel Edge / Bun 产物
2. **统一 API 自动路由**：`server/api/foo.ts` → `GET /api/foo`，`server/api/foo.post.ts` → `POST /api/foo`
3. **`useDatabase()` + db0 抽象**：业务代码不感知底层是 D1 还是 SQLite
4. **`event.context.waitUntil`**：CF Worker 异步任务，缓存写入不阻塞响应
5. **`imports.dirs` 自动导入**：`server/utils` + `shared` 不写 import 即可用

### 5.2 为什么用 `glob:` 自定义导入装配 47 个源

[`server/getters.ts`](file:///Users/fh/Develop/trae/newsnow-1/server/getters.ts) 用一行：

```ts
import * as x from "glob:./sources/{*.ts,**/index.ts}"
```

把 47 个源文件全部以 `{fileName}: typeof import(...)` 的形式导出。好处：

1. **零配置新增源**：扔个 `.ts` 文件进 `server/sources/` 立即可用
2. **类型自动生成**：[`tools/rollup-glob.ts`](file:///Users/fh/Develop/trae/newsnow-1/tools/rollup-glob.ts) 在构建时把 `glob.d.ts` 同步生成
3. **避免手写 import 47 行**：减少遗漏

为什么不用 Vite 的 `import.meta.glob`？因为 Nitro 走 Rollup 而非 Vite，需要独立的 Rollup 插件实现。

### 5.3 为什么"双时间判定"缓存（interval + TTL）

[`server/api/s/index.ts`](file:///Users/fh/Develop/trae/newsnow-1/server/api/s/index.ts) 同时维护两个时间阈值：

| 时间 | 范围 | 作用 |
|---|---|---|
| `interval` | 源级，2min ~ 60min（默认 10min） | "这个源更新很慢，缓存还在新" |
| `TTL` | 全局 30min | "无论如何，30 分钟内不要重新抓" |

**为什么需要两个**：

- `interval` 表达"源本身更新节奏"——例如 Solidot 一天更一次，1 小时内的缓存肯定新鲜
- `TTL` 表达"成本控制"——即使源更新很快（如微博实时热搜 2min），也强制 30 分钟内不重新抓，避免被 IP ban
- `latest` query param：登录用户可绕过 TTL 强制刷新（在 `interval` 内仍然不抓）

详细决策流程见 [05-cache-and-state.md](./05-cache-and-state.md)。

### 5.4 为什么前端状态用 Jotai 而不是 Redux/Zustand

- **原子化**：每个卡片只需要订阅自己关心的 atom，避免全局重渲染
- **派生 atom**：`focusSourcesAtom` 派生自 `primitiveMetadataAtom`，自动同步
- **`atomWithStorage`**：内置 localStorage 持久化（项目用于 `jwt` / `user` / `color-scheme` / `login`）
- **`onMount` 副作用**：`enableLoginAtom.onMount` 自动请求 `/enable-login` 探测登录开关

### 5.5 为什么用 `unimport` 自动导入

[`vite.config.ts`](file:///Users/fh/Develop/trae/newsnow-1/vite.config.ts) 配置了前后端两套自动导入：

```ts
unimport.vite({
  dirs: ["src/hooks", "src/utils", "src/atoms", "shared/{consts,metadata,sources,type.util,utils,verify}.ts"],
  presets: ["react", { from: "jotai", imports: ["atom", "useAtom", "useAtomValue", "useSetAtom"] }],
  imports: [{ from: "clsx", name: "clsx", as: "$" }, { from: "jotai/utils", name: "atomWithStorage" }],
})
```

效果：`useSync` / `useRefetch` / `metadata` / `sources` / `atom` / `$`（clsx 别名）等无需 import 即可在任意 `src/` 文件中使用。Nitro 也独立配置了 `server/utils` + `shared` 的自动导入（`imports.dirs` in `nitro.config.ts`），所以 `myFetch` / `defineSource` / `logger` 等在 `server/` 下零 import。

### 5.6 为什么 JWT 不放 Cookie

[server/api/oauth/github.ts](file:///Users/fh/Develop/trae/newsnow-1/server/api/oauth/github.ts) 注释明确：

```ts
// nitro 有 bug，在 cloudflare 里没法 set cookie
```

所以采用 **URL query 回传 + 前端 localStorage 写入**的方案：

1. OAuth 回调完成后，Nitro 把 `jwt` / `user` 拼到 redirect URL 的 query string
2. [`index.html`](file:///Users/fh/Develop/trae/newsnow-1/index.html) 内联脚本在挂载 React 之前拦截这些参数，写入 `localStorage`
3. 然后用 `history.replaceState` 清掉 URL，避免泄露

代价：JWT 存 localStorage 比 HttpOnly Cookie 更易受 XSS，但项目体量小且无第三方脚本注入风险，可接受。

## 6. 与"上一代"实现的差异（README 提示）

README 提到 "This is a demo version currently supporting Chinese only. A full-featured version with better customization and English content support will be released later." — 即当前是精简版，未来会有：

- 多语言（中/英）
- 个性化（分类、保存偏好）
- 全球多语言数据源扩展

故代码层面已经预留：

- `columns.world` / `columns.sports` 等国际化分类
- `lang` 字段在 `index.html` 已设 `zh-CN`，多语言时可扩展
- `metadata.ts` 的 `name` 字段目前用 `zh`，可扩展为 `Record<lang, string>`

## 7. 顶层设计取舍小结

| 取舍 | 选择 | 代价 |
|---|---|---|
| 部署灵活性 | Nitro 多 preset | 依赖 nightly h3 替换包（`h3-nightly`） |
| 类型安全 | TS strict + 类型魔术推导 `SourceID` | 编译时间增加 |
| 源扩展易用性 | glob 自动装配 + `defineSource` 重载 | `glob.d.ts` 需要构建时生成 |
| 缓存性能 | 双时间判定 + `waitUntil` 异步写 | CF 之外的平台无 `waitUntil`，会阻塞 |
| 鉴权简洁 | GitHub OAuth + JWT 60d + localStorage | XSS 风险略高，无 refresh token |
| 搜索体验 | pinyin.json 预生成 | 构建期需要 `@napi-rs/pinyin` native build |

---

→ 继续阅读：[02-frontend.md](./02-frontend.md) / [03-backend.md](./03-backend.md) / [04-data-sources.md](./04-data-sources.md)
