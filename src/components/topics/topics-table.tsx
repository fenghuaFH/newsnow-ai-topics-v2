import { motion } from "framer-motion"
import type { Topic } from "@shared/types"

interface Props {
  topics: Topic[]
  batchId: string | null
}

export function TopicsTable({ topics, batchId }: Props) {
  return (
    <div className={$([
      "rounded-2xl overflow-hidden",
      "bg-base bg-op-70",
      "shadow shadow-primary/10",
    ])}>
      <div className={$([
        "px-5 py-3 flex items-center justify-between",
        "bg-primary/10 sprinkle-primary",
        "border-b border-primary/20",
      ])}>
        <div className="flex items-center gap-2">
          <span className="i-ph:lightning-duotone text-xl text-primary" />
          <span className="font-bold text-lg">选题结果</span>
          <span className="text-sm op-60">共 {topics.length} 条</span>
        </div>
        {batchId && (
          <button
            type="button"
            className="text-xs op-50 hover:op-100 cursor-pointer font-mono"
            onClick={() => navigator.clipboard?.writeText(JSON.stringify(topics, null, 2))}
            title="复制 JSON 到剪贴板"
          >
            <span className="i-ph:copy-duotone mr-1" />
            复制
          </button>
        )}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left op-60 border-b border-neutral-400/20">
              <th className="px-3 py-2 w-10">#</th>
              <th className="px-3 py-2 min-w-200px">选题</th>
              <th className="px-3 py-2 min-w-180px">钩子</th>
              <th className="px-3 py-2 w-32">公式</th>
              <th className="px-3 py-2 w-40">戳中需求</th>
              <th className="px-3 py-2 min-w-160px">来源新闻</th>
            </tr>
          </thead>
          <tbody>
            {topics.map((topic, i) => (
              <motion.tr
                key={topic.id ?? i}
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: Math.min(i * 0.03, 0.6) }}
                className="border-b border-neutral-400/10 hover:bg-primary/5 transition-colors"
              >
                <td className="px-3 py-3 text-center op-50 font-mono">{i + 1}</td>
                <td className="px-3 py-3 font-medium">{topic.title}</td>
                <td className="px-3 py-3 color-primary op-90">{topic.hook}</td>
                <td className="px-3 py-3">
                  <span className="inline-block px-2 py-0.5 rounded text-xs bg-primary/10 color-primary">
                    {topic.formula}
                  </span>
                </td>
                <td className="px-3 py-3 text-xs op-70">{topic.audienceNeed}</td>
                <td className="px-3 py-3">
                  <div className="flex flex-col gap-1">
                    {topic.sourceNews?.map((news, j) => (
                      <a
                        key={j}
                        href={news.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs op-60 hover:op-100 hover:underline truncate max-w-300px"
                        title={news.title}
                      >
                        <span className="i-ph:arrow-square-out-duotone mr-1" />
                        {news.title}
                      </a>
                    ))}
                    {(!topic.sourceNews || topic.sourceNews.length === 0) && (
                      <span className="text-xs op-40">—</span>
                    )}
                  </div>
                </td>
              </motion.tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
