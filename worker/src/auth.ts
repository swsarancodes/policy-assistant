import { createRemoteJWKSet, jwtVerify } from 'jose'
import type { Env } from './env'

const keySets = new Map<string, ReturnType<typeof createRemoteJWKSet>>()

/** Returns null when the caller is signed in (or sign-in is not configured), otherwise a 401 response. */
export async function requireUser(request: Request, env: Env): Promise<Response | null> {
  if (!env.COGNITO_USER_POOL_ID) return null
  const region = env.COGNITO_USER_POOL_ID.split('_')[0]
  const issuer = `https://cognito-idp.${region}.amazonaws.com/${env.COGNITO_USER_POOL_ID}`
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
  const unauthorized = () => Response.json({ detail: 'Sign in to use the assistant.' }, { status: 401 })
  if (!token) return unauthorized()
  try {
    let keys = keySets.get(issuer)
    if (!keys) keySets.set(issuer, (keys = createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`))))
    const { payload } = await jwtVerify(token, keys, { issuer })
    const client = payload.token_use === 'access' ? payload.client_id : payload.aud
    if (env.COGNITO_CLIENT_ID && client !== env.COGNITO_CLIENT_ID) return unauthorized()
    return null
  } catch {
    return unauthorized()
  }
}
