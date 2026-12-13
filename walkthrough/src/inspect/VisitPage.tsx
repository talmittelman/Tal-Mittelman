// On-site screen for one visit, phone first: the plan fills the screen, tap where the defect is,
// snap a photo, two taps for category and severity, save. Earlier open defects show up for
// re-checking on the same plan.
import { useMemo, useState } from 'react'
import { roomAt } from '../lib/build'
import { categoryOf, DEFECT_STATUS, fmtDate, SEVERITY, standardFor, visitScope } from '../project/inspection'
import { projectPlan } from '../project/convert'
import { uid, useApp, useProject } from '../project/store'
import type { Defect } from '../project/types'
import { STAGES } from '../project/types'
import { go } from '../router'
import { DefectSheet, type DefectDraft } from './DefectSheet'
import { PenNo, PlanView, type Marker } from './PlanView'

export function VisitPage({ id, visitId }: { id: string; visitId: string }) {
  const project = useProject(id)
  const standards = useApp((s) => s.settings.standards)
  const plan = useMemo(() => (project ? projectPlan(project) : null), [project?.source, project?.drawing]) // eslint-disable-line react-hooks/exhaustive-deps
  const [pending, setPending] = useState<{ x: number; z: number } | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const [list, setList] = useState(false)
  const [lastCat, setLastCat] = useState('tiling')

  const visit = project?.visits?.find((v) => v.id === visitId)
  if (!project || !plan || !visit) {
    return (
      <div className="grid h-full place-items-center p-8 text-center text-pencil" dir="rtl">
        <a className="underline" href={`#/p/${id}/visits`}>הביקור הזה נמחק או לא קיים במכשיר הזה. חזרה לביקורים</a>
      </div>
    )
  }

  const { found, carried } = visitScope(project, visit)
  const all = [...carried, ...found]
  const markers: Marker[] = all.map((d) => ({
    id: d.id,
    no: d.no,
    x: d.x,
    z: d.z,
    color: d.status === 'verified' ? DEFECT_STATUS.verified.color : SEVERITY[d.severity].color,
    faded: d.status === 'verified' || d.status === 'fixed',
  }))
  const open = all.find((d) => d.id === openId)
  const update = (fn: (ds: Defect[]) => Defect[]) => useApp.getState().update(id, (p) => ({ ...p, defects: fn(p.defects ?? []) }))
  const stageName = STAGES.find((s) => s.id === visit.stage)?.name

  const saveNew = (d: DefectDraft) => {
    if (!pending) return
    const no = Math.max(0, ...(project.defects ?? []).map((x) => x.no)) + 1
    const now = Date.now()
    update((ds) => [
      ...ds,
      { ...d, id: uid(), no, visitId, x: pending.x, y: 1.2, z: pending.z, roomId: roomAt(plan, pending.x, pending.z)?.id ?? null, createdAt: now, status: 'open', history: [{ status: 'open', at: now, visitId }] },
    ])
    setLastCat(d.category)
    setPending(null)
  }
  const saveExisting = (d: DefectDraft) => {
    if (!open) return
    update((ds) =>
      ds.map((x) =>
        x.id !== open.id ? x : { ...x, ...d, history: d.status !== x.status ? [...x.history, { status: d.status, at: Date.now(), visitId }] : x.history },
      ),
    )
    setOpenId(null)
  }

  const counts = {
    found: found.length,
    open: all.filter((d) => d.status === 'open' || d.status === 'contractor').length,
    closed: all.filter((d) => d.status === 'verified').length,
  }

  return (
    <div className="flex h-full flex-col bg-film text-graphite" dir="rtl">
      <header className="flex shrink-0 items-center gap-2 bg-graphite px-3 py-2 pt-[max(0.5rem,env(safe-area-inset-top))] text-sheet">
        <a href={`#/p/${id}/visits`} className="grid size-10 place-items-center rounded-tool text-xl text-white/80 hover:bg-white/10" aria-label="חזרה לביקורים">
          →
        </a>
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold">{visit.title}</div>
          <div className="truncate text-xs text-white/65">
            {project.name}, {fmtDate(visit.date)}, שלב {stageName}
          </div>
        </div>
        <a href={`#/p/${id}/v/${visitId}/report`} className="rounded-tool px-3 py-2 text-sm ring-1 ring-inset ring-white/35 hover:bg-white/10">
          דוח ביקור
        </a>
      </header>

      <div className="relative min-h-0 flex-1">
        <PlanView
          plan={plan}
          markers={markers}
          selected={openId}
          pending={pending}
          onTap={(x, z) => {
            if (!roomAt(plan, x, z)) return
            setOpenId(null)
            setPending({ x, z })
          }}
          onMarker={(mid) => setOpenId(mid)}
          className="h-full"
        />
        {!all.length && !pending && (
          <div className="pointer-events-none absolute inset-x-0 top-4 mx-auto w-fit rounded-tool bg-graphite px-4 py-2 text-sm text-sheet">
            הקישו על המקום בתוכנית כדי לסמן ליקוי
          </div>
        )}
      </div>

      <button onClick={() => setList(true)} className="flex shrink-0 items-stretch border-t border-graphite bg-sheet pb-[env(safe-area-inset-bottom)] text-start text-sm">
        {(
          [
            ['חדשים בביקור', counts.found, 'text-redpen'],
            ['עדיין פתוחים', counts.open, ''],
            ['נסגרו', counts.closed, 'text-stamp'],
          ] as const
        ).map(([l, n, c]) => (
          <span key={l} className="flex-1 border-e border-rule px-4 py-2">
            <span className={`block text-xl font-semibold tabular-nums leading-tight ${c}`}>{n}</span>
            <span className="text-xs text-pencil">{l}</span>
          </span>
        ))}
        <span className="grid place-items-center px-4 text-pencil">רשימה</span>
      </button>

      {list && (
        <div className="fixed inset-0 z-30 flex items-end bg-black/30" onClick={() => setList(false)}>
          <div className="max-h-[80dvh] w-full overflow-y-auto rounded-t-[14px] bg-sheet p-4 pb-[max(1rem,env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
            <label className="mb-4 block text-sm">
              <span className="mb-1 block font-medium">הערות כלליות לביקור (יופיעו בראש הדוח)</span>
              <textarea
                defaultValue={visit.notes}
                rows={2}
                onBlur={(e) => useApp.getState().update(id, (p) => ({ ...p, visits: (p.visits ?? []).map((v) => (v.id === visitId ? { ...v, notes: e.target.value } : v)) }))}
                className="w-full resize-none rounded-tool bg-white p-3 text-sm outline-none ring-1 ring-rule focus:ring-2 focus:ring-ink"
              />
            </label>
            {[
              ['נמצאו בביקור הזה', found],
              ['מביקורים קודמים', carried],
            ].map(([label, items]) =>
              (items as Defect[]).length ? (
                <div key={label as string} className="mb-4">
                  <div className="mb-2 text-xs font-medium text-pencil">{label as string}</div>
                  <div className="space-y-2">
                    {(items as Defect[]).map((d) => (
                      <button key={d.id} onClick={() => (setList(false), setOpenId(d.id))} className="flex w-full items-center gap-3 rounded-tool bg-white p-2 text-start ring-1 ring-rule">
                        <PenNo no={d.no} color={d.status === 'verified' ? DEFECT_STATUS.verified.color : SEVERITY[d.severity].color} />
                        {d.photos[0] ? <img src={d.photos[0]} alt="" className="size-14 shrink-0 rounded-tool object-cover" /> : <span className="grid size-14 shrink-0 place-items-center rounded-tool bg-film text-xl">{categoryOf(d.category).icon}</span>}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">
                            {categoryOf(d.category).name}
                            {d.text ? ` · ${d.text}` : ''}
                          </span>
                          <span className="text-xs text-pencil">{plan.rooms.find((r) => r.id === d.roomId)?.name}</span>
                        </span>
                        <span className="shrink-0 rounded-tool px-2 py-0.5 text-xs font-semibold ring-1 ring-current" style={{ color: DEFECT_STATUS[d.status].color }}>
                          {DEFECT_STATUS[d.status].short}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : null,
            )}
            {!all.length && <div className="py-6 text-center text-sm text-pencil">בלי ליקויים בביקור הזה. כדי לסמן ליקוי, הקישו על המקום בתוכנית.</div>}
          </div>
        </div>
      )}

      {pending && (
        <DefectSheet
          title="ליקוי חדש"
          isNew
          roomName={roomAt(plan, pending.x, pending.z)?.name}
          standards={standards}
          initial={{ category: lastCat, severity: 'major', text: '', standard: standardFor(lastCat, standards), photos: [], status: 'open' }}
          onSave={saveNew}
          onClose={() => setPending(null)}
        />
      )}
      {open && (
        <DefectSheet
          key={open.id}
          title={`ליקוי ${open.no}`}
          isNew={false}
          roomName={plan.rooms.find((r) => r.id === open.roomId)?.name}
          standards={standards}
          initial={open}
          onSave={saveExisting}
          onClose={() => setOpenId(null)}
          onDelete={open.visitId === visitId ? () => (update((ds) => ds.filter((x) => x.id !== open.id)), setOpenId(null)) : undefined}
          onShow3D={plan.walls.length ? () => go(`/p/${id}/tour?defect=${open.id}`) : undefined}
        />
      )}
    </div>
  )
}
