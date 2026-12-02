# Policy Assistant

A local RAG chat over company policies. The React/Vite frontend calls a FastAPI
service, which embeds the question locally, retrieves the closest passages from
Neon Postgres (pgvector), and asks Amazon Ergo 1.0 on Bedrock to answer using only
those passages. Every claim must carry a `[n]` citation back to a retrieved excerpt.

This is a prototype: there is **no authentication or authorization**. Do not expose it
publicly or index restricted policies until access control and data-handling
requirements are in place. See [Security and limitations](#security-and-limitations).

## How it works

```
Browser (React)
  │  POST /api/chat  (question + optional one-off attachment)
  ▼
FastAPI  ──►  local ONNX embedder (fastembed, mxbai-embed-large-v1, 1024-d)
  │            │
  │            ├─► Neon Postgres / pgvector: top 6 chunks above MIN_SIMILARITY
  │            └─► attachment passages (in memory only, never stored)
  ▼
Amazon Bedrock (Converse, us.amazon.ergo-1.0, temperature 0)
  ▼
Answer with [n] citations, validated against the retrieved passages
```

- **Embeddings run locally on CPU.** No AWS call, no per-query embedding cost. The
  model is downloaded once on first use (default cache: `~/.cache/fastembed`).
- **Documents are indexed by administrators**, not through the UI, using
  `backend/scripts/ingest.py`.
- **The UI's file picker is a per-question attachment.** It is extracted and embedded
  in memory, used for that one answer, and discarded. Only the filename and size are
  kept in browser history.
- **Answer generation is grounded.** If retrieval returns nothing above the similarity
  threshold, the service says it could not find the answer instead of calling the model.
  Answers with zero citations, or with citations outside the retrieved set, are rejected.

## Repository layout

```
backend/
  src/backend/main.py        FastAPI app: /health, /documents, /chat
  src/backend/service.py     extraction, chunking, embeddings, retrieval, Bedrock call
  scripts/init_db.py         create pgvector extension, schema, tables (run once)
  scripts/ingest.py          index policy documents / list the knowledge base
  tests/test_integration.py  end-to-end test against Neon with stubbed Bedrock
frontend/
  src/App.tsx                app shell, chat state, shortcuts, drag-and-drop
  src/components/            Sidebar, Thread, Composer, SourcesPanel, Markdown, ...
  src/lib/api.ts             typed API client, validation, error mapping
  src/lib/storage.ts         browser-local chat history and preferences
  src/lib/answer.ts          citation-aware markdown rendering helpers
```

## Requirements

- **Bun** and a Node.js version supported by Vite 8.
- **uv** with Python 3.12 (uv can install it; see `backend/.python-version`).
- **Neon Postgres** with the `vector` extension available.
- **AWS credentials** with `bedrock:InvokeModel` on the configured model, and access to
  the model in `us-east-2`. Ergo uses a US cross-region inference profile
  (`us.amazon.ergo-1.0`), so the account must have it enabled.

AWS credentials come from the standard SDK chain (environment, shared config/profile,
SSO, instance role). Do not put credentials in frontend variables or commit them.

## Configuration

Copy `backend/.env.example` to `backend/.env` and fill it in. `.env` files are ignored
by Git.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Direct Neon connection. Used by `scripts/init_db.py` and as a fallback at runtime. |
| `DATABASE_URL_POOLED` | Pooled Neon connection. Preferred for app traffic; falls back to `DATABASE_URL`. |
| `AWS_REGION` | Bedrock region. Default `us-east-2`. |
| `BEDROCK_MODEL_ID` | Answer model. Default `us.amazon.ergo-1.0`. |
| `EMBEDDING_MODEL` | Local fastembed model. Default `mixedbread-ai/mxbai-embed-large-v1`. |
| `EMBEDDING_CACHE_DIR` | Optional model cache location. Default `~/.cache/fastembed`. |
| `MIN_SIMILARITY` | Minimum cosine similarity (0–1) for a passage to be used. Default `0.40`. |
| `AWS_PROFILE` | Optional, standard AWS SDK variable, if you do not use the default profile. |
| `AWS_BEARER_TOKEN_BEDROCK` | Optional Bedrock API key, as an alternative to IAM credentials. |

`frontend/.env.example` documents `VITE_API_BASE_URL`, which is only needed for a
non-proxied deployment (the value is baked in at build time).

**Changing the embedding model requires re-indexing everything.** The schema fixes
`vector(1024)`, so the replacement model must also produce 1024 dimensions. The model
name is read at startup; query prefixes for retrieval-tuned models are mapped in
`service.py`.

## Setup

```bash
# 1. Database schema (once per database)
cd backend
uv sync
uv run python scripts/init_db.py

# 2. Index policy documents
uv run python scripts/ingest.py path/to/handbook.pdf path/to/travel-policy.docx
uv run python scripts/ingest.py --list
```

`init_db.py` only creates the isolated `policy_assistant` schema and the `vector`
extension; it does not touch other tables. `ingest.py` accepts PDF, DOCX, TXT and
Markdown, up to 10 MB and 300 passages per document. Re-running it for the same file
creates a **duplicate** document — there is no dedupe or delete command yet.

## Run locally

Backend:

```bash
cd backend
uv run uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000
```

Frontend (separate terminal):

```bash
cd frontend
bun install
bun run dev
```

Open the Vite URL and ask a question. The Vite dev server proxies `/api` to
`http://127.0.0.1:8000` and strips the prefix.

If port 8000 is taken:

```bash
cd backend && uv run uvicorn backend.main:app --reload --host 127.0.0.1 --port 18000
cd frontend && API_PROXY_TARGET=http://127.0.0.1:18000 bun run dev
```

API docs: <http://127.0.0.1:8000/docs>.

## API

| Method | Path | Notes |
| --- | --- | --- |
| `GET` | `/health` | `{"status": "ok"}`; the UI polls this every 10s while offline. |
| `GET` | `/documents` | Indexed documents with chunk counts. Read-only. |
| `POST` | `/chat` | `multipart/form-data`: `question` (1–4000 chars), optional `file` (≤10 MB, used for this answer only). |

`/chat` returns `{ "answer": string, "citations": Citation[] }`, where each citation has
`number`, `document_id`, `filename`, `page` (nullable), `excerpt`, and `source`
(`knowledge_base` | `attachment`). Extracted text, embeddings and the original uploaded
bytes are stored in Neon.

## Tests and checks

```bash
cd frontend
bun run build     # tsc -b + vite build
bun run lint      # oxlint

cd ../backend
uv run python -m unittest discover -s tests -v
```

The backend test needs a reachable Neon database. It stubs Bedrock, uses synthetic
data, and rolls back its inserts. It does **not** prove that your AWS account can
invoke the configured model — check that separately (see Troubleshooting).

## Troubleshooting

| Symptom | Cause |
| --- | --- |
| “The company knowledge base is empty.” | No chunks indexed. Run `scripts/ingest.py`, then `--list` to confirm. |
| API returns 503; log shows `UnrecognizedClientException` / `InvalidClientTokenId` | AWS credentials are missing, expired or invalid. Refresh the profile or SSO session. |
| API returns 503; log shows `AccessDeniedException` … `bedrock:InvokeModel` | The IAM principal lacks permission on the inference profile, or the model is not enabled for the account/region. |
| 503 with `stopReason` error in the log | The model hit `maxTokens` or refused to finish. Check the provider/model configuration. |
| “No text found. Scanned documents need OCR first.” | The PDF has no text layer. OCR it before ingesting. |
| Attached file rejected | Unsupported extension, empty file, over 10 MB, or over 60 passages. |
| Answers feel ungrounded or miss obvious passages | Tune `MIN_SIMILARITY` and chunking on real documents; retrieval is plain cosine top-6 with no keyword/hybrid search. |
| Frontend cannot reach the API | Backend not running, wrong port, or `VITE_API_BASE_URL`/proxy misconfigured. Cross-origin deploys need CORS or a same-origin reverse proxy. |

## Security and limitations

- **No authentication, authorization, or per-user isolation.** Anyone who can reach the
  API can list every indexed document and query all of them.
- **No document management.** No delete, re-index, versioning, or dedupe; ingestion is a
  local admin script. Original files and text live in Neon.
- **No durable job queue.** Ingestion is synchronous; large files and the per-question
  attachment path block the request until embedding finishes.
- **No streaming.** Answers arrive in one response after retrieval and generation.
- **History is browser-local.** `localStorage` holds up to 50 conversations; nothing is
  stored server-side, and clearing browser data deletes history.
- **No deployment configuration.** `vite preview`/static hosting plus a reverse proxy
  would be needed; CORS is not configured.
- **Prototype-grade evaluation.** One integration test; no retrieval quality benchmark,
  no citation-entailment check. Citations point at retrieved excerpts, not at verified
  claims.
- **Third-party processing.** Questions, retrieved excerpts (and therefore policy text)
  go to Amazon Bedrock, which may use cross-region inference. Check data residency and
  company policy before indexing real material.
