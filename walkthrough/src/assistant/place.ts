// Finds a free spot for a piece of furniture in a room: against a wall or out in the open, clear of
// the other pieces, of the swing in front of each door and, for tall pieces, of the windows.
// Pieces that belong together are put together: chairs around the table, nightstands beside the
// bed, the coffee table and rug in front of the sofa, the TV across from it, a lamp on a nightstand.
// Furniture coordinates are drawing pixels × metersPerPx, the same frame drawingToPlan uses.
import { rotOf, type Furniture, type FurnitureKind } from '../data/plan'
import type { Drawing, RoomRect } from '../editor/types'
import { specOf, type FurnitureSpec } from './catalog'

export type Near = 'window' | 'corner' | 'center' | 'wall' | 'door'
type Turn = 0 | 1 | 2 | 3
type Box = { x0: number; z0: number; x1: number; z1: number }

const INSET = 0.12 // half an inner wall
const GAP = 0.06 // between pieces
/** Wall pieces that still look right standing in the room. */
const STANDALONE = new Set<FurnitureKind>(['sofa', 'sectional', 'bench', 'desk'])
const STEP = 0.1
export const furnId = () => `f${Math.random().toString(36).slice(2, 9)}`
const an = (s: string) => `${/^[aeiou]/i.test(s) ? 'an' : 'a'} ${s}`

export function roomBox(d: Drawing, r: RoomRect): Box {
  const m = d.metersPerPx
  return {
    x0: Math.min(r.a.x, r.b.x) * m + INSET,
    z0: Math.min(r.a.y, r.b.y) * m + INSET,
    x1: Math.max(r.a.x, r.b.x) * m - INSET,
    z1: Math.max(r.a.y, r.b.y) * m - INSET,
  }
}

export const footprintOf = (size: [number, number], turn: number): [number, number] => (turn % 2 ? [size[1], size[0]] : size)

const boxOf = (f: Pick<Furniture, 'at' | 'size' | 'turn' | 'angle'>): Box => {
  const a = rotOf(f)
  const [w, d] = [f.size[0] * Math.abs(Math.cos(a)) + f.size[1] * Math.abs(Math.sin(a)), f.size[0] * Math.abs(Math.sin(a)) + f.size[1] * Math.abs(Math.cos(a))]
  return { x0: f.at[0] - w / 2, z0: f.at[1] - d / 2, x1: f.at[0] + w / 2, z1: f.at[1] + d / 2 }
}
const overlap = (a: Box, b: Box, gap = 0) => a.x0 < b.x1 + gap && a.x1 > b.x0 - gap && a.z0 < b.z1 + gap && a.z1 > b.z0 - gap
const inside = (a: Box, room: Box) => a.x0 >= room.x0 - 1e-6 && a.x1 <= room.x1 + 1e-6 && a.z0 >= room.z0 - 1e-6 && a.z1 <= room.z1 + 1e-6
const dist = (x: number, z: number, p: [number, number]) => Math.hypot(x - p[0], z - p[1])

/** The room a point is in (furniture without a room id, e.g. from the generator). */
export function roomAt(d: Drawing, x: number, z: number): RoomRect | undefined {
  return d.rooms.find((r) => {
    const b = roomBox(d, r)
    return x >= b.x0 - INSET && x <= b.x1 + INSET && z >= b.z0 - INSET && z <= b.z1 + INSET
  })
}

export const inRoom = (d: Drawing, f: Furniture, r: RoomRect) => (f.room ? f.room === r.id : roomAt(d, f.at[0], f.at[1])?.id === r.id)

/** Doors and windows near the room, in meters, with the zone to keep clear in front of each. */
function openingsNear(d: Drawing, room: Box) {
  const m = d.metersPerPx
  const out: { kind: 'door' | 'window'; x: number; z: number; clear: Box }[] = []
  for (const o of d.openings) {
    const w = d.walls.find((x) => x.id === o.wallId)
    if (!w) continue
    const x = (w.a.x + (w.b.x - w.a.x) * o.t) * m
    const z = (w.a.y + (w.b.y - w.a.y) * o.t) * m
    if (x < room.x0 - 0.5 || x > room.x1 + 0.5 || z < room.z0 - 0.5 || z > room.z1 + 0.5) continue
    const horizontal = Math.abs(w.b.x - w.a.x) >= Math.abs(w.b.y - w.a.y)
    const half = o.width / 2 + 0.1
    // A door needs its swing and a way through (0.9 m); a window only matters for tall pieces.
    // A wide (sliding) door doesn't swing, so it needs less room in front of it.
    const reach = o.kind === 'door' ? (o.width > 1.5 ? 0.6 : 0.9) : 0.45
    const clear = horizontal ? { x0: x - half, x1: x + half, z0: z - reach, z1: z + reach } : { x0: x - reach, x1: x + reach, z0: z - half, z1: z + half }
    out.push({ kind: o.kind, x, z, clear })
  }
  return out
}

interface Candidate {
  at: [number, number]
  turn: Turn
  /** Lower is better. */
  score: number
  /** Extra height for a lamp standing on another piece. */
  lift?: number
}

export interface PlaceAsk {
  kind: FurnitureKind
  color?: string
  near?: Near
  /** Size override (e.g. from "a 3 m sofa"). */
  size?: [number, number]
}

export interface Placed {
  item?: Furniture
  /** Why it didn't fit. */
  why?: string
  /** Something to tell the user about where it went. */
  note?: string
}

/** Where a piece backs onto wall `side` (0 north, 1 west, 2 south, 3 east) at `along` on it. */
function onWall(room: Box, size: [number, number], side: Turn, along: number): [number, number] {
  const dep = size[1]
  return side === 0 ? [along, room.z0 + dep / 2] : side === 2 ? [along, room.z1 - dep / 2] : side === 1 ? [room.x0 + dep / 2, along] : [room.x1 - dep / 2, along]
}

/** Quarter turn that makes a free-standing piece face the point. */
function facing(x: number, z: number, p: [number, number]): Turn {
  const dx = p[0] - x
  const dz = p[1] - z
  if (Math.abs(dx) > Math.abs(dz)) return dx > 0 ? 1 : 3
  return dz > 0 ? 0 : 2
}

export function place(d: Drawing, r: RoomRect, ask: PlaceAsk, existing: Furniture[] = d.furniture ?? []): Placed {
  const spec: FurnitureSpec = specOf(ask.kind)
  const room = roomBox(d, r)
  const size = ask.size ?? spec.size
  const here = existing.filter((f) => inRoom(d, f, r))
  const solid = here.filter((f) => f.kind !== 'rug' && f.kind !== 'artwork' && f.kind !== 'lamp')
  const opens = openingsNear(d, room)
  const doors = opens.filter((o) => o.kind === 'door')
  const windows = opens.filter((o) => o.kind === 'window')
  const center: [number, number] = [(room.x0 + room.x1) / 2, (room.z0 + room.z1) / 2]
  const rw = room.x1 - room.x0
  const rd = room.z1 - room.z0
  const of = (k: FurnitureKind) => here.filter((f) => f.kind === k)
  const tall = spec.tall || spec.height > 1.2

  if (!((size[0] <= rw && size[1] <= rd) || (size[1] <= rw && size[0] <= rd))) {
    return { why: `${r.name} is too small for ${an(spec.name)} (${size[0]} × ${size[1]} m).` }
  }

  const ok = (b: Box, kind: FurnitureKind) => {
    if (!inside(b, room)) return false
    if (kind === 'rug') return !doors.some((o) => overlap(b, o.clear)) && !here.some((f) => f.kind === 'rug' && overlap(b, boxOf(f)))
    if (kind === 'artwork') return true // checked by its own rules below
    if (doors.some((o) => overlap(b, o.clear))) return false
    if (tall && windows.some((o) => overlap(b, o.clear))) return false
    return !solid.some((f) => overlap(b, boxOf(f), GAP))
  }

  const cands: Candidate[] = []
  const push = (at: [number, number], turn: Turn, score: number, lift?: number) => {
    const b = boxOf({ at, size, turn })
    if (ok(b, ask.kind)) cands.push({ at, turn, score, lift })
  }

  // Where the piece wants to be, before the user's own "by the window" / "in the corner".
  const sofa = of('sofa')[0] ?? of('sectional')[0]
  const table = of('diningTable')[0]
  const bed = of('bed')[0] ?? of('bunkBed')[0]
  const desk = of('desk')[0]
  const inFront = (f: Furniture, by: number): [number, number] => {
    const t = f.turn ?? 0
    const reach = f.size[1] / 2 + by
    return t === 0 ? [f.at[0], f.at[1] + reach] : t === 2 ? [f.at[0], f.at[1] - reach] : t === 1 ? [f.at[0] + reach, f.at[1]] : [f.at[0] - reach, f.at[1]]
  }
  /** A point in a piece's own frame (lx along its width, lz out of its front) in room coordinates. */
  const local = (f: Furniture, lx: number, lz: number): [number, number] => {
    const t = rotOf(f)
    return [f.at[0] + lx * Math.cos(t) + lz * Math.sin(t), f.at[1] - lx * Math.sin(t) + lz * Math.cos(t)]
  }
  // Which end of the sofa is free (not against a wall): the one nearer the room's middle.
  const sofaEnd = (by: number, forward: number): [number, number] => {
    const a = local(sofa!, sofa!.size[0] / 2 + by, forward)
    const b = local(sofa!, -sofa!.size[0] / 2 - by, forward)
    return dist(a[0], a[1], center) < dist(b[0], b[1], center) ? a : b
  }
  let target: [number, number] = center
  let faceTo: [number, number] = center
  switch (ask.kind) {
    case 'sofa':
    case 'sectional': {
      // Across from the TV, about 2.5 m back.
      const tv = of('tvUnit')[0]
      if (tv) {
        target = inFront(tv, 2.6)
        faceTo = tv.at
      }
      break
    }
    case 'coffeeTable':
      if (sofa) target = inFront(sofa, 0.45 + size[1] / 2)
      break
    case 'rug':
      if (sofa) target = inFront(sofa, 0.2 + size[1] / 2)
      else if (bed) target = bed.at
      break
    case 'tvUnit':
      if (sofa) target = inFront(sofa, Math.max(rw, rd))
      else if (bed) target = inFront(bed, Math.max(rw, rd))
      break
    case 'armchair':
    case 'pouf':
      // Beside the coffee table, at the sofa's open end, turned towards the middle of the seating.
      if (sofa) {
        target = sofaEnd(0.35 + size[0] / 2, sofa.size[1] / 2 + 0.75)
        faceTo = inFront(sofa, 0.75)
      }
      break
    case 'officeChair':
      if (desk) {
        target = inFront(desk, 0.4)
        faceTo = desk.at
      }
      break
    case 'floorLamp':
    case 'plant':
      // Beside the sofa's end, back by the wall; otherwise a corner.
      target = sofa ? sofaEnd(0.3, -sofa.size[1] / 4) : [room.x1, room.z0]
      break
    case 'sideboard':
      if (table) target = table.at
      break
    case 'dresser':
    case 'mirror':
      if (bed) target = inFront(bed, 1.4)
      break
  }

  // Chairs around the dining table, facing it.
  if (ask.kind === 'chair' && table) {
    const [tw, td] = footprintOf(table.size, table.turn ?? 0)
    const along = tw >= td
    const long = along ? tw : td
    const n = Math.max(1, Math.floor(long / 0.6))
    for (let i = 0; i < n; i++) {
      const o = -long / 2 + (long / n) * (i + 0.5)
      if (along) {
        push([table.at[0] + o, table.at[1] - td / 2 - 0.3], 0, i * 0.01)
        push([table.at[0] + o, table.at[1] + td / 2 + 0.3], 2, i * 0.01 + 0.005)
      } else {
        push([table.at[0] - tw / 2 - 0.3, table.at[1] + o], 1, i * 0.01)
        push([table.at[0] + tw / 2 + 0.3, table.at[1] + o], 3, i * 0.01 + 0.005)
      }
    }
    if (along) {
      push([table.at[0] - tw / 2 - 0.3, table.at[1]], 1, 0.2)
      push([table.at[0] + tw / 2 + 0.3, table.at[1]], 3, 0.2)
    } else {
      push([table.at[0], table.at[1] - td / 2 - 0.3], 0, 0.2)
      push([table.at[0], table.at[1] + td / 2 + 0.3], 2, 0.2)
    }
  }

  // Nightstands either side of the bed, on its wall.
  if (ask.kind === 'nightstand' && bed) {
    const t = (bed.turn ?? 0) as Turn
    const half = bed.size[0] / 2 + size[0] / 2 + 0.04
    for (const s of [-1, 1]) {
      const at: [number, number] = t % 2 === 0 ? onWall(room, size, t, bed.at[0] + s * half) : onWall(room, size, t, bed.at[1] + s * half)
      push(at, t, 0)
    }
  }

  // A table lamp goes on a sideboard, desk or dresser that has none yet (nightstands come with their own).
  if (ask.kind === 'lamp') {
    const lamps = of('lamp')
    for (const f of here.filter((x) => ['sideboard', 'desk', 'dresser', 'tvUnit'].includes(x.kind))) {
      if (lamps.some((l) => Math.hypot(l.at[0] - f.at[0], l.at[1] - f.at[1]) < 0.5)) continue
      const [fw] = footprintOf(f.size, f.turn ?? 0)
      // On wide pieces, to one side.
      const off = Math.max(0, f.size[0] / 2 - 0.3)
      const at: [number, number] = (f.turn ?? 0) % 2 === 0 ? [f.at[0] + (fw > 0.8 ? off : 0), f.at[1]] : [f.at[0], f.at[1] + off]
      cands.push({ at, turn: (f.turn ?? 0) as Turn, score: f.kind === 'dresser' || f.kind === 'sideboard' ? 0 : 0.1, lift: f.height })
    }
  }

  // Pictures hang centred on a free stretch of wall, above whatever stands there, away from windows and doors.
  if (ask.kind === 'artwork') {
    for (const side of [0, 1, 2, 3] as Turn[]) {
      const len = side % 2 === 0 ? rw : rd
      for (let a = size[0] / 2 + 0.2; a <= len - size[0] / 2 - 0.2 + 1e-6; a += STEP) {
        const along = (side % 2 === 0 ? room.x0 : room.z0) + a
        const at = onWall(room, size, side, along)
        const b = boxOf({ at, size, turn: side })
        const wide = { x0: b.x0 - 0.15, x1: b.x1 + 0.15, z0: b.z0 - 0.15, z1: b.z1 + 0.15 }
        if (opens.some((o) => overlap(wide, o.clear))) continue
        if (here.some((f) => (f.kind === 'artwork' || f.kind === 'tvUnit' || f.kind === 'mirror' || f.height > 1.1) && overlap(wide, boxOf(f)))) continue
        // Best above the sofa or bed, else the middle of the longest wall.
        const above = here.find((f) => (f.kind === 'sofa' || f.kind === 'bed' || f.kind === 'sideboard') && (f.turn ?? 0) === side && overlap(b, boxOf(f), 0.3))
        cands.push({ at, turn: side, score: (above ? -2 : 0) + Math.abs(a - len / 2) / len - len / 10 })
      }
    }
  }

  // Everything else: every free spot along the walls, or on a grid for free-standing pieces.
  const general = !(ask.kind === 'chair' && table && cands.length) && !(ask.kind === 'nightstand' && bed && cands.length) && !(ask.kind === 'lamp' && cands.length) && ask.kind !== 'artwork'
  if (general) {
    const prefersWall = spec.mount === 'wall' || ask.near === 'wall' || ask.near === 'window'
    if (prefersWall || ask.kind === 'lamp') {
      for (const side of [0, 1, 2, 3] as Turn[]) {
        const len = side % 2 === 0 ? rw : rd
        for (let a = size[0] / 2; a <= len - size[0] / 2 + 1e-6; a += STEP) {
          const along = (side % 2 === 0 ? room.x0 : room.z0) + a
          const at = onWall(room, size, side, along)
          push(at, side, dist(at[0], at[1], target))
        }
      }
    }
    // Wall pieces stay on a wall (a TV in mid-room reads as a mistake); only a few may stand free when no wall is left.
    if (spec.mount === 'free' || (!cands.length && STANDALONE.has(ask.kind))) {
      const [fw, fd] = size
      for (let x = room.x0 + Math.min(fw, fd) / 2; x <= room.x1 - Math.min(fw, fd) / 2 + 1e-6; x += STEP) {
        for (let z = room.z0 + Math.min(fw, fd) / 2; z <= room.z1 - Math.min(fw, fd) / 2 + 1e-6; z += STEP) {
          const turn = ask.kind === 'rug' || ask.kind === 'coffeeTable' ? (sofa ? (((sofa.turn ?? 0) % 2) as Turn) : rw >= rd ? 0 : 1) : facing(x, z, faceTo)
          // Free-standing pieces shouldn't block the middle of a small room, so a little pull to the walls.
          const wallPull = spec.mount === 'free' && !['rug', 'coffeeTable', 'diningTable', 'island'].includes(ask.kind) ? Math.min(x - room.x0, room.x1 - x, z - room.z0, room.z1 - z) * 0.3 : 0
          push([x, z], turn, dist(x, z, target) + wallPull + (prefersWall ? 1 : 0))
        }
      }
    }
  }

  if (!cands.length) {
    const what = solid.length ? `${solid.length} pieces already there` : 'the doors and windows'
    return { why: `No free spot for ${an(spec.name)} (${size[0]} × ${size[1]} m) in ${r.name}, with ${what}. Try removing something, or a bigger room.` }
  }

  // The user's own words win over the defaults.
  if (ask.near) {
    const corners: [number, number][] = [
      [room.x0, room.z0],
      [room.x1, room.z0],
      [room.x0, room.z1],
      [room.x1, room.z1],
    ]
    for (const c of cands) {
      const [x, z] = c.at
      const n =
        ask.near === 'window'
          ? Math.min(99, ...windows.map((o) => dist(x, z, [o.x, o.z])))
          : ask.near === 'corner'
            ? Math.min(...corners.map((k) => dist(x, z, k)))
            : ask.near === 'center'
              ? dist(x, z, center)
              : ask.near === 'door'
                ? Math.min(99, ...doors.map((o) => dist(x, z, [o.x, o.z])))
                : 0
      c.score = n * 3 + c.score * 0.2
    }
  }

  const note =
    ask.near === 'window' && !windows.length ? `${r.name} has no window, so it went where it fits best.` : ask.near === 'door' && !doors.length ? `${r.name} has no door, so it went where it fits best.` : undefined
  cands.sort((a, b) => a.score - b.score)
  const best = cands[0]
  const item: Furniture = {
    kind: ask.kind,
    at: [Math.round(best.at[0] * 100) / 100, Math.round(best.at[1] * 100) / 100],
    size,
    height: spec.height + (best.lift ?? 0),
    turn: best.turn,
    id: furnId(),
    room: r.id,
    added: true,
  }
  if (ask.color) item.color = ask.color
  return { item, note }
}
