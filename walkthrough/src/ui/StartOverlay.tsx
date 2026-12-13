import type { ReactNode } from 'react'
import { isTouch, useTour } from '../store/useTour'

/** The card over the 3D view before the tour starts. */
export function StartOverlay({ kicker = 'סיור וירטואלי', title, children }: { kicker?: string; title: string; children?: ReactNode }) {
  const start = useTour((s) => s.start)
  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center bg-gradient-to-b from-black/30 to-black/70 p-6 backdrop-blur-[2px]">
      <div className="max-w-md rounded-2xl border border-white/15 bg-black/60 p-7 text-center shadow-2xl backdrop-blur-xl">
        <p className="mb-1 text-xs tracking-[0.2em] opacity-60">{kicker}</p>
        <h1 className="mb-4 text-2xl font-semibold">{title}</h1>
        {children ?? (
          <p className="mb-5 leading-relaxed opacity-80">הסתובבו בנכס כאילו הוא כבר בנוי, ועברו בין שלבי הבנייה.</p>
        )}
        <ul className="mb-6 space-y-1 text-sm opacity-75">
          <li>{isTouch ? 'הקשה' : 'לחיצה'} על הרצפה — הליכה לשם</li>
          <li>גרירה — הסתכלות מסביב</li>
          <li>{isTouch ? "ג'ויסטיק" : 'W A S D או חיצים'} — הליכה חופשית</li>
          <li>לחיצה על חדר במפה — קפיצה אליו</li>
        </ul>
        <button onClick={start} className="rounded-full bg-[#ffcf8a] px-8 py-3 text-base font-semibold text-black shadow-lg transition hover:bg-white active:scale-95">
          כניסה לנכס
        </button>
      </div>
    </div>
  )
}
