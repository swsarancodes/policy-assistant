import { requireUser } from './auth'
import { MAX_UPLOAD_BYTES } from './documents'
import { DocumentError, type Env } from './env'
import * as service from './service'

function cors(request: Request, env: Env): Record<string, string> {
  const origin = request.headers.get('origin')
  const allowed = env.ALLOWED_ORIGINS.split(',').map((o) => o.trim())
  return origin && allowed.includes(origin)
    ? { 'access-control-allow-origin': origin, 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-max-age': '86400', 'access-control-expose-headers': 'server-timing', vary: 'origin' }
    : { vary: 'origin' }
}

const error = (status: number, detail: string) => Response.json({ detail }, { status })

async function route(request: Request, env: Env): Promise<Response> {
  const { pathname } = new URL(request.url)
  if (pathname === '/health' && request.method === 'GET') return Response.json({ status: 'ok' })

  const denied = await requireUser(request, env)
  if (denied) return denied

  try {
    if (pathname === '/documents' && request.method === 'GET') {
      // Read-only. Administrators add documents with backend/scripts/ingest.py.
      return Response.json(await service.documents(env))
    }
    if (pathname === '/chat' && request.method === 'POST') {
      const form = await request.formData()
      const question = String(form.get('question') ?? '').trim()
      if (!question) return error(400, 'Enter a question.')
      if (question.length > 4000) return error(400, 'Question is too long.')
      const file = form.get('file') as unknown
      let attachment: { filename: string; raw: ArrayBuffer } | null = null
      if (file instanceof File && file.name) {
        if (file.size === 0 || file.size > MAX_UPLOAD_BYTES) return error(400, 'Attached file must be between 1 byte and 10 MB.')
        attachment = { filename: file.name.split(/[\\/]/).pop() ?? file.name, raw: await file.arrayBuffer() }
      }
      const timings: service.Timings = {}
      const started = Date.now()
      const prepared = await service.prepare(env, question, attachment, timings)
      const header = () => Object.entries({ ...timings, total: Date.now() - started }).map(([name, ms]) => `${name};dur=${ms}`).join(', ')
      if ('final' in prepared || !request.headers.get('accept')?.includes('text/event-stream')) {
        const result = await service.complete(env, prepared)
        return Response.json(result, { headers: { 'server-timing': header() } })
      }
      // Stream the answer word by word as server-sent events.
      const encoder = new TextEncoder()
      const body = new ReadableStream({
        async start(controller) {
          const send = (message: unknown) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(message)}\n\n`))
          try {
            for await (const message of service.generate(env, prepared)) send(message)
          } catch (cause) {
            console.error('Streaming answer failed', cause)
            send({ type: 'error', detail: 'The assistant could not answer right now. Please try again in a moment.' })
          } finally {
            controller.close()
          }
        },
      })
      return new Response(body, { headers: { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache', 'server-timing': header() } })
    }
    return error(404, 'Not found.')
  } catch (cause) {
    if (cause instanceof DocumentError) return error(400, cause.message)
    console.error('Policy service request failed', cause)
    return error(503, 'The assistant could not answer right now. Please try again in a moment.')
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const headers = cors(request, env)
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })
    const response = await route(request, env)
    const out = new Response(response.body, response)
    for (const [key, value] of Object.entries(headers)) out.headers.set(key, value)
    return out
  },
} satisfies ExportedHandler<Env>
