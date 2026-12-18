// The planner's right column, as in the Figma "Selected item" / "Selected surface" panels:
// a picked piece of furniture, or the floor of a room, as a short property sheet with a price.
import type { ReactNode } from 'react'
import { COLORS, FLOORS } from '../../assistant/catalog'
import { rotOf } from '../../data/plan'
import { furnName, keepInside, roomAtM } from '../../editor/furniture'
import { PlanDetails, Selection } from '../../editor/Panels'
import { useEditor } from '../../editor/store'
import { ils } from '../../project/catalog'
import { priceOf, roomArea, roomIdAt, SUPPLIER } from '../../project/furniturePrices'
import { findOption } from '../../project/pricing'
import type { FinishOption } from '../../project/types'

const btn = 'inline-flex h-12 flex-1 items-center justify-center rounded-button px-4 text-sm font-bold transition-colors'
const outline = `${btn} bg-surface text-ink ring-1 ring-inset ring-line-strong hover:bg-panel`
const danger = `${btn} bg-surface text-critical ring-1 ring-inset ring-line-strong hover:bg-critical/5`

export function PanelTitle({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="mb-4">
      <h2 className="font-display text-[1.45rem] font-semibold leading-tight">{title}</h2>
      {sub && <p className="mt-0.5 text-[13px] text-muted">{sub}</p>}
    </div>
  )
}

export function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-[42px] items-center justify-between gap-3 border-b border-line text-sm">
      <span className="text-muted">{label}</span>
      <span className="text-end font-bold tabular-nums">{children}</span>
    </div>
  )
}

/** Wood, dark wood, linen and black: the finishes a studio usually offers for a piece. */
const FINISHES: [string, string][] = [
  ['Oak', '#a8754a'],
  ['Walnut', '#5b3c24'],
  ['Linen', '#e8dfcf'],
  ['Black', '#1f2124'],
  ...(['white', 'light grey', 'sage', 'navy', 'terracotta'] as const)
    .map((n) => COLORS.find((c) => c[0][0] === n))
    .filter((c): c is [string[], string] => !!c)
    .map(([names, hex]): [string, string] => [names[0][0].toUpperCase() + names[0].slice(1), hex]),
]

export function Swatches({ items, value, onPick }: { items: [string, string][]; value?: string; onPick: (hex: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2.5">
      {items.map(([name, hex]) => (
        <button
          key={hex}
          title={name}
          aria-label={name}
          aria-pressed={value === hex}
          onClick={() => onPick(hex)}
          className={`size-[30px] rounded-full ring-1 ring-inset ring-black/15 ${value === hex ? 'outline outline-2 outline-offset-2 outline-action' : ''}`}
          style={{ background: hex }}
        />
      ))}
    </div>
  )
}

/** The picked piece: what it is, where, its size, turn, supplier, price and finish. */
function ItemPanel({ id }: { id: string }) {
  const s = useEditor()
  const f = s.plan.furniture?.find((x) => x.id === id)
  if (!f) return null
  const room = s.plan.rooms.find((r) => r.id === (f.room ?? roomIdAt(s.plan, f.at[0], f.at[1])))
  const deg = Math.round((((rotOf(f) * 180) / Math.PI) % 360 + 360) % 360)
  const resize = (i: 0 | 1, cm: number) => {
    const v = cm / 100
    if (!(v >= 0.1)) return
    const size: [number, number] = i === 0 ? [v, f.size[1]] : [f.size[0], v]
    s.updateFurniture(id, { size, at: keepInside(s.plan, { ...f, size }, f.at, roomAtM(s.plan, f.at[0], f.at[1])).at })
  }
  const num = 'w-14 rounded-[6px] bg-transparent px-1 py-0.5 text-end font-bold tabular-nums outline-none hover:bg-panel focus:bg-surface focus:ring-2 focus:ring-focus'
  const turn = 'grid size-7 place-items-center rounded-full text-base font-normal hover:bg-panel'
  return (
    <>
      <PanelTitle title={furnName(f)} sub={room ? `Picked in ${room.name}` : 'Picked'} />
      <Row label="Size">
        <span className="inline-flex items-center">
          <input aria-label="Width in cm" className={num} type="number" value={Math.round(f.size[0] * 100)} onChange={(e) => resize(0, +e.target.value)} />
          <span className="px-0.5">×</span>
          <input aria-label="Depth in cm" className={num} type="number" value={Math.round(f.size[1] * 100)} onChange={(e) => resize(1, +e.target.value)} />
          <span className="ps-1">cm</span>
        </span>
      </Row>
      <Row label="Turn">
        <span className="inline-flex items-center gap-1">
          <button className={turn} onClick={() => s.rotateFurniture(id, Math.PI / 2)} title="Turn 90° left (Shift+R)" aria-label="Turn left">↺</button>
          <span className="w-9 text-center">{deg}°</span>
          <button className={turn} onClick={() => s.rotateFurniture(id, -Math.PI / 2)} title="Turn 90° right (R)" aria-label="Turn right">↻</button>
        </span>
      </Row>
      <Row label="Supplier">{SUPPLIER}</Row>
      <Row label="Price">{ils(priceOf(f))}</Row>
      <h3 className="mb-2 mt-4 text-sm font-semibold">Finish</h3>
      <Swatches items={FINISHES} value={f.color} onPick={(hex) => s.updateFurniture(id, { color: hex })} />
      <div className="mt-4 flex gap-2">
        <button className={outline} onClick={() => s.duplicateFurniture(id)}>Duplicate</button>
        <button className={danger} onClick={s.deleteSelected}>Remove</button>
      </div>
      <p className="mt-4 text-xs leading-relaxed text-muted">Drag it to move it, drag the round handle to turn it. Arrow keys nudge it 5 cm, R turns it.</p>
    </>
  )
}

const LAYING: Record<string, string> = { oak: 'Straight planks', porcelain: 'Straight joints', tile: 'Grid', deck: 'Boards' }

/** A floor swatch that reads as its material: planks, tiles or speckles. */
export function floorSwatch(o?: FinishOption): string {
  const c = !o ? '#ddd' : o.color && o.color.toLowerCase() !== '#ffffff' ? o.color : ({ oak: '#c49a6c', porcelain: '#e4e1db', tile: '#dde3e6', deck: '#9b7653' } as Record<string, string>)[o.texture ?? ''] ?? '#ddd'
  if (o?.id === 'terrazzo') return `radial-gradient(circle at 30% 40%, #8b8277 1.5px, transparent 2px) 0 0/14px 12px, radial-gradient(circle at 70% 70%, #b8ab9b 1.5px, transparent 2px) 0 0/11px 13px, ${c}`
  if (o?.texture === 'oak' || o?.texture === 'deck')
    return `repeating-linear-gradient(0deg, transparent 0 15px, rgb(0 0 0/.14) 15px 16px), repeating-linear-gradient(90deg, transparent 0 55px, rgb(0 0 0/.1) 55px 56px), ${c}`
  if (o?.texture === 'porcelain' || o?.texture === 'tile') {
    const n = o.texture === 'tile' ? 14 : 38
    return `repeating-linear-gradient(0deg, transparent 0 ${n}px, rgb(0 0 0/.12) ${n}px ${n + 1}px), repeating-linear-gradient(90deg, transparent 0 ${n}px, rgb(0 0 0/.12) ${n}px ${n + 1}px), ${c}`
  }
  return c
}

/** A room's floor: its material, how it is laid, supplier and price; pick another, or give it to every room. */
export function FloorPanel({ roomId, catalog }: { roomId: string; catalog: FinishOption[] }) {
  const plan = useEditor((s) => s.plan)
  const room = plan.rooms.find((r) => r.id === roomId)
  if (!room) return null
  const o = findOption(catalog, room.floor)
  const area = roomArea(plan, room.id)
  const set = (id: string, all = false) => useEditor.getState().commit((d) => ({ ...d, rooms: d.rooms.map((r) => (all || r.id === room.id ? { ...r, floor: id } : r)) }))
  const floors = FLOORS.map((f) => findOption(catalog, f.id)).filter((x): x is FinishOption => !!x)
  return (
    <>
      <PanelTitle title="Floor" sub={`${room.name}, ${area.toFixed(1)} m²`} />
      <Row label="Material">
        <select value={room.floor} onChange={(e) => set(e.target.value)} className="max-w-[9.5rem] cursor-pointer appearance-none bg-transparent text-end font-bold outline-none hover:underline">
          {floors.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
      </Row>
      <Row label="Laying">{LAYING[o?.texture ?? ''] ?? '—'}</Row>
      <Row label="Supplier">{SUPPLIER}</Row>
      <Row label="Price">{!o || o.standard || !o.price ? 'Included' : `+${ils(o.price * area)}`}</Row>
      <h3 className="mb-2 mt-4 text-sm font-semibold">Tone</h3>
      <div className="flex flex-wrap gap-2.5">
        {floors.map((x) => (
          <button
            key={x.id}
            title={x.name}
            aria-label={x.name}
            aria-pressed={room.floor === x.id}
            onClick={() => set(x.id)}
            className={`size-[30px] rounded-full ring-1 ring-inset ring-black/15 ${room.floor === x.id ? 'outline outline-2 outline-offset-2 outline-action' : ''}`}
            style={{ background: floorSwatch(x) }}
          />
        ))}
      </div>
      <button className={`${outline} mt-4 w-full flex-none`} onClick={() => set(room.floor, true)}>
        Apply to all rooms
      </button>
    </>
  )
}

/**
 * What the right column shows: the picked piece, else the picked room's floor (or, in 3D, the floor of
 * the room you stand in), else the picked wall or door, else the plan's own details.
 */
export function SideColumn({ catalog, standingIn }: { catalog: FinishOption[]; standingIn?: string | null }) {
  const plan = useEditor((s) => s.plan)
  const selected = useEditor((s) => s.selectedId)
  const furn = plan.furniture?.find((f) => f.id === selected)
  const room = plan.rooms.find((r) => r.id === selected) ?? plan.rooms.find((r) => r.id === standingIn)
  const other = !furn && !room && selected && [...plan.walls, ...plan.openings].some((x) => x.id === selected)
  return (
    <aside className="hidden w-[260px] shrink-0 overflow-y-auto border-s border-line bg-surface px-5 py-5 md:block" aria-label="Properties" onPointerDown={(e) => e.stopPropagation()}>
      {furn?.id ? (
        <ItemPanel id={furn.id} />
      ) : room ? (
        <>
          <FloorPanel roomId={room.id} catalog={catalog} />
          {room.id === selected && (
            <div className="mt-6 border-t border-line pt-4">
              <Selection />
            </div>
          )}
        </>
      ) : other ? (
        <Selection />
      ) : (
        <PlanDetails />
      )}
    </aside>
  )
}
