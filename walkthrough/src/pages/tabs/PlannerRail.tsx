// The home-planner side rail: Build, Furniture, Materials, Views and the assistant.
// Each opens a catalog panel beside the canvas. Furniture is dragged onto the plan or clicked to add.
import { useMemo, useState } from 'react'
import { COLORS, FLOORS, FURNITURE, VIEWS, type FurnitureSpec } from '../../assistant/catalog'
import { applyOps } from '../../assistant/ops'
import type { FurnitureKind } from '../../data/plan'
import { FURN_MIME } from '../../editor/PlanCanvas'
import { Icon, TOOLS } from '../../editor/Panels'
import { useEditor } from '../../editor/store'
import type { Drawing } from '../../editor/types'
import { FurnGlyph } from '../../editor/furnGlyph'
import { ils } from '../../project/catalog'
import { FURNITURE_PRICE } from '../../project/furniturePrices'
import { findOption } from '../../project/pricing'
import { floorSwatch } from './PlannerSide'
import type { FinishOption } from '../../project/types'

export type Panel = 'build' | 'furniture' | 'materials' | 'views'

const RAIL: { id: Panel | 'ai'; label: string; glyph: string }[] = [
  { id: 'build', label: 'Build', glyph: 'M4 20V4h16v16zM4 12h9M13 4v16' },
  { id: 'furniture', label: 'Furniture', glyph: 'M4 18v-6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v6M4 15h16M6 18v2M18 18v2M7 10V7a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v3' },
  { id: 'materials', label: 'Materials', glyph: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z' },
  { id: 'views', label: 'Views', glyph: 'M3 19h18M5 19l5-8 4 5 3-4 4 7M16 6.5a1.5 1.5 0 1 0 0 .01' },
]

/** The rail itself: a column of icons on desktop, a row along the bottom on phones. */
export function Rail({ open, onOpen, onAssistant }: { open: Panel | null; onOpen: (p: Panel | null) => void; onAssistant: () => void }) {
  const item = 'flex flex-1 flex-col items-center gap-1 rounded-[8px] px-1 py-2 text-[10.5px] font-semibold leading-none md:w-14 md:flex-none'
  return (
    <nav aria-label="Planner panels" className="order-last flex shrink-0 gap-1 border-t border-line bg-panel p-1 md:order-first md:w-16 md:flex-col md:items-center md:border-e md:border-t-0 md:py-3">
      {RAIL.map((r) => (
        <button
          key={r.id}
          aria-pressed={open === r.id}
          onClick={() => onOpen(open === r.id ? null : (r.id as Panel))}
          className={`${item} ${open === r.id ? 'bg-action-soft text-on-action-soft' : 'text-muted hover:bg-black/[0.05] hover:text-ink'}`}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d={r.glyph} />
          </svg>
          {r.label}
        </button>
      ))}
      <button onClick={onAssistant} className={`${item} text-muted hover:bg-black/[0.05] hover:text-ink`}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden>
          <path d="M10 3l1.8 5.2L17 10l-5.2 1.8L10 17l-1.8-5.2L3 10l5.2-1.8zM18 14l.9 2.1L21 17l-2.1.9L18 20l-.9-2.1L15 17l2.1-.9z" />
        </svg>
        Assistant
      </button>
    </nav>
  )
}

/** The panel for the open rail item. Desktop: a 300 px column; phones: a sheet over the canvas. */
export function RailPanel({ panel, catalog, onClose }: { panel: Panel; catalog: FinishOption[]; onClose: () => void }) {
  const title = RAIL.find((r) => r.id === panel)!.label
  return (
    <aside
      aria-label={title}
      className="absolute inset-x-0 bottom-[60px] z-30 flex max-h-[58%] flex-col rounded-t-sheet border-t border-line bg-surface shadow-[0_-8px_30px_-12px_rgb(26_28_30/0.3)] md:static md:max-h-none md:w-[300px] md:shrink-0 md:rounded-none md:border-e md:border-t-0 md:shadow-none"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between px-4 pb-3 pt-4">
        <h2 className="font-display text-[1.45rem] font-semibold leading-tight">{title}</h2>
        <button onClick={onClose} className="rounded-control px-2 py-1 text-muted hover:bg-panel md:hidden" aria-label={`Close ${title}`}>
          ✕
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        {panel === 'build' && <BuildPanel />}
        {panel === 'furniture' && <FurniturePanel />}
        {panel === 'materials' && <MaterialsPanel catalog={catalog} />}
        {panel === 'views' && <ViewsPanel />}
      </div>
    </aside>
  )
}

// ---- Build ----

const TOOL_NOTE: Record<string, string> = {
  select: 'Pick and move',
  wall: 'Draw walls',
  door: 'Click a wall',
  window: 'Click a wall',
  room: 'Drag corner to corner',
  calibrate: 'Set the scale',
}

function BuildPanel() {
  const tool = useEditor((s) => s.tool)
  const rooms = useEditor((s) => s.plan.rooms)
  const selected = useEditor((s) => s.selectedId)
  const { setTool, select } = useEditor.getState()
  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        {TOOLS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTool(t.id)}
            aria-pressed={tool === t.id}
            className={`flex items-center gap-2 rounded-control border p-2 text-start text-sm ${tool === t.id ? 'border-action bg-action-soft text-on-action-soft' : 'border-line hover:border-line-strong'}`}
          >
            <Icon name={t.id} />
            <span className="leading-tight">
              <span className="block font-semibold">{t.label}</span>
              <span className="text-[11px] text-muted">{TOOL_NOTE[t.id]} · {t.key}</span>
            </span>
          </button>
        ))}
      </div>
      <h3 className="mb-1.5 mt-5 text-sm font-semibold">Rooms</h3>
      {rooms.length ? (
        <ul className="divide-y divide-line rounded-control border border-line text-sm">
          {rooms.map((r) => (
            <li key={r.id}>
              <button onClick={() => select(r.id)} className={`flex w-full justify-between px-3 py-2 text-start hover:bg-panel ${selected === r.id ? 'bg-action-soft' : ''}`}>
                <span>{r.name}</span>
                <span className="tabular-nums text-muted">{areaOf(useEditor.getState().plan, r.id).toFixed(1)} m²</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">No rooms yet. Use Room and drag across a space.</p>
      )}
    </>
  )
}

// ---- Furniture ----

/** Catalog groups, as a studio sorts its list. A piece can sit in more than one. */
const CATEGORIES: { name: string; kinds: FurnitureKind[] }[] = [
  { name: 'Living', kinds: ['sofa', 'sectional', 'armchair', 'coffeeTable', 'tvUnit', 'rug', 'pouf', 'sideboard', 'bookcase', 'piano'] },
  { name: 'Bedroom', kinds: ['bed', 'nightstand', 'wardrobe', 'dresser', 'mirror', 'bunkBed', 'crib', 'desk', 'officeChair'] },
  { name: 'Kitchen', kinds: ['counter', 'island', 'fridge', 'diningTable', 'chair', 'sideboard'] },
  { name: 'Bath', kinds: ['bathtub', 'vanity', 'toilet', 'washer', 'mirror'] },
  { name: 'Lighting', kinds: ['lamp', 'floorLamp'] },
  { name: 'Decor', kinds: ['plant', 'artwork', 'rug', 'mirror', 'shelf'] },
  { name: 'Outdoor', kinds: ['sunLounger', 'grill', 'bench', 'plant'] },
]
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
const search = 'mb-3 h-12 w-full rounded-control bg-surface px-3 text-[15px] outline-none ring-1 ring-inset ring-line-strong placeholder:text-muted focus:ring-2 focus:ring-focus'
const chip = (on: boolean) => `h-9 rounded-control px-3 text-sm ring-1 ring-inset transition-colors ${on ? 'bg-action-soft font-bold text-on-action-soft ring-action-soft' : 'bg-surface ring-line-strong hover:bg-panel'}`
const card = 'group flex flex-col rounded-[10px] border border-line bg-surface p-1.5 text-start transition-colors hover:border-ink'
const thumb = 'mb-2 grid h-[78px] place-items-center overflow-hidden rounded-[7px] bg-panel'

function FurniturePanel() {
  const [q, setQ] = useState('')
  const [cat, setCat] = useState<string | null>('Living')
  const items = useMemo(() => {
    const t = q.trim().toLowerCase()
    const c = CATEGORIES.find((x) => x.name === cat)
    // A search looks through everything, whatever group is picked.
    return FURNITURE.filter((f) => (t ? f.name.includes(t) || f.words.some((w) => w.includes(t)) : !c || c.kinds.includes(f.kind)))
  }, [q, cat])
  return (
    <>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search sofas, beds, lamps…" className={search} />
      <div className="mb-4 flex flex-wrap gap-1.5">
        {CATEGORIES.map((c) => (
          <button key={c.name} aria-pressed={cat === c.name} onClick={() => setCat(cat === c.name ? null : c.name)} className={chip(cat === c.name && !q)}>
            {c.name}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3">
        {items.map((f) => (
          <FurnitureCard key={f.kind} spec={f} />
        ))}
      </div>
      {!items.length && <p className="text-sm text-muted">Nothing matches “{q}”.</p>}
      <p className="mt-3 text-xs text-muted">Drag onto the plan, or click to add to the picked room. Prices from your studio list.</p>
    </>
  )
}

function FurnitureCard({ spec }: { spec: FurnitureSpec }) {
  const add = () => addToPickedRoom(spec.kind)
  const [w, d] = spec.size
  const k = 50 / Math.max(w, d, 0.6)
  return (
    <button
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData(FURN_MIME, spec.kind)
        e.dataTransfer.effectAllowed = 'copy'
      }}
      onClick={add}
      title={`Add ${spec.name}`}
      className={`${card} cursor-grab active:cursor-grabbing`}
    >
      {/* Top view, to scale within the card: the symbol it gets on the plan. */}
      <span className={thumb}>
        <svg width="96" height="70" viewBox="-48 -35 96 70" aria-hidden className="text-ink">
          <FurnGlyph kind={spec.kind} w={w * k} d={Math.max(d * k, 3)} sw={1.6} stroke="currentColor" fill="#fff" />
        </svg>
      </span>
      <span className="px-0.5 text-[13px] font-bold leading-tight">{cap(spec.name)}</span>
      <span className="px-0.5 pb-0.5 text-[11px] tabular-nums text-muted">
        {Math.round(w * 100)} × {Math.round(d * 100)} cm, {ils(FURNITURE_PRICE[spec.kind] ?? 0)}
      </span>
    </button>
  )
}

/** Click-to-add: into the picked room (or the room of the picked piece), else wherever the piece fits best. */
function addToPickedRoom(kind: FurnitureKind) {
  const s = useEditor.getState()
  const d = s.plan
  const room = d.rooms.find((r) => r.id === s.selectedId) ?? d.rooms.find((r) => r.id === d.furniture?.find((f) => f.id === s.selectedId)?.room)
  const before = new Set((d.furniture ?? []).map((f) => f.id))
  const res = applyOps(d, [{ op: 'add_furniture', item: kind, room: room?.name ?? null }])
  if (!res.done.length) return alertSoft(res.failed[0])
  s.commit(() => res.drawing)
  const added = useEditor.getState().plan.furniture?.find((f) => !before.has(f.id))
  if (added?.id) s.select(added.id)
}

/** The assistant's reason when a piece doesn't fit: shown in the console and the status line, never as a blocking dialog. */
function alertSoft(msg?: string) {
  if (!msg) return
  const el = document.getElementById('planner-status')
  if (el) el.textContent = msg
  console.warn(msg)
}

// ---- Materials ----

function MaterialsPanel({ catalog }: { catalog: FinishOption[] }) {
  const plan = useEditor((s) => s.plan)
  const selected = useEditor((s) => s.selectedId)
  const [tab, setTab] = useState<'floors' | 'paint'>('floors')
  const [q, setQ] = useState('')
  const room = plan.rooms.find((r) => r.id === selected)
  const paint = plan.wallPaint
  const apply = (fn: (d: Drawing) => Drawing) => useEditor.getState().commit(fn)
  const t = q.trim().toLowerCase()
  const floors = FLOORS.filter((f) => !t || f.name.includes(t) || f.words.some((w) => w.includes(t)))
  const colors = COLORS.filter(([names]) => !t || names.some((n) => n.includes(t)))
  return (
    <>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search oak, tile, paint…" className={search} />
      <div className="mb-4 flex flex-wrap gap-1.5">
        <button aria-pressed={tab === 'floors'} onClick={() => setTab('floors')} className={chip(tab === 'floors')}>
          Floors
        </button>
        <button aria-pressed={tab === 'paint'} onClick={() => setTab('paint')} className={chip(tab === 'paint')}>
          Paint
        </button>
      </div>
      {tab === 'floors' ? (
        <>
          <p className="mb-2 text-xs text-muted">{room ? `For ${room.name}.` : 'Pick a room on the plan to set its floor only. Otherwise it goes to every room.'}</p>
          <div className="grid grid-cols-2 gap-3">
            {floors.map((f) => {
              const o = findOption(catalog, f.id)
              const on = room ? room.floor === f.id : plan.rooms.length > 0 && plan.rooms.every((r) => r.floor === f.id)
              return (
                <button
                  key={f.id}
                  aria-pressed={on}
                  onClick={() => apply((d) => (room ? { ...d, rooms: d.rooms.map((r) => (r.id === room.id ? { ...r, floor: f.id } : r)) } : { ...d, rooms: d.rooms.map((r) => ({ ...r, floor: f.id })) }))}
                  className={`${card} ${on ? '!border-action ring-1 ring-action' : ''}`}
                >
                  <span className={`${thumb} ring-1 ring-inset ring-black/5`} style={{ background: floorSwatch(o) }} />
                  <span className="px-0.5 text-[13px] font-bold leading-tight">{cap(o?.name.replace(/ wood$/, '') ?? f.name)}</span>
                  <span className="px-0.5 pb-0.5 text-[11px] tabular-nums text-muted">{!o || o.standard || !o.price ? 'Standard, included' : `+ ${ils(o.price)} per m²`}</span>
                </button>
              )
            })}
          </div>
        </>
      ) : (
        <>
          <p className="mb-2 text-xs text-muted">Wall paint for the whole flat.</p>
          <div className="grid grid-cols-2 gap-3">
            {colors.map(([names, hex]) => (
              <button key={hex} aria-pressed={paint === hex} onClick={() => apply((d) => ({ ...d, wallPaint: hex }))} className={`${card} ${paint === hex ? '!border-action ring-1 ring-action' : ''}`}>
                <span className={`${thumb} ring-1 ring-inset ring-black/5`} style={{ background: hex }} />
                <span className="px-0.5 pb-0.5 text-[13px] font-bold leading-tight">{cap(names[0])}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </>
  )
}

// ---- Views ----

const VIEW_SKY: Record<string, string> = {
  city: 'linear-gradient(#bcd3e6 55%, #9aa3ad 55%)',
  beach: 'linear-gradient(#a9d4ee 45%, #3f8fc0 45% 62%, #ead7aa 62%)',
  sea: 'linear-gradient(#a9d4ee 50%, #2f6f9e 50%)',
  forest: 'linear-gradient(#c3dcea 40%, #3f6b3a 40%)',
  mountains: 'linear-gradient(#bcd6ea 45%, #7a8a96 45% 70%, #6b8b4a 70%)',
  desert: 'linear-gradient(#cfe3f0 55%, #e0b67a 55%)',
  park: 'linear-gradient(#c3dcea 50%, #79a25a 50%)',
  'night-city': 'linear-gradient(#1b2340 60%, #3a3f55 60%)',
}

function ViewsPanel() {
  const outside = useEditor((s) => s.plan.outside ?? 'city')
  return (
    <>
      <p className="mb-2 text-xs text-muted">What the client sees through the windows.</p>
      <div className="grid grid-cols-2 gap-3">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            onClick={() => useEditor.getState().commit((d) => ({ ...d, outside: v.id === 'city' ? undefined : v.id }))}
            className={`${card} ${outside === v.id ? '!border-action ring-1 ring-action' : ''}`}
          >
            <span className={thumb} style={{ background: VIEW_SKY[v.id] }} />
            <span className="px-0.5 pb-0.5 text-[13px] font-bold">{cap(v.name.replace(/^(a|the) /, ''))}</span>
          </button>
        ))}
      </div>
    </>
  )
}

// ---- Shared ----

export function areaOf(d: Drawing, roomId: string) {
  const r = d.rooms.find((x) => x.id === roomId)
  if (!r) return 0
  const m = d.metersPerPx
  return Math.abs((r.b.x - r.a.x) * m * (r.b.y - r.a.y) * m)
}

/** Upgrade cost of the floors and paint picked, from the studio's price list. */
export function finishesCost(d: Drawing, catalog: FinishOption[]) {
  let sum = 0
  for (const r of d.rooms) {
    const o = findOption(catalog, r.floor)
    if (o?.price && o.unit === 'sqm') sum += o.price * areaOf(d, r.id)
  }
  return Math.round(sum)
}
