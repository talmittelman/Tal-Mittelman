// Room list → a drawable, walkable plan. Two bands, as in most Israeli apartments: the day side
// (living, dining, kitchen) along the facade with the balcony, the night side (bedrooms, safe room,
// bathrooms) behind it, each night room opening onto the day side. It is a first sketch to walk
// and to adjust, not an architect's layout.
import type { Furniture } from '../data/plan'
import { DEFAULTS, type Drawing, type Opening, type RoomRect, type Wall } from '../editor/types'
import { kindOf, type Program, type RoomKind, type RoomSpec } from './program'

const EXT = 0.25
const INT = 0.12
const PX = 100 // 1 m = 100 px, metersPerPx 0.01
const DAY: RoomKind[] = ['living', 'dining', 'kitchen']

interface Placed {
  spec: RoomSpec
  kind: RoomKind
  x0: number
  z0: number
  x1: number
  z1: number
}

const FLOOR: Partial<Record<RoomKind, string>> = { bedroom: 'oak', kids: 'oak', office: 'oak', mamad: 'oak', bath: 'tile', balcony: 'deck' }

let n = 0
const id = (p: string) => `${p}${(++n).toString(36)}${Math.random().toString(36).slice(2, 6)}`

export function generateDrawing(program: Program): Drawing {
  const H = program.height || DEFAULTS.wallHeight
  const all = program.rooms.filter((r) => r.w > 0.3 && r.d > 0.3).map((spec) => ({ spec, kind: kindOf(spec) }))
  const balconies = all.filter((r) => r.kind === 'balcony')
  let top = all.filter((r) => DAY.includes(r.kind))
  let bottom = all.filter((r) => r.kind !== 'balcony' && !DAY.includes(r.kind))
  if (!top.length && bottom.length) top = [bottom.shift()!]

  // Order: living first (entry side), kitchen at the far end; at night, a bathroom between bedrooms.
  const rank: Partial<Record<RoomKind, number>> = { living: 0, dining: 1, kitchen: 2 }
  top.sort((a, b) => (rank[a.kind] ?? 3) - (rank[b.kind] ?? 3))
  const nightRank: Partial<Record<RoomKind, number>> = { mamad: 0, kids: 1, office: 2, other: 3, hall: 4, utility: 5, bath: 6, bedroom: 7 }
  bottom.sort((a, b) => (nightRank[a.kind] ?? 3) - (nightRank[b.kind] ?? 3))
  // A second bathroom (the parents' shower) goes next to the master bedroom, at the end.
  const baths = bottom.filter((r) => r.kind === 'bath')
  if (baths.length > 1 && bottom.at(-1)?.kind === 'bedroom') {
    const ensuite = baths.at(-1)!
    bottom = [...bottom.filter((r) => r !== ensuite && r !== bottom.at(-1)), ensuite, bottom.at(-1)!]
  }

  // Balance the two bands by moving rooms across, so neither has to be stretched far.
  const sum = (rs: { spec: RoomSpec }[]) => rs.reduce((s, r) => s + r.spec.w, 0)
  for (let guard = 0; guard < 6; guard++) {
    const diff = sum(bottom) - sum(top)
    if (Math.abs(diff) < 2.5) break
    const [from, to] = diff > 0 ? [bottom, top] : [top, bottom]
    const movable = from.filter((r) => r.kind !== 'living' && from.length > 2)
    if (!movable.length) break
    const pick = movable.reduce((a, b) => (Math.abs(b.spec.w - Math.abs(diff) / 2) < Math.abs(a.spec.w - Math.abs(diff) / 2) ? b : a))
    if (Math.abs(Math.abs(diff) - 2 * pick.spec.w) >= Math.abs(diff)) break
    from.splice(from.indexOf(pick), 1)
    to.push(pick)
  }

  const W = Math.max(sum(top), sum(bottom), 4)
  const D1 = Math.max(3, ...top.map((r) => r.spec.d))
  const D2 = bottom.length ? Math.max(2.4, ...bottom.map((r) => r.spec.d)) : 0
  const HT = D1 + D2

  const lay = (rs: typeof top, z0: number, z1: number): Placed[] => {
    const total = sum(rs)
    const extra = W - total
    // Stretch the band to the full width: the extra goes to the bigger, non-wet rooms.
    const stretchable = rs.filter((r) => r.kind !== 'bath' && r.kind !== 'utility')
    const base = (stretchable.length ? stretchable : rs).reduce((s, r) => s + r.spec.w, 0)
    let x = 0
    return rs.map((r) => {
      const add = extra > 0 && (stretchable.includes(r) || !stretchable.length) ? (extra * r.spec.w) / base : 0
      const p = { spec: r.spec, kind: r.kind, x0: x, z0, x1: x + r.spec.w + add, z1 }
      x = p.x1
      return p
    })
  }
  const day = lay(top, 0, D1)
  const night = bottom.length ? lay(bottom, D1, HT) : []

  // Balconies along the facade, starting in front of the living room.
  const BD = Math.max(0, ...balconies.map((b) => b.spec.d))
  const outside: Placed[] = []
  let bx = day.find((r) => r.kind === 'living')?.x0 ?? 0
  for (const b of balconies) {
    const w = Math.min(b.spec.w, W - bx)
    if (w < 1) break
    outside.push({ spec: b.spec, kind: 'balcony', x0: bx, z0: -b.spec.d, x1: bx + w, z1: 0 })
    bx += w
  }

  // Offset so everything sits in positive pixels with a margin.
  const ox = 1
  const oz = 1 + BD
  const P = (x: number, z: number) => ({ x: (x + ox) * PX, y: (z + oz) * PX })
  const walls: Wall[] = []
  const openings: Opening[] = []
  const wall = (x0: number, z0: number, x1: number, z1: number, thickness: number, extra: Partial<Wall> = {}) => {
    const w: Wall = { id: id('w'), a: P(x0, z0), b: P(x1, z1), thickness, height: H, ...extra }
    walls.push(w)
    return { w, len: Math.hypot(x1 - x0, z1 - z0) }
  }
  const hole = (on: { w: Wall; len: number }, at: number, kind: 'door' | 'window', width: number, height: number, sill: number) => {
    const wd = Math.min(width, on.len - 0.3)
    if (wd < 0.4) return
    const t = Math.min(1 - wd / 2 / on.len, Math.max(wd / 2 / on.len, at / on.len))
    openings.push({ id: id('o'), wallId: on.w.id, t, kind, width: wd, height: Math.min(height, H - 0.1), sill })
  }

  // Exterior.
  const north = wall(0, 0, W, 0, EXT)
  const east = wall(W, 0, W, HT, EXT)
  const south = wall(0, HT, W, HT, EXT)
  const west = wall(0, 0, 0, HT, EXT)
  for (const r of day) {
    const mid = (r.x0 + r.x1) / 2
    const onBalcony = outside.find((b) => b.x0 < r.x1 - 0.5 && b.x1 > r.x0 + 0.5)
    if (onBalcony) {
      const a = Math.max(r.x0, onBalcony.x0)
      const b = Math.min(r.x1, onBalcony.x1)
      hole(north, (a + b) / 2, 'door', Math.min(2.4, b - a - 0.6), 2.3, 0) // sliding door to the balcony
    } else if (r.kind !== 'bath') hole(north, mid, 'window', Math.min(1.6, r.x1 - r.x0 - 0.8), 1.3, 0.9)
  }
  for (const r of night) {
    const mid = (r.x0 + r.x1) / 2
    if (r.kind === 'bath') hole(south, mid, 'window', 0.6, 0.6, 1.5)
    else if (r.kind === 'mamad') hole(south, mid, 'window', 1.0, 1.0, 1.0)
    else if (r.kind !== 'utility' && r.kind !== 'hall') hole(south, mid, 'window', Math.min(1.4, r.x1 - r.x0 - 0.8), 1.3, 0.9)
  }
  hole(west, D1 - 0.8, 'door', 1.0, 2.1, 0) // front door into the day side, near the divider
  const lastNight = night.at(-1)
  if (lastNight && lastNight.kind !== 'bath' && lastNight.kind !== 'utility') hole(east, D1 + D2 / 2, 'window', 1.2, 1.3, 0.9)

  // Day | night divider, with a door from every night room.
  if (night.length) {
    const divider = wall(0, D1, W, D1, INT)
    const dayEdges = day.slice(1).map((r) => r.x0)
    for (const r of night) {
      let at = (r.x0 + r.x1) / 2
      // Keep doors clear of the partitions on the day side.
      for (const e of dayEdges) if (Math.abs(at - e) < 0.7) at = e + (at < e ? -0.7 : 0.7)
      at = Math.min(r.x1 - 0.55, Math.max(r.x0 + 0.55, at))
      hole(divider, at, 'door', r.kind === 'utility' ? 0.8 : 0.9, 2.1, 0)
    }
  }
  // Partitions. On the day side they get a wide opening; at night, plain walls.
  day.slice(1).forEach((r, i) => {
    const prev = day[i]
    const pw = wall(r.x0, 0, r.x0, D1, INT)
    const open = DAY.includes(prev.kind) && DAY.includes(r.kind)
    hole(pw, D1 / 2, 'door', open ? Math.min(1.8, D1 - 0.8) : 0.9, 2.2, 0)
  })
  night.slice(1).forEach((r) => wall(r.x0, D1, r.x0, HT, INT))
  // Balcony railings.
  for (const b of outside) {
    wall(b.x0, b.z0, b.x1, b.z0, 0.06, { style: 'railing', height: 1.1 })
    wall(b.x0, b.z0, b.x0, 0, 0.06, { style: 'railing', height: 1.1 })
    wall(b.x1, b.z0, b.x1, 0, 0.06, { style: 'railing', height: 1.1 })
  }

  const rooms: RoomRect[] = [...day, ...night, ...outside].map((r) => ({
    id: r.spec.id ?? id('r'),
    name: r.spec.name,
    a: P(r.x0, r.z0),
    b: P(r.x1, r.z1),
    floor: FLOOR[r.kind] ?? 'porcelain',
    outdoor: r.kind === 'balcony' || undefined,
  }))

  const furniture = [...day, ...night, ...outside].flatMap((r) => furnish(r, ox, oz))
  const d: Drawing = { version: 1, image: null, metersPerPx: 1 / PX, calibrated: true, walls, openings, rooms, program, furniture }
  return { ...d, stamp: stampOf(d) }
}

/** A cheap fingerprint of the geometry, to notice hand edits after generation. */
export function stampOf(d: Pick<Drawing, 'walls' | 'openings' | 'rooms'>): string {
  const s = JSON.stringify([d.walls.map((w) => [w.a, w.b]), d.openings.map((o) => [o.t, o.width]), d.rooms.map((r) => [r.name, r.a, r.b])])
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0
  return h.toString(36)
}

// ── Furniture: enough to read each room's use and scale while walking. ──
// Turn = which wall the piece backs onto: 0 north, 1 west, 2 south, 3 east (front faces the room).
function furnish(r: Placed, ox: number, oz: number): Furniture[] {
  const x0 = r.x0 + ox + 0.12
  const x1 = r.x1 + ox - 0.12
  const z0 = r.z0 + oz + 0.12
  const z1 = r.z1 + oz - 0.12
  const w = x1 - x0
  const d = z1 - z0
  const cx = (x0 + x1) / 2
  const cz = (z0 + z1) / 2
  const out: Furniture[] = []
  const put = (kind: Furniture['kind'], size: [number, number], height: number, side: 0 | 1 | 2 | 3, along: number) => {
    const depth = size[1]
    const at: [number, number] =
      side === 0 ? [along, z0 + depth / 2] : side === 2 ? [along, z1 - depth / 2] : side === 1 ? [x0 + depth / 2, along] : [x1 - depth / 2, along]
    out.push({ kind, at, size, height, turn: side })
  }
  const free = (kind: Furniture['kind'], at: [number, number], size: [number, number], height: number, turn: 0 | 1 | 2 | 3 = 0) => out.push({ kind, at, size, height, turn })

  switch (r.kind) {
    case 'living':
      if (w < 3 || d < 3) break
      {
        // TV on the entry wall, in its half away from the front door; the sofa faces it.
        const tv = Math.min(1.9, d - 1.8)
        const tz = z0 + 0.35 + tv / 2
        const sx = Math.min(x1 - 0.6, x0 + 3.2)
        put('tvUnit', [tv, 0.4], 0.5, 1, tz)
        free('rug', [(x0 + sx) / 2 + 0.3, tz], [Math.min(2.6, d - 1), 1.9], 0.012, 1)
        free('coffeeTable', [(x0 + sx) / 2 + 0.3, tz], [1.1, 0.6], 0.38, 1)
        free('sofa', [sx, tz], [Math.min(2.4, d - 1.2), 0.95], 0.82, 3)
      }
      if (w > 4.5) put('plant', [0.5, 0.5], 1.4, 0, x1 - 0.4)
      break
    case 'kitchen':
      put('counter', [Math.max(1.2, w - 0.9), 0.62], 0.9, 0, x0 + (w - 0.7) / 2)
      put('fridge', [0.7, 0.66], 2.0, 3, z0 + 0.4)
      if (d > 3) free('diningTable', [cx, z1 - 1.0], [Math.min(1.6, w - 1), 0.9], 0.75)
      break
    case 'dining':
      free('diningTable', [cx, cz], [Math.min(1.8, w - 1.2), 0.95], 0.75)
      break
    case 'bedroom':
      if (w < 2.6) break
      put('bed', [Math.min(1.8, w - 1.3), 2.05], 0.55, 2, cx)
      put('nightstand', [0.45, 0.4], 0.5, 2, cx - Math.min(1.8, w - 1.3) / 2 - 0.3)
      put('nightstand', [0.45, 0.4], 0.5, 2, cx + Math.min(1.8, w - 1.3) / 2 + 0.3)
      if (d > 3.2) put('wardrobe', [Math.min(2.2, d - 1.4), 0.6], 2.3, 1, z0 + Math.min(2.2, d - 1.4) / 2 + 0.6)
      break
    case 'kids':
    case 'mamad':
    case 'office':
      if (w < 2.2) break
      put('bed', [0.95, 2.0], 0.5, 2, x0 + 0.55)
      put('desk', [1.1, 0.55], 0.75, 3, cz)
      if (r.kind === 'mamad' || r.kind === 'office') put('shelf', [1.2, 0.36], 1.9, 1, z0 + 0.9)
      break
    case 'bath':
      if (w >= 1.8) put('bathtub', [Math.min(1.7, w - 0.1), 0.75], 0.56, 2, cx)
      put('vanity', [0.8, 0.48], 0.85, 1, z0 + 0.7)
      put('toilet', [0.4, 0.65], 0.75, 3, z0 + 0.6)
      break
    case 'balcony':
      put('bench', [Math.min(1.6, w - 0.8), 0.5], 0.45, 0, cx)
      put('plant', [0.55, 0.55], 1.1, 0, x0 + 0.4)
      break
  }
  return out
}
