# 09 · 关键流程时序图集 / Key Flow Sequence Diagrams

> 把前 8 篇文档中分散的关键流程集中为 8 张 sequenceDiagram，便于通读与回顾。每张图标注 lifeline 来源与关键决策点。

**Lifeline 缩写约定**：

| 缩写 | 含义 | 主要文件 |
|---|---|---|
| Browser | 用户浏览器 | — |
| SW | Service Worker | [pwa.config.ts](file:///Users/fh/Develop/trae/newsnow-1/pwa.config.ts) 生成的 `swx.js` |
| HTML | index.html | [index.html](file:///Users/fh/Develop/trae/newsnow-1/index.html) |
| main | 应用入口 | [src/main.tsx](file:///Users/fh/Develop/trae/newsnow-1/src/main.tsx) |
| Root | 根布局 | [src/routes/__root.tsx](file:///Users/fh/Develop/trae/newsnow-1/src/routes/__root.tsx) |
| Atom | Jotai atoms | [src/atoms/](file:///Users/fh/Develop/trae/newsnow-1/src/atoms/) |
| Query | TanStack Query | [src/hooks/query.ts](file:///Users/fh/Develop/trae/newsnow-1/src/hooks/query.ts) |
| Card | 源卡片组件 | [src/components/column/card.tsx](file:///Users/fh/Develop/trae/newsnow-1/src/components/column/card.tsx) |
| API | Nitro API | [server/api/](file:///Users/fh/Develop/trae/newsnow-1/server/api/) |
| MW | Middleware | [server/middleware/auth.ts](file:///Users/fh/Develop/trae/newsnow-1/server/middleware/auth.ts) |
| Cache | 后端缓存类 | [server/database/cache.ts](file:///Users/fh/Develop/trae/newsnow-1/server/database/cache.ts) |
| Getter | 源抓取函数 | [server/sources/](file:///Users/fh/Develop/trae/newsnow-1/server/sources/) |
| DB | 数据库（D1/SQLite） | — |

---

## 1. 应用冷启动流程 / Cold Start

**解读**：浏览器加载 [index.html](file:///Users/fh/Develop/trae/newsnow-1/index.html) 时，先执行一段内联脚本：若 URL 含 `login`/`user`/`jwt` 三个 query（OAuth 回跳场景），就写入 localStorage 并用 `history.replaceState` 清掉 URL，避免 token 泄露到 referer。随后 [src/main.tsx](file:///Users/fh/Develop/trae/newsnow-1/src/main.tsx) 创建 `QueryClient` + `Router`，挂载 `RouterProvider`。根布局 [src/routes/__root.tsx](file:///Users/fh/Develop/trae/newsnow-1/src/routes/__root.tsx) 触发 `useOnReload` / `useSync` / `usePWA` 三个副作用，`enableLoginAtom` 的 `onMount` 异步探测 `/api/enable-login`。`primitiveMetadataAtom` 首次读取时从 localStorage 反序列化并经 `verifyPrimitiveMetadata` + `preprocessMetadata` 校验合并。Service Worker 在 dev 默认关闭，仅 `SW_DEV=true` 时启用。

```mermaid
sequenceDiagram
    participant Browser
    participant HTML as index.html
    participant SW
    participant main as main.tsx
    participant Root as __root.tsx
    participant Atom
    participant API

    Browser->>HTML: GET /
    HTML->>HTML: 检测 URL ?login&user&jwt
    Note over HTML: 命中则 localStorage.setItem<br/>history.replaceState 清 URL
    HTML->>main: <script type=module src=/src/main.tsx>
    main->>main: new QueryClient() + createRouter(routeTree)
    main->>Root: ReactDOM.createRoot.render(RouterProvider)
    Root->>Atom: 首次读 primitiveMetadataAtom
    Atom->>Atom: localStorage.getItem("metadata")<br/>verifyPrimitiveMetadata
    Atom->>Atom: preprocessMetadata 合并兼容字段
    Root->>Root: useOnReload() / useSync() / usePWA()
    Root->>API: enableLoginAtom.onMount → GET /api/enable-login
    API-->>Atom: { enable: boolean, url: string }
    Root->>Root: 渲染 <Outlet/> → index.tsx 或 c.$column.tsx
    SW->>SW: 注册（仅 SW_DEV=true）
```

---

## 2. Column 切换流程 / Column Switch

**解读**：用户点击 Header 中的列标签触发 `<Link to="/c/$column">`，TanStack Router 解析后更新 URL。`c.$column.tsx` 的 `beforeLoad` 校验 `$column` 是否在 `fixedColumnIds`（focus/hottest/realtime/updated）内，否则 `redirect("/")`。组件读 `currentColumnIDAtom` 并通过 `currentSourcesAtom` 派生：focus 列返回 `focusSourcesAtom`，hottest/realtime 列从 `metadata[column].sources` 取并按 `type` 过滤，updated 列取 `updatedSourceIds`，普通列按 `column === k` 过滤。每个源对应一个 `<Card>` 组件，挂载时通过 `useQuery({ queryKey: ['s', id], queryFn: ... })` 发起请求。`staleTime: Infinity` 让 TanStack Query 在内存缓存内永不过期，只在显式 `refetch` 时重取。

```mermaid
sequenceDiagram
    participant User
    participant Router as TanStack Router
    participant Route as c.$column.tsx
    participant Atom
    participant Card as card.tsx
    participant Query as TanStack Query
    participant API

    User->>Router: 点击 <Link to="/c/hottest">
    Router->>Route: beforeLoad 校验 $column ∈ fixedColumnIds
    alt 非法 column
        Route->>Router: redirect("/")
    else 合法
        Route->>Atom: setCurrentColumnIDAtom("hottest")
        Atom->>Atom: currentSourcesAtom 派生<br/>metadata.hottest.sources
        Atom-->>Card: sources: SourceID[]
        loop 每个 SourceID
            Card->>Query: useQuery({ queryKey: ['s', id] })
            Query->>Query: 命中内存缓存? (staleTime: Infinity)
            alt 命中
                Query-->>Card: 立即返回缓存数据
            else 未命中
                Card->>API: GET /api/s?id=xxx
                API-->>Card: { data: NewsItem[], updated: number }
                Query->>Query: 写入 cacheSources Map
            end
        end
    end
```

---

## 3. 单源刷新流程 / Single Source Refresh

**解读**：`Card` 调用 `useUpdateQuery(id)` 返回的 `refresh` 函数触发刷新。`useRefetch` 先检查 `jwtAtom`：未登录则只走前端 `queryClient.refetchQueries`（受 `staleTime: Infinity` 限制，本质等同强制重取）；已登录则把 `id` 加入 `refetchSources` Set 并附加 `?latest=true` query。后端 [server/api/s/index.ts](file:///Users/fh/Develop/trae/newsnow-1/server/api/s/index.ts) 执行三参数决策（详见 [05-cache-and-state.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/05-cache-and-state.md)）：

1. `latest=true` 且登录 → 跳过缓存，直接调 getter
2. `Date.now() - updated < interval` → 命中新鲜缓存，直接返回
3. `Date.now() - updated < TTL` → 命中过期缓存，先返回后异步刷新（stale-while-revalidate）
4. 否则 → 调 getter，写入 Cache 后返回

getter 抛错时 `Cache.get(id)` 回退到旧缓存，仍失败则返回 500。CF 环境用 `waitUntil` 把 `Cache.set` 放到响应后异步执行，避免阻塞返回。

```mermaid
sequenceDiagram
    participant Card
    participant Refetch as useRefetch
    participant Query
    participant API as api/s/index.ts
    participant MW as auth.ts
    participant Cache
    participant Getter

    Card->>Refetch: refresh(id)
    alt 未登录
        Refetch->>Query: queryClient.refetchQueries(['s', id])
        Query->>API: GET /api/s?id=xxx
    else 已登录
        Refetch->>Refetch: refetchSources.add(id)
        Refetch->>Query: refetchQueries(['s', id, latest])
        Query->>API: GET /api/s?id=xxx&latest=true
    end
    API->>MW: 验证 JWT (若有)
    MW-->>API: event.context.user 或 401
    API->>Cache: Cache.get(id)
    Cache-->>API: { data, updated } 或 null
    alt latest=true 且登录
        API->>Getter: getters[id]()
        Getter-->>API: NewsItem[]
        API->>Cache: Cache.set(id, data) [CF: waitUntil]
    else Date.now()-updated < interval
        Note over API: 命中新鲜缓存，直接返回
    else Date.now()-updated < TTL (30min)
        API-->>Card: 旧缓存（stale-while-revalidate）
        API->>Getter: 异步 getters[id]()
        Getter-->>API: NewsItem[]
        API->>Cache: Cache.set(id, data) [waitUntil]
    else 完全过期
        API->>Getter: getters[id]()
        alt Getter 成功
            Getter-->>API: NewsItem[]
            API->>Cache: Cache.set(id, data)
            API-->>Card: { data, updated }
        else Getter 失败
            API->>Cache: Cache.get(id) 旧缓存回退
            Cache-->>API: 旧 data
            API-->>Card: 旧缓存（带降级标记）
        end
    end
```

---

## 4. 批量 entire 查询流程 / Batch Entire Query

**解读**：`Card` 挂载时调用 `useEntireQuery`（[src/hooks/query.ts](file:///Users/fh/Develop/trae/newsnow-1/src/hooks/query.ts)），`staleTime: 3min`。该 hook 把当前 column 下所有 `SourceID` 收集后 `POST /api/s/entire` 一次性查询。后端 [server/api/s/entire.post.ts](file:///Users/fh/Develop/trae/newsnow-1/server/api/s/entire.post.ts) 调 `Cache.getEntire(ids)`，单条 SQL `SELECT * FROM cache WHERE id IN (...)`。CF D1 返回 `{ results: [...] }` 而 SQLite 直接返回数组，代码用 `res.results ?? res` 兼容。响应里把 `updated` 字段伪装成 `Date.now()`，强制前端认为是最新的，从而避免 3 分钟内重复 entire 查询。失败时 `useEntireQuery` 返回 `[]`，`Card` 静默回退到自己的单源 query。

```mermaid
sequenceDiagram
    participant Card
    participant EntQ as useEntireQuery
    participant Query
    participant API as api/s/entire.post.ts
    participant Cache
    participant DB

    Card->>EntQ: useEntireQuery(column, sources: SourceID[])
    EntQ->>Query: useQuery({ queryKey: ['entire', column], staleTime: 3min })
    Query->>Query: 内存缓存命中?
    alt 命中（3min 内）
        Query-->>Card: 立即返回缓存
    else 未命中
        Query->>API: POST /api/s/entire { ids: SourceID[] }
        API->>Cache: Cache.getEntire(ids)
        Cache->>DB: SELECT id, data, updated FROM cache WHERE id IN (...)
        DB-->>Cache: rows (CF: {results}, SQLite: [])
        Cache->>Cache: res.results ?? res 兼容
        Cache-->>API: { id: { data, updated } }[]
        API->>API: 伪装 updated = Date.now()
        API-->>Query: { data: Map<id, NewsItem[]>, updated: now }
        Query->>Query: 写入 cacheSources Map
        Query-->>Card: 批量数据
    end
    Note over Card: 各 Card 从 cacheSources<br/>读到本源数据后停止单源 query
```

---

## 5. 登录流程 / Login Flow (OAuth → JWT → localStorage → sync)

**解读**：用户点击 Header 登录按钮 → `useLogin` 跳转 `/api/login` → Nitro 重定向到 GitHub `authorize` URL（无 scope，仅取 id/name/avatar）。GitHub 回跳 `/api/oauth/github?code=xxx` → Nitro 用 `code` 换 access_token（POST `github.com/login/oauth/access_token`）→ 再用 token 调 `/user` API 拿用户信息。`UserTable.addUser` 幂等插入 DB（`ON CONFLICT DO NOTHING`）。然后用 `jose` HS256 签发 60d JWT，payload 含 `{ id, name, avatar }`。重定向回首页 `/?login=1&user=...&jwt=...`。前端 [index.html](file:///Users/fh/Develop/trae/newsnow-1/index.html) 内联脚本把三个 query 写入 localStorage 并 `replaceState` 清 URL。`useLogin` 在 `jwtAtom` 变化后触发 `useSync.onMount` 拉取云端 metadata。详见 [06-auth-and-sync.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/06-auth-and-sync.md)。

```mermaid
sequenceDiagram
    participant User
    participant Browser
    participant HTML as index.html
    participant Login as useLogin
    participant API as Nitro API
    participant GH as GitHub OAuth
    participant DB
    participant Sync as useSync

    User->>Login: 点击登录
    Login->>Browser: window.location = /api/login
    Browser->>API: GET /api/login
    API-->>Browser: 302 → github.com/login/oauth/authorize?client_id=...
    Browser->>GH: GET authorize
    User->>GH: 同意授权
    GH-->>Browser: 302 → /api/oauth/github?code=xxx
    Browser->>API: GET /api/oauth/github?code=xxx
    API->>GH: POST /login/oauth/access_token (code)
    GH-->>API: { access_token }
    API->>GH: GET /user (Authorization: token ...)
    GH-->>API: { id, login, avatar_url }
    API->>DB: UserTable.addUser(id, name, avatar) [ON CONFLICT DO NOTHING]
    API->>API: jose.signJWT({ id, name, avatar }, HS256, 60d)
    API-->>Browser: 302 → /?login=1&user=...&jwt=...
    Browser->>HTML: 加载首页
    HTML->>HTML: localStorage.setItem("user", ...) / setItem("jwt", ...)
    HTML->>HTML: history.replaceState 清 URL
    HTML->>Login: jwtAtom 读 localStorage("jwt")
    Login->>Sync: jwtAtom 变化触发 useSync
    Sync->>API: GET /api/me/sync (Authorization: Bearer jwt)
    API-->>Sync: { metadata, updatedTime }
    Sync->>Sync: preprocessMetadata 合并云端 → 本地
```

---

## 6. 跨设备同步流程 / Cross-Device Sync

**解读**：设备 A 修改 focus 列表后，`useSync` 的 `useDebounceFn(10s)` 触发 `POST /api/me/sync` 上传 `primitiveMetadata`。后端 [server/api/me/sync.ts](file:///Users/fh/Develop/trae/newsnow-1/server/api/me/sync.ts) 先用 `verifyPrimitiveMetadata` 防篡改校验，再比对 `updatedTime`：仅当云端 `updatedTime <= 请求.updatedTime` 才写入（newer wins）。设备 B 在挂载或刷新时 `useSync.onMount` 触发 `GET /api/me/sync` 拉取云端。`primitiveMetadataAtom` 写入前对比 `local.updatedTime vs remote.updatedTime`：若 remote 更新则直接覆盖；若 local 更新则保留本地（同时触发下一轮 upload）；若相等则跳过。冲突状态详见 [06-auth-and-sync.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/06-auth-and-sync.md) 的 stateDiagram。

```mermaid
sequenceDiagram
    participant DevA as 设备 A
    participant SyncA as useSync (A)
    participant API
    participant DB
    participant SyncB as useSync (B)
    participant DevB as 设备 B
    participant AtomB as primitiveMetadataAtom (B)

    DevA->>SyncA: 修改 focusSources / column 顺序
    SyncA->>SyncA: useDebounceFn(10s) 等待
    Note over SyncA: 防抖窗口内多次修改只上传一次
    SyncA->>API: POST /api/me/sync { metadata, updatedTime: now }
    API->>API: verifyPrimitiveMetadata(metadata)
    API->>DB: SELECT updatedTime FROM user WHERE id=?
    DB-->>API: cloud_updatedTime
    alt 请求.updatedTime >= cloud.updatedTime
        API->>DB: UPDATE user SET metadata=?, updatedTime=?
        API-->>SyncA: { ok: true }
    else 请求.updatedTime < cloud_updatedTime
        API-->>SyncA: { ok: false, conflict: true }
        Note over SyncA: 本地数据过期，<br/>下次 onMount 会拉取覆盖
    end

    DevB->>SyncB: 打开应用 / 刷新
    SyncB->>API: GET /api/me/sync
    API->>DB: SELECT metadata, updatedTime FROM user WHERE id=?
    DB-->>API: { metadata, updatedTime }
    API-->>SyncB: 同上
    SyncB->>AtomB: setPrimitiveMetadata(remote)
    AtomB->>AtomB: preprocessMetadata(remote)
    AtomB->>AtomB: 对比 local.updatedTime vs remote.updatedTime
    alt remote 更新
        AtomB->>AtomB: localStorage.setItem("metadata", remote)
    else local 更新
        AtomB->>AtomB: 保留本地，触发下一轮 upload
    end
```

---

## 7. PWA Service Worker 注册与拦截 / PWA SW

**解读**：[pwa.config.ts](file:///Users/fh/Develop/trae/newsnow-1/pwa.config.ts) 配置 `filename: "swx.js"`（避开默认 sw.js 命名冲突），`navigateFallbackDenylist: [/^\/api/]` 让所有 `/api/*` 请求绕过 SW 直接走网络（避免缓存登录态）。dev 模式默认不注册 SW，仅当 `SW_DEV=true` 时启用。生产构建时 `vite-plugin-pwa` 用 workbox 生成 `swx.js` 与 `manifest.webmanifest`。首次访问时 [src/main.tsx](file:///Users/fh/Develop/trae/newsnow-1/src/main.tsx) 通过 `usePWA` hook（实现在 [src/hooks/](file:///Users/fh/Develop/trae/newsnow-1/src/hooks/)）注册 SW，注册成功后 SW 拦截 `fetch` 事件：HTML 导航请求走 `navigateFallback: "index.html"`（SPA fallback），静态资源走 cache-first，API 请求走 network-only。

```mermaid
sequenceDiagram
    participant Browser
    participant main as main.tsx
    participant PWA as usePWA hook
    participant SW as swx.js
    participant API
    participant Static as 静态资源

    Browser->>main: 加载首页
    main->>PWA: usePWA() 挂载
    PWA->>SW: navigator.serviceWorker.register("/swx.js")
    alt dev 且 SW_DEV != true
        Note over PWA: 跳过注册
    else 生产 / SW_DEV=true
        SW->>SW: install (precache 静态资源)
        SW->>SW: activate (清理旧 SW)
        SW-->>PWA: registered
    end
    Note over Browser,SW: 后续请求被 SW 拦截
    Browser->>SW: GET /c/hottest (HTML 导航)
    SW->>SW: 命中 navigateFallbackDenylist? 否
    SW->>SW: 返回缓存的 index.html (SPA fallback)
    Browser->>SW: GET /api/s?id=xxx
    SW->>SW: 命中 /^\/api/ denylist → 放行
    SW->>API: GET /api/s?id=xxx
    API-->>SW: { data }
    SW-->>Browser: 透传
    Browser->>SW: GET /assets/index.js
    SW->>SW: cache-first → 命中缓存
    SW-->>Browser: 缓存的 JS
    Browser->>SW: GET /icons/bilibili.png
    SW->>Static: 未命中 → 网络获取
    Static-->>SW: 图片
    SW->>SW: 写入 runtime cache
    SW-->>Browser: 图片
```

---

## 8. presource 预构建流程 / Presource Build

**解读**：`pnpm dev` 与 `pnpm build` 都先跑 `pnpm presource`（见 [package.json](file:///Users/fh/Develop/trae/newsnow-1/package.json) 的 `scripts`）。presource 由两个脚本组成：[scripts/favicon.ts](file:///Users/fh/Develop/trae/newsnow-1/scripts/favicon.ts) 用 `Promise.all` 并发从 `icons.folo.is/{home}` 下载 47 源 favicon 到 `public/icons/{id}.png`（已存在则跳过）；[scripts/source.ts](file:///Users/fh/Develop/trae/newsnow-1/scripts/source.ts) 调 `genSources()`（见 [shared/pre-sources.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/pre-sources.ts)）展开 `sub` 与 `redirect` 生成完整 sources 字典，再用 `@napi-rs/pinyin` 生成 `pinyin.json`（用于源搜索），最后用 git log 探测 `server/sources/` 自上一个版本 tag 以来的变更文件，生成 `updated-sources.ts`（用于"更新"列）。三个产物都是机生成，不应手改。详见 [04-data-sources.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/04-data-sources.md) §三段式架构。

```mermaid
sequenceDiagram
    participant Dev as 开发者
    participant npm as pnpm presource
    participant Fav as scripts/favicon.ts
    participant Src as scripts/source.ts
    participant Gen as genSources()
    participant Git
    participant FS as 文件系统

    Dev->>npm: pnpm dev / pnpm build
    npm->>npm: tsx ./scripts/favicon.ts && tsx ./scripts/source.ts
    npm->>Fav: 启动 favicon 下载
    Fav->>Fav: 遍历 originSources
    par 并发下载
        Fav->>FS: fetch https://icons.folo.is/{home}
        FS->>FS: 检查 public/icons/{id}.png 是否存在
        alt 已存在
            FS-->>Fav: 跳过
        else 不存在
            FS-->>Fav: 写入图片
        end
    end
    npm->>Src: 启动 source 生成
    Src->>Gen: genSources()
    Gen->>Gen: 展开 sub / redirect / disable
    Gen-->>Src: sources: Record<SourceID, Metadata>
    Src->>FS: writeFileSync shared/sources.json
    Src->>Src: pinyin({title ? name-title : name})
    Src->>FS: writeFileSync shared/pinyin.json
    Src->>Git: getVersionBaseRef() 找上一个版本 tag
    Git-->>Src: baseRef (e.g. v0.0.40)
    Src->>Git: git diff --name-only baseRef -- server/sources
    Git-->>Src: changedFiles[]
    loop 每个变更文件
        Src->>Git: git log -1 --format=%ct baseRef..HEAD -- file
        Git-->>Src: timestamp
        Src->>Src: setSourceUpdatedAt(map, id, ts)
    end
    Src->>Src: 过滤掉 redirect 源 + 排序
    Src->>FS: writeFileSync shared/updated-sources.ts
    Note over FS: 产物: sources.json / pinyin.json / updated-sources.ts<br/>+ public/icons/*.png (favicon)
```

---

## 9. 关键决策点速查 / Key Decision Points

| 流程 | 决策点 | 判定 | 出处 |
|---|---|---|---|
| 冷启动 | URL 是否含 login/jwt/user | 是 → 注入 localStorage | [index.html](file:///Users/fh/Develop/trae/newsnow-1/index.html) |
| Column 切换 | `$column` 是否在 `fixedColumnIds` | 否 → redirect `/` | [src/routes/c.$column.tsx](file:///Users/fh/Develop/trae/newsnow-1/src/routes/c.$column.tsx) |
| 单源刷新 | 是否登录 | 是 → 加 `?latest=true` | [src/hooks/useRefetch.ts](file:///Users/fh/Develop/trae/newsnow-1/src/hooks/useRefetch.ts) |
| 单源缓存 | `now - updated` vs `interval`/`TTL` | 三分支判定 | [server/api/s/index.ts](file:///Users/fh/Develop/trae/newsnow-1/server/api/s/index.ts) |
| 单源失败 | getter 抛错 | 回退旧缓存 | [server/api/s/index.ts](file:///Users/fh/Develop/trae/newsnow-1/server/api/s/index.ts) |
| entire 查询 | `staleTime: 3min` | 命中 → 不发请求 | [src/hooks/query.ts](file:///Users/fh/Develop/trae/newsnow-1/src/hooks/query.ts) |
| entire 响应 | 伪装 `updated = now` | 强制前端认为最新 | [server/api/s/entire.post.ts](file:///Users/fh/Develop/trae/newsnow-1/server/api/s/entire.post.ts) |
| Middleware | JWT 是否有效 | 未配置 506 / 无效 401 / 有效注入 user | [server/middleware/auth.ts](file:///Users/fh/Develop/trae/newsnow-1/server/middleware/auth.ts) |
| 同步上传 | `req.updatedTime >= cloud.updatedTime` | 是 → 写入；否 → 冲突 | [server/api/me/sync.ts](file:///Users/fh/Develop/trae/newsnow-1/server/api/me/sync.ts) |
| 同步下载 | `local.updatedTime vs remote.updatedTime` | newer wins | [src/atoms/primitiveMetadataAtom.ts](file:///Users/fh/Develop/trae/newsnow-1/src/atoms/primitiveMetadataAtom.ts) |
| SW 拦截 | URL 是否匹配 `/^\/api/` | 是 → 放行网络 | [pwa.config.ts](file:///Users/fh/Develop/trae/newsnow-1/pwa.config.ts) |
| presource | 文件是否在 git 有变更 | 是 → 记入 updated-sources | [scripts/source.ts](file:///Users/fh/Develop/trae/newsnow-1/scripts/source.ts) |

---

## 10. 相关文档交叉引用

- 启动细节 → [02-frontend.md §1.2](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/02-frontend.md)
- API 契约 → [03-backend.md §2](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/03-backend.md)
- 缓存决策算法 → [05-cache-and-state.md §3](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/05-cache-and-state.md)
- OAuth/JWT/Sync 细节 → [06-auth-and-sync.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/06-auth-and-sync.md)
- metadata 装配 → [08-shared-types-and-metadata.md §3](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/08-shared-types-and-metadata.md)
- 47 源体系 → [04-data-sources.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/04-data-sources.md)
- 构建与部署 → [07-build-and-deploy.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/07-build-and-deploy.md)
