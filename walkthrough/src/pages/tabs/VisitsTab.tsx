// Visits and the project's defect log, for the inspector.
import { useState } from 'react'
import type { Plan } from '../../data/plan'
import { categoryOf, DEFECT_STATUS, defectsOf, fmtDate, SEVERITY, STATUS_ORDER, today, visitScope, visitsOf } from '../../project/inspection'
import { uid, useApp } from '../../project/store'
import type { DefectStatus, Project, StageId } from '../../project/types'
import { STAGES } from '../../project/types'
import { go } from '../../router'
import { PenNo } from '../../inspect/PlanView'
import { accent, card, ghost, input } from '../Shell'

export function VisitsTab({ project, plan }: { project: Project; plan: Plan }) {
  const visits = visitsOf(project)
  const defects = defectsOf(project)
  const [date, setDate] = useState(today())
  const [stage, setStage] = useState<StageId>(visits.at(-1)?.stage ?? 'structure')
  const [filter, setFilter] = useState<DefectStatus | 'active' | 'all'>('active')
  const update = (fn: (p: Project) => Project) => useApp.getState().update(project.id, fn)

  const start = () => {
    const v = { id: uid(), date, stage, title: `Visit ${visits.length + 1}: ${STAGES.find((s) => s.id === stage)?.name}`, notes: '', createdAt: Date.now() }
    update((p) => ({ ...p, visits: [...(p.visits ?? []), v] }))
    go(`/p/${project.id}/v/${v.id}`)
  }

  const setStatus = (id: string, status: DefectStatus) =>
    update((p) => ({ ...p, defects: (p.defects ?? []).map((d) => (d.id === id ? { ...d, status, history: [...d.history, { status, at: Date.now() }] } : d)) }))

  const shown = defects
    .filter((d) => (filter === 'all' ? true : filter === 'active' ? d.status !== 'verified' : d.status === filter))
    .sort((a, b) => a.no - b.no)
  const room = (id: string | null) => plan.rooms.find((r) => r.id === id)?.name ?? ''

  if (!plan.walls.length && project.source !== 'demo') {
    return (
      <div className="grid h-full place-items-center p-8 text-center text-muted">
        <div>
          You need a plan to mark defects. <a className="underline" href={`#/p/${project.id}/plan`}>Draw the plan</a> (about 10 minutes per apartment)
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6">
      <section className={`${card} border-ink/80 p-4 sm:p-5`}>
        <h2 className="mb-3 font-display text-2xl font-semibold leading-tight sm:text-3xl">New site visit</h2>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm">
            <span className="mb-1 block text-muted">Date</span>
            <input type="date" className={input} value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <div className="text-sm">
            <span className="mb-1 block text-muted">Construction stage</span>
            {/* Build stages are a real sequence, so they read as one connected control. */}
            <div className="flex overflow-hidden rounded-control ring-1 ring-line" role="radiogroup" aria-label="Construction stage">
              {STAGES.filter((s) => s.id !== 'furniture').map((s) => (
                <button
                  key={s.id}
                  role="radio"
                  aria-checked={stage === s.id}
                  onClick={() => setStage(s.id)}
                  className={`border-e border-line px-4 py-2 last:border-e-0 ${stage === s.id ? 'bg-action-soft font-bold text-on-action-soft' : 'bg-surface hover:bg-canvas'}`}
                >
                  {s.name}
                </button>
              ))}
            </div>
          </div>
          <button className={`${accent} !py-2.5`} onClick={start}>
            Start visit
          </button>
        </div>
      </section>

      {visits.length > 0 && (
        <section>
          <h2 className="mb-2 font-display text-2xl font-semibold leading-tight sm:text-3xl">Visit log</h2>
          <div className={`${card} divide-y divide-line`}>
            {[...visits].reverse().map((v) => {
              const { found, carried } = visitScope(project, v)
              return (
                <div key={v.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-3 sm:px-4">
                  <div className="min-w-0 flex-1 basis-56">
                    <div className="text-sm tabular-nums text-muted">{fmtDate(v.date)}</div>
                    <div className="font-bold">{v.title}</div>
                    <div className="text-sm text-muted">
                      <span className={found.length ? 'font-semibold text-critical' : ''}>{found.length} new defects</span>
                      {carried.length ? `, ${carried.length} from earlier visits` : ''}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <a className={accent} href={`#/p/${project.id}/v/${v.id}`}>
                      Open
                    </a>
                    <a className={ghost} href={`#/p/${project.id}/v/${v.id}/report`}>
                      Visit report
                    </a>
                    {!found.length && (
                      <button className={`${ghost} text-critical`} onClick={() => confirm(`Delete ${v.title}? This can’t be undone.`) && update((p) => ({ ...p, visits: (p.visits ?? []).filter((x) => x.id !== v.id) }))}>
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      )}

      {defects.length > 0 && (
        <section>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-2xl font-semibold leading-tight sm:text-3xl">All defects</h2>
            <div className="flex flex-wrap gap-1.5 text-sm">
              {(
                [
                  ['active', 'Not closed'],
                  ...STATUS_ORDER.map((s) => [s, DEFECT_STATUS[s].short]),
                  ['all', 'All'],
                ] as [DefectStatus | 'active' | 'all', string][]
              ).map(([k, l]) => (
                <button key={k} onClick={() => setFilter(k)} className={`rounded-control px-3 py-1 ring-1 ring-inset tabular-nums ${filter === k ? 'bg-action-soft font-bold text-on-action-soft ring-action-soft' : 'bg-surface ring-line hover:bg-canvas'}`}>
                  {l} ({k === 'all' ? defects.length : k === 'active' ? defects.filter((d) => d.status !== 'verified').length : defects.filter((d) => d.status === k).length})
                </button>
              ))}
            </div>
          </div>
          <div className={`${card} divide-y divide-line`}>
            {shown.map((d) => (
              <div key={d.id} className="flex items-center gap-3 p-3">
                <PenNo no={d.no} color={SEVERITY[d.severity].color} />
                {d.photos[0] && <img src={d.photos[0]} alt="" className="size-12 shrink-0 rounded-control object-cover" />}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">
                    {categoryOf(d.category).name}
                    {d.text ? ` · ${d.text}` : ''}
                  </div>
                  <div className="text-xs text-muted">
                    {room(d.roomId)}, <span style={{ color: SEVERITY[d.severity].color }}>{SEVERITY[d.severity].name}</span>
                  </div>
                </div>
                <select value={d.status} onChange={(e) => setStatus(d.id, e.target.value as DefectStatus)} aria-label={`Status of defect ${d.no}`} className="shrink-0 rounded-control bg-surface px-2 py-1 text-xs font-semibold outline-none ring-1 ring-current" style={{ color: DEFECT_STATUS[d.status].color }}>
                  {STATUS_ORDER.map((s) => (
                    <option key={s} value={s} className="text-black">
                      {DEFECT_STATUS[s].short}
                    </option>
                  ))}
                </select>
                {plan.walls.length > 0 && (
                  <a className="hidden shrink-0 text-xs text-muted underline sm:block" href={`#/p/${project.id}/tour?defect=${d.id}`}>
                    Show in walkthrough
                  </a>
                )}
              </div>
            ))}
            {!shown.length && <div className="p-4 text-center text-sm text-muted">No defects here. Try another filter.</div>}
          </div>
        </section>
      )}
    </div>
  )
}
