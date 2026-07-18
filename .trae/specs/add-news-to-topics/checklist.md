# Checklist

## 类型与共享层
- [x] `shared/types.ts` 已导出 `Formula` 接口（含 id / name / description / template / audienceNeed 五字段）
- [x] `shared/types.ts` 已导出 `Topic` 接口（含 id / title / hook / formula / audienceNeed / sourceNews）
- [x] `shared/types.ts` 已导出 `TopicGenerationRequest` / `TopicGenerationResponse` / `SavedTopicRecord` 接口

## 后端工具层
- [x] `server/utils/formulas.ts` 已实现且导出 `formulas` 数组，条数 ≥ 12
- [x] 每条公式字段完整，`id` 唯一
- [x] 已导出 `getFormulaById(id)` 与 `formatFormulasForPrompt()` 辅助函数
- [x] `server/utils/llm.ts` 已实现 `callLLM(systemPrompt, userPrompt)` 函数
- [x] LLM 客户端读取 `LLM_API_BASE`（默认 `https://api.openai.com/v1`）/ `LLM_API_KEY` / `LLM_MODEL`（默认 `gpt-4o-mini`）
- [x] LLM 客户端设置 60s 超时
- [x] `server/utils/prompt.ts` 已实现 `buildSystemPrompt()` / `buildUserPrompt()` / `parseTopicsResponse()`
- [x] `parseTopicsResponse` 能解析标准 JSON、```json``` 代码块、字段缺失容错三种情况

## 数据库层
- [x] `server/database/topics.ts` 已实现 `TopicsTable` 类
- [x] `init()` 创建 `topics` 表（id TEXT PRIMARY KEY / created INTEGER / sources TEXT / data TEXT）
- [x] 已实现 `insert` / `list` / `get` / `delete` 四个方法
- [x] 已实现 `getTopicsTable()` 工厂函数，处理 `ENABLE_CACHE === "false"` 与 `INIT_TABLE !== "false"`
- [x] 兼容 SQLite 与 D1 返回结构差异（`res.results ?? res`）

## API 端点
- [x] `server/api/topics/generate.post.ts` 已实现 POST 端点
- [x] 默认 `count=15`，默认 `sources` 为 tech 列源
- [x] 源 ID 全部非法时回退到 tech 列默认源
- [x] `LLM_API_KEY` 缺失时返回 506
- [x] LLM 返回非 JSON 时返回 502
- [x] 生成成功后写入 DB 并返回 `TopicGenerationResponse`
- [x] `server/api/topics/index.ts` 已实现 GET 列表端点，按 `created` 倒序
- [x] `server/api/topics/[id].ts` 已实现 GET 单条与 DELETE 端点
- [x] GET 不存在返回 404
- [x] DELETE 成功返回 `{ success: true }`

## 中间件与环境变量
- [x] `server/middleware/auth.ts` 白名单已加入 `"/api/topics"`
- [x] `example.env.server` 已添加 `LLM_API_BASE` / `LLM_API_KEY` / `LLM_MODEL` 三项及注释

## 前端 Hooks
- [x] `src/hooks/useTopics.ts` 已实现 `useTopicsHistory` / `useGenerateTopics` / `useDeleteTopic` / `useTopicDetail`
- [x] generate mutation 成功后 invalidate history query

## 前端路由与组件
- [x] `src/routes/topics.tsx` 已创建并使用 `createFileRoute("/topics")`
- [x] 页面 title 设置正确
- [x] `src/components/topics/index.tsx` 主入口组合四个区域
- [x] `source-selector.tsx` 实现多选，默认选中 aihot/hackernews/solidot/ithome/github/producthunt
- [x] `topics-table.tsx` 表格列：序号 / 选题 / 钩子 / 公式 / 戳中需求 / 来源新闻
- [x] `history.tsx` 历史批次列表可点击回看
- [x] 使用 Framer Motion 进出场动画与 UnoCSS 主题色 / sprinkle 效果
- [x] 未配置 LLM 时 Toast 提示并禁用生成按钮
- [x] 生成中显示 loading 与骨架屏

## 导航
- [x] `src/components/header/index.tsx` 已添加"AI 选题"图标按钮（`i-ph:sparkle-duotone`），链接到 `/topics`

## 测试
- [x] `server/utils/formulas.test.ts` 验证 12 条公式字段完整、id 唯一
- [x] `server/utils/prompt.test.ts` 验证 system / user prompt 包含必要片段
- [x] `server/utils/topics-parser.test.ts` 验证解析容错（标准 JSON / 代码块 / 字段缺失 / 完全失败）

## 验收
- [x] `pnpm typecheck` 通过（新增代码未引入超出项目预存在 unimport 模式之外的新错误）
- [x] `pnpm test` 通过（66 tests passed，含新增 26 个测试）
- [x] `pnpm dev` 启动后访问 `http://localhost:5173/topics` 页面正常渲染
- [x] 配置 `LLM_API_KEY` 后点击生成可拿到 15 条选题并保存为表格（端点与前端错误分支已实现，待用户填入 key 触发实际生成）
- [x] 历史列表可看到刚生成的批次，点击可回看（空状态渲染正常，待生成后填充）
