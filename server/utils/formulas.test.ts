import { describe, expect, it } from "vitest"

describe("formulas", () => {
  it("应该至少有 12 条公式", () => {
    expect(formulas.length).toBeGreaterThanOrEqual(12)
  })

  it("每条公式字段完整", () => {
    for (const f of formulas) {
      expect(f.id).toBeTruthy()
      expect(typeof f.id).toBe("string")
      expect(f.name).toBeTruthy()
      expect(typeof f.name).toBe("string")
      expect(f.description).toBeTruthy()
      expect(typeof f.description).toBe("string")
      expect(f.template).toBeTruthy()
      expect(typeof f.template).toBe("string")
      expect(f.audienceNeed).toBeTruthy()
      expect(typeof f.audienceNeed).toBe("string")
    }
  })

  it("id 唯一", () => {
    const ids = formulas.map(f => f.id)
    const unique = new Set(ids)
    expect(unique.size).toBe(ids.length)
  })

  it("包含必要的核心公式", () => {
    const ids = formulas.map(f => f.id)
    const expected = ["contrast-shock", "number-shock", "future-here", "controversy", "emotion-resonance", "self-interest", "authority", "reveal-truth", "practical-guide", "trend-prediction", "crisis-warning", "comparison"]
    for (const id of expected) {
      expect(ids).toContain(id)
    }
  })

  it("getFormulaById 能找到已存在的公式", () => {
    const f = getFormulaById("contrast-shock")
    expect(f).toBeDefined()
    expect(f?.name).toBe("反差冲击")
  })

  it("getFormulaById 对不存在的 id 返回 undefined", () => {
    expect(getFormulaById("non-existent")).toBeUndefined()
  })

  it("formatFormulasForPrompt 返回包含所有公式名和 id 的字符串", () => {
    const text = formatFormulasForPrompt()
    expect(typeof text).toBe("string")
    expect(text.length).toBeGreaterThan(0)
    for (const f of formulas) {
      expect(text).toContain(f.id)
      expect(text).toContain(f.name)
      expect(text).toContain(f.description)
      expect(text).toContain(f.template)
      expect(text).toContain(f.audienceNeed)
    }
  })
})
