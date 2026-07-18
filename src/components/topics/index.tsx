import { AnimatePresence, motion } from "framer-motion"
import { useState } from "react"
import type { SourceID, Topic } from "@shared/types"
import { SourceSelector } from "./source-selector"
import { TopicsTable } from "./topics-table"
import { TopicsHistory } from "./history"

const DEFAULT_SOURCES: SourceID[] = ["aihot", "hackernews", "solidot", "ithome", "github-trending-today", "producthunt"]

export function TopicsPage() {
  const [selectedSources, setSelectedSources] = useState<SourceID[]>(DEFAULT_SOURCES)
  const [currentTopics, setCurrentTopics] = useState<Topic[] | null>(null)
  const [currentBatchId, setCurrentBatchId] = useState<string | null>(null)
  const generate = useGenerateTopics()
  const toast = useToast()

  const handleGenerate = () => {
    generate.mutate(
      { sources: selectedSources, count: 15 },
      {
        onSuccess: (data) => {
          setCurrentTopics(data.topics)
          setCurrentBatchId(data.id)
          toast(`生成成功，共 ${data.topics.length} 条选题`, { type: "success" })
        },
        onError: (e: any) => {
          const statusCode = e?.statusCode ?? e?.data?.statusCode
          if (statusCode === 506) {
            toast("LLM 未配置，请在 .env.server 设置 LLM_API_KEY", { type: "error" })
          } else if (statusCode === 504) {
            toast("LLM 调用超时，请稍后重试", { type: "error" })
          } else if (statusCode === 502) {
            toast("LLM 响应解析失败，请重试", { type: "error" })
          } else {
            toast(`生成失败：${e?.message ?? "未知错误"}`, { type: "error" })
          }
        },
      },
    )
  }

  const handleSelectHistory = (topics: Topic[], id: string) => {
    setCurrentTopics(topics)
    setCurrentBatchId(id)
  }

  return (
    <div className={$([
      "max-w-7xl mx-auto px-4 py-6",
      "flex flex-col gap-6",
    ])}>
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className={$([
          "rounded-2xl p-6",
          "bg-primary/5 sprinkle-primary",
          "shadow shadow-primary/20",
        ])}
      >
        <h1 className={$([
          "text-3xl font-brand font-bold",
          "flex items-center gap-3",
        ])}>
          <span className="i-ph:sparkle-duotone text-4xl text-primary" />
          AI 新闻转化选题
        </h1>
        <p className="mt-2 text-sm op-70">
          挑选新闻源 · 调用 LLM · 套用爆款公式 · 生成 15 个有爆款潜质的选题
        </p>
      </motion.div>

      <SourceSelector
        selected={selectedSources}
        onChange={setSelectedSources}
        onGenerate={handleGenerate}
        isGenerating={generate.isPending}
      />

      <AnimatePresence mode="wait">
        {generate.isPending && (
          <motion.div
            key="loading"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="rounded-2xl p-8 bg-base bg-op-50 text-center"
          >
            <div className="i-ph:circle-dashed-duotone text-4xl text-primary animate-spin inline-block" />
            <p className="mt-3 text-sm op-70">LLM 正在分析新闻并生成选题，预计 30 秒...</p>
          </motion.div>
        )}
      </AnimatePresence>

      {currentTopics && currentTopics.length > 0 && !generate.isPending && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
        >
          <TopicsTable topics={currentTopics} batchId={currentBatchId} />
        </motion.div>
      )}

      <TopicsHistory onSelect={handleSelectHistory} currentBatchId={currentBatchId} />
    </div>
  )
}
