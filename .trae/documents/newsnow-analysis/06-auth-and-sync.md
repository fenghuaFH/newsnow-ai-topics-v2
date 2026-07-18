# 06 · 认证与跨设备同步 / Auth & Sync

> NewsNow 的认证基于 GitHub OAuth + JWT，跨设备同步通过 `useSync` hook 双向同步 `PrimitiveMetadata`。本文档拆解 OAuth 流程、JWT 签发与校验、`index.html` 内嵌脚本的 token 注入技巧、`useLogin` / `useSync` hooks、`primitiveMetadataAtom` 持久化与冲突解决、`verifyPrimitiveMetadata` 防篡改校验。

---

## 1. GitHub OAuth 完整流程

### 1.1 三端点协作

| 端点 | 文件 | 角色 |
|---|---|---|
| `GET /api/enable-login` | [server/api/enable-login.ts](file:///Users/fh/Develop/trae/newsnow-1/server/api/enable-login.ts) | 前端探测是否启用登录 |
| `GET /api/login` | [server/api/login.ts](file:///Users/fh/Develop/trae/newsnow-1/server/api/login.ts) | 302 跳转到 GitHub |
| `GET /api/oauth/github?code=` | [server/api/oauth/github.ts](file:///Users/fh/Develop/trae/newsnow-1/server/api/oauth/github.ts) | OAuth 回调 + JWT 签发 |

### 1.2 OAuth + JWT 时序图

```mermaid
sequenceDiagram
    participant FE as Frontend
    participant EL as GET /api/enable-login
    participant Login as GET /api/login
    participant GH as GitHub OAuth
    participant API as GET /api/oauth/github
    participant GHU as GitHub /user API
    participant DB as UserTable
    participant HTML as index.html
    participant LS as localStorage

    FE->>EL: 应用启动时 onMount
    EL-->>FE: { enable: true, url: "https://github.com/...?client_id=..." }

    FE->>Login: 用户点击登录<br/>window.location.href
    Login-->>GH: 302 重定向
    Note over GH: 用户授权
    GH-->>API: 302 回调<br/>?code=xxx

    API->>GH: POST /login/oauth/access_token<br/>{client_id, client_secret, code}
    GH-->>API: { access_token }

    API->>GHU: GET /user<br/>Authorization: token access_token
    GHU-->>API: { id, name, avatar_url, email }

    API->>DB: addUser(id, email, "github")
    Note over DB: 幂等：不存在则 INSERT<br/>email 变化则 UPDATE

    API->>API: SignJWT({id, type}) HS256 60d
    API-->>HTML: 302 redirect /?login=github&jwt=...&user=...

    HTML->>HTML: 检测 query 三参数齐全
    HTML->>LS: setItem("jwt", JSON.stringify(jwt))
    HTML->>LS: setItem("user", user)
    HTML->>HTML: history.replaceState 清 URL

    FE->>FE: 应用挂载<br/>useSync 触发下载元数据
```

### 1.3 关键代码 — [server/api/oauth/github.ts](file:///Users/fh/Develop/trae/newsnow-1/server/api/oauth/github.ts)

```ts
// 1. 用 code 换 access_token
const response = await myFetch("https://github.com/login/oauth/access_token", {
  method: "POST",
  body: {
    client_id: process.env.G_CLIENT_ID,
    client_secret: process.env.G_CLIENT_SECRET,
    code: getQuery(event).code,
  },
  headers: { accept: "application/json" },
})

// 2. 用 access_token 拿用户信息
const userInfo = await myFetch("https://api.github.com/user", {
  headers: {
    "Accept": "application/vnd.github+json",
    "Authorization": `token ${response.access_token}`,
    "User-Agent": "NewsNow App",   // CF Worker 必须带 UA
  },
})

// 3. 幂等插入用户
await userTable.addUser(String(userInfo.id), userInfo.notification_email || userInfo.email, "github")

// 4. 签发 JWT
const jwtToken = await new SignJWT({ id: String(userInfo.id), type: "github" })
  .setExpirationTime("60d")
  .setProtectedHeader({ alg: "HS256" })
  .sign(new TextEncoder().encode(process.env.JWT_SECRET!))

// 5. 用 URL query 返回（不用 setCookie）
const params = new URLSearchParams({
  login: "github",
  jwt: jwtToken,
  user: JSON.stringify({ avatar: userInfo.avatar_url, name: userInfo.name }),
})
return sendRedirect(event, `/?${params.toString()}`)
```

### 1.4 关键设计：`client_id` 无 scope

```ts
sendRedirect(event, `https://github.com/login/oauth/authorize?client_id=${process.env.G_CLIENT_ID}`)
```

- **不带 `scope` 参数** → GitHub 默认只授予 `public_repo` 之外的只读访问
- 实际只用 `id` / `name` / `avatar_url` / `email`，不需要任何写权限
- 用户授权时看到的提示更简单（不会要求"访问你的仓库"等敏感权限）

### 1.5 关键设计：URL query 而非 Cookie

```ts
// nitro 有 bug，在 cloudflare 里没法 set cookie
// const maxAge = 60 * 24 * 60 * 60
// setCookie(event, "user_jwt", jwtToken, { maxAge })
```

注释明说 **Nitro 在 Cloudflare 上 setCookie 有 bug**，所以改用 URL query 把 `jwt` / `user` 拼到 redirect URL，由前端 [index.html](file:///Users/fh/Develop/trae/newsnow-1/index.html) 内嵌脚本检测并写入 `localStorage`。

---

## 2. `index.html` 内嵌脚本 — Token 注入

[index.html](file:///Users/fh/Develop/trae/newsnow-1/index.html) 第 51–58 行：

```html
<script>
  const query = new URLSearchParams(window.location.search)
  if (query.has("login") && query.has("user") && query.has("jwt")) {
    localStorage.setItem("user", query.get("user"))
    localStorage.setItem("jwt", JSON.stringify(query.get("jwt")))
    window.history.replaceState({}, document.title, window.location.pathname)
  }
</script>
```

### 工作流程

1. OAuth 回调 302 到 `/?login=github&jwt=...&user=...`
2. 浏览器加载 `index.html`，**在 React 挂载之前**执行这段内嵌脚本
3. 检测三个 query 参数齐全 → 写入 `localStorage`
4. `window.history.replaceState` 清除 URL 中的 query（防止用户刷新或分享 URL 泄露 token）

### 关键细节

| 操作 | 含义 |
|---|---|
| `localStorage.setItem("user", query.get("user"))` | `user` 存为原始 JSON 字符串（`{"avatar":"...","name":"..."}`） |
| `localStorage.setItem("jwt", JSON.stringify(query.get("jwt")))` | `jwt` 存为 **JSON.stringify 后的字符串**（带引号），读取时需 `JSON.parse` 或 `safeParseString` |
| `window.history.replaceState({}, title, pathname)` | 替换当前历史记录，清 URL query |

> ⚠️ `jwt` 用 `JSON.stringify` 包裹是为了与 `atomWithStorage` 的反序列化兼容（Jotai 的 `atomWithStorage` 默认用 `JSON.parse` 读取）。

---

## 3. JWT 签发与校验

### 3.1 签发 — [`jose`](https://github.com/panva/jose) SignJWT

```ts
new SignJWT({ id: userID, type: "github" })
  .setExpirationTime("60d")                    // 60 天过期
  .setProtectedHeader({ alg: "HS256" })        // HS256 对称加密
  .sign(new TextEncoder().encode(process.env.JWT_SECRET!))
```

| 字段 | 值 |
|---|---|
| Payload | `{ id: string, type: "github" }` |
| Algorithm | HS256（对称，`JWT_SECRET` 既签发也校验） |
| Expiration | 60 天 |
| Signing key | `process.env.JWT_SECRET` |

### 3.2 校验 — [server/middleware/auth.ts](file:///Users/fh/Develop/trae/newsnow-1/server/middleware/auth.ts)

```ts
const token = getHeader(event, "Authorization")?.replace(/Bearer\s*/, "")?.trim()
if (token) {
  try {
    const { payload } = await jwtVerify(token, new TextEncoder().encode(process.env.JWT_SECRET))
    if (payload?.id) {
      event.context.user = { id: payload.id, type: payload.type }
    }
  } catch {
    if (url.pathname.startsWith("/api/me"))
      throw createError({ statusCode: 401, message: "JWT verification failed" })
    else logger.warn("JWT verification failed")
  }
}
```

要点：

- **`getHeader(...).replace(/Bearer\s*/, "")`** 提取 Bearer token
- **`jwtVerify`** 来自 `jose`，自动校验签名 + 过期时间
- **不显式校验 `alg`** — `jose` 默认拒绝 `none` 算法，无需手动配置
- **`payload?.id` 存在才注入** `event.context.user` — 防御性编程
- **失败时**：`/api/me` 端点抛 401，其他端点仅 warn 不阻塞（允许匿名读缓存）

---

## 4. Middleware 三态策略

[server/middleware/auth.ts](file:///Users/fh/Develop/trae/newsnow-1/server/middleware/auth.ts) 对所有 `/api/*` 请求生效，详见 [03-backend.md §3](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/03-backend.md)。三种状态：

| 状态 | 触发条件 | 行为 |
|---|---|---|
| **未配置** | `JWT_SECRET` / `G_CLIENT_ID` / `G_CLIENT_SECRET` 任一缺失 | `event.context.disabledLogin = true`；非 `/api/s` `/api/proxy` `/api/latest` 路径抛 **506** |
| **未登录** | 启用登录但无 `Authorization` header | `/api/me` 路径抛 **401**；其他路径放行（匿名访问） |
| **已登录** | `Authorization: Bearer <jwt>` 校验成功 | 注入 `event.context.user = { id, type }`，放行 |

---

## 5. `useLogin` Hook — [src/hooks/useLogin.ts](file:///Users/fh/Develop/trae/newsnow-1/src/hooks/useLogin.ts)

### 5.1 三个 atom

```ts
const userAtom = atomWithStorage<{ name?: string, avatar?: string }>("user", {})
const jwtAtom = atomWithStorage("jwt", "")
const enableLoginAtom = atomWithStorage<{ enable: boolean, url?: string }>("login", { enable: true })
```

| Atom | localStorage key | 类型 | 用途 |
|---|---|---|---|
| `userAtom` | `"user"` | `{ name, avatar }` | 用户显示信息 |
| `jwtAtom` | `"jwt"` | `string` | JWT token |
| `enableLoginAtom` | `"login"` | `{ enable, url }` | 服务器是否启用登录 + OAuth URL |

### 5.2 `enableLoginAtom.onMount` 探测

```ts
enableLoginAtom.onMount = (set) => {
  myFetch("/enable-login").then(r => set(r)).catch(e => {
    if (e.statusCode === 506) {
      set({ enable: false })
      localStorage.removeItem("jwt")    // 清除残留 token
    }
  })
}
```

- 应用挂载时自动调用 `GET /api/enable-login`
- 服务器返回 506（未配置）→ 设置 `enable: false` + 清除 `localStorage.jwt`（防止残留 token 误导 UI）
- 成功返回 → 设置 `{ enable: true, url }`，前端登录按钮跳转用此 `url`

### 5.3 `useLogin` 返回值

```ts
return {
  loggedIn: !!jwt,                      // 是否登录
  userInfo,                              // { name, avatar }
  enableLogin: !!enableLogin.enable,     // 服务器是否启用登录
  logout,                                // 清空 localStorage + reload
  login,                                 // window.location.href = url || "/api/login"
}
```

`logout` 实现：

```ts
const logout = useCallback(() => {
  window.localStorage.clear()   // 清空所有 localStorage（包括 metadata）
  window.location.reload()
}, [])
```

> 注意：`logout` 会清空**所有** localStorage，包括 `metadata`（用户偏好）。这意味着登出会重置用户的 column 配置。

---

## 6. `primitiveMetadataAtom` — [src/atoms/primitiveMetadataAtom.ts](file:///Users/fh/Develop/trae/newsnow-1/src/atoms/primitiveMetadataAtom.ts)

### 6.1 数据结构

`PrimitiveMetadata`（[shared/types.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/types.ts#L30-L34)）：

```ts
interface PrimitiveMetadata {
  updatedTime: number                              // 最后更新时间戳
  data: Record<FixedColumnID, SourceID[]>          // 各 column 的源列表
  action: "init" | "manual" | "sync"               // 触发来源
}
```

`action` 三态：

| 值 | 含义 | 触发同步 |
|---|---|---|
| `"init"` | 应用启动时从 localStorage 读取 | ❌ 不上传 |
| `"manual"` | 用户手动修改（拖拽、focus 切换等） | ✅ debounce 10s 后上传 |
| `"sync"` | 从服务器下载 | ❌ 不上传（避免循环） |

### 6.2 `createPrimitiveMetadataAtom` 工厂

```ts
function createPrimitiveMetadataAtom(key, initialValue, preprocess) {
  const getInitialValue = () => {
    const item = localStorage.getItem(key)
    if (item) {
      const stored = JSON.parse(item)
      verifyPrimitiveMetadata(stored)             // 防篡改校验
      return preprocess({ ...stored, action: "init" })  // 预处理
    }
    return initialValue
  }

  const baseAtom = atom(getInitialValue())
  const derivedAtom = atom(
    get => get(baseAtom),
    (get, set, update) => {
      const nextValue = update instanceof Function ? update(get(baseAtom)) : update
      // 冲突解决：仅当 updatedTime 更新才写入
      if (nextValue.updatedTime > get(baseAtom).updatedTime) {
        set(baseAtom, nextValue)
        localStorage.setItem(key, JSON.stringify(nextValue))
      }
    }
  )
  return derivedAtom
}
```

### 6.3 冲突解决：`updatedTime` 比较

写入时检查：

```ts
if (nextValue.updatedTime > get(baseAtom).updatedTime) {
  set(baseAtom, nextValue)
  localStorage.setItem(key, JSON.stringify(nextValue))
}
```

- **仅当新值的 `updatedTime` 严格大于当前值才写入**
- 防止旧的同步数据覆盖本地新修改
- 防止初始化时的旧 localStorage 覆盖刚下载的新数据

### 6.4 `preprocessMetadata` 兼容性处理

```ts
export function preprocessMetadata(target: PrimitiveMetadata) {
  return {
    data: {
      ...initialMetadata,    // 以当前版本的默认 column 为底
      ...typeSafeObjectFromEntries(
        typeSafeObjectEntries(target.data)
          .filter(([id]) => initialMetadata[id])     // 过滤掉已废弃的 column
          .map(([id, s]) => {
            if (id === "focus") {
              // focus 特殊：过滤无效源 + 解析 redirect
              return [id, s.filter(k => sources[k]).map(k => sources[k].redirect ?? k)]
            }
            return [id, initialMetadata[id]]   // 非 focus column 用默认值
          }),
      ),
    },
    action: target.action,
    updatedTime: target.updatedTime,
  }
}
```

**作用**：
- **新版本 column 变化时**：旧 localStorage 中的 `data` 可能含已废弃 column → 用 `initialMetadata` 兜底
- **focus 列特殊处理**：过滤掉 `sources[k]` 不存在的源（防止已下线的源残留），并解析 `redirect`（如 `bilibili` → `bilibili-hot-search`）
- **非 focus 列**：直接用默认值（不保留用户自定义） — 这意味着只有 focus 列的配置会跨版本保留

---

## 7. `useSync` Hook — [src/hooks/useSync.ts](file:///Users/fh/Develop/trae/newsnow-1/src/hooks/useSync.ts)

### 7.1 双向同步

| 方向 | 时机 | 函数 |
|---|---|---|
| 下载（GET） | `useMount` 应用挂载时 | `downloadMetadata()` |
| 上传（POST） | `useDebounce(10s)` + `action === "manual"` | `uploadMetadata()` |

### 7.2 上传逻辑

```ts
async function uploadMetadata(metadata: PrimitiveMetadata) {
  const jwt = safeParseString(localStorage.getItem("jwt"))
  if (!jwt) return
  await myFetch("/me/sync", {
    method: "POST",
    headers: { Authorization: `Bearer ${jwt}` },
    body: {
      data: metadata.data,
      updatedTime: metadata.updatedTime,
    },
  })
}
```

**`useDebounce` 触发**：

```ts
useDebounce(async () => {
  if (primitiveMetadata.action === "manual") {
    await uploadMetadata(primitiveMetadata)
  }
}, 10000, [primitiveMetadata])   // 10 秒防抖
```

- 仅当 `action === "manual"` 时上传（避免 `init` / `sync` 触发循环）
- 10 秒防抖：用户连续拖拽时只上传最后一次

### 7.3 下载逻辑

```ts
async function downloadMetadata() {
  const jwt = safeParseString(localStorage.getItem("jwt"))
  if (!jwt) return
  const { data, updatedTime } = await myFetch("/me/sync", {
    headers: { Authorization: `Bearer ${jwt}` },
  })
  if (data) {
    return { action: "sync", data, updatedTime }   // action 设为 sync
  }
}
```

**`useMount` 触发**：

```ts
useMount(() => {
  const fn = async () => {
    const metadata = await downloadMetadata()
    if (metadata) {
      setPrimitiveMetadata(preprocessMetadata(metadata))   // 预处理后写入 atom
    }
  }
  fn()
})
```

### 7.4 错误处理

```ts
try {
  ...
} catch (e: any) {
  if (e.statusCode !== 506) {
    toaster("身份校验失败，无法同步，请重新登录", {
      type: "error",
      action: { label: "登录", onClick: login },
    })
    logout()    // 自动登出
  }
}
```

- **506** 服务器未配置登录 → 静默忽略（正常情况）
- **其他错误**（401 等）→ toast 提示 + 自动 `logout()`（清 localStorage + reload）

---

## 8. 同步冲突解决状态图

```mermaid
stateDiagram-v2
    [*] --> Init: 应用启动
    Init --> ReadingLocal: 读 localStorage
    ReadingLocal --> LocalReady: verifyPrimitiveMetadata + preprocess
    LocalReady --> Downloading: useMount 触发 GET /me/sync

    Downloading --> DownloadSuccess: 200 + data
    Downloading --> DownloadEmpty: 200 但无 data
    Downloading --> DownloadFail: 401/网络错误
    Downloading --> DownloadSkip: 506 未配置

    DownloadSuccess --> CompareTime: preprocessMetadata
    CompareTime --> OverwriteLocal: server.updatedTime > local.updatedTime
    CompareTime --> KeepLocal: server.updatedTime <= local.updatedTime
    OverwriteLocal --> Idle: action=sync, 不触发上传
    KeepLocal --> Idle
    DownloadEmpty --> Idle
    DownloadSkip --> Idle
    DownloadFail --> Logout: toast + logout

    Idle --> UserEdit: 用户拖拽/focus
    UserEdit --> Debouncing: action=manual, updatedTime=now
    Debouncing --> Uploading: 10s 防抖后
    Uploading --> UploadSuccess: 200
    Uploading --> UploadFail: 401/网络错误
    UploadSuccess --> Idle
    UploadFail --> Logout: toast + logout
    Logout --> [*]
```

---

## 9. `verifyPrimitiveMetadata` 防篡改校验

[shared/verify.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/verify.ts)：

```ts
function isRecord(target: unknown): target is Record<string, unknown> {
  return typeof target === "object" && target !== null && !Array.isArray(target)
}

export function verifyPrimitiveMetadata(target: unknown) {
  if (!isRecord(target) || typeof target.updatedTime !== "number" || !isRecord(target.data)) {
    throw new Error("Invalid primitive metadata")
  }

  for (const sources of Object.values(target.data)) {
    if (!Array.isArray(sources) || !sources.every(source => typeof source === "string")) {
      throw new Error("Invalid primitive metadata")
    }
  }
}
```

### 校验规则

| 字段 | 校验 |
|---|---|
| `target` | 必须是对象（非 null / 非 array） |
| `target.updatedTime` | 必须是 `number` |
| `target.data` | 必须是对象 |
| `target.data` 的每个值 | 必须是 `string[]` |

### 使用位置

| 位置 | 用途 |
|---|---|
| [src/atoms/primitiveMetadataAtom.ts](file:///Users/fh/Develop/trae/newsnow-1/src/atoms/primitiveMetadataAtom.ts#L15) | 启动时读 localStorage 后校验 |
| [server/api/me/sync.ts](file:///Users/fh/Develop/trae/newsnow-1/server/api/me/sync.ts#L19) | POST 上传时校验 |

**防御场景**：
- 用户手动篡改 localStorage → 启动时校验失败 → fallback 到 `initialValue`
- 客户端构造恶意 POST body → 服务端校验失败 → 抛 500（被外层 catch）

---

## 10. `UserTable` — 用户表

[server/database/user.ts](file:///Users/fh/Develop/trae/newsnow-1/server/database/user.ts)

### 10.1 SQL Schema

```sql
CREATE TABLE IF NOT EXISTS user (
  id TEXT PRIMARY KEY,        -- GitHub user id
  email TEXT,
  data TEXT,                  -- JSON.stringify(metadata.data)
  type TEXT,                  -- "github"
  created INTEGER,
  updated INTEGER
);
CREATE INDEX IF NOT EXISTS idx_user_id ON user(id);
```

### 10.2 `addUser` 幂等逻辑

```ts
async addUser(id, email, type) {
  const u = await this.getUser(id)
  if (!u) {
    // 不存在：INSERT
    await this.db.prepare(`INSERT INTO user (id, email, data, type, created, updated) VALUES (?, ?, ?, ?, ?, ?)`)
      .run(id, email, "", type, now, now)
  } else if (u.email !== email && u.type !== type) {
    // email 或 type 变化：UPDATE
    await this.db.prepare(`UPDATE user SET email = ?, updated = ? WHERE id = ?`).run(email, now, id)
  } else {
    // 已存在且无变化：no-op
  }
}
```

> ⚠️ **逻辑疑似 bug**：`u.email !== email && u.type !== type` 用 `&&`，意味着只有 email 与 type **同时**变化才更新。注释作者意图可能是 `||`（任一变化即更新）。但实际 GitHub user id 是稳定的，type 永远是 `"github"`，所以这个分支几乎不会触发。

### 10.3 `setData` 与 `getData`

```ts
async setData(key, value, updatedTime = Date.now()) {
  const state = await this.db.prepare(`UPDATE user SET data = ?, updated = ? WHERE id = ?`)
    .run(value, updatedTime, key)
  if (!state.success) throw new Error(`set user ${key} data failed`)
}

async getData(id) {
  const row = await this.db.prepare(`SELECT data, updated FROM user WHERE id = ?`).get(id)
  if (!row) throw new Error(`user ${id} not found`)
  return row
}
```

- `setData` 用 `UPDATE` 而非 `INSERT OR REPLACE`（依赖 `addUser` 已创建记录）
- `state.success` 检查 — CF D1 的 `run()` 返回 `{ success: boolean }`，SQLite 也兼容

---

## 11. `localStorage` 键约定速查

| Key | 类型 | 写入位置 | 读取位置 |
|---|---|---|---|
| `"jwt"` | JSON.stringify 后的 string | `index.html` 内嵌脚本 | `useSync` / `card.tsx`（强制刷新时） |
| `"user"` | JSON string `{avatar, name}` | `index.html` 内嵌脚本 | `userAtom` |
| `"login"` | JSON string `{enable, url}` | `enableLoginAtom`（onMount 后） | `enableLoginAtom` |
| `"metadata"` | JSON string `PrimitiveMetadata` | `primitiveMetadataAtom` setter | `primitiveMetadataAtom` 初始化 |

`logout()` 时 `window.localStorage.clear()` 会清空所有上述键。

---

## 12. 关键设计决策

| # | 决策 | 理由 |
|---|---|---|
| 1 | **GitHub OAuth 无 scope** | 只需 id + name + avatar，最小权限原则 |
| 2 | **JWT 用 HS256 对称加密** | 单服务器场景无需 RS256 非对称；`JWT_SECRET` 既签发也校验，简单 |
| 3 | **JWT 60 天过期** | 平衡安全性与用户体验，过期后需重新登录 |
| 4 | **URL query 而非 Cookie** | Nitro 在 CF 上 setCookie 有 bug |
| 5 | **`index.html` 内嵌脚本** | 在 React 挂载前写 localStorage，避免 token 在 JS 加载期间暴露在 URL |
| 6 | **`replaceState` 清 URL** | 防止用户刷新或分享 URL 泄露 token |
| 7 | **`/api/me` 强制 401，`/api/s` 允许匿名** | 用户数据需保护；新闻数据可匿名读缓存 |
| 8 | **`updatedTime` 冲突解决** | 仅当 newer 才写入，防止旧同步数据覆盖本地新修改 |
| 9 | **`action: "manual"` 才上传** | 避免 `init` / `sync` 触发循环上传 |
| 10 | **10s 防抖上传** | 用户连续拖拽时只上传最后一次，减少请求 |
| 11 | **`verifyPrimitiveMetadata` 双端校验** | 前端防 localStorage 篡改，后端防恶意 POST |
| 12 | **`preprocessMetadata` 兼容性** | 新版本 column 变化时用 `initialMetadata` 兜底 |
| 13 | **focus 列跨版本保留，其他列不保留** | focus 是用户最在意的；其他列默认值随版本迭代 |

---

## 13. 进一步阅读

- [03-backend.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/03-backend.md) — Middleware 三态策略与 `UserTable` 类
- [05-cache-and-state.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/05-cache-and-state.md) — `latest` 强制刷新与登录状态联动
- [08-shared-types-and-metadata.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/08-shared-types-and-metadata.md) — `PrimitiveMetadata` 类型与 `FixedColumnID`
- [09-key-flows.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/09-key-flows.md) — 登录与跨设备同步完整时序图
