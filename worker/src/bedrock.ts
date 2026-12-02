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

export type StreamEvent = { type: 'text'; text: string } | { type: 'stop'; reason: string; usage?: unknown }

/** Reads one header block of an AWS event-stream frame. Only string values (type 7) matter here. */
function frameHeaders(bytes: Uint8Array): Record<string, string> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const decoder = new TextDecoder()
  const headers: Record<string, string> = {}
  let at = 0
  while (at < bytes.length) {
    const nameLength = bytes[at++]
    const name = decoder.decode(bytes.subarray(at, at + nameLength))
    at += nameLength
    const kind = bytes[at++]
    if (kind === 7) {
      const length = view.getUint16(at)
      headers[name] = decoder.decode(bytes.subarray(at + 2, at + 2 + length))
      at += 2 + length
    } else if (kind === 6) at += 2 + view.getUint16(at)
    else at += { 0: 0, 1: 0, 2: 1, 3: 2, 4: 4, 5: 8, 8: 8, 9: 16 }[kind as 0] ?? 0
  }
  return headers
}

/** Streams a Converse response from Bedrock. Hidden reasoning is skipped, only written text is yielded. */
export async function* converseStream(env: Env, system: string, content: string, maxTokens: number): AsyncGenerator<StreamEvent> {
  const url = `https://bedrock-runtime.${env.AWS_REGION}.amazonaws.com/model/${encodeURIComponent(env.BEDROCK_MODEL_ID)}/converse-stream`
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${env.AWS_BEARER_TOKEN_BEDROCK}` },
    body: JSON.stringify({
      system: [{ text: system }],
      messages: [{ role: 'user', content: [{ text: content }] }],
      inferenceConfig: { maxTokens },
    }),
  })
  if (!response.ok || !response.body) {
    console.warn('Bedrock stream failed', response.status, (await response.text()).slice(0, 300))
    throw new Error(`Bedrock returned ${response.status}`)
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = new Uint8Array(0)
  for (;;) {
    const { value, done } = await reader.read()
    if (value) {
      const joined = new Uint8Array(buffer.length + value.length)
      joined.set(buffer)
      joined.set(value, buffer.length)
      buffer = joined
    }
    while (buffer.length >= 12) {
      const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength)
      const total = view.getUint32(0)
      if (buffer.length < total) break
      const headersLength = view.getUint32(4)
      const headers = frameHeaders(buffer.subarray(12, 12 + headersLength))
      const payload = buffer.subarray(12 + headersLength, total - 4)
      buffer = buffer.slice(total)
      const json = payload.length ? (JSON.parse(decoder.decode(payload)) as Record<string, any>) : {}
      if (headers[':message-type'] !== 'event') {
        console.warn('Bedrock stream error', headers[':exception-type'], json.message)
        throw new Error('Bedrock stream failed')
      }
      const kind = headers[':event-type']
      if (kind === 'contentBlockDelta' && typeof json.delta?.text === 'string') yield { type: 'text', text: json.delta.text }
      else if (kind === 'messageStop') yield { type: 'stop', reason: String(json.stopReason) }
    }
    if (done) return
  }
}
