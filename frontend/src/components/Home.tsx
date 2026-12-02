import type { CSSProperties, ReactNode } from 'react'
import { ArrowUpRight, CalendarDays, HeartPulse, Laptop, Paperclip, Plane } from 'lucide-react'
import type { Policy } from '../lib/api'
import { spotlight } from '../lib/hooks'
import { GomlMark } from './Logo'

const SUGGESTIONS = [
  { icon: CalendarDays, title: 'Time off', prompt: 'How does our leave policy work?' },
  { icon: Plane, title: 'Travel', prompt: 'What are our travel guidelines?' },
  { icon: HeartPulse, title: 'Benefits', prompt: 'Where can I find information about benefits?' },
  { icon: Laptop, title: 'Devices & security', prompt: 'What are the rules for using company devices?' },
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
      <div className="home-eyebrow">
        <span className="corner" aria-hidden="true" />
        goML policy assistant
      </div>
      <h1 className="home-title">
        <span className="greet">{greeting()}.</span>
        <span className="ask">What can I find for you?</span>
      </h1>
      <p className="home-sub">Grounded answers from your company policies. Every claim links back to the passage it came from.</p>
      <div className="home-composer">{composer}</div>
      {connected && policies.length === 0 ? (
        <button type="button" className="empty-kb" onClick={onAttach} onPointerMove={spotlight}>
          <span className="empty-kb-icon">
            <Paperclip size={18} />
          </span>
          <span>
            <strong>Company policies are being prepared</strong>
            <small>Meanwhile, attach a PDF, DOCX, TXT or Markdown file and ask about it. Files are used for your question only.</small>
          </span>
          <ArrowUpRight size={16} />
        </button>
      ) : (
        <div className="suggestions">
          {SUGGESTIONS.map(({ icon: Icon, title, prompt }, index) => (
            <button
              type="button"
              key={prompt}
              className="suggestion"
              onClick={() => onPick(prompt)}
              onPointerMove={spotlight}
              disabled={!ready}
              style={{ animationDelay: `${120 + index * 60}ms` }}
            >
              <span className="suggestion-icon">
                <Icon size={16} />
              </span>
              <span className="suggestion-copy">
                <small>{title}</small>
                <span>{prompt}</span>
              </span>
              <ArrowUpRight size={15} className="suggestion-go" />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
