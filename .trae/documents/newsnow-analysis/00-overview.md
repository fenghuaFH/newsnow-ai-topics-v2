# 00 · 项目总览 / Project Overview

> [ourongxing/newsnow](https://github.com/ourongxing/newsnow) · v0.0.41 · MIT · ~21k★
> "Elegant reading of real-time and hottest news" — 聚合 47+ 中文/国际新闻热榜的实时阅读 PWA。

---

## 1. 一句话定位

NewsNow 是一个**前后端单仓、可在 Cloudflare Pages / Vercel / Node / Bun / Docker 多平台部署**的轻量新闻聚合 PWA：前端 React 19 SPA，后端 Nitro 服务端，通过自实现的"源工厂 + 缓存层 + 双时间判定"机制聚合 47+ 站点的热榜/实时新闻，支持 GitHub OAuth 登录与跨设备收藏同步。

## 2. 核心特性（来自 [README.md](file:///Users/fh/Develop/trae/newsnow-1/README.md)）

| # | 特性 | 实现位置 |
|---|---|---|
| 1 | Clean and elegant UI design | [src/components/](file:///Users/fh/Develop/trae/newsnow-1/src/components/) + [uno.config.ts](file:///Users/fh/Develop/trae/newsnow-1/uno.config.ts) |
| 2 | Real-time updates on trending news | [server/api/s/index.ts](file:///Users/fh/Develop/trae/newsnow-1/server/api/s/index.ts) |
| 3 | GitHub OAuth login with data synchronization | [server/api/oauth/github.ts](file:///Users/fh/Develop/trae/newsnow-1/server/api/oauth/github.ts) + [src/hooks/useSync.ts](file:///Users/fh/Develop/trae/newsnow-1/src/hooks/useSync.ts) |
| 4 | 30-minute default cache duration (logged-in users can force refresh) | [shared/consts.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/consts.ts) `TTL = 30 * 60 * 1000` |
| 5 | Adaptive scraping interval (minimum 2 minutes) | [shared/pre-sources.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/pre-sources.ts) `Time.Realtime = 2 * 60 * 1000` |
| 6 | MCP server support | 独立 npm 包 `newsnow-mcp-server`，通过 `BASE_URL` 调用本仓 API |

## 3. 技术栈

### 3.1 技术栈思维导图

```mermaid
mindmap
  root((NewsNow))
    Frontend
      React 19
      TanStack Router 1.163 file-based
      TanStack Query 5.91
      Jotai 2.18 state
      UnoCSS 66 presetWind3
      Framer Motion 12 animation
      Atlaskit DnD pragmatic
      cmdk Command palette
      OverlayScrollbars
      PWA vite-plugin-pwa
    Backend
      Nitro via vite-plugin-with-nitro
      h3 1.15 HTTP framework
      db0 0.3 multi-DB
        better-sqlite3 default
        cloudflare-d1 CF Pages
        bun-sqlite Bun
      jose 6.1 JWT
      ofetch 1.5 HTTP client
      cheerio 1.2 HTML parse
      fast-xml-parser 5.4 RSS
      iconv-lite 0.7 GB2312
      uncrypto WebCrypto
    Shared
      TypeScript 5.9 strict
      defu defaults merge
      dayjs 1.11 patched
      consola logger
    Build
      Vite 7.3
      pnpm 10.30
      tsx scripts
      unimport auto-imports
      fast-glob
      bumpp release
      simple-git-hooks
      lint-staged
      vitest 4
    Deploy
      Cloudflare Pages primary
      Vercel Edge
      Node 20 server
      Bun runtime
      Docker multi-arch
```

### 3.2 依赖速查（关键项，[package.json](file:///Users/fh/Develop/trae/newsnow-1/package.json)）

| 类别 | 包 | 用途 |
|---|---|---|
| 路由 | `@tanstack/react-router` | 文件式路由 + 类型安全 |
| 数据 | `@tanstack/react-query` | 服务端状态（缓存/重试） |
| 状态 | `jotai` + `atomWithStorage` | 客户端状态 + localStorage 持久化 |
| 拖拽 | `@atlaskit/pragmatic-drag-and-drop` + `hitbox` + `auto-scroll` | 列表排序 |
| 动画 | `framer-motion` + `@formkit/auto-animate` | 进出场/列表过渡 |
| HTTP | `ofetch`（FE/BE 共用 `$fetch`） | 统一 fetch 抽象 |
| 加密 | `jose` + `uncrypto` + `md5` | JWT + WebCrypto + 兼容 |
| DB | `db0` + `better-sqlite3` | 多 DB 抽象 + SQLite 驱动 |
| 解析 | `cheerio` + `fast-xml-parser` + `iconv-lite` | HTML / RSS / 编码 |
| 构建 | `vite` + `vite-plugin-with-nitro` + `vite-plugin-pwa` | 一体化构建链 |

### 3.3 pnpm 关键配置

- `pnpm.overrides`: `nitropack` 替换为 `nitro-go@0.0.3`，`vite-plugin-with-nitro>h3` 替换为 `h3-nightly`（nightly 修复）
- `pnpm.resolutions`: 锁定 `react@^19.0.4`、`vite@^7.3.1`、`dayjs@1.11.13`、`db0@^0.3.4`
- `pnpm.patchedDependencies`: `dayjs` 补丁（`patches/dayjs.patch`）
- `pnpm.onlyBuiltDependencies`: 列出 8 个需要 native build 的包（`@napi-rs/pinyin` / `better-sqlite3` / `sharp` 等）

## 4. 本地启动

> 要求 Node.js >= 20

```bash
corepack enable          # 启用 pnpm
pnpm i                   # 安装依赖
pnpm dev                 # 开发服务器（先跑 presource 再启 vite）
```

`presource` 脚本（[scripts/favicon.ts](file:///Users/fh/Develop/trae/newsnow-1/scripts/favicon.ts) + [scripts/source.ts](file:///Users/fh/Develop/trae/newsnow-1/scripts/source.ts)）会在启动前：

1. 为每个源下载 favicon 到 `public/icons/{id}.png`（仅当缺失时）
2. 由 `shared/pre-sources.ts` 生成 `shared/sources.json`
3. 生成 `shared/pinyin.json`（用于搜索）
4. 生成 `shared/updated-sources.ts`（基于 git log 推断最近更新的源）

## 5. 环境变量（[example.env.server](file:///Users/fh/Develop/trae/newsnow-1/example.env.server)）

```env
G_CLIENT_ID=           # GitHub OAuth App Client ID
G_CLIENT_SECRET=       # GitHub OAuth App Client Secret
JWT_SECRET=            # JWT 签名密钥（通常与 Client Secret 相同）
INIT_TABLE=true        # 首次运行必须 true，建表后可关闭
ENABLE_CACHE=true      # 是否启用缓存
PRODUCTHUNT_API_TOKEN= # 可选，ProductHunt GraphQL API token
```

> 缺失 `G_CLIENT_ID` / `G_CLIENT_SECRET` / `JWT_SECRET` 任一，登录功能自动禁用（middleware 返回 506）。

## 6. 目录树速查

```
newsnow/
├── src/                    # 前端 React 19 SPA
│   ├── main.tsx            # 入口
│   ├── routes/             # __root / index / c.$column
│   ├── components/         # column / common / header / footer / navbar
│   ├── hooks/              # 11 个 hook
│   ├── atoms/              # Jotai state
│   ├── utils/  styles/
├── server/                 # 后端 Nitro
│   ├── api/                # latest / login / enable-login / oauth / s / me
│   ├── database/           # cache.ts / user.ts
│   ├── middleware/auth.ts  # JWT 校验
│   ├── sources/            # 47 个源 + cls/ coolapk/ 子目录
│   ├── utils/              # fetch / source / rss2json / crypto / date / base64 / logger
│   ├── getters.ts          # glob 装配源
│   └── glob.d.ts           # glob 类型声明
├── shared/                 # 前后端共享
│   ├── types.ts  pre-sources.ts  sources.ts  sources.json
│   ├── metadata.ts  consts.ts  utils.ts  type.util.ts  verify.ts
│   ├── updated-sources.ts  pinyin.json  dir.ts
├── tools/rollup-glob.ts    # 自定义 Rollup 插件
├── scripts/                # favicon.ts / source.ts (presource)
├── patches/dayjs.patch
├── test/  public/  screenshots/  .github/
├── nitro.config.ts  vite.config.ts  uno.config.ts  pwa.config.ts
├── Dockerfile  docker-compose*.yml
└── package.json  tsconfig*.json  eslint.config.mjs  vitest.config.ts
```

## 7. 部署方式概览

详见 [07-build-and-deploy.md](./07-build-and-deploy.md)。一句话总结：

| 平台 | preset | DB | 命令 |
|---|---|---|---|
| Cloudflare Pages（推荐） | `cloudflare-pages` | D1（binding `NEWSNOW_DB`） | `pnpm deploy` |
| Vercel | `vercel-edge` | 用户自配 | 由 Vercel 接管 |
| Node | `node-server` | better-sqlite3 | `pnpm build && pnpm start` |
| Bun | `bun` | bun-sqlite | `BUN=1 pnpm build` |
| Docker | `node-server` | better-sqlite3 + volume | `docker compose up` |

## 8. 阅读路径建议

- 第一次：先读 [01-architecture.md](./01-architecture.md) 建立全局观 → 跳读 [04-data-sources.md](./04-data-sources.md) 看核心机制 → 看 [09-key-flows.md](./09-key-flows.md) 的时序图串起来
- 二次阅读：按编号顺序通读
- 想扩展：直接看 [10-extension-guide.md](./10-extension-guide.md)
