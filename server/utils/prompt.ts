import type { NewsItem, Topic, TopicSourceNews } from "@shared/types"
import { formatFormulasForPrompt } from "./formulas"

export function buildSystemPrompt(): string {
  return `你是一个前沿科技 + AI 自媒体账号的资深选题策划师。你的任务是基于输入的新闻列表，运用指定的"爆款公式"，生成有爆款潜质的新选题。

输出要求：
1. 必须输出合法 JSON，结构为 {"topics": [...]}
2. 每个选题包含字段：title（选题标题，15-30字）、hook（一句话钩子，10-25字，要有冲击力）、formula（必须从给定公式 id 中选一个）、audienceNeed（该选题戳中的受众需求，10-20字）、sourceNews（来源新闻数组，每项含 id/title/url/sourceId）
3. 选题必须基于输入的新闻事实，不得凭空捏造
4. 选题要融合 1-3 条相关新闻，形成有信息增量的新视角
5. 同一批次内公式尽量多样化，避免重复
6. 标题要适合微信公众号/小红书/即刻等平台传播，避免标题党但要有钩子
7. sourceNews 中的 id/title/url/sourceId 必须严格来自输入的新闻列表`
}

export function buildUserPrompt(newsItems: Array<NewsItem & { sourceId: string }>, count: number): string {
  const newsText = newsItems.map((item, i) => {
    const src = item.sourceId
    return `[${i + 1}] sourceId: ${src} | id: ${item.id} | title: ${item.title} | url: ${item.url}`
  }).join("\n")

  return `请基于以下 ${newsItems.length} 条新闻，运用下方爆款公式，生成 ${count} 个有爆款潜质的新选题。

【爆款公式库】
${formatFormulasForPrompt()}

【新闻列表】
${newsText}

【输出要求】
- 严格输出 JSON：{"topics": [{"title": "...", "hook": "...", "formula": "公式id", "audienceNeed": "...", "sourceNews": [{"id": "...", "title": "...", "url": "...", "sourceId": "..."}]}]}
- 共 ${count} 条选题
- 公式 id 必须从上面 12 个中选，尽量多样化
- sourceNews 必须从上面新闻列表中选 1-3 条，字段值严格对应`
}

export function parseTopicsResponse(content: string): Topic[] {
  let text = content.trim()

  // 尝试抽取 ```json``` 代码块
  const codeBlockMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/)
  if (codeBlockMatch) {
    text = codeBlockMatch[1].trim()
  }

  let parsed: any
  try {
    parsed = JSON.parse(text)
  } catch {
    // 尝试抽取第一个 {...} 片段
    const objMatch = text.match(/\{[\s\S]*\}/)
    if (objMatch) {
      try {
        parsed = JSON.parse(objMatch[0])
      } catch {
        throw new Error("LLM response is not valid JSON")
      }
    } else {
      throw new Error("LLM response is not valid JSON")
    }
  }

  const topicsRaw: any[] = parsed?.topics ?? (Array.isArray(parsed) ? parsed : [])
  if (!Array.isArray(topicsRaw) || topicsRaw.length === 0) {
    throw new Error("LLM response has no topics array")
  }

  return topicsRaw.map((raw, i): Topic => ({
    id: String(raw.id ?? `topic-${i + 1}-${Date.now()}`),
    title: String(raw.title ?? "").slice(0, 100),
    hook: String(raw.hook ?? "").slice(0, 100),
    formula: String(raw.formula ?? "unknown"),
    audienceNeed: String(raw.audienceNeed ?? "").slice(0, 100),
    sourceNews: Array.isArray(raw.sourceNews)
      ? raw.sourceNews.map((s: any, j: number): TopicSourceNews => ({
          id: s.id ?? `src-${j}`,
          title: String(s.title ?? ""),
          url: String(s.url ?? ""),
          sourceId: String(s.sourceId ?? ""),
        }))
      : [],
  }))
}
