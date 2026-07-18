# 04 · 数据源体系 / Data Sources

> NewsNow 聚合 47+ 新闻源。本文档拆解源的三段式架构、四种源工厂、47 源分类矩阵、6 个典型源深度剖析，以及 `Time` 常量分级与 `disable` / `redirect` 字段语义。

---

## 1. 三段式架构

数据源体系由三段组成，构建期与运行期各司其职：

```mermaid
graph LR
    subgraph 元信息层
        PS["shared/pre-sources.ts<br/>originSources<br/>(人写)"]
    end
    subgraph 构建期
        SC["scripts/source.ts<br/>genSources() + git log + pinyin"]
        SJ["shared/sources.json<br/>(机生成)"]
        PY["shared/pinyin.json<br/>(机生成)"]
        US["shared/updated-sources.ts<br/>(机生成, 21 IDs)"]
    end
    subgraph 运行期-后端
        SR["server/sources/*.ts<br/>47 个实现文件"]
        GT["server/getters.ts<br/>glob 装配"]
        API["GET /api/s?id=...<br/>调用 getters[id]"]
    end
    subgraph 运行期-前端
        ST["shared/sources.ts<br/>读取 sources.json"]
        FE["atoms / hooks / components"]
    end

    PS --> SC
    SC --> SJ
    SC --> PY
    SC --> US
    SJ --> ST
    ST --> FE
    SR --> GT
    GT --> API
    PS -.->|type 引用| SR
    SJ -.->|校验 id 合法性| API
```

### 1.1 第一段 — [shared/pre-sources.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/pre-sources.ts)（人写元信息）

`originSources` 字典定义所有源的元信息，每个源（或父源）包含：

| 字段 | 类型 | 必填 | 含义 |
|---|---|---|---|
| `name` | string | ✅ | 显示名称（如 "知乎"） |
| `color` | Color | — | 主题色，用于 UnoCSS safelist（默认 "primary"） |
| `home` | string | — | 站点首页 URL |
| `column` | ColumnID | — | 默认归属 column（china/world/tech/finance/sports） |
| `type` | `"hottest" \| "realtime"` | — | 类型标记，影响 metadata 装配 |
| `interval` | number | — | 缓存刷新间隔（默认 `Time.Default` = 10min） |
| `title` | string | — | 子标题（如 "实时热搜"） |
| `desc` | string | — | 描述文字 |
| `disable` | `boolean \| "cf"` | — | `true`=完全禁用 / `"cf"`=CF 环境禁用 |
| `sub` | Record<string, SubSource> | — | 子源配置（多子源模式） |

`sub` 子源会继承父源的所有字段，可覆盖 `title` / `type` / `column` / `interval` / `home` / `disable` 等。

### 1.2 第二段 — [scripts/source.ts](file:///Users/fh/Develop/trae/newsnow-1/scripts/source.ts)（构建期生成）

`pnpm presource` 触发，执行三件事：

1. **生成 `shared/sources.json`** — 调用 `genSources()` 展开所有 sub 源
2. **生成 `shared/pinyin.json`** — 用 `@napi-rs/pinyin` 把每个源的 `name`（或 `name-title`）转拼音，用于前端按拼音排序
3. **生成 `shared/updated-sources.ts`** — 用 `git log` 查找自上一个版本 tag 以来 `server/sources/` 下的改动文件，导出 `updatedSourceIds` 数组（用于"更新列"展示）

#### `genSources()` 算法 — [shared/pre-sources.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/pre-sources.ts#L505-L556)

```ts
export function genSources() {
  const _: [SourceID, Source][] = []
  Object.entries(originSources).forEach(([id, source]) => {
    const parent = { name, type, disable, desc, column, home, color, interval }
    if (source.sub && Object.keys(source.sub).length) {
      Object.entries(source.sub).forEach(([subId, subSource], i) => {
        if (i === 0) {
          // 第一个子源同时作为父源 id 的 redirect 目标
          _.push([id, { redirect: `${id}-${subId}`, ...parent, ...subSource }])
        }
        _.push([`${id}-${subId}`, { ...parent, ...subSource }])
      })
    } else {
      _.push([id, { title: source.title, ...parent }])
    }
  })
  // 过滤：disable==="cf" + CF_PAGES 时移除；disable===true 总是移除
  return typeSafeObjectFromEntries(_.filter(([_, v]) =>
    v.disable === "cf" && process.env.CF_PAGES ? false : v.disable !== true
  ))
}
```

要点：
- **redirect 机制**：父源 id（如 `"bilibili"`）指向第一个子源（`"bilibili-hot-search"`），`GET /api/s?id=bilibili` 会被重定向到 `bilibili-hot-search`
- **disable 过滤**：`disable === "cf"` 在 CF_PAGES 环境下从 sources.json 中剔除；`disable === true` 总是剔除
- **typeSafeObjectFromEntries**：保留类型信息（[shared/type.util.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/type.util.ts)）

#### `updated-sources.ts` 生成逻辑

```ts
function getUpdatedSourceIds() {
  const baseRef = getVersionBaseRef()  // 上一个版本 tag
  const changedFiles = git(["diff", "--name-only", baseRef, "--", "server/sources"])
  // 解析文件名 → 源 id（去掉 _ 前缀，处理子目录）
  // 过滤掉 redirect 源，按 git log 时间戳排序
}
```

- **`_36kr.ts` → `36kr`**：`replace(/^_/, "")` 去掉前缀
- **`cls/index.ts` → `cls`**：正则 `^server/sources/(.+?)(?:/index)?\.ts$`
- **`bilibili.ts` 改动 → `bilibili` + `bilibili-hot-search` + `bilibili-hot-video` + `bilibili-ranking`**：`setSourceUpdatedAt` 会扩散到所有子源

### 1.3 第三段 — 运行期双消费

| 消费端 | 文件 | 用途 |
|---|---|---|
| 前端 | [shared/sources.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/sources.ts) | `import _sources from "./sources.json"` 直接读取 JSON |
| 后端 | [server/sources/*.ts](file:///Users/fh/Develop/trae/newsnow-1/server/sources/) + [server/getters.ts](file:///Users/fh/Develop/trae/newsnow-1/server/getters.ts) | 47 个实现文件 + glob 装配为 `Record<SourceID, SourceGetter>` |

---

## 2. 四种源工厂 + 一种代理工厂

全部定义在 [server/utils/source.ts](file:///Users/fh/Develop/trae/newsnow-1/server/utils/source.ts)：

```mermaid
flowchart TD
    Start[新增源] --> Q1{同一站点<br/>多个子源?}
    Q1 -- 是 --> Multi[defineSource&#40;Record&lt;id, getter&gt;&#41;<br/>展开挂载]
    Q1 -- 否 --> Q2{源站提供<br/>RSS?}
    Q2 -- 是 --> RSS[defineRSSSource<br/>rss2json 解析]
    Q2 -- 否 --> Q3{源站可走<br/>RSSHub?}
    Q3 -- 是 --> RSSHub[defineRSSHubSource<br/>rsshub.rssforever.com]
    Q3 -- 否 --> Direct[defineSource&#40;getter&#41;<br/>直接 HTTP API]
    Direct --> Q4{CF 环境<br/>会被屏蔽?}
    RSS --> Q4
    RSSHub --> Q4
    Q4 -- 是 --> Proxy[proxySource<br/>CF 时走外部代理]
    Q4 -- 否 --> Done[完成]
    Multi --> Done
    Proxy --> Done
```

### 2.1 `defineSource(getter)` — 通用包装

```ts
export function defineSource(source: SourceGetter | R): SourceGetter | R {
  return source  // 实际是 identity function，仅为类型一致性
}
```

**适用场景**：直接 HTTP API 抓取，自定义解析逻辑。`defineSource` 本身不做任何事，主要作用是 **类型标注** 与 **可读性提示**（让开发者一眼看出这是一个源定义）。

### 2.2 `defineSource(Record<id, getter>)` — 多子源

```ts
export default defineSource({
  "bilibili": hotSearch,           // redirect 目标
  "bilibili-hot-search": hotSearch,
  "bilibili-hot-video": hotVideo,
  "bilibili-ranking": ranking,
})
```

**适用场景**：同一站点多个榜单/分类。`getters.ts` 会用 `Object.assign(getters, x.default)` 展开挂载所有子源。

### 2.3 `defineRSSSource(url, option?)` — RSS 解析

```ts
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
```

**适用场景**：源站提供 RSS feed。封装了 [fast-xml-parser](https://github.com/NaturalIntelligence/fast-xml-parser) 解析与字段映射。`option.hiddenDate` 可隐藏日期（部分 RSS 的 `pubDate` 不准）。

### 2.4 `defineRSSHubSource(route, RSSHubOptions?, sourceOption?)` — RSSHub 远程聚合

```ts
export function defineRSSHubSource(route: string, RSSHubOptions?: RSSHubOption, sourceOption?: SourceOption): SourceGetter {
  return async () => {
    const RSSHubBase = "https://rsshub.rssforever.com"
    const url = new URL(route, RSSHubBase)
    url.searchParams.set("format", "json")
    // 默认 { sorted: true }，可通过 RSSHubOptions 覆盖
    const data: RSSHubResponse = await myFetch(url)
    return data.items.map(item => ({
      title: item.title, url: item.url,
      id: item.id ?? item.url,
      pubDate: !sourceOption?.hiddenDate ? item.date_published : undefined,
    }))
  }
}
```

**适用场景**：源站无 RSS 但 [RSSHub](https://rsshub.app/) 已支持。本项目固定走 `rsshub.rssforever.com` 公开实例，请求 JSON 格式（`format=json`）。

### 2.5 `proxySource(proxyUrl, source)` — CF 环境代理 fallback

```ts
export function proxySource(proxyUrl: string, source: SourceGetter) {
  return process.env.CF_PAGES
    ? defineSource(async () => {
        const data = await myFetch(proxyUrl)
        return data.items
      })
    : source  // 非 CF 环境直连
}
```

**适用场景**：源站屏蔽 Cloudflare IP 段（如微博、百度、快手）。在 CF 环境下走外部反代（通常是 Vercel 部署的另一个实例），其他环境直连。代表实现：[server/sources/ghxi.ts](file:///Users/fh/Develop/trae/newsnow-1/server/sources/ghxi.ts)。

---

## 3. `myFetch` 配置详解 — [server/utils/fetch.ts](file:///Users/fh/Develop/trae/newsnow-1/server/utils/fetch.ts)

```ts
export const myFetch = $fetch.create({
  headers: {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ...",
  },
  timeout: 10000,
  retry: 3,
})
```

| 配置 | 值 | 说明 |
|---|---|---|
| UA | Chrome 130 伪装 | 防止源站拒绝爬虫 UA；个别源（weibo/36kr）会在源文件内再次覆盖 |
| timeout | 10s | 单次请求最长 10 秒 |
| retry | 3 | 自动重试 3 次（网络抖动容错） |
| responseType | 默认 JSON 自动解析 | 支持 `"text"` / `"arrayBuffer"` 覆盖 |
| 泛型 | `myFetch<Res>(url)` | 直接拿到 typed response |

**额外能力**：通过 `myFetch.raw(url)` 拿原始 Response 对象（用于读 `Set-Cookie` header，见 [douyin.ts](file:///Users/fh/Develop/trae/newsnow-1/server/sources/douyin.ts) / [xueqiu.ts](file:///Users/fh/Develop/trae/newsnow-1/server/sources/xueqiu.ts)）。

---

## 4. `NewsItem` 字段约定

来自 [shared/types.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/types.ts#L87-L103)：

```ts
export interface NewsItem {
  id: string | number              // 必填，唯一标识
  title: string                    // 必填
  url: string                      // 必填
  mobileUrl?: string               // 移动端跳转 URL（部分源提供）
  pubDate?: number | string        // 发布时间戳（毫秒）
  extra?: {                        // 可选扩展字段
    hover?: string                 // 鼠标 hover 提示（卡片副标题/摘要）
    date?: number | string         // 显示用日期（与 pubDate 分离，可被 parseRelativeDate 解析）
    info?: false | string          // 卡片底部信息条（如 "100w+观看" / "△ 256"）
    diff?: number                  // 排名变化（暂未使用）
    icon?: false | string | { url: string, scale: number }  // 卡片缩略图
  }
}
```

### `extra` 子字段语义

| 字段 | 前端渲染位置 | 示例 |
|---|---|---|
| `hover` | 卡片 hover tooltip | 知乎 excerpt / 微博无 |
| `date` | 卡片右上角时间 | `parseRelativeDate("3小时前")` → timestamp |
| `info` | 卡片底部一行小字 | `"罗翔说刑法 · 100w+观看 · 50w+点赞"` |
| `icon` | 卡片缩略图 | URL 字符串 或 `{ url, scale }` 对象（scale 控制缩放，如微博"热/爆"图标 1.5x） |

---

## 5. `Time` 常量分级 — [shared/pre-sources.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/pre-sources.ts#L6-L13)

```ts
const Time = {
  Test: 1,                    // 测试用
  Realtime: 2 * 60 * 1000,    // 2 分钟（实时性强的源，如微博热搜）
  Fast: 5 * 60 * 1000,        // 5 分钟（更新较快的源，如华尔街见闻快讯）
  Default: Interval,          // 10 分钟（默认值，来自 shared/consts.ts）
  Common: 30 * 60 * 1000,     // 30 分钟（一般源）
  Slow: 60 * 60 * 1000,       // 1 小时（更新慢的源，如 Solidot RSS）
}
```

`interval` 决定缓存的"新鲜度"窗口（与全局 `TTL=30min` 配合，详见 [05-cache-and-state.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/05-cache-and-state.md)）。

| Time | 毫秒 | 代表源 |
|---|---|---|
| Test | 1ms | 仅测试用 |
| Realtime | 2min | weibo / gelonghui / xueqiu-hotstock / mktnews-flash / fastbull-express / cls-telegraph |
| Fast | 5min | wallstreetcn-quick / aihot / cls-telegraph / pcbeta-windows11 |
| Default | 10min | 大多数源 |
| Common | 30min | thepaper / zaobao / cankaoxiaoxi / kaopu / wallstreetcn-news / hot / 36kr-renqi |
| Slow | 1h | solidot |

---

## 6. `disable` 与 `redirect` 字段语义

### `disable`

| 值 | 含义 |
|---|---|
| `true` | 完全禁用，从 sources.json 剔除 |
| `"cf"` | 仅在 CF_PAGES 环境下禁用（CF IP 被源站屏蔽） |
| 不设置 | 启用 |

**`"cf"` 的实际效果**：
- 构建期：`genSources()` 在 CF 环境下过滤掉
- 运行期：源不会出现在 sources.json，前端不展示
- API：`GET /api/s?id=bilibili-hot-video` 会因 `!sources[id]` 抛 "Invalid source id"

**当前 `disable: "cf"` 的源**：`36kr` / `bilibili-hot-video` / `bilibili-ranking` / `kuaishou`

**当前 `disable: true` 的源**：`linuxdo` / `ghxi` / `smzdm` / `pcbeta-windows`（默认禁用，开发者预留但未启用）

### `redirect`

由 `genSources()` 自动生成，指向第一个子源：

```json
"bilibili": { "redirect": "bilibili-hot-search", ... },
"bilibili-hot-search": { ... },
"bilibili-hot-video": { ... },
"bilibili-ranking": { ... }
```

[server/api/s/index.ts](file:///Users/fh/Develop/trae/newsnow-1/server/api/s/index.ts#L20-L22) 处理逻辑：

```ts
if (isValid(id)) {
  const redirectID = sources?.[id]?.redirect
  if (redirectID) id = redirectID
  if (isValid(id)) throw new Error("Invalid source id")
}
```

允许用户用 `id=bilibili` 访问（自动跳转到 `bilibili-hot-search`）。

---

## 7. 47 源分类矩阵

按抓取方式分类（基于已读源码）：

| 类别 | 源 id | 数量 | 说明 |
|---|---|---|---|
| **HTTP API + JSON** | zhihu, weibo\*, douyin, toutiao, baidu\*, jin10\*, xueqiu, sspai, coolapk, cls, cankaoxiaoxi, linuxdo, v2ex, mktnews, wallstreetcn, fastbull, gelonghui, tencent, douban, steam, smzdm, juejin, hupu, dongqiudi, ifeng, freebuf, nowcoder, qqvideo, iqiyi, thepaper, tieba, aihot, github, sputniknewscn, kaopu, chongbuluo, pcbeta | ~36 | 直接调用 JSON API；`*` 表示需特殊解析（HTML 内嵌 JSON / JS 文件） |
| **RSS（自实现 rss2json）** | solidot | 1 | `defineRSSSource` |
| **RSSHub（远程聚合）** | （视实际配置） | 0~N | `defineRSSHubSource` |
| **HTML 抓取（cheerio）** | weibo, hackernews, ghxi, ithome, zaobao, 36kr | 6 | `cheerio.load` + CSS 选择器 |
| **子目录封装（带 utils）** | cls, coolapk | 2 | `cls/index.ts + cls/utils.ts` 等 |
| **代理 fallback（CF）** | ghxi（含 proxySource） | 1 | `proxySource` 包裹 |

> 💡 由于源站策略会变，部分源可能混合多种方式（如 weibo 用 cheerio 但也用 Cookie；producthunt 用 GraphQL 失败时 fallback 到 RSS）。上表按主方式归类。

### 47 源分类 mindmap

```mermaid
mindmap
  root((47 Sources))
    HTTP API
      直接 JSON
        zhihu
        douyin
        toutiao
        sspai
        coolapk
        cls
        ...
      HTML 内嵌 JSON
        baidu
        jin10
        kuaishou
    HTML 抓取 cheerio
      weibo
      hackernews
      ghxi
      ithome
      zaobao
      36kr
    RSS
      defineRSSSource
        solidot
    RSSHub
      defineRSSHubSource
    子目录封装
      cls/
        index.ts
        utils.ts sign
      coolapk/
        index.ts
        utils.ts token
    代理 fallback
      ghxi proxySource
```

---

## 8. 6 个典型源深度剖析

### 8.1 [bilibili.ts](file:///Users/fh/Develop/trae/newsnow-1/server/sources/bilibili.ts) — 多子源 + 数字格式化

**接口契约**：

| 子源 | API URL | 返回结构 |
|---|---|---|
| `bilibili-hot-search` | `https://s.search.bilibili.com/main/hotword?limit=30` | `WapRes.list[]`（关键词 + icon） |
| `bilibili-hot-video` | `https://api.bilibili.com/x/web-interface/popular` | `HotVideoRes.data.list[]`（视频元信息） |
| `bilibili-ranking` | `https://api.bilibili.com/x/web-interface/ranking/v2` | 同上 |

**字段映射**：

```ts
return res.data.list.map(video => ({
  id: video.bvid,
  title: video.title,
  url: `https://www.bilibili.com/video/${video.bvid}`,
  pubDate: video.pubdate * 1000,        // 秒 → 毫秒
  extra: {
    info: `${video.owner.name} · ${formatNumber(video.stat.view)}观看 · ${formatNumber(video.stat.like)}点赞`,
    hover: video.desc,
    icon: video.pic,
  },
}))
```

**技巧**：
- **`formatNumber()` 工具函数**：`>=10000` 显示为 `"Xw+"`（中文万），否则原值
- **`pubDate * 1000`**：B 站 API 返回秒级时间戳，统一转毫秒
- **`defineSource({...})` 多子源模式**：父源 `"bilibili"` 通过 redirect 指向 `bilibili-hot-search`

**坑点**：
- `hot-video` 与 `ranking` 在 CF 环境下 `disable: "cf"`（B 站 API 屏蔽 CF IP）

### 8.2 [weibo.ts](file:///Users/fh/Develop/trae/newsnow-1/server/sources/weibo.ts) — cheerio + Cookie 反爬

**接口**：HTML 抓取 `https://s.weibo.com/top/summary?cate=realtimehot`

**反爬策略**：
```ts
headers: {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ... Chrome/119.0.0.0 Safari/537.36",
  "Cookie": "SUB=_2AkMWIuNSf8NxqwJRmP8dy2rhaoV2ygrEieKgfhKJJRMxHRl-yT9jqk86tRB6PaLNvQZR6zYUcYVT1zSjoSreQHidcUq7",
  "referer": url,  // 必须带 referer
}
```

- **硬编码 Cookie**：注释指向 [v5tech/weibo-trending-hot-search](https://github.com/v5tech/weibo-trending-hot-search)，Cookie 会过期需定期更新
- **UA 不同**：weibo 用 Chrome 119（与全局 myFetch 的 Chrome 130 不同），可能是历史兼容
- **referer 必带**：缺少会被识别为爬虫

**cheerio 解析**：

```ts
const rows = $("#pl_top_realtimehot table tbody tr").slice(1)  // 跳过表头
rows.each((_, row) => {
  const $link = $row.find("td.td-02 a").filter(...).first()  // 过滤掉 javascript:void(0)
  const $flag = $row.find("td.td-03").text().trim()  // "新" / "热" / "爆"
  const flagUrl = { 新: "...1_0.png", 热: "...2_0.png", 爆: "...4_0.png" }[$flag]
  hotNews.push({
    id: title, title,
    url: `${baseurl}${href}`,
    mobileUrl: `${baseurl}${href}`,  // 微博移动端同 URL
    extra: { icon: flagUrl ? { url: flagUrl, scale: 1.5 } : undefined }
  })
})
```

**技巧**：`extra.icon` 用 `{ url, scale: 1.5 }` 对象形式，让前端按 1.5x 缩放渲染"热/爆"图标。

### 8.3 [zhihu.ts](file:///Users/fh/Develop/trae/newsnow-1/server/sources/zhihu.ts) — API + extra 多字段

**接口**：`https://www.zhihu.com/api/v3/feed/topstory/hot-list-web?limit=20&desktop=true`

**字段映射**：

```ts
return res.data.map(k => ({
  id: k.target.link.url.match(/(\d+)$/)?.[1] ?? k.target.link.url,  // 从 URL 提取数字 ID
  title: k.target.title_area.text,
  extra: {
    info: k.target.metrics_area.text,    // "100 万热度"
    hover: k.target.excerpt_area.text,   // 摘要
  },
  url: k.target.link.url,
}))
```

**特点**：
- **`defineSource({ zhihu: async () => ... })`** — 单源也用 Record 形式（保持一致性，方便后续扩展子源）
- **id 从 URL 正则提取**：`/(\d+)$/` 拿末尾数字，fallback 到完整 URL
- **`extra.info` + `extra.hover` 双字段**：metrics 显示在卡片底部，excerpt 显示在 hover tooltip

### 8.4 [solidot.ts](file:///Users/fh/Develop/trae/newsnow-1/server/sources/solidot.ts) — RSS 解析代表

**最简实现**：

```ts
export default defineRSSSource("https://www.solidot.org/index.rss")
```

一行代码完成：
1. `myFetch` 拉 RSS XML
2. `rss2json` 用 `fast-xml-parser` 解析
3. 映射为 `NewsItem[]`（`title` / `url` / `id=link` / `pubDate=created`）

**配置项**：`solidot` 在 [pre-sources.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/pre-sources.ts#L264-L270) 设置 `interval: Time.Slow`（1 小时），因为 Solidot 更新慢。

### 8.5 [cls/](file:///Users/fh/Develop/trae/newsnow-1/server/sources/cls/) — 子目录封装 + sign 哈希

**目录结构**：

```
server/sources/cls/
├── index.ts    # 3 个子源：telegraph / depth / hot
└── utils.ts    # getSearchParams() 生成 sign
```

**[utils.ts](file:///Users/fh/Develop/trae/newsnow-1/server/sources/cls/utils.ts) 签名算法**（移植自 [RSSHub](https://github.com/DIYgod/RSSHub/blob/master/lib/routes/cls/utils.ts)）：

```ts
const params = { appName: "CailianpressWeb", os: "web", sv: "7.7.5" }

export async function getSearchParams(moreParams?: any) {
  const searchParams = new URLSearchParams({ ...params, ...moreParams })
  searchParams.sort()                                              // 字典序排序
  searchParams.append("sign", await md5(await myCrypto(searchParams.toString(), "SHA-1")))
  return searchParams
}
```

**算法**：
1. 把固定 params + 业务 params 合并
2. **字典序排序**（`searchParams.sort()`）— 防止参数顺序影响 sign
3. **SHA-1 哈希** → MD5 哈希 → 作为 `sign` 参数追加
4. 服务端用同样算法校验

**[index.ts](file:///Users/fh/Develop/trae/newsnow-1/server/sources/cls/index.ts) 三子源**：

| 子源 | API | 特殊参数 |
|---|---|---|
| `cls-telegraph` | `/v1/roll/get_roll_list` | `last_time=now`, `refresh_type=1`, `rn=30` + `Referer: /telegraph` |
| `cls-depth` | `/v3/depth/home/assembled/1000` | 无 |
| `cls-hot` | `/v2/article/hot/list` | 无 |

**字段映射**（telegraph 代表）：

```ts
return res.data.roll_data.filter(k => !k.is_ad).map(k => ({
  id: k.id,
  title: k.title || k.brief,    // 部分项无 title 用 brief 兜底
  mobileUrl: k.shareurl,         // 移动端分享 URL
  pubDate: k.ctime * 1000,       // 秒 → 毫秒
  url: `https://www.cls.cn/detail/${k.id}`,
}))
```

**坑点**：telegraph 子源需过滤 `is_ad === 1` 的广告条目。

### 8.6 [coolapk/](file:///Users/fh/Develop/trae/newsnow-1/server/sources/coolapk/) — 复杂 token 生成

**[utils.ts](file:///Users/fh/Develop/trae/newsnow-1/server/sources/coolapk/utils.ts) token 算法**（同样移植自 [RSSHub](https://github.com/DIYgod/RSSHub/blob/master/lib/routes/coolapk/utils.ts)）：

```ts
async function get_app_token() {
  const DEVICE_ID = getRandomDEVICE_ID()  // 随机生成 "xxxxxx-xxxxxx-xxxxxx-xxxxxx-xxxxxxxxxxxxxx"
  const now = Math.round(Date.now() / 1000)
  const hex_now = `0x${now.toString(16)}`
  const md5_now = await md5(now.toString())
  const s = `token://com.coolapk.market/c67ef5943784d09750dcfbb31020f0ab?${md5_now}$${DEVICE_ID}&com.coolapk.market`
  const md5_s = await md5(encodeBase64(s))
  const token = md5_s + DEVICE_ID + hex_now
  return token
}

export async function genHeaders() {
  return {
    "X-Requested-With": "XMLHttpRequest",
    "X-App-Id": "com.coolapk.market",
    "X-App-Token": await get_app_token(),
    "X-Sdk-Int": "29",
    "X-Sdk-Locale": "zh-CN",
    "X-App-Version": "11.0",
    "X-Api-Version": "11",
    "X-App-Code": "2101202",
    "User-Agent": "Dalvik/2.1.0 (Linux; U; Android 10; Redmi K30 5G ...) +CoolMarket/11.0-2101202",
  }
}
```

**算法**：
1. 随机生成 `DEVICE_ID`（5 段，长度 10/6/6/6/14）
2. 当前时间戳 → hex → MD5
3. 拼接固定 magic 字符串 + md5_now + DEVICE_ID
4. Base64 编码 → MD5 哈希 → 拼接 DEVICE_ID + hex_now → 最终 token
5. 配合 `X-App-Id` / `X-App-Token` / 伪装 Android UA 头部

**[index.ts](file:///Users/fh/Develop/trae/newsnow-1/server/sources/coolapk/index.ts) 解析**：

```ts
const r: Res = await myFetch(url, { headers: await genHeaders() })
return r.data.filter(k => k.id).map(i => ({
  id: i.id,
  title: i.editor_title || load(i.message).text().split("\n")[0],  // editor_title 优先，否则 cheerio 解析 message
  url: `https://www.coolapk.com${i.url}`,
  extra: { info: i.targetRow?.subTitle },  // "374.4万热度"
}))
```

**技巧**：
- **`title` 双兜底**：`editor_title` 优先，无则用 `cheerio.load(i.message).text()` 解析 HTML 内容取首行
- **`extra.info`** 显示热度（如"374.4万热度"）

---

## 9. bilibili 源调用时序图

```mermaid
sequenceDiagram
    participant FE as Frontend
    participant API as GET /api/s
    participant CT as Cache Table
    participant G as getters.bilibili-hot-search
    participant B as Bilibili API

    FE->>API: GET /api/s?id=bilibili&latest=true
    API->>API: redirect bilibili → bilibili-hot-search
    API->>CT: cacheTable.get(bilibili-hot-search)
    CT-->>API: CacheInfo | undefined

    alt 命中缓存（< interval 或 < TTL）
        API-->>FE: status=cache, items=cache
    else 缓存过期或强制刷新
        API->>G: getters[bilibili-hot-search]()
        G->>B: GET https://s.search.bilibili.com/main/hotword?limit=30
        B-->>G: { list: [{ keyword, show_name, icon }, ...] }
        G->>G: map → NewsItem[]
        G-->>API: NewsItem[]
        API->>CT: waitUntil(cacheTable.set(id, newData))
        API-->>FE: status=success, items=newData
    end
```

---

## 10. 其他源简表（部分代表）

| 源 id | 抓取方式 | 关键技巧 |
|---|---|---|
| [baidu.ts](file:///Users/fh/Develop/trae/newsnow-1/server/sources/baidu.ts) | HTML 内嵌 JSON | 正则 `<!--s-data:(.*?)-->` 提取 SSR 数据 |
| [jin10.ts](file:///Users/fh/Develop/trae/newsnow-1/server/sources/jin10.ts) | JS 文件解析 | `var newest = [...]` 去前缀后 JSON.parse |
| [kuaishou.ts](file:///Users/fh/Develop/trae/newsnow-1/server/sources/kuaishou.ts) | HTML 内嵌 JSON | 正则 `window.__APOLLO_STATE__ = {...}` 提取 Apollo 缓存 |
| [zaobao.ts](file:///Users/fh/Develop/trae/newsnow-1/server/sources/zaobao.ts) | cheerio + 编码 | `iconv.decode(buf, "gb2312")` 处理 GB2312 编码 |
| [douyin.ts](file:///Users/fh/Develop/trae/newsnow-1/server/sources/douyin.ts) | API + Cookie | `$fetch.raw` 取 Set-Cookie 再带上请求 |
| [xueqiu.ts](file:///Users/fh/Develop/trae/newsnow-1/server/sources/xueqiu.ts) | API + Cookie | 同上，先访问 `/hq` 拿 Cookie |
| [hackernews.ts](file:///Users/fh/Develop/trae/newsnow-1/server/sources/hackernews.ts) | cheerio | `.athing` + `#score_${id}` 双选择器 |
| [producthunt.ts](file:///Users/fh/Develop/trae/newsnow-1/server/sources/producthunt.ts) | GraphQL + RSS fallback | 有 `PRODUCTHUNT_API_TOKEN` 走 GraphQL，否则 fallback 到 RSS |
| [linuxdo.ts](file:///Users/fh/Develop/trae/newsnow-1/server/sources/linuxdo.ts) | Discourse JSON API | `/top/daily.json` + `/latest.json` 双子源 |
| [ghxi.ts](file:///Users/fh/Develop/trae/newsnow-1/server/sources/ghxi.ts) | cheerio + proxySource | CF 环境走 `newsnow-omega-one.vercel.app` 代理 |
| [36kr](file:///Users/fh/Develop/trae/newsnow-1/server/sources/_36kr.ts) | cheerio + 子源 | `quick`（快讯）+ `renqi`（人气榜），renqi 失败时 fallback 到 quick |

---

## 11. 进一步阅读

- [03-backend.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/03-backend.md) — `getters.ts` glob 装配机制与 `GET /api/s` 完整流程
- [05-cache-and-state.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/05-cache-and-state.md) — `interval` / `TTL` / `latest` 三参数缓存决策
- [08-shared-types-and-metadata.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/08-shared-types-and-metadata.md) — `SourceID` 类型魔术与 `metadata` 装配
- [10-extension-guide.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/10-extension-guide.md) — 新增数据源的 6 步法
