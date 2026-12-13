// A small floating window: drag it by its title bar anywhere on screen, and it remembers where
// it was put. The offset is stored per device, so the assistant opens where the user likes it.
import { useCallback, useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react'

const KEY = 'assistant-offset'
type Offset = { x: number; y: number }

const load = (): Offset => {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    return o && Number.isFinite(o.x) && Number.isFinite(o.y) ? o : { x: 0, y: 0 }
  } catch {
    return { x: 0, y: 0 }
  }
}

type Base = { left: number; top: number; width: number; area: { left: number; top: number; right: number; bottom: number } }

/** Where the window would sit with no offset, read from where it sits now. */
const baseOf = (el: HTMLElement, o: Offset): Base => {
  const r = el.getBoundingClientRect()
  // A fixed window (phone) moves over the whole screen; an absolute one stays over its canvas.
  const box = getComputedStyle(el).position === 'fixed' ? null : (el.offsetParent as HTMLElement | null)?.getBoundingClientRect()
  const area = box ? { left: box.left, top: box.top, right: box.right, bottom: box.bottom } : { left: 0, top: 0, right: innerWidth, bottom: innerHeight }
  return { left: r.left - o.x, top: r.top - o.y, width: r.width, area }
}

/** Keep the window inside the screen sideways, and its title bar (with its buttons) always in view. */
function clamp(o: Offset, b: Base): Offset {
  const a = b.area
  const x = Math.min(a.right - b.width - b.left, Math.max(a.left - b.left, o.x))
  const y = Math.min(a.bottom - 48 - b.top, Math.max(a.top - b.top, o.y))
  return { x: Math.round(x), y: Math.round(y) }
}

export function useFloating() {
  const ref = useRef<HTMLElement>(null)
  const [offset, setOffset] = useState<Offset>(load)
  const start = useRef<{ px: number; py: number; o: Offset; b: Base } | null>(null)
  const shown = useRef(offset)
  shown.current = offset

  // A window left off-screen (smaller screen, rotated phone) comes back into view.
  const settle = useCallback(() => {
    if (ref.current) setOffset(clamp(shown.current, baseOf(ref.current, shown.current)))
  }, [])
  useEffect(() => {
    settle()
    addEventListener('resize', settle)
    return () => removeEventListener('resize', settle)
  }, [settle])

  const handle = {
    onPointerDown: (e: RPointerEvent) => {
      if ((e.target as HTMLElement).closest('button') || e.button > 0 || !ref.current) return
      start.current = { px: e.clientX, py: e.clientY, o: offset, b: baseOf(ref.current, offset) }
      ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    },
    onPointerMove: (e: RPointerEvent) => {
      const s = start.current
      if (!s) return
      setOffset(clamp({ x: s.o.x + e.clientX - s.px, y: s.o.y + e.clientY - s.py }, s.b))
    },
    onPointerUp: () => {
      if (!start.current) return
      start.current = null
      setOffset((o) => (localStorage.setItem(KEY, JSON.stringify(o)), o))
    },
  }
  const reset = () => {
    localStorage.removeItem(KEY)
    setOffset({ x: 0, y: 0 })
  }
  return { ref, style: { transform: `translate(${offset.x}px, ${offset.y}px)` }, handle, moved: offset.x !== 0 || offset.y !== 0, reset, settle }
}
