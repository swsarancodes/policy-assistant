import { useEffect, useRef, useState, type PointerEvent } from 'react'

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
    const duration = Math.min(2200, Math.max(650, text.length * 5))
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

/** Tracks the pointer inside an element through CSS variables for spotlight hover effects. */
export function spotlight(event: PointerEvent<HTMLElement>) {
  const rect = event.currentTarget.getBoundingClientRect()
  event.currentTarget.style.setProperty('--mx', `${event.clientX - rect.left}px`)
  event.currentTarget.style.setProperty('--my', `${event.clientY - rect.top}px`)
}
