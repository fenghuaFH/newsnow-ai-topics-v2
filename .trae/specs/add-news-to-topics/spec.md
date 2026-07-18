# 新闻转化选题 (News to Topics) Spec

## Why
目标用户是一个前沿科技 + AI 自媒体账号，每天需要从大量新闻中快速产出可发的爆款选题。当前项目虽然聚合了 47+ 新闻源，但缺少"新闻 → 选题"的二次加工能力。引入 LLM + 爆款公式库，可以自动把多条相关新闻融合分析，输出带钩子、带公式标注、带受众需求标注的选题表，并持久化保存，大幅缩短选题环节的人力成本。

## What Changes
- 新增 `POST /api/topics/generate` 端点：接收源 ID 列表，复用现有 `getters` 拉取新闻，调用 LLM 生成 15 个选题
- 新增 `GET /api/topics` 端点：返回历史生成的选题批次列表
- 新增 `GET /api/topics/[id]` 端点：返回单条选题批次详情
- 新增 `DELETE /api/topics/[id]` 端点：删除一条历史批次
- 新增 `server/database/topics.ts`：`TopicsTable` 类，建 `topics` 表（id / created / sources / data）
- 新增 `server/utils/llm.ts`：OpenAI-compatible LLM 客户端（基于 ofetch，不引入新依赖）
- 新增 `server/utils/formulas.ts`：至少 12 个爆款公式定义（反差冲击 / 数字震撼 / 未来已来 / 争议对立 / 情绪共鸣 / 利益相关 / 权威背书 / 揭秘真相 / 实用指南 / 趋势预测 / 危机预警 / 对比评测）
- 新增 `server/utils/prompt.ts`：构建 system / user prompt，约束 LLM 返回 JSON
- 新增 `src/routes/topics.tsx`：`/topics` 路由页面
- 新增 `src/components/topics/` 目录：source-selector / topics-table / history / index 等组件
- 新增 `src/hooks/useTopics.ts`：基于 TanStack Query 的 hooks（generate / list / get / delete）
- 修改 `server/middleware/auth.ts`：在登录未配置时将 `/api/topics` 加入放行白名单
- 修改 `example.env.server`：新增 `LLM_API_BASE` / `LLM_API_KEY` / `LLM_MODEL` 三个环境变量
- 修改 `src/components/header/index.tsx`：在 Header 右侧加入"AI 选题"图标按钮，链接到 `/topics`
- 修改 `shared/types.ts`：新增 `Topic` / `Formula` / `TopicGenerationRequest` / `TopicGenerationResponse` / `SavedTopicRecord` 类型

## Impact
- Affected specs: 无现有 spec 受影响（新功能独立模块）
- Affected code:
  - `shared/types.ts`（新增类型导出）
  - `server/middleware/auth.ts`（白名单加 `/api/topics`）
  - `server/api/topics/`（新增目录与 4 个端点文件）
  - `server/database/topics.ts`（新增）
  - `server/utils/{llm,formulas,prompt}.ts`（新增 3 个工具）
  - `src/routes/topics.tsx`（新增）
  - `src/components/topics/`（新增目录与组件）
  - `src/hooks/useTopics.ts`（新增）
  - `src/components/header/index.tsx`（加入导航按钮）
  - `example.env.server`（新增 3 个环境变量）
  - `server/utils/topics.test.ts` / `server/utils/formulas.test.ts` / `server/utils/prompt.test.ts`（新增测试）
- 不影响现有 `/api/s`、`/api/me`、列页路由与 `PrimitiveMetadata` 结构，避免破坏用户 localStorage

## ADDED Requirements

### Requirement: 选题生成端点
系统 SHALL 提供 `POST /api/topics/generate` 端点，接收 `{ sources?: SourceID[], count?: number }`，默认 `count=15`，默认 `sources` 为 `tech` 列下所有非 redirect 源。

#### Scenario: 默认参数成功生成
- **WHEN** 客户端 POST `/api/topics/generate` 不带 body
- **THEN** 服务端使用 tech 列默认源，调用 LLM 生成 15 条选题，写入 DB，返回 `TopicGenerationResponse`

#### Scenario: 自定义源与数量
- **WHEN** 客户端 POST `/api/topics/generate` 带 `{ "sources": ["aihot", "hackernews"], "count": 10 }`
- **THEN** 服务端只用指定源，生成 10 条选题并返回

#### Scenario: LLM 未配置
- **WHEN** 服务端 `LLM_API_KEY` 缺失
- **THEN** 返回 506 `LLM not configured`

#### Scenario: 源 ID 全部非法
- **WHEN** 客户端传入的 `sources` 中没有一个是合法 SourceID
- **THEN** 回退到 tech 列默认源并继续生成

#### Scenario: LLM 返回非 JSON
- **WHEN** LLM 响应无法解析为符合 schema 的 JSON
- **THEN** 服务端尝试从响应中抽取 JSON 片段；仍失败则返回 502 `LLM response parse failed`

### Requirement: 选题历史接口
系统 SHALL 提供 `GET /api/topics` 返回所有历史批次（按 created 倒序），每条包含 `id` / `createdAt` / `sources` / `topicCount`。

#### Scenario: 列表成功
- **WHEN** 客户端 GET `/api/topics`
- **THEN** 返回 `SavedTopicRecord[]` 摘要列表

### Requirement: 单条选题查询
系统 SHALL 提供 `GET /api/topics/[id]` 返回完整批次详情。

#### Scenario: 存在
- **WHEN** 客户端 GET `/api/topics/abc`
- **THEN** 返回完整 `SavedTopicRecord`

#### Scenario: 不存在
- **WHEN** id 不存在
- **THEN** 返回 404

### Requirement: 删除选题批次
系统 SHALL 提供 `DELETE /api/topics/[id]` 删除一条历史批次。

#### Scenario: 删除成功
- **WHEN** 客户端 DELETE `/api/topics/abc`
- **THEN** 删除记录并返回 `{ success: true }`

### Requirement: 爆款公式库
系统 SHALL 在 `server/utils/formulas.ts` 中定义至少 12 个公式，每个公式包含 `id` / `name` / `description` / `template` / `audienceNeed` 五个字段。

#### Scenario: 公式可被 LLM prompt 引用
- **WHEN** 构建 prompt 时
- **THEN** 所有公式以编号 + 名称 + 说明 + 模板 + 受众需求的格式注入 user prompt

### Requirement: LLM 客户端
系统 SHALL 在 `server/utils/llm.ts` 中实现 `callLLM(systemPrompt, userPrompt)` 函数，使用 OpenAI Chat Completions 兼容协议（`LLM_API_BASE` / `LLM_API_KEY` / `LLM_MODEL`）。

#### Scenario: 调用成功
- **WHEN** `LLM_API_KEY` 已配置
- **THEN** 通过 ofetch POST `${LLM_API_BASE}/chat/completions`，返回 `content` 字符串

#### Scenario: 超时
- **WHEN** LLM 60s 未响应
- **THEN** 抛出超时错误，上层捕获后返回 504

### Requirement: 选题页面
系统 SHALL 在 `/topics` 路由提供完整 UI，包含源选择器、生成按钮、结果表格、历史列表四个区域。

#### Scenario: 页面可打开
- **WHEN** 用户访问 `/topics`
- **THEN** 页面正常渲染，Header / Footer 全局布局生效

#### Scenario: 未配置 LLM 提示
- **WHEN** 后端返回 506
- **THEN** 页面 Toast 提示 "LLM 未配置，请在 .env.server 设置 LLM_API_KEY"，并禁用生成按钮

#### Scenario: 生成中 Loading
- **WHEN** 用户点击"生成选题"后等待响应
- **THEN** 按钮显示 loading 状态，结果区域显示骨架屏

#### Scenario: 生成成功展示表格
- **WHEN** LLM 返回 15 条选题
- **THEN** 以表格形式展示，列：序号 / 选题 / 钩子 / 公式 / 戳中需求 / 来源新闻

#### Scenario: 历史列表点击回看
- **WHEN** 用户点击历史列表中某条批次
- **THEN** 该批次完整选题加载到结果表格中展示

### Requirement: 持久化存储
系统 SHALL 在 SQLite / D1 / bun-sqlite 中创建 `topics` 表，schema：`id TEXT PRIMARY KEY, created INTEGER, sources TEXT, data TEXT`。

#### Scenario: 自动建表
- **WHEN** `INIT_TABLE !== "false"` 且首次访问
- **THEN** 自动执行 `CREATE TABLE IF NOT EXISTS topics`

#### Scenario: 写入与读取一致
- **WHEN** 生成后立即 `GET /api/topics`
- **THEN** 列表中包含刚刚生成的批次

### Requirement: 测试覆盖
系统 SHALL 在 `server/utils/` 下提供至少 3 个测试文件覆盖公式库、prompt 构建、LLM 响应解析。

#### Scenario: 测试通过
- **WHEN** 运行 `pnpm test`
- **THEN** 所有测试用例通过，无失败

## MODIFIED Requirements

### Requirement: 中间件白名单
现有 `server/middleware/auth.ts` 在 env 缺失时仅放行 `/api/s` / `/api/proxy` / `/api/latest`。

修改后：在 env 缺失时也放行 `/api/topics`，使未配置登录的环境仍可使用选题功能（前提是配置了 `LLM_API_KEY`）。

#### Scenario: 未配置登录但配置 LLM
- **WHEN** `JWT_SECRET` / `G_CLIENT_ID` / `G_CLIENT_SECRET` 缺失，但 `LLM_API_KEY` 已配置
- **THEN** `/api/topics/*` 请求被放行到 handler，handler 内自行校验 `LLM_API_KEY`

## REMOVED Requirements
无。
