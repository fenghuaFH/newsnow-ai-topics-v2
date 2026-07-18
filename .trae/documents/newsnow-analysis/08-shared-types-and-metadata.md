# 08 · 共享类型与元数据系统 / Shared Types & Metadata

> `shared/` 目录是前后端共享的类型与数据中枢。本文档拆解 `SourceID` 类型魔术、9 个 column 分类、`metadata` 装配算法、`pinyin.json` 在源排序中的角色、`updated-sources.ts` 的"更新列"特殊逻辑，以及 `typeSafeObject*` 类型工具。

---

## 1. 类型层级推导链

### 1.1 推导流程

```mermaid
graph LR
    OS["originSources<br/>(pre-sources.ts)"] -->|keyof| MainID["MainSourceID<br/>(主源 id)"]
    MainID --> Cond1{"disable === true?"}
    Cond1 -- 是 --> Never1[never]
    Cond1 -- 否 --> Cond2{"有 sub?"}
    Cond2 -- 否 --> Self1[Key]
    Cond2 -- 是 --> SubKeys["sub 的所有 key"]
    SubKeys --> Cond3{"sub.disable === true?"}
    Cond3 -- 是 --> Never2[never]
    Cond3 -- 否 --> Composed["`${Key}-${SubKey}`"]
    Composed --> Union1[Union]
    Self1 --> Union1
    Union1 --> SourceID["SourceID<br/>(过滤 disabled 的有效 id)"]
    MainID --> AllSub["sub 的所有 key<br/>不过滤 disable"]
    AllSub --> Composed2["`${Key}-${SubKey}`"]
    Composed2 --> Union2
    MainID --> Union2
    Union2 --> AllSourceID["AllSourceID<br/>(包含 disabled 的全量 id)"]
```

### 1.2 原始定义 — [shared/types.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/types.ts#L7-L23)

```ts
type ConstSources = typeof originSources
type MainSourceID = keyof(ConstSources)

export type SourceID = {
  [Key in MainSourceID]: ConstSources[Key] extends { disable?: true } ? never :
    ConstSources[Key] extends { sub?: infer SubSource } ? {
      [SubKey in keyof SubSource]: SubSource[SubKey] extends { disable?: true } ? never : `${Key}-${SubKey}`
    }[keyof SubSource] | Key : Key;
}[MainSourceID]

export type AllSourceID = {
  [Key in MainSourceID]: ConstSources[Key] extends { sub?: infer SubSource } ? keyof {
    [SubKey in keyof SubSource as `${Key}-${SubKey}`]: never
  } | Key : Key
}[MainSourceID]
```

### 1.3 推导示例

以 `bilibili` 为例：

```ts
// pre-sources.ts
"bilibili": {
  name: "哔哩哔哩",
  sub: {
    "hot-search": { ... },        // 启用
    "hot-video": { disable: "cf" },  // CF 禁用但其他环境启用 → type 中保留
    "ranking": { disable: "cf" },    // 同上
  },
}
```

推导结果：
- `MainSourceID` 包含 `"bilibili"`
- `SourceID` 包含：`"bilibili"` | `"bilibili-hot-search"` | `"bilibili-hot-video"` | `"bilibili-ranking"`
- `AllSourceID` 包含：同上（因 `disable: "cf"` 不是 `disable: true`，type 层不过滤）

以 `linuxdo` 为例：

```ts
"linuxdo": {
  disable: true,    // ← 完全禁用
  sub: { latest: {...}, hot: {...} }
}
```

推导结果：
- `MainSourceID` 包含 `"linuxdo"`
- `SourceID` **不包含** `"linuxdo"` / `"linuxdo-latest"` / `"linuxdo-hot"`（被 `disable: true` 过滤为 `never`）
- `AllSourceID` **包含** `"linuxdo"` | `"linuxdo-latest"` | `"linuxdo-hot"`（不过滤 disable）

### 1.4 `SourceID` vs `AllSourceID` 的区别

| 类型 | 用途 | 包含 `disable: true` | 包含 `disable: "cf"` |
|---|---|---|---|
| `SourceID` | 运行时有效源 id | ❌ 过滤 | ✅ 保留（CF 是运行时过滤） |
| `AllSourceID` | 源工厂函数参数类型 | ✅ 保留 | ✅ 保留 |

`AllSourceID` 用于 [server/utils/source.ts](file:///Users/fh/Develop/trae/newsnow-1/server/utils/source.ts#L6)：

```ts
type R = Partial<Record<AllSourceID, SourceGetter>>
export function defineSource(source: SourceGetter | R): SourceGetter | R { ... }
```

允许 `defineSource({ linuxdo: ..., "linuxdo-latest": ..., "linuxdo-hot": ... })` 即使 `linuxdo` 在 `SourceID` 中被过滤。

### 1.5 其他关键类型

```ts
export type Color = "primary" | Exclude<keyof typeof colors, "current" | "inherit" | "transparent" | "black" | "white">

export type ColumnID = keyof typeof columns              // 9 个 column id
export type FixedColumnID = (typeof fixedColumnIds)[number]   // "focus" | "hottest" | "realtime" | "updated"
export type HiddenColumnID = Exclude<ColumnID, FixedColumnID> // "china" | "world" | "tech" | "finance" | "sports"

export type Metadata = Record<ColumnID, Column>
```

---

## 2. 9 个 column 分类 — [shared/metadata.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/metadata.ts)

```ts
export const columns = {
  china:    { zh: "国内" },
  world:    { zh: "国际" },
  tech:     { zh: "科技" },
  finance:  { zh: "财经" },
  sports:   { zh: "体育" },
  focus:    { zh: "关注" },
  realtime: { zh: "实时" },
  hottest:  { zh: "最热" },
  updated:  { zh: "更新" },
} as const
```

### 2.1 column 分类

```mermaid
graph LR
    subgraph "固定列 FixedColumnID"
        Focus[focus 关注]
        Hottest[hottest 最热]
        Realtime[realtime 实时]
        Updated[updated 更新]
    end
    subgraph "可隐藏列 HiddenColumnID"
        China[china 国内]
        World[world 国际]
        Tech[tech 科技]
        Finance[finance 财经]
        Sports[sports 体育]
    end
```

```ts
export const fixedColumnIds = ["focus", "hottest", "realtime", "updated"] as const
export const hiddenColumns = Object.keys(columns).filter(id => !fixedColumnIds.includes(id as any))
// → ["china", "world", "tech", "finance", "sports"]
```

### 2.2 `fixedColumnIds` vs `hiddenColumns`

| 类型 | 列 | 特性 |
|---|---|---|
| `FixedColumnID` | focus / hottest / realtime / updated | **始终显示**，不可隐藏；用户可自定义 focus 内容 |
| `HiddenColumnID` | china / world / tech / finance / sports | **可隐藏**；内容由源的 `column` 字段决定 |

前端通过 `hiddenColumns` 数组渲染"显示/隐藏"切换 UI。

---

## 3. `metadata` 装配算法

[shared/metadata.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/metadata.ts#L48-L76)：

```ts
export const metadata: Metadata = typeSafeObjectFromEntries(typeSafeObjectEntries(columns).map(([k, v]) => {
  switch (k) {
    case "focus":
      return [k, { name: v.zh, sources: [] as SourceID[] }]
    case "hottest":
      return [k, { name: v.zh, sources: getSortedSourceIds("hottest") }]
    case "realtime":
      return [k, { name: v.zh, sources: getSortedSourceIds("realtime") }]
    case "updated":
      return [k, { name: v.zh, sources: updatedSourceIds.filter(id => sources[id] && !sources[id].redirect) }]
    default:
      return [k, { name: v.zh, sources: typeSafeObjectEntries(sources).filter(([, v]) => v.column === k && !v.redirect).map(([k]) => k) }]
  }
}))
```

### 3.1 四个特殊分支

| Column | 装配方式 |
|---|---|
| `focus` | **空数组** — 由用户拖拽添加，初始无内容 |
| `hottest` | 所有 `type === "hottest"` 的源，按 id 字母序排序 |
| `realtime` | 所有 `type === "realtime"` 的源，按 id 字母序排序 |
| `updated` | `updatedSourceIds` 数组（来自 `git log`），过滤掉 redirect 源 |

### 3.2 默认分支（china / world / tech / finance / sports）

```ts
default:
  return [k, {
    name: v.zh,
    sources: typeSafeObjectEntries(sources)
      .filter(([, v]) => v.column === k && !v.redirect)
      .map(([k]) => k)
  }]
```

- 按 `source.column` 字段归类
- **过滤 `redirect` 源**（如 `bilibili` 是 `bilibili-hot-search` 的 redirect，不重复显示）

### 3.3 `getSortedSourceIds` 辅助函数

```ts
function getSortedSourceIds(type: "hottest" | "realtime") {
  return typeSafeObjectEntries(sources)
    .filter(([, v]) => v.type === type && !v.redirect)
    .map(([k]) => k)
    .sort((m, n) => m.localeCompare(n))
}
```

- 按 `source.type` 过滤
- **过滤 redirect 源**
- **按 id 字母序排序**（`localeCompare`）— 稳定排序，避免随机顺序

### 3.4 column 与 source 的多对多关系

```mermaid
graph LR
    subgraph "Column"
        Focus[focus]
        Hottest[hottest]
        Realtime[realtime]
        Updated[updated]
        China[china]
        World[world]
        Tech[tech]
        Finance[finance]
        Sports[sports]
    end
    subgraph "Source"
        Zhihu[zhihu<br/>type=hottest<br/>column=china]
        Weibo[weibo<br/>type=hottest<br/>column=china]
        BiliHS[bilibili-hot-search<br/>type=hottest<br/>column=china]
        Solidot[solidot<br/>无 type<br/>column=tech]
        Hackernews[hackernews<br/>type=hottest<br/>column=tech]
        Jin10[jin10<br/>type=realtime<br/>column=finance]
        Hupu[hupu<br/>type=hottest<br/>column=sports]
        Dongqiudi[dongqiudi<br/>type=realtime<br/>column=sports]
    end

    China --> Zhihu
    China --> Weibo
    China --> BiliHS
    Tech --> Solidot
    Tech --> Hackernews
    Finance --> Jin10
    Sports --> Hupu
    Sports --> Dongqiudi

    Hottest -.->|type=hottest| Zhihu
    Hottest -.->|type=hottest| Weibo
    Hottest -.->|type=hottest| BiliHS
    Hottest -.->|type=hottest| Hackernews
    Hottest -.->|type=hottest| Hupu
    Realtime -.->|type=realtime| Jin10
    Realtime -.->|type=realtime| Dongqiudi

    Focus -.->|用户拖拽| Zhihu
    Focus -.->|用户拖拽| Solidot

    Updated -.->|git log 检测| Jin10
```

**多对多关系**：

- 一个 source 同时属于一个 **`column`**（china/world/tech/...）+ 一个 **`type`**（hottest/realtime/无）
- `hottest` 列聚合所有 `type === "hottest"` 的源（横跨 china/world/tech/...）
- `realtime` 列聚合所有 `type === "realtime"` 的源
- `focus` 列是用户手动添加的子集（与原 column 解耦）

---

## 4. `pinyin.json` 在源排序中的角色

### 4.1 生成 — [scripts/source.ts](file:///Users/fh/Develop/trae/newsnow-1/scripts/source.ts#L121-L132)

```ts
const pinyinMap = Object.fromEntries(Object.entries(sources)
  .filter(([, v]) => !v.redirect)
  .map(([k, v]) => {
    return [k, pinyin(v.title ? `${v.name}-${v.title}` : v.name).join("")]
  }))

writeFileSync(join(projectDir, "./shared/pinyin.json"), JSON.stringify(pinyinMap, undefined, 2))
```

### 4.2 示例

```json
{
  "v2ex-share": "VEXzuixinfenxiang",
  "zhihu": "zhihu",
  "weibo": "weibushishiresou",
  "bilibili-hot-search": "bilibiliremen",
  "bilibili-hot-video": "bilibiliremenshipin",
  ...
}
```

### 4.3 用途

前端搜索源时（`SearchBar` 组件），用户输入中文或拼音都可匹配：

- 输入 `"bilibili"` → 匹配 id（`bilibili-hot-search` 等）
- 输入 `"哔哩"` → 匹配 `name`（"哔哩哔哩"）
- 输入 `"bilibili"` 或 `"remen"` → 匹配 `pinyin.json` 中的拼音

---

## 5. `updated-sources.ts` 的"更新列"特殊逻辑

### 5.1 生成 — [scripts/source.ts](file:///Users/fh/Develop/trae/newsnow-1/scripts/source.ts#L95-L119)

```ts
function getUpdatedSourceIds() {
  const baseRef = getVersionBaseRef()   // 上一个版本 tag
  const changedFiles = git(["diff", "--name-only", baseRef, "--", "server/sources"])

  changedFiles.forEach(file => {
    const sourceFile = /^server\/sources\/(.+?)(?:\/index)?\.ts$/.exec(file)
    if (sourceFile) {
      setSourceUpdatedAt(ids, sourceFile[1].split("/")[0], getFileUpdatedAt(baseRef, file))
    }
  })

  return [...ids.entries()]
    .filter(([id]) => sources[id] && !sources[id].redirect)
    .sort(([, m], [, n]) => n - m)
    .map(([id]) => id)
}
```

### 5.2 算法步骤

1. **找基准版本**：`getVersionBaseRef()` 找到上一个版本 tag（如 `v0.0.40`）
2. **找改动文件**：`git diff --name-only baseRef -- server/sources` 列出所有改动的源文件
3. **解析源 id**：
   - `_36kr.ts` → `36kr`（去 `_` 前缀）
   - `cls/index.ts` → `cls`（取目录名）
4. **扩散到子源**：`setSourceUpdatedAt` 把改动时间戳扩散到所有子源（如 `bilibili.ts` 改动 → `bilibili` + `bilibili-hot-search` + `bilibili-hot-video` + `bilibili-ranking`）
5. **过滤 redirect**：`!sources[id].redirect` 过滤掉 redirect 源
6. **按时间戳排序**：最新的在最前

### 5.3 当前内容 — [shared/updated-sources.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/updated-sources.ts)

```ts
export const updatedSourceIds = [
  "dongqiudi", "producthunt", "aihot", "36kr-quick", "36kr-renqi",
  "cankaoxiaoxi", "cls-telegraph", "cls-depth", "cls-hot",
  "fastbull-express", "fastbull-news", "freebuf", "jin10", "kaopu",
  "mktnews-flash", "solidot", "weibo",
  "bilibili-hot-search", "bilibili-hot-video", "bilibili-ranking",
  "kuaishou", "toutiao"
] as const
```

22 个源 id，按 git log 时间戳降序排列。

### 5.4 metadata 中的过滤

```ts
case "updated":
  return [k, {
    name: v.zh,
    sources: updatedSourceIds.filter(id => sources[id] && !sources[id].redirect)
  }]
```

- **二次过滤**：即使 `updatedSourceIds` 中有 id，若 `sources[id]` 不存在（被 `disable: true` 移除）或 `redirect`，依然过滤掉
- 这保证"更新列"只显示实际可用的源

---

## 6. `typeSafeObject*` 类型工具 — [shared/type.util.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/type.util.ts)

### 6.1 问题背景

TypeScript 内置的 `Object.entries` / `Object.fromEntries` 类型签名丢失 key 类型信息：

```ts
const obj = { a: 1, b: "hello" }
const entries = Object.entries(obj)
// 类型：[string, string | number][]  ← 丢失 "a" | "b" 与对应值类型
const restored = Object.fromEntries(entries)
// 类型：{ [k: string]: any }  ← 完全丢失类型
```

### 6.2 `typeSafeObjectEntries`

```ts
export function typeSafeObjectEntries<T extends Record<PropertyKey, unknown>>(obj: T):
  { [K in keyof T]: [K, T[K]] }[keyof T][]
{
  return Object.entries(obj) as { [K in keyof T]: [K, T[K]] }[keyof T][]
}
```

**示例**：

```ts
const obj = { a: 1, b: "hello" }
const entries = typeSafeObjectEntries(obj)
// 类型：(["a", 1] | ["b", "hello"])[]
// 即：[string, number] | [string, string][]，但 key 与 value 类型对应
```

### 6.3 `typeSafeObjectFromEntries`

```ts
export function typeSafeObjectFromEntries<
  const T extends ReadonlyArray<readonly [PropertyKey, unknown]>,
>(entries: T): { [K in T[number]as K[0]]: K[1] } {
  return Object.fromEntries(entries) as { [K in T[number]as K[0]]: K[1] }
}
```

**示例**：

```ts
const entries = [["a", 1], ["b", "hello"]] as const
const obj = typeSafeObjectFromEntries(entries)
// 类型：{ a: 1, b: "hello" }  ← 完整保留类型
```

### 6.4 `typeSafeObjectKeys` / `typeSafeObjectValues`

```ts
export function typeSafeObjectKeys<T>(obj: T): (keyof T)[]
export function typeSafeObjectValues<T>(obj: T): T[keyof T][]
```

类似地保留 `keyof T` 而非 `string[]`。

### 6.5 其他类型工具

```ts
export type OmitNever<T> = { [K in keyof T as T[K] extends never ? never : K]: T[K] }
export type UnionToIntersection<U> =
  (U extends any ? (x: U) => void : never) extends ((x: infer I) => void) ? I : never
export type MaybePromise<T> = Promise<T> | T
```

- **`OmitNever`**：从对象类型中移除值为 `never` 的 key（在 `SourceID` 类型中可能有用）
- **`UnionToIntersection`**：把联合类型转为交叉类型（`A | B → A & B`）
- **`MaybePromise`**：表示"可能是 Promise 也可能不是"

---

## 7. 其他共享文件速查

### 7.1 [shared/consts.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/consts.ts)

```ts
export const TTL = 30 * 60 * 1000          // 30 分钟（缓存硬过期）
export const Interval = 10 * 60 * 1000      // 10 分钟（默认刷新间隔）
export const Homepage = packageJSON.homepage
export const Version = packageJSON.version
export const Author = packageJSON.author
```

### 7.2 [shared/sources.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/sources.ts)

```ts
import _sources from "./sources.json"
export const sources = _sources as Record<SourceID, Source>
export default sources
```

运行时读取 `sources.json`，用类型断言转为 `Record<SourceID, Source>`。

### 7.3 [shared/utils.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/utils.ts)

| 函数 | 用途 |
|---|---|
| `relativeTime(timestamp)` | 时间戳 → "刚刚" / "X分钟前" / "X小时前" / "M月D日" |
| `delay(ms)` | Promise 化的 setTimeout |
| `randomUUID()` | 生成 UUID v4（不依赖 crypto API，CF 兼容） |
| `randomItem(arr)` | 数组随机取一项 |

### 7.4 [shared/dir.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/dir.ts)

```ts
// 提供项目根目录的绝对路径，用于构建配置中
export const projectDir = ...
```

### 7.5 [shared/verify.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/verify.ts)

`verifyPrimitiveMetadata` 防篡改校验，详见 [06-auth-and-sync.md §9](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/06-auth-and-sync.md)。

---

## 8. 关键设计决策

| # | 决策 | 理由 |
|---|---|---|
| 1 | **`SourceID` 用条件类型过滤 `disable: true`** | 编译期保证运行时代码不会引用已禁用的源 |
| 2 | **`AllSourceID` 不过滤 disable** | 源工厂函数需为已禁用源提供实现（运行时由 `genSources()` 过滤） |
| 3 | **`disable: "cf"` 不在 type 层过滤** | CF 是运行时环境变量，编译期无法确定；交给 `genSources()` 在 CF 环境下过滤 |
| 4 | **`fixedColumnIds` 4 个固定列** | focus/hottest/realtime/updated 是跨 column 的聚合视图，必须始终可见 |
| 5 | **`focus` 列初始为空** | 让用户主动配置，避免默认内容干扰 |
| 6 | **`hottest`/`realtime` 按 id 字母序排序** | 稳定排序，避免随机顺序，每次构建一致 |
| 7 | **`updated` 列用 `git log` 检测** | 自动化，无需手动维护；用户能快速看到本版本改动了哪些源 |
| 8 | **`typeSafeObject*` 类型工具** | 弥补 TS 内置 `Object.entries/fromEntries` 类型丢失问题 |
| 9 | **`pinyin.json` 单独文件** | 拼音转换耗时，构建期一次性生成，运行时直接读取 |
| 10 | **`columns as const`** | 保留字面量类型，让 `ColumnID` 是 `"china" | "world" | ...` 而非 `string` |

---

## 9. 进一步阅读

- [04-data-sources.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/04-data-sources.md) — `originSources` 字段语义与 `genSources()` 算法
- [06-auth-and-sync.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/06-auth-and-sync.md) — `PrimitiveMetadata` 持久化与冲突解决
- [02-frontend.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/02-frontend.md) — Jotai atom 派生链
- [07-build-and-deploy.md](file:///Users/fh/Develop/trae/newsnow-1/.trae/documents/newsnow-analysis/07-build-and-deploy.md) — `presource` 脚本与 `sources.json` 生成
