import type { NewsItem, SourceID, Topic, TopicGenerationRequest, TopicGenerationResponse } from "@shared/types"
import { getters } from "#/getters"
import { getTopicsTable } from "#/database/topics"

function getDefaultTechSources(): SourceID[] {
  const techSources: SourceID[] = []
  for (const [id, source] of Object.entries(sources) as [SourceID, any][]) {
    if (source.column === "tech" && !source.redirect && getters[id]) {
      techSources.push(id)
    }
  }
  return techSources
}

export default defineEventHandler(async (event): Promise<TopicGenerationResponse> => {
  try {
    const body = await readBody<TopicGenerationRequest>(event)
    const count = Math.min(Math.max(body?.count ?? 15, 1), 30)

    let selectedSources: SourceID[]
    if (Array.isArray(body?.sources) && body.sources.length > 0) {
      const valid = body.sources.filter(id => sources[id] && getters[id as SourceID])
      selectedSources = valid.length > 0 ? valid as SourceID[] : getDefaultTechSources()
    } else {
      selectedSources = getDefaultTechSources()
    }

    if (selectedSources.length === 0) {
      throw createError({ statusCode: 400, message: "No valid sources available" })
    }

    if (!isLLMConfigured()) {
      throw createError({ statusCode: 506, message: "LLM not configured, please set LLM_API_KEY in .env.server" })
    }

    logger.info(`generating topics from ${selectedSources.length} sources, count=${count}`)

    // 并发拉取新闻
    const results = await Promise.allSettled(
      selectedSources.map(async (id) => {
        const items = await getters[id]()
        return { sourceId: id, items: items.slice(0, 15) }
      }),
    )

    const mergedNews: Array<NewsItem & { sourceId: string }> = []
    for (const r of results) {
      if (r.status === "fulfilled") {
        for (const item of r.value.items) {
          mergedNews.push({ ...item, sourceId: r.value.sourceId })
        }
      } else {
        logger.warn(`source fetch failed: ${r.reason?.message ?? r.reason}`)
      }
    }

    if (mergedNews.length === 0) {
      throw createError({ statusCode: 502, message: "All sources failed to fetch news" })
    }

    // 截断到 50 条以控制 prompt 长度
    const cappedNews = mergedNews.slice(0, 50)

    const systemPrompt = buildSystemPrompt()
    const userPrompt = buildUserPrompt(cappedNews, count)

    let content: string
    try {
      content = await callLLM(systemPrompt, userPrompt)
    } catch (e: any) {
      logger.error("LLM call failed: ", e)
      throw createError({ statusCode: 504, message: `LLM call failed: ${e?.message ?? "unknown"}` })
    }

    let topics: Topic[]
    try {
      topics = parseTopicsResponse(content)
    } catch (e: any) {
      logger.error("LLM response parse failed: ", e)
      throw createError({ statusCode: 502, message: `LLM response parse failed: ${e?.message ?? "unknown"}` })
    }

    const id = randomUUID()
    const createdAt = Date.now()

    const table = await getTopicsTable()
    if (table) {
      try {
        await table.insert({ id, createdAt, sources: selectedSources, topics })
      } catch (e) {
        logger.error("failed to save topics batch: ", e)
      }
    } else {
      logger.warn("topics table unavailable, skipping persistence")
    }

    logger.success(`generated ${topics.length} topics, batch ${id}`)

    return {
      id,
      topics,
      formulasUsed: formulas.map(f => f.id),
      generatedAt: createdAt,
      sources: selectedSources,
    }
  } catch (e: any) {
    if (e?.statusCode) throw e
    logger.error(e)
    throw createError({
      statusCode: 500,
      message: e instanceof Error ? e.message : "Internal Server Error",
    })
  }
})
