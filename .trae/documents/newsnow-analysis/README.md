# NewsNow 仓库分析文档集 / NewsNow Repository Analysis

> 一份对 [ourongxing/newsnow](https://github.com/ourongxing/newsnow) 仓库的彻底分析文档集，覆盖架构、前端、后端、数据源、缓存、认证、构建、扩展等所有维度。

---

## 项目摘要

**NewsNow** 是一个基于 React 19 + Nitro 的 PWA 新闻聚合阅读器（v0.0.41，MIT 协议，~21k★），汇集 47+ 中文 / 国际新闻源（微博 / 知乎 / 哔哩哔哩 / GitHub Trending / Hacker News 等）。核心特性：响应式 UI、暗黑模式、可拖拽排序、跨设备同步、PWA 离线可用、多平台部署（Cloudflare Pages / Vercel / Node / Bun / Docker）。技术栈亮点：TanStack Router 文件路由 + Jotai 原子状态 + TanStack Query 数据获取 + UnoCSS 原子化 CSS + Framer Motion 动画 + Atlaskit Pragmatic DnD 拖拽；后端用 Nitro 嵌入 Vite，db0 抽象多数据库，JWT 鉴权 + GitHub OAuth。

---

## 顶层系统总览

```mermaid
graph LR
    User[用户浏览器] --> SW[Service Worker<br/>swx.js]
    SW --> FE[React 19 SPA<br/>TanStack Router + Jotai + Query]
    FE -->|fetch /api/*| API[Nitro API<br/>h3 + Middleware]
    API --> Cache[Cache 类<br/>db0 抽象]
    Cache --> DB[(数据库)]
    API --> Getter[47 源 Getter<br/>glob 自动装配]
    Getter --> External[外部 API / RSS / RSSHub]

    subgraph 多 preset 部署
        DB -->|node-server| SQLite[(better-sqlite3)]
        DB -->|CF_PAGES| D1[(Cloudflare D1)]
        DB -->|BUN| BunSQLite[(bun:sqlite)]
        DB -->|VERCEL| ExternalDB[(用户自配)]
    end
```

---

## 文档导航

| # | 文档 | 一句话摘要 |
|---|---|---|
| 00 | [overview](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/00-overview.md) | 项目总览 / 技术栈 mindmap / 启动命令 / 环境变量 / 目录树 |
| 01 | [architecture](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/01-architecture.md) | C4 L1/L2 架构 / 模块依赖图 / 6 项关键设计决策 |
| 02 | [frontend](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/02-frontend.md) | React 19 SPA / 路由 / Jotai 状态 / TanStack Query / Hooks / 组件树 / UnoCSS / PWA |
| 03 | [backend](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/03-backend.md) | Nitro / API 路由契约 / Middleware / db0 / getters glob 装配 |
| 04 | [data-sources](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/04-data-sources.md) | 三段式架构 / 四工厂 + proxySource / 47 源分类矩阵 / 6 个典型源深度剖析 |
| 05 | [cache-and-state](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/05-cache-and-state.md) | interval/TTL/latest 三参数缓存决策 / 双层缓存 / 失败回退 |
| 06 | [auth-and-sync](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/06-auth-and-sync.md) | GitHub OAuth / JWT / Middleware 三态 / useSync 双向同步 / 冲突解决 |
| 07 | [build-and-deploy](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/07-build-and-deploy.md) | Vite 插件链 / Nitro 多 preset / Docker / CF Pages / Vercel / pnpm patch / CI/CD |
| 08 | [shared-types-and-metadata](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/08-shared-types-and-metadata.md) | SourceID 类型魔术 / 9 column / metadata 装配算法 / typeSafeObject 工具 |
| 09 | [key-flows](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/09-key-flows.md) | 8 张关键流程 sequenceDiagram 集中呈现（冷启动 / 切换 / 刷新 / 登录 / 同步 / SW / presource） |
| 10 | [extension-guide](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/10-extension-guide.md) | 新增源 6 步法 / 新增 column / API / PWA / 依赖治理 / 测试 / Checklist |

---

## 推荐阅读顺序

### 入门路径（建立全貌）

```
00 overview → 01 architecture → 02 frontend + 03 backend（并行）→ 04 data-sources → 09 key-flows
```

### 部署者路径

```
00 overview → 07 build-and-deploy → 10 extension-guide（仅看 §6 添加依赖）
```

### 二次开发者路径

```
00 overview → 01 architecture → 04 data-sources → 08 shared-types-and-metadata → 10 extension-guide → 09 key-flows
```

### 调试缓存路径

```
05 cache-and-state → 09 key-flows（§3 单源刷新 / §4 entire 查询）
```

### 调试登录 / 同步路径

```
06 auth-and-sync → 09 key-flows（§5 登录 / §6 跨设备同步）
```

### 完整通读路径（推荐）

```
00 → 01 → 02 → 03 → 04 → 05 → 06 → 07 → 08 → 09 → 10
```

---

## 关键架构亮点

1. **47 源自动 glob 装配**：自定义 [RollopGlob](file:///Users/fh/Develop/trae/newsnow-1/tools/rollup-glob.ts) Rollup 插件实现 `import * as x from "glob:./sources/{*.ts,**/index.ts}"`，新增源无需手写 import，编译期自动生成 [server/glob.d.ts](file:///Users/fh/Develop/trae/newsnow-1/server/glob.d.ts) 类型声明。

2. **三参数缓存决策算法**：[server/api/s/index.ts](file:///Users/fh/Develop/trae/newsnow-1/server/api/s/index.ts) 用 `interval`（源级 2-60min 新鲜度）+ `TTL`（全局 30min 硬过期）+ `latest`（登录用户强制刷新）三分支判定，配合 stale-while-revalidate 模式兼顾性能与实时性。

3. **双层缓存架构**：前端 `cacheSources` Map + TanStack Query（`staleTime: Infinity`）+ 后端 SQL Cache，配合 `refetchSources` Set 一次性强制刷新标记，避免重复请求。

4. **多 preset 一码多端**：[nitro.config.ts](file:///Users/fh/Develop/trae/newsnow-1/nitro.config.ts) 通过 env 变量（VERCEL / CF_PAGES / BUN）切换 preset 与 db0 connector，一份代码适配 Cloudflare Pages + D1 / Vercel Edge / Node + better-sqlite3 / Bun + bun:sqlite / Docker。

5. **URL query 替代 Cookie 的 token 注入**：因 Nitro 在 CF Pages 上 setCookie 有 bug，[index.html](file:///Users/fh/Develop/trae/newsnow-1/index.html) 内联脚本把 OAuth 回跳的 `?login=1&user=...&jwt=...` 写入 localStorage 并 `history.replaceState` 清 URL，规避 Cookie 限制 + 防止 token 泄露到 referer。

6. **SourceID 条件类型魔术**：[shared/types.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/types.ts) 用分布式条件类型自动展开 `sub` 子源为 `${Key}-${SubKey}` 形式，同时过滤 `disable: true` 的源，让 `SourceID` 在编译期精确反映可用源集合，避免运行时错配。

---

## 可改进点

1. **`vite-plugin-with-nitro` + `nitro-go` 替换包依赖作者 fork**：[package.json](file:///Users/fh/Develop/trae/newsnow-1/package.json) `resolutions.nitropack: npm:nitro-go@0.0.3` 用作者 fork 替换官方 nitro，并 `overrides` 把 h3 替换为 h3-nightly。长期存在与上游同步风险，建议持续关注官方 nitro 是否修复 CF Pages preset 兼容性问题后回归。

2. **`cacheSources` Map 与 TanStack Query 双层状态偶有不一致**：[src/utils/data.ts](file:///Users/fh/Develop/trae/newsnow-1/src/utils/data.ts) 的 `cacheSources` Map 与 TanStack Query 的内部缓存各存一份，已用 `refetchSources` Set 一次性标记缓解，但抽象层面可考虑统一为单数据源（如把 `cacheSources` 改造为 Query 的 `queryClient.getQueryData` 包装）。

---

## 文档统计

| 维度 | 数量 |
|---|---|
| 文档总数 | 11 篇正文 + 本 README |
| Mermaid 图总数 | ~30 张（架构图 / 流程图 / 时序图 / 状态图 / 思维导图） |
| 源码文件引用 | 60+ 个 `file:///` 链接 |
| 覆盖源码模块 | shared / server / src / scripts / tools / 配置文件 / CI/CD |
| 覆盖源数 | 47 个数据源（分类矩阵 + 6 个深度剖析） |

---

## 元信息

- **分析对象**：[ourongxing/newsnow](https://github.com/ourongxing/newsnow)（v0.0.41）
- **分析产出位置**：[.trae/documents/newsnow-analysis/](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/)
- **文档语言**：中文正文 + 英文技术名词（中英混合）
- **图表格式**：内嵌 Mermaid（GitHub Markdown 原生渲染）
- **链接格式**：`file:///` 绝对路径，IDE 内可直接点击跳转
