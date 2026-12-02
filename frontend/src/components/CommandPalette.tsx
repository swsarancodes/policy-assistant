import { useEffect, useMemo, useRef, useState } from 'react'
import { CornerDownLeft, Search, Sparkles } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

export type Command = { id: string; group: string; label: string; hint?: string; icon: LucideIcon; run: () => void }

type Props = { commands: Command[]; onClose: () => void; onAsk?: (question: string) => void }

export function CommandPalette({ commands, onClose, onAsk }: Props) {
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const results = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean)
    const matches = commands.filter((command) => {
      const haystack = `${command.group} ${command.label}`.toLowerCase()
      return words.every((word) => haystack.includes(word))
    })
    const text = query.trim()
    if (!onAsk || text.length < 3) return matches
    // Filtering stays the default action; asking is offered last unless nothing else matches.
    const ask: Command = { id: 'ask-query', group: 'Ask goML', label: `“${text}”`, hint: 'Ask', icon: Sparkles, run: () => onAsk(text) }
    return [...matches, ask]
  }, [commands, query, onAsk])

  const selected = Math.min(index, Math.max(0, results.length - 1))

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${selected}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [selected])

  function run(command: Command | undefined) {
    if (!command) return
    onClose()
    command.run()
  }

  return (
    <div className="palette-backdrop" onMouseDown={onClose}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="Command palette" onMouseDown={(event) => event.stopPropagation()}>
        <div className="palette-input">
          <Search size={16} />
          <input
            ref={inputRef}
            value={query}
            placeholder="Search chats, ask a question, or run a command…"
            aria-label="Search commands"
            aria-controls="palette-list"
            aria-activedescendant={results[selected] ? `cmd-${results[selected].id}` : undefined}
            onChange={(event) => {
              setQuery(event.target.value)
              setIndex(0)
            }}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') {
                event.preventDefault()
                setIndex((selected + 1) % Math.max(1, results.length))
              } else if (event.key === 'ArrowUp') {
                event.preventDefault()
                setIndex((selected - 1 + results.length) % Math.max(1, results.length))
              } else if (event.key === 'Enter') {
                event.preventDefault()
                run(results[selected])
              } else if (event.key === 'Escape') {
                event.preventDefault()
                onClose()
              }
            }}
          />
          <kbd>esc</kbd>
        </div>
        <div className="palette-list" id="palette-list" role="listbox" ref={listRef}>
          {results.length === 0 && <div className="palette-empty">No matches for “{query}”</div>}
          {results.map((command, i) => {
            const header = i === 0 || results[i - 1].group !== command.group ? command.group : null
            const Icon = command.icon
            return (
              <div key={command.id}>
                {header && <div className="palette-group">{header}</div>}
                <div
                  id={`cmd-${command.id}`}
                  role="option"
                  aria-selected={i === selected}
                  data-index={i}
                  className={`palette-item ${i === selected ? 'selected' : ''}`}
                  onMouseMove={() => i !== selected && setIndex(i)}
                  onClick={() => run(command)}
                >
                  <Icon size={15} />
                  <span>{command.label}</span>
                  {command.hint && <span className="palette-hint">{command.hint}</span>}
                  {i === selected && <CornerDownLeft size={13} className="palette-enter" />}
                </div>
              </div>
            )
          })}
        </div>
        <footer className="palette-foot">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> navigate
          </span>
          <span>
            <kbd>↵</kbd> select
          </span>
          <span className="palette-brand">goML</span>
        </footer>
      </div>
    </div>
  )
}
