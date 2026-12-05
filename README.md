# Policy Assistant

**Live app:** https://main.ddcfe7uhp01yi.amplifyapp.com  
**Built for:** AWS Builder Center *Amplify Your Ideas* hackathon — category **#workplace-efficiency**  
**Write-up:** https://builder.aws.com/content/3N38ny40ggTakRuoOiuQcTR87qA/i-built-a-cited-hr-policy-assistant-on-aws-amplify-in-one-afternoon  
**Demo video (30s):** https://github.com/swsarancodes/policy-assistant/releases/download/demo/aimaticamplifyergo.exp.mp4

![Policy Assistant answering a leave question with inline citations](docs/img/live-app.png)

Ask an HR question in plain language and get a short answer where every claim links to the exact policy
passage behind it. The app answers only from the indexed documents, refuses questions the documents do not
cover, and never stores the file a user attaches.

| Piece | What it runs on |
| --- | --- |
| Web app (React + Vite) | AWS Amplify Hosting, free Basic plan |
| API (TypeScript, streaming SSE) | Cloudflare Worker |
| Retrieval (pgvector) | Neon Postgres |
| Embeddings (`bge-large-en-v1.5`, 1024 dims) | Workers AI |
| Answers (grounded + cited) | Amazon Ergo (`us.amazon.ergo-1.0`) on Amazon Bedrock |

![AWS Amplify console: policy-assistant app deployed on the main branch](docs/img/amplify-console.png)

## Install the Amplify skill (Agent Toolkit)

The app runs on AWS Amplify. The Amplify skill from the Agent Toolkit for AWS is installed in this
environment and documents the deployment flow used here:

```bash
aws agent-toolkit add-skill --skill-name aws-amplify
aws agent-toolkit list-installed-skills   # shows aws-amplify v3
```

![Agent Toolkit proof: aws-amplify v3 installed for Claude Code, Cursor, Kiro, Cline, Pi and Codex](docs/img/agent-toolkit-proof.png)

---

A local prototype for asking questions about company policies and getting cited answers. The React/Vite frontend calls a FastAPI service. Policy documents are indexed by administrators, embedded with a **local** embedding model (fastembed/ONNX, `BAAI/bge-large-en-v1.5`, 1024 dimensions, no AWS), stored in Neon Postgres with pgvector, and answered by Amazon Ergo on Bedrock using the retrieved excerpts.

Users cannot add documents to the knowledge base. They can attach one file to a question; it is read in memory for that question only and never stored.

## Requirements and configuration

- Bun and a Node.js version compatible with Vite.
- uv and Python 3.12 (uv can install Python).
- A Neon Postgres database with pgvector.
- AWS credentials that can invoke the configured Bedrock chat model (answer generation only). For Ergo, use a supported inference profile and region; the default is the US geographic profile in `us-east-1`.
- About 1.2 GB of disk for the embedding model. It downloads once on first start into `~/.cache/fastembed` (set `EMBEDDING_CACHE_DIR` to change), then runs offline on CPU.

Copy `backend/.env.example` to `backend/.env` and configure the Neon URLs, region and model IDs. The local `.env` is ignored by Git. AWS credentials come from the normal AWS SDK credential chain; never put them in frontend variables.

Initialize the schema once, using the direct Neon connection:

```bash
cd backend
uv sync
uv run python scripts/init_db.py
```

## Add policy documents (administrators)

```bash
cd backend
uv run python scripts/ingest.py path/to/leave-policy.pdf path/to/travel.docx
uv run python scripts/ingest.py --list
```

Supported: text-based PDF, DOCX, TXT and Markdown, up to 10 MB and 300 passages each. Scanned PDFs need OCR first. The original file, extracted text and vectors are stored in Neon. Changing `EMBEDDING_MODEL` requires re-indexing every document, and the model must output 1024 dimensions to match the schema.

## Run locally

In one terminal:

```bash
cd backend
uv run uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000
```

In another terminal:

```bash
cd frontend
bun install
bun run dev
```

The first backend start downloads the embedding model, which can take a few minutes. API docs are at http://127.0.0.1:8000/docs.

The Vite dev server forwards `/api` to the local backend. If port 8000 is taken, run Uvicorn on another port and start the frontend with `API_PROXY_TARGET=http://127.0.0.1:18000 bun run dev`. `VITE_API_BASE_URL` sets a public API base URL at frontend build time.

## Cloudflare Worker API (`worker/`)

The deployable API is a TypeScript Cloudflare Worker with the same endpoints as the Python service (`GET /health`, `GET /documents`, `POST /chat`). It embeds questions with Workers AI (`@cf/baai/bge-large-en-v1.5`, the same model and 1024 dimensions as the vectors in Neon, so nothing is re-indexed), searches Neon, and answers with Bedrock using a Bedrock API key. PDF, DOCX, TXT and Markdown attachments are read in the Worker.

```bash
cd worker
bun install
# .dev.vars (git-ignored): DATABASE_URL_POOLED=... and AWS_BEARER_TOKEN_BEDROCK=...
bunx wrangler dev --port 8788
# in frontend/: API_PROXY_TARGET=http://127.0.0.1:8788 bun run dev
```

Production secrets are set with `bunx wrangler secret put DATABASE_URL_POOLED` and `bunx wrangler secret put AWS_BEARER_TOKEN_BEDROCK`. Setting `COGNITO_USER_POOL_ID` (and `COGNITO_CLIENT_ID`) makes every endpoint except `/health` require a valid Cognito token. Do not deploy without them, because the API would be open to anyone. Set `ALLOWED_ORIGINS` to the frontend's origin. The Python service in `backend/` is still used by administrators to index documents (`scripts/ingest.py`).

## Deployment

- **API:** `worker/` on Cloudflare Workers, `https://policy-assistant-api.gomlatyics.workers.dev`. Deploy with `bunx wrangler deploy`. Secrets (`DATABASE_URL_POOLED`, `AWS_BEARER_TOKEN_BEDROCK`) are set with `bunx wrangler secret put`. `ALLOWED_ORIGINS` in `worker/wrangler.jsonc` lists the sites allowed to call it.
- **Frontend:** AWS Amplify Hosting (app `policy-assistant`, branch `main`), `https://main.ddcfe7uhp01yi.amplifyapp.com`. Build with `VITE_API_BASE_URL=<worker url> bun run build`, zip `frontend/dist`, then upload it with `aws amplify create-deployment` and `start-deployment`.
- **Answer model:** Amazon Ergo (`us.amazon.ergo-1.0`) via `BEDROCK_MODEL_ID` in `worker/wrangler.jsonc`. Ergo reasons privately before every reply, so answers take about 15 to 40 seconds. `/chat` streams the answer as server-sent events when the request has `Accept: text/event-stream`, and the frontend reveals it word by word. Ergo writes its whole answer within a fraction of a second after its private thinking, so the words appear once the thinking ends. Every `/chat` response includes a `Server-Timing` header with the time spent in embedding, database and Bedrock.
- **Sign-in is not enabled.** Anyone with the URL can ask questions, which uses Bedrock quota. The Worker supports Cognito sign-in once `COGNITO_USER_POOL_ID` and `COGNITO_CLIENT_ID` are set.

## Limitations

This is a local prototype: **it has no authentication, authorization, document management/versioning or deployment configuration. Do not expose it publicly or index restricted policies until access controls and data handling requirements are in place.** Anyone with API access can query every indexed document and list document names. Questions and retrieved excerpts (including from attached files) are sent to Bedrock for answer generation; check cross-region inference and data residency requirements. Chat history is stored in the browser's localStorage. Citations point to retrieved excerpts and do not guarantee an answer is correct. The similarity threshold (`MIN_SIMILARITY`) and chunking need evaluation on real policies.

## Checks

```bash
cd frontend
bun run build
bun run lint
```

`cd backend && uv run python -m unittest discover -s tests -v` runs an integration test against the configured Neon database with a fake embedder and fake Bedrock; its synthetic data is rolled back. Live Bedrock access must be checked separately.
