# Policy Assistant API

FastAPI service for the policy RAG chat. Setup, configuration and limitations are in
the [repository README](../README.md); this file covers the service internals.

## Entry points

- `backend.main:app` — ASGI app. Loads the local embedding model at startup
  (`lifespan`); if loading fails it logs and retries lazily on the first request.
- `backend.service` — all document and answer logic. No FastAPI imports, so it is
  usable from scripts and tests.

## Endpoints

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/health` | Liveness. Returns `{"status": "ok"}`. Does not check Bedrock or the database. |
| `GET` | `/documents` | Indexed documents: `id`, `filename`, `created_at`, `chunks`. Read-only; ingestion is a script. |
| `POST` | `/chat` | `question` form field (1–4000 chars) and optional `file`. Returns `answer` plus validated `citations`. |

Error mapping in `main.run_service`:

- `DocumentError` → `400` with the user-facing message.
- `BotoCoreError` / `ClientError` → `503` “assistant unavailable”; details stay in the
  server log.
- Any other exception → `503`; logged with a traceback.

## Retrieval and generation limits

Constants live at the top of `service.py`:

| Constant | Value | Meaning |
| --- | --- | --- |
| `MAX_UPLOAD_BYTES` | 10 MB | Document and attachment size cap. |
| `MAX_CHUNKS` | 300 | Passages per indexed document. |
| `MAX_ATTACHMENT_CHUNKS` | 60 | Passages allowed in a per-question attachment. |
| `ATTACHMENT_PASSAGES` | 6 | Attachment passages kept after ranking. |
| `CHUNK_CHARS` | 1800 | Chunk size (~400 tokens, inside the embedder's 512-token window). |
| `CHUNK_OVERLAP` | 200 | Character overlap between chunks. |
| `EMBEDDING_DIMENSIONS` | 1024 | Must match `chunks.embedding vector(1024)`. |
| `MIN_SIMILARITY` | 0.40 (env) | Cosine threshold for knowledge-base passages. |

Knowledge-base retrieval is `ORDER BY embedding <=> query LIMIT 6`, then filtered by
`MIN_SIMILARITY`; there is no keyword/hybrid search or reranking. Attachment passages
are ranked in memory against the same query vector and interleaved after the
knowledge-base results.

Answers use Bedrock `Converse` with `maxTokens=3000` (temperature is omitted because the
configured Ergo model rejects it), and a system
prompt requiring `[n]` citations and forbidding outside knowledge. The response is
rejected if `stopReason != "end_turn"`, if it cites a number outside the retrieved set,
or if it contains no citation at all.

## Schema

Created by `scripts/init_db.py` in the `policy_assistant` schema:

```sql
documents(id uuid pk, filename text, content_type text, original bytea, created_at timestamptz)
chunks(id uuid pk, document_id uuid fk → documents on delete cascade,
       chunk_index int, page int null, content text,
       embedding vector(1024), unique(document_id, chunk_index))
```

`scripts/ingest.py` inserts one `documents` row plus one `chunks` row per passage, in a
single transaction. Attachments never touch these tables.

## Development notes

```bash
uv sync
uv run python scripts/init_db.py
uv run uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000
uv run python -m unittest discover -s tests -v
```

The integration test connects to the database in `.env`, patches `service.connection`,
`service.embedder()` and `service.bedrock()`, exercises ingestion, cited answers,
per-question attachments, rejected files and the read-only `/documents` route, then
rolls everything back. It does not call AWS.
