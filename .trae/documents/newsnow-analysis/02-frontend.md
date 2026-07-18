# 02 · 前端架构 / Frontend Architecture

> 前端是 React 19 SPA，由 Vite + TanStack Router 文件路由驱动。本文档拆解入口、路由、状态、数据获取、Hooks、组件树、样式系统与自动导入七大模块。

---

## 1. 入口与启动流程

### 1.1 入口文件 [src/main.tsx](file:///Users/fh/Develop/trae/newsnow-1/src/main.tsx)

```tsx
import ReactDOM from "react-dom/client"
import { RouterProvider, createRouter } from "@tanstack/react-router"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { routeTree } from "./routeTree.gen"

const queryClient = new QueryClient()
const router = createRouter({ routeTree, context: { queryClient } })

const rootElement = document.getElementById("app")!
if (!rootElement.innerHTML) {
  const root = ReactDOM.createRoot(rootElement)
  root.render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}
```

要点：

- **TanStack Router 的 `context`** 把 `queryClient` 注入路由树，让 loader/action 可直接访问 React Query
- **`if (!rootElement.innerHTML)`** 防止 React 18 StrictMode 双渲染或 PWA SW 拦截时重复挂载
- **`routeTree.gen.ts`** 由 `@tanstack/router-plugin/vite` 在 Vite 编译期根据 `src/routes/**` 自动生成（**不要手改**）

### 1.2 启动时序

```mermaid
sequenceDiagram
    participant Browser
    participant index.html
    participant SW as Service Worker (swx.js)
    participant main.tsx
    participant Atoms as Jotai Atoms
    participant API as Nitro API

    Browser->>index.html: GET /
    index.html->>index.html: 检测 URL ?login&jwt&user
    Note over index.html: 命中则写入 localStorage<br/>并 replaceState 清 URL
    index.html->>main.tsx: <script type="module" src="/src/main.tsx">
    main.tsx->>main.tsx: 创建 queryClient + router
    main.tsx->>Atoms: 首次读 primitiveMetadataAtom
    Atoms->>Atoms: localStorage.getItem("metadata")<br/>verifyPrimitiveMetadata + preprocess
    main.tsx->>API: enableLoginAtom.onMount → GET /enable-login
    API-->>Atoms: { enable, url }
    main.tsx->>main.tsx: 渲染 RootComponent
    Note over main.tsx: useOnReload / useSync / usePWA 触发
    SW->>SW: 注册（dev 默认关闭，SW_DEV=true 开启）
```

## 2. 路由系统

### 2.1 文件路由约定（[src/routes/](file:///Users/fh/Develop/trae/newsnow-1/src/routes/)）

| 文件 | 路径 | 作用 |
|---|---|---|
| `__root.tsx` | (根) | 全局布局：Header / Footer / Toast / SearchBar / DevTools |
| `index.tsx` | `/` | 首页：若 `focusSources` 非空则显示 focus，否则 hottest |
| `c.$column.tsx` | `/c/$column` | 列页：`$column` 必须在 `fixedColumnIds` 内，否则 redirect `/` |

### 2.2 [src/routes/__root.tsx](file:///Users/fh/Develop/trae/newsnow-1/src/routes/__root.tsx) 根布局

```tsx
function RootComponent() {
  useOnReload()
  useSync()
  usePWA()
  return (
    <GlobalOverlayScrollbar>
      <header><Header /></header>
      <main><Outlet /></main>
      <footer><Footer /></footer>
      <Toast />
      <SearchBar />
      {import.meta.env.DEV && <DevTools />}
    </GlobalOverlayScrollbar>
  )
}
```

三个关键全局 hook 在根挂载时启动：

- **`useOnReload()`**：监听 `beforeunload`，在 localStorage 记录卸载时间戳，挂载时若 < 1s 视为"刷新"，可触发回调
- **`useSync()`**：见 [06-auth-and-sync.md](./06-auth-and-sync.md)，跨设备 metadata 同步
- **`usePWA()`**：注册 SW + 探测 `/latest` 版本号变化 + 提示更新

### 2.3 [src/routes/index.tsx](file:///Users/fh/Develop/trae/newsnow-1/src/routes/index.tsx)

```tsx
function IndexComponent() {
  const focusSources = useAtomValue(focusSourcesAtom)
  const id = useMemo(() => focusSources.length ? "focus" : "hottest", [])
  return <Column id={id} />
}
```

注意 `useMemo(..., [])` 空依赖——首次渲染后 `id` 锁定，避免用户在首页操作时被重定向到 focus 列。

### 2.4 [src/routes/c.$column.tsx](file:///Users/fh/Develop/trae/newsnow-1/src/routes/c.$column.tsx) 参数校验

```tsx
params: {
  parse: (params) => {
    const column = fixedColumnIds.find(x => x === params.column.toLowerCase())
    if (!column) throw new Error(`"${params.column}" is not a valid column.`)
    return { column }
  },
},
onError: (error) => {
  if (error?.routerCode === "PARSE_PARAMS") throw redirect({ to: "/" })
}
```

强类型 + 错误重定向：URL 输入 `/c/invalid` 自动跳回首页。

## 3. 状态管理（Jotai）

### 3.1 atom 层级图

```mermaid
graph LR
    LS[localStorage<br/>'metadata' key] -->|read on mount| Base[baseAtom<br/>PrimitiveMetadata]
    Base --> Derived[primitiveMetadataAtom<br/>写入时检查 updatedTime newer]
    Derived --> Focus[focusSourcesAtom<br/>派生 + 自定义写入]
    Derived --> Curr[currentSourcesAtom<br/>当前列的 sources]
    CurrID[currentColumnIDAtom<br/>当前列 ID] --> Curr

    Derived -.->|debounce 10s 上传| API1[/me/sync POST/]
    API2[/me/sync GET/] -.->|preprocess 后写入| Derived

    GoTop[goToTopAtom<br/>el + ok + fn] --> DnD
    Toast[toastAtom<br/>ToastItem[]] --> ToastComp[Toast]
    Search[searchBarAtom<br/>boolean] --> SearchComp[SearchBar]

    classDef persisted fill:#dbeafe,stroke:#2563eb
    class Base,Derived,Focus,LS persisted
```

### 3.2 [src/atoms/primitiveMetadataAtom.ts](file:///Users/fh/Develop/trae/newsnow-1/src/atoms/primitiveMetadataAtom.ts) 核心实现

```ts
function createPrimitiveMetadataAtom(key, initialValue, preprocess) {
  const getInitialValue = () => {
    const item = localStorage.getItem(key)
    if (item) {
      const stored = JSON.parse(item)
      verifyPrimitiveMetadata(stored)            // 防篡改
      return preprocess({ ...stored, action: "init" })
    }
    return initialValue
  }
  const baseAtom = atom(getInitialValue())
  const derivedAtom = atom(
    get => get(baseAtom),
    (get, set, update) => {
      const nextValue = update instanceof Function ? update(get(baseAtom)) : update
      if (nextValue.updatedTime > get(baseAtom).updatedTime) {  // 时间戳冲突解决
        set(baseAtom, nextValue)
        localStorage.setItem(key, JSON.stringify(nextValue))
      }
    },
  )
  return derivedAtom
}
```

**核心设计**：

1. **`verifyPrimitiveMetadata`** 校验结构（[shared/verify.ts](file:///Users/fh/Develop/trae/newsnow-1/shared/verify.ts)）：防止 localStorage 被手动篡改导致渲染崩溃
2. **`preprocess`** 兼容性处理：每次读取都会过滤掉已不存在的 source id，并基于 `initialMetadata` 重新填充 hottest/realtime/updated（避免 sources.json 变更后旧 localStorage 不一致）
3. **`updatedTime` 冲突解决**：只有更新的时间戳才能写入，是跨设备同步的基础
4. **写入即持久化**：派生 atom 的 setter 同步写 localStorage

### 3.3 派生 atom：[src/atoms/index.ts](file:///Users/fh/Develop/trae/newsnow-1/src/atoms/index.ts)

```ts
export const focusSourcesAtom = atom(
  get => get(primitiveMetadataAtom).data.focus,
  (get, set, update) => {
    const _ = update instanceof Function ? update(get(focusSourcesAtom)) : update
    set(primitiveMetadataAtom, {
      updatedTime: Date.now(),
      action: "manual",          // 触发 useSync 上传
      data: { ...get(primitiveMetadataAtom).data, focus: _ },
    })
  },
)

export const currentSourcesAtom = atom(
  get => {
    const id = get(currentColumnIDAtom)
    return get(primitiveMetadataAtom).data[id]
  },
  (get, set, update) => {
    if (get(currentColumnIDAtom) !== "focus") return   // 仅 focus 列可拖拽
    // ...同上
  },
)
```

**关键约束**：拖拽排序只在 `focus` 列开放，其它列（hottest/realtime/updated）是只读派生。

### 3.4 其它持久化 atom

| atom | 类型 | 持久化 | 用途 |
|---|---|---|---|
| `userAtom` | `{name?, avatar?}` | localStorage `user` | GitHub 用户信息 |
| `jwtAtom` | `string` | localStorage `jwt` | JWT token |
| `enableLoginAtom` | `{enable, url?}` | localStorage `login` | 服务器是否启用登录 |
| `colorSchemeAtom` | `"dark"\|"light"\|"auto"` | localStorage `color-scheme` | 暗色模式 |
| `timerAtom` | `number` | 无 | 每分钟 tick 一次，驱动相对时间刷新 |
| `searchBarAtom` | `boolean` | 无 | 搜索框开关 |
| `toastAtom` | `ToastItem[]` | 无 | Toast 列表 |
| `goToTopAtom` | `{ok, el, fn}` | 无 | 回顶按钮状态 |

### 3.5 `enableLoginAtom.onMount` 探针

```ts
enableLoginAtom.onMount = (set) => {
  myFetch("/enable-login").then(set).catch((e) => {
    if (e.statusCode === 506) {
      set({ enable: false })     // 服务器未配置登录
      localStorage.removeItem("jwt")
    }
  })
}
```

挂载时主动探测——后端 middleware 在缺失 env 时对非 `/api/s` `/api/proxy` `/api/latest` 的请求返回 506，前端据此禁用登录 UI。

## 4. 数据获取（TanStack Query）

### 4.1 双 query 模式

| queryKey | 触发场景 | 端点 | staleTime |
|---|---|---|---|
| `["source", id]` | 单个卡片渲染 | `GET /s?id=&latest?` | `Infinity`（手动控制） |
| `["entire", [...ids].sort()]` | `useEntireQuery` 批量预热 | `POST /s/entire` | `3min` |

### 4.2 [src/hooks/query.ts](file:///Users/fh/Develop/trae/newsnow-1/src/hooks/query.ts) 双层缓存

```ts
export function useEntireQuery(items: SourceID[]) {
  const update = useUpdateQuery()
  useQuery({
    queryKey: ["entire", [...items].sort()],
    queryFn: async ({ queryKey }) => {
      const sources = queryKey[1]
      const res = await myFetch("/s/entire", { method: "POST", body: { sources } })
      if (res?.length) {
        const s = [] as SourceID[]
        res.forEach((v) => {
          if (!cacheSources.has(v.id) || cacheSources.get(v.id)!.updatedTime < v.updatedTime) {
            s.push(v.id)
            cacheSources.set(v, v)        // 写入前端 cacheSources Map
          }
        })
        update(...s)                      // 触发对应 source query 重新拉取
        return res
      }
      return null
    },
    staleTime: 1000 * 60 * 3,
    retry: false,
  })
}
```

**双层缓存机制**：

- **第一层 `cacheSources` Map**（[src/utils/data.ts](file:///Users/fh/Develop/trae/newsnow-1/src/utils/data.ts)）：模块级单例，跨组件共享 `SourceResponse`
- **第二层 TanStack Query**：`staleTime: Infinity` 让 cache 永不过期，仅通过 `useUpdateQuery` 主动 refetch

### 4.3 [src/components/column/card.tsx](file:///Users/fh/Develop/trae/newsnow-1/src/components/column/card.tsx) 单卡 queryFn

```ts
useQuery({
  queryKey: ["source", id],
  queryFn: async ({ queryKey }) => {
    const id = queryKey[1]
    let url = `/s?id=${id}`
    const headers = {}
    if (refetchSources.has(id)) {                       // 强制刷新
      url = `/s?id=${id}&latest`
      const jwt = safeParseString(localStorage.getItem("jwt"))
      if (jwt) headers.Authorization = `Bearer ${jwt}`
      refetchSources.delete(id)
    } else if (cacheSources.has(id)) {                  // 命中前端缓存
      await delay(200)                                  // 等 200ms 让动画过渡
      return cacheSources.get(id)
    }
    const response = await myFetch(url, { headers })
    // diff 计算：仅 hottest 类型，计算与上次排名的差异
    if (response.items && sources[id].type === "hottest" && cacheSources.has(id)) {
      response.items.forEach((item, i) => {
        const o = cacheSources.get(id)!.items.findIndex(k => k.id === item.id)
        item.extra = { ...item?.extra, diff: o === -1 ? undefined : o - i }
      })
    }
    cacheSources.set(id, response)
    return response
  },
  placeholderData: prev => prev,                        // 切换时保留旧数据避免闪烁
  staleTime: Infinity,
  refetchOnMount: false,
  refetchOnReconnect: false,
  refetchOnWindowFocus: false,
  retry: false,
})
```

**亮点**：

- **`refetchSources` Set**：强制刷新的"一次性令牌"，用完即删
- **`cacheSources` 命中时 `delay(200)`**：故意等 200ms 让卡片进出场动画完成
- **`diff` 计算**：仅 `hottest` 类型计算排名变化（`+3` / `-2`），用 `AnimatePresence` 在前 5s 显示
- **`placeholderData: prev => prev`**：切列时保留旧数据，配合 `staleTime: Infinity` 实现"切换零闪烁"

## 5. Hooks 一览（[src/hooks/](file:///Users/fh/Develop/trae/newsnow-1/src/hooks/)）

| Hook | 文件 | 职责 | 关键点 |
|---|---|---|---|
| `useLogin` | [useLogin.ts](file:///Users/fh/Develop/trae/newsnow-1/src/hooks/useLogin.ts) | 登录态 + GitHub OAuth 跳转 | `enableLoginAtom.onMount` 探针；`logout` 清空 localStorage + reload |
| `useSync` | [useSync.ts](file:///Users/fh/Develop/trae/newsnow-1/src/hooks/useSync.ts) | 跨设备 metadata 同步 | `useDebounce(10s)` 上传；`useMount` 下载；401 触发重登 |
| `useRefetch` | [useRefetch.ts](file:///Users/fh/Develop/trae/newsnow-1/src/hooks/useRefetch.ts) | 强制刷新源 | 未登录 toast 提示；`refetchSources` Set 注入令牌 |
| `usePWA` | [usePWA.ts](file:///Users/fh/Develop/trae/newsnow-1/src/hooks/usePWA.ts) | SW 注册 + 版本检测 | 对比 `Version` 与 `/latest.v`，5s 自动更新 |
| `useOnReload` | [useOnReload.ts](file:///Users/fh/Develop/trae/newsnow-1/src/hooks/useOnReload.ts) | 刷新检测 | `beforeunload` 写时间戳，挂载时 < 1s 视为刷新 |
| `useDark` | [useDark.ts](file:///Users/fh/Develop/trae/newsnow-1/src/hooks/useDark.ts) | 暗色模式 | `auto` 跟随 `prefers-color-scheme`；`useMedia` 监听 |
| `useFocus` / `useFocusWith` | [useFocus.ts](file:///Users/fh/Develop/trae/newsnow-1/src/hooks/useFocus.ts) | 收藏源到 focus 列 | `toggleFocus(id)` 写入 `focusSourcesAtom` |
| `useRelativeTime` | [useRelativeTime.ts](file:///Users/fh/Develop/trae/newsnow-1/src/hooks/useRelativeTime.ts) | "5 分钟前" 相对时间 | `timerAtom` 每分钟 tick；`document.visibilityState` 不可见时停止计算 |
| `useSearchBar` | [useSearch.ts](file:///Users/fh/Develop/trae/newsnow-1/src/hooks/useSearch.ts) | 搜索框开关 | 全局 atom；Cmd+K 触发 |
| `useToast` | [useToast.ts](file:///Users/fh/Develop/trae/newsnow-1/src/hooks/useToast.ts) | 推送 Toast | `Date.now()` 作 id；前插 |
| `useUpdateQuery` / `useEntireQuery` | [query.ts](file:///Users/fh/Develop/trae/newsnow-1/src/hooks/query.ts) | React Query 辅助 | 见 §4 |

## 6. 组件树

```mermaid
graph TD
    Root[RootComponent<br/>__root.tsx]
    Root --> Header[Header<br/>header/index.tsx]
    Root --> Main[main<br/>Outlet]
    Root --> Footer[Footer<br/>footer.tsx]
    Root --> Toast[Toast<br/>common/toast.tsx]
    Root --> SearchBar[SearchBar<br/>common/search-bar/]
    Root --> DevTools[DevTools<br/>仅 DEV]

    Header --> GoTop[GoTop]
    Header --> Refresh[Refresh<br/>调用 useRefetch]
    Header --> Github[Github<br/>外链]
    Header --> Menu[Menu<br/>header/menu.tsx]
    Header --> NavBar[NavBar<br/>仅 desktop]
    Menu --> Login[登录/退出]
    Menu --> StarLink[Star on Github]

    Main --> Column[Column<br/>column/index.tsx]
    Column --> NavBar2[NavBar<br/>仅 mobile]
    Column --> Dnd[Dnd<br/>column/dnd.tsx]

    Dnd --> DndWrapper[DndWrapper<br/>DnD Context]
    DndWrapper --> MotionOl[motion.ol<br/>grid/flex 布局]
    MotionOl --> SortableCard[SortableCardWrapper<br/>每个源]
    SortableCard --> CardWrapper[CardWrapper<br/>column/card.tsx]
    CardWrapper --> NewsCard[NewsCard<br/>useQuery source]
    NewsCard --> ListHot[NewsListHot<br/>ol 排名]
    NewsCard --> ListTimeline[NewsListTimeLine<br/>时间线]

    SearchBar --> CmdkDialog[Command.Dialog<br/>cmdk]
    CmdkDialog --> SourceGroup[Command.Group<br/>按 column 分组]
    SourceGroup --> SourceItem[SourceItem<br/>toggleFocus]
    CmdkDialog --> PreviewCard[CardWrapper<br/>实时预览]
```

### 6.1 [src/components/column/index.tsx](file:///Users/fh/Develop/trae/newsnow-1/src/components/column/index.tsx) 入口

```tsx
export function Column({ id }: { id: FixedColumnID }) {
  const [currentColumnID, setCurrentColumnID] = useAtom(currentColumnIDAtom)
  useEffect(() => setCurrentColumnID(id), [id, setCurrentColumnID])
  useTitle(`NewsNow | ${metadata[id].name}`)
  return (
    <>
      <div className="flex justify-center md:hidden mb-6"><NavBar /></div>
      {id === currentColumnID && <Dnd />}
    </>
  )
}
```

`id === currentColumnID` 守卫确保切换时不会同时渲染两个 Dnd。

### 6.2 [src/components/column/dnd.tsx](file:///Users/fh/Develop/trae/newsnow-1/src/components/column/dnd.tsx) 拖拽容器

```tsx
const WIDTH = 350
export function Dnd() {
  const [items, setItems] = useAtom(currentSourcesAtom)
  const sortable = currentColumnID === "focus"      // 仅 focus 可拖拽
  useEntireQuery(items)                              // 进入即触发批量预热
  return (
    <DndWrapper items={items} setItems={setItems} sortable={sortable}>
      <motion.ol
        style={isMobile
          ? {}                                                     // 横向滚动
          : { gridTemplateColumns: `repeat(auto-fill, minmax(${minWidth}px, 1fr))` }}
        variants={{ hidden: { opacity: 0 }, visible: { opacity: 1, transition: { delayChildren: 0.1, staggerChildren: 0.1 } } }}
      >
        {items.map(id => <motion.li key={id}><SortableCardWrapper id={id} sortable={sortable} /></motion.li>)}
      </motion.ol>
    </DndWrapper>
  )
}
```

**布局自适应**：mobile 走横向 `flex` + `scroll-smooth`，desktop 走 `grid auto-fill minmax(350px, 1fr)`。

**DnD 实现**：基于 `@atlaskit/pragmatic-drag-and-drop`（非 react-dnd），通过 `monitorForElements` 全局监听 + `instanceId` 隔离多个 DnD 实例。`reorderWithEdge` 根据光标相对位置（上/下/左/右）决定插入位置。

### 6.3 [src/components/column/card.tsx](file:///Users/fh/Develop/trae/newsnow-1/src/components/column/card.tsx) 卡片

关键子组件：

- **`CardWrapper`**：外层容器，`useInView(once: true)` 实现懒加载——滚到视口才发起 query
- **`NewsCard`**：内层，包含头像、刷新按钮、收藏按钮、拖拽手柄、`OverlayScrollbar` 滚动区
- **`NewsListHot`**：hottest 类型，有序列表 + 排名数字 + `DiffNumber`（前 5s 显示 `+3/-2`）
- **`NewsListTimeLine`**：realtime 类型，时间线样式 + 相对时间
- **`ExtraInfo`**：根据 `item.extra` 渲染 `info` 文本或 `icon` 图片（支持 `{url, scale}` 缩放）

### 6.4 [src/components/header/index.tsx](file:///Users/fh/Develop/trae/newsnow-1/src/components/header/index.tsx) Header

Grid 三栏布局 `grid-template-columns: 50px auto 50px`：

- 左：Logo + 版本号链接到 GitHub Release
- 中：NavBar（仅 desktop，mobile 在 Column 内显示）
- 右：GoTop + Refresh + Github + Menu

### 6.5 [src/components/common/search-bar/index.tsx](file:///Users/fh/Develop/trae/newsnow-1/src/components/common/search-bar/index.tsx) 搜索框

基于 `cmdk` 实现的 Command Palette：

- **触发**：NavBar 上的"更多"按钮 或 `Cmd+K` / `Ctrl+K`
- **分组**：按 `column` 分组（科技排前，未分类排后）
- **关键词**：`name` + `title` + 预生成的 `pinyin`（中文模糊匹配）
- **预览**：右侧实时渲染选中源的 `CardWrapper`
- **操作**：`onSelect` 直接 `toggleFocus` 加入/移除 focus 列

### 6.6 [src/components/common/toast.tsx](file:///Users/fh/Develop/trae/newsnow-1/src/components/common/toast.tsx) Toast

```tsx
const colors = { success: "green", error: "red", warning: "orange", info: "blue" }
```

- `useAutoAnimate` 自动进出动画
- `Timer` 类（[src/utils/index.ts](file:///Users/fh/Develop/trae/newsnow-1/src/utils/index.ts)）支持 `pause` / `resume`：鼠标 hover 时暂停倒计时
- 默认 5s 自动消失，可附 `action` 按钮（如"登录"）和 `onDismiss` 回调

## 7. 样式系统（UnoCSS）

### 7.1 [uno.config.ts](file:///Users/fh/Develop/trae/newsnow-1/uno.config.ts) 配置

```ts
export default defineConfig({
  mergeSelectors: false,                          // 允许重复 class，配合 clsx 拼接
  transformers: [transformerDirectives(), transformerVariantGroup()],
  presets: [
    presetWind3(),                                // Tailwind 风格
    presetIcons({ scale: 1.2 }),                  // i-ph:xxx 图标
  ],
  rules: [
    [/^sprinkle-(.+)$/, ([_, d], { theme }) => {  // 渐变背景
      const hex = theme.colors?.[d]?.[400]
      if (hex) return { "background-image": `radial-gradient(ellipse 80% 80% at 50% -30%, rgba(${hex2rgba(hex)?.join(", ")}, 0.3), rgba(255, 255, 255, 0));` }
    }],
    ["font-brand", { "font-family": `"Baloo 2", ui-monospace, ...` }],
  ],
  shortcuts: {
    "color-base": "color-neutral-800 dark:color-neutral-300",
    "bg-base": "bg-zinc-200 dark:bg-dark-600",
    "btn": "op50 hover:op85 cursor-pointer transition-all",
  },
  safelist: [
    ...["orange", ...new Set(Object.values(sources).map(k => k.color))].map(k =>
      `bg-${k} color-${k} border-${k} sprinkle-${k} shadow-${k}
       bg-${k}-500 color-${k}-500
       dark:bg-${k} dark:color-${k}`.trim().split(/\s+/)).flat(),
  ],
  extendTheme: (theme) => {
    theme.colors.primary = theme.colors.red        // primary = red（NewsNow 品牌色 #F14D42）
    return theme
  },
})
```

### 7.2 动态 safelist（关键设计）

UnoCSS 默认只生成源码中出现的 class。但本项目大量使用 `bg-${sources[id].color}-500` 这种**动态拼接**，必须显式 safelist：

- 收集所有源的 `color` 字段 + `orange`
- 对每个颜色生成 `bg-X` / `color-X` / `border-X` / `sprinkle-X` / `shadow-X` / `bg-X-500` / `color-X-500` / `dark:bg-X` / `dark:color-X` 共 9 个工具类
- 任何源的颜色都会被预先 safelist，避免运行时样式缺失

### 7.3 `sprinkle-*` 渐变效果

每个源卡片底部有一层 `radial-gradient` 椭圆渐变，从源色到透明，营造" sprinkle "（洒落）视觉效果。

### 7.4 `font-brand`

Logo "NewsNow" 使用的 `Baloo 2` 字体，预先 `preload` 在 [index.html](file:///Users/fh/Develop/trae/newsnow-1/index.html)：

```html
<link rel="preload" href="/Baloo2-Bold.subset.ttf" as="font" type="font/ttf" crossorigin>
```

### 7.5 暗色模式

```tsx
// useDark.ts
useUpdateEffect(() => {
  document.documentElement.classList.toggle("dark", isDark)
}, [isDark])
```

`html.dark` 类切换，配合 UnoCSS 的 `dark:` 变体。`index.html` 默认 `<html lang="zh-CN" class="dark">`，避免首屏白闪。

## 8. 自动导入（unimport）

[vite.config.ts](file:///Users/fh/Develop/trae/newsnow-1/vite.config.ts) 配置：

```ts
unimport.vite({
  dirs: ["src/hooks", "src/utils", "src/atoms", "shared/{consts,metadata,sources,type.util,utils,verify}.ts"],
  presets: ["react", { from: "jotai", imports: ["atom", "useAtom", "useAtomValue", "useSetAtom"] }],
  imports: [
    { from: "clsx", name: "clsx", as: "$" },              // $ 替代 clsx
    { from: "jotai/utils", name: "atomWithStorage" },
  ],
  dts: "imports.app.d.ts",
})
```

效果：

| 来源 | 可用名称 |
|---|---|
| `src/hooks/*` | `useSync` / `useRefetch` / `useLogin` / `usePWA` / `useToast` / `useFocusWith` / `useSearchBar` / `useRelativeTime` / `useOnReload` / `useDark` / `useUpdateQuery` / `useEntireQuery` |
| `src/utils/*` | `$`（clsx 别名） / `myFetch` / `safeParseString` / `Timer` / `isiOS` / `cacheSources` / `refetchSources` |
| `src/atoms/*` | `atom` / `useAtom` / `useAtomValue` / `useSetAtom` / `atomWithStorage` / `primitiveMetadataAtom` / `focusSourcesAtom` / `currentColumnIDAtom` / `currentSourcesAtom` / `goToTopAtom` / `preprocessMetadata` / `toastAtom` |
| `shared/*` | `metadata` / `sources` / `columns` / `fixedColumnIds` / `hiddenColumns` / `TTL` / `Interval` / `Homepage` / `Version` / `Author` / `typeSafeObjectEntries` / `typeSafeObjectFromEntries` / `relativeTime` / `delay` / `randomUUID` / `randomItem` / `verifyPrimitiveMetadata` |
| `react` preset | `useState` / `useEffect` / `useRef` / `useMemo` / `useCallback` / `useContext` / `forwardRef` / `useImperativeHandle` 等 |

`imports.app.d.ts` 由 unimport 在编译期生成，IDE 据此提供类型。

## 9. PWA 配置（[pwa.config.ts](file:///Users/fh/Develop/trae/newsnow-1/pwa.config.ts)）

```ts
const pwaOption = {
  includeAssets: ["icon.svg", "apple-touch-icon.png"],
  filename: "swx.js",                              // 注意：不是 sw.js，避免和某些浏览器默认冲突
  manifest: { name: "NewsNow", short_name: "NewsNow", theme_color: "#F14D42", ... },
  workbox: {
    navigateFallbackDenylist: [/^\/api/],          // /api/* 不走 SW 回退
  },
  devOptions: {
    enabled: process.env.SW_DEV === "true",        // 默认关闭，避免 dev 干扰
    type: "module",
    navigateFallback: "index.html",
  },
}
```

**关键**：`navigateFallbackDenylist: [/^\/api/]`——SW 拦截 navigation 请求时排除 `/api`，确保 API 调用永远直达服务器。

## 10. 前端工具函数（[src/utils/index.ts](file:///Users/fh/Develop/trae/newsnow-1/src/utils/index.ts)）

```ts
export const myFetch = $fetch.create({
  timeout: 15000,                                  // 比后端 10s 长，给网络余量
  retry: 0,                                        // 不重试（避免触发多次源抓取）
  baseURL: "/api",                                 // 自动拼前缀
})

export class Timer {
  // 可暂停/恢复的 setTimeout，用于 Toast hover 暂停
  pause() { clearTimeout(this.timerId); this.remaining -= Date.now() - this.start }
  resume() { this.start = Date.now(); clearTimeout(this.timerId); this.timerId = setTimeout(this.callback, this.remaining) }
}

export function isiOS() {
  return ["iPad", "iPhone", ...].includes(navigator.platform)
    || (navigator.userAgent.includes("Mac") && "ontouchend" in document)
}
```

`isiOS()` 用于 DnD 卡片在 iOS 上关闭圆角（iOS Safari 对 `border-radius` + 拖拽有 bug）。

---

→ 继续阅读：[03-backend.md](./03-backend.md) / [05-cache-and-state.md](./05-cache-and-state.md)
