import type { CSSProperties, ReactNode } from 'react'
import { ArrowUpRight, CalendarDays, HeartPulse, Laptop, Paperclip, Plane } from 'lucide-react'
import type { Policy } from '../lib/api'
import { GomlMark } from './Logo'

const SUGGESTIONS = [
  { icon: CalendarDays, label: 'Leave policy', prompt: 'How does our leave policy work?' },
  { icon: Plane, label: 'Travel guidelines', prompt: 'What are our travel guidelines?' },
  { icon: HeartPulse, label: 'Benefits', prompt: 'Where can I find information about benefits?' },
  { icon: Laptop, label: 'Device rules', prompt: 'What are the rules for using company devices?' },
]

function greeting() {
  const hour = new Date().getHours()
  return hour < 5 ? 'Working late' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
}

const angle = (deg: number) => ({ '--a': `${deg}deg` }) as CSSProperties

/** Each satellite on the orbit is one indexed document. */
function Orbit({ policies }: { policies: Policy[] }) {
  const inner = policies.slice(0, 4)
  const outer = policies.slice(4, 10)
  return (
    <div className={`orbit ${policies.length ? '' : 'empty'}`} aria-hidden="true">
      <div className="orbit-glow" />
      <div className="orbit-ring r1">
        {inner.map((policy, index) => (
          <span key={policy.id} className="sat" style={angle((360 / inner.length) * index)} title={policy.filename} />
        ))}
      </div>
      <div className="orbit-ring r2">
        {outer.map((policy, index) => (
          <span key={policy.id} className="sat small" style={angle((360 / outer.length) * index + 20)} />
        ))}
      </div>
      <div className="orbit-ring r3" />
      <div className="orbit-core">
        <GomlMark size={46} />
      </div>
    </div>
  )
}

type Props = { policies: Policy[]; connected: boolean; composer: ReactNode; onPick: (prompt: string) => void; onAttach: () => void }

export function Home({ policies, connected, composer, onPick, onAttach }: Props) {
  const ready = connected && policies.length > 0
  return (
    <div className="home">
      <Orbit policies={policies} />
      <h1 className="home-title">
        <span className="greet">{greeting()}.</span>
        <span className="ask">What can I find for you?</span>
      </h1>
      <div className="home-composer">{composer}</div>
      {connected && policies.length === 0 ? (
        <button type="button" className="empty-kb" onClick={onAttach}>
          <span className="empty-kb-icon">
            <Paperclip size={16} />
          </span>
          <span>
            <strong>The policy library is being prepared</strong>
            <small>Meanwhile, attach a file and ask about it.</small>
          </span>
          <ArrowUpRight size={16} />
        </button>
      ) : (
        <div className="suggestions">
          {SUGGESTIONS.map(({ icon: Icon, label, prompt }) => (
            <button type="button" key={prompt} className="suggestion" onClick={() => onPick(prompt)} disabled={!ready}>
              <Icon size={16} className="suggestion-icon" />
              <span className="suggestion-label">{label}</span>
              <ArrowUpRight size={16} className="suggestion-go" />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
