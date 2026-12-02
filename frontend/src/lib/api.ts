export type Policy = { id: string; filename: string; chunks: number; created_at?: string }
export type Citation = {
  number: number
  document_id: string
  filename: string
  page: number | null
  excerpt: string
  /** "attachment" when the passage came from a file the user attached to the question. */
  source?: 'knowledge_base' | 'attachment'
}
/** `general` marks a conversational reply (a greeting, say) that is not drawn from any document. */
export type ChatAnswer = { answer: string; citations: Citation[]; general?: boolean }

const apiBase = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '')

export const ACCEPTED_EXTENSIONS = ['.pdf', '.docx', '.txt', '.md']
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024

export function isAbortError(error: unknown) {
  return error instanceof DOMException && error.name === 'AbortError'
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${apiBase}${path}`, init)
  } catch (error) {
    if (isAbortError(error)) throw error
    throw new Error('Could not reach the policy service. Check that the backend is running.', { cause: error })
  }
  const body: unknown = await response.json().catch(() => ({}))
  if (!response.ok) {
    const detail = typeof body === 'object' && body !== null && 'detail' in body ? body.detail : null
    throw new Error(typeof detail === 'string' ? detail : 'The request failed. Please try again.')
  }
  return body as T
}

function failure(body: unknown): Error {
  const detail = typeof body === 'object' && body !== null && 'detail' in body ? body.detail : null
  return new Error(typeof detail === 'string' ? detail : 'The request failed. Please try again.')
}

export const api = {
  health: (signal?: AbortSignal) => request<{ status: string }>('/health', { signal }),
  documents: (signal?: AbortSignal) => request<Policy[]>('/documents', { signal }),
  /** The optional file is read for this question only. The backend does not store it. */
  ask(question: string, file: File | null, signal?: AbortSignal) {
    const data = new FormData()
    data.append('question', question)
    if (file) data.append('file', file)
    return request<ChatAnswer>('/chat', { method: 'POST', body: data, signal })
  },
  /**
   * Like `ask`, but reads the answer as it is written. `onText` receives the text so far.
   * Replies that need no model call arrive as plain JSON and skip streaming.
   */
  async askStream(question: string, file: File | null, signal: AbortSignal, onText: (text: string) => void): Promise<ChatAnswer> {
    const data = new FormData()
    data.append('question', question)
    if (file) data.append('file', file)
    let response: Response
    try {
      response = await fetch(`${apiBase}/chat`, { method: 'POST', body: data, signal, headers: { accept: 'text/event-stream' } })
    } catch (error) {
      if (isAbortError(error)) throw error
      throw new Error('Could not reach the policy service. Check that the backend is running.', { cause: error })
    }
    if (!response.ok || !response.headers.get('content-type')?.includes('text/event-stream') || !response.body) {
      const body: unknown = await response.json().catch(() => ({}))
      if (!response.ok) throw failure(body)
      return body as ChatAnswer
    }
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let text = ''
    for (;;) {
      const { value, done } = await reader.read()
      buffer += decoder.decode(value, { stream: !done })
      let end: number
      while ((end = buffer.indexOf('\n\n')) >= 0) {
        const line = buffer.slice(0, end).trim()
        buffer = buffer.slice(end + 2)
        if (!line.startsWith('data:')) continue
        const message = JSON.parse(line.slice(5)) as { type: string; text?: string; detail?: string } & Partial<ChatAnswer>
        if (message.type === 'delta') {
          text += message.text ?? ''
          onText(text)
        } else if (message.type === 'done') {
          return { answer: message.answer ?? text, citations: message.citations ?? [], general: message.general }
        } else if (message.type === 'error') {
          throw failure(message)
        }
      }
      if (done) throw new Error('The answer was interrupted. Please try again.')
    }
  },
}

/** Mirrors the backend limits so users get instant feedback. The backend still validates. */
export function validateFile(file: File): string | null {
  const name = file.name.toLowerCase()
  if (!ACCEPTED_EXTENSIONS.some((ext) => name.endsWith(ext))) return `${file.name}: attach a PDF, DOCX, TXT or Markdown file.`
  if (file.size === 0 || file.size > MAX_UPLOAD_BYTES) return `${file.name}: files must be between 1 byte and 10 MB.`
  return null
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function errorMessage(error: unknown, fallback = 'Something went wrong. Please try again.') {
  return error instanceof Error && error.message ? error.message : fallback
}
