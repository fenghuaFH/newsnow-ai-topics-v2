import type { SavedTopicRecordSummary } from "@shared/types"
import { getTopicsTable } from "#/database/topics"

export default defineEventHandler(async (): Promise<SavedTopicRecordSummary[]> => {
  try {
    const table = await getTopicsTable()
    if (!table) return []
    return await table.list()
  } catch (e: any) {
    logger.error(e)
    throw createError({
      statusCode: 500,
      message: e instanceof Error ? e.message : "Internal Server Error",
    })
  }
})
