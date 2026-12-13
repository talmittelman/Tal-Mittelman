import type { ReactNode } from 'react'

export const BRAND = 'סיור' // GUESS: working product name, easy to change here

export function Shell({ children, crumbs, actions }: { children: ReactNode; crumbs?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex h-full flex-col bg-[#f6f4f0] text-[#1f2a37]" dir="rtl">
      <header className="flex shrink-0 items-center gap-3 border-b border-black/10 bg-white px-4 py-2.5">
        <a href="#/" className="flex items-center gap-2 font-semibold">
          <span className="grid size-8 place-items-center rounded-lg bg-[#1f2a37] text-sm text-[#ffcf8a]">3D</span>
          <span className="text-lg">{BRAND}</span>
        </a>
        {crumbs && <span className="text-black/30">/</span>}
        <div className="min-w-0 flex-1 truncate">{crumbs}</div>
        <div className="flex items-center gap-2">{actions}</div>
        <a href="#/settings" className="rounded-lg px-3 py-1.5 text-sm text-black/60 hover:bg-black/5">הגדרות וקטלוג</a>
      </header>
      <div className="min-h-0 flex-1 overflow-auto">{children}</div>
    </div>
  )
}

export const button = 'whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium transition disabled:opacity-40'
export const primary = `${button} bg-[#1f2a37] text-white hover:bg-black`
export const accent = `${button} bg-[#ffcf8a] text-black hover:bg-[#ffc26b]`
export const ghost = `${button} bg-black/[0.05] hover:bg-black/[0.09]`
export const input = 'w-full rounded-xl bg-white px-3 py-2 text-sm outline-none ring-1 ring-black/15 focus:ring-2 focus:ring-[#c8832b]'
export const card = 'rounded-2xl border border-black/10 bg-white shadow-sm'
