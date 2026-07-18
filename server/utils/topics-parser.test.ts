import { describe, expect, it } from "vitest"

describe("parseTopicsResponse", () => {
  it("解析标准 JSON", () => {
    const content = JSON.stringify({
      topics: [
        {
          id: "t1",
          title: "GPT-5 来了",
          hook: "AI 又进化了",
          formula: "future-here",
          audienceNeed: "时代参与感",
          sourceNews: [
            { id: "n1", title: "news 1", url: "https://example.com/1", sourceId: "aihot" },
          ],
        },
      ],
    })
    const topics = parseTopicsResponse(content)
    expect(topics).toHaveLength(1)
    expect(topics[0].title).toBe("GPT-5 来了")
    expect(topics[0].hook).toBe("AI 又进化了")
    expect(topics[0].formula).toBe("future-here")
    expect(topics[0].sourceNews).toHaveLength(1)
    expect(topics[0].sourceNews[0].url).toBe("https://example.com/1")
  })

  it("解析 ```json``` 代码块", () => {
    const content = `好的，以下是结果：
\`\`\`json
{"topics": [{"title": "测试", "hook": "钩子", "formula": "contrast-shock", "audienceNeed": "好奇", "sourceNews": []}]}
\`\`\`
希望你喜欢`
    const topics = parseTopicsResponse(content)
    expect(topics).toHaveLength(1)
    expect(topics[0].title).toBe("测试")
    expect(topics[0].formula).toBe("contrast-shock")
  })

  it("解析裸 JSON 代码块（无语言标识）", () => {
    const content = `\`\`\`
{"topics": [{"title": "裸", "hook": "h", "formula": "f", "audienceNeed": "n", "sourceNews": []}]}
\`\`\``
    const topics = parseTopicsResponse(content)
    expect(topics).toHaveLength(1)
    expect(topics[0].title).toBe("裸")
  })

  it("字段缺失时补默认值", () => {
    const content = JSON.stringify({
      topics: [
        { title: "只有标题" },
        { hook: "只有钩子" },
      ],
    })
    const topics = parseTopicsResponse(content)
    expect(topics).toHaveLength(2)
    expect(topics[0].title).toBe("只有标题")
    expect(topics[0].hook).toBe("")
    expect(topics[0].formula).toBe("unknown")
    expect(topics[0].sourceNews).toEqual([])
    expect(topics[1].title).toBe("")
    expect(topics[1].hook).toBe("只有钩子")
  })

  it("直接是数组（无 topics 包装）", () => {
    const content = JSON.stringify([
      { title: "数组项 1", hook: "h1", formula: "f1", audienceNeed: "n1", sourceNews: [] },
    ])
    const topics = parseTopicsResponse(content)
    expect(topics).toHaveLength(1)
    expect(topics[0].title).toBe("数组项 1")
  })

  it("完全无效的 JSON 抛错", () => {
    const content = "这不是 JSON，也没有任何 JSON 结构在里面"
    expect(() => parseTopicsResponse(content)).toThrow()
  })

  it("空 topics 数组抛错", () => {
    const content = JSON.stringify({ topics: [] })
    expect(() => parseTopicsResponse(content)).toThrow()
  })

  it("长字段被裁剪到 100 字符", () => {
    const longTitle = "a".repeat(200)
    const content = JSON.stringify({
      topics: [{ title: longTitle, hook: "h", formula: "f", audienceNeed: "n", sourceNews: [] }],
    })
    const topics = parseTopicsResponse(content)
    expect(topics[0].title.length).toBeLessThanOrEqual(100)
  })

  it("sourceNews 字段缺失时返回空数组", () => {
    const content = JSON.stringify({
      topics: [{ title: "t", hook: "h", formula: "f", audienceNeed: "n" }],
    })
    const topics = parseTopicsResponse(content)
    expect(topics[0].sourceNews).toEqual([])
  })

  it("包含 JSON 片段嵌入文本时也能抽取", () => {
    const content = `下面是结果：{"topics": [{"title": "抽取", "hook": "h", "formula": "f", "audienceNeed": "n", "sourceNews": []}]} 以上。`
    const topics = parseTopicsResponse(content)
    expect(topics).toHaveLength(1)
    expect(topics[0].title).toBe("抽取")
  })
})
