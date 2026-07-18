import { $fetch } from "ofetch"

interface ChatCompletionResponse {
  choices: Array<{
    message: { role: string; content: string }
    finish_reason: string
  }>
}

export function isLLMConfigured(): boolean {
  return !!process.env.LLM_API_KEY
}

export async function callLLM(systemPrompt: string, userPrompt: string): Promise<string> {
  const apiBase = process.env.LLM_API_BASE || "https://api.openai.com/v1"
  const apiKey = process.env.LLM_API_KEY
  const model = process.env.LLM_MODEL || "gpt-4o-mini"

  if (!apiKey) {
    throw new Error("LLM_API_KEY is not configured")
  }

  const url = `${apiBase.replace(/\/$/, "")}/chat/completions`
  logger.info(`calling LLM: ${model} at ${apiBase}`)

  const res: ChatCompletionResponse = await $fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${apiKey}`,
    },
    body: {
      model,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      temperature: 0.8,
      response_format: { type: "json_object" },
    },
    timeout: 60_000,
    retry: 0,
  })

  const content = res.choices?.[0]?.message?.content
  if (!content) {
    throw new Error("LLM returned empty content")
  }
  logger.success("LLM call succeeded")
  return content
}
