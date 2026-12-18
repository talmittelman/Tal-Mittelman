import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AssistantPanel } from '../../assistant/AssistantPanel'
import { applyOps } from '../../assistant/ops'
import { uploadImage } from '../../editor/autotrace'
import { FURN_STEP, keepInside, movedTo, roomAtM } from '../../editor/furniture'
import { readPlanFile } from '../../editor/io'
import { PlanCanvas } from '../../editor/PlanCanvas'
import { Inspector, ToolDock } from '../../editor/Panels'
import { useEditor } from '../../editor/store'
import type { Tool } from '../../editor/types'
import { drawingToPlan, planToDrawing } from '../../project/convert'
import { ils } from '../../project/catalog'
import { optionTotal, roomArea, roomIdAt } from '../../project/furniturePrices'
import { activeOf, addOption, optionName, optionsOf, switchOption } from '../../project/options'
import { findOption } from '../../project/pricing'
import { useTour } from '../../store/useTour'
import { BRAND, Mark } from '../Shell'
import { FeedbackPanel } from './FeedbackPanel'
import { SideColumn } from './PlannerSide'
import { PresentDialog } from './PresentDialog'
import { catalogOf, useApp } from '../../project/store'
import { Rail, RailPanel, type Panel } from './PlannerRail'
import type { Plan, Room } from '../../data/plan'
import type { FinishOption, PinComment, Project, StageId } from '../../project/types'
import { TourView } from '../../tour/TourView'
import { proComment } from './TourTab'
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
  /** Opened over the planner: the Present dialog or the Feedback panel (routes /share and /comments). */
  overlay?: 'present' | 'feedback' | null
}

/** Existing = the apartment as it is today (walls only); Proposed = the design. */
type Phase = 'existing' | 'proposed'

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
export function PlanTab({ project, plan, floorOf, wallColor, overlay = null }: Props) {
  const ask = query().get('ai')
  const [assistant, setAssistant] = useState(ask != null)
  const walls = useEditor((s) => s.plan.walls.length)
  const image = useEditor((s) => !!s.plan.image)
  const drawing = useEditor((s) => s.plan)
  const selected = useEditor((s) => s.selectedId)
  const standing = useTour((s) => s.roomId)
  const mode = useTour((s) => s.mode)
  const [manual, setManual] = useState(query().get('draw') != null)
  const [phase, setPhase] = useState<Phase>('proposed')
  const [focus, setFocus] = useState<{ id: string; x: number; z: number } | null>(null)
  const [commentNext, setCommentNext] = useState(false)
  const [asked, setAsked] = useState<View>(() => {
    const v = localStorage.getItem(VIEW_KEY) as View | null
    return v && VIEWS.some((x) => x.id === v) ? v : 'plan'
  })
  const [wide, setWide] = useState(isWide)
  const [panel, setPanel] = useState<Panel | null>(() => (isWide() && project.drawing?.walls.length ? 'furniture' : null))
  const settings = useApp((s) => s.settings)
  const catalog = catalogOf(settings)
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

  const active = activeOf(project)
  const firstOption = optionsOf(project)[0].id
  const onOption = (c: PinComment) => (c.option ?? firstOption) === active
  const numbered = project.comments.map((c, i) => ({ c, no: i + 1 })).filter(({ c }) => c.status !== 'done' && onOption(c))
  const openCount = project.comments.filter((c) => c.status !== 'done' && c.author === 'client').length
  const existing = phase === 'existing'
  // The room the totals and the floor panel talk about: picked, holding the picked piece, or where you stand in 3D.
  const pickedFurn = drawing.furniture?.find((f) => f.id === selected)
  const focusRoom = drawing.rooms.find((r) => r.id === selected)?.id ?? (pickedFurn ? pickedFurn.room ?? roomIdAt(drawing, pickedFurn.at[0], pickedFurn.at[1]) : view !== 'plan' ? standing : null)
  const route = (to: 'plan' | 'share' | 'comments') => go(`/p/${project.id}/${to}`)
  const showComment = (id: string) => {
    const c = project.comments.find((x) => x.id === id)
    if (!c) return
    if (c.option && c.option !== active) switchOption(project.id, c.option)
    setPhase('proposed')
    setFocus({ id: c.id, x: c.x, z: c.z })
    if (view === 'plan') pick('walk')
  }
  const comment = () => {
    setPhase('proposed')
    if (view === 'plan') {
      setCommentNext(true)
      pick('walk')
    } else useTour.getState().setMode(mode === 'comment' ? 'walk' : 'comment')
  }
  const bar = (
    <FloatingBar
      phase={phase}
      onPhase={(p) => {
        setPhase(p)
        if (p === 'existing') useEditor.getState().select(null)
      }}
      commenting={view !== 'plan' && mode === 'comment'}
      onComment={comment}
      onAssistant={() => setAssistant(true)}
    />
  )

  return (
    <div className="flex h-full flex-col bg-canvas text-ink" dir="ltr">
      <TopBar project={project} view={view} onView={pick} walls={walls > 0} wide={wide} openCount={openCount} feedbackOpen={overlay === 'feedback'} onFeedback={() => route(overlay === 'feedback' ? 'plan' : 'comments')} onPresent={() => route('share')} />
      <div className="relative flex min-h-0 flex-1 flex-col md:flex-row">
        <Rail open={panel} onOpen={setPanel} onAssistant={() => setAssistant(true)} />
        {panel && <RailPanel panel={panel} catalog={catalog} onClose={() => setPanel(null)} />}
        <div className="relative flex min-h-0 min-w-0 flex-1">
          {view !== 'walk' && (
            <main className="relative min-h-0 min-w-0 flex-1">
              <PlanCanvas key={view} walker={view === 'split'} hideFurniture={existing} pins={existing ? [] : numbered.map(({ c, no }) => ({ id: c.id, no, x: c.x, z: c.z }))} onPin={(id) => (overlay === 'feedback' ? showComment(id) : route('comments'))} />
              {existing && (
                <div className="absolute inset-0 z-10 flex items-start justify-center bg-canvas/10 pt-4" onPointerDown={(e) => e.stopPropagation()}>
                  <span className="rounded-pill bg-ink/90 px-4 py-2 text-[13px] text-surface">Existing: the apartment as it is today. Switch to Proposed to design.</span>
                </div>
              )}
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
              {view === 'plan' && walls > 0 && <div className="pointer-events-none absolute inset-x-0 bottom-4 z-20 hidden justify-center px-16 md:flex">{bar}</div>}
              <Inspector />
            </main>
          )}
          {view !== 'plan' && (
            <section className={view === 'split' ? 'relative w-[46%] shrink-0 border-s border-line' : 'relative min-w-0 flex-1'} aria-label="3D walk">
              <PlanWalk
                project={project}
                plan={plan}
                floorOf={floorOf}
                wallColor={wallColor}
                catalog={catalog}
                existing={existing}
                focus={focus}
                commentNext={commentNext}
                onCommentStarted={() => setCommentNext(false)}
                pins={project.comments.filter(onOption)}
                bar={bar}
              />
            </section>
          )}
          {overlay === 'feedback' ? (
            <FeedbackPanel project={project} plan={plan} focused={focus?.id ?? null} onShow={showComment} onClose={() => route('plan')} onNewRound={() => route('share')} />
          ) : (
            <SideColumn catalog={catalog} standingIn={view !== 'plan' ? standing : null} />
          )}
          {assistant && <AssistantPanel projectId={project.id} initial={ask || undefined} onClose={() => setAssistant(false)} />}
        </div>
      </div>
      <StatusStrip project={project} catalog={catalog} roomId={focusRoom ?? null} hint={view === 'plan' ? 'Drag items from the left. Drag the corner handles to resize.' : 'Click the floor to walk. Drag to look. Pick a room to change its floor.'} />
      {overlay === 'present' && <PresentDialog project={project} catalog={catalog} pro={settings.pro} onClose={() => route('plan')} />}
    </div>
  )
}

/** The planner's own top bar (it replaces the site header here): project, options, view, undo, Feedback and Present. */
function TopBar({ project, view, onView, walls, wide, openCount, feedbackOpen, onFeedback, onPresent }: { project: Project; view: View; onView: (v: View) => void; walls: boolean; wide: boolean; openCount: number; feedbackOpen: boolean; onFeedback: () => void; onPresent: () => void }) {
  const options = optionsOf(project)
  const active = activeOf(project)
  const seg = 'flex shrink-0 items-center gap-0.5 rounded-button bg-surface p-1 ring-1 ring-inset ring-line'
  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line bg-panel px-2 sm:gap-3 sm:px-4">
      <a href="#/" className="flex min-w-0 shrink items-baseline gap-2" aria-label={`${BRAND}, all projects`}>
        <span className="sm:hidden">
          <Mark size={26} />
        </span>
        <span className="hidden font-display text-[1.45rem] font-semibold leading-none sm:inline">{BRAND}</span>
        <span className="hidden truncate text-[17px] text-muted lg:inline">/ {project.name}</span>
      </a>
      <div className={seg} role="tablist" aria-label="Design option">
        {options.map((o) => (
          <button key={o.id} role="tab" aria-selected={o.id === active} onClick={() => switchOption(project.id, o.id)} className={`h-8 rounded-[8px] px-2.5 text-sm sm:px-3.5 ${o.id === active ? 'bg-action font-bold text-on-action' : 'text-muted hover:text-ink'}`}>
            <span className="sm:hidden">{o.name.replace('Option ', '')}</span>
            <span className="hidden sm:inline">{o.name}</span>
          </button>
        ))}
        <button onClick={() => addOption(project.id)} className="h-8 rounded-[8px] px-2.5 text-muted hover:bg-panel hover:text-ink" title="New option: a copy of this one to change" aria-label="Add a design option">
          +
        </button>
      </div>
      {walls && (
        <div className={seg} role="tablist" aria-label="View">
          {VIEWS.filter((v) => wide || !v.wideOnly).map((v) => (
            <button key={v.id} role="tab" aria-selected={view === v.id} onClick={() => onView(v.id)} className={`h-8 rounded-[8px] px-2.5 text-sm sm:px-3.5 ${view === v.id ? 'bg-panel font-bold text-ink' : 'text-muted hover:text-ink'}`}>
              {v.label}
            </button>
          ))}
        </div>
      )}
      <UndoRedo />
      <div className="flex-1" />
      <button onClick={onFeedback} aria-pressed={feedbackOpen} className={`hidden h-11 items-center gap-2 rounded-button px-4 text-sm font-bold ring-1 ring-inset sm:flex ${feedbackOpen ? 'bg-action-soft text-on-action-soft ring-action-soft' : 'bg-surface ring-line-strong hover:bg-panel'}`}>
        Feedback
        {openCount > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-pill bg-critical px-1.5 text-xs tabular-nums text-white">{openCount}</span>}
      </button>
      <button onClick={onFeedback} className="relative grid size-10 place-items-center rounded-button bg-surface ring-1 ring-inset ring-line-strong sm:hidden" aria-label="Feedback">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden>
          <path d="M4 5h16v11H9l-5 4z" />
        </svg>
        {openCount > 0 && <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-pill bg-critical px-1 text-[10px] text-white">{openCount}</span>}
      </button>
      <button onClick={onPresent} className="h-11 whitespace-nowrap rounded-button bg-action px-3 text-sm font-bold text-on-action hover:bg-action-hover sm:px-4">
        <span className="sm:hidden">Present</span>
        <span className="hidden sm:inline">Present to client</span>
      </button>
    </header>
  )
}

/** The bar over the canvas: Existing / Proposed, a comment, and the assistant. */
function FloatingBar({ phase, onPhase, commenting, onComment, onAssistant }: { phase: Phase; onPhase: (p: Phase) => void; commenting: boolean; onComment: () => void; onAssistant: () => void }) {
  const chip = 'h-9 rounded-control px-3 text-sm ring-1 ring-inset transition-colors'
  return (
    <div className="pointer-events-auto flex items-center gap-1.5 rounded-[14px] border border-line bg-surface p-1.5 shadow-[0_8px_28px_-12px_rgb(26_28_30/0.4)]" onPointerDown={(e) => e.stopPropagation()}>
      {(['existing', 'proposed'] as const).map((p) => (
        <button key={p} aria-pressed={phase === p} onClick={() => onPhase(p)} className={`${chip} ${phase === p ? 'bg-action-soft font-bold text-on-action-soft ring-action-soft' : 'bg-surface ring-line-strong hover:bg-panel'}`}>
          {p === 'existing' ? 'Existing' : 'Proposed'}
        </button>
      ))}
      <button onClick={onComment} aria-pressed={commenting} className={`h-11 whitespace-nowrap rounded-button px-4 text-sm font-bold ring-1 ring-inset ${commenting ? 'bg-ink text-surface ring-ink' : 'ring-line-strong hover:bg-panel'}`}>
        {commenting ? 'Click a spot… (cancel)' : '+ Comment'}
      </button>
      <button onClick={onAssistant} className="h-11 whitespace-nowrap rounded-button bg-action px-4 text-sm font-bold text-on-action hover:bg-action-hover">
        <span className="me-1.5 tracking-wide">AI</span>
        Change in words
      </button>
    </div>
  )
}

/** Undo and redo for the drawing, in the top bar. */
function UndoRedo() {
  const past = useEditor((s) => s.past.length)
  const future = useEditor((s) => s.future.length)
  const { undo, redo } = useEditor.getState()
  const b = 'grid size-9 place-items-center rounded-control text-lg text-ink hover:bg-black/[0.05] disabled:opacity-30'
  return (
    <div className="hidden sm:flex">
      <button className={b} onClick={undo} disabled={!past} title="Undo (Ctrl+Z)" aria-label="Undo">↶</button>
      <button className={b} onClick={redo} disabled={!future} title="Redo (Ctrl+Shift+Z)" aria-label="Redo">↷</button>
    </div>
  )
}

/** Bottom strip: what this option costs, what the room in focus costs, the area, and a hint. */
function StatusStrip({ project, catalog, roomId, hint }: { project: Project; catalog: FinishOption[]; roomId: string | null; hint: string }) {
  const d = useEditor((s) => s.plan)
  const area = d.rooms.reduce((s, r) => s + roomArea(d, r.id), 0)
  const room = d.rooms.find((r) => r.id === roomId)
  return (
    <div className="hidden h-9 shrink-0 items-center gap-7 border-t border-line bg-panel px-5 text-[13px] text-muted md:flex">
      <span>
        {optionName(project)} total <b className="ms-1.5 tabular-nums text-ink">{ils(optionTotal(d, catalog))}</b>
      </span>
      {room && (
        <span>
          {room.name} <b className="ms-1.5 tabular-nums text-ink">{ils(optionTotal(d, catalog, room.id))}</b>
        </span>
      )}
      <span>
        Area <b className="ms-1.5 tabular-nums text-ink">{area.toFixed(0)} m²</b>
      </span>
      <span id="planner-status" className="ms-auto truncate" role="status">
        {hint}
      </span>
    </div>
  )
}

/** The walkable 3D of the plan being drawn. It rebuilds on every edit and keeps you where you stand. */
function PlanWalk({ project, plan, floorOf, wallColor, catalog, existing, focus, pins, commentNext, onCommentStarted, bar }: Omit<Props, 'overlay'> & { catalog: FinishOption[]; existing: boolean; focus: { id: string; x: number; z: number } | null; pins: PinComment[]; commentNext: boolean; onCommentStarted: () => void; bar: ReactNode }) {
  const started = useTour((s) => s.started)
  useEffect(() => {
    if (started && commentNext) {
      useTour.getState().setMode('comment')
      onCommentStarted()
    }
  }, [started, commentNext]) // eslint-disable-line react-hooks/exhaustive-deps
  // Existing: the same walls, no furniture, the standard floors and white walls.
  const before = useMemo(() => (existing ? drawingToPlan({ ...project.drawing, furniture: [] }, project.name) : plan), [existing, plan]) // eslint-disable-line react-hooks/exhaustive-deps
  const standardFloor = useMemo(() => (r: Room) => findOption(catalog, r.floor), [catalog])
  const stage: StageId = existing ? 'finish' : plan.furniture.length ? 'furniture' : 'finish'
  return (
    <TourView
      plan={before}
      title={existing ? 'Existing' : optionName(project)}
      stage={stage}
      stages={[stage]}
      onStage={() => {}}
      floorOf={existing ? standardFloor : floorOf}
      wallColor={existing ? '#efebe4' : wallColor}
      pins={existing ? [] : pins}
      onComment={existing ? undefined : (c) => proComment(project.id, stage)({ ...c, ...({ option: activeOf(project) } as object) })}
      focus={focus}
      map
      editable={!existing}
      editBar={false}
      ownCommentButton
      toolbarStart={<div className="flex [&>div]:border-0 [&>div]:p-0 [&>div]:shadow-none">{bar}</div>}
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
          <p className="mt-1 text-muted">
            {plan.measure?.source === 'guess' ? 'No written sizes could be read, so sizes are estimates. ' : 'Sizes are estimates. '}
            Drag along one length you know, like a wall with a number on it, to make them exact.
          </p>
          <p className="mt-1 text-muted">A wall where the plan has a door? Click that spot on the wall and pick Door or Opening.</p>
          <button onClick={() => useEditor.getState().setTool('calibrate')} className="mt-3 rounded-control bg-ink px-3 py-2 font-bold text-surface hover:bg-black">
            Set one length
          </button>
        </>
      )}
    </div>
  )
}
