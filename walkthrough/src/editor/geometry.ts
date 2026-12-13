import type { Drawing, Opening, Pt, Wall } from './types'

export const dist = (a: Pt, b: Pt) => Math.hypot(b.x - a.x, b.y - a.y)
export const lerp = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })

/** Closest point on segment ab to p, as parameter t (0..1) and distance. */
export function projectOnSegment(p: Pt, a: Pt, b: Pt) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len2 = dx * dx + dy * dy || 1
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2))
  const q = lerp(a, b, t)
  return { t, d: dist(p, q), q }
}

export const wallLengthM = (w: Wall, mpp: number) => dist(w.a, w.b) * mpp

/** Keep an opening fully inside its wall. Returns the clamped t. */
export function clampOpeningT(t: number, widthM: number, wallLenM: number) {
  if (wallLenM <= widthM) return 0.5
  const half = widthM / 2 / wallLenM
  return Math.max(half, Math.min(1 - half, t))
}

/** One solid box of a wall, in wall-local coords: s0..s1 along the wall (m), y0..y1 height (m). */
export type WallPiece = { s0: number; s1: number; y0: number; y1: number }

/**
 * Split a wall into solid boxes around its openings. Overlapping openings are merged naively
 * (the later one wins) — fine for v1, flagged in the README.
 * Full-height end pieces are extended by half the thickness so L-corners close without gaps.
 */
export function wallPieces(wall: Wall, openings: Opening[], mpp: number): WallPiece[] {
  const L = wallLengthM(wall, mpp)
  const ext = wall.thickness / 2
  const H = wall.height
  const ops = openings
    .filter((o) => o.wallId === wall.id)
    .map((o) => {
      const c = o.t * L
      return { s0: Math.max(0, c - o.width / 2), s1: Math.min(L, c + o.width / 2), y0: o.sill, y1: Math.min(H, o.sill + o.height) }
    })
    .sort((p, q) => p.s0 - q.s0)

  const pieces: WallPiece[] = []
  let cursor = -ext
  for (const o of ops) {
    if (o.s0 > cursor) pieces.push({ s0: cursor, s1: o.s0, y0: 0, y1: H })
    if (o.y0 > 0) pieces.push({ s0: o.s0, s1: o.s1, y0: 0, y1: o.y0 })
    if (o.y1 < H) pieces.push({ s0: o.s0, s1: o.s1, y0: o.y1, y1: H })
    cursor = Math.max(cursor, o.s1)
  }
  if (cursor < L + ext) pieces.push({ s0: cursor, s1: L + ext, y0: 0, y1: H })
  return pieces.filter((p) => p.s1 - p.s0 > 1e-3 && p.y1 - p.y0 > 1e-3)
}

/** Plan pixel → 3D world (meters). Plan y (down) maps to world +z. */
export const toWorld = (p: Pt, mpp: number) => ({ x: p.x * mpp, z: p.y * mpp })

/** Extent of the drawing (or image) in pixels — used to center cameras and size the floor. */
export function planBounds(plan: Drawing) {
  const pts = [...plan.walls.flatMap((w) => [w.a, w.b]), ...plan.rooms.flatMap((r) => [r.a, r.b])]
  if (plan.image) pts.push({ x: 0, y: 0 }, { x: plan.image.w, y: plan.image.h })
  if (!pts.length) return { minX: 0, minY: 0, maxX: 1000, maxY: 750 }
  return {
    minX: Math.min(...pts.map((p) => p.x)),
    minY: Math.min(...pts.map((p) => p.y)),
    maxX: Math.max(...pts.map((p) => p.x)),
    maxY: Math.max(...pts.map((p) => p.y)),
  }
}
