import { motion, AnimatePresence } from "framer-motion"
import { useTopicsHistory, useDeleteTopic } from "~/hooks/useTopics"
import type { Topic } from "@shared/types"

interface Props {
  onSelect: (topics: Topic[], id: string) => void
  currentBatchId: string | null
}

export function TopicsHistory({ onSelect, currentBatchId }: Props) {
  const history = useTopicsHistory()
  const deleteMutation = useDeleteTopic()
  const toast = useToast()

  const handleDelete = (e: React.MouseEvent, id: string) => {
    e.stopPropagation()
    deleteMutation.mutate(id, {
      onSuccess: () => toast("已删除", { type: "success" }),
      onError: () => toast("删除失败", { type: "error" }),
    })
  }

  const handleClick = (id: string) => {
    handleSelectItem(id, onSelect)
  }

  return (
    <div className={$([
      "rounded-2xl p-5",
      "bg-base bg-op-50",
    ])}>
      <div className="flex items-center gap-2 mb-3">
        <span className="i-ph:clock-counter-clockwise-duotone text-xl text-primary" />
        <span className="font-bold text-lg">历史批次</span>
        <span className="text-sm op-60">{history.data?.length ?? 0} 条</span>
      </div>
      {history.isLoading && (
        <div className="text-sm op-50 text-center py-4">加载中...</div>
      )}
      {!history.isLoading && (history.data?.length ?? 0) === 0 && (
        <div className="text-sm op-50 text-center py-4">暂无历史记录，点击“生成 15 个选题”开始</div>
      )}
      <AnimatePresence mode="popLayout">
        {history.data?.map(item => {
          const isActive = item.id === currentBatchId
          return (
            <motion.div
              key={item.id}
              layout
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, x: -20 }}
              whileHover={{ scale: 1.01 }}
              onClick={() => handleClick(item.id)}
              className={$([
                "rounded-xl p-3 mb-2 cursor-pointer transition-all",
                "flex items-center justify-between gap-3",
                "border",
                isActive
                  ? "bg-primary/10 border-primary/30"
                  : "bg-transparent border-neutral-400/20 hover:bg-primary/5",
              ])}
            >
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium truncate">
                  {new Date(item.createdAt).toLocaleString("zh-CN")}
                </div>
                <div className="text-xs op-60 mt-0.5">
                  {item.sources.length} 个源 · {item.topicCount} 条选题
                </div>
              </div>
              <button
                type="button"
                onClick={(e) => handleDelete(e, item.id)}
                className="i-ph:trash-duotone btn text-base"
                title="删除"
              />
            </motion.div>
          )
        })}
      </AnimatePresence>
    </div>
  )
}

function handleSelectItem(id: string, onSelect: (topics: Topic[], id: string) => void) {
  myFetch<{ topics: Topic[] }>(`/topics/${id}`)
    .then(data => {
      if (data?.topics) onSelect(data.topics, id)
    })
    .catch(() => {})
}
