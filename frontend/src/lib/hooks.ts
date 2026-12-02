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
    // The answer has already arrived, so keep the reveal brief.
    const duration = Math.min(700, Math.max(250, text.length * 0.8))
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
