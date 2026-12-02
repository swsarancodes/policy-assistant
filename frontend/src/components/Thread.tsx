import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowDown, FileText } from 'lucide-react'
import { formatBytes } from '../lib/api'
import type { Chat } from '../lib/storage'
import { AnswerCanvas, StreamingAnswer } from './AnswerCanvas'
import { ThinkingTrace } from './ThinkingTrace'

type Props = {
  chat: Chat
  pendingStartedAt: number | null
  pendingAttachment: string | null
  freshId: string | null
  busy: boolean
  dock: ReactNode
  banner: ReactNode
  onRevealed: () => void
  onOpenSources: (messageId: string, focus?: number) => void
  /** `fromMessageId` is the user question whose attachment should be re-sent, if any. */
  onAsk: (text: string, base: string, fromMessageId: string | null) => void
  onRetry: (messageId: string) => void
  onAttach: () => void
  onRephrase: (text: string) => void
  onStop: () => void
  /** The answer being revealed. Once `messageId` is set the finished message is held back until the reveal catches up. */
  partial: { text: string; messageId: string | null } | null
  onStreamed: () => void
}

export function Thread(props: Props) {
  const { chat, pendingStartedAt, freshId, busy } = props
  const scroller = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const stick = useRef(true)
  const lastTop = useRef(0)
  const [atBottom, setAtBottom] = useState(true)

  // Follow the conversation as it grows, unless the reader has scrolled up.
  useEffect(() => {
    const el = scroller.current
    const inner = content.current
    if (!el || !inner) return
    const observer = new ResizeObserver(() => {
      if (stick.current) el.scrollTop = el.scrollHeight
    })
    observer.observe(inner)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useLayoutEffect(() => {
    const el = scroller.current
    if (!el) return
    stick.current = true
    el.scrollTop = el.scrollHeight
  }, [chat.id])

  useEffect(() => {
    const el = scroller.current
    if (!el) return
    stick.current = true
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
  }, [chat.messages.length, pendingStartedAt])

  // Programmatic scrolls only move down, so an upward move means the reader scrolled away.
  function onScroll() {
    const el = scroller.current
    if (!el) return
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < 96
    if (near) stick.current = true
    else if (el.scrollTop < lastTop.current - 2) stick.current = false
    lastTop.current = el.scrollTop
    setAtBottom(near || stick.current)
  }

  // For each message, the user question it answers (and that question's original wording).
  const asked = chat.messages.reduce<{ id: string | null; question: string; base: string }[]>((acc, message, index) => {
    const previous = acc[index - 1] ?? { id: null, question: '', base: '' }
    acc.push(message.role === 'user' ? { id: message.id, question: message.text, base: message.base ?? message.text } : previous)
    return acc
  }, [])

  return (
    <>
      <div className="scroller" ref={scroller} onScroll={onScroll}>
        <div className="thread" ref={content} aria-live="polite">
          {props.banner}
          {chat.messages.map((message, index) => {
            if (props.partial?.messageId === message.id) return null
            if (message.role === 'user') {
              return (
                <div className="turn user" key={message.id}>
                  {message.attachment && (
                    <div className="bubble-file">
                      <span className="attach-icon">
                        <FileText size={14} />
                      </span>
                      <span>
                        <strong>{message.attachment.name}</strong>
                        <small>{formatBytes(message.attachment.size)} · attached to this question</small>
                      </span>
                    </div>
                  )}
                  <div className="bubble">{message.text}</div>
                </div>
              )
            }
            const isLatest = index === chat.messages.length - 1
            const origin = asked[index]
            return (
              <AnswerCanvas
                key={message.id}
                message={message}
                question={origin.question}
                base={origin.base}
                animate={message.id === freshId}
                latest={isLatest && pendingStartedAt === null}
                busy={busy}
                onRevealed={props.onRevealed}
                onOpenSources={(focus) => props.onOpenSources(message.id, focus)}
                onAsk={(text, base, keepAttachment) => props.onAsk(text, base, keepAttachment ? origin.id : null)}
                onRetry={() => props.onRetry(message.id)}
                onAttach={props.onAttach}
                onRephrase={props.onRephrase}
              />
            )
          })}
          {props.partial && <StreamingAnswer text={props.partial.text} finished={props.partial.messageId !== null} onCaughtUp={props.onStreamed} />}
          {pendingStartedAt !== null && !props.partial && <ThinkingTrace startedAt={pendingStartedAt} attachment={props.pendingAttachment} onStop={props.onStop} />}
        </div>
      </div>
      <div className="dock">
        {!atBottom && (
          <button
            type="button"
            className="to-bottom"
            aria-label="Scroll to latest"
            onClick={() => scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' })}
          >
            <ArrowDown size={15} />
          </button>
        )}
        {props.dock}
        <p className="dock-note">Check important details against the cited source</p>
      </div>
    </>
  )
}
