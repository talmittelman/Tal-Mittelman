// Around the plan sheet: the tool dock (with a one-line "what to do now" under it) and the
// inspector for whatever is picked, or for the plan as a whole when nothing is.
import { useRef, useState, type ReactNode } from 'react'
import { retraceOpen, uploadImage } from './autotrace'
import { wallLengthM } from './geometry'
import { readPlanFile } from './io'
import { useEditor } from './store'
import { COLORS } from '../assistant/catalog'
import { rotOf } from '../data/plan'
import { furnName, keepInside, roomAtM } from './furniture'
import type { Tool } from './types'

// Tool icons are the plan symbols themselves, so the dock reads like the drawing.
const ICON: Record<Tool | 'undo' | 'redo', ReactNode> = {
  select: <path d="M6 3l12 9-5.5 1.2L16 20l-2.6 1.2-2.9-6.6L6 18z" fill="currentColor" stroke="none" />,
  wall: <rect x="3" y="9.5" width="18" height="5" fill="currentColor" stroke="none" />,
  door: (
    <>
      <path d="M4 20h4M16 20h4" strokeWidth="3" />
      <path d="M8 20V8" strokeWidth="2" />
      <path d="M8 8a12 12 0 0 1 8 12" strokeWidth="1.4" strokeDasharray="2 2" />
    </>
  ),
  window: (
    <>
      <path d="M2 12h3M19 12h3" strokeWidth="5" />
      <path d="M5 9.5h14M5 12h14M5 14.5h14" strokeWidth="1.4" />
    </>
  ),
  room: (
    <>
      <rect x="4" y="5" width="16" height="14" strokeDasharray="3 2.2" strokeWidth="1.8" />
      <path d="M9 12h6" strokeWidth="1.8" />
    </>
  ),
  calibrate: (
    <>
      <path d="M4 12h16" strokeWidth="1.8" />
      <path d="M4 8v8M20 8v8" strokeWidth="1.8" />
      <path d="M8 10v4M12 10v4M16 10v4" strokeWidth="1.2" />
    </>
  ),
  undo: <path d="M9 7L4 12l5 5M4.5 12H14a6 6 0 0 1 0 12" strokeWidth="2" transform="translate(0 -3)" />,
  redo: <path d="M15 7l5 5-5 5M19.5 12H10a6 6 0 0 0 0 12" strokeWidth="2" transform="translate(0 -3)" />,
}

export const Icon = ({ name }: { name: keyof typeof ICON }) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {ICON[name]}
  </svg>
)

export const TOOLS: { id: Tool; label: string; key: string }[] = [
  { id: 'select', label: 'Select', key: 'V' },
  { id: 'wall', label: 'Wall', key: 'W' },
  { id: 'door', label: 'Door', key: 'D' },
  { id: 'window', label: 'Window', key: 'N' },
  { id: 'room', label: 'Room', key: 'R' },
  { id: 'calibrate', label: 'Scale', key: 'C' },
]

const HINT: Record<Tool, string> = {
  select: 'Pick a wall, door, room or piece of furniture to edit it. Drag furniture or a wall to move it, drag the paper to move around.',
  wall: 'Drag to draw a wall, or click its two ends. Ends snap to other walls.',
  door: 'Click a wall to place a door.',
  window: 'Click a wall to place a window.',
  room: 'Drag across a room, from corner to corner.',
  calibrate: 'Drag along a length you know, such as a door or a dimension line.',
}

/** The dock: tools, undo and redo, and the assistant. Under it, what the chosen tool expects. */
/** `bare`: only the hint for the chosen tool (the planner workspace has its tools in the side rail). */
export function ToolDock({ onAssistant, bare }: { onAssistant: () => void; bare?: boolean }) {
  const tool = useEditor((s) => s.tool)
  const calibrating = useEditor((s) => !!s.calibration)
  const past = useEditor((s) => s.past.length)
  const future = useEditor((s) => s.future.length)
  const { setTool, undo, redo } = useEditor.getState()
  // The Select hint is for the first minute; once something has been picked it only adds noise.
  const [learned, setLearned] = useState(false)
  const picked = useEditor((s) => !!s.selectedId)
  if (picked && !learned) setLearned(true)
  const hint = tool !== 'select' || (!learned && !bare)
  const item = 'flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-[8px] px-1 py-1.5 text-[10px] font-bold leading-none transition-colors md:min-w-14 md:flex-none md:px-2 md:text-[11px]'
  return (
    <div
      className="pointer-events-none absolute inset-x-0 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-20 flex flex-col-reverse items-center gap-2 px-2 md:bottom-auto md:top-3 md:flex-col"
      onPointerDown={(e) => e.stopPropagation()}
    >
      {!bare && <nav aria-label="Drawing tools" className="pointer-events-auto flex w-full max-w-full items-stretch md:w-auto gap-0.5 rounded-button border border-line bg-surface p-1 shadow-[0_6px_24px_-10px_rgb(26_28_30/0.35)]">
        {TOOLS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTool(t.id)}
            aria-pressed={tool === t.id}
            title={`${t.label} (${t.key})`}
            className={`${item} ${tool === t.id ? 'bg-action-soft text-on-action-soft' : 'text-ink hover:bg-panel'}`}
          >
            <Icon name={t.id} />
            {t.label}
          </button>
        ))}
        <span className="mx-0.5 w-px shrink-0 self-stretch bg-line md:mx-1" />
        <button className={`${item} text-ink hover:bg-panel disabled:opacity-30`} onClick={undo} disabled={!past} title="Undo (Ctrl+Z)">
          <Icon name="undo" />
          Undo
        </button>
        <button className={`${item} hidden text-ink hover:bg-panel disabled:opacity-30 sm:flex`} onClick={redo} disabled={!future} title="Redo (Ctrl+Shift+Z)">
          <Icon name="redo" />
          Redo
        </button>
        <span className="mx-0.5 w-px shrink-0 self-stretch bg-line md:mx-1" />
        <button className={`${item} bg-action text-on-action hover:bg-action-hover`} onClick={onAssistant} title="Change the plan in words">
          <span className="grid h-[22px] place-items-center text-[13px] font-bold tracking-wide">AI</span>
          <span className="md:hidden">Ask</span>
          <span className="hidden md:inline">Assistant</span>
        </button>
      </nav>}
      {!calibrating && hint && (
        <div className="pointer-events-auto flex max-w-[min(36rem,calc(100vw-1rem))] items-center gap-3 rounded-pill bg-ink/90 py-1.5 pl-4 pr-1.5 text-[13px] text-surface shadow-md" role="status">
          <span className="py-1">{HINT[tool]}</span>
          {tool !== 'select' && (
            <button onClick={() => setTool('select')} className="shrink-0 rounded-pill bg-surface px-3 py-1 font-bold text-ink hover:bg-panel">
              {tool === 'wall' ? 'Done' : 'Cancel'}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

const field = 'w-24 rounded-[6px] bg-surface px-2 py-1.5 text-base tabular-nums outline-none ring-1 ring-line-strong focus:ring-2 focus:ring-focus md:text-sm'
const quiet = 'w-full rounded-control border border-line-strong bg-surface px-3 py-2 text-sm font-bold hover:bg-panel disabled:opacity-40'

function Num({ label, value, onChange, step = 0.05 }: { label: string; value: number; onChange: (v: number) => void; step?: number }) {
  return (
    <label className="flex items-center justify-between gap-2 text-sm">
      <span className="text-muted">{label}</span>
      <span className="flex items-center gap-1.5">
        <input
          type="number"
          className={field}
          step={step}
          min={0}
          value={+value.toFixed(3)}
          onChange={(e) => {
            const v = parseFloat(e.target.value)
            if (Number.isFinite(v) && v >= 0) onChange(v)
          }}
        />
        <span className="w-3 text-muted">m</span>
      </span>
    </label>
  )
}

/** What is picked: its sizes and a delete button. Null when nothing is picked. */
export function Selection() {
  const s = useEditor()
  const { plan } = s
  const wall = plan.walls.find((w) => w.id === s.selectedId)
  const opening = plan.openings.find((o) => o.id === s.selectedId)
  const room = plan.rooms.find((r) => r.id === s.selectedId)
  const furn = plan.furniture?.find((f) => f.id === s.selectedId)
  const picked = wall || opening || room || furn
  const del = 'w-full rounded-control px-3 py-2 text-sm font-bold text-critical ring-1 ring-inset ring-line hover:bg-critical/5'
  const head = (title: string, sub?: string) => (
    <div className="mb-3 flex items-baseline justify-between gap-2">
      <h3 className="text-base font-bold">{title}</h3>
      {sub && <span className="text-sm tabular-nums text-muted">{sub}</span>}
    </div>
  )

  const selection = picked && (
    <div className="space-y-3">
      {wall && (
        <>
          {head('Wall', `${wallLengthM(wall, plan.metersPerPx).toFixed(2)} m long`)}
          <Num label="Thickness" value={wall.thickness} step={0.01} onChange={(v) => s.updateWall(wall.id, { thickness: v })} />
          <Num label="Height" value={wall.height} onChange={(v) => s.updateWall(wall.id, { height: v })} />
          <p className="text-xs text-muted">Drag the wall to slide it sideways; the walls and rooms it meets follow. Drag its round ends to change its length.</p>
          {s.pickedAt !== null && (
            <div className="space-y-2 rounded-control bg-panel p-3">
              <p className="text-xs text-muted">Misread? Fix the spot you clicked:</p>
              <div className="grid grid-cols-3 gap-1.5">
                <button className={quiet} onClick={() => s.addOpening(wall.id, s.pickedAt!, 'door')}>Door</button>
                <button className={quiet} onClick={() => s.addOpening(wall.id, s.pickedAt!, 'window')}>Window</button>
                <button className={quiet} title="Take out a 1 m piece of wall, for an open passage" onClick={() => s.openGap(wall.id, s.pickedAt!, 1)}>Opening</button>
              </div>
            </div>
          )}
          <button className={del} onClick={s.deleteSelected}>Delete wall</button>
        </>
      )}
      {opening && (
        <>
          {head(opening.kind === 'door' ? 'Door' : 'Window')}
          <Num label="Width" value={opening.width} onChange={(v) => s.updateOpening(opening.id, { width: v })} />
          <Num label="Height" value={opening.height} onChange={(v) => s.updateOpening(opening.id, { height: v })} />
          {opening.kind === 'window' && <Num label="Sill height" value={opening.sill} onChange={(v) => s.updateOpening(opening.id, { sill: v })} />}
          <p className="text-xs text-muted">Drag it along its wall on the plan to move it.</p>
          <button className={quiet} onClick={() => s.switchKind(opening.id)}>Make it a {opening.kind === 'door' ? 'window' : 'door'}</button>
          <button className={del} onClick={s.deleteSelected}>Delete {opening.kind}</button>
        </>
      )}
      {furn?.id && <FurnitureEdit id={furn.id} />}
      {room && (
        <>
          {head('Room', `${(Math.abs(room.b.x - room.a.x) * Math.abs(room.b.y - room.a.y) * plan.metersPerPx ** 2).toFixed(1)} m²`)}
          <label className="block text-sm">
            <span className="mb-1 block text-muted">Name</span>
            <input className={`${field} w-full`} value={room.name} onChange={(e) => s.updateRoom(room.id, { name: e.target.value })} />
          </label>
          <p className="text-xs text-muted">Drag a corner on the plan to resize it. Pick the flooring in Finishes.</p>
          <button className={del} onClick={s.deleteSelected}>Delete room</button>
        </>
      )}
    </div>
  )

  return selection || null
}

const usePicked = () => useEditor((s) => !!s.selectedId && [...s.plan.walls, ...s.plan.openings, ...s.plan.rooms, ...(s.plan.furniture ?? [])].some((x) => x.id === s.selectedId))

/** Swatches offered for a piece: the catalog's colours, a short pick of them. */
const SWATCHES = ['white', 'beige', 'light grey', 'grey', 'black', 'navy', 'blue', 'sage', 'dark green', 'mustard', 'terracotta', 'pink', 'burgundy', 'brown', 'light wood', 'dark wood']
  .map((n) => COLORS.find((c) => c[0][0] === n))
  .filter((c): c is [string[], string] => !!c)

/** The picked piece of furniture: turn it, size it, colour it, copy or delete it. */
export function FurnitureEdit({ id }: { id: string }) {
  const s = useEditor()
  const f = s.plan.furniture?.find((x) => x.id === id)
  if (!f) return null
  const deg = Math.round((((rotOf(f) * 180) / Math.PI) % 360 + 360) % 360)
  // A size change can push the piece into a wall; keep it inside its room.
  const resize = (i: 0 | 1, v: number) => {
    if (v < 0.1) return
    const size: [number, number] = i === 0 ? [v, f.size[1]] : [f.size[0], v]
    const next = { ...f, size }
    s.updateFurniture(id, { size, at: keepInside(s.plan, next, f.at, roomAtM(s.plan, f.at[0], f.at[1])).at })
  }
  const turnBy = (d: number) => s.rotateFurniture(id, (d * Math.PI) / 180)
  return (
    <>
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h3 className="text-base font-bold">{furnName(f)}</h3>
        <span className="text-sm tabular-nums text-muted">{deg}°</span>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        <button className={quiet} onClick={() => turnBy(90)} title="Turn 90° to the left (Shift+R)">↺ 90°</button>
        <button className={quiet} onClick={() => turnBy(-90)} title="Turn 90° to the right (R)">↻ 90°</button>
      </div>
      <Num label="Width" value={f.size[0]} onChange={(v) => resize(0, v)} />
      <Num label="Depth" value={f.size[1]} onChange={(v) => resize(1, v)} />
      <Num label="Height" value={f.height} onChange={(v) => v >= 0.05 && s.updateFurniture(id, { height: v })} />
      <div>
        <span className="mb-1.5 block text-sm text-muted">Colour</span>
        <div className="flex flex-wrap gap-1.5">
          {SWATCHES.map(([names, hex]) => (
            <button
              key={hex}
              title={names[0]}
              aria-label={names[0]}
              aria-pressed={f.color === hex}
              onClick={() => s.updateFurniture(id, { color: hex })}
              className={`h-6 w-6 rounded-full ring-1 ring-inset ring-line-strong ${f.color === hex ? 'outline outline-2 outline-offset-2 outline-focus' : ''}`}
              style={{ background: hex }}
            />
          ))}
        </div>
      </div>
      <p className="text-xs text-muted">Drag it to move it, drag the round handle in front of it to turn it. Arrow keys nudge it 5 cm, R turns it. It stays inside its room.</p>
      <button className={quiet} onClick={() => s.duplicateFurniture(id)}>Duplicate</button>
      <button className="w-full rounded-control px-3 py-2 text-sm font-bold text-critical ring-1 ring-inset ring-line hover:bg-critical/5" onClick={s.deleteSelected}>
        Delete {furnName(f).toLowerCase()}
      </button>
    </>
  )
}

/** Phone: a sheet from the bottom when something is picked, or when "Plan details" is tapped. */
export function Inspector() {
  const picked = usePicked()
  const [open, setOpen] = useState(false)
  const select = useEditor((s) => s.select)
  return (
    <>
      {!picked && (
        <button onClick={() => setOpen(true)} className="absolute left-3 top-3 z-10 rounded-control border border-line bg-surface px-3 py-2 text-sm font-bold shadow-sm md:hidden">
          Plan details
        </button>
      )}
      {(picked || open) && (
        <div className="absolute inset-x-0 bottom-0 z-30 max-h-[60%] overflow-y-auto rounded-t-sheet border-t border-line bg-surface p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-[0_-8px_30px_-12px_rgb(26_28_30/0.3)] md:hidden" onPointerDown={(e) => e.stopPropagation()}>
          <div className="mb-2 flex justify-end">
            <button onClick={() => (setOpen(false), select(null))} className="rounded-pill bg-panel px-3 py-1 text-sm font-bold">
              Close
            </button>
          </div>
          {picked ? <Selection /> : <PlanDetails />}
        </div>
      )}
    </>
  )
}

/** Desktop, when the 3D walk takes the side of the screen: the picked item as a card in the corner of the walk, clear of the sheet. */
export function InspectorCard() {
  const picked = usePicked()
  if (!picked) return null
  return (
    <div className="absolute right-3 top-3 z-20 hidden max-h-[calc(100%-5.5rem)] w-72 overflow-y-auto rounded-button border border-line bg-surface p-4 shadow-[0_10px_30px_-12px_rgb(26_28_30/0.35)] md:block" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
      <Selection />
    </div>
  )
}

/** Desktop: a column to the right of the sheet, the picked item on top of the plan's details. */
export function InspectorColumn() {
  const picked = usePicked()
  return (
    <aside className="hidden w-80 shrink-0 overflow-y-auto border-s border-line bg-surface md:block">
      {picked && (
        <div className="border-b border-line p-4">
          <Selection />
        </div>
      )}
      <div className="p-4">
        <PlanDetails />
      </div>
    </aside>
  )
}

/** Where the sizes come from: numbers read off the plan, a length the user typed, or a guess. */
function SizeSource() {
  const plan = useEditor((s) => s.plan)
  const m = plan.measure
  if (m?.source === 'dims') {
    const who = m.reader === 'ai' ? 'Claude read' : 'Read'
    return (
      <p className="text-sm">
        <span className="font-bold text-verified">From the plan’s numbers.</span>{' '}
        <span className="text-muted">
          {who} {m.used} {m.used === 1 ? 'size' : 'sizes'} written on it{m.count > m.used ? ` and set aside ${m.count - m.used} that didn’t fit the rest` : ''}.
          {m.warped ? ' The sketch isn’t drawn to scale, so each part was stretched to its written size.' : ''} Check one length to be sure.
        </span>
      </p>
    )
  }
  if (plan.calibrated)
    return (
      <p className="text-sm">
        <span className="font-bold text-verified">Set by you.</span> <span className="text-muted">1 m is {(1 / plan.metersPerPx).toFixed(1)} px on the image.</span>
      </p>
    )
  return (
    <p className="text-sm text-medium">
      {m?.source === 'guess' ? 'No sizes could be read from the plan, so these are estimates. ' : 'Sizes are estimates. '}
      Drag along one length you know, such as a wall with a number on it, and type it.
    </p>
  )
}

export function PlanDetails() {
  const s = useEditor()
  const { plan } = s
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const totalLen = plan.walls.reduce((sum, w) => sum + wallLengthM(w, plan.metersPerPx), 0)
  const doors = plan.openings.filter((o) => o.kind === 'door').length
  const stat = (n: string | number, label: string) => (
    <div className="rounded-control bg-canvas px-3 py-2">
      <div className="text-lg font-bold tabular-nums leading-tight">{n}</div>
      <div className="text-xs text-muted">{label}</div>
    </div>
  )
  return (
    <div className="space-y-5">
      <section>
        <h3 className="mb-2 text-base font-bold">This plan</h3>
        <div className="grid grid-cols-2 gap-2">
          {stat(`${totalLen.toFixed(1)} m`, `of wall, ${plan.walls.length} pieces`)}
          {stat(plan.rooms.length, 'rooms')}
          {stat(doors, 'doors')}
          {stat(plan.openings.length - doors, 'windows')}
        </div>
      </section>

      <section className="space-y-2">
        <h3 className="text-base font-bold">Sizes</h3>
        <SizeSource />
        <button className={quiet} onClick={() => s.setTool('calibrate')}>
          {plan.calibrated ? 'Check one length' : 'Set one length you know'}
        </button>
      </section>

      <section className="space-y-2">
        <h3 className="text-base font-bold">Uploaded plan</h3>
        {plan.image && (
          <label className="flex items-center justify-between gap-2 text-sm">
            <span className="text-muted">Show it under the drawing</span>
            <input type="checkbox" className="h-5 w-5 accent-[var(--color-action)]" checked={s.showImage} onChange={s.toggleImage} />
          </label>
        )}
        <button className={quiet} disabled={busy} onClick={() => file.current?.click()}>
          {busy ? 'Reading…' : plan.image ? 'Replace the plan' : 'Upload a plan (PDF or image)'}
        </button>
        {plan.image && (
          <button
            className={quiet}
            disabled={busy}
            onClick={async () => {
              if (plan.walls.length && !confirm('Reading the plan again replaces the walls drawn now. You can undo it. Go ahead?')) return
              setBusy(true)
              await retraceOpen()
              setBusy(false)
            }}
          >
            Read walls from the plan again
          </button>
        )}
        {err && <p className="text-sm text-critical">{err}</p>}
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
      </section>

      <section className="hidden text-xs leading-relaxed text-muted md:block">
        <h3 className="mb-1 text-sm font-bold text-ink">Keys</h3>
        Letters V, W, D, N, R and C pick the tools. Esc steps back. Delete removes what is picked. F fits the plan to the screen. Hold Space and drag to move around. Hold Shift to draw without snapping.
      </section>
    </div>
  )
}
