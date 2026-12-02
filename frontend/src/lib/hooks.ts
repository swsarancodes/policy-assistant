import { useEffect, useRef, useState } from 'react'

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Progressively reveals a finished answer so it reads as it is being composed.
 * Cuts at word boundaries so citations like "[2]" never appear half-typed.
 * If `enabled` turns off mid-way, the full text is shown immediately.
 */
export function useReveal(text: string, enabled: boolean, onDone?: () => void) {
  const [count, setCount] = useState(() => (enabled && !reducedMotion() ? 0 : text.length))
  const done = useRef(onDone)
  useEffect(() => {
    done.current = onDone
  })
  const animating = enabled && count < text.length
  useEffect(() => {
    if (!animating) return
    const start = performance.now()
    // Word by word at a natural pace: about 45 words a second, and never longer than 2.5 seconds.
    const duration = Math.min(2500, Math.max(400, (text.split(/\s+/).length / 45) * 1000))
    let frame = 0
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration)
      setCount(Math.ceil((1 - (1 - progress) ** 1.6) * text.length))
      if (progress < 1) frame = requestAnimationFrame(tick)
      else done.current?.()
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [animating, text])
  if (!animating) return { visible: text, done: true }
  const cut = text.lastIndexOf(' ', count)
  return { visible: text.slice(0, cut > 0 ? cut : count), done: false }
}

/** Milliseconds elapsed since `startedAt` (a performance.now() timestamp), updated ten times a second. */
export function useElapsed(startedAt: number) {
  const [elapsed, setElapsed] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => setElapsed(performance.now() - startedAt), 100)
    return () => clearInterval(timer)
  }, [startedAt])
  return elapsed
}

const WORD = /\s*\S+/y

function advanceWords(text: string, from: number, count: number) {
  WORD.lastIndex = from
  let at = from
  for (let i = 0; i < count; i++) {
    const match = WORD.exec(text)
    if (!match) break
    at = WORD.lastIndex
  }
  return at
}

/**
 * Releases `target` word by word. It keeps a steady pace of about 45 words a second and speeds up when a lot of text
 * has arrived at once, so a full answer never takes more than about 2.5 seconds to appear.
 * Once `finished` and everything is shown, `onCaughtUp` fires once.
 */
export function useSmoothText(target: string, finished: boolean, onCaughtUp: () => void) {
  const [shown, setShown] = useState(() => (reducedMotion() ? target.length : 0))
  const state = useRef({ target, finished, onCaughtUp, at: shown, carry: 0, fired: false })
  useEffect(() => {
    Object.assign(state.current, { target, finished, onCaughtUp })
  })
  useEffect(() => {
    let frame = 0
    let last = performance.now()
    const tick = (now: number) => {
      const s = state.current
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      if (s.at > s.target.length) {
        s.at = s.target.length
        setShown(s.at)
      }
      if (s.at < s.target.length) {
        const backlog = s.target.slice(s.at).split(/\s+/).filter(Boolean).length
        s.carry += Math.max(45, backlog / 2.5) * dt
        const whole = Math.floor(s.carry)
        if (whole) {
          s.carry -= whole
          s.at = advanceWords(s.target, s.at, whole)
          setShown(s.at)
        }
      } else if (s.finished && !s.fired) {
        s.fired = true
        s.onCaughtUp()
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [])
  return target.slice(0, shown)
}
