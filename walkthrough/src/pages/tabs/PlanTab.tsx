import { useEffect, useRef, useState } from 'react'
import { AssistantPanel } from '../../assistant/AssistantPanel'
import { applyOps } from '../../assistant/ops'
import { uploadImage } from '../../editor/autotrace'
import { readPlanFile } from '../../editor/io'
import { PlanCanvas } from '../../editor/PlanCanvas'
import { Inspector, InspectorColumn, ToolDock } from '../../editor/Panels'
import { useEditor } from '../../editor/store'
import type { Tool } from '../../editor/types'
import { planToDrawing } from '../../project/convert'
import { useApp } from '../../project/store'
import type { Project } from '../../project/types'
import { go, query } from '../../router'

const KEY_TOOLS: Record<string, Tool> = { v: 'select', c: 'calibrate', w: 'wall', d: 'door', n: 'window', r: 'room' }

export function PlanTab({ project }: { project: Project }) {
  const ask = query().get('ai')
  const [assistant, setAssistant] = useState(ask != null)
  const walls = useEditor((s) => s.plan.walls.length)
  const image = useEditor((s) => !!s.plan.image)
  const [manual, setManual] = useState(query().get('draw') != null)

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
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const t = KEY_TOOLS[e.key.toLowerCase()]
      if (t) s.setTool(t)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  if (project.source === 'demo') return <DemoPlan project={project} />

  return (
    <div className="flex h-full">
      <main className="relative min-h-0 min-w-0 flex-1">
        <PlanCanvas />
        <ToolDock onAssistant={() => setAssistant(true)} />
        <AutoNotice />
        {!walls && !image && !manual && !assistant && (
          <PlanStart
            onAssistant={() => setAssistant(true)}
            onManual={() => {
              setManual(true)
              useEditor.getState().setTool('wall')
            }}
          />
        )}
        {assistant && <AssistantPanel projectId={project.id} initial={ask || undefined} onClose={() => setAssistant(false)} />}
        <Inspector />
      </main>
      <InspectorColumn />
    </div>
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
        <p className="mb-5 mt-2 text-sm text-muted">Every route ends in the same place: a plan with walls, doors and windows that you can mark defects on and walk through in 3D.</p>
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
