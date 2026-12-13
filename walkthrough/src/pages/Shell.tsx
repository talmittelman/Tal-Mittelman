import type { ReactNode } from 'react'

/** Product name: the red pen of the inspector + walking the model. Chosen 2026-12-13. Look: "Report grade" (design/tokens.json). */
export const BRAND = 'Redwalk'

export function Shell({ children, crumbs, actions }: { children: ReactNode; crumbs?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex h-full flex-col bg-canvas text-ink" dir="ltr">
      <header className="flex shrink-0 items-center gap-3 border-b border-line bg-panel px-4 py-2.5 text-ink">
        <a href="#/" className="flex items-center gap-2" aria-label={`${BRAND}, All projects`}>
          <Mark />
          <span className="font-display text-[1.45rem] font-semibold leading-none">
            Redwalk
          </span>
        </a>
        {crumbs && <span className="text-line-strong">/</span>}
        <div className="min-w-0 flex-1 truncate text-sm">{crumbs}</div>
        <div className="flex items-center gap-2">{actions}</div>
        <a href="#/settings" className="rounded-control px-3 py-1.5 text-sm text-muted hover:bg-black/[0.05] hover:text-ink">Settings</a>
      </header>
      <div className="min-h-0 flex-1 overflow-auto">{children}</div>
    </div>
  )
}

/** Brand mark: a plan corner with the inspector's ring around one spot. */
export function Mark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <path d="M5 27V6h22" fill="none" stroke="currentColor" strokeWidth="3.2" />
      <path d="M13 13v14" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="M24.8 17.6c.6 4.4-2.4 7.9-6.6 8.2-4.3.3-7.6-2.6-7.6-6.6 0-4 3.4-7.1 7.4-7 3.1.1 5.6 1.8 6.4 4.4" fill="none" stroke="var(--color-critical)" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  )
}

export const button = 'inline-flex min-h-11 items-center justify-center whitespace-nowrap rounded-button px-4 py-2 text-sm font-bold transition-colors disabled:opacity-40'
export const primary = `${button} bg-ink text-surface hover:bg-black`
/** The one main action on a screen. */
export const accent = `${button} bg-action text-on-action shadow-[0_4px_14px_-4px_rgb(14_107_80/0.45)] hover:bg-action-hover`
export const ghost = `${button} bg-surface text-ink ring-1 ring-inset ring-line-strong hover:bg-panel`
export const input = 'w-full min-h-11 rounded-control bg-surface px-3 py-2 text-base outline-none ring-1 ring-line-strong focus:ring-2 focus:ring-focus'
export const card = 'rounded-button border border-line bg-surface'
/** Selected / unselected state for chips and segmented toggles. */
export const chipOn = 'bg-action-soft font-bold text-on-action-soft ring-action-soft'
export const chipOff = 'bg-surface text-ink ring-line hover:bg-panel'
