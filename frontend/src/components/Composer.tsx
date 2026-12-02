import { useLayoutEffect, type FormEvent, type RefObject } from 'react'
import { ArrowUp, BookOpen, FileText, Paperclip, Square, X } from 'lucide-react'
import { formatBytes } from '../lib/api'

type Props = {
  value: string
  onChange: (value: string) => void
  onSubmit: () => void
  onStop: () => void
  onAttach: () => void
  onRemoveAttachment: () => void
  attachment: File | null
  busy: boolean
  blocked: string | null
  hasKnowledge: boolean
  inputRef: RefObject<HTMLTextAreaElement | null>
  variant: 'hero' | 'dock'
}

const MAX = 4000

export function Composer(props: Props) {
  const { value, onChange, onSubmit, onStop, onAttach, attachment, busy, blocked, hasKnowledge, inputRef, variant } = props
  useLayoutEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`
  }, [value, inputRef])

  function submit(event: FormEvent) {
    event.preventDefault()
    onSubmit()
  }

  const canSend = !!value.trim() && !busy && !blocked && (hasKnowledge || !!attachment)
  const placeholder =
    blocked ??
    (attachment
      ? `Ask about ${attachment.name}…`
      : !hasKnowledge
        ? 'Attach a document and ask about it…'
        : variant === 'hero'
          ? 'Ask anything about your company policies…'
          : 'Ask a follow-up…')

  return (
    <form className={`composer ${variant}`} onSubmit={submit}>
      <div className="composer-glow" aria-hidden="true" />
      {attachment && (
        <div className="attach-row">
          <div className="attach-chip">
            <span className="attach-icon">
              <FileText size={15} />
            </span>
            <span className="attach-copy">
              <strong>{attachment.name}</strong>
              <small>{formatBytes(attachment.size)} · used for this question only, not saved</small>
            </span>
            <button type="button" className="icon-btn tiny" onClick={props.onRemoveAttachment} aria-label={`Remove ${attachment.name}`} disabled={busy}>
              <X size={13} />
            </button>
          </div>
        </div>
      )}
      <textarea
        ref={inputRef}
        aria-label="Ask a question"
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault()
            if (canSend) onSubmit()
          }
        }}
        rows={1}
        maxLength={MAX}
      />
      <div className="composer-bar">
        <button type="button" className="icon-btn" onClick={onAttach} aria-label="Attach a document to this question" data-tip="Attach a file" disabled={busy}>
          <Paperclip size={16} />
        </button>
        {hasKnowledge && (
          <span className="scope-pill" title="Answers are grounded in your company's policy documents">
            <BookOpen size={12} />
            Company policies
          </span>
        )}
        <span className="composer-spacer" />
        {value.length > MAX - 500 && (
          <span className={`count ${value.length >= MAX ? 'over' : ''}`}>
            {value.length}/{MAX}
          </span>
        )}
        {busy ? (
          <button type="button" className="send stop" onClick={onStop} aria-label="Stop answering">
            <Square size={12} fill="currentColor" />
          </button>
        ) : (
          <button type="submit" className="send" disabled={!canSend} aria-label="Send question">
            <ArrowUp size={17} strokeWidth={2.4} />
          </button>
        )}
      </div>
    </form>
  )
}
