// Turns a Plan into renderable pieces and 2D collision shapes. Pure functions, no three.js objects,
// so the same output feeds the 3D scene, the collision solver and the mini-map.
import type { Furniture, Opening, Plan, Wall } from '../data/plan'

export type PieceKind = 'plaster' | 'glass' | 'frame' | 'trim' | 'rail' | 'door'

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

  for (const o of openings) {
    box(solid, cursor, o.from, 0, w.height)
    // Sill and lintel.
    box(solid, o.from, o.to, 0, o.bottom)
    box(solid, o.from, o.to, o.top, w.height)

    const passable = !o.closed && (o.kind === 'door' || o.kind === 'passage' || o.kind === 'slider')
    if (o.closed) box('door', o.from, o.to, 0, o.top, 0.05)
    if (passable) {
      block(blockStart, o.from)
      blockStart = o.to
    }

    if (o.kind !== 'passage') {
      // Casing around the opening, a little proud of the wall on both faces.
      // Doors get a light timber trim, windows and sliders dark aluminium.
      const ft = w.thickness + 0.02
      const k: PieceKind = o.kind === 'door' ? 'trim' : 'frame'
      const y0 = o.bottom > 0 ? o.bottom - FRAME : 0
      box(k, o.from - FRAME, o.from, y0, o.top + FRAME, ft)
      box(k, o.to, o.to + FRAME, y0, o.top + FRAME, ft)
      box(k, o.from, o.to, o.top, o.top + FRAME, ft)
      if (o.bottom > 0) box(k, o.from, o.to, o.bottom - FRAME, o.bottom, ft)
    }
    if (o.kind === 'window') box('glass', o.from, o.to, o.bottom, o.top, 0.012)
    if (o.kind === 'slider') {
      // Slider is drawn half-open: one fixed glass panel on the far half, the near half clear.
      const mid = (o.from + o.to) / 2
      box('glass', mid, o.to, 0, o.top, 0.012)
      box('frame', mid - 0.03, mid + 0.03, 0, o.top, 0.06)
    }
    cursor = o.to
  }
  box(solid, cursor, L + ext, 0, w.height)
  block(blockStart, L + ext)

  if (railing) {
    // Handrail on top of the glass.
    for (const p of pieces.filter((p) => p.kind === 'glass')) {
      pieces.push({ ...p, kind: 'rail', y: w.height + 0.025, h: 0.05, thick: 0.07 })
    }
  }
  return { pieces, blockers }
}

/** Footprint of a furniture item after its quarter turn: [width along x, depth along z]. */
export function footprint(f: Furniture): [number, number] {
  return (f.turn ?? 0) % 2 === 1 ? [f.size[1], f.size[0]] : f.size
}

const WALK_THROUGH = new Set(['rug'])

export function furnitureBlockers(plan: Plan): Blocker[] {
  return plan.furniture
    .filter((f) => !WALK_THROUGH.has(f.kind))
    .map((f) => {
      const [w, d] = footprint(f)
      return { x: f.at[0], z: f.at[1], hx: w / 2, hz: d / 2, angle: 0 }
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
