"""Initialize the isolated policy assistant schema without changing existing tables."""
import os
import psycopg
from dotenv import load_dotenv

load_dotenv()
with psycopg.connect(os.environ["DATABASE_URL"]) as conn:
    with conn.cursor() as cur:
        cur.execute("CREATE EXTENSION IF NOT EXISTS vector")
        cur.execute("CREATE SCHEMA IF NOT EXISTS policy_assistant")
        cur.execute("""CREATE TABLE IF NOT EXISTS policy_assistant.documents (
            id uuid PRIMARY KEY, filename text NOT NULL, content_type text NOT NULL,
            original bytea NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
        )""")
        cur.execute("""CREATE TABLE IF NOT EXISTS policy_assistant.chunks (
            id uuid PRIMARY KEY, document_id uuid NOT NULL REFERENCES policy_assistant.documents(id) ON DELETE CASCADE,
            chunk_index integer NOT NULL, page integer, content text NOT NULL,
            embedding vector(1024) NOT NULL, UNIQUE(document_id, chunk_index)
        )""")
print("Policy schema and pgvector are ready.")
