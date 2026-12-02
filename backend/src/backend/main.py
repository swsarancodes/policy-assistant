"""API for the policy assistant prototype."""
import logging
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated

from botocore.exceptions import BotoCoreError, ClientError
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from starlette.concurrency import run_in_threadpool

from backend import service

log = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Load the local embedding model at startup so the first question is not slow.
    try:
        await run_in_threadpool(service.embedder)
    except Exception:
        log.exception("Could not load the local embedding model; it will be retried on the first request")
    yield


app = FastAPI(title="Policy Assistant API", version="0.3.0", lifespan=lifespan)


def run_service(fn, *args):
    try:
        return fn(*args)
    except service.DocumentError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except (BotoCoreError, ClientError) as exc:
        log.warning("Bedrock request failed: %s", type(exc).__name__)
        # Details stay in the server log; end users get a plain message.
        raise HTTPException(status_code=503, detail="The assistant is unavailable right now. Please try again in a moment.") from exc
    except Exception as exc:
        log.exception("Policy service request failed")
        raise HTTPException(status_code=503, detail="The assistant could not answer right now. Please try again in a moment.") from exc


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/documents")
def list_documents():
    # Read-only. Administrators add documents with scripts/ingest.py.
    return run_service(service.documents)


@app.post("/chat")
async def chat(
    question: Annotated[str, Form(min_length=1, max_length=4000)],
    file: Annotated[UploadFile | None, File(description="Optional document used for this question only. It is not stored.")] = None,
):
    question = question.strip()
    if not question:
        raise HTTPException(status_code=400, detail="Enter a question.")
    attachment = None
    if file is not None and file.filename:
        filename = Path(file.filename).name
        raw = await file.read(service.MAX_UPLOAD_BYTES + 1)
        await file.close()
        if not raw or len(raw) > service.MAX_UPLOAD_BYTES:
            raise HTTPException(status_code=400, detail="Attached file must be between 1 byte and 10 MB.")
        attachment = (filename, raw)
    return await run_in_threadpool(run_service, service.answer, question, attachment)
