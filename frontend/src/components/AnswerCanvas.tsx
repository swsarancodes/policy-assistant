import { useMemo, useState } from 'react'
import { Check, ChevronRight, Copy, FileSearch, Info, Paperclip, RotateCcw, Sparkles } from 'lucide-react'
import { analyze, documentTitle, parseBlocks, plainAnswer } from '../lib/answer'
import type { Citation } from '../lib/api'
import { useReveal, useSmoothText } from '../lib/hooks'
import type { Message } from '../lib/storage'
import { GomlMark } from './Logo'
import { Markdown } from './Markdown'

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

export function AnswerCanvas(props: Props) {
  const { message, question, animate, busy, onRevealed, onOpenSources } = props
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

  if (message.general) {
    return (
      <article className="turn assistant">
        <TurnMeta />
        <div className="answer is-done">
          <Markdown blocks={blocks} citations={citations} onCite={onOpenSources} />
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
      <TurnMeta ms={done ? message.ms : undefined} live={!done} />
      <div className={`answer ${done ? 'is-done' : 'is-writing'}`}>
        <Markdown blocks={blocks} citations={citations} onCite={onOpenSources} />
      </div>
      {done && (
        <div className="turn-actions">
          <button type="button" className="sources-link" onClick={() => onOpenSources()}>
            <span className="sources-link-count">
              {citations.length} {citations.length === 1 ? 'source' : 'sources'}
            </span>
            <span className="sources-link-docs">{insights.documents.map((d) => (d.attached ? 'Your attachment' : documentTitle(d.filename))).join(', ')}</span>
            <ChevronRight size={14} />
          </button>
          <span className="composer-spacer" />
          <button type="button" className="icon-btn" onClick={() => void copy()} aria-label="Copy answer with sources" data-tip={copied ? 'Copied' : 'Copy'}>
            {copied ? <Check size={15} /> : <Copy size={15} />}
          </button>
        </div>
      )}
    </article>
  )
}

function TurnMeta({ ms, live }: { ms?: number; live?: boolean }) {
  return (
    <header className="turn-meta">
      <span className={`turn-avatar ${live ? 'live' : ''}`}>
        <GomlMark size={18} />
      </span>
      <span className="turn-name">goML Assistant</span>
      {live && <span className="turn-dim">Writing…</span>}
      {ms !== undefined && <span className="turn-dim">{(ms / 1000).toFixed(1)}s</span>}
    </header>
  )
}

/** The answer while it is being written, shown word by word. Citation chips appear as their markers do. */
export function StreamingAnswer({ text, finished, onCaughtUp }: { text: string; finished: boolean; onCaughtUp: () => void }) {
  const shown = useSmoothText(text, finished, onCaughtUp)
  const blocks = useMemo(() => parseBlocks(shown), [shown])
  const citations = useMemo(
    () =>
      [...new Set([...shown.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1])))].map(
        (n): Citation => ({ number: n, document_id: '', filename: '', page: null, excerpt: '', source: 'knowledge_base' }),
      ),
    [shown],
  )
  return (
    <article className="turn assistant">
      <TurnMeta />
      <div className={`answer ${finished && shown.length >= text.length ? 'is-done' : 'is-writing'}`}>
        <Markdown blocks={blocks} citations={citations} onCite={() => {}} />
      </div>
    </article>
  )
}
