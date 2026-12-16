// Turns a Plan into renderable pieces and 2D collision shapes. Pure functions, no three.js objects,
// so the same output feeds the 3D scene, the collision solver and the mini-map.
import { rotOf, type Furniture, type Opening, type Plan, type Wall } from '../data/plan'

export type PieceKind = 'plaster' | 'glass' | 'frame' | 'trim' | 'rail' | 'door' | 'skirt' | 'sill'

/** A box in world space: center, size along the wall (len), height, thickness, and wall angle. */
export interface Piece {
  kind: PieceKind
  x: number
  y: number
  z: number
  len: number
  h: number
  thick: number
  angle: number
}

/** An oriented rectangle on the floor plane that the visitor cannot walk through. */
export interface Blocker {
  x: number
  z: number
  hx: number
  hz: number
  angle: number
}

const FRAME = 0.05 // door/window casing width
const SKIRT = 0.08 // skirting board height
const PROFILE = 0.07 // depth of a window frame set into the wall

function along(w: Wall, u: number): [number, number] {
  const L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1])
  const t = u / L
  return [w.a[0] + (w.b[0] - w.a[0]) * t, w.a[1] + (w.b[1] - w.a[1]) * t]
}

export function wallPieces(w: Wall): { pieces: Piece[]; blockers: Blocker[] } {
  const L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1])
  const angle = Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0])
  const railing = w.style === 'railing'
  // Plaster walls overlap by half a thickness at each end so corners close without mitring.
  const ext = railing ? 0 : w.thickness / 2
  const pieces: Piece[] = []
  const blockers: Blocker[] = []

  const box = (kind: PieceKind, u0: number, u1: number, y0: number, y1: number, thick = w.thickness) => {
    if (u1 - u0 < 1e-4 || y1 - y0 < 1e-4) return
    const [x, z] = along(w, (u0 + u1) / 2)
    pieces.push({ kind, x, z, y: (y0 + y1) / 2, len: u1 - u0, h: y1 - y0, thick, angle })
  }
  const block = (u0: number, u1: number) => {
    if (u1 - u0 < 1e-4) return
    const [x, z] = along(w, (u0 + u1) / 2)
    blockers.push({ x, z, hx: (u1 - u0) / 2, hz: w.thickness / 2, angle })
  }

  const openings: Opening[] = [...(w.openings ?? [])].sort((p, q) => p.from - q.from)
  let cursor = -ext
  let blockStart = -ext
  const solid = railing ? 'glass' : 'plaster'

  // Skirting board along both faces of solid plaster, a little proud of the wall.
  const skirt = (u0: number, u1: number) => {
    if (!railing) box('skirt', u0, u1, 0, SKIRT, w.thickness + 0.024)
  }

  for (const o of openings) {
    box(solid, cursor, o.from, 0, w.height)
    skirt(cursor, o.from)
    // Sill and lintel.
    box(solid, o.from, o.to, 0, o.bottom)
    if (o.bottom > SKIRT) skirt(o.from, o.to)
    box(solid, o.from, o.to, o.top, w.height)

    const passable = !o.closed && (o.kind === 'door' || o.kind === 'passage' || o.kind === 'slider')
    if (o.closed) box('door', o.from, o.to, 0, o.top, 0.05)
    if (passable) {
      block(blockStart, o.from)
      blockStart = o.to
    }

    if (o.kind === 'door') {
      // Door: painted timber architrave around the opening, a little proud of both wall faces.
      const ft = w.thickness + 0.03
      box('trim', o.from - FRAME, o.from, 0, o.top + FRAME, ft)
      box('trim', o.to, o.to + FRAME, 0, o.top + FRAME, ft)
      box('trim', o.from - FRAME, o.to + FRAME, o.top, o.top + FRAME, ft)
    } else if (o.kind === 'window' || o.kind === 'slider') {
      // Window or slider: a slim aluminium frame set into the middle of the wall, so the
      // plaster reveal shows around it, like a real installation.
      const F = 0.045
      box('frame', o.from, o.from + F, o.bottom, o.top, PROFILE)
      box('frame', o.to - F, o.to, o.bottom, o.top, PROFILE)
      box('frame', o.from, o.to, o.top - F, o.top, PROFILE)
      box('frame', o.from, o.to, o.bottom, o.bottom + (o.kind === 'slider' ? 0.03 : F), PROFILE)
      if (o.kind === 'window') {
        // Stone sill on both faces, and a mullion on wide windows.
        box('sill', o.from - 0.03, o.to + 0.03, o.bottom - 0.025, o.bottom, w.thickness + 0.05)
        const n = Math.max(1, Math.round((o.to - o.from) / 1.1))
        for (let k = 1; k < n; k++) {
          const m = o.from + ((o.to - o.from) * k) / n
          box('frame', m - 0.025, m + 0.025, o.bottom, o.top, PROFILE)
        }
        box('glass', o.from + F, o.to - F, o.bottom + F, o.top - F, 0.012)
      }
    }
    if (o.kind === 'slider') {
      // Slider is drawn half-open: one fixed glass panel on the far half, the near half clear.
      const mid = (o.from + o.to) / 2
      box('glass', mid, o.to - 0.045, 0.03, o.top - 0.045, 0.012)
      box('frame', mid - 0.03, mid + 0.03, 0, o.top, PROFILE)
    }
    cursor = o.to
  }
  box(solid, cursor, L + ext, 0, w.height)
  skirt(cursor, L + ext)
  block(blockStart, L + ext)

  if (railing) {
    // Handrail on top of the glass.
    for (const p of pieces.filter((p) => p.kind === 'glass')) {
      pieces.push({ ...p, kind: 'rail', y: w.height + 0.025, h: 0.05, thick: 0.07 })
    }
  }
  return { pieces, blockers }
}

/** Footprint of a furniture item after its rotation, as an axis-aligned box: [width along x, depth along z]. */
export function footprint(f: Furniture): [number, number] {
  const a = rotOf(f)
  const c = Math.abs(Math.cos(a))
  const s = Math.abs(Math.sin(a))
  return [f.size[0] * c + f.size[1] * s, f.size[0] * s + f.size[1] * c]
}

const WALK_THROUGH = new Set(['rug', 'artwork'])

export function furnitureBlockers(plan: Plan): Blocker[] {
  return plan.furniture
    .filter((f) => !WALK_THROUGH.has(f.kind))
    .map((f) => {
      // Turned by hand to any angle: an oriented box, so you can walk right up to it.
      return { x: f.at[0], z: f.at[1], hx: f.size[0] / 2, hz: f.size[1] / 2, angle: -rotOf(f) }
    })
}

export function buildPlan(plan: Plan) {
  const pieces: Piece[] = []
  const blockers: Blocker[] = []
  for (const w of plan.walls) {
    const r = wallPieces(w)
    pieces.push(...r.pieces)
    blockers.push(...r.blockers)
  }
  blockers.push(...furnitureBlockers(plan))
  const xs = plan.rooms.flatMap((r) => [r.rect[0], r.rect[2]])
  const zs = plan.rooms.flatMap((r) => [r.rect[1], r.rect[3]])
  const bounds = { x0: Math.min(...xs), z0: Math.min(...zs), x1: Math.max(...xs), z1: Math.max(...zs) }
  return { pieces, blockers, bounds }
}

export type Built = ReturnType<typeof buildPlan>

/** Which room contains this point (first match), or null. */
export function roomAt(plan: Plan, x: number, z: number) {
  return plan.rooms.find((r) => x >= r.rect[0] && x <= r.rect[2] && z >= r.rect[1] && z <= r.rect[3]) ?? null
}
