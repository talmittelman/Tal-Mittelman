// Client feedback as a panel beside the walk (Figma "Feedback (panel)"): the round, filters, the
// comments with their pin numbers, and the next step: a summary PDF or a new round.
import { useState } from 'react'
import type { Plan } from '../../data/plan'
import { optionName } from '../../project/options'
import { useApp } from '../../project/store'
import { PRO_FALLBACK, type Project } from '../../project/types'

const fmtDay = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
const chip = 'h-9 rounded-control px-3 text-sm ring-1 ring-inset transition-colors'

export function FeedbackPanel({ project, plan, focused, onShow, onClose, onNewRound }: { project: Project; plan: Plan; focused: string | null; onShow: (id: string) => void; onClose: () => void; onNewRound: () => void }) {
  const [filter, setFilter] = useState<'open' | 'done' | 'all'>('open')
  const [importUrl, setImportUrl] = useState('')
  const all = project.comments.map((c, i) => ({ c, n: i + 1 }))
  const open = all.filter(({ c }) => c.status !== 'done')
  const done = all.filter(({ c }) => c.status === 'done')
  const shown = filter === 'open' ? open : filter === 'done' ? done : all
  const links = project.links.filter((l) => !l.revoked)
  const last = links[0]
  const round = Math.max(1, links.length)
  const roomName = (id: string | null) => plan.rooms.find((r) => r.id === id)?.name ?? 'Outside the rooms'
  const setStatus = (id: string, status: 'open' | 'done') => useApp.getState().update(project.id, (p) => ({ ...p, comments: p.comments.map((x) => (x.id === id ? { ...x, status } : x)) }))

  return (
    <aside className="absolute inset-0 z-40 flex flex-col bg-surface md:static md:z-auto md:w-[380px] md:shrink-0 md:border-s md:border-line" aria-label="Feedback" onPointerDown={(e) => e.stopPropagation()}>
      <div className="flex items-start justify-between gap-3 px-5 pt-5">
        <h2 className="font-display text-[1.45rem] font-semibold leading-tight">Feedback</h2>
        <button onClick={onClose} className="grid size-8 place-items-center rounded-control text-lg text-muted hover:bg-panel hover:text-ink" aria-label="Close feedback">
          ✕
        </button>
      </div>
      <p className="px-5 pt-2 text-[13px] text-muted">
        {last ? `Round ${round}, ${last.label}. Link sent ${fmtDay(last.createdAt)}${last.received ? `, comments back ${fmtDay(last.received.at)}` : ', no reply yet'}.` : 'No client link yet. Present the design to start round 1.'}
      </p>
      <div className="flex gap-1.5 px-5 pt-4" role="tablist" aria-label="Filter comments">
        {(
          [
            ['open', `Open (${open.length})`],
            ['done', `Done (${done.length})`],
            ['all', `All (${all.length})`],
          ] as const
        ).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={filter === id} onClick={() => setFilter(id)} className={`${chip} ${filter === id ? 'bg-action-soft font-bold text-on-action-soft ring-action-soft' : 'bg-surface ring-line-strong hover:bg-panel'}`}>
            {label}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4">
        {shown.map(({ c, n }) => (
          <article key={c.id} className={`rounded-button border p-4 transition-colors ${focused === c.id ? 'border-action bg-action-soft/40 ring-1 ring-action' : 'border-line'}`}>
            <div className="flex items-center gap-2.5">
              <span className="grid size-[26px] shrink-0 place-items-center rounded-full border-2 border-critical text-[13px] font-bold text-critical">{n}</span>
              <span className="truncate text-[13px] text-muted">
                {roomName(c.roomId)}, {optionName(project, c.option)}
              </span>
            </div>
            <p className={`mt-2.5 whitespace-pre-wrap text-[15px] leading-relaxed ${c.status === 'done' ? 'text-muted line-through decoration-line-strong' : ''}`}>{c.text}</p>
            <div className="mt-2.5 flex items-center gap-3 text-[13px]">
              <span className="min-w-0 flex-1 truncate text-muted">
                {c.authorName || (c.author === 'client' ? 'Client' : PRO_FALLBACK)}, {fmtDay(c.createdAt)}
              </span>
              <button onClick={() => onShow(c.id)} className="font-bold text-action hover:underline">
                Show in 3D
              </button>
              <button onClick={() => setStatus(c.id, c.status === 'done' ? 'open' : 'done')} className="font-bold hover:underline">
                {c.status === 'done' ? 'Reopen' : 'Mark done'}
              </button>
            </div>
          </article>
        ))}
        {!shown.length && (
          <p className="rounded-button border border-dashed border-line p-6 text-center text-sm text-muted">
            {filter === 'open' ? 'No open comments.' : filter === 'done' ? 'Nothing marked done yet.' : 'No comments yet. Your client pins them while walking the link you send.'}
          </p>
        )}
        <form
          className="pt-2"
          onSubmit={(e) => {
            e.preventDefault()
            const hash = importUrl.slice(importUrl.indexOf('#'))
            if (hash.startsWith('#/r/')) location.hash = hash
          }}
        >
          <label className="text-xs text-muted" htmlFor="reply-link">
            Client sent their comments as a link? Paste it here.
          </label>
          <div className="mt-1 flex gap-2">
            <input id="reply-link" dir="ltr" value={importUrl} onChange={(e) => setImportUrl(e.target.value)} placeholder="https://…#/r/…" className="min-w-0 flex-1 rounded-control bg-surface px-3 py-2 text-sm outline-none ring-1 ring-line-strong focus:ring-2 focus:ring-focus" />
            <button disabled={!importUrl.includes('#/r/')} className="rounded-control px-3 text-sm font-bold ring-1 ring-inset ring-line-strong hover:bg-panel disabled:opacity-40">
              Import
            </button>
          </div>
        </form>
      </div>

      <div className="flex gap-2 border-t border-line px-5 py-4">
        <a href={`#/p/${project.id}/report`} className="inline-flex h-12 flex-1 items-center justify-center rounded-button text-sm font-bold ring-1 ring-inset ring-line-strong hover:bg-panel">
          Summary PDF
        </a>
        <button onClick={onNewRound} className="inline-flex h-12 flex-1 items-center justify-center rounded-button bg-action text-sm font-bold text-on-action hover:bg-action-hover">
          {last ? `Start round ${round + 1}` : 'Present to client'}
        </button>
      </div>
    </aside>
  )
}
