# 07 · 构建与部署 / Build & Deploy

> 本文拆解 NewsNow 的构建链、多 preset 部署矩阵、Docker / Cloudflare Pages / Vercel 三种部署方式、依赖治理与 CI/CD。涉及的关键配置文件集中在仓库根目录。

---

## 1. package.json scripts 速查

来源：[package.json](file:///Users/fh/Develop/trae/newsnow-1/package.json) `scripts` 字段。

| 命令 | 作用 | 备注 |
|---|---|---|
| `pnpm dev` | 启动开发服务器 | 先跑 `presource`，再用 `cross-env NODE_OPTIONS=--use-env-proxy vite dev` |
| `pnpm build` | 生产构建 | 先跑 `presource`，再 `vite build` |
| `pnpm presource` | 预构建 | `tsx ./scripts/favicon.ts && tsx ./scripts/source.ts` |
| `pnpm start` | Node 启动产物 | `node --env-file .env.server dist/output/server/index.mjs` |
| `pnpm preview` | 本地预览 CF Pages 产物 | `cross-env CF_PAGES=1 npm run build && wrangler pages dev dist/output/public` |
| `pnpm deploy` | 部署到 CF Pages | `cross-env CF_PAGES=1 npm run build && wrangler pages deploy dist/output/public` |
| `pnpm lint` | ESLint 检查 | `eslint` |
| `pnpm typecheck` | 类型检查 | 前后端分离：`tsc --noEmit -p tsconfig.node.json && tsc --noEmit -p tsconfig.app.json` |
| `pnpm release` | 发布新版本 | `bumpp`（自动 bump version + tag + push） |
| `pnpm log` | 查看 CF Pages 部署日志 | `wrangler pages deployment tail --project-name newsnow` |
| `pnpm test` | 运行测试 | `vitest -c vitest.config.ts` |

**关键约定**：`pnpm dev` 与 `pnpm build` 都强制先跑 `presource`，确保 [shared/sources.json](file:///Users/fh/Develop/trae/newsnow-1/shared/sources.json) / pinyin.json / updated-sources.ts / public/icons 始终是最新的。

---

## 2. presource 预构建流程

### 2.1 [scripts/favicon.ts](file:///Users/fh/Develop/trae/newsnow-1/scripts/favicon.ts) — Favicon 下载

```ts
async function main() {
  await Promise.all(
    Object.entries(originSources).map(async ([id, source]) => {
      const icon = join(iconsDir, `${id}.png`)
      if (fs.existsSync(icon)) return           // 已存在则跳过
      if (!source.home) return
      await downloadImage(
        `https://icons.folo.is/${source.home.replace(/^https?:\/\//, "").replace(/\/$/, "")}`,
        icon,
        id,
      )
    }),
  )
}
```

要点：

- **并发下载**：`Promise.all` 同时拉取所有源
- **幂等**：`public/icons/{id}.png` 已存在则跳过，避免重复请求
- **第三方服务**：`icons.folo.is` 提供站点 favicon 抓取
- **跳过 redirect 源**：通过遍历 `originSources`（含所有 id）确保每个 id 都有图标

### 2.2 [scripts/source.ts](file:///Users/fh/Develop/trae/newsnow-1/scripts/source.ts) — 元信息生成

**输出 3 个文件**：

1. [shared/sources.json](file:///Users/fh/Develop/trae/newsnow-1/shared/sources.json) — 完整源字典（含 `redirect` 展开后的子源）
2. [shared/pinyin.json](file:///Users/fh/Develop/trae/newsnow-1/shared/pinyin.json) — `{ id: pinyin }` 用于源搜索（cmdk 命令面板）
3. [shared/updated-sources.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/updated-sources.ts) — 自上一版本以来变更的源 id 列表（用于"更新"列）

**git log 算法**（用于 updated-sources.ts）：

```mermaid
flowchart TD
    A[getVersionBaseRef] --> B{当前 HEAD 是 tag?}
    B -- 是 --> C[取上一个版本 tag]
    B -- 否 --> D[git describe --tags --abbrev=0]
    C --> E[baseRef]
    D --> E
    E --> F[git diff --name-only baseRef -- server/sources]
    F --> G[过滤 server/sources/(*.ts|*/index.ts)]
    G --> H[对每个变更文件<br/>git log -1 --format=%ct baseRef..HEAD -- file]
    H --> I[setSourceUpdatedAt<br/>id 前缀匹配 + Math.max 取最新]
    I --> J[过滤 redirect 源]
    J --> K[按时间戳降序排序]
    K --> L[writeFileSync updated-sources.ts]
```

关键点：

- **`setSourceUpdatedAt`** 用前缀匹配（`id` 或 `id-*`），让父源变更同时标记所有子源
- **working tree 变更**（未提交）会被标记为 `Number.MAX_SAFE_INTEGER`，确保排在更新列最前
- **失败容错**：git 命令失败时打印 warn 并跳过该文件（不阻断构建）

---

## 3. Vite 插件链

来源：[vite.config.ts](file:///Users/fh/Develop/trae/newsnow-1/vite.config.ts)。

```mermaid
graph LR
    A[vite.config.ts] --> B[TanStackRouterVite]
    B --> C[unimport]
    C --> D[UnoCSS]
    D --> E[plugin-react-swc]
    E --> F[vite-plugin-pwa]
    F --> G[vite-plugin-with-nitro]
    G --> H[构建产物<br/>dist/output/public + dist/output/server]
```

### 3.1 插件顺序原因

| 位置 | 插件 | 顺序原因 |
|---|---|---|
| 1 | `TanStackRouterVite` | 必须最先，编译期生成 `src/routeTree.gen.ts`，后续插件才能引用 |
| 2 | `unimport` | 在路由生成后注入自动 import，避免与 router 生成冲突 |
| 3 | `unocss` | 处理 `virtual:uno.css` 与 class 识别 |
| 4 | `@vitejs/plugin-react-swc` | React 19 + SWC 编译 JSX |
| 5 | `vite-plugin-pwa` | 注入 SW 注册代码到 HTML |
| 6 | `vite-plugin-with-nitro` | **必须最后**，把 Nitro 服务端嵌入 Vite，dev/prod 双模式 |

**注释提示**：原 `TanStackRouterVite` 的 `autoCodeSplitting: true` 与 `vite-plugin-pwa` 冲突，故禁用。

### 3.2 unimport 配置

```ts
unimport.vite({
  dirs: ["src/hooks", "src/utils", "src/atoms",
         "shared/{consts,metadata,sources,type.util,utils,verify}.ts"],
  presets: ["react", { from: "jotai", imports: ["atom", "useAtom", "useAtomValue", "useSetAtom"] }],
  imports: [
    { from: "clsx", name: "clsx", as: "$" },
    { from: "jotai/utils", name: "atomWithStorage" },
  ],
  dts: "imports.app.d.ts",
})
```

- 前端自动 import 仅限 `src/{hooks,utils,atoms}` + `shared` 中 6 个白名单文件
- `clsx` 重命名为 `$`（项目内统一调用风格）
- 类型声明输出到 `imports.app.d.ts`（被 [tsconfig.app.json](file:///Users/fh/Develop/trae/newsnow-1/tsconfig.app.json) `include`）

### 3.3 alias 与 dotenv

```ts
resolve: {
  alias: {
    "~": join(projectDir, "src"),
    "@shared": join(projectDir, "shared"),
  },
},
```

- `~` → `src/`（前端）
- `@shared` → `shared/`（前后端共用）
- 服务端另有 `#` → `server/`（见 [nitro.config.ts](file:///Users/fh/Develop/trae/newsnow-1/nitro.config.ts) `alias`）
- `dotenv.config({ path: ".env.server" })` 在 Vite 加载前预读，让 `process.env.G_CLIENT_ID` 等在构建期可用

---

## 4. Nitro 多 preset 切换矩阵

来源：[nitro.config.ts](file:///Users/fh/Develop/trae/newsnow-1/nitro.config.ts)。

### 4.1 矩阵表

| Env 变量 | preset | DB connector | bindingName | unenv alias | 备注 |
|---|---|---|---|---|---|
| (默认) | `node-server` | `better-sqlite3` | — | — | 自托管默认 |
| `VERCEL=1` | `vercel-edge` | 无（用户自配） | — | — | Vercel Edge Functions |
| `CF_PAGES=1` | `cloudflare-pages` | `cloudflare-d1` | `NEWSNOW_DB` | `safer-buffer → node:buffer` | Cloudflare Pages + D1 |
| `BUN=1` | `bun` | `bun-sqlite` | — | — | Bun 运行时 |

### 4.2 切换决策图

```mermaid
flowchart TD
    Start[启动构建/运行] --> V{process.env.VERCEL?}
    V -- 是 --> VE[preset: vercel-edge<br/>database: undefined<br/>用户自配 DB]
    V -- 否 --> C{process.env.CF_PAGES?}
    C -- 是 --> CF[preset: cloudflare-pages<br/>connector: cloudflare-d1<br/>bindingName: NEWSNOW_DB<br/>unenv: safer-buffer → node:buffer]
    C -- 否 --> B{process.env.BUN?}
    B -- 是 --> BN[preset: bun<br/>connector: bun-sqlite]
    B -- 否 --> DEF[preset: node-server<br/>connector: better-sqlite3<br/>devDatabase: better-sqlite3]
```

### 4.3 其他 Nitro 配置

- `experimental.database: true` — 启用实验性 database API
- `rollupConfig.plugins: [RollopGlob()]` — 注入自定义 glob 插件（见 §5）
- `sourceMap: false` — 生产关闭 sourcemap
- `imports.dirs: ["server/utils", "shared"]` — 服务端自动 import 范围
- `alias: { "@shared": shared, "#": server }` — 服务端 alias

---

## 5. RollopGlob 自定义 Rollup 插件

来源：[tools/rollup-glob.ts](file:///Users/fh/Develop/trae/newsnow-1/tools/rollup-glob.ts)。

### 5.1 用途

让 [server/getters.ts](file:///Users/fh/Develop/trae/newsnow-1/server/getters.ts) 能写：

```ts
import * as x from "glob:./sources/{*.ts,**/index.ts}"
```

自动把 `server/sources/` 下所有源文件按文件名导出为 namespace。

### 5.2 工作机制

```mermaid
sequenceDiagram
    participant Rollup
    plugin Plugin as RollopGlob
    participant FG as fast-glob
    participant FS

    Rollup->>Plugin: resolveId("glob:./sources/...", src)
    Plugin->>Plugin: 检查 id.startsWith("glob:")
    Plugin-->>Rollup: 返回 `${id}:${encodeURIComponent(src)}`
    Rollup->>Plugin: load(id)
    Plugin->>Plugin: 解析 pattern 与 src
    Plugin->>FG: glob(pattern, { cwd, absolute: true })
    FG-->>Plugin: files[]
    plugin Plugin->>Plugin: 过滤自身文件 + sort
    Plugin->>Plugin: 生成 `export * as {name} from '{file}'\n`
    Plugin->>FS: writeTypeDeclaration → server/glob.d.ts
    Plugin-->>Rollup: 返回生成的代码
```

### 5.3 类型声明生成

`writeTypeDeclaration` 在每次构建时根据实际匹配的文件生成 [server/glob.d.ts](file:///Users/fh/Develop/trae/newsnow-1/server/glob.d.ts)，形如：

```ts
declare module 'glob:./sources/{*.ts,**/index.ts}' {
  export const bilibili: typeof import('./sources/bilibili')
  export const cls: typeof import('./sources/cls/index')
  // ... 47 个源
}
```

**注意**：`{name}` 取自文件 basename（去掉 `.ts` 扩展名，`/index` 后缀去掉），因此 `server/sources/cls/index.ts` 的导出名是 `cls`。

---

## 6. PWA 配置

来源：[pwa.config.ts](file:///Users/fh/Develop/trae/newsnow-1/pwa.config.ts)。

| 配置项 | 值 | 说明 |
|---|---|---|
| `filename` | `"swx.js"` | 避开默认 `sw.js` 命名冲突 |
| `includeAssets` | `["icon.svg", "apple-touch-icon.png"]` | 预缓存资源 |
| `manifest.name` | `"NewsNow"` | PWA 安装名 |
| `manifest.theme_color` | `#F14D42` | 主题色（与 [index.html](file:///Users/fh/Develop/trae/newsnow-1/index.html) `<meta name="theme-color">` 一致） |
| `manifest.icons` | 192 / 512 + maskable | 4 个 icon 入口 |
| `workbox.navigateFallbackDenylist` | `[/^\/api/]` | API 请求绕过 SW |
| `devOptions.enabled` | `process.env.SW_DEV === "true"` | dev 默认关闭 SW |
| `devOptions.type` | `"module"` | ES Module 模式 SW |
| `devOptions.navigateFallback` | `"index.html"` | SPA fallback |

**关键设计**：

- `navigateFallbackDenylist: [/^\/api/]` 让所有 `/api/*` 请求绕过 SW 直接走网络，避免缓存登录态或过期数据
- dev 模式默认不注册 SW，避免热更新被 SW 拦截
- 安装后图标支持 maskable（Android 自适应图标）

---

## 7. Docker 部署

### 7.1 [Dockerfile](file:///Users/fh/Develop/trae/newsnow-1/Dockerfile) — 两阶段构建

```dockerfile
FROM node:20.12.2-alpine AS builder
WORKDIR /usr/src
COPY . .
RUN corepack enable
RUN pnpm install
RUN pnpm run build

FROM node:20.12.2-alpine
WORKDIR /usr/app
RUN apk add --no-cache curl
COPY --from=builder /usr/src/dist/output ./output
ENV HOST=0.0.0.0 PORT=4444 NODE_ENV=production
EXPOSE $PORT
CMD ["node", "output/server/index.mjs"]
```

要点：

- **基础镜像**：`node:20.12.2-alpine`（小体积）
- **builder 阶段**：`corepack enable` 启用 pnpm → `pnpm install` → `pnpm run build`（含 presource）
- **运行阶段**：仅复制 `dist/output` 产物，`apk add curl` 用于健康检查
- **环境变量**：`HOST=0.0.0.0`（容器内监听）/ `PORT=4444` / `NODE_ENV=production`

### 7.2 [docker-compose.yml](file:///Users/fh/Develop/trae/newsnow-1/docker-compose.yml) — 使用镜像

```yaml
services:
  newsnow:
    image: ghcr.io/ourongxing/newsnow:latest
    container_name: newsnow
    ports:
      - '4444:4444'
    volumes:
      - newsnow_data:/usr/app/.data
    environment:
      - HOST=0.0.0.0
      - PORT=4444
      - NODE_ENV=production
      - G_CLIENT_ID=
      - G_CLIENT_SECRET=
      - JWT_SECRET=
      - INIT_TABLE=true
      - ENABLE_CACHE=true
      - PRODUCTHUNT_API_TOKEN=
```

### 7.3 [docker-compose.local.yml](file:///Users/fh/Develop/trae/newsnow-1/docker-compose.local.yml) — 本地构建

```yaml
services:
  newsnow:
    build: .          # 本地构建而非拉镜像
    ports:
      - '4444:4444'
    volumes:
      - newsnow_data:/usr/app/.data
    environment:
      - G_CLIENT_ID=
      - G_CLIENT_SECRET=
      - JWT_SECRET=
      - INIT_TABLE=true
      - ENABLE_CACHE=true
```

启动方式：`docker compose -f docker-compose.local.yml up -d --build`

### 7.4 持久化

- volume `newsnow_data` 挂载到 `/usr/app/.data`，better-sqlite3 的 SQLite 文件存于此
- 容器重启后缓存与用户数据不丢失

---

## 8. Cloudflare Pages 部署

### 8.1 部署命令

```bash
# 本地预览
pnpm preview
# = cross-env CF_PAGES=1 npm run build && wrangler pages dev dist/output/public

# 部署到 CF Pages
pnpm deploy
# = cross-env CF_PAGES=1 npm run build && wrangler pages deploy dist/output/public
```

### 8.2 D1 数据库配置

[example.wrangler.toml](file:///Users/fh/Develop/trae/newsnow-1/example.wrangler.toml)：

```toml
name = "newsnow"
pages_build_output_dir = "dist/output/public"
compatibility_date = "2024-10-03"

[[d1_databases]]
binding = "NEWSNOW_DB"
database_name = "newsnow-db"
database_id = ""
```

**步骤**：

1. `wrangler d1 create newsnow-db` → 获 `database_id`
2. 复制 `example.wrangler.toml` 为 `wrangler.toml`，填入 `database_id`
3. 设置环境变量：`G_CLIENT_ID` / `G_CLIENT_SECRET` / `JWT_SECRET` / `INIT_TABLE=true` / `ENABLE_CACHE=true`（在 CF Dashboard 或 wrangler 命令配置）
4. `pnpm deploy`

### 8.3 binding 一致性

代码中 [nitro.config.ts](file:///Users/fh/Develop/trae/newsnow-1/nitro.config.ts) 写死 `bindingName: "NEWSNOW_DB"`，wrangler.toml 的 `binding = "NEWSNOW_DB"` 必须与之完全一致，否则 D1 客户端拿不到数据库实例。

### 8.4 unenv alias

CF Workers 环境不支持 `safer-buffer`，配置 `unenv.alias: { "safer-buffer": "node:buffer" }` 把 import 重定向到 Node 内建 buffer。

---

## 9. Vercel 部署

**preset**：`vercel-edge`（Vercel Edge Functions）

**关键限制**：`nitroOption.database = undefined`，**无默认 DB**，需用户自配。可选方案（参考 [db0 connectors](https://db0.unjs.io/connectors)）：

- Turso（libSQL）
- Supabase（PostgreSQL）
- PlanetScale（MySQL）
- Neon（PostgreSQL）

**步骤**：

1. 在 Vercel 项目设置 `VERCEL=1` 环境变量
2. 配置外部 DB（按所选 connector 文档）
3. 修改 [nitro.config.ts](file:///Users/fh/Develop/trae/newsnow-1/nitro.config.ts) 的 `VERCEL` 分支，加回 `database` 配置
4. 设置其他环境变量（同 §11）
5. Push 到 Vercel 连接的 Git 仓库，自动部署

---

## 10. Node 自托管

```bash
# 1. 构建
pnpm build

# 2. 配置环境变量
cp example.env.server .env.server
# 编辑 .env.server

# 3. 启动
pnpm start
# = node --env-file .env.server dist/output/server/index.mjs
```

**产物结构**：

```
dist/output/
├── public/      # 前端静态资源 + swx.js + manifest.webmanifest
└── server/
    └── index.mjs  # Nitro 服务端入口
```

**反向代理**：建议用 Nginx/Caddy 反代 `:4444`，提供 HTTPS 与域名。

---

## 11. 环境变量速查

来源：[example.env.server](file:///Users/fh/Develop/trae/newsnow-1/example.env.server)。

| 变量 | 类型 | 用途 | 必填场景 |
|---|---|---|---|
| `G_CLIENT_ID` | string | GitHub OAuth client id | 启用登录 |
| `G_CLIENT_SECRET` | string | GitHub OAuth client secret | 启用登录 |
| `JWT_SECRET` | string | HS256 签名密钥（≥32 字符推荐） | 启用登录 |
| `INIT_TABLE` | "true" \| "false" | 启动时自动建表 | 首次部署设 true |
| `ENABLE_CACHE` | "true" \| "false" | 启用后端缓存（Cache 类） | 推荐 true |
| `PRODUCTHUNT_API_TOKEN` | string | Product Hunt API token | 启用 producthunt 源 |

**默认行为**：

- 未配置 `G_CLIENT_ID` → [server/middleware/auth.ts](file:///Users/fh/Develop/trae/newsnow-1/server/middleware/auth.ts) 返回 506，前端 `enableLoginAtom` 为 false，登录按钮隐藏
- `INIT_TABLE=true` → 启动时执行 `Cache.init()` + `UserTable.init()` 建表 SQL

---

## 12. pnpm patch 与依赖治理

### 12.1 [patches/dayjs.patch](file:///Users/fh/Develop/trae/newsnow-1/patches/dayjs.patch) — dayjs duration 插件补丁

补丁修改 3 处：

1. **`MILLISECONDS_A_MONTH`**：从 `MILLISECONDS_A_YEAR / 12`（≈30.4 天）改为 `MILLISECONDS_A_DAY * 30`（30 天整），让月时长计算更可预测
2. **`seconds` 精度**：去掉 `Math.round(seconds * 1000) / 1000`，避免毫秒级四舍五入丢失
3. **`add` / `subtract` 简化**：原 `manipulateDuration` 逐字段 add，改为 `value.asMilliseconds()` 一次性 add
4. **`-0` 修复**：`base || 0` 改为 `base === 0 ? 0 : base`，区分 `0` 与 `-0`

**应用方式**：[package.json](file:///Users/fh/Develop/trae/newsnow-1/package.json) `pnpm.patchedDependencies: { "dayjs": "patches/dayjs.patch" }`

### 12.2 `onlyBuiltDependencies` — 原生包白名单

```json
"onlyBuiltDependencies": [
  "@napi-rs/pinyin",
  "@parcel/watcher",
  "@swc/core",
  "esbuild",
  "better-sqlite3",
  "sharp",
  "simple-git-hooks",
  "unrs-resolver",
  "workerd"
]
```

**用途**：pnpm 默认不执行依赖包的 `postinstall` 脚本（安全考虑），白名单内的包允许编译 native binding。

**新增原生依赖时**：必须加入此列表，否则 `pnpm install` 后无法正常工作。

### 12.3 `resolutions` — 全局版本锁定

```json
"resolutions": {
  "cross-spawn": ">=7.0.6",
  "dayjs": "1.11.13",
  "db0": "^0.3.4",
  "nitropack": "npm:nitro-go@0.0.3",
  "picomatch": "^4.0.3",
  "react": "^19.0.4",
  "vite": "^7.3.1"
}
```

要点：

- `nitropack: npm:nitro-go@0.0.3` — **关键替换**：用作者的 fork 版替换官方 nitro，解决 CF Pages preset 兼容性问题
- `dayjs: 1.11.13` — 配合 patch 锁定版本
- `react / vite` — 强制对齐主版本，避免子依赖引入低版本

### 12.4 `overrides` — h3 nightly

```json
"overrides": {
  "vite-plugin-with-nitro>h3": "npm:h3-nightly@1.15.4-20250730-094032-325a62b",
  "nitro-go>h3": "npm:h3-nightly@1.15.4-20250730-094032-325a62b"
}
```

**原因**：`vite-plugin-with-nitro` 与 `nitro-go` 依赖的 h3 稳定版有 bug，用 nightly 修复版替换。

### 12.5 `simple-git-hooks` + `lint-staged`

```json
"simple-git-hooks": {
  "pre-commit": "npx lint-staged"
},
"lint-staged": {
  "*": "eslint --fix"
}
```

- `prepare` 脚本执行 `simple-git-hooks` 安装 hook
- pre-commit 对所有暂存文件执行 `eslint --fix`
- eslint 配置：[eslint.config.mjs](file:///Users/fh/Develop/trae/newsnow-1/eslint.config.mjs) — 基于 `@ourongxing/eslint-config` + `react` 插件

---

## 13. TypeScript 配置矩阵

来源：[tsconfig.json](file:///Users/fh/Develop/trae/newsnow-1/tsconfig.json) / [tsconfig.base.json](file:///Users/fh/Develop/trae/newsnow-1/tsconfig.base.json) / [tsconfig.app.json](file:///Users/fh/Develop/trae/newsnow-1/tsconfig.app.json) / [tsconfig.node.json](file:///Users/fh/Develop/trae/newsnow-1/tsconfig.node.json)。

| 文件 | 作用 | include | paths |
|---|---|---|---|
| `tsconfig.json` | 项目引用根 | — | — |
| `tsconfig.base.json` | 通用配置（ES2020 / strict / bundler） | — | — |
| `tsconfig.app.json` | 前端编译 | `src` / `shared` / `imports.app.d.ts` | `~/*` → `src/*` / `@shared/*` → `shared/*` |
| `tsconfig.node.json` | 后端 + 脚本 + 配置编译 | `server` / `*.config.*` / `shared` / `test` / `scripts` / `tools` / `dist/.nitro/types` | `#/*` → `server/*` / `@shared/*` → `shared/*` |

**关键差异**：

- 前端 `lib: ["ES2020", "DOM", "DOM.Iterable"]`，后端 `lib: ["ES2020"]`（无 DOM）
- 前端 `jsx: "react-jsx"`，后端无 JSX
- 后端 include `dist/.nitro/types`（Nitro 生成的类型）

---

## 14. 测试配置

来源：[vitest.config.ts](file:///Users/fh/Develop/trae/newsnow-1/vitest.config.ts)。

```ts
test: {
  globals: true,
  environment: "node",
  include: ["server/**/*.test.ts", "shared/**/*.test.ts", "test/**/*.test.ts"],
},
plugins: [
  unimport.vite({
    presets: [{ package: "h3", ignore: [/^[A-Z]/, r => r === "use"] }],
    dirs: ["server/utils", "shared"],
  }),
],
```

要点：

- 测试文件位置：与源码同目录（如 [server/utils/date.test.ts](file:///Users/fh/Develop/trae/newsnow-1/server/utils/date.test.ts)）或 `test/` 目录
- `environment: "node"` — 服务端逻辑测试
- `unimport` 插件注入 h3 自动 import（与 Nitro 运行时一致）
- 现有测试：`server/utils/date.test.ts`（parseRelativeDate）+ `test/common.test.ts`

---

## 15. CI/CD

### 15.1 [.github/workflows/docker.yml](file:///Users/fh/Develop/trae/newsnow-1/.github/workflows/docker.yml) — Docker 镜像发布

**触发**：push `v*` tag 或 `workflow_dispatch`

**步骤**：

1. checkout 代码
2. `docker/setup-qemu-action` — 多架构支持
3. `docker/setup-buildx-action` — Buildx
4. login `ghcr.io`（用 `GITHUB_TOKEN`）
5. `docker/metadata-action` — 提取 tags/labels
6. `docker/build-push-action` — 构建 `linux/amd64` + `linux/arm64`，push 到 `ghcr.io/ourongxing/newsnow`

### 15.2 [.github/workflows/release.yml](file:///Users/fh/Develop/trae/newsnow-1/.github/workflows/release.yml) — Release Notes 生成

**触发**：push `main` 或 `v*` tag

**步骤**：`changelogithub` 自动生成 changelog 并创建 GitHub Release

### 15.3 发布流程

```bash
# 1. 本地 bump version（创建 tag 并 push）
pnpm release
# = bumpp

# 2. GitHub Actions 自动触发：
#    - docker.yml: 构建并 push 镜像到 ghcr.io
#    - release.yml: 生成 changelog
```

---

## 16. 构建流水线全景

```mermaid
graph LR
    Dev[开发者 pnpm dev/build] --> Pre[presource]
    Pre --> Fav[scripts/favicon.ts<br/>下载 47 源 favicon]
    Pre --> Src[scripts/source.ts<br/>genSources + git log]
    Src --> SJ[shared/sources.json]
    Src --> PJ[shared/pinyin.json]
    Src --> US[shared/updated-sources.ts]
    Fav --> Icons[public/icons/*.png]

    Dev --> Vite[vite build]
    Vite --> TR[TanStack Router 生成 routeTree.gen]
    Vite --> Uni[unimport 注入自动 import]
    Vite --> Uno[UnoCSS 处理]
    Vite --> SWC[react-swc 编译 JSX]
    Vite --> PWA[vite-plugin-pwa 生成 swx.js]
    Vite --> Nitro[vite-plugin-with-nitro<br/>编译服务端]
    Nitro --> RP[RollopGlob 装配 47 源]

    Vite --> Out[dist/output/]
    Out --> Pub[public/<br/>前端静态资源 + swx.js]
    Out --> Ser[server/index.mjs<br/>Nitro 服务端入口]

    Ser --> Deploy{部署方式}
    Deploy -->|CF_PAGES=1| CFP[Cloudflare Pages<br/>+ D1]
    Deploy -->|VERCEL=1| Vercel[Vercel Edge<br/>+ 用户自配 DB]
    Deploy -->|默认| Node[Node 自托管<br/>better-sqlite3]
    Deploy -->|BUN=1| Bun[Bun 运行时<br/>bun:sqlite]
    Deploy -->|Docker| Dock[Docker 容器<br/>GHCR 镜像]
```

---

## 17. 相关文档交叉引用

- Nitro API 契约 → [03-backend.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/03-backend.md)
- 47 源体系 → [04-data-sources.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/04-data-sources.md)
- 缓存与数据库 → [05-cache-and-state.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/05-cache-and-state.md)
- OAuth/JWT 环境变量 → [06-auth-and-sync.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/06-auth-and-sync.md)
- 关键流程时序（含 presource） → [09-key-flows.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/09-key-flows.md)
- 扩展开发指南 → [10-extension-guide.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/10-extension-guide.md)
