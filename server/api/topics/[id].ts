import type { SavedTopicRecord } from "@shared/types"
import { getTopicsTable } from "#/database/topics"

export default defineEventHandler(async (event) => {
  try {
    const id = getRouterParam(event, "id") as string
    if (!id) {
      throw createError({ statusCode: 400, message: "Missing id parameter" })
    }

    const table = await getTopicsTable()
    if (!table) {
      throw createError({ statusCode: 503, message: "Topics database unavailable" })
    }

    const method = getMethod(event)

    if (method === "DELETE") {
      const existing = await table.get(id)
      if (!existing) {
        throw createError({ statusCode: 404, message: `Topic batch ${id} not found` })
      }
      await table.delete(id)
      return { success: true }
    }

    // GET
    const record = await table.get(id)
    if (!record) {
      throw createError({ statusCode: 404, message: `Topic batch ${id} not found` })
    }
    return record as SavedTopicRecord
  } catch (e: any) {
    if (e?.statusCode) throw e
    logger.error(e)
    throw createError({
      statusCode: 500,
      message: e instanceof Error ? e.message : "Internal Server Error",
    })
  }
})
