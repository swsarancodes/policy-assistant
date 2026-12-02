import type { Citation } from './api'

/* ------------------------------------------------------------------------------------------------
 * A small, safe Markdown subset parser plus "generative" analysis of an answer.
 * Everything renders through React elements, never raw HTML, so model output cannot inject markup.
 * ---------------------------------------------------------------------------------------------- */

export type Inline =
  | { kind: 'text'; value: string }
  | { kind: 'strong'; children: Inline[] }
  | { kind: 'em'; children: Inline[] }
  | { kind: 'code'; value: string }
  | { kind: 'cite'; numbers: number[] }
  | { kind: 'link'; href: string; children: Inline[] }
  | { kind: 'figure'; value: string }

export type ListItem = { text: string; children: string[] }
export type ListLayout = 'bullets' | 'steps' | 'cards'

export type Block =
  | { kind: 'heading'; level: number; text: string }
  | { kind: 'paragraph'; text: string; lead: boolean }
  | { kind: 'list'; ordered: boolean; items: ListItem[]; layout: ListLayout }
  | { kind: 'table'; header: string[]; rows: string[][] }
  | { kind: 'quote'; text: string }
  | { kind: 'code'; text: string }
  | { kind: 'rule' }

const LIST = /^(\s*)([-*+•]|\d{1,2}[.)])\s+(.*)$/
const HEADING = /^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/
const RULE = /^\s*([-*_])(\s*\1){2,}\s*$/
const TABLE_SEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/
const FENCE = /^\s*```/
const QUOTE = /^\s*>\s?/
const LABELLED = /^(?:\*\*|__)(.{2,60}?)(?:\*\*|__)\s*[:\-–—]?\s+(.+)$|^([A-Z][^:.!?]{1,48}):\s+(.+)$/

function cells(line: string) {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim())
}

function isTableStart(lines: string[], i: number) {
  return lines[i].includes('|') && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1]) && lines[i + 1].includes('-')
}

function startsBlock(lines: string[], i: number) {
  const line = lines[i]
  return FENCE.test(line) || HEADING.test(line) || RULE.test(line) || QUOTE.test(line) || LIST.test(line) || isTableStart(lines, i)
}

/** Splits "**Label**: description" or "Label: description" list items. */
export function splitLabel(text: string): { label: string; body: string } | null {
  const match = LABELLED.exec(text.trim())
  if (!match) return null
  const label = (match[1] ?? match[3] ?? '').replace(/[:\s]+$/, '').trim()
  const body = (match[2] ?? match[4] ?? '').trim()
  if (!label || !body || label.split(/\s+/).length > 7) return null
  return { label, body }
}

function listLayout(ordered: boolean, items: ListItem[]): ListLayout {
  if (ordered && items.length >= 2) return 'steps'
  if (!ordered && items.length >= 2 && items.length <= 8) {
    const labelled = items.filter((item) => splitLabel(item.text)).length
    if (labelled / items.length >= 0.66) return 'cards'
  }
  return 'bullets'
}

export function parseBlocks(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, '\n').split('\n')
  const blocks: Block[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) {
      i++
      continue
    }
    if (FENCE.test(line)) {
      const body: string[] = []
      i++
      while (i < lines.length && !FENCE.test(lines[i])) body.push(lines[i++])
      i++
      blocks.push({ kind: 'code', text: body.join('\n') })
      continue
    }
    const heading = HEADING.exec(line)
    if (heading) {
      blocks.push({ kind: 'heading', level: heading[1].length, text: heading[2] })
      i++
      continue
    }
    if (RULE.test(line)) {
      blocks.push({ kind: 'rule' })
      i++
      continue
    }
    if (isTableStart(lines, i)) {
      const header = cells(line)
      i += 2
      const rows: string[][] = []
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) rows.push(cells(lines[i++]))
      blocks.push({ kind: 'table', header, rows })
      continue
    }
    if (QUOTE.test(line)) {
      const body: string[] = []
      while (i < lines.length && QUOTE.test(lines[i])) body.push(lines[i++].replace(QUOTE, ''))
      blocks.push({ kind: 'quote', text: body.join(' ') })
      continue
    }
    const first = LIST.exec(line)
    if (first) {
      const ordered = /\d/.test(first[2])
      const baseIndent = first[1].length
      const items: ListItem[] = []
      while (i < lines.length) {
        const current = lines[i]
        const match = LIST.exec(current)
        if (match && match[1].length > baseIndent + 1 && items.length) {
          items[items.length - 1].children.push(match[3])
          i++
          continue
        }
        if (match && /\d/.test(match[2]) === ordered) {
          items.push({ text: match[3], children: [] })
          i++
          continue
        }
        if (!current.trim()) {
          let j = i + 1
          while (j < lines.length && !lines[j].trim()) j++
          const next = j < lines.length ? LIST.exec(lines[j]) : null
          if (next && /\d/.test(next[2]) === ordered && next[1].length <= baseIndent + 1) {
            i = j
            continue
          }
          break
        }
        if (/^\s+\S/.test(current) && items.length && !match) {
          const last = items[items.length - 1]
          if (last.children.length) last.children[last.children.length - 1] += ` ${current.trim()}`
          else last.text += ` ${current.trim()}`
          i++
          continue
        }
        break
      }
      blocks.push({ kind: 'list', ordered, items, layout: listLayout(ordered, items) })
      continue
    }
    const paragraph: string[] = []
    while (i < lines.length && lines[i].trim() && (paragraph.length === 0 || !startsBlock(lines, i))) paragraph.push(lines[i++].trim())
    blocks.push({ kind: 'paragraph', text: paragraph.join(' '), lead: false })
  }
  const firstBlock = blocks[0]
  if (firstBlock?.kind === 'paragraph' && firstBlock.text.length < 420) firstBlock.lead = true
  return blocks
}

/* ------------------------------------------------------------------------------------------------
 * Inline parsing
 * ---------------------------------------------------------------------------------------------- */

const NUM = String.raw`\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?`
const WORD_NUM = 'one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fourteen|fifteen|twenty|thirty|forty|sixty|ninety'
const UNIT = String.raw`(?:(?:business|working|calendar|consecutive|paid|unpaid|full|half)[\s-]+)?(?:days?|weeks?|months?|years?|hours?|hrs|minutes?|mins|nights?|sessions?|times|leaves?|km|kilometers?|miles?|employees|people)`
const FIGURE_SOURCE = [
  String.raw`[$€£₹]\s?(?:${NUM})(?:\s?(?:k|m|bn|million|billion|thousand|lakh|crore)\b)?`,
  String.raw`\b(?:USD|INR|EUR|GBP|AED|SGD|Rs\.?)\s?(?:${NUM})\b`,
  String.raw`\b(?:${NUM})\s?(?:USD|INR|EUR|GBP|AED|SGD)\b`,
  String.raw`\b(?:${NUM})\s?%`,
  String.raw`\b(?:${NUM})(?:\s?(?:-|–|to)\s?(?:${NUM}))?[\s-]+${UNIT}\b`,
  String.raw`\b(?:${WORD_NUM})(?:\s?(?:-|–|to)\s?(?:${WORD_NUM}))?[\s-]+${UNIT}\b`,
].join('|')

const figureRegex = () => new RegExp(FIGURE_SOURCE, 'gi')

const INLINE =
  /(\*\*|__)(?=\S)([\s\S]*?\S)\1|`([^`\n]+)`|\[(\d{1,2}(?:\s*,\s*\d{1,2})*)\]|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|(?<![\w*])\*(?=\S)([^*\n]*?\S)\*(?![\w*])/g

function withFigures(text: string, figures: boolean): Inline[] {
  if (!figures) return [{ kind: 'text', value: text }]
  const out: Inline[] = []
  let last = 0
  for (const match of text.matchAll(figureRegex())) {
    const index = match.index ?? 0
    if (index > last) out.push({ kind: 'text', value: text.slice(last, index) })
    out.push({ kind: 'figure', value: match[0] })
    last = index + match[0].length
  }
  if (last < text.length) out.push({ kind: 'text', value: text.slice(last) })
  return out
}

export function parseInline(text: string, valid: Set<number>, figures = true): Inline[] {
  const out: Inline[] = []
  let last = 0
  for (const match of text.matchAll(INLINE)) {
    const index = match.index ?? 0
    const [whole, , strong, code, cite, linkText, href, em] = match
    let node: Inline | null = null
    if (strong !== undefined) node = { kind: 'strong', children: parseInline(strong, valid, false) }
    else if (code !== undefined) node = { kind: 'code', value: code }
    else if (cite !== undefined) {
      const numbers = cite.split(',').map((n) => Number(n.trim()))
      if (numbers.every((n) => valid.has(n))) node = { kind: 'cite', numbers }
    } else if (linkText !== undefined && href !== undefined) node = { kind: 'link', href, children: parseInline(linkText, valid, false) }
    else if (em !== undefined) node = { kind: 'em', children: parseInline(em, valid, figures) }
    if (!node) continue
    if (index > last) out.push(...withFigures(text.slice(last, index), figures))
    out.push(node)
    last = index + whole.length
  }
  if (last < text.length) out.push(...withFigures(text.slice(last), figures))
  return out
}

/* ------------------------------------------------------------------------------------------------
 * Generative analysis: statements, key figures, evidence
 * ---------------------------------------------------------------------------------------------- */

const CITE_ANY = /\[(\d{1,2}(?:\s*,\s*\d{1,2})*)\]/g

export function stripMarkdown(text: string) {
  return text
    .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1')
    .replace(/(\*\*|__|`)/g, '')
    .replace(/(?<![\w*])\*(?=\S)([^*\n]*?\S)\*(?![\w*])/g, '$1')
    .replace(/^#+\s*/, '')
}

export function stripCitations(text: string) {
  return text.replace(CITE_ANY, '').replace(/\s+([.,;:!?])/g, '$1').replace(/\s{2,}/g, ' ').trim()
}

function citesIn(text: string) {
  const numbers = new Set<number>()
  for (const match of text.matchAll(CITE_ANY)) for (const n of match[1].split(',')) numbers.add(Number(n.trim()))
  return [...numbers]
}

export type Statement = { text: string; cites: number[] }
export type Figure = { value: string; rate: string; before: string; after: string; cites: number[] }
export type SourceUse = { citation: Citation; refs: number; statements: string[] }
export type Insights = {
  statements: Statement[]
  cited: number
  figures: Figure[]
  sources: SourceUse[]
  documents: { id: string; filename: string; refs: number; attached: boolean }[]
}

function sentences(text: string) {
  return text
    .split(/(?<=[.!?](?:\s*\[\d{1,2}(?:\s*,\s*\d{1,2})*\])*)\s+(?=[A-Z0-9"“(*])/)
    .map((s) => s.trim())
    .filter(Boolean)
}

export function statementsOf(blocks: Block[]): Statement[] {
  const units: string[] = []
  for (const block of blocks) {
    if (block.kind === 'paragraph' || block.kind === 'quote') units.push(...sentences(block.text))
    else if (block.kind === 'list') for (const item of block.items) units.push(item.text, ...item.children)
    else if (block.kind === 'table') for (const row of block.rows) units.push(row.join(' · '))
  }
  // Lead-ins such as "To request time off:" introduce content rather than state a fact.
  return units
    .map((unit) => ({ text: stripCitations(stripMarkdown(unit)), cites: citesIn(unit) }))
    .filter((s) => s.text.split(/\s+/).length >= 4 && !s.text.endsWith(':'))
}

const LEADING_NOISE = /^(?:and|or|but|which|that|so)\s+/i
const RATE = /^((?:per|a|an|each|every)\s+[\w-]+)\s*/i

function clipWords(text: string, count: number, fromEnd: boolean) {
  const words = text.trim().split(/\s+/).filter(Boolean)
  if (words.length <= count) return words.join(' ')
  return fromEnd ? `…${words.slice(-count).join(' ')}` : `${words.slice(0, count).join(' ')}…`
}

function figuresOf(statements: Statement[]): Figure[] {
  const seen = new Set<string>()
  const figures: Figure[] = []
  for (const statement of statements) {
    for (const match of statement.text.matchAll(figureRegex())) {
      const index = match.index ?? 0
      const value = match[0]
      let rest = statement.text.slice(index + value.length).trimStart()
      const rateMatch = RATE.exec(rest)
      const rate = rateMatch ? rateMatch[1] : ''
      if (rateMatch) rest = rest.slice(rateMatch[0].length)
      const before = clipWords(statement.text.slice(0, index).split(/[;:()]|,\s|\s[–—-]\s/).pop() ?? '', 7, true).replace(LEADING_NOISE, '')
      const after = clipWords(rest.split(/[;:.()]|,\s|\s[–—-]\s|\sand\s/)[0] ?? '', 7, false)
      const key = `${value} ${rate}`.toLowerCase().replace(/\s+/g, ' ')
      if (seen.has(key)) continue
      seen.add(key)
      figures.push({ value, rate, before, after, cites: statement.cites })
      if (figures.length === 4) return figures
    }
  }
  return figures
}

export function analyze(text: string, citations: Citation[]): Insights {
  const blocks = parseBlocks(text)
  const statements = statementsOf(blocks)
  const refs = new Map<number, number>()
  for (const match of text.matchAll(CITE_ANY)) for (const n of match[1].split(',')) refs.set(Number(n.trim()), (refs.get(Number(n.trim())) ?? 0) + 1)
  const sources = citations.map((citation) => ({
    citation,
    refs: refs.get(citation.number) ?? 0,
    statements: statements.filter((s) => s.cites.includes(citation.number)).map((s) => s.text),
  }))
  const documents = new Map<string, Insights['documents'][number]>()
  for (const source of sources) {
    const doc = documents.get(source.citation.document_id) ?? {
      id: source.citation.document_id,
      filename: source.citation.filename,
      refs: 0,
      attached: source.citation.source === 'attachment',
    }
    doc.refs += Math.max(1, source.refs)
    documents.set(doc.id, doc)
  }
  return {
    statements,
    cited: statements.filter((s) => s.cites.length).length,
    figures: figuresOf(statements),
    sources,
    documents: [...documents.values()].sort((a, b) => b.refs - a.refs),
  }
}

/* ------------------------------------------------------------------------------------------------
 * Helpers used across the UI
 * ---------------------------------------------------------------------------------------------- */

const STOP_WORDS = new Set(
  'about above after again against also because been before being below between both could does doing during each from further have having here into itself just more most other over same should some such than that their theirs them then there these they this those through under until very were what when where which while whom will with would your yours ours policy policies company work works find information know tell explain please give show list numbered steps simple plain words specific numbers limits deadlines summarize summary points document rules using'.split(
    ' ',
  ),
)

export function keyTerms(question: string) {
  const words = question.toLowerCase().match(/[a-z][a-z'-]{3,}/g) ?? []
  return [...new Set(words.filter((w) => !STOP_WORDS.has(w)))].slice(0, 8)
}

export function documentTitle(filename: string) {
  return filename
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

export function fileKind(filename: string) {
  const ext = filename.split('.').pop()?.toLowerCase() ?? ''
  return ext === 'md' ? 'MD' : ext.toUpperCase().slice(0, 4) || 'FILE'
}

export function plainAnswer(text: string, citations: Citation[]) {
  const sources = citations.map((c) => `[${c.number}] ${c.filename}${c.page ? `, page ${c.page}` : ''}`).join('\n')
  return sources ? `${text}\n\nSources\n${sources}` : text
}
