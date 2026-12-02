export interface Env {
  AI: Ai
  // Secrets (wrangler secret put) or .dev.vars locally.
  DATABASE_URL_POOLED: string
  AWS_BEARER_TOKEN_BEDROCK: string
  // Vars
  AWS_REGION: string
  BEDROCK_MODEL_ID: string
  MIN_SIMILARITY: string
  ALLOWED_ORIGINS: string
  // Sign-in. When the pool is not configured the API stays open, which is only for local development.
  COGNITO_USER_POOL_ID?: string
  COGNITO_CLIENT_ID?: string
}

export class DocumentError extends Error {}
