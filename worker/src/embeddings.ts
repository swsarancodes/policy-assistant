import type { Env } from './env'

// Same model and 1024 dimensions as the vectors already stored in Neon, so nothing needs re-indexing.
const MODEL = '@cf/baai/bge-large-en-v1.5'
const QUERY_PREFIX = 'Represent this sentence for searching relevant passages: '
const BATCH = 16

async function embed(env: Env, texts: string[]): Promise<number[][]> {
  const vectors: number[][] = []
  for (let i = 0; i < texts.length; i += BATCH) {
    const result = (await env.AI.run(MODEL, { text: texts.slice(i, i + BATCH) })) as { data?: number[][] }
    if (!result.data) throw new Error('Embedding request returned no data')
    vectors.push(...result.data)
  }
  if (vectors.length !== texts.length || vectors.some((v) => v.length !== 1024)) throw new Error('Unexpected embedding dimensions')
  return vectors
}

export const embedQuery = async (env: Env, text: string) => (await embed(env, [QUERY_PREFIX + text]))[0]
export const embedDocuments = embed

export function cosine(a: number[], b: number[]) {
  let dot = 0
  let na = 0
  let nb = 0
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i]
    na += a[i] * a[i]
    nb += b[i] * b[i]
  }
  return na && nb ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0
}
