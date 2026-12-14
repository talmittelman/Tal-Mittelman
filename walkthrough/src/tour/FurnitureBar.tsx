// In the walk, once a piece of furniture is picked: what you can do with it, in one bar at the top.
// Dragging the piece itself moves it; this bar turns, copies and deletes it.
import { rotOf } from '../data/plan'
import { furnName } from '../editor/furniture'
import { useEditor } from '../editor/store'

const btn = 'rounded-[8px] px-3 py-2 text-sm font-bold hover:bg-panel'

export function FurnitureBar() {
  const s = useEditor()
  const f = s.plan.furniture?.find((x) => x.id && x.id === s.selectedId)
  if (!f?.id) return null
  const id = f.id
  const deg = Math.round((((rotOf(f) * 180) / Math.PI) % 360 + 360) % 360)
  return (
    <div className="pointer-events-none absolute inset-x-0 top-14 z-20 flex justify-center px-2 sm:top-3">
      <div
        className="pointer-events-auto flex max-w-full flex-wrap items-center gap-1 rounded-button border border-line bg-surface/95 p-1 text-ink shadow-[0_6px_24px_-10px_rgb(26_28_30/0.45)] backdrop-blur"
        onPointerDown={(e) => e.stopPropagation()}
        role="toolbar"
        aria-label={`${furnName(f)} picked`}
      >
        <span className="px-2 text-sm font-bold">{furnName(f)}</span>
        <span className="pr-1 text-sm tabular-nums text-muted">{deg}°</span>
        <span className="hidden pr-1 text-xs text-muted sm:inline">drag it to move</span>
        <span className="mx-0.5 h-6 w-px bg-line" />
        <button className={btn} onClick={() => s.rotateFurniture(id, Math.PI / 2)} title="Turn 90° to the left (Shift+R)" aria-label="Turn left">↺</button>
        <button className={btn} onClick={() => s.rotateFurniture(id, -Math.PI / 2)} title="Turn 90° to the right (R)" aria-label="Turn right">↻</button>
        <button className={btn} onClick={() => s.duplicateFurniture(id)} title="Copy it (Ctrl+D)">Duplicate</button>
        <button className={`${btn} text-critical hover:bg-critical/5`} onClick={s.deleteSelected} title="Delete it (Delete)">Delete</button>
        <button className={`${btn} bg-action text-on-action hover:bg-action-hover`} onClick={() => s.select(null)}>Done</button>
      </div>
    </div>
  )
}
