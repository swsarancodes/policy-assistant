import { useMemo, useState } from 'react'
import { ArrowUpRight, Check, Copy, FileSearch, Gauge, Hash, Info, Layers, Lightbulb, ListOrdered, PanelRight, Paperclip, RotateCcw, Sparkles } from 'lucide-react'
import type { Citation } from '../lib/api'
import { analyze, documentTitle, parseBlocks, plainAnswer, type Figure, type Insights } from '../lib/answer'
import { useReveal } from '../lib/hooks'
import type { Message } from '../lib/storage'
import { GomlMark } from './Logo'
import { CiteChip, Markdown } from './Markdown'

const SHADES = ['var(--brand)', 'var(--brand-2)', 'var(--brand-3)', 'var(--brand-4)', 'var(--brand-5)']

type Props = {
  message: Message
  question: string
  base: string
  animate: boolean
  latest: boolean
  busy: boolean
  onRevealed: () => void
  onOpenSources: (focus?: number) => void
  onAsk: (text: string, base: string, keepAttachment: boolean) => void
  onRetry: () => void
  onAttach: () => void
  onRephrase: (text: string) => void
}

function ModuleHead({ icon: Icon, label, meta }: { icon: typeof Hash; label: string; meta?: string }) {
  return (
    <header className="module-head">
      <span className="module-label">
        <span className="corner" aria-hidden="true" />
        <Icon size={13} />
        {label}
      </span>
      {meta && <span className="module-meta">{meta}</span>}
    </header>
  )
}

function Figures({ figures, citations, onCite }: { figures: Figure[]; citations: Citation[]; onCite: (n: number) => void }) {
  const byNumber = new Map(citations.map((c) => [c.number, c]))
  return (
    <section className="module figures">
      <ModuleHead icon={Hash} label="Key figures" meta={`${figures.length} extracted`} />
      <div className="figure-grid" data-count={figures.length}>
        {figures.map((figure, index) => (
          <div className="figure-tile" key={`${index}-${figure.value}`} style={{ animationDelay: `${index * 70}ms` }}>
            <div className="figure-value">
              {figure.value}
              {figure.rate && <small>{figure.rate}</small>}
            </div>
            <p className="figure-caption">
              {figure.before && <span>{figure.before} </span>}
              <b>
                {figure.value}
                {figure.rate && ` ${figure.rate}`}
              </b>
              {figure.after && <span> {figure.after}</span>}
            </p>
            {figure.cites.length > 0 && (
              <div className="figure-cites">
                {figure.cites.map((n) => (
                  <CiteChip key={n} n={n} citation={byNumber.get(n)} onOpen={onCite} />
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  )
}

function Ring({ value }: { value: number }) {
  const radius = 15
  const circumference = 2 * Math.PI * radius
  return (
    <svg className="ring" viewBox="0 0 36 36" width="50" height="50" aria-hidden="true">
      <circle cx="18" cy="18" r={radius} className="ring-track" />
      <circle cx="18" cy="18" r={radius} className="ring-value" strokeDasharray={`${circumference * value} ${circumference}`} />
    </svg>
  )
}

function Evidence({ insights, onCite }: { insights: Insights; onCite: (n: number) => void }) {
  const total = insights.statements.length
  const ratio = total ? insights.cited / total : 1
  const maxRefs = Math.max(1, ...insights.sources.map((s) => s.refs))
  const docTotal = insights.documents.reduce((sum, d) => sum + d.refs, 0) || 1
  const shade = new Map(insights.documents.map((d, i) => [d.id, SHADES[i % SHADES.length]]))
  return (
    <section className="module evidence">
      <ModuleHead icon={Layers} label="Evidence" meta={`${insights.sources.length} passage${insights.sources.length === 1 ? '' : 's'}`} />
      <div className="evidence-summary">
        <div className="ring-wrap">
          <Ring value={ratio} />
          <span>{Math.round(ratio * 100)}%</span>
        </div>
        <div className="evidence-copy">
          <strong>
            {insights.cited} of {total || insights.cited} statements cite a source
          </strong>
          <span>{evidenceSummary(insights)}</span>
        </div>
      </div>
      <div className="stack-bar" role="img" aria-label="Share of citations per document">
        {insights.documents.map((doc) => (
          <span key={doc.id} style={{ width: `${(doc.refs / docTotal) * 100}%`, background: shade.get(doc.id) }} title={`${doc.filename}: ${doc.refs}`} />
        ))}
      </div>
      <ul className="evidence-rows">
        {insights.sources.map(({ citation, refs }, index) => (
          <li key={citation.number} style={{ animationDelay: `${index * 50}ms` }}>
            <button type="button" onClick={() => onCite(citation.number)}>
              <span className="ev-n" style={{ borderColor: shade.get(citation.document_id) }}>
                {citation.number}
              </span>
              <span className="ev-file">
                <span>{citation.filename}</span>
                <small>
                  {citation.source === 'attachment' && <em className="attached-tag">Your attachment</em>}
                  {citation.page ? `Page ${citation.page}` : 'Full document'}
                </small>
              </span>
              <span className="ev-bar" aria-hidden="true">
                <i style={{ width: `${(Math.max(refs, 1) / maxRefs) * 100}%`, background: shade.get(citation.document_id) }} />
              </span>
              <span className="ev-count">{refs}×</span>
              <ArrowUpRight size={14} className="ev-go" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

function evidenceSummary(insights: Insights) {
  const policies = insights.documents.filter((d) => !d.attached).length
  const attached = insights.documents.some((d) => d.attached)
  const parts = []
  if (policies) parts.push(`${policies} company polic${policies === 1 ? 'y' : 'ies'}`)
  if (attached) parts.push('your attachment')
  return `Drawn from ${parts.join(' and ')}`
}

/** "Go deeper" variations. `keepAttachment` re-sends the file attached to the original question. */
function remixes(base: string, insights: Insights) {
  const top = insights.documents[0]
  const items = [
    { icon: ListOrdered, label: 'Step-by-step', prompt: `${base} Explain it as numbered steps.`, keepAttachment: true },
    { icon: Hash, label: 'Key numbers', prompt: `${base} List the specific numbers, limits and deadlines.`, keepAttachment: true },
    { icon: Lightbulb, label: 'In plain words', prompt: `${base} Explain it in simple, plain words.`, keepAttachment: true },
  ]
  if (top?.attached) items.push({ icon: FileSearch, label: 'Summarize attachment', prompt: 'Summarize the key points of the attached document.', keepAttachment: true })
  else if (top)
    items.push({
      icon: FileSearch,
      label: `Summarize ${documentTitle(top.filename)}`,
      prompt: `Summarize the key points of the ${documentTitle(top.filename)} document.`,
      keepAttachment: false,
    })
  return items
}

export function AnswerCanvas(props: Props) {
  const { message, question, base, animate, latest, busy, onRevealed, onOpenSources, onAsk } = props
  const citations = useMemo(() => message.citations ?? [], [message.citations])
  const { visible, done } = useReveal(message.text, animate, onRevealed)
  const blocks = useMemo(() => parseBlocks(visible), [visible])
  const insights = useMemo(() => analyze(message.text, citations), [message.text, citations])
  const [copied, setCopied] = useState(false)

  if (message.error) {
    const stopped = message.error === 'stopped'
    return (
      <article className="turn assistant">
        <TurnMeta />
        <div className={`notice-card ${stopped ? 'muted' : 'danger'}`}>
          <Info size={16} />
          <div>
            <strong>{stopped ? 'Answer stopped' : 'Could not answer'}</strong>
            <p>{message.text}</p>
          </div>
          <button type="button" className="ghost-btn" onClick={props.onRetry} disabled={busy}>
            <RotateCcw size={14} /> Retry
          </button>
        </div>
      </article>
    )
  }

  if (citations.length === 0) {
    return (
      <article className="turn assistant">
        <TurnMeta />
        <div className="notice-card nomatch">
          <span className="nomatch-icon">
            <FileSearch size={18} />
          </span>
          <div>
            <strong>No grounded answer found</strong>
            <p>{message.text}</p>
            <div className="notice-actions">
              <button type="button" className="ghost-btn" onClick={() => props.onRephrase(question)}>
                <Sparkles size={14} /> Rephrase question
              </button>
              <button type="button" className="ghost-btn" onClick={props.onAttach}>
                <Paperclip size={14} /> Attach a document
              </button>
            </div>
          </div>
        </div>
      </article>
    )
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(plainAnswer(message.text, citations))
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    } catch {
      setCopied(false)
    }
  }

  return (
    <article className="turn assistant">
      <TurnMeta ms={done ? message.ms : undefined} sources={done ? citations.length : undefined} live={!done} />
      <div className={`answer ${done ? 'is-done' : 'is-writing'}`}>
        <Markdown blocks={blocks} citations={citations} onCite={onOpenSources} />
      </div>
      {done && (
        <div className="modules">
          {insights.figures.length >= 2 && <Figures figures={insights.figures} citations={citations} onCite={onOpenSources} />}
          <Evidence insights={insights} onCite={onOpenSources} />
        </div>
      )}
      {done && (
        <div className="turn-actions">
          <button type="button" className="icon-btn" onClick={() => void copy()} aria-label="Copy answer with sources" data-tip={copied ? 'Copied' : 'Copy'}>
            {copied ? <Check size={15} /> : <Copy size={15} />}
          </button>
          <button type="button" className="icon-btn" onClick={() => onOpenSources()} aria-label="Open sources panel" data-tip="Sources">
            <PanelRight size={15} />
          </button>
          <span className="grounded-pill">
            <Gauge size={13} /> Grounded in {insights.documents.length} document{insights.documents.length === 1 ? '' : 's'}
          </span>
        </div>
      )}
      {done && latest && (
        <div className="remix" aria-label="Ask a variation">
          <span className="remix-label">Go deeper</span>
          {remixes(base, insights).map(({ icon: Icon, label, prompt, keepAttachment }) => (
            <button type="button" key={label} className="chip" disabled={busy} onClick={() => onAsk(prompt, base, keepAttachment)}>
              <Icon size={13} />
              {label}
            </button>
          ))}
        </div>
      )}
    </article>
  )
}

function TurnMeta({ ms, sources, live }: { ms?: number; sources?: number; live?: boolean }) {
  return (
    <header className="turn-meta">
      <span className={`turn-avatar ${live ? 'live' : ''}`}>
        <GomlMark size={18} />
      </span>
      <span className="turn-name">goML Assistant</span>
      {live && <span className="turn-dim shimmer-text">Writing…</span>}
      {ms !== undefined && <span className="turn-dim">{(ms / 1000).toFixed(1)}s</span>}
      {sources !== undefined && (
        <span className="turn-dim">
          {sources} source{sources === 1 ? '' : 's'}
        </span>
      )}
    </header>
  )
}
