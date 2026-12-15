import { useEffect, useRef, useState } from 'react'
import { AssistantPanel } from '../../assistant/AssistantPanel'
import { applyOps } from '../../assistant/ops'
import { uploadImage } from '../../editor/autotrace'
import { FURN_STEP, keepInside, movedTo, roomAtM } from '../../editor/furniture'
import { readPlanFile } from '../../editor/io'
import { PlanCanvas } from '../../editor/PlanCanvas'
import { Inspector, InspectorCard, InspectorColumn, ToolDock } from '../../editor/Panels'
import { useEditor } from '../../editor/store'
import type { Tool } from '../../editor/types'
import { planToDrawing } from '../../project/convert'
import { catalogOf, useApp } from '../../project/store'
import { areaOf, finishesCost, Rail, RailPanel, type Panel } from './PlannerRail'
import type { Plan, Room } from '../../data/plan'
import type { FinishOption, Project, StageId } from '../../project/types'
import { TourView } from '../../tour/TourView'
import { proComment, useFollowChanges } from './TourTab'
import { go, query } from '../../router'

const KEY_TOOLS: Record<string, Tool> = { v: 'select', c: 'calibrate', w: 'wall', d: 'door', n: 'window', r: 'room' }

/** What the Plan page shows: the sheet alone, the sheet with the 3D walk beside it, or the walk alone. */
type View = 'plan' | 'split' | 'walk'
const VIEW_KEY = 'plan-view'
const VIEWS: { id: View; label: string; wideOnly?: boolean }[] = [
  { id: 'plan', label: '2D' },
  { id: 'walk', label: '3D' },
  { id: 'split', label: 'Split', wideOnly: true },
]
const isWide = () => window.matchMedia('(min-width: 900px)').matches

interface Props {
  project: Project
  plan: Plan
  floorOf: (r: Room) => FinishOption | undefined
  wallColor: string
}


const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
export function PlanTab({ project, plan, floorOf, wallColor }: Props) {
  const ask = query().get('ai')
  const [assistant, setAssistant] = useState(ask != null)
  const walls = useEditor((s) => s.plan.walls.length)
  const image = useEditor((s) => !!s.plan.image)
  const [manual, setManual] = useState(query().get('draw') != null)
  const [asked, setAsked] = useState<View>(() => {
    const v = localStorage.getItem(VIEW_KEY) as View | null
    return v && VIEWS.some((x) => x.id === v) ? v : 'split'
  })
  const [wide, setWide] = useState(isWide)
  const [panel, setPanel] = useState<Panel | null>(() => (isWide() && project.drawing?.walls.length ? 'furniture' : null))
  const catalog = catalogOf(useApp((s) => s.settings))
  useEffect(() => {
    const on = () => setWide(isWide())
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  // Nothing to walk through yet, or no room for two panes: fall back to the sheet.
  const view: View = !walls ? 'plan' : asked === 'split' && !wide ? 'plan' : asked
  const pick = (v: View) => {
    localStorage.setItem(VIEW_KEY, v)
    setAsked(v)
  }

  useEffect(() => {
    useEditor.getState().open(project.id, project.drawing)
    setAssistant(query().get('ai') != null)
  }, [project.id]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement) return
      const s = useEditor.getState()
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        return e.shiftKey ? s.redo() : s.undo()
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') return s.redo()
      if (e.key === 'Delete' || e.key === 'Backspace') return s.deleteSelected()
      // A picked piece of furniture: R turns it, arrows nudge it, Ctrl+D copies it.
      const f = s.plan.furniture?.find((x) => x.id === s.selectedId)
      if (f?.id) {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
          e.preventDefault()
          return s.duplicateFurniture(f.id)
        }
        if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'r') return s.rotateFurniture(f.id, e.shiftKey ? Math.PI / 2 : -Math.PI / 2)
        const arrow = ARROWS[e.key]
        if (arrow) {
          e.preventDefault()
          const step = e.shiftKey ? 0.5 : FURN_STEP
          const to = keepInside(s.plan, f, [f.at[0] + arrow[0] * step, f.at[1] + arrow[1] * step], roomAtM(s.plan, f.at[0], f.at[1]))
          return s.updateFurniture(f.id, movedTo(to.at, to.room))
        }
        if (e.key === 'Escape') return s.select(null)
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const t = KEY_TOOLS[e.key.toLowerCase()]
      if (t) s.setTool(t)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  if (project.source === 'demo') return <DemoPlan project={project} />

  const openComments = project.comments.filter((c) => c.status !== 'done' && c.author === 'client').length
  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b border-line bg-surface px-2 py-1.5 sm:gap-3 sm:px-3" dir="ltr">
        {walls > 0 && (
          <div role="tablist" aria-label="View" className="flex gap-0.5 rounded-control bg-panel p-0.5">
            {VIEWS.filter((v) => wide || !v.wideOnly).map((v) => (
              <button
                key={v.id}
                role="tab"
                aria-selected={view === v.id}
                onClick={() => pick(v.id)}
                className={`rounded-[8px] px-3 py-1.5 text-sm transition-colors ${view === v.id ? 'bg-surface font-bold text-ink shadow-sm' : 'text-muted hover:text-ink'}`}
              >
                {v.label}
              </button>
            ))}
          </div>
        )}
        <UndoRedo />
        <div className="flex-1" />
        <a href={`#/p/${project.id}/comments`} className="flex items-center gap-1.5 rounded-control px-3 py-2 text-sm font-semibold ring-1 ring-inset ring-line-strong hover:bg-panel">
          Feedback
          {openComments > 0 && <span className="rounded-pill bg-critical px-1.5 text-xs tabular-nums text-white">{openComments}</span>}
        </a>
        <a href={`#/p/${project.id}/share`} className="whitespace-nowrap rounded-control bg-action px-3 py-2 text-sm font-semibold text-on-action hover:bg-action-hover">
          <span className="sm:hidden">Present</span>
          <span className="hidden sm:inline">Present to client</span>
        </a>
      </div>
      <div className="relative flex min-h-0 flex-1 flex-col md:flex-row">
        <Rail open={panel} onOpen={setPanel} onAssistant={() => setAssistant(true)} />
        {panel && <RailPanel panel={panel} catalog={catalog} onClose={() => setPanel(null)} />}
        <div className="flex min-h-0 min-w-0 flex-1">
          {view !== 'walk' && (
            <main className="relative min-h-0 min-w-0 flex-1">
              <PlanCanvas key={view} walker={view === 'split'} />
              <ToolDock bare onAssistant={() => setAssistant(true)} />
              <AutoNotice />
              {!walls && !image && !manual && !assistant && (
                <PlanStart
                  onAssistant={() => setAssistant(true)}
                  onManual={() => {
                    setManual(true)
                    setPanel('build')
                    useEditor.getState().setTool('wall')
                  }}
                />
              )}
              <Inspector />
            </main>
          )}
          {view !== 'plan' && (
            <section className={view === 'split' ? 'relative w-[46%] shrink-0 border-s border-line' : 'relative min-w-0 flex-1'} aria-label="3D walk">
              <PlanWalk project={project} plan={plan} floorOf={floorOf} wallColor={wallColor} map={view === 'walk'} />
              {view === 'split' && <InspectorCard />}
            </section>
          )}
          {view === 'plan' && <InspectorColumn />}
          {assistant && <AssistantPanel projectId={project.id} initial={ask || undefined} onClose={() => setAssistant(false)} />}
        </div>
      </div>
      <StatusStrip catalog={catalog} />
    </div>
  )
}

/** Undo and redo for the drawing, in the top bar. */
function UndoRedo() {
  const past = useEditor((s) => s.past.length)
  const future = useEditor((s) => s.future.length)
  const { undo, redo } = useEditor.getState()
  const b = 'grid size-9 place-items-center rounded-control text-lg text-ink hover:bg-panel disabled:opacity-30'
  return (
    <div className="flex">
      <button className={b} onClick={undo} disabled={!past} title="Undo (Ctrl+Z)" aria-label="Undo">↶</button>
      <button className={b} onClick={redo} disabled={!future} title="Redo (Ctrl+Shift+Z)" aria-label="Redo">↷</button>
    </div>
  )
}

/** Bottom strip: the size of the flat, what is in it, and what the picked finishes add. */
function StatusStrip({ catalog }: { catalog: ReturnType<typeof catalogOf> }) {
  const d = useEditor((s) => s.plan)
  const area = d.rooms.reduce((s, r) => s + areaOf(d, r.id), 0)
  const extra = finishesCost(d, catalog)
  return (
    <div className="hidden shrink-0 items-center gap-6 border-t border-line bg-surface px-4 py-2 text-sm text-muted md:flex" dir="ltr">
      <span>
        Area <b className="tabular-nums text-ink">{area.toFixed(0)} m²</b>
      </span>
      <span>
        Rooms <b className="tabular-nums text-ink">{d.rooms.length}</b>
      </span>
      <span>
        Furniture <b className="tabular-nums text-ink">{d.furniture?.length ?? 0} pieces</b>
      </span>
      <span>
        Finish upgrades <b className="tabular-nums text-ink">{extra ? `₪${extra.toLocaleString('en-US')}` : 'none'}</b>
      </span>
      <span id="planner-status" className="ms-auto truncate" role="status">
        Drag furniture from the left onto the plan. In 3D: click the floor to walk, drag to look.
      </span>
    </div>
  )
}

/** The walkable 3D of the plan being drawn. It rebuilds on every edit and keeps you where you stand. */
function PlanWalk({ project, plan, floorOf, wallColor, map }: Props & { map: boolean }) {
  const [stage, setStage] = useState<StageId>('finish')
  useFollowChanges(project, setStage)
  return (
    <TourView
      plan={plan}
      title={project.name}
      stage={stage}
      stages={plan.furniture.length ? ['structure', 'plaster', 'finish', 'furniture'] : ['structure', 'plaster', 'finish']}
      onStage={setStage}
      floorOf={floorOf}
      wallColor={wallColor}
      pins={project.comments}
      onComment={proComment(project.id, stage)}
      map={map}
      editable
      editBar={map}
    />
  )
}

/** First screen of an empty plan: the four ways in, so drawing is never a hidden tool. */
function PlanStart({ onAssistant, onManual }: { onAssistant: () => void; onManual: () => void }) {
  const file = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const template = (n: number) => {
    const s = useEditor.getState()
    s.commit((d) => applyOps(d, [{ op: 'create_plan', rooms_count: n, balcony: n >= 3 }]).drawing)
    s.setTool('select')
  }
  const option = 'flex flex-col items-start gap-1 rounded-button border border-line bg-surface p-4 text-start transition-colors hover:border-line-strong'
  return (
    <div className="fixed inset-0 z-40 overflow-y-auto bg-canvas/85 p-4 backdrop-blur-sm md:absolute md:z-10" dir="ltr">
      <div className="mx-auto mt-[2vh] max-w-2xl md:mt-[6vh] rounded-sheet border border-line bg-surface p-5 shadow-[0_20px_60px_-20px_rgb(26_28_30/0.35)] sm:p-6">
        <h2 className="font-display text-3xl font-semibold leading-tight">How do you want to start the plan?</h2>
        <p className="mb-5 mt-2 text-sm text-muted">Every route ends in the same place: a plan with walls, doors and windows that you can furnish, finish and walk through in 3D.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <button onClick={onAssistant} className={`${option} border-action bg-action text-on-action hover:bg-action-hover hover:border-action-hover sm:col-span-2`}>
            <span className="font-semibold">Describe it to the assistant</span>
            <span className="text-sm">"4-room apartment with a balcony and a study". The plan is ready in a second, and you can change it in words.</span>
          </button>
          <button className={option} disabled={busy} onClick={() => file.current?.click()}>
            <span className="font-semibold">{busy ? 'Reading the plan…' : 'From an existing plan: PDF or image'}</span>
            <span className="text-sm text-muted">Upload the architect’s plan and the walls, doors, windows and rooms are detected for you. Then check, fix and calibrate one distance.</span>
          </button>
          <div className={option}>
            <span className="font-semibold">Start from a template</span>
            <span className="mb-1 text-sm text-muted">A typical apartment, then adjust.</span>
            <span className="flex flex-wrap gap-1.5">
              {[3, 4, 5].map((n) => (
                <button key={n} onClick={() => template(n)} className="rounded-control bg-ink px-3 py-1.5 text-sm text-surface hover:bg-black">
                  {n} rooms
                </button>
              ))}
            </span>
          </div>
          <button onClick={onManual} className={`${option} sm:col-span-2`}>
            <span className="font-semibold">Draw by hand from scratch</span>
            <span className="text-sm text-muted">Wall by wall on a 1 m grid.</span>
          </button>
        </div>
        {err && <div className="mt-3 text-sm text-critical">{err}</div>}
        <a href="#/" className="mt-4 inline-block text-sm text-muted underline underline-offset-4 md:hidden">
          Back to projects
        </a>
        <input
          ref={file}
          type="file"
          accept="application/pdf,image/png,image/jpeg,image/webp"
          hidden
          onChange={async (e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (!f) return
            setBusy(true)
            setErr(null)
            try {
              await uploadImage(await readPlanFile(f))
            } catch (x) {
              setErr((x as Error).message || 'Couldn’t open the file. Try a PDF or an image (JPG, PNG).')
            } finally {
              setBusy(false)
            }
          }}
        />
      </div>
    </div>
  )
}

/** The demo apartment is built in code; a copy of it can be edited like any drawn plan. */
function DemoPlan({ project }: { project: Project }) {
  const copy = async () => {
    const p = await useApp.getState().create({ name: `${project.name} (editable copy)`, client: project.client, address: project.address, drawing: planToDrawing(project) })
    go(`/p/${p.id}/plan?ai=`)
  }
  return (
    <div className="grid h-full place-items-center p-8 text-center">
      <div className="max-w-md">
        <h2 className="font-display text-3xl font-semibold leading-tight">The demo apartment’s plan</h2>
        <p className="mt-2 text-sm text-muted">The demo apartment is locked so there is always a clean example. Make a copy and change anything in it: walls, rooms, and in words through the assistant.</p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <button onClick={copy} className="rounded-control bg-action px-4 py-2 text-sm font-semibold text-on-action hover:bg-action-hover">
            Editable copy with the AI assistant
          </button>
          <a href="#/new" className="rounded-control px-4 py-2 text-sm ring-1 ring-inset ring-line hover:bg-black/[0.04]">
            New project
          </a>
        </div>
      </div>
    </div>
  )
}

/** After a plan was read automatically: what was found, and the one thing left to do. */
function AutoNotice() {
  const plan = useEditor((s) => s.plan)
  const [hidden, setHidden] = useState<string | null>(null)
  const key = plan.image?.src.slice(-40) ?? ''
  const empty = !!plan.image && !plan.walls.length
  if (hidden === key || plan.calibrated || !(plan.auto || empty)) return null
  const doors = plan.openings.filter((o) => o.kind === 'door').length
  const windows = plan.openings.length - doors
  return (
    <div
      className="absolute inset-x-3 top-16 z-20 rounded-button border border-line bg-surface p-4 text-sm shadow-[0_10px_30px_-12px_rgb(26_28_30/0.35)] md:inset-x-auto md:bottom-3 md:left-3 md:top-auto md:w-80"
      dir="ltr"
      role="status"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-base font-bold">{empty ? 'No walls found in this image' : 'Plan read'}</h3>
        <button onClick={() => setHidden(key)} className="-mr-1 -mt-1 rounded-control px-2 py-1 text-muted hover:bg-panel" aria-label="Close">
          ✕
        </button>
      </div>
      {empty ? (
        <p className="mt-1 text-muted">Trace it with the Wall tool, or try a sharper photo or the PDF.</p>
      ) : (
        <>
          <p className="mt-1 tabular-nums">
            {plan.walls.length} walls, {doors} doors, {windows} windows, {plan.rooms.length} rooms.
          </p>
          <p className="mt-1 text-muted">Sizes are estimates. Drag along one length you know, like a door, to make them exact.</p>
          <p className="mt-1 text-muted">A wall where the plan has a door? Click that spot on the wall and pick Door or Opening.</p>
          <button onClick={() => useEditor.getState().setTool('calibrate')} className="mt-3 rounded-control bg-ink px-3 py-2 font-bold text-surface hover:bg-black">
            Set the scale
          </button>
        </>
      )}
    </div>
  )
}
