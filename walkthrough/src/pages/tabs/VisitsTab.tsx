// Visits and the project's defect log, for the inspector.
import { Box, FileText, Trash2 } from 'lucide-react'
import { useState } from 'react'
import type { Plan } from '../../data/plan'
import { categoryOf, DEFECT_STATUS, defectsOf, fmtDate, SEVERITY, STATUS_ORDER, today, visitScope, visitsOf } from '../../project/inspection'
import { uid, useApp } from '../../project/store'
import type { DefectStatus, Project, StageId } from '../../project/types'
import { STAGES } from '../../project/types'
import { go } from '../../router'
import { StatusGlyph, TradeIcon } from '../../ui/icons'
import { card, ghost, input } from '../Shell'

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
      <div className="grid h-full place-items-center p-8 text-center text-ink/60">
        <div>
          כדי לסמן ליקויים צריך תוכנית. <a className="underline" href={`#/p/${project.id}/plan`}>שרטוט התוכנית</a> (כ-10 דקות לדירה)
        </div>
      </div>
    )
  }

  const lastStage = STAGES.find((x) => x.id === visits.at(-1)?.stage)?.name

  return (
    <div className="mx-auto grid max-w-5xl grid-cols-1 gap-6 p-4 sm:p-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <div className="min-w-0 space-y-6">
        {/* Starting a visit is the main thing an inspector does here, so it leads. */}
        <section className="rounded-[var(--radius-sheet)] bg-ink p-5 text-white">
          <h2 className="text-xl font-bold">ביקור חדש באתר</h2>
          <p className="mb-4 mt-1 text-sm text-white/70">{visits.length ? `הביקור הקודם היה בשלב ${lastStage}. ליקויים פתוחים יחכו לכם על התוכנית.` : 'בוחרים שלב, ומתחילים לסמן על התוכנית.'}</p>
          <div className="mb-3 flex flex-wrap gap-1.5">
            {STAGES.filter((x) => x.id !== 'furniture').map((x) => (
              <button
                key={x.id}
                onClick={() => setStage(x.id)}
                aria-pressed={stage === x.id}
                className={`rounded-full px-3.5 py-2 text-sm transition ${stage === x.id ? 'bg-white font-semibold text-ink' : 'bg-white/10 text-white hover:bg-white/15'}`}
              >
                {x.name}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <label className="min-w-0 flex-1">
              <span className="sr-only">תאריך הביקור</span>
              <input type="date" className={`${input} !bg-white/10 !text-white !ring-white/20 [color-scheme:dark]`} value={date} onChange={(e) => setDate(e.target.value)} />
            </label>
            <button className="shrink-0 rounded-full bg-tag px-5 py-2.5 text-sm font-bold text-ink transition hover:bg-tag-deep active:scale-[0.97]" onClick={start}>
              התחלת ביקור
            </button>
          </div>
        </section>

        {visits.length > 0 && (
          <section>
            <h2 className="mb-3 text-lg font-bold">ביקורים</h2>
            <ol className="relative border-s-2 border-line ps-5">
              {[...visits].reverse().map((v, i) => {
                const { found, carried } = visitScope(project, v)
                return (
                  <li key={v.id} className="relative pb-5 last:pb-0">
                    <span className={`absolute -start-[1.72rem] top-1 size-3.5 rounded-full ring-4 ring-paper ${i === 0 ? 'bg-tag' : 'bg-line'}`} />
                    <a href={`#/p/${project.id}/v/${v.id}`} className="block rounded-xl hover:bg-ink/[0.03]">
                      <div className="text-sm text-ink/60">{fmtDate(v.date)}</div>
                      <div className="font-semibold underline-offset-4 hover:underline">{v.title}</div>
                      <div className="text-sm text-ink/65">
                        {found.length} ליקויים חדשים{carried.length ? `, ${carried.length} מביקורים קודמים` : ''}
                      </div>
                    </a>
                    <div className="mt-2 flex gap-1.5">
                      <a className={`${ghost} !px-3 !py-1.5 flex items-center gap-1.5`} href={`#/p/${project.id}/v/${v.id}/report`}>
                        <FileText className="size-4" strokeWidth={1.75} />
                        דוח ביקור
                      </a>
                      {!found.length && (
                        <button
                          className="grid size-8 place-items-center rounded-full text-crit hover:bg-crit/10"
                          aria-label="מחיקת הביקור"
                          onClick={() => confirm(`למחוק את ${v.title}? אי אפשר לבטל.`) && update((p) => ({ ...p, visits: (p.visits ?? []).filter((x) => x.id !== v.id) }))}
                        >
                          <Trash2 className="size-4" strokeWidth={1.75} />
                        </button>
                      )}
                    </div>
                  </li>
                )
              })}
            </ol>
          </section>
        )}
      </div>

      <section className="min-w-0">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold">כל הליקויים</h2>
          <div className="flex flex-wrap gap-1 rounded-full bg-sheet p-1 text-sm ring-1 ring-line">
            {(
              [
                ['active', 'לא נסגרו'],
                ['all', 'הכל'],
              ] as ['active' | 'all', string][]
            ).map(([k, l]) => (
              <button key={k} onClick={() => setFilter(k)} aria-pressed={filter === k} className={`rounded-full px-3 py-1 ${filter === k ? 'bg-ink font-semibold text-white' : 'text-ink/70'}`}>
                {l} ({k === 'all' ? defects.length : defects.filter((d) => d.status !== 'verified').length})
              </button>
            ))}
          </div>
        </div>
        {!defects.length && (
          <div className="grid-paper rounded-2xl p-8 text-center text-sm text-ink/65 ring-1 ring-line">עוד אין ליקויים. הם יופיעו כאן מכל הביקורים, לפי מצב הטיפול.</div>
        )}
        {/* Grouped by where each defect is in its lifecycle, like an issue board on one page. */}
        <div className="space-y-4">
          {STATUS_ORDER.map((st) => {
            const rows = shown.filter((d) => d.status === st)
            if (!rows.length) return null
            return (
              <div key={st} className={card}>
                <div className="flex items-center gap-2 border-b border-line px-4 py-2.5 text-sm">
                  <StatusGlyph status={st} />
                  <span className="font-semibold">{DEFECT_STATUS[st].name}</span>
                  <span className="text-ink/55">{rows.length}</span>
                </div>
                <div className="divide-y divide-line">
                  {rows.map((d) => (
                    <div key={d.id} className="flex items-center gap-3 px-4 py-3">
                      <span className="grid h-7 min-w-7 shrink-0 place-items-center rounded-md px-1 text-sm font-bold text-white" style={{ background: SEVERITY[d.severity].color }} title={`חומרה: ${SEVERITY[d.severity].name}`}>
                        {d.no}
                      </span>
                      {d.photos[0] ? (
                        <img src={d.photos[0]} alt="" className="size-11 shrink-0 rounded-lg object-cover" />
                      ) : (
                        <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-paper text-ink/60">
                          <TradeIcon id={d.category} />
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-semibold">
                          {categoryOf(d.category).name}
                          <span className="font-normal text-ink/70">{d.text ? `, ${d.text}` : ''}</span>
                        </div>
                        <div className="text-xs text-ink/60">
                          {room(d.roomId)}, {SEVERITY[d.severity].name}
                        </div>
                      </div>
                      <label className="shrink-0">
                        <span className="sr-only">מצב הטיפול בליקוי {d.no}</span>
                        <select value={d.status} onChange={(e) => setStatus(d.id, e.target.value as DefectStatus)} className="rounded-full bg-paper px-2.5 py-1.5 text-xs font-medium text-ink outline-none focus:ring-2 focus:ring-ink">
                          {STATUS_ORDER.map((x) => (
                            <option key={x} value={x}>
                              {DEFECT_STATUS[x].short}
                            </option>
                          ))}
                        </select>
                      </label>
                      {plan.walls.length > 0 && (
                        <a className="hidden size-8 shrink-0 place-items-center rounded-full text-ink/60 hover:bg-ink/5 sm:grid" href={`#/p/${project.id}/tour?defect=${d.id}`} aria-label={`הצגת ליקוי ${d.no} בסיור`} title="הצגה בסיור">
                          <Box className="size-4" strokeWidth={1.75} />
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      </section>
    </div>
  )
}
