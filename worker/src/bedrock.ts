import type { Env } from './env'

type ConverseResponse = { stopReason?: string; output: { message: { content: { text?: string }[] } }; usage?: unknown }

/** Calls Bedrock's Converse API with a Bedrock API key. Ergo rejects `temperature`, so only maxTokens is sent. */
export async function converse(env: Env, system: string, content: string, maxTokens: number): Promise<string> {
  // The model occasionally spends its whole budget on hidden reasoning and writes nothing. That is intermittent, so retry up to twice.
  for (let attempt = 1; ; attempt++) {
    const text = await converseOnce(env, system, content, maxTokens, attempt < 3)
    if (text !== null) return text
  }
}

/** Returns null when the model produced no text and a retry is allowed. */
async function converseOnce(env: Env, system: string, content: string, maxTokens: number, canRetry: boolean): Promise<string | null> {
  const url = `https://bedrock-runtime.${env.AWS_REGION}.amazonaws.com/model/${encodeURIComponent(env.BEDROCK_MODEL_ID)}/converse`
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${env.AWS_BEARER_TOKEN_BEDROCK}` },
    body: JSON.stringify({
      system: [{ text: system }],
      messages: [{ role: 'user', content: [{ text: content }] }],
      inferenceConfig: { maxTokens },
    }),
  })
  if (!response.ok) {
    console.warn('Bedrock request failed', response.status, (await response.text()).slice(0, 300))
    throw new Error(`Bedrock returned ${response.status}`)
  }
  const body = (await response.json()) as ConverseResponse
  const text = body.output.message.content
    .map((block) => block.text)
    .filter(Boolean)
    .join('\n')
    .trim()
  if (body.stopReason === 'max_tokens' && text) {
    // Keep what was written, cut at the last complete paragraph so the answer never ends mid-sentence.
    console.warn('Bedrock hit the token limit', JSON.stringify(body.usage))
    const cut = text.lastIndexOf('\n\n')
    return cut > text.length / 2 ? text.slice(0, cut).trim() : text
  }
  if (!text && canRetry) {
    console.warn('Bedrock returned no text, retrying', body.stopReason, JSON.stringify(body.usage))
    return null
  }
  if (body.stopReason !== 'end_turn') {
    console.warn('Bedrock stopped early', body.stopReason, JSON.stringify(body.usage))
    throw new Error('Model did not finish producing an answer')
  }
  return text
}
