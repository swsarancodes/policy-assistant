import { useElapsed } from '../lib/hooks'
import { GomlMark } from './Logo'

// The backend does not report progress, so the status advances on a timer and the last phrase holds.
const PHASES = [
  { at: 0, label: 'Searching the policy library' },
  { at: 2.5, label: 'Reading the relevant passages' },
  { at: 6, label: 'Writing the answer' },
]

function phase(seconds: number, attachment: string | null) {
  if (attachment && seconds >= 2.5 && seconds < 6) return `Reading ${attachment}`
  return PHASES.reduce((current, item) => (seconds >= item.at ? item : current), PHASES[0]).label
}

export function ThinkingTrace({ startedAt, attachment, onStop }: { startedAt: number; attachment: string | null; onStop: () => void }) {
  const elapsed = useElapsed(startedAt)
  const seconds = elapsed / 1000
  const label = phase(seconds, attachment)
  return (
    <article className="turn assistant">
      <header className="turn-meta">
        <span className="turn-avatar">
          <GomlMark size={18} />
        </span>
        <span className="turn-name">goML Assistant</span>
      </header>
      <div className="thinking" role="status" aria-label={`${label}, in progress`}>
        <span className="thinking-dot" aria-hidden="true" />
        <span className="thinking-label" key={label}>
          {label}
        </span>
        <span className="thinking-time" aria-hidden="true">
          {Math.floor(seconds)}s
        </span>
        <button type="button" className="thinking-stop" onClick={onStop}>
          Stop
        </button>
      </div>
    </article>
  )
}
