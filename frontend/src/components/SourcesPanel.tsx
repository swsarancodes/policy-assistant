import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, FileText, Quote, X } from 'lucide-react'
import { analyze, fileKind, keyTerms } from '../lib/answer'
import type { Message } from '../lib/storage'

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function highlight(text: string, terms: string[]): ReactNode {
  if (!terms.length) return text
  const pattern = new RegExp(`\\b(${terms.map(escapeRegExp).join('|')})`, 'gi')
  return text.split(pattern).map((part, index) => (index % 2 === 1 ? <mark key={index}>{part}</mark> : part))
}

type Props = { message: Message; question: string; focus?: number; onClose: () => void }

export function SourcesPanel({ message, question, focus, onClose }: Props) {
  const citations = useMemo(() => message.citations ?? [], [message.citations])
  const insights = useMemo(() => analyze(message.text, citations), [message.text, citations])
  const terms = useMemo(() => keyTerms(question), [question])
  const [expanded, setExpanded] = useState<Set<number>>(() => new Set(focus ? [focus] : []))
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!focus) return
    const card = listRef.current?.querySelector<HTMLElement>(`[data-source="${focus}"]`)
    card?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    card?.classList.remove('flash')
    void card?.offsetWidth
    card?.classList.add('flash')
  }, [focus, message.id])

  function toggle(n: number) {
    setExpanded((current) => {
      const next = new Set(current)
      if (next.has(n)) next.delete(n)
      else next.add(n)
      return next
    })
  }

  return (
    <aside className="sources" aria-label="Sources">
      <header className="sources-head">
        <div>
          <span className="module-label">
            <span className="corner" aria-hidden="true" />
            Sources
          </span>
          <h2>{citations.length} cited passage{citations.length === 1 ? '' : 's'}</h2>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close sources">
          <X size={16} />
        </button>
      </header>
      <div className="sources-q">
        <Quote size={13} />
        <span>{question}</span>
      </div>
      {terms.length > 0 && (
        <div className="sources-terms">
          <span>Matched terms</span>
          {terms.map((term) => (
            <mark key={term}>{term}</mark>
          ))}
        </div>
      )}
      <div className="sources-list" ref={listRef}>
        {insights.sources.map(({ citation, refs, statements }) => {
          const open = expanded.has(citation.number) || citation.excerpt.length < 420
          return (
            <section className={`source-card ${citation.number === focus ? 'focused' : ''}`} key={citation.number} data-source={citation.number}>
              <header>
                <span className="ev-n">{citation.number}</span>
                <div className="source-title">
                  <strong>
                    <FileText size={13} /> {citation.filename}
                  </strong>
                  <small>
                    {citation.source === 'attachment' && <em className="attached-tag">Your attachment</em>}
                    {fileKind(citation.filename)} · {citation.page ? `Page ${citation.page}` : 'No page numbers'} · cited {refs}×
                  </small>
                </div>
              </header>
              {statements.length > 0 && (
                <div className="supports">
                  <span>Supports</span>
                  <ul>
                    {statements.slice(0, 3).map((statement) => (
                      <li key={statement}>{statement}</li>
                    ))}
                  </ul>
                </div>
              )}
              <blockquote className={`excerpt ${open ? 'open' : ''}`}>{highlight(citation.excerpt, terms)}</blockquote>
              {citation.excerpt.length >= 420 && (
                <button type="button" className="ghost-btn more" onClick={() => toggle(citation.number)} aria-expanded={open}>
                  <ChevronDown size={14} className={open ? 'flip' : undefined} />
                  {open ? 'Show less' : 'Show full passage'}
                </button>
              )}
            </section>
          )
        })}
      </div>
    </aside>
  )
}
