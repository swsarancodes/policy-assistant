import { unzipSync, strFromU8 } from 'fflate'
import { extractText, getDocumentProxy } from 'unpdf'
import { DocumentError } from './env'

export type Page = [number | null, string]

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024
// Attachments are read per question and never stored, so they are kept small enough to answer quickly.
export const MAX_ATTACHMENT_CHUNKS = 60
export const ATTACHMENT_PASSAGES = 6
// About 400 tokens, which fits the 512-token window of the embedding model.
const CHUNK_CHARS = 1800
const CHUNK_OVERLAP = 200

const decodeEntities = (text: string) =>
  text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&amp;/g, '&')

function docxText(bytes: Uint8Array): string {
  const files = unzipSync(bytes, { filter: (file) => file.name === 'word/document.xml' })
  const xml = files['word/document.xml']
  if (!xml) throw new DocumentError('Could not read this document. Check that the file is valid and text-based.')
  return strFromU8(xml)
    .split(/<\/w:p>/)
    .map((paragraph) =>
      decodeEntities(
        paragraph
          .replace(/<w:tab\/>/g, '\t')
          .replace(/<w:br\/>/g, '\n')
          .replace(/<\/w:tc>/g, ' | ')
          .replace(/<[^>]+>/g, ''),
      ),
    )
    .join('\n')
}

export async function extract(filename: string, content: ArrayBuffer): Promise<Page[]> {
  const suffix = filename.toLowerCase().match(/\.[a-z0-9]+$/)?.[0] ?? ''
  let pages: Page[]
  try {
    if (suffix === '.pdf') {
      const pdf = await getDocumentProxy(new Uint8Array(content))
      const { text } = await extractText(pdf, { mergePages: false })
      pages = text.map((pageText, index): Page => [index + 1, pageText])
    } else if (suffix === '.docx') {
      pages = [[null, docxText(new Uint8Array(content))]]
    } else if (suffix === '.txt' || suffix === '.md') {
      pages = [[null, new TextDecoder('utf-8').decode(content).replace(/^﻿/, '')]]
    } else {
      throw new DocumentError('Supported formats are PDF, DOCX, TXT, and Markdown.')
    }
  } catch (error) {
    if (error instanceof DocumentError) throw error
    throw new DocumentError('Could not read this document. Check that the file is valid and text-based.')
  }
  if (!pages.some(([, text]) => text.trim())) throw new DocumentError('No text found. Scanned documents need OCR first.')
  return pages
}

/** Same windowing as the indexer in backend/scripts, so attachments and policies are chunked alike. */
export function chunks(pages: Page[], limit: number): Page[] {
  const result: Page[] = []
  for (const [page, raw] of pages) {
    const text = raw.replace(/[ \t]+/g, ' ').trim()
    let start = 0
    while (start < text.length) {
      let end = Math.min(start + CHUNK_CHARS, text.length)
      if (end < text.length) {
        const boundary = text.lastIndexOf(' ', end)
        if (boundary > start + CHUNK_CHARS / 2) end = boundary
      }
      const piece = text.slice(start, end).trim()
      if (piece) result.push([page, piece])
      if (end === text.length) break
      start = Math.max(start + 1, end - CHUNK_OVERLAP)
    }
  }
  if (result.length > limit) throw new DocumentError(`Document is too long (maximum ${limit} passages).`)
  return result
}
