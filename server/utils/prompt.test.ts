import { describe, expect, it } from "vitest"
import type { NewsItem } from "@shared/types"

describe("buildSystemPrompt", () => {
  it("返回非空字符串", () => {
    const prompt = buildSystemPrompt()
    expect(typeof prompt).toBe("string")
    expect(prompt.length).toBeGreaterThan(0)
  })

  it("包含角色设定", () => {
    const prompt = buildSystemPrompt()
    expect(prompt).toContain("选题策划师")
  })

  it("包含 JSON 输出约束", () => {
    const prompt = buildSystemPrompt()
    expect(prompt.toLowerCase()).toContain("json")
  })

  it("包含必要字段约束", () => {
    const prompt = buildSystemPrompt()
    expect(prompt).toContain("title")
    expect(prompt).toContain("hook")
    expect(prompt).toContain("formula")
    expect(prompt).toContain("audienceNeed")
    expect(prompt).toContain("sourceNews")
  })
})

describe("buildUserPrompt", () => {
  const mockNews: Array<NewsItem & { sourceId: string }> = [
    { id: "n1", title: "OpenAI 发布 GPT-5", url: "https://example.com/1", sourceId: "aihot" },
    { id: "n2", title: "Anthropic 推出 Claude 4", url: "https://example.com/2", sourceId: "hackernews" },
  ]

  it("包含新闻数量", () => {
    const prompt = buildUserPrompt(mockNews, 15)
    expect(prompt).toContain("2")
  })

  it("包含每条新闻的 title 和 url", () => {
    const prompt = buildUserPrompt(mockNews, 15)
    expect(prompt).toContain("OpenAI 发布 GPT-5")
    expect(prompt).toContain("https://example.com/1")
    expect(prompt).toContain("Anthropic 推出 Claude 4")
    expect(prompt).toContain("https://example.com/2")
  })

  it("包含 sourceId", () => {
    const prompt = buildUserPrompt(mockNews, 15)
    expect(prompt).toContain("aihot")
    expect(prompt).toContain("hackernews")
  })

  it("包含生成数量", () => {
    const prompt = buildUserPrompt(mockNews, 10)
    expect(prompt).toContain("10")
  })

  it("包含爆款公式库引用", () => {
    const prompt = buildUserPrompt(mockNews, 15)
    expect(prompt).toContain("爆款公式")
    expect(prompt).toContain("contrast-shock")
  })
})
