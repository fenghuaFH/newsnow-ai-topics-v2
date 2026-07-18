import type { Formula } from "@shared/types"

export const formulas: Formula[] = [
  {
    id: "contrast-shock",
    name: "反差冲击",
    description: "用强烈反差打破读者预期，制造认知冲击",
    template: "你以为X？其实是Y",
    audienceNeed: "认知刷新、好奇心",
  },
  {
    id: "number-shock",
    name: "数字震撼",
    description: "用具体数字制造量级冲击，让抽象概念变得可感",
    template: "X个Y，第N个让人震惊",
    audienceNeed: "信息密度、可量化认知",
  },
  {
    id: "future-here",
    name: "未来已来",
    description: "把新技术/新产品包装成时代拐点，营造身在历史的参与感",
    template: "X出现了，Y时代正式开始",
    audienceNeed: "时代参与感、FOMO焦虑",
  },
  {
    id: "controversy",
    name: "争议对立",
    description: "呈现两方观点对立，激发读者站队与表达欲",
    template: "X说A，B说C，到底谁对？",
    audienceNeed: "表达欲、立场认同",
  },
  {
    id: "emotion-resonance",
    name: "情绪共鸣",
    description: "用故事/场景触发读者情绪共鸣，强化记忆点",
    template: "X的故事，让Y人沉默了",
    audienceNeed: "情感共鸣、身份认同",
  },
  {
    id: "self-interest",
    name: "利益相关",
    description: "把远处的事翻译成读者身边的利益变化",
    template: "X发布，你的Y要变了",
    audienceNeed: "切身利益、风险规避",
  },
  {
    id: "authority",
    name: "权威背书",
    description: "借行业大佬/权威机构之口强化观点可信度",
    template: "X大佬说：Y",
    audienceNeed: "权威信任、决策依据",
  },
  {
    id: "reveal-truth",
    name: "揭秘真相",
    description: "以揭秘视角剥开表象，满足窥探欲",
    template: "X背后的真相",
    audienceNeed: "窥探欲、深度认知",
  },
  {
    id: "practical-guide",
    name: "实用指南",
    description: "把信息整理成可操作清单，提供即时可用价值",
    template: "X个Y技巧，第N个最实用",
    audienceNeed: "实用价值、效率提升",
  },
  {
    id: "trend-prediction",
    name: "趋势预测",
    description: "基于当前信号预测下一波趋势，塑造前瞻视角",
    template: "X是下一个Y",
    audienceNeed: "前瞻判断、布局先机",
  },
  {
    id: "crisis-warning",
    name: "危机预警",
    description: "把负面信号包装成预警，触发读者防备心理",
    template: "X来了，Y要小心",
    audienceNeed: "风险规避、安全需求",
  },
  {
    id: "comparison",
    name: "对比评测",
    description: "通过横向对比帮读者做选择，降低决策成本",
    template: "X vs Y，谁更适合你？",
    audienceNeed: "决策辅助、降低选择成本",
  },
]

export function getFormulaById(id: string): Formula | undefined {
  return formulas.find(f => f.id === id)
}

export function formatFormulasForPrompt(): string {
  return formulas.map((f, i) => `${i + 1}. [${f.id}] ${f.name}
   - 说明：${f.description}
   - 模板：${f.template}
   - 戳中需求：${f.audienceNeed}`).join("\n\n")
}
