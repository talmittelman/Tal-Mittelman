import { useRef, useState } from 'react'
import { wallLengthM } from './geometry'
import { retraceOpen, uploadImage } from './autotrace'
import { readPlanFile } from './io'
import { useEditor } from './store'
import type { Tool } from './types'

const btn = 'rounded-lg px-2.5 py-1.5 text-sm transition-colors disabled:opacity-40'
const field = 'w-24 rounded-md bg-surface px-2 py-1 text-sm outline-none ring-1 ring-line focus:ring-focus'

const TOOLS: { id: Tool; label: string; key: string }[] = [
  { id: 'calibrate', label: 'Calibrate scale', key: 'C' },
  { id: 'wall', label: 'Wall', key: 'W' },
  { id: 'door', label: 'Door', key: 'D' },
  { id: 'window', label: 'Window', key: 'N' },
  { id: 'room', label: 'Room', key: 'R' },
  { id: 'select', label: 'Select and edit', key: 'V' },
]

export function ToolRail() {
  const tool = useEditor((s) => s.tool)
  const setTool = useEditor((s) => s.setTool)
  const { undo, redo, past, future } = useEditor()
  return (
    <nav className="flex shrink-0 flex-row gap-1 overflow-x-auto border-b border-line bg-surface p-2 md:w-44 md:flex-col md:border-b-0 md:border-e">
      {TOOLS.map((t) => (
        <button key={t.id} onClick={() => setTool(t.id)} className={`${btn} flex shrink-0 items-center justify-between gap-3 text-start ${tool === t.id ? 'bg-action-soft font-bold text-on-action-soft' : 'bg-black/[0.04] hover:bg-black/[0.08]'}`}>
          <span>{t.label}</span>
          <kbd className="hidden text-[10px] opacity-50 md:inline">{t.key}</kbd>
        </button>
      ))}
      <div className="flex gap-1 md:mt-2">
        <button className={`${btn} bg-black/[0.04] hover:bg-black/[0.08]`} onClick={undo} disabled={!past.length} title="Ctrl+Z">↶ Undo</button>
        <button className={`${btn} bg-black/[0.04] hover:bg-black/[0.08]`} onClick={redo} disabled={!future.length} title="Ctrl+Shift+Z">↷</button>
      </div>
    </nav>
  )
}

const HINTS: Record<Tool, string> = {
  select: 'Click a wall, opening or room to select it. Drag a wall’s end points, or slide a door or window along its wall. Delete removes it.',
  calibrate: 'Click two points whose distance you know (a dimension line on the drawing, say), then type the real distance.',
  wall: 'Click to start a wall, click again to end it and start the next. Esc, right-click or double-click ends the run.',
  door: 'Click a wall to add a door.',
  window: 'Click a wall to add a window.',
  room: 'Drag a rectangle from corner to corner of a room. Each room gets a floor, a ceiling and a name on the map.',
}

function Num({ label, value, onChange, step = 0.05 }: { label: string; value: number; onChange: (v: number) => void; step?: number }) {
  return (
    <label className="flex items-center justify-between gap-2 text-sm">
      <span className="text-muted">{label}</span>
      <input type="number" className={field} step={step} min={0} value={+value.toFixed(3)} onChange={(e) => {
        const v = parseFloat(e.target.value)
        if (Number.isFinite(v) && v >= 0) onChange(v)
      }} />
    </label>
  )
}

export function SidePanel() {
  const s = useEditor()
  const { plan } = s
  const [meters, setMeters] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const wall = plan.walls.find((w) => w.id === s.selectedId)
  const opening = plan.openings.find((o) => o.id === s.selectedId)
  const room = plan.rooms.find((r) => r.id === s.selectedId)
  const totalLen = plan.walls.reduce((sum, w) => sum + wallLengthM(w, plan.metersPerPx), 0)
  const section = 'space-y-2 border-b border-line p-4'
  const h = 'text-xs font-semibold text-muted'
  const del = `${btn} w-full bg-rose-50 text-critical hover:bg-rose-100`

  return (
    <aside className="max-h-72 shrink-0 overflow-y-auto border-t border-line bg-surface md:max-h-none md:w-80 md:border-s md:border-t-0">
      <div className={section}>
        <div className="text-sm leading-relaxed text-ink">{HINTS[s.tool]}</div>
      </div>

      <div className={section}>
        <div className={h}>Background plan</div>
        <button className={`${btn} w-full bg-black/[0.04] hover:bg-black/[0.08]`} disabled={busy} onClick={() => file.current?.click()}>
          {busy ? 'Loading…' : plan.image ? 'Replace the plan (PDF or image)' : 'Upload a plan (PDF or image)'}
        </button>
        {plan.image && (
          <button
            className={`${btn} w-full bg-black/[0.04] hover:bg-black/[0.08]`}
            disabled={busy}
            onClick={async () => {
              if (plan.walls.length && !confirm('Detection will replace the walls already drawn. You can undo it. Continue?')) return
              setBusy(true)
              await retraceOpen()
              setBusy(false)
            }}
          >
            {busy ? 'Reading the plan…' : 'Detect walls from the plan'}
          </button>
        )}
        {err && <div className="text-sm text-critical">{err}</div>}
        <input ref={file} type="file" accept="application/pdf,image/png,image/jpeg,image/webp" hidden onChange={async (e) => {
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
        }} />
      </div>

      <div className={section}>
        <div className={h}>Scale</div>
        {plan.calibrated ? (
          <div className="text-sm text-emerald-700">Calibrated: 1 m = {(1 / plan.metersPerPx).toFixed(1)} pixels</div>
        ) : (
          <div className="text-sm text-amber-700">Sizes are still estimates. Calibrate the scale to make them exact.</div>
        )}
        {s.calibration && (
          <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); s.applyCalibration(parseFloat(meters)); setMeters('') }}>
            <span className="text-sm">Real distance:</span>
            <input autoFocus className={field} type="number" step="0.01" min="0" value={meters} onChange={(e) => setMeters(e.target.value)} placeholder="meters" />
            <button className={`${btn} bg-ink text-surface`}>Save distance</button>
          </form>
        )}
      </div>

      {wall && (
        <div className={section}>
          <div className={h}>Wall</div>
          <div className="text-sm">Length: {wallLengthM(wall, plan.metersPerPx).toFixed(2)} m</div>
          <Num label="Thickness (m)" value={wall.thickness} step={0.01} onChange={(v) => s.updateWall(wall.id, { thickness: v })} />
          <Num label="Height (m)" value={wall.height} onChange={(v) => s.updateWall(wall.id, { height: v })} />
          <button className={del} onClick={s.deleteSelected}>Delete wall</button>
        </div>
      )}
      {opening && (
        <div className={section}>
          <div className={h}>{opening.kind === 'door' ? 'Door' : 'Window'}</div>
          <Num label="Width (m)" value={opening.width} onChange={(v) => s.updateOpening(opening.id, { width: v })} />
          <Num label="Height (m)" value={opening.height} onChange={(v) => s.updateOpening(opening.id, { height: v })} />
          {opening.kind === 'window' && <Num label="Sill height (m)" value={opening.sill} onChange={(v) => s.updateOpening(opening.id, { sill: v })} />}
          <label className="flex items-center justify-between gap-2 text-sm">
            <span className="text-muted">Position on wall</span>
            <input type="range" min={0} max={1} step={0.005} value={opening.t} onChange={(e) => s.updateOpening(opening.id, { t: parseFloat(e.target.value) })} />
          </label>
          <button className={del} onClick={s.deleteSelected}>Delete</button>
        </div>
      )}
      {room && (
        <div className={section}>
          <div className={h}>Room</div>
          <label className="flex items-center justify-between gap-2 text-sm">
            <span className="text-muted">Name</span>
            <input className={`${field} w-40`} value={room.name} onChange={(e) => s.updateRoom(room.id, { name: e.target.value })} />
          </label>
          <div className="text-xs text-muted">Choose the flooring in the "Finishes" tab.</div>
          <button className={del} onClick={s.deleteSelected}>Delete room</button>
        </div>
      )}

      <div className="p-4 text-xs text-muted">
        {plan.walls.length} walls · {totalLen.toFixed(1)} m · {plan.openings.filter((o) => o.kind === 'door').length} doors · {plan.openings.filter((o) => o.kind === 'window').length} windows · {plan.rooms.length} rooms
      </div>
    </aside>
  )
}
