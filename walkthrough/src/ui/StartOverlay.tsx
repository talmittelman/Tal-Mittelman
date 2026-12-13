import type { ReactNode } from 'react'
import { isTouch, useTour } from '../store/useTour'

/** The card over the 3D view before the tour starts. */
export function StartOverlay({ kicker = 'Virtual walkthrough', title, children }: { kicker?: string; title: string; children?: ReactNode }) {
  const start = useTour((s) => s.start)
  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center bg-gradient-to-b from-black/30 to-black/70 p-6 backdrop-blur-[2px]">
      <div className="max-w-md rounded-2xl border border-white/15 bg-black/60 p-7 text-center shadow-2xl backdrop-blur-xl">
        <p className="mb-1 text-xs tracking-[0.2em] opacity-60">{kicker}</p>
        <h1 className="mb-4 text-2xl font-semibold">{title}</h1>
        {children ?? (
          <p className="mb-5 leading-relaxed opacity-80">Walk the property as if it were already built, and switch between construction stages.</p>
        )}
        <ul className="mb-6 space-y-1 text-sm opacity-75">
          <li>{isTouch ? 'Tap' : 'Click'} the floor to walk there</li>
          <li>Drag to look around</li>
          <li>{isTouch ? 'Joystick' : 'W A S D or arrow keys'} to walk freely</li>
          <li>Click a room on the map to jump there</li>
        </ul>
        <button onClick={start} className="rounded-full bg-action px-8 py-3 text-base font-semibold text-on-action shadow-lg transition hover:bg-white active:scale-95">
          Enter the property
        </button>
      </div>
    </div>
  )
}
