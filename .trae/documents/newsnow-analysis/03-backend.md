# 03 · 后端架构 / Backend Architecture

> 后端由 [Nitro](https://nitro.unjs.io/) 驱动，通过 `vite-plugin-with-nitro` 嵌入 Vite 开发服务器与构建产物中。本文档拆解 Nitro 角色、API 路由树、Middleware 鉴权策略、db0 数据库抽象、Server utils 工具集，以及 `getters` glob 装配机制。

---

## 1. Nitro 在本项目中的角色

### 1.1 嵌入方式 — [vite.config.ts](file:///Users/fh/Develop/trae/newsnow-1/vite.config.ts) + [nitro.config.ts](file:///Users/fh/Develop/trae/newsnow-1/nitro.config.ts)

Nitro 不是独立服务，而是通过 [`vite-plugin-with-nitro`](https://www.npmjs.com/package/vite-plugin-with-nitro) 作为 Vite 插件链的最后一环嵌入：

```ts
// vite.config.ts（节选）
plugins: [
  TanStackRouterVite(),
  unimport.vite({ dirs: ["src/hooks", "src/utils", "src/atoms", "shared/..."] }),
  unocss(),
  react(),
  pwa(),
  nitro(),   // ← 最后挂载
]
```

[nitro.config.ts](file:///Users/fh/Develop/trae/newsnow-1/nitro.config.ts) 的核心配置：

```ts
const nitroOption = {
  experimental: { database: true },           // 启用 db0 数据库抽象
  rollupConfig: { plugins: [RollopGlob()] },  // 注入自定义 glob 插件
  sourceMap: false,
  database: { default: { connector: "better-sqlite3" } },
  devDatabase: { default: { connector: "better-sqlite3" } },
  imports: { dirs: ["server/utils", "shared"] },  // 后端 unimport 自动导入
  preset: "node-server",
  alias: {
    "@shared": join(projectDir, "shared"),
    "#": join(projectDir, "server"),            // #/ 是 server/ 别名
  },
}
```

要点：

- **`#/`** 是 `server/` 的别名（在 nitro alias 中定义）；**`@shared`** 是 `shared/` 的别名（前后端共用，前端在 vite.config.ts 中再定义一次）
- **`imports.dirs`** 让 `server/utils` 与 `shared` 下的所有导出自动可用（`myFetch` / `logger` / `defineSource` / `Version` / `sources` / `TTL` 等无需手动 import）
- **`experimental.database`** 启用 `useDatabase()` 全局 API，对接 [db0](https://db0.unjs.io/) 多 connector 抽象
- **`devDatabase` vs `database`** 允许 dev 与 prod 使用不同 DB（本项目都默认 `better-sqlite3`，但 CF 环境会覆盖）

### 1.2 多 preset 切换矩阵

[nitro.config.ts](file:///Users/fh/Develop/trae/newsnow-1/nitro.config.ts) 第 35–66 行按环境变量切换 preset + DB connector：

| Env | preset | DB connector | 说明 |
|---|---|---|---|
| (默认) | `node-server` | `better-sqlite3` | Node.js / Docker |
| `VERCEL=1` | `vercel-edge` | 无（用户自配） | Vercel Edge Functions 不支持本地文件 |
| `CF_PAGES=1` | `cloudflare-pages` | `cloudflare-d1` (`bindingName=NEWSNOW_DB`) | CF Pages + D1 |
| `BUN=1` | `bun` | `bun-sqlite` | Bun runtime |

CF 环境额外配置 `unenv.alias: { "safer-buffer": "node:buffer" }` 以解决 `cheerio` 依赖的 buffer 兼容性。

> 💡 详细部署差异在 [07-build-and-deploy.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/07-build-and-deploy.md) 中讨论。

---

## 2. API 路由树

### 2.1 路由约定

Nitro 采用 **文件式路由**：`server/api/` 下的文件路径直接映射到 `/api/...` URL，支持以下约定：

| 文件名 | URL | Method |
|---|---|---|
| `latest.ts` | `/api/latest` | ANY |
| `login.ts` | `/api/login` | ANY |
| `enable-login.ts` | `/api/enable-login` | ANY |
| `oauth/github.ts` | `/api/oauth/github` | ANY |
| `s/index.ts` | `/api/s` | ANY |
| `s/entire.post.ts` | `/api/s/entire` | **POST**（文件名后缀 `.post`） |
| `me/index.ts` | `/api/me` | ANY |
| `me/sync.ts` | `/api/me/sync` | ANY（GET 与 POST 共用 handler） |

### 2.2 路由树图

```mermaid
graph LR
    Root["/api"]
    Root --> Latest["latest.ts<br/>GET 版本号"]
    Root --> Login["login.ts<br/>GET 跳转 GitHub OAuth"]
    Root --> EnableLogin["enable-login.ts<br/>GET 是否启用登录"]
    Root --> OAuth["oauth/github.ts<br/>GET OAuth 回调 + JWT 签发"]
    Root --> S["s/"]
    Root --> Me["me/"]
    S --> SIndex["index.ts<br/>GET 单源获取（含缓存判定）"]
    S --> SEntire["entire.post.ts<br/>POST 批量缓存查询"]
    Me --> MeIndex["index.ts<br/>GET 占位（hello world）"]
    Me --> MeSync["sync.ts<br/>GET&#124;POST 用户元数据读写"]
```

### 2.3 各端点契约速查

#### `GET /api/latest` — [server/api/latest.ts](file:///Users/fh/Develop/trae/newsnow-1/server/api/latest.ts)

```ts
export default defineEventHandler(async () => ({ v: Version }))
```

- **入参**：无
- **返回**：`{ v: string }`，`Version` 来自 [shared/consts.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/consts.ts) 的 `package.json` version
- **鉴权**：无（middleware 对 `/api/latest` 放行）
- **用途**：前端 PWA 检测新版本，触发"刷新"提示

#### `GET /api/login` — [server/api/login.ts](file:///Users/fh/Develop/trae/newsnow-1/server/api/login.ts)

```ts
sendRedirect(event, `https://github.com/login/oauth/authorize?client_id=${process.env.G_CLIENT_ID}`)
```

- **入参**：无
- **返回**：302 重定向至 GitHub OAuth 授权页（`client_id` 不带 scope，只拿 id + name + avatar）
- **鉴权**：无（但在未配置环境变量时 middleware 会返回 506）

#### `GET /api/enable-login` — [server/api/enable-login.ts](file:///Users/fh/Develop/trae/newsnow-1/server/api/enable-login.ts)

```ts
return { enable: true, url: `https://github.com/login/oauth/authorize?client_id=...` }
```

- **入参**：无
- **返回**：`{ enable: boolean, url: string }`
- **鉴权**：无
- **用途**：前端 `enableLoginAtom` 在 `onMount` 时调用，决定是否显示登录按钮（与 `JWT_SECRET` / `G_CLIENT_ID` / `G_CLIENT_SECRET` 三个环境变量是否齐全相关）

#### `GET /api/oauth/github?code=...` — [server/api/oauth/github.ts](file:///Users/fh/Develop/trae/newsnow-1/server/api/oauth/github.ts)

OAuth 回调端点，完整流程：

1. 用 `code` 向 GitHub 换 `access_token`
2. 用 `access_token` 调用 `/user` API 拿 `id` / `name` / `avatar_url` / `email`
3. `userTable.addUser(userID, email, "github")` — 幂等插入用户
4. 用 [`jose`](https://github.com/panva/jose) 的 `SignJWT` 签发 **HS256 + 60d 过期** 的 JWT，payload 为 `{ id, type: "github" }`
5. **不使用 setCookie**（注释说明：nitro 在 CF 上有 bug），改为把 `login` / `jwt` / `user` 拼到 URLSearchParams，302 重定向到 `/?login=github&jwt=...&user=...`
6. 前端 [index.html](file:///Users/fh/Develop/trae/newsnow-1/index.html) 内嵌脚本检测 query 参数 → 写入 localStorage → `replaceState` 清 URL

```ts
const jwtToken = await new SignJWT({ id: userID, type: "github" })
  .setExpirationTime("60d")
  .setProtectedHeader({ alg: "HS256" })
  .sign(new TextEncoder().encode(process.env.JWT_SECRET!))

const params = new URLSearchParams({
  login: "github",
  jwt: jwtToken,
  user: JSON.stringify({ avatar: userInfo.avatar_url, name: userInfo.name }),
})
return sendRedirect(event, `/?${params.toString()}`)
```

> 🔐 详细认证流程与时序图见 [06-auth-and-sync.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/06-auth-and-sync.md)。

#### `GET /api/s?id=&latest=` — [server/api/s/index.ts](file:///Users/fh/Develop/trae/newsnow-1/server/api/s/index.ts)

**核心端点** — 单源获取，含完整缓存判定逻辑。请求生命周期：

```mermaid
sequenceDiagram
    participant FE as Frontend
    participant MW as Middleware auth.ts
    participant H as GET /api/s handler
    participant CT as Cache Table (SQLite/D1)
    participant G as getters[id]

    FE->>MW: GET /api/s?id=bilibili&latest=true<br/>Authorization: Bearer <jwt>
    MW->>MW: 校验 env / 验证 JWT
    Note over MW: 注入 event.context.user 或留空
    MW->>H: 放行
    H->>H: 检查 id 是否合法<br/>不合法则尝试 redirect
    H->>CT: cacheTable.get(id)
    CT-->>H: CacheInfo | undefined
    alt 命中 interval 新鲜度（< interval）
        H-->>FE: status=success, items=cache
    else 命中 TTL（< 30min）且 无 latest / 未登录
        H-->>FE: status=cache, items=cache
    else 超过 TTL 或 latest 强制刷新
        H->>G: getters[id]()
        G->>G: 调用源站 API / cheerio / RSS
        G-->>H: NewsItem[]
        H->>CT: waitUntil(cacheTable.set(id, newData))
        H-->>FE: status=success, items=newData
    end
    note over G,CT: 若 getter 抛出异常<br/>且有旧缓存 → 回退 status=cache
```

返回结构 `SourceResponse`（[shared/types.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/types.ts)）：

```ts
interface SourceResponse {
  status: "success" | "cache"
  id: SourceID
  updatedTime: number
  items: NewsItem[]
  info?: { LICENCE, Github, Sponsorship }
}
```

完整缓存策略剖析见 [05-cache-and-state.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/05-cache-and-state.md)。

#### `POST /api/s/entire` — [server/api/s/entire.post.ts](file:///Users/fh/Develop/trae/newsnow-1/server/api/s/entire.post.ts)

批量缓存查询，用于首屏一次拉取所有可见源：

```ts
const { sources: _ }: { sources: SourceID[] } = await readBody(event)
const cacheTable = await getCacheTable()
const ids = _?.filter(k => sources[k])
const caches = await cacheTable.getEntire(ids)
return caches.map(cache => ({
  status: "cache",
  id: cache.id,
  items: cache.items,
  updatedTime: now - cache.updated < sources[cache.id].interval ? now : cache.updated,
}))
```

- **入参**：`{ sources: SourceID[] }`
- **返回**：`SourceResponse[]`，每条 `updatedTime` 在 `interval` 内会被提升为 `now`（伪装成新鲜）
- **特殊处理**：用 `try/catch` 包裹，异常时静默返回 `undefined`，前端 fallback 到逐个 `GET /api/s`
- **不触发源站抓取**：仅从 cache 读取

#### `GET /api/me` — [server/api/me/index.ts](file:///Users/fh/Develop/trae/newsnow-1/server/api/me/index.ts)

```ts
return { hello: "world" }
```

占位端点，主要用途是配合 middleware 校验 JWT 是否有效（middleware 对 `/api/me` 强制要求登录，无效 token 直接返回 401）。

#### `GET|POST /api/me/sync` — [server/api/me/sync.ts](file:///Users/fh/Develop/trae/newsnow-1/server/api/me/sync.ts)

用户元数据双向同步：

| Method | 行为 |
|---|---|
| `GET` | 从 `user.data` 字段读 JSON.parse 后返回 `{ data, updatedTime }` |
| `POST` | `verifyPrimitiveMetadata(body)` 校验 → `userTable.setData(id, JSON.stringify(data), updatedTime)` |

- **鉴权**：middleware 强制 JWT（401 on missing/invalid）
- **冲突解决**：以客户端的 `updatedTime` 为准（仅当 newer 才写入，详见 [06-auth-and-sync.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/06-auth-and-sync.md)）

---

## 3. Middleware `auth.ts`

### 3.1 三态策略 — [server/middleware/auth.ts](file:///Users/fh/Develop/trae/newsnow-1/server/middleware/auth.ts)

middleware 对所有 `/api/*` 请求生效，三态决策：

```mermaid
flowchart TD
    Start[请求进入 /api/*] --> CheckEnv{JWT_SECRET<br/>G_CLIENT_ID<br/>G_CLIENT_SECRET<br/>三个齐全?}
    CheckEnv -- 否 --> SetDisabled[event.context.disabledLogin = true]
    SetDisabled --> CheckPath2{路径属于<br/>/api/s, /api/proxy, /api/latest?}
    CheckPath2 -- 是 --> Pass[放行]
    CheckPath2 -- 否 --> Throw506[throw 506<br/>Server not configured]
    CheckEnv -- 是 --> CheckPath3{路径属于<br/>/api/s 或 /api/me?}
    CheckPath3 -- 否 --> Pass2[放行]
    CheckPath3 -- 是 --> CheckToken{Authorization: Bearer?}
    CheckToken -- 无 --> CheckMe{是 /api/me?}
    CheckMe -- 是 --> Throw401[throw 401<br/>JWT verification failed]
    CheckMe -- 否 --> Pass3[放行（匿名访问）]
    CheckToken -- 有 --> VerifyJWT{jwtVerify 成功?}
    VerifyJWT -- 成功 --> InjectUser[event.context.user = { id, type }]
    InjectUser --> Pass4[放行]
    VerifyJWT -- 失败 --> CheckMe2{是 /api/me?}
    CheckMe2 -- 是 --> Throw401b[throw 401]
    CheckMe2 -- 否 --> LogWarn[logger.warn + 放行]
```

要点：

- **506** Variant Also Negotiates — 语义借用，表示"服务器未配置登录功能"
- **401** Unauthorized — JWT 校验失败或缺失
- **`event.context.user` 注入**：仅当 JWT 校验成功时设置 `{ id, type }`，handler 内可通过 `event.context.user?.id` 拿到用户 ID
- **`event.context.disabledLogin`**：仅当未配置环境变量时设置为 `true`，handler 可据此拒绝强制刷新请求
- **`/api/s` 的特殊处理**：允许匿名访问（无 token 时放行），仅在校验失败时 warn 但不阻塞 — 这是为了让匿名用户也能读取缓存

### 3.2 JWT 校验细节

```ts
const { payload } = await jwtVerify(token, new TextEncoder().encode(process.env.JWT_SECRET)) as { payload?: { id: string, type: string } }
if (payload?.id) {
  event.context.user = { id: payload.id, type: payload.type }
}
```

- 使用 [`jose`](https://github.com/panva/jose) 的 `jwtVerify`（同库签发）
- 校验 `payload.id` 存在才注入 user（防御性编程）
- 不显式校验 `alg` — `jose` 默认会拒绝 `none` 算法

---

## 4. 数据库抽象 — db0

### 4.1 `useDatabase()` 全局 API

`useDatabase()` 是 Nitro 启用 `experimental.database` 后注入的全局函数，返回 [db0](https://db0.unjs.io/) 的 `Database` 实例。不同 preset 对应不同 connector：

| preset | connector | 底层 |
|---|---|---|
| node-server | better-sqlite3 | SQLite 本地文件 |
| cloudflare-pages | cloudflare-d1 | Cloudflare D1（绑定名 `NEWSNOW_DB`） |
| bun | bun-sqlite | Bun 内置 SQLite |
| vercel-edge | 无 | 用户自配外部 DB |

### 4.2 `Cache` 类 — [server/database/cache.ts](file:///Users/fh/Develop/trae/newsnow-1/server/database/cache.ts)

```ts
class Cache {
  async init()           // CREATE TABLE IF NOT EXISTS cache(id, updated, data)
  async set(key, value)  // INSERT OR REPLACE，data 为 JSON.stringify(value)
  async get(key)         // 返回 CacheInfo | undefined
  async getEntire(keys)  // 批量 SELECT，用 `id = '...' or id = '...'` 拼接
  async delete(key)
}
```

SQL Schema：

```sql
CREATE TABLE IF NOT EXISTS cache (
  id TEXT PRIMARY KEY,
  updated INTEGER,
  data TEXT
);
```

**关键技巧**：

- **`res.results ?? res`**（第 46 行）兼容 CF D1 与 SQLite 的返回结构差异：
  - SQLite/better-sqlite3：`.all()` 直接返回行数组
  - CF D1：`.all()` 返回 `{ success, meta, results }`，行数组在 `results` 字段内
- **`getCacheTable()` 工厂函数**（第 74 行）：封装 try/catch + `ENABLE_CACHE === "false"` 短路 + `INIT_TABLE !== "false"` 自动建表，调用方拿到的是 `Cache | undefined`

### 4.3 `UserTable` 类 — [server/database/user.ts](file:///Users/fh/Develop/trae/newsnow-1/server/database/user.ts)

```ts
class UserTable {
  async init()                              // CREATE TABLE + CREATE INDEX
  async addUser(id, email, type)            // 幂等插入：不存在则 INSERT，email 变化则 UPDATE
  async getUser(id)
  async setData(key, value, updatedTime)    // UPDATE，检查 state.success
  async getData(id)                         // SELECT，未找到抛错
  async deleteUser(key)
}
```

SQL Schema：

```sql
CREATE TABLE IF NOT EXISTS user (
  id TEXT PRIMARY KEY,
  email TEXT,
  data TEXT,
  type TEXT,
  created INTEGER,
  updated INTEGER
);
CREATE INDEX IF NOT EXISTS idx_user_id ON user(id);
```

**幂等 `addUser` 逻辑**：

| 用户存在？ | email/type 变化？ | 行为 |
|---|---|---|
| 否 | — | INSERT |
| 是 | 是 | UPDATE email + updated |
| 是 | 否 | log info，no-op |

### 4.4 `waitUntil` 在 CF 的使用

[server/api/s/index.ts](file:///Users/fh/Develop/trae/newsnow-1/server/api/s/index.ts#L69)：

```ts
if (event.context.waitUntil) event.context.waitUntil(cacheTable.set(id, newData))
else await cacheTable.set(id, newData)
```

- **`event.context.waitUntil`** 是 Cloudflare Workers 提供的 API，允许在响应返回后继续执行异步任务
- 在 CF 环境用 `waitUntil` 异步写缓存，**不阻塞响应** — 用户能更快拿到结果
- 在 Node/Bun 环境无此 API，fallback 到 `await` 同步写入
- 这是 `event.context` 的另一个用法（与 `user` / `disabledLogin` 并列）

---

## 5. Server Utils 速查表

### 5.1 [fetch.ts](file:///Users/fh/Develop/trae/newsnow-1/server/utils/fetch.ts) — `myFetch`

```ts
export const myFetch = $fetch.create({
  headers: {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ...",
  },
  timeout: 10000,
  retry: 3,
})
```

基于 [ofetch](https://github.com/unjs/ofetch) 的预配置实例：

- **UA 伪装**：模拟 Chrome 130 — 防止源站拒绝爬虫 UA
- **10s 超时**：避免单个源拖慢整体响应
- **3 次重试**：网络抖动容错
- **支持 `responseType`**：`"text"` / `"arrayBuffer"` / 默认 JSON 自动解析
- **`myFetch<Res>(url)`** 泛型用法直接拿到 typed response

### 5.2 [source.ts](file:///Users/fh/Develop/trae/newsnow-1/server/utils/source.ts) — 源工厂

四种工厂函数 + 一种代理工厂（详见 [04-data-sources.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/04-data-sources.md)）：

| 工厂 | 签名 | 用途 |
|---|---|---|
| `defineSource` | `(getter) => getter \| (Record<id, getter>) => Record` | 通用包装（实际是 identity） |
| `defineRSSSource` | `(url, option?) => getter` | RSS → JSON，调用 `rss2json` |
| `defineRSSHubSource` | `(route, RSSHubOptions?, sourceOption?) => getter` | 走 `rsshub.rssforever.com` |
| `proxySource` | `(proxyUrl, source) => source` | **CF 环境代理 fallback** |

`proxySource` 关键逻辑：

```ts
export function proxySource(proxyUrl: string, source: SourceGetter) {
  return process.env.CF_PAGES
    ? defineSource(async () => {
        const data = await myFetch(proxyUrl)
        return data.items
      })
    : source
}
```

- 在 CF 环境下，部分源（如 weibo、baidu）会因 CF IP 段被源站屏蔽
- `proxySource` 让这类源在 CF 上改走代理 URL（外部反代服务器），其他环境仍直连

### 5.3 [rss2json.ts](file:///Users/fh/Develop/trae/newsnow-1/server/utils/rss2json.ts) — RSS 解析

基于 [fast-xml-parser](https://github.com/NaturalIntelligence/fast-xml-parser)，自定义实现而非用 `rss-parser`：

- 兼容 RSS（`rss.channel`）与 Atom（`feed`）两种格式
- 解析 `media:thumbnail` / `media:content` / `media:group` 等扩展
- 处理 `itunes:*` 命名空间（podcast 元数据）
- 单条 item 时自动包装为数组
- `link.href` 兼容 Atom 的 attribute 形式

### 5.4 [crypto.ts](file:///Users/fh/Develop/trae/newsnow-1/server/utils/crypto.ts) — 哈希

```ts
export async function md5(s: string) {
  try {
    return await myCrypto(s, "MD5")        // 优先用 WebCrypto (CF 原生支持)
  } catch {
    return _md5(s)                          // fallback 到 md5 npm 包
  }
}

export async function myCrypto(s: string, algorithm: "MD5" | "SHA-1" | "SHA-256" | "SHA-384" | "SHA-512") {
  // subtle.digest + Uint8Array → hex
}
```

- **优先 WebCrypto** — CF Worker 原生支持 `crypto.subtle.digest`，性能更好
- **fallback md5 npm 包** — Node 环境若 WebCrypto 不支持 MD5（旧版本）则回退
- 用途：`cls/utils.ts` 等 sign 生成、`weibo.ts` Cookie 签名

### 5.5 [base64.ts](file:///Users/fh/Develop/trae/newsnow-1/server/utils/base64.ts) — Base64 工具

```ts
decodeBase64URL(str)  // base64url → string（先 decodeURIComponent 再 base64 decode）
encodeBase64URL(str)  // string → base64url（先 base64 encode 再 encodeURIComponent）
decodeBase64(str)     // 普通 base64 → string
encodeBase64(str)     // string → 普通 base64
```

用于 `cls/utils.ts` 与 `coolapk/utils.ts` 的 token 生成。

### 5.6 [date.ts](file:///Users/fh/Develop/trae/newsnow-1/server/utils/date.ts) — 相对时间解析

核心导出 `parseRelativeDate(date, timezone)`：

- 支持 `\d+秒前` / `\d+分钟前` / `\d+小时前` / `\d+天前` / `\d+周前` 等中文相对时间
- 支持 `今天` / `昨天` / `前天` / `明天` / `后天` / `周一`~`周日` 等特殊词
- 支持 `刚刚` / `just now`
- 支持 `in \d+ minutes` / `\d+ minutes ago` 等英文形式
- 内置时区转换（`dayjs.tz` + `utcOffset` 偏移）
- **特殊注意**：`words()` 函数在每次调用时执行 `dayjs()`（不在模块顶层），因为注释说明"cloudflare 里 dayjs() 结果为 0"（CF Worker 启动时 dayjs 顶层执行会拿到 epoch 0）

### 5.7 [logger.ts](file:///Users/fh/Develop/trae/newsnow-1/server/utils/logger.ts) — 日志

```ts
export const logger = createConsola({
  level: 4,                                          // 0~5，4 = info+success+warn+error
  formatOptions: { columns: 80, colors: true, compact: false, date: true },
})
```

基于 [consola](https://github.com/unjs/consola)，提供 `logger.success/info/warn/error`。

---

## 6. `getters` glob 装配机制

### 6.1 入口 — [server/getters.ts](file:///Users/fh/Develop/trae/newsnow-1/server/getters.ts)

```ts
import * as x from "glob:./sources/{*.ts,**/index.ts}"
import type { SourceGetter } from "./types"

export const getters = (function () {
  const getters = {} as Record<SourceID, SourceGetter>
  typeSafeObjectEntries(x).forEach(([id, x]) => {
    if (x.default instanceof Function) {
      Object.assign(getters, { [id]: x.default })   // 单源：直接挂载
    } else {
      Object.assign(getters, x.default)              // 多子源：展开挂载
    }
  })
  return getters
})()
```

要点：

- **`glob:` 前缀导入** — 自定义 Rollup 插件 [tools/rollup-glob.ts](file:///Users/fh/Develop/trae/newsnow-1/tools/rollup-glob.ts) 实现
- **`{*.ts,**/index.ts}`** Glob 模式 — 同时匹配 `server/sources/bilibili.ts` 与 `server/sources/cls/index.ts`、`server/sources/coolapk/index.ts`
- **IIFE 立即执行** — 模块加载时就把 47 个源装配成 `Record<SourceID, SourceGetter>`
- **双形态归一化**：
  - `x.default` 是 Function → 单源（如 `bilibili.ts` 直接 export default defineSource(...)），以 `bilibili: getter` 形式挂载
  - `x.default` 是对象 → 多子源（如 `linuxdo.ts` 的 `default defineSource({ "linuxdo": ..., "linuxdo-hot": ... })`），展开挂载所有子源

### 6.2 Rollup 插件 — [tools/rollup-glob.ts](file:///Users/fh/Develop/trae/newsnow-1/tools/rollup-glob.ts)

自定义插件实现 `glob:` 前缀导入：

```ts
export function RollopGlob(): Plugin {
  return {
    name: "rollup-glob",
    resolveId(id, src) {
      if (!id.startsWith("glob:")) return
      return `${id}:${encodeURIComponent(src)}`     // 把 src 编码进 ID 防冲突
    },
    async load(id) {
      if (!id.startsWith("glob:")) return
      const [_, pattern, encodePath] = id.split(":")
      const currentPath = decodeURIComponent(encodePath)
      const files = await glob(pattern, {
        cwd: currentPath ? path.dirname(currentPath) : root,
        absolute: true,
      }).map(normalizePath).filter(f => f !== normalizePath(currentPath)).sort()
      map[pattern] = files

      // 生成虚拟模块代码
      const contents = files.map(file => {
        const r = file.replace("/index", "")
        const name = path.basename(r, path.extname(r))
        return `export * as ${name} from '${file}'\n`
      }).join("\n")

      // 同时写出类型声明文件
      await writeTypeDeclaration(map, path.join(root, "glob"))
      return `${contents}\n`
    },
  }
}
```

### 6.3 类型生成 — [server/glob.d.ts](file:///Users/fh/Develop/trae/newsnow-1/server/glob.d.ts)

`writeTypeDeclaration` 函数会在 `load()` 阶段同步生成 `server/glob.d.ts`，包含所有匹配文件的类型声明：

```ts
/* eslint-disable */

declare module 'glob:./sources/{*.ts,**/index.ts}' {
  export const _36kr: typeof import('./sources/_36kr')
  export const aihot: typeof import('./sources/aihot')
  // ... 47 个源
  export const cls: typeof import('./sources/cls/index')
  export const coolapk: typeof import('./sources/coolapk/index')
  // ...
  export const zhihu: typeof import('./sources/zhihu')
}
```

- **`_36kr` 带 underscore 前缀** — TS 标识符不能以数字开头，源文件名是 `_36kr.ts`
- **`cls` / `coolapk` 指向子目录的 `index.ts`** — `path.basename` 之前先 `replace("/index", "")`，所以拿到目录名
- **文件按字母排序** — 确保多次构建生成的 `.d.ts` 内容稳定（避免 git diff 噪音）

### 6.4 装配流程图

```mermaid
graph LR
    subgraph 构建期
        RG["RollopGlob 插件<br/>load() 钩子"]
        FG["fast-glob 扫描<br/>{*.ts,**/index.ts}"]
        VM["生成虚拟模块<br/>export * as bilibili from ..."]
        DT["写 server/glob.d.ts<br/>类型声明"]
    end
    subgraph 运行期
        G["getters.ts<br/>IIFE 装配"]
        M{"x.default 是<br/>Function?"}
        Single["单源挂载<br/>getters[id] = getter"]
        Multi["多子源展开<br/>Object.assign(getters, x.default)"]
        Result["Record&lt;SourceID, SourceGetter&gt;<br/>47 个源就绪"]
    end

    RG --> FG
    FG --> VM
    FG --> DT
    VM --> G
    G --> M
    M -- 是 --> Single
    M -- 否 --> Multi
    Single --> Result
    Multi --> Result
```

---

## 7. 类型定义 — [server/types.ts](file:///Users/fh/Develop/trae/newsnow-1/server/types.ts)

| 接口 | 用途 |
|---|---|
| `RSSInfo` | `rss2json` 返回的标准化 RSS 信息 |
| `RSSItem` | 单条 RSS item |
| `CacheInfo` | 缓存条目 `{ id, items, updated }` |
| `CacheRow` | DB 行结构 `{ id, data, updated }`（data 是 JSON 字符串） |
| `RSSHubInfo` / `RSSHubItem` | RSSHub JSON feed 格式 |
| `UserInfo` | user 表完整行 |
| `RSSHubOption` | `{ sorted?, limit? }` 默认 `{ sorted: true }` |
| `SourceOption` | `{ hiddenDate? }` 用于 RSS 类源隐藏日期 |
| `SourceGetter` | `() => Promise<NewsItem[]>` 源函数签名 |

---

## 8. 关键设计决策

| # | 决策 | 理由 |
|---|---|---|
| 1 | **Nitro 嵌入 Vite 而非独立服务** | dev/prod 一致，前后端共享 Vite 插件链，构建产物含 server + client |
| 2 | **`#/` 别名指向 `server/`** | 短别名，避免长相对路径，与 `@shared` 对称 |
| 3 | **`glob:` 自定义导入前缀** | 避免手写 47 个 import；自动适配新增源；类型声明自动生成 |
| 4 | **`useDatabase()` 抽象 db0** | 一套代码适配 4 种 DB（SQLite/D1/Bun/外部），切换只需 env |
| 5 | **`waitUntil` 仅在 CF 用** | 利用 CF 特性异步写缓存提升响应速度；Node 环境无此 API 用 await fallback |
| 6 | **middleware 506/401 双策略** | 506 区分"未配置"与"未授权"；401 仅在 `/api/me` 强制（`/api/s` 允许匿名读缓存） |
| 7 | **OAuth 回调用 URL query 而非 Cookie** | 注释明说 Nitro 在 CF 上 setCookie 有 bug |
| 8 | **`res.results ?? res` 兼容 D1** | 一行代码消除 SQLite/D1 返回结构差异 |
| 9 | **`getCacheTable()` 工厂模式** | 统一处理 `ENABLE_CACHE=false` 短路、`INIT_TABLE` 自动建表、异常容错 |
| 10 | **`getters` IIFE 装配** | 模块加载即就绪，避免运行时延迟；单源/多子源双形态归一化 |

---

## 9. 进一步阅读

- [04-data-sources.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/04-data-sources.md) — 47 个源的实现细节与分类矩阵
- [05-cache-and-state.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/05-cache-and-state.md) — `interval` / `TTL` / `latest` 三参数缓存决策算法
- [06-auth-and-sync.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/06-auth-and-sync.md) — OAuth + JWT 完整时序图
- [07-build-and-deploy.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/07-build-and-deploy.md) — 多 preset 部署矩阵
- [08-shared-types-and-metadata.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/08-shared-types-and-metadata.md) — `SourceID` / `NewsItem` 类型推导链
