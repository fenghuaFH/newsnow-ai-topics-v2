# 05 · 缓存策略与状态同步 / Cache Strategy & State Sync

> NewsNow 采用**双层缓存 + 双时间判定**架构：后端 SQLite/D1 持久化缓存，前端 `cacheSources` Map + TanStack Query 内存缓存。本文档拆解三参数缓存决策算法、`Cache` 类、CF `waitUntil` 优化、前端双层缓存与失败回退容错路径。

---

## 1. 三参数缓存决策算法

`GET /api/s?id=...&latest=...` 的核心决策逻辑在 [server/api/s/index.ts](file:///Users/fh/Develop/trae/newsnow-1/server/api/s/index.ts#L25-L92)，受三个参数控制：

| 参数 | 来源 | 默认值 | 作用 |
|---|---|---|---|
| `interval` | [shared/pre-sources.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/pre-sources.ts) 源元信息 | `Time.Default` = 10min | 源级**新鲜度窗口** — 此窗口内直接返回缓存，不抓取 |
| `TTL` | [shared/consts.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/consts.ts#L6) 全局常量 | `30 * 60 * 1000` = 30min | 全局**硬过期** — 超过此窗口必须重新抓取 |
| `latest` | URL query param | `false` | **强制刷新** — 即使在 TTL 内也要重新抓取（仅登录用户可用） |

### 1.1 决策流程图

```mermaid
flowchart TD
    Start[GET /api/s?id=&latest=] --> Valid{id 合法?}
    Valid -- 否 --> TryRedirect{sources.id.redirect?}
    TryRedirect -- 是 --> UseRedirect[id = redirect]
    TryRedirect -- 否 --> ThrowInvalid[throw Invalid source id]
    UseRedirect --> GetCache
    Valid -- 是 --> GetCache[cacheTable.get id]
    GetCache --> HasCache{cache 存在?}
    HasCache -- 否 --> Fetch
    HasCache -- 是 --> CheckInterval{now - updated < interval?}
    CheckInterval -- 是 --> ReturnSuccessFresh[return status=success<br/>items=cache<br/>updatedTime=now<br/>伪装成新鲜]
    CheckInterval -- 否 --> CheckTTL{now - updated < TTL?}
    CheckTTL -- 否 --> Fetch
    CheckTTL -- 是 --> CheckLatest{latest=true?}
    CheckLatest -- 否 --> ReturnCache[return status=cache<br/>items=cache<br/>updatedTime=cache.updated]
    CheckLatest -- 是 --> CheckUser{event.context.user<br/>或 disabledLogin?}
    CheckUser -- 否（未登录且服务启登录） --> ReturnCache
    CheckUser -- 是 --> Fetch[await getters id<br/>slice 0,30]
    Fetch --> FetchOK{成功?}
    FetchOK -- 是 --> HasNewData{newData.length > 0?}
    HasNewData -- 是 --> WriteCache[waitUntil cacheTable.set]
    HasNewData -- 否 --> ReturnSuccessOld[return status=success<br/>items=old cache or empty]
    WriteCache --> ReturnSuccessNew[return status=success<br/>items=newData<br/>updatedTime=now]
    FetchOK -- 否 --> HasOldCache{cache 存在?}
    HasOldCache -- 是 --> ReturnCache
    HasOldCache -- 否 --> Throw500[throw 500]
```

### 1.2 三个时间参数的关系

```mermaid
graph LR
    subgraph "缓存时间线"
        T0[updated<br/>缓存写入时间] --> IntervalWin["interval 窗口<br/>(默认 10min)<br/>直接返回 success"]
        IntervalWin --> TTLWin["TTL 窗口<br/>(30min)<br/>未登录返回 cache<br/>登录+latest 重新抓取"]
        TTLWin --> Expired["超过 TTL<br/>必须重新抓取"]
    end
```

**关键设计意图**（注释原文）：

> `interval` 刷新间隔，对于缓存失效也要执行的。本质上表示本来内容更新就很慢，这个间隔内可能内容压根不会更新。默认 10 分钟，是低于 TTL 的，但部分 Source 的更新间隔会超过 TTL，甚至有的一天更新一次。

> `TTL` 缓存失效时间，在时间范围内，就算内容更新了也要用这个缓存。复用缓存是不会更新时间的。

要点：
- **`interval < TTL`** 是常见情况（默认 10min < 30min）：缓存命中 `interval` 内伪装成"新鲜"，命中 `TTL` 内承认是"缓存"
- **`interval > TTL`** 是特殊情况（如 `solidot` 的 `Time.Slow` = 60min > 30min TTL）：此时 `interval` 内总是返回"新鲜"，跳过 TTL 判定 — 适合"内容更新很慢，没必要频繁抓取"的源
- **`status` 区分**：`"success"` 表示新抓取或伪装新鲜（前端不显示"缓存"标识），`"cache"` 表示明确告知前端是旧缓存

### 1.3 `latest` 强制刷新的鉴权逻辑

[server/api/s/index.ts](file:///Users/fh/Develop/trae/newsnow-1/server/api/s/index.ts#L53) 第 53 行：

```ts
if (!latest || (!event.context.disabledLogin && !event.context.user)) {
  return { status: "cache", ... }
}
```

**允许强制刷新的两种情况**：
1. **`event.context.disabledLogin === true`** — 服务器未配置登录功能（无 `JWT_SECRET` 等环境变量），所有用户都可强制刷新
2. **`event.context.user` 存在** — 用户已登录

**禁止强制刷新的情况**：服务器启用了登录但用户未登录 — 前端会通过 `useRefetch` 显示 toast 提示"登录后可以强制拉取最新数据"。

---

## 2. `Cache` 类 — [server/database/cache.ts](file:///Users/fh/Develop/trae/newsnow-1/server/database/cache.ts)

### 2.1 SQL Schema

```sql
CREATE TABLE IF NOT EXISTS cache (
  id TEXT PRIMARY KEY,
  updated INTEGER,
  data TEXT
);
```

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | TEXT | SourceID（如 `bilibili-hot-search`），主键 |
| `updated` | INTEGER | 缓存写入时间戳（毫秒） |
| `data` | TEXT | `JSON.stringify(NewsItem[])` 序列化后的 JSON 字符串 |

### 2.2 四方法

```ts
class Cache {
  async init()              // CREATE TABLE IF NOT EXISTS，幂等
  async set(key, value)     // INSERT OR REPLACE，自动写入 now
  async get(key)            // SELECT，返回 CacheInfo | undefined
  async getEntire(keys)     // 批量 SELECT，用 `id = '...' or id = '...'` 拼接
  async delete(key)
}
```

`CacheInfo` 接口（[server/types.ts](file:///Users/fh/Develop/trae/newsnow-1/server/types.ts#L18-L22)）：

```ts
interface CacheInfo {
  id: SourceID
  items: NewsItem[]    // JSON.parse(row.data) 反序列化
  updated: number
}
```

### 2.3 `getEntire` 的 CF D1 兼容性

```ts
async getEntire(keys: string[]): Promise<CacheInfo[]> {
  const keysStr = keys.map(k => `id = '${k}'`).join(" or ")
  const res = await this.db.prepare(`SELECT id, data, updated FROM cache WHERE ${keysStr}`).all() as any
  const rows = (res.results ?? res) as CacheRow[]   // ← 关键兼容
  ...
}
```

**`res.results ?? res`** 一行代码兼容两种 DB 返回结构：

| DB | `.all()` 返回结构 |
|---|---|
| better-sqlite3 / bun-sqlite | 直接返回 `CacheRow[]` |
| Cloudflare D1 | 返回 `{ success, meta, results: CacheRow[] }` |

注释引用 [CF D1 文档](https://developers.cloudflare.com/d1/build-with-d1/d1-client-api/#return-object) 说明此差异。

> ⚠️ **SQL 注入风险**：`keysStr` 用字符串拼接而非参数化查询，理论上若 `SourceID` 被篡改可注入。但 `SourceID` 来自 `sources.json` 静态生成 + 前端 `body.sources` 已经过 `sources[k]` 过滤，实际安全。

### 2.4 `getCacheTable()` 工厂函数

[server/database/cache.ts](file:///Users/fh/Develop/trae/newsnow-1/server/database/cache.ts#L74-L85)：

```ts
export async function getCacheTable() {
  try {
    const db = useDatabase()
    if (process.env.ENABLE_CACHE === "false") return    // 短路：禁用缓存
    const cacheTable = new Cache(db)
    if (process.env.INIT_TABLE !== "false") await cacheTable.init()   // 自动建表
    return cacheTable
  } catch (e) {
    logger.error("failed to init database ", e)
  }
}
```

- **`ENABLE_CACHE=false`** 完全禁用缓存（每次都抓源站）
- **`INIT_TABLE=false`** 跳过建表（生产环境表已存在时节省一次 SQL）
- **异常容错**：DB 初始化失败返回 `undefined`，调用方拿到 `Cache | undefined`，handler 内用 `if (cacheTable)` 判空

---

## 3. `waitUntil` 在 CF 的优化

[server/api/s/index.ts](file:///Users/fh/Develop/trae/newsnow-1/server/api/s/index.ts#L68-L71)：

```ts
if (event.context.waitUntil) event.context.waitUntil(cacheTable.set(id, newData))
else await cacheTable.set(id, newData)
```

### 工作原理

| 环境 | `event.context.waitUntil` | 行为 |
|---|---|---|
| Cloudflare Pages/Workers | ✅ 提供（CF Worker API） | 异步写缓存，**响应不阻塞** |
| Node.js / Bun / Vercel | ❌ 无 | 同步 `await` 写缓存 |

**为什么 CF 能这样优化？**

CF Worker 是短生命周期函数，正常情况下响应返回后函数实例会被冻结或销毁。`waitUntil(promise)` 告诉运行时"这个 Promise 还在执行，请保持实例存活直到它完成"。

**收益**：

- 用户能更快拿到响应（不必等缓存写入完成）
- CF Worker 实例可复用，下次请求可能命中刚写入的缓存
- Node 环境无此 API，fallback 到 `await` 同步写入（影响不大，本地 SQLite 写入很快）

---

## 4. 前端双层缓存

### 4.1 数据结构 — [src/utils/data.ts](file:///Users/fh/Develop/trae/newsnow-1/src/utils/data.ts)

```ts
export const cacheSources = new Map<SourceID, SourceResponse>()
export const refetchSources = new Set<SourceID>()
```

两个**模块级全局变量**（非 React state）：

| 数据结构 | 类型 | 作用 |
|---|---|---|
| `cacheSources` | `Map<SourceID, SourceResponse>` | 所有已抓取源的最近响应（跨组件共享） |
| `refetchSources` | `Set<SourceID>` | 待强制刷新的源 ID 集合 |

### 4.2 双层缓存关系图

```mermaid
graph LR
    subgraph "前端内存层"
        CS["cacheSources Map<br/>SourceID → SourceResponse"]
        TQ["TanStack Query cache<br/>queryKey: source/entire"]
    end
    subgraph "前端组件层"
        Card["Card 组件<br/>useQuery source"]
        Entire["useEntireQuery hook<br/>useQuery entire"]
    end
    subgraph "后端持久层"
        API["GET /api/s<br/>POST /api/s/entire"]
        CT["Cache Table<br/>SQLite/D1"]
    end

    Card -->|"queryFn"| CS
    Card -->|"命中 cacheSources<br/>延迟 200ms 返回"| CS
    Card -->|"未命中<br/>GET /api/s?id="| API
    Entire -->|"queryFn"| API
    Entire -->|"写入 cacheSources"| CS
    Entire -->|"触发 refetch source"| TQ
    API --> CT
    TQ --> Card
```

### 4.3 单源 queryFn — [src/components/column/card.tsx](file:///Users/fh/Develop/trae/newsnow-1/src/components/column/card.tsx#L55-L103)

```ts
useQuery({
  queryKey: ["source", id],
  queryFn: async ({ queryKey }) => {
    const id = queryKey[1] as SourceID
    let url = `/s?id=${id}`
    const headers: Record<string, any> = {}

    if (refetchSources.has(id)) {
      // 强制刷新路径
      url = `/s?id=${id}&latest`
      const jwt = safeParseString(localStorage.getItem("jwt"))
      if (jwt) headers.Authorization = `Bearer ${jwt}`
      refetchSources.delete(id)
    } else if (cacheSources.has(id)) {
      // 命中前端缓存：延迟 200ms 返回（等动画）
      await delay(200)
      return cacheSources.get(id)
    }

    const response: SourceResponse = await myFetch(url, { headers })

    // 计算 diff：仅对 hottest 类型源计算排名变化
    function diff() {
      if (response.items && sources[id].type === "hottest" && cacheSources.has(id)) {
        response.items.forEach((item, i) => {
          const o = cacheSources.get(id)!.items.findIndex(k => k.id === item.id)
          item.extra = { ...item?.extra, diff: o === -1 ? undefined : o - i }
        })
      }
    }
    diff()
    cacheSources.set(id, response)
    return response
  },
  placeholderData: prev => prev,        // 保持旧数据，避免闪烁
  staleTime: Infinity,                  // 永不过期（手动 refetch）
  refetchOnMount: false,
  refetchOnReconnect: false,
  refetchOnWindowFocus: false,          // 不自动刷新
  retry: false,
})
```

**关键设计**：

- **`staleTime: Infinity`** — TanStack Query 缓存永不过期，只在用户点击刷新按钮时手动 refetch
- **`refetchOn*` 全 false** — 不自动刷新，完全手动控制
- **`placeholderData: prev => prev`** — 切换源时保留旧数据，避免骨架屏闪烁
- **`delay(200)`** — 命中前端缓存时延迟 200ms 返回，让切换动画完成
- **`diff()` 计算**：对 `type === "hottest"` 的源，对比新旧 items 计算排名变化（`oldIndex - newIndex`），存入 `extra.diff`，前端用 `<DiffNumber>` 动画显示（5 秒后自动消失）

### 4.4 批量 entire query — [src/hooks/query.ts](file:///Users/fh/Develop/trae/newsnow-1/src/hooks/query.ts#L20-L53)

```ts
export function useEntireQuery(items: SourceID[]) {
  const update = useUpdateQuery()
  useQuery({
    queryKey: ["entire", [...items].sort()],   // 排序保证 queryKey 稳定
    queryFn: async ({ queryKey }) => {
      const sources = queryKey[1]
      if (sources.length === 0) return null
      const res: SourceResponse[] = await myFetch("/s/entire", {
        method: "POST",
        body: { sources },
      })
      if (res?.length) {
        const s = [] as SourceID[]
        res.forEach(v => {
          // 仅当 cacheSources 没有或服务端更新时间更新时才更新
          if (!cacheSources.has(v.id) || cacheSources.get(v.id)!.updatedTime < v.updatedTime) {
            s.push(v.id)
            cacheSources.set(v.id, v)
          }
        })
        update(...s)   // 触发对应 source query 的 refetch
        return res
      }
      return null
    },
    staleTime: 1000 * 60 * 3,   // 3 分钟内不重复请求
    retry: false,
  })
}
```

**关键设计**：

- **`staleTime: 3min`** — entire 查询 3 分钟内不重复（与单源 `Infinity` 不同）
- **`queryKey` 排序** — `[...items].sort()` 确保不同顺序的 items 数组生成相同 queryKey
- **选择性更新** — 仅当 `cacheSources` 没有该 id 或服务端 `updatedTime` 更新时才写入 `cacheSources`，避免旧数据覆盖新数据
- **触发 source refetch** — `update(...s)` 通过 `useUpdateQuery` 触发对应 `["source", id]` 的 query 重新执行（此时 queryFn 会命中 `cacheSources` 直接返回）

### 4.5 `useUpdateQuery` — [src/hooks/query.ts](file:///Users/fh/Develop/trae/newsnow-1/src/hooks/query.ts#L4-L18)

```ts
export function useUpdateQuery() {
  const queryClient = useQueryClient()
  return useCallback(async (...sources: SourceID[]) => {
    await queryClient.refetchQueries({
      predicate: (query) => {
        const [type, id] = query.queryKey as ["source" | "entire", SourceID]
        return type === "source" && sources.includes(id)
      },
    })
  }, [queryClient])
}
```

- 使用 `queryClient.refetchQueries` + `predicate` 函数过滤要刷新的 query
- 只刷新 `type === "source"` 的 query（不刷新 `entire` 自身，避免循环）

### 4.6 `useRefetch` — [src/hooks/useRefetch.ts](file:///Users/fh/Develop/trae/newsnow-1/src/hooks/useRefetch.ts)

```ts
export function useRefetch() {
  const { enableLogin, loggedIn, login } = useLogin()
  const toaster = useToast()
  const updateQuery = useUpdateQuery()

  const refresh = useCallback((...sources: SourceID[]) => {
    if (enableLogin && !loggedIn) {
      // 未登录：toast 提示
      toaster("登录后可以强制拉取最新数据", {
        type: "warning",
        action: { label: "登录", onClick: login },
      })
    } else {
      // 已登录或服务器未启用登录：加入 refetchSources 集合
      refetchSources.clear()
      sources.forEach(id => refetchSources.add(id))
      updateQuery(...sources)
    }
  }, [loggedIn, toaster, login, enableLogin, updateQuery])

  return { refresh, refetchSources }
}
```

**`refetchSources` Set 的语义**：

- `refresh(id)` 调用时，先 `clear()` 清空旧的，再 `add(id)` 加入新的
- 下次 `useQuery` 的 queryFn 执行时，检查 `refetchSources.has(id)`：
  - 命中：拼 `&latest` 参数 + 加 `Authorization` header，并 `delete(id)` 消费掉
  - 未命中：走前端缓存路径
- 这是一个**一次性标记**机制，避免重复强制刷新

---

## 5. 失败回退容错路径

### 5.1 后端回退 — [server/api/s/index.ts](file:///Users/fh/Develop/trae/newsnow-1/server/api/s/index.ts#L66-L92)

```ts
try {
  const newData = (await getters[id]()).slice(0, 30)
  if (cacheTable && newData.length) {
    if (event.context.waitUntil) event.context.waitUntil(cacheTable.set(id, newData))
    else await cacheTable.set(id, newData)
  }
  return { status: "success", id, updatedTime: now, items: newData, info }
} catch (e) {
  if (cache!) {
    // 抓取失败但有旧缓存：回退到旧缓存
    return { status: "cache", id, updatedTime: cache.updated, items: cache.items, info }
  } else {
    throw e   // 无旧缓存：抛 500
  }
}
```

**回退逻辑**：

| 情况 | 行为 |
|---|---|
| 抓取成功 + 有新数据 | 写入缓存 + 返回 `success` |
| 抓取成功 + 无新数据（空数组） | **不写缓存** + 返回 `success` + `items: []` |
| 抓取失败 + 有旧缓存 | 返回 `cache` + 旧数据 |
| 抓取失败 + 无旧缓存 | 抛异常 → 500 |

### 5.2 前端回退 — [src/components/column/card.tsx](file:///Users/fh/Develop/trae/newsnow-1/src/components/column/card.tsx)

```ts
const { data, isFetching, isError } = useQuery({
  ...
  placeholderData: prev => prev,   // 切换时保留旧数据
  retry: false,                    // 不重试
})

// 渲染逻辑
{isError ? (
  <UpdatedTime isError />  // 显示"获取失败"
) : (
  <NewsList items={data?.items} />
)}
```

- **`retry: false`** — 失败不重试（避免雪崩）
- **`placeholderData: prev => prev`** — 切换源时保留前一源的数据，避免骨架屏
- **`isError`** — UI 显示"获取失败"提示
- **`data?.items?.length`** — 空数据时不渲染列表（避免 `null` 报错）

### 5.3 entire 查询的静默失败 — [server/api/s/entire.post.ts](file:///Users/fh/Develop/trae/newsnow-1/server/api/s/entire.post.ts)

```ts
try {
  ...
  return caches.map(...)
} catch {
  //  静默返回 undefined
}
```

entire 端点用 try/catch 包裹整个逻辑，异常时返回 `undefined`，前端 `useEntireQuery` 会 fallback 到逐个 `GET /api/s`。

---

## 6. `GET /api/s/entire` 的 `updatedTime` 伪装

[server/api/s/entire.post.ts](file:///Users/fh/Develop/trae/newsnow-1/server/api/s/entire.post.ts#L16)：

```ts
return caches.map(cache => ({
  status: "cache",
  id: cache.id,
  items: cache.items,
  updatedTime: now - cache.updated < sources[cache.id].interval ? now : cache.updated,
}))
```

**伪装逻辑**：

- 若缓存年龄 `< interval`（如 10min 内）→ `updatedTime = now`（伪装成新鲜）
- 否则 → `updatedTime = cache.updated`（真实时间）

**目的**：entire 端点只读缓存不抓源站，但前端 `useEntireQuery` 用 `updatedTime` 判断是否需要更新 `cacheSources`。若缓存年龄在 `interval` 内，伪装成 `now` 让前端认为数据是新鲜的，避免覆盖 `cacheSources` 中可能更新的数据（来自单源 `GET /api/s` 的真实抓取）。

---

## 7. 完整请求生命周期

```mermaid
sequenceDiagram
    participant U as User
    participant Card as Card 组件
    participant CS as cacheSources Map
    participant TQ as TanStack Query
    participant API as GET /api/s
    participant MW as Middleware
    participant CT as Cache Table
    participant G as getters[id]
    participant Src as 源站 API

    U->>Card: 切换 column
    Card->>TQ: useQuery(source, id)
    TQ->>CS: cacheSources.has(id)?
    alt 命中前端缓存
        CS-->>TQ: SourceResponse
        Note over TQ,CS: delay(200) 等动画
        TQ-->>Card: data (cached)
    else 未命中
        TQ->>API: GET /s?id=...
        API->>MW: middleware
        alt 启用登录
            MW->>MW: 验证 JWT
            MW->>API: event.context.user?
        end
        API->>CT: cacheTable.get(id)
        alt 命中后端缓存
            CT-->>API: CacheInfo
            alt interval 内 or TTL 内无 latest
                API-->>TQ: status=cache/success
                TQ-->>Card: data
            else 需要抓取
                API->>G: getters[id]()
                G->>Src: HTTP 请求
                Src-->>G: 原始数据
                G-->>API: NewsItem[]
                API->>CT: waitUntil(set) or await set
                API-->>TQ: status=success
                TQ-->>Card: data
            end
        else 未命中后端缓存
            API->>G: getters[id]()
            G->>Src: HTTP 请求
            Src-->>G: 原始数据
            G-->>API: NewsItem[]
            API->>CT: waitUntil(set)
            API-->>TQ: status=success
            TQ-->>Card: data
        end
    end
    Card->>CS: cacheSources.set(id, response)
    Card->>Card: diff() 计算排名变化（hottest 类型）
    Card-->>U: 渲染列表
```

---

## 8. 关键设计决策

| # | 决策 | 理由 |
|---|---|---|
| 1 | **双时间判定（interval + TTL）** | `interval` 适合"内容更新慢"的源（如 Solidot 1h），`TTL` 兜底硬过期；二者独立配置 |
| 2 | **`status: success/cache` 区分** | 前端可根据 `status` 显示"缓存"标识，透明告知用户数据新旧 |
| 3 | **`latest` 需登录** | 防止匿名用户滥用强制刷新压垮源站 |
| 4 | **`interval` 内伪装 `updatedTime=now`** | 前端 `useEntireQuery` 用 `updatedTime` 判断是否更新 `cacheSources`，伪装避免覆盖 |
| 5 | **前端 `staleTime: Infinity`** | 不自动刷新，完全手动控制，避免无意义请求 |
| 6 | **`refetchSources` Set 一次性标记** | 避免重复强制刷新；`refresh()` 先 `clear()` 再 `add()` |
| 7 | **`waitUntil` 仅 CF 用** | CF Worker 响应后实例可能销毁，`waitUntil` 保持存活写缓存；Node 无此 API |
| 8 | **`res.results ?? res` 兼容 D1** | 一行代码消除 SQLite/D1 返回结构差异 |
| 9 | **失败回退到旧缓存** | 抓取失败但有旧数据时返回 `cache`，保证可用性 |
| 10 | **entire 静默失败** | 批量查询失败不阻塞，前端 fallback 到逐个 GET |

---

## 9. 进一步阅读

- [03-backend.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/03-backend.md) — `Cache` 类与 `useDatabase()` 抽象
- [04-data-sources.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/04-data-sources.md) — `Time` 常量与源 `interval` 配置
- [02-frontend.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/02-frontend.md) — 11 个 hooks 职责表
- [09-key-flows.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/09-key-flows.md) — 单源刷新与批量查询的完整时序图
