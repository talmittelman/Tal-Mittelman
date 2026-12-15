// Picking and moving furniture by hand, shared by the plan sheet and the 3D walk.
// Everything here is in meters, in the drawing's frame (pixel × metersPerPx), like Furniture.at.
import { rotOf, type Furniture } from '../data/plan'
import { FURNITURE } from '../assistant/catalog'
import type { Drawing, RoomRect } from './types'

/** Pieces you can walk over; they are picked last, so the sofa on the rug wins. */
const FLAT = new Set(['rug'])
/** Moves snap to this step unless Shift is held. */
export const FURN_STEP = 0.05
/** Turns made by dragging the handle snap to this angle unless Shift is held. */
export const TURN_STEP = Math.PI / 12

export const furnName = (f: Furniture) => {
  const n = FURNITURE.find((s) => s.kind === f.kind)?.name ?? f.kind.replace(/([A-Z])/g, ' $1').toLowerCase()
  return n[0].toUpperCase() + n.slice(1)
}

/** A world point in the piece's own frame: x across its width, z towards its front. */
export function toLocal(f: Furniture, x: number, z: number) {
  const a = rotOf(f)
  const dx = x - f.at[0]
  const dz = z - f.at[1]
  return { x: dx * Math.cos(a) - dz * Math.sin(a), z: dx * Math.sin(a) + dz * Math.cos(a) }
}
/** A point of the piece's own frame back in the world. */
export function toWorld(f: Furniture, x: number, z: number): [number, number] {
  const a = rotOf(f)
  return [f.at[0] + x * Math.cos(a) + z * Math.sin(a), f.at[1] - x * Math.sin(a) + z * Math.cos(a)]
}

/** Half extents of the piece's axis-aligned box once turned. */
export function halfBox(f: Furniture) {
  const a = rotOf(f)
  const c = Math.abs(Math.cos(a))
  const s = Math.abs(Math.sin(a))
  return { hx: (f.size[0] * c + f.size[1] * s) / 2, hz: (f.size[0] * s + f.size[1] * c) / 2 }
}

/** The piece under a point (meters), topmost first, with `tol` meters of slack around small pieces. */
export function hitFurniture(d: Drawing, x: number, z: number, tol = 0): Furniture | null {
  const list = d.furniture ?? []
  const order = [...list.filter((f) => !FLAT.has(f.kind)).reverse(), ...list.filter((f) => FLAT.has(f.kind)).reverse()]
  for (const f of order) {
    const p = toLocal(f, x, z)
    if (Math.abs(p.x) <= f.size[0] / 2 + tol && Math.abs(p.z) <= f.size[1] / 2 + tol) return f
  }
  return null
}

const rectM = (r: RoomRect, mpp: number) => ({
  x0: Math.min(r.a.x, r.b.x) * mpp,
  x1: Math.max(r.a.x, r.b.x) * mpp,
  z0: Math.min(r.a.y, r.b.y) * mpp,
  z1: Math.max(r.a.y, r.b.y) * mpp,
})

export function roomAtM(d: Drawing, x: number, z: number): RoomRect | null {
  return d.rooms.find((r) => {
    const b = rectM(r, d.metersPerPx)
    return x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1
  }) ?? null
}

/**
 * Where a piece may stand if dragged to `at`: inside the room under it (or the room it came from),
 * clear of the walls' inner faces. Pieces never end up in the gap between rooms or outside the flat.
 */
export function keepInside(d: Drawing, f: Furniture, at: [number, number], from: RoomRect | null): { at: [number, number]; room: RoomRect | null } {
  const room = roomAtM(d, at[0], at[1]) ?? from
  if (!room) return { at, room: null }
  const b = rectM(room, d.metersPerPx)
  const pad = 0.1 // half a wall: room edges sit on the wall's center line
  const { hx, hz } = halfBox(f)
  const fit = (v: number, lo: number, hi: number) => (lo > hi ? (lo + hi) / 2 : Math.min(Math.max(v, lo), hi))
  return { at: [fit(at[0], b.x0 + pad + hx, b.x1 - pad - hx), fit(at[1], b.z0 + pad + hz, b.z1 - pad - hz)], room }
}

/** The fields to save once a piece was moved by hand: it now belongs to its room, like pieces the assistant placed. */
export const movedTo = (at: [number, number], room: RoomRect | null): Partial<Furniture> => ({ at, ...(room ? { room: room.id } : {}), added: true })

export const snapM = (v: number, free: boolean) => (free ? v : Math.round(v / FURN_STEP) * FURN_STEP)
