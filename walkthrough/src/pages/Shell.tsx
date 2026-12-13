import type { ReactNode } from 'react'

/** Product name: the red pen of the inspector + walking the model. Chosen 2026-12-13. */
export const BRAND = 'Redwalk'

export function Shell({ children, crumbs, actions }: { children: ReactNode; crumbs?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex h-full flex-col bg-film text-graphite" dir="rtl">
      <header className="flex shrink-0 items-center gap-3 bg-graphite px-4 py-2 text-sheet">
        <a href="#/" className="flex items-center gap-2" aria-label={`${BRAND}, לכל הפרויקטים`}>
          <Mark />
          <span dir="ltr" className="font-display text-[1.9rem] leading-none tracking-wide">
            <span className="text-[#ff4d63]">Red</span>walk
          </span>
        </a>
        {crumbs && <span className="text-white/35">/</span>}
        <div className="min-w-0 flex-1 truncate text-sm">{crumbs}</div>
        <div className="flex items-center gap-2">{actions}</div>
        <a href="#/settings" className="rounded-tool px-3 py-1.5 text-sm text-white/75 hover:bg-white/10 hover:text-white">הגדרות וקטלוג</a>
      </header>
      <div className="min-h-0 flex-1 overflow-auto">{children}</div>
    </div>
  )
}

/** Brand mark: a red-pen circle around a plan corner. The red pen is the product's one loud colour. */
export function Mark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <path d="M5 27V6h22" fill="none" stroke="currentColor" strokeWidth="3.2" />
      <path d="M13 13v14" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="M24.8 17.6c.6 4.4-2.4 7.9-6.6 8.2-4.3.3-7.6-2.6-7.6-6.6 0-4 3.4-7.1 7.4-7 3.1.1 5.6 1.8 6.4 4.4" fill="none" stroke="#e0283f" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  )
}

export const button = 'whitespace-nowrap rounded-tool px-4 py-2 text-sm font-medium transition-colors disabled:opacity-40'
export const primary = `${button} bg-graphite text-sheet hover:bg-black`
/** The one main action on a screen. */
export const accent = `${button} bg-survey font-semibold text-graphite hover:bg-survey-deep`
export const ghost = `${button} text-graphite ring-1 ring-inset ring-rule hover:bg-black/[0.04]`
export const input = 'w-full rounded-tool bg-sheet px-3 py-2 text-sm outline-none ring-1 ring-rule focus:ring-2 focus:ring-ink'
export const card = 'rounded-tool border border-rule bg-sheet'
