// On-site screen for one visit, phone first: the plan fills the screen, tap where the defect is,
// snap a photo, two taps for category and severity, save. Earlier open defects show up for
// re-checking on the same plan.
import { ArrowRight, ChevronUp, FileText } from 'lucide-react'
import { useMemo, useState } from 'react'
import { roomAt } from '../lib/build'
import { categoryOf, DEFECT_STATUS, fmtDate, SEVERITY, standardFor, visitScope } from '../project/inspection'
import { projectPlan } from '../project/convert'
import { uid, useApp, useProject } from '../project/store'
import type { Defect } from '../project/types'
import { go } from '../router'
import { StatusGlyph, TradeIcon } from '../ui/icons'
import { DefectSheet, SHEET_COVER, type DefectDraft } from './DefectSheet'
import { PlanView, type Marker } from './PlanView'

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
      <div className="grid-paper grid h-full place-items-center p-8 text-center text-ink/70" dir="rtl">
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

  const focus = pending ?? (open ? { x: open.x, z: open.z } : null)
  const room = (rid: string | null) => plan.rooms.find((r) => r.id === rid)?.name

  return (
    <div className="relative h-full overflow-hidden bg-paper text-ink" dir="rtl">
      {/* The plan is the screen. Everything else floats over it or rises from the bottom. */}
      <PlanView
        plan={plan}
        markers={markers}
        selected={openId}
        pending={pending}
        reveal={focus}
        cover={pending ? SHEET_COVER.new : open ? SHEET_COVER.existing : 0}
        onTap={(x, z) => {
          if (!roomAt(plan, x, z)) return
          setOpenId(null)
          setPending({ x, z })
        }}
        onMarker={(mid) => setOpenId(mid)}
        className="absolute inset-0 pb-16 pt-[max(5rem,calc(env(safe-area-inset-top)+4.5rem))]"
      />

      <header className="pointer-events-none absolute inset-x-0 top-0 flex items-start gap-2 p-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <a href={`#/p/${id}/visits`} className="pointer-events-auto grid size-11 shrink-0 place-items-center rounded-full bg-sheet ring-1 ring-line" aria-label="חזרה לפרויקט">
          <ArrowRight className="size-5" strokeWidth={1.75} />
        </a>
        <div className="pointer-events-auto min-w-0 flex-1 rounded-2xl bg-sheet/95 px-3.5 py-2 ring-1 ring-line backdrop-blur">
          <div className="truncate font-bold leading-tight">{visit.title}</div>
          <div className="truncate text-xs text-ink/60">
            {fmtDate(visit.date)}, {project.name}
          </div>
        </div>
        <a href={`#/p/${id}/v/${visitId}/report`} className="pointer-events-auto flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-ink px-4 text-sm font-semibold text-white">
          <FileText className="size-4" strokeWidth={1.75} />
          דוח ביקור
        </a>
      </header>

      {!all.length && !pending && (
        <div className="pointer-events-none absolute inset-x-0 top-24 mx-auto flex w-fit items-center gap-2 rounded-full bg-ink px-4 py-2.5 text-sm font-medium text-white">
          <span className="size-2.5 rounded-full bg-tag" />
          הקישו על המקום בתוכנית כדי לסמן ליקוי
        </div>
      )}

      {/* Peek bar: the visit at a glance; tap to open the full list. */}
      <button
        onClick={() => setList(true)}
        className="absolute inset-x-0 bottom-0 rounded-t-[var(--radius-sheet)] bg-sheet px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 text-start shadow-[0_-8px_24px_-12px_#13294b55] ring-1 ring-line"
      >
        <span className="mx-auto mb-2 block h-1 w-10 rounded-full bg-line" />
        <span className="flex items-center gap-4 text-sm">
          <span className="flex items-baseline gap-1.5">
            <b className="text-xl leading-none">{counts.found}</b>
            <span className="text-ink/65">חדשים</span>
          </span>
          <span className="flex items-center gap-1.5">
            <StatusGlyph status="open" />
            <b>{counts.open}</b>
            <span className="text-ink/65">פתוחים</span>
          </span>
          <span className="flex items-center gap-1.5">
            <StatusGlyph status="verified" />
            <b>{counts.closed}</b>
            <span className="text-ink/65">נסגרו</span>
          </span>
          <span className="ms-auto flex items-center gap-1 text-ink/60">
            רשימה
            <ChevronUp className="size-4" strokeWidth={2} />
          </span>
        </span>
      </button>

      {list && (
        <div className="fixed inset-0 z-30 flex items-end justify-center bg-ink/25" onClick={() => setList(false)}>
          <div
            className="sheet-up max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-t-[var(--radius-sheet)] bg-sheet px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-2"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="ליקויים בביקור"
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line" />
            <label className="mb-5 block text-sm">
              <span className="mb-1.5 block font-semibold">הערות כלליות לביקור</span>
              <span className="mb-2 block text-xs text-ink/60">יופיעו בראש הדוח</span>
              <textarea
                defaultValue={visit.notes}
                rows={2}
                onBlur={(e) => useApp.getState().update(id, (p) => ({ ...p, visits: (p.visits ?? []).map((v) => (v.id === visitId ? { ...v, notes: e.target.value } : v)) }))}
                className="w-full resize-none rounded-xl bg-paper p-3 text-sm outline-none focus:ring-2 focus:ring-ink"
              />
            </label>
            {[
              ['נמצאו בביקור הזה', found],
              ['מביקורים קודמים', carried],
            ].map(([label, items]) =>
              (items as Defect[]).length ? (
                <div key={label as string} className="mb-5">
                  <div className="mb-1 flex items-baseline justify-between text-sm">
                    <span className="font-semibold">{label as string}</span>
                    <span className="text-ink/55">{(items as Defect[]).length}</span>
                  </div>
                  <div className="divide-y divide-line">
                    {(items as Defect[]).map((d) => (
                      <button key={d.id} onClick={() => (setList(false), setOpenId(d.id))} className="flex w-full items-center gap-3 py-2.5 text-start">
                        <span className="relative shrink-0">
                          {d.photos[0] ? (
                            <img src={d.photos[0]} alt="" className="size-14 rounded-xl object-cover" />
                          ) : (
                            <span className="grid size-14 place-items-center rounded-xl bg-paper text-ink/70">
                              <TradeIcon id={d.category} className="size-6" />
                            </span>
                          )}
                          <span className="absolute -end-1.5 -top-1.5 grid h-6 min-w-6 place-items-center rounded-md px-1 text-xs font-bold text-white ring-2 ring-sheet" style={{ background: SEVERITY[d.severity].color }}>
                            {d.no}
                          </span>
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold">{categoryOf(d.category).name}</span>
                          <span className="block truncate text-sm text-ink/65">{d.text || room(d.roomId)}</span>
                        </span>
                        <span className="flex shrink-0 items-center gap-1.5 text-xs text-ink/75">
                          <StatusGlyph status={d.status} />
                          {DEFECT_STATUS[d.status].short}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : null,
            )}
            {!all.length && <div className="py-6 text-center text-sm text-ink/60">בלי ליקויים בביקור הזה. כדי לסמן ליקוי, הקישו על המקום בתוכנית.</div>}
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
          title={categoryOf(open.category).name}
          no={open.no}
          history={open.history}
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
