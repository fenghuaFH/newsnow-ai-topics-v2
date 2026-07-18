import { motion } from "framer-motion"
import type { SourceID } from "@shared/types"

interface Props {
  selected: SourceID[]
  onChange: (sources: SourceID[]) => void
  onGenerate: () => void
  isGenerating: boolean
}

export function SourceSelector({ selected, onChange, onGenerate, isGenerating }: Props) {
  const techSources: SourceID[] = metadata.tech.sources.filter(
    id => !sources[id]?.redirect
  ) as SourceID[]

  const toggle = (id: SourceID) => {
    if (selected.includes(id)) {
      onChange(selected.filter(s => s !== id))
    } else {
      onChange([...selected, id])
    }
  }

  return (
    <div className={$([
      "rounded-2xl p-4",
      "bg-base bg-op-70",
      "flex flex-col gap-3 md:(flex-row items-center justify-between)",
    ])}>
      <div className="flex flex-wrap gap-2">
        {techSources.map(id => {
          const isOn = selected.includes(id)
          const color = sources[id]?.color ?? "primary"
          return (
            <motion.button
              key={id}
              type="button"
              whileTap={{ scale: 0.95 }}
              onClick={() => toggle(id)}
              className={$([
                "px-3 py-1.5 rounded-full text-sm cursor-pointer transition-all",
                "flex items-center gap-1.5 border",
                isOn
                  ? `bg-${color}-500 color-white border-${color}-500 shadow shadow-${color}/30`
                  : "bg-transparent op-60 hover:op-100 border-neutral-400/30",
              ])}
            >
              <span className={$([
                "w-2 h-2 rounded-full",
                isOn ? "bg-white" : `bg-${color}-500`,
              ])} />
              {sources[id]?.name ?? id}
            </motion.button>
          )
        })}
      </div>
      <motion.button
        type="button"
        whileHover={{ scale: 1.03 }}
        whileTap={{ scale: 0.97 }}
        disabled={isGenerating || selected.length === 0}
        onClick={onGenerate}
        className={$([
          "px-6 py-2.5 rounded-xl font-bold cursor-pointer transition-all",
          "flex items-center gap-2 whitespace-nowrap",
          isGenerating || selected.length === 0
            ? "bg-neutral-400/30 op-50 cursor-not-allowed"
            : "bg-primary color-white shadow shadow-primary/40 hover:shadow-primary/60",
        ])}
      >
        <span className={$("i-ph:sparkle-duotone text-lg", isGenerating && "animate-spin i-ph:circle-dashed-duotone")} />
        {isGenerating ? "生成中..." : "生成 15 个选题"}
      </motion.button>
    </div>
  )
}
