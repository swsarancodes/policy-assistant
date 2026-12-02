import { Check, Database, FileText, Layers, PenLine, ScanSearch, Square } from 'lucide-react'
import { useElapsed } from '../lib/hooks'
import { GomlMark } from './Logo'

// Mirrors the backend pipeline: embed the question, search the policies (and read any attachment),
// keep the relevant passages, then generate a cited answer. The backend does not report progress,
// so stages advance on a timer and the last one stays active until it replies.
function stages(attachment: string | null) {
  return [
    { icon: ScanSearch, label: 'Understanding your question' },
    ...(attachment ? [{ icon: FileText, label: `Reading ${attachment}` }] : []),
    { icon: Database, label: 'Searching company policies' },
    { icon: Layers, label: 'Ranking the most relevant passages' },
    { icon: PenLine, label: 'Writing a cited answer' },
  ].map((stage, index, all) => ({ ...stage, at: index === 0 ? 0 : 400 + (index / (all.length - 1)) * 2900 }))
}

export function ThinkingTrace({ startedAt, attachment, onStop }: { startedAt: number; attachment: string | null; onStop: () => void }) {
  const elapsed = useElapsed(startedAt)
  const list = stages(attachment)
  const active = list.reduce((current, stage, index) => (elapsed >= stage.at ? index : current), 0)
  return (
    <article className="turn assistant" aria-live="polite">
      <header className="turn-meta">
        <span className="turn-avatar live">
          <GomlMark size={18} />
        </span>
        <span className="turn-name">goML Assistant</span>
        <span className="turn-dim mono">{(elapsed / 1000).toFixed(1)}s</span>
      </header>
      <div className="trace">
        <div className="trace-scan" aria-hidden="true" />
        <ol>
          {list.map(({ icon: Icon, label }, index) => {
            const state = index < active ? 'done' : index === active ? 'active' : 'todo'
            return (
              <li key={label} className={`trace-step ${state}`}>
                <span className="trace-icon">{state === 'done' ? <Check size={13} /> : <Icon size={13} />}</span>
                <span className={state === 'active' ? 'shimmer-text' : undefined}>{label}</span>
              </li>
            )
          })}
        </ol>
        <button type="button" className="ghost-btn trace-stop" onClick={onStop}>
          <Square size={11} fill="currentColor" /> Stop
        </button>
      </div>
      <div className="skeleton" aria-hidden="true">
        <span style={{ width: '92%' }} />
        <span style={{ width: '78%' }} />
        <span style={{ width: '64%' }} />
      </div>
    </article>
  )
}
