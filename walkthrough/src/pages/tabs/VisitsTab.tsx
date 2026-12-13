// Visits and the project's defect log, for the inspector.
import { useState } from 'react'
import type { Plan } from '../../data/plan'
import { categoryOf, DEFECT_STATUS, defectsOf, fmtDate, SEVERITY, STATUS_ORDER, today, visitScope, visitsOf } from '../../project/inspection'
import { uid, useApp } from '../../project/store'
import type { DefectStatus, Project, StageId } from '../../project/types'
import { STAGES } from '../../project/types'
import { go } from '../../router'
import { card, ghost, input, primary } from '../Shell'

export function VisitsTab({ project, plan }: { project: Project; plan: Plan }) {
  const visits = visitsOf(project)
  const defects = defectsOf(project)
  const [date, setDate] = useState(today())
  const [stage, setStage] = useState<StageId>(visits.at(-1)?.stage ?? 'structure')
  const [filter, setFilter] = useState<DefectStatus | 'active' | 'all'>('active')
  const update = (fn: (p: Project) => Project) => useApp.getState().update(project.id, fn)

  const start = () => {
    const v = { id: uid(), date, stage, title: `ביקור ${visits.length + 1} · ${STAGES.find((s) => s.id === stage)?.name}`, notes: '', createdAt: Date.now() }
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
      <div className="grid h-full place-items-center p-8 text-center text-black/60">
        <div>
          כדי לסמן ליקויים צריך תוכנית. <a className="underline" href={`#/p/${project.id}/plan`}>שרטוט התוכנית</a> (כ-10 דקות לדירה)
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6">
      <section className={`${card} p-4 sm:p-5`}>
        <h2 className="mb-3 font-semibold">ביקור חדש באתר</h2>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm">
            <span className="mb-1 block text-black/60">תאריך</span>
            <input type="date" className={input} value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <div className="text-sm">
            <span className="mb-1 block text-black/60">שלב</span>
            <div className="flex flex-wrap gap-1.5">
              {STAGES.filter((s) => s.id !== 'furniture').map((s) => (
                <button key={s.id} onClick={() => setStage(s.id)} className={`rounded-full px-3 py-2 ring-1 ${stage === s.id ? 'bg-[#1f2a37] text-white ring-[#1f2a37]' : 'ring-black/15'}`}>
                  {s.name}
                </button>
              ))}
            </div>
          </div>
          <button className={`${primary} !py-2.5`} onClick={start}>
            התחלת ביקור ←
          </button>
        </div>
      </section>

      {visits.length > 0 && (
        <section>
          <h2 className="mb-2 font-semibold">ביקורים</h2>
          <div className="space-y-2">
            {[...visits].reverse().map((v) => {
              const { found, carried } = visitScope(project, v)
              return (
                <div key={v.id} className={`${card} flex flex-wrap items-center gap-3 p-3 sm:p-4`}>
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">{v.title}</div>
                    <div className="text-sm text-black/55">
                      {fmtDate(v.date)} · {found.length} ליקויים חדשים{carried.length ? ` · ${carried.length} מביקורים קודמים` : ''}
                    </div>
                  </div>
                  <a className={primary} href={`#/p/${project.id}/v/${v.id}`}>
                    פתיחה
                  </a>
                  <a className={ghost} href={`#/p/${project.id}/v/${v.id}/report`}>
                    דוח ביקור
                  </a>
                  {!found.length && (
                    <button className={`${ghost} text-rose-700`} onClick={() => confirm(`למחוק את ${v.title}? אי אפשר לבטל.`) && update((p) => ({ ...p, visits: (p.visits ?? []).filter((x) => x.id !== v.id) }))}>
                      מחיקה
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        </section>
      )}

      {defects.length > 0 && (
        <section>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">כל הליקויים</h2>
            <div className="flex flex-wrap gap-1.5 text-sm">
              {(
                [
                  ['active', 'לא נסגרו'],
                  ...STATUS_ORDER.map((s) => [s, DEFECT_STATUS[s].short]),
                  ['all', 'הכל'],
                ] as [DefectStatus | 'active' | 'all', string][]
              ).map(([k, l]) => (
                <button key={k} onClick={() => setFilter(k)} className={`rounded-full px-3 py-1 ring-1 ${filter === k ? 'bg-[#1f2a37] text-white ring-[#1f2a37]' : 'ring-black/15'}`}>
                  {l} ({k === 'all' ? defects.length : k === 'active' ? defects.filter((d) => d.status !== 'verified').length : defects.filter((d) => d.status === k).length})
                </button>
              ))}
            </div>
          </div>
          <div className={`${card} divide-y divide-black/5`}>
            {shown.map((d) => (
              <div key={d.id} className="flex items-center gap-3 p-3">
                <span className="grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold text-white" style={{ background: SEVERITY[d.severity].color }}>
                  {d.no}
                </span>
                {d.photos[0] && <img src={d.photos[0]} alt="" className="size-12 shrink-0 rounded-lg object-cover" />}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">
                    {categoryOf(d.category).name}
                    {d.text ? ` · ${d.text}` : ''}
                  </div>
                  <div className="text-xs text-black/50">
                    {room(d.roomId)} · {SEVERITY[d.severity].name}
                  </div>
                </div>
                <select value={d.status} onChange={(e) => setStatus(d.id, e.target.value as DefectStatus)} className="shrink-0 rounded-full px-2 py-1 text-xs text-white outline-none" style={{ background: DEFECT_STATUS[d.status].color }}>
                  {STATUS_ORDER.map((s) => (
                    <option key={s} value={s} className="text-black">
                      {DEFECT_STATUS[s].short}
                    </option>
                  ))}
                </select>
                {plan.walls.length > 0 && (
                  <a className="hidden shrink-0 text-xs text-black/50 underline sm:block" href={`#/p/${project.id}/tour?defect=${d.id}`}>
                    הצגה בסיור
                  </a>
                )}
              </div>
            ))}
            {!shown.length && <div className="p-4 text-center text-sm text-black/50">אין כאן ליקויים. נסו סינון אחר.</div>}
          </div>
        </section>
      )}
    </div>
  )
}
