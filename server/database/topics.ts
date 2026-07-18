import process from "node:process"
import type { SavedTopicRecord, SavedTopicRecordSummary, SourceID, Topic } from "@shared/types"
import type { Database } from "db0"

interface TopicRow {
  id: string
  created: number
  sources: string
  data: string
}

export class TopicsTable {
  private db
  constructor(db: Database) {
    this.db = db
  }

  async init() {
    await this.db.prepare(`
      CREATE TABLE IF NOT EXISTS topics (
        id TEXT PRIMARY KEY,
        created INTEGER,
        sources TEXT,
        data TEXT
      );
    `).run()
    logger.success(`init topics table`)
  }

  async insert(record: SavedTopicRecord): Promise<void> {
    await this.db.prepare(
      `INSERT INTO topics (id, created, sources, data) VALUES (?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET created = EXCLUDED.created, sources = EXCLUDED.sources, data = EXCLUDED.data`,
    ).run(record.id, record.createdAt, JSON.stringify(record.sources), JSON.stringify(record.topics))
    logger.success(`insert topics batch ${record.id}`)
  }

  async list(): Promise<SavedTopicRecordSummary[]> {
    const res = await this.db.prepare(`SELECT id, created, sources, data FROM topics ORDER BY created DESC`).all() as any
    const rows = (res.results ?? res) as TopicRow[]
    if (!rows?.length) return []
    return rows.map(row => ({
      id: row.id,
      createdAt: row.created,
      sources: JSON.parse(row.sources) as SourceID[],
      topicCount: (JSON.parse(row.data) as Topic[]).length,
    }))
  }

  async get(id: string): Promise<SavedTopicRecord | undefined> {
    const row = (await this.db.prepare(`SELECT id, created, sources, data FROM topics WHERE id = ?`).get(id)) as TopicRow | undefined
    if (!row) return undefined
    logger.success(`get topics batch ${id}`)
    return {
      id: row.id,
      createdAt: row.created,
      sources: JSON.parse(row.sources) as SourceID[],
      topics: JSON.parse(row.data) as Topic[],
    }
  }

  async delete(id: string): Promise<boolean> {
    const state = await this.db.prepare(`DELETE FROM topics WHERE id = ?`).run(id)
    const success = (state as any)?.success ?? true
    if (success) logger.success(`delete topics batch ${id}`)
    return success
  }
}

export async function getTopicsTable() {
  try {
    const db = useDatabase()
    if (process.env.ENABLE_CACHE === "false") return
    const table = new TopicsTable(db)
    if (process.env.INIT_TABLE !== "false") await table.init()
    return table
  } catch (e) {
    logger.error("failed to init topics database ", e)
  }
}
