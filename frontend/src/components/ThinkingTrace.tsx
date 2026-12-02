import { Square } from 'lucide-react'
import { useElapsed } from '../lib/hooks'
import { GomlMark } from './Logo'

// A 3×3 field sweeping diagonally. Delays are set per cell so the wave reads as one
// gesture rather than nine independent blinks. Matches the backend pipeline, which
// does not report progress, so the copy advances on a timer and the last phrase holds.
const CELLS = [0, 0.14, 0.28, 0.42, 0.56, 0.7, 0.84, 0.98, 1.12]

const PHASES = [
  { at: 0, label: 'Thinking' },
  { at: 1.6, label: 'Reading the context' },
  { at: 4.2, label: 'Connecting the details' },
  { at: 7.4, label: 'Forming a response' },
]

function phase(seconds: number, attachment: string | null) {
  if (attachment && seconds >= 1.6 && seconds < 4.2) return `Reading ${attachment}`
  return PHASES.reduce((current, item) => (seconds >= item.at ? item : current), PHASES[0]).label
}

function formatElapsed(ms: number) {
  const total = Math.max(0, ms) / 1000
  const minutes = Math.floor(total / 60)
  const seconds = (total % 60).toFixed(1)
  return minutes > 0 ? `${minutes}m ${seconds}s` : `${seconds}s`
}

export function ThinkingTrace({ startedAt, attachment, onStop }: { startedAt: number; attachment: string | null; onStop: () => void }) {
  const elapsed = useElapsed(startedAt)
  const label = phase(elapsed / 1000, attachment)
  return (
    <article className="turn assistant">
      <header className="turn-meta">
        <span className="turn-avatar live">
          <GomlMark size={18} />
        </span>
        <span className="turn-name">goML Assistant</span>
      </header>
      <div className="thinking" role="status" aria-label={`${label}, in progress`}>
        <span className="thinking-grid" aria-hidden="true">
          {CELLS.map((delay) => (
            <span key={delay} style={{ animationDelay: `${delay}s` }} />
          ))}
        </span>
        <span className="thinking-label">
          <span key={label}>{label}</span>
        </span>
        <span className="thinking-time mono" aria-hidden="true">
          {formatElapsed(elapsed)}
        </span>
        <button type="button" className="ghost-btn thinking-stop" onClick={onStop}>
          <Square size={10} fill="currentColor" /> Stop
        </button>
        <span className="thinking-track" aria-hidden="true" />
      </div>
      <div className="skeleton" aria-hidden="true">
        <span style={{ width: '92%' }} />
        <span style={{ width: '78%' }} />
        <span style={{ width: '64%' }} />
      </div>
    </article>
  )
}
