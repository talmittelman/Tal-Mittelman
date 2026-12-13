import type { ReactNode } from 'react'
import { Settings } from 'lucide-react'

export const BRAND = 'סיור' // GUESS: working product name, easy to change here

/** The brand mark is a site inspection tag: the thing an inspector ties to a defect. */
export function TagMark({ className = 'h-7 w-auto' }: { className?: string }) {
  return (
    <svg viewBox="0 0 30 22" className={className} aria-hidden>
      <path d="M2 3a2 2 0 0 1 2-2h16.2a2 2 0 0 1 1.5.7l6.1 8a2 2 0 0 1 0 2.6l-6.1 8a2 2 0 0 1-1.5.7H4a2 2 0 0 1-2-2Z" fill="var(--color-tag)" />
      <circle cx="21.5" cy="11" r="2.4" fill="var(--color-sheet)" />
      <path d="M6.5 7.5h8M6.5 11h8M6.5 14.5h5" stroke="var(--color-ink)" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}

export function Shell({ children, crumbs, actions }: { children: ReactNode; crumbs?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex h-full flex-col bg-paper text-ink" dir="rtl">
      <header className="flex shrink-0 items-center gap-3 border-b border-line bg-sheet px-4 py-2.5">
        <a href="#/" className="flex items-center gap-2 font-semibold">
          <TagMark />
          <span className="text-lg font-bold tracking-tight">{BRAND}</span>
        </a>
        {crumbs && <span className="text-ink/30">/</span>}
        <div className="min-w-0 flex-1 truncate">{crumbs}</div>
        <div className="flex items-center gap-2">{actions}</div>
        <a href="#/settings" className="flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-sm text-ink/70 hover:bg-ink/5" aria-label="הגדרות וקטלוג">
          <Settings className="size-5" strokeWidth={1.75} aria-hidden />
          <span className="hidden sm:inline">הגדרות וקטלוג</span>
        </a>
      </header>
      <div className="min-h-0 flex-1 overflow-auto">{children}</div>
    </div>
  )
}

export const button = 'whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold transition active:scale-[0.97] disabled:opacity-40'
export const primary = `${button} bg-ink text-white hover:bg-[#0b1c36]`
export const accent = `${button} bg-tag text-ink hover:bg-tag-deep`
export const ghost = `${button} bg-sheet text-ink ring-1 ring-line hover:ring-ink/30`
export const input = 'w-full rounded-xl bg-sheet px-3 py-2 text-sm outline-none ring-1 ring-line focus:ring-2 focus:ring-ink'
export const card = 'rounded-2xl border border-line bg-sheet'
