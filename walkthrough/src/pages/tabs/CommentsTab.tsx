import { useState } from 'react'
import type { Plan } from '../../data/plan'
import { ils } from '../../project/catalog'
import { upgradeCost } from '../../project/pricing'
import { useApp } from '../../project/store'
import { PRO_FALLBACK, STAGES, type CommentStatus, type FinishOption, type Project } from '../../project/types'
import { go } from '../../router'
import { card, ghost, input, primary } from '../Shell'

export const STATUS: Record<CommentStatus, { label: string; cls: string }> = {
  open: { label: 'Open', cls: 'bg-orange-100 text-orange-800' },
  progress: { label: 'In progress', cls: 'bg-yellow-100 text-yellow-800' },
  done: { label: 'Done', cls: 'bg-emerald-100 text-emerald-800' },
}

export function CommentsTab({ project, plan, catalog }: { project: Project; plan: Plan; catalog: FinishOption[] }) {
  const [filter, setFilter] = useState<'all' | CommentStatus>('all')
  const [importUrl, setImportUrl] = useState('')
  const update = (fn: (p: Project) => Project) => useApp.getState().update(project.id, fn)
  const roomName = (id: string | null) => plan.rooms.find((r) => r.id === id)?.name ?? 'Outside rooms'
  const shown = project.comments.map((c, i) => ({ c, n: i + 1 })).filter(({ c }) => filter === 'all' || c.status === filter)
  const received = project.links.filter((l) => l.received)

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto max-w-4xl space-y-6 p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold">Client comments</h2>
            <p className="text-sm text-muted">Each comment is pinned to a spot in the walkthrough. "Show in walkthrough" opens it facing that spot.</p>
          </div>
          <div className="flex gap-2">
            <select className={`${input} w-auto`} value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}>
              <option value="all">All ({project.comments.length})</option>
              {(Object.keys(STATUS) as CommentStatus[]).map((s) => (
                <option key={s} value={s}>{STATUS[s].label} ({project.comments.filter((c) => c.status === s).length})</option>
              ))}
            </select>
            <a className={primary} href={`#/p/${project.id}/report`}>Client comments report</a>
          </div>
        </div>

        <div className="space-y-3">
          {shown.map(({ c, n }) => (
            <div key={c.id} className={`${card} flex gap-4 p-4`}>
              <div className="grid size-8 shrink-0 place-items-center rounded-full bg-ink text-sm font-bold text-white">{n}</div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                  <span className="font-semibold text-black/80">{roomName(c.roomId)}</span>
                  <span>· Stage {STAGES.find((s) => s.id === c.stage)?.name}</span>
                  <span>· {c.authorName || (c.author === 'client' ? 'Client' : PRO_FALLBACK)}</span>
                  <span>· {new Date(c.createdAt).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' })}</span>
                </div>
                <p className="mt-1 whitespace-pre-wrap">{c.text}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <select
                    className={`rounded-control px-3 py-1 text-xs font-medium outline-none ${STATUS[c.status].cls}`}
                    value={c.status}
                    onChange={(e) => update((p) => ({ ...p, comments: p.comments.map((x) => (x.id === c.id ? { ...x, status: e.target.value as CommentStatus } : x)) }))}
                  >
                    {(Object.keys(STATUS) as CommentStatus[]).map((s) => <option key={s} value={s}>{STATUS[s].label}</option>)}
                  </select>
                  <button className={`${ghost} py-1 text-xs`} onClick={() => go(`/p/${project.id}/tour?pin=${c.id}`)}>Show in walkthrough</button>
                  <button className={`${ghost} py-1 text-xs text-critical`} onClick={() => confirm('Delete this comment? This can’t be undone.') && update((p) => ({ ...p, comments: p.comments.filter((x) => x.id !== c.id) }))}>Delete</button>
                </div>
              </div>
            </div>
          ))}
          {!shown.length && (
            <div className={`${card} p-8 text-center text-sm text-muted`}>
              No client comments yet. Send the client a link from the "Client link" tab and their comments will show up here.
            </div>
          )}
        </div>

        {received.length > 0 && (
          <div className="space-y-3">
            <h3 className="font-semibold">Client’s finish choices</h3>
            {received.map((l) => {
              const cost = upgradeCost(plan, catalog, l.received!.selections)
              return (
                <div key={l.id} className={`${card} p-4 text-sm`}>
                  <div className="mb-2 font-medium">{l.received!.clientName || l.label}</div>
                  {cost.lines.length ? (
                    <ul className="space-y-1">
                      {cost.lines.map((x, i) => (
                        <li key={i} className="flex justify-between gap-3"><span>{x.label}</span><span className="tabular-nums">{ils(x.amount)}</span></li>
                      ))}
                      <li className="flex justify-between gap-3 border-t border-line pt-1 font-semibold"><span>Total extra</span><span>{ils(cost.total)}</span></li>
                    </ul>
                  ) : (
                    <div className="text-muted">The client kept the standard finishes.</div>
                  )}
                </div>
              )
            })}
          </div>
        )}

        <form
          className={`${card} space-y-2 p-4`}
          onSubmit={(e) => {
            e.preventDefault()
            const hash = importUrl.slice(importUrl.indexOf('#'))
            if (hash.startsWith('#/r/')) location.hash = hash
          }}
        >
          <div className="text-sm font-medium">Got client comments by link?</div>
          <div className="text-xs text-muted">Click the link the client sent, or paste it here.</div>
          <div className="flex gap-2">
            <input className={input} dir="ltr" value={importUrl} onChange={(e) => setImportUrl(e.target.value)} placeholder="https://…#/r/…" />
            <button className={ghost} disabled={!importUrl.includes('#/r/')}>Import</button>
          </div>
        </form>
      </div>
    </div>
  )
}
