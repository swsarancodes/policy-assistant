"""Add documents to the company knowledge base (administrators only).

Usage:
    uv run python scripts/ingest.py path/to/policy.pdf [more files...]
    uv run python scripts/ingest.py --list
"""
import argparse
import mimetypes
import sys
from pathlib import Path

from backend import service


def main() -> int:
    parser = argparse.ArgumentParser(description="Index policy documents into the knowledge base.")
    parser.add_argument("files", nargs="*", type=Path, help="PDF, DOCX, TXT or Markdown files")
    parser.add_argument("--list", action="store_true", help="list indexed documents")
    args = parser.parse_args()

    if args.list:
        for doc in service.documents():
            print(f"{doc['id']}  {doc['chunks']:>4} passages  {doc['filename']}")
        return 0
    if not args.files:
        parser.error("pass at least one file, or --list")

    failures = 0
    for path in args.files:
        try:
            raw = path.read_bytes()
            if not raw or len(raw) > service.MAX_UPLOAD_BYTES:
                raise service.DocumentError("File must be between 1 byte and 10 MB.")
            content_type = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
            result = service.upload(path.name, content_type, raw)
            print(f"indexed  {result['filename']}  ({result['chunks']} passages)  id={result['id']}")
        except (OSError, service.DocumentError) as exc:
            failures += 1
            print(f"skipped  {path.name}: {exc}", file=sys.stderr)
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
