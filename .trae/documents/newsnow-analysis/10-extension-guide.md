# 10 · 扩展开发指南 / Extension Guide

> 本文给出在 NewsNow 中新增数据源 / column / API 端点 / 依赖的标准化步骤，以及常见坑与对策。基于 [CONTRIBUTING.md](file:///Users/fh/Develop/trae/newsnow-1/CONTRIBUTING.md) 官方文档 + 实际代码梳理。

---

## 1. 新增数据源 6 步法

```mermaid
flowchart TD
    S1[Step 1<br/>注册元信息到 pre-sources.ts] --> S2[Step 2<br/>创建 server/sources/ 文件]
    S2 --> S3[Step 3<br/>选择源工厂]
    S3 --> S4[Step 4<br/>实现 getter 返回 NewsItem[]]
    S4 --> S5[Step 5<br/>运行 pnpm presource]
    S5 --> S6[Step 6<br/>pnpm dev 验证 + 提交 PR]
```

### Step 1 — 在 [shared/pre-sources.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/pre-sources.ts) 注册元信息

**单源形式**：

```ts
"newsource": {
  name: "新源",
  color: "blue",          // 见 Color 类型（unocss/preset-mini colors）
  home: "https://example.com",
  column: "tech",         // HiddenColumnID: china/world/tech/finance/sports
  type: "hottest",        // 可选：hottest | realtime
  interval: Time.Default, // 可选，默认 10min
  disable: "cf",          // 可选：true | "cf"
  desc: "可选描述",
  title: "可选副标题",
},
```

**多子源形式**：

```ts
"newsource": {
  name: "新源",
  color: "blue",
  home: "https://example.com",
  column: "tech",         // 父级默认 column，子级可覆盖
  sub: {
    "sub-id-1": {
      title: "子源 1",
      type: "hottest",
      // column / interval / disable 等均可覆盖
    },
    "sub-id-2": {
      title: "子源 2",
      type: "realtime",
      interval: Time.Fast,
    },
  },
},
```

**字段语义**：

| 字段 | 必填 | 用途 |
|---|---|---|
| `name` | ✅ | 源名称（显示在卡片标题） |
| `color` | ✅ | 主题色（影响 UI 与 UnoCSS safelist） |
| `home` | ✅ | 站点首页（用于 favicon 下载与外链） |
| `column` | 父级必填 | 所属列（HiddenColumnID） |
| `type` | — | `hottest` 出现在"最热"列；`realtime` 出现在"实时"列 |
| `interval` | — | 缓存新鲜度，默认 `Time.Default`（10min） |
| `title` | — | 副标题（显示在 name 下方） |
| `desc` | — | 描述（鼠标悬停可见） |
| `disable` | — | `true` 完全禁用 / `"cf"` 仅 CF 环境禁用 |
| `sub` | — | 子源字典（展开为 `id-subId`） |
| `redirect` | 自动生成 | 第一个子源会自动 `redirect` 到 `id-subId-0` |

**`redirect` 字段**：`genSources()` 自动为多子源的第一个子源设置 `redirect`，例如 `bilibili → bilibili-hot-search`。前端点击 `bilibili` 会跳转到 `bilibili-hot-search`，保留旧 id 兼容历史。

### Step 2 — 在 [server/sources/](file:///Users/fh/Develop/trae/newsnow-1/server/sources/) 创建文件

| 场景 | 文件路径 | 示例 |
|---|---|---|
| 单源 | `server/sources/{id}.ts` | [server/sources/zhihu.ts](file:///Users/fh/Develop/trae/newsnow-1/server/sources/zhihu.ts) |
| 多子源（简单） | `server/sources/{id}.ts` 导出 `defineSource(Record)` | [server/sources/bilibili.ts](file:///Users/fh/Develop/trae/newsnow-1/server/sources/bilibili.ts) |
| 多子源（复杂，需 utils） | `server/sources/{id}/index.ts` + `utils.ts` | [server/sources/cls/](file:///Users/fh/Develop/trae/newsnow-1/server/sources/cls/) |

**文件名约定**：

- 不能以数字开头（TS 标识符限制），如 `_36kr.ts`（用 `_` 前缀）
- RollopGlob 插件会把 `cls/index.ts` 的导出名识别为 `cls`（去掉 `/index`）
- 自身文件会被过滤（避免循环引用）

### Step 3 — 选择合适的源工厂

来源：[server/utils/source.ts](file:///Users/fh/Develop/trae/newsnow-1/server/utils/source.ts)。

| 工厂 | 签名 | 适用场景 |
|---|---|---|
| `defineSource(getter)` | `(getter: SourceGetter) => SourceGetter` | 单源，直接 HTTP API |
| `defineSource(Record)` | `(R: Partial<Record<AllSourceID, SourceGetter>>) => R` | 同一站点多子源 |
| `defineRSSSource(url, option?)` | `(url: string, option?) => SourceGetter` | RSS XML 源（用 [rss2json](file:///Users/fh/Develop/trae/newsnow-1/server/utils/rss2json.ts)） |
| `defineRSSHubSource(route, ...)` | `(route, RSSHubOptions?, sourceOption?) => SourceGetter` | 走 RSSHub 服务 |
| `proxySource(proxyUrl, source)` | `(proxyUrl: string, source: SourceGetter) => SourceGetter` | CF 环境代理 fallback |

**决策树**：

```mermaid
flowchart TD
    Start[新增源] --> Q1{源提供 RSS?}
    Q1 -- 是 --> RSS[defineRSSSource]
    Q1 -- 否 --> Q2{源在 RSSHub 支持?}
    Q2 -- 是 --> RSSHub[defineRSSHubSource]
    Q2 -- 否 --> Q3{同站点多子源?}
    Q3 -- 是 --> Q4{子源逻辑差异大?<br/>需要 utils?}
    Q4 -- 是 --> SubDir[子目录 + defineSource Record]
    Q4 -- 否 --> Single[单文件 + defineSource Record]
    Q3 -- 否 --> Single2[单文件 + defineSource]
    RSS --> Q5{CF 环境访问受限?}
    RSSHub --> Q5
    Single --> Q5
    Single2 --> Q5
    SubDir --> Q5
    Q5 -- 是 --> Proxy[proxySource 包装]
    Q5 -- 否 --> Done[导出 default]
    Proxy --> Done
```

**工厂代码摘要**：

```ts
// defineSource 是恒等函数，仅用于类型约束
export function defineSource(source: SourceGetter): SourceGetter
export function defineSource(source: R): R

// defineRSSSource 用 fast-xml-parser 解析 RSS
export function defineRSSSource(url: string, option?: SourceOption): SourceGetter {
  return async () => {
    const data = await rss2json(url)
    if (!data?.items.length) throw new Error("Cannot fetch rss data")
    return data.items.map(item => ({
      title: item.title,
      url: item.link,
      id: item.link,
      pubDate: !option?.hiddenDate ? item.created : undefined,
    }))
  }
}

// defineRSSHubSource 走 https://rsshub.rssforever.com
export function defineRSSHubSource(route, RSSHubOptions?, sourceOption?): SourceGetter {
  return async () => {
    const url = new URL(route, "https://rsshub.rssforever.com")
    url.searchParams.set("format", "json")
    // ... 返回 NewsItem[]
  }
}

// proxySource 仅 CF 环境走代理
export function proxySource(proxyUrl: string, source: SourceGetter) {
  return process.env.CF_PAGES
    ? defineSource(async () => {
        const data = await myFetch(proxyUrl)
        return data.items
      })
    : source
}
```

### Step 4 — 实现 getter 返回 `NewsItem[]`

**NewsItem 类型**（来自 [shared/types.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/types.ts)）：

```ts
interface NewsItem {
  id: string | number       // 必填：唯一标识（用于 React key）
  title: string              // 必填：标题
  url: string                // 必填：详情链接
  mobileUrl?: string         // 可选：移动端链接
  pubDate?: number | string  // 可选：发布时间（推荐 ms 时间戳）
  extra?: {
    hover?: string           // 悬停提示
    date?: number | string   // 格式化日期
    info?: false | string    // 附加信息（如 "1w+ 观看"）
    diff?: number            // 时间差（相对时间显示）
    icon?: false | string | { url: string; scale: number }  // 行首图标
  }
}
```

**字段约定速查**：

| 字段 | 类型 | 必填 | 用途 |
|---|---|---|---|
| `id` | string \| number | ✅ | 唯一标识（用于 React key） |
| `title` | string | ✅ | 标题 |
| `url` | string | ✅ | 详情链接 |
| `mobileUrl` | string | — | 移动端链接（isMobile 时用） |
| `pubDate` | number \| string | — | 推荐用 ms 时间戳 |
| `extra.hover` | string | — | 鼠标悬停卡片显示 |
| `extra.date` | number \| string | — | 自定义日期显示 |
| `extra.info` | false \| string | — | 卡片右下角附加信息 |
| `extra.diff` | number | — | 时间差（用于相对时间排序） |
| `extra.icon` | false \| string \| { url, scale } | — | 行首图标 URL |

**典型实现示例**（来自 [server/sources/bilibili.ts](file:///Users/fh/Develop/trae/newsnow-1/server/sources/bilibili.ts) 的 hot-video）：

```ts
interface HotVideoRes {
  code: number
  data: {
    list: {
      bvid: string
      title: string
      pubdate: number
      desc: string
      pic: string
      owner: { name: string }
      stat: { view: number; like: number }
    }[]
  }
}

const hotVideo = defineSource(async () => {
  const url = "https://api.bilibili.com/x/web-interface/popular"
  const res: HotVideoRes = await myFetch(url)
  return res.data.list.map(video => ({
    id: video.bvid,
    title: video.title,
    url: `https://www.bilibili.com/video/${video.bvid}`,
    pubDate: video.pubdate * 1000,    // 秒 → 毫秒
    extra: {
      info: `${video.owner.name} · ${formatNumber(video.stat.view)}观看 · ${formatNumber(video.stat.like)}点赞`,
      hover: video.desc,
      icon: video.pic,
    },
  }))
})

function formatNumber(num: number): string {
  if (num >= 10000) return `${Math.floor(num / 10000)}w+`
  return num.toString()
}

export default defineSource({
  "bilibili": hotSearch,           // redirect 到 hot-search
  "bilibili-hot-search": hotSearch,
  "bilibili-hot-video": hotVideo,
  "bilibili-ranking": ranking,
})
```

**关键约定**：

- `myFetch` 已封装 UA 伪装 / 10s 超时 / 3 次重试，**直接用，不要 `fetch`**
- `pubDate` 必须是 ms 时间戳，秒级时间戳需 `* 1000`
- 多子源导出形式：`defineSource({ "id-sub1": getter1, "id-sub2": getter2 })`
- 第一个子源要同时为父 id（`bilibili`）提供 getter，因为父 id 自动 redirect 到第一个子源

### Step 5 — 运行 `pnpm presource` 重新生成产物

```bash
pnpm presource
# = tsx ./scripts/favicon.ts && tsx ./scripts/source.ts
```

**会更新 3 个文件**（[shared/sources.json](file:///Users/fh/Develop/trae/newsnow-1/shared/sources.json) / [shared/pinyin.json](file:///Users/fh/Develop/trae/newsnow-1/shared/pinyin.json) / [shared/updated-sources.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/updated-sources.ts)）+ 下载 favicon 到 `public/icons/{id}.png`。

**必须运行**，否则：

- 前端 `metadata` 装配看不到新源
- 源搜索（cmdk 命令面板）找不到新源
- "更新"列不会包含新源

### Step 6 — 本地 `pnpm dev` 验证 + 提交 PR

```bash
# 创建 feature branch
git checkout -b feature-newsource

# 启动开发服务器
pnpm dev

# 浏览器访问 http://localhost:5173 验证
# 1. 新源出现在对应 column 下
# 2. 点击卡片能正常拉取数据
# 3. 源搜索能命中

# 提交（commit 规范参考现有 git log）
git add .
git commit -m "Add new source: newsource"

# Push 并创建 PR
git push origin feature-newsource
```

---

## 2. 常见坑与对策

| 坑 | 现象 | 对策 |
|---|---|---|
| 反爬 UA 检测 | 403 Forbidden | `myFetch` 默认 UA 已伪装；必要时 `myFetch(url, { headers: { "User-Agent": "..." } })` |
| 中文编码（GBK/GB2312） | 乱码 | 用 [iconv-lite](file:///Users/fh/Develop/trae/newsnow-1/) 解码：`iconv.decode(Buffer.from(await res.arrayBuffer()), "gbk")` |
| CF 环境限制 | 部分源在 CF Pages 不可用 | 在 [pre-sources.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/pre-sources.ts) 加 `disable: "cf"`，参考 `bilibili-hot-video` |
| RSSHub 不稳定 | 偶发 502 | 配 `proxySource(proxyUrl, source)`，CF 环境走代理 |
| Cookie 失效 | 401 / 403 | 参考 [server/sources/weibo.ts](file:///Users/fh/Develop/trae/newsnow-1/server/sources/weibo.ts) 硬编码 Cookie（短期方案） |
| 复杂 token 生成 | 接口需要签名 | 参考 [server/sources/coolapk/utils.ts](file:///Users/fh/Develop/trae/newsnow-1/server/sources/coolapk/utils.ts) 的 token 生成逻辑 |
| sign 哈希需求 | 接口需要 sign 参数 | 参考 [server/sources/cls/utils.ts](file:///Users/fh/Develop/trae/newsnow-1/server/sources/cls/utils.ts)（SHA-1 → MD5） |
| interval 过短被风控 | IP 被封 | 至少 `Time.Default`（10min），实时类用 `Time.Realtime`（2min） |
| cheerio 解析慢 | 卡顿 | 减少选择器复杂度；可考虑正则替代 |
| `pubDate` 单位错误 | 时间显示错乱 | API 返回秒级时间戳需 `* 1000` 转毫秒 |
| 文件名以数字开头 | TS 编译错误 | 加 `_` 前缀，如 `_36kr.ts` |
| 子源 redirect 缺失 | 点击父 id 404 | 父 id 必须提供 getter（通常等同于第一个子源） |
| 类型错误 | `SourceID` 不匹配 | 检查 [shared/types.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/types.ts) 的条件类型，`disable: true` 的源不会出现在 `SourceID` |
| presource 后仍看不到新源 | metadata 缺失 | 检查 [shared/sources.json](file:///Users/fh/Develop/trae/newsnow-1/shared/sources.json) 是否包含新 id；重启 dev server |

---

## 3. 新增 column

### 3.1 步骤

1. **[shared/metadata.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/metadata.ts)** 的 `columns` 对象加新 key：

   ```ts
   export const columns = {
     // ...现有 9 个
     "game": { zh: "游戏" },
   } as const
   ```

2. **决定 column 类型**：

   - 加入 `fixedColumnIds`（出现在顶部导航）：`["focus", "hottest", "realtime", "updated", ...]`
   - 默认归入 `hiddenColumns`（出现在"更多"菜单）

3. **[shared/types.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/types.ts)** 的 `ColumnID` 类型自动扩展（`keyof typeof columns`）

4. **给源打上 column**：在 [shared/pre-sources.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/pre-sources.ts) 把相关源的 `column` 改为 `"game"`

5. **若加入 `fixedColumnIds`**：需要实现 metadata 装配分支：

   ```ts
   // shared/metadata.ts
   case "game":
     return [k, {
       name: v.zh,
       sources: typeSafeObjectEntries(sources)
         .filter(([, v]) => v.column === "game" && !v.redirect)
         .map(([k]) => k),
     }]
   ```

   默认分支已按 `column === k` 过滤，故若不加 `fixedColumnIds` 则无需改 metadata 装配逻辑。

6. **运行 `pnpm presource` + `pnpm dev` 验证**

### 3.2 注意事项

- `fixedColumnIds` 中的 column 必须在 [src/routes/c.$column.tsx](file:///Users/fh/Develop/trae/newsnow-1/src/routes/c.$column.tsx) 的 `beforeLoad` 校验列表中（否则 redirect `/`）
- 改 `fixedColumnIds` 会影响 `PrimitiveMetadata.data` 结构（`Record<FixedColumnID, SourceID[]>`），旧用户的 localStorage metadata 需通过 `preprocessMetadata` 兼容
- `focus` / `hottest` / `realtime` / `updated` 是特殊列（在 metadata 装配中有专属 case），不要轻易改名

---

## 4. 新增 API 端点

### 4.1 步骤

1. **在 [server/api/](file:///Users/fh/Develop/trae/newsnow-1/server/api/) 下创建文件**（文件路径即路由路径）：

   | 文件 | 路由 |
   |---|---|
   | `server/api/foo.ts` | `GET /api/foo` |
   | `server/api/foo.post.ts` | `POST /api/foo` |
   | `server/api/foo/[id].ts` | `GET /api/foo/:id` |
   | `server/api/foo/index.ts` | `GET /api/foo` |
   | `server/api/foo/bar.ts` | `GET /api/foo/bar` |

2. **用 h3 的 `defineEventHandler`**：

   ```ts
   // server/api/hello.ts
   export default defineEventHandler(async (event) => {
     const query = getQuery(event)           // ?a=1&b=2
     const body = await readBody(event)      // POST body
     const user = event.context.user         // 已登录用户（middleware 注入）

     return {
       message: "hello",
       user: user?.name,
       time: Date.now(),
     }
   })
   ```

3. **若需鉴权**：依赖 [server/middleware/auth.ts](file:///Users/fh/Develop/trae/newsnow-1/server/middleware/auth.ts) 已注入的 `event.context.user`：

   - `event.context.user` 存在 → 已登录
   - `event.context.user` 不存在 → 未登录（middleware 已根据情况返回 401 或 506）

4. **返回值**：h3 自动序列化对象为 JSON，无需手动 `JSON.stringify`

### 4.2 自动 import

[server/utils/](file:///Users/fh/Develop/trae/newsnow-1/server/utils/) 与 [shared/](file:///Users/fh/Develop/trae/newsnow-1/shared/) 下的导出会被 Nitro 自动 import，可直接使用：

- `defineEventHandler` / `getQuery` / `readBody` / `createError`（h3）
- `myFetch` / `defineSource` / `defineRSSSource` / `rss2json` / `md5` / `parseRelativeDate`
- `sources` / `metadata` / `consts`

### 4.3 数据库访问

```ts
const db = useDatabase()           // db0 实例（多 preset 抽象）
const cache = await Cache.get(id)  // 缓存类
const user = await UserTable.findById(id)  // 用户类
```

参考 [server/database/cache.ts](file:///Users/fh/Develop/trae/newsnow-1/server/database/cache.ts) 与 [server/database/user.ts](file:///Users/fh/Develop/trae/newsnow-1/server/database/user.ts)。

---

## 5. 修改 PWA manifest

### 5.1 修改 [pwa.config.ts](file:///Users/fh/Develop/trae/newsnow-1/pwa.config.ts) 而非生成的 `manifest.webmanifest`

```ts
const pwaOption: Partial<VitePWAOptions> = {
  filename: "swx.js",
  manifest: {
    name: "NewsNow",
    short_name: "NewsNow",
    description: "...",
    theme_color: "#F14D42",
    icons: [
      { src: "pwa-192x192.png", sizes: "192x192", type: "image/png" },
      { src: "pwa-512x512.png", sizes: "512x512", type: "image/png" },
      { src: "pwa-512x512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "pwa-512x512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  },
  workbox: { navigateFallbackDenylist: [/^\/api/] },
  devOptions: { enabled: process.env.SW_DEV === "true", type: "module", navigateFallback: "index.html" },
}
```

### 5.2 注意点

- `includeAssets` 必须包含 `icon.svg` + `apple-touch-icon.png`，否则 iOS 安装图标不显示
- icon 尺寸：192×192（最小） + 512×512（推荐）
- maskable icon 必须有 `purpose: "maskable"`（Android 自适应图标）
- 改 `theme_color` 需同步 [index.html](file:///Users/fh/Develop/trae/newsnow-1/index.html) 的 `<meta name="theme-color" content="#F14D42">`
- 改 `name` / `short_name` 后需重新部署并提示用户重新安装 PWA
- dev 模式默认不注册 SW（`SW_DEV=true` 开启），改完 config 后 `pnpm dev` 即可验证

---

## 6. 添加新依赖

### 6.1 步骤

```bash
# 1. 安装
pnpm add <package>

# 2. 若是 dev 依赖
pnpm add -D <package>
```

### 6.2 检查清单

| 依赖类型 | 需更新的配置 | 原因 |
|---|---|---|
| 原生包（含 native binding） | [package.json](file:///Users/fh/Develop/trae/newsnow-1/package.json) `pnpm.onlyBuiltDependencies` | pnpm 默认不执行 postinstall，需白名单允许编译 |
| 与 h3 / nitro / vite 版本冲突 | `pnpm.overrides` | 强制对齐子依赖版本 |
| 需全局锁定版本 | `pnpm.resolutions` | 如 dayjs / db0 / nitropack |
| 修改了第三方包源码 | `pnpm patch <package>` → 生成 `patches/*.patch` → 提交补丁文件 + 加到 `pnpm.patchedDependencies` | 持久化补丁，安装时自动应用 |

### 6.3 示例：添加 sharp（图像处理）

```jsonc
// package.json
"pnpm": {
  "onlyBuiltDependencies": [
    // ...existing
    "sharp"  // 已在列表中
  ]
}
```

### 6.4 示例：patch 第三方包

```bash
# 1. 进入 patch 模式
pnpm patch dayjs

# 2. 编辑临时目录中的 dayjs 文件

# 3. 提交补丁
pnpm patch-commit /tmp/tmp-xxxx/dayjs

# 4. 自动生成 patches/dayjs.patch 并写入 package.json
#    "pnpm": { "patchedDependencies": { "dayjs": "patches/dayjs.patch" } }

# 5. 提交 patches/dayjs.patch 到 git
```

参考 [patches/dayjs.patch](file:///Users/fh/Develop/trae/newsnow-1/patches/dayjs.patch) 的实际改动（修改了 duration 插件的 `MILLISECONDS_A_MONTH` 与 `add`/`subtract` 行为）。

---

## 7. 测试与类型检查

### 7.1 测试

```bash
pnpm test
# = vitest -c vitest.config.ts
```

**测试文件位置**（见 [vitest.config.ts](file:///Users/fh/Develop/trae/newsnow-1/vitest.config.ts) `include`）：

- `server/**/*.test.ts`
- `shared/**/*.test.ts`
- `test/**/*.test.ts`

**现有测试**：

- [server/utils/date.test.ts](file:///Users/fh/Develop/trae/newsnow-1/server/utils/date.test.ts) — `parseRelativeDate` 单元测试
- [test/common.test.ts](file:///Users/fh/Develop/trae/newsnow-1/test/common.test.ts) — 通用测试

**编写测试**：

```ts
// server/sources/bilibili.test.ts
import { describe, it, expect } from "vitest"

describe("bilibili formatNumber", () => {
  it("should format numbers >= 10000", () => {
    expect(formatNumber(12345)).toBe("1w+")
    expect(formatNumber(9999)).toBe("9999")
  })
})
```

`vitest.config.ts` 已配置 h3 与 `server/utils` / `shared` 的自动 import，测试中可直接使用。

### 7.2 类型检查

```bash
pnpm typecheck
# = tsc --noEmit -p tsconfig.node.json && tsc --noEmit -p tsconfig.app.json
```

**前后端分离**：

- [tsconfig.app.json](file:///Users/fh/Develop/trae/newsnow-1/tsconfig.app.json) — 前端（src + shared + imports.app.d.ts）
- [tsconfig.node.json](file:///Users/fh/Develop/trae/newsnow-1/tsconfig.node.json) — 后端 + 脚本 + 配置（server + *.config.* + shared + test + scripts + tools + dist/.nitro/types）

**常见错误**：

- `Cannot find module 'glob:...'` — [server/glob.d.ts](file:///Users/fh/Develop/trae/newsnow-1/server/glob.d.ts) 未生成，先跑 `pnpm dev` 或 `pnpm build`
- `Cannot find name 'myFetch'` — `imports.app.d.ts` 未生成，检查 unimport 配置
- `Type 'X' is not assignable to type 'SourceID'` — 检查 [shared/types.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/types.ts) 的条件类型，可能源被 `disable: true` 过滤

### 7.3 Lint

```bash
pnpm lint
# = eslint
```

**配置**：[eslint.config.mjs](file:///Users/fh/Develop/trae/newsnow-1/eslint.config.mjs) 基于 `@ourongxing/eslint-config` + `react` 插件（src 目录）。

**忽略**：`src/routeTree.gen.ts` / `imports.app.d.ts` / `public/` / `.vscode` / `**/*.json`

---

## 8. 提交规范

### 8.1 pre-commit hook

[package.json](file:///Users/fh/Develop/trae/newsnow-1/package.json) 配置：

```json
"simple-git-hooks": {
  "pre-commit": "npx lint-staged"
},
"lint-staged": {
  "*": "eslint --fix"
}
```

每次 `git commit` 自动对所有暂存文件执行 `eslint --fix`。

### 8.2 Commit message

参考现有 git log 风格（无强制 Conventional Commits）：

- `Add new source: bilibili-hot-video`
- `Fix weibo cookie`
- `Update deps`
- `Refactor cache logic`

### 8.3 创建 PR

```bash
git checkout -b feature-{name}
# 修改 + commit
git push origin feature-{name}
# 在 GitHub 上创建 PR 到 ourongxing/newsnow main 分支
```

---

## 9. 扩展开发 Checklist

新增数据源时按此清单逐项检查：

- [ ] [shared/pre-sources.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/pre-sources.ts) 已注册元信息（name/color/home/column 必填）
- [ ] [server/sources/](file:///Users/fh/Develop/trae/newsnow-1/server/sources/) 已创建文件（文件名不以数字开头）
- [ ] 选择合适的源工厂（defineSource / defineRSSSource / defineRSSHubSource / proxySource）
- [ ] getter 返回 `NewsItem[]`，必填字段 `id` / `title` / `url`
- [ ] `pubDate` 为 ms 时间戳（秒级 × 1000）
- [ ] 多子源导出 `defineSource(Record)`，父 id 提供等同第一个子源的 getter
- [ ] `pnpm presource` 已运行，[shared/sources.json](file:///Users/fh/Develop/trae/newsnow-1/shared/sources.json) 含新 id
- [ ] `pnpm dev` 验证：新源在 column 下可见、点击拉取正常、源搜索可命中
- [ ] `pnpm typecheck` 通过
- [ ] `pnpm lint` 通过
- [ ] CF 环境受限时已加 `disable: "cf"`
- [ ] favicon 已下载到 `public/icons/{id}.png`（presource 自动）
- [ ] commit message 简洁清晰
- [ ] 创建 PR 到 main 分支

---

## 10. 相关文档交叉引用

- 47 源体系详解 → [04-data-sources.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/04-data-sources.md)
- 源 ID 类型魔术 → [08-shared-types-and-metadata.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/08-shared-types-and-metadata.md)
- API 契约 → [03-backend.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/03-backend.md)
- 缓存策略 → [05-cache-and-state.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/05-cache-and-state.md)
- 构建与部署 → [07-build-and-deploy.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/07-build-and-deploy.md)
- presource 时序 → [09-key-flows.md §8](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/09-key-flows.md)
- 官方贡献指南 → [CONTRIBUTING.md](file:///Users/fh/Develop/trae/newsnow-1/CONTRIBUTING.md)
