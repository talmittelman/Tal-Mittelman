// Editor drawing (image pixels) → tour plan (meters). The tour, collisions and mini-map only
// ever see a Plan, so the demo apartment and traced projects share every line of 3D code.
import type { Plan, Room, Wall as PlanWall } from '../data/plan'
import { demoApartment } from '../data/demoApartment'
import type { Drawing } from '../editor/types'
import type { Project } from './types'

const texOf = (id: string): Room['floor'] =>
  id.startsWith('oak') ? 'oak' : id === 'tile' ? 'tile' : id === 'deck' ? 'deck' : 'porcelain'

export function drawingToPlan(d: Drawing, name: string): Plan {
  const m = d.metersPerPx
  const P = (p: { x: number; y: number }): [number, number] => [p.x * m, p.y * m]

  const walls: PlanWall[] = d.walls.map((w) => {
    const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) * m
    return {
      a: P(w.a),
      b: P(w.b),
      thickness: w.thickness,
      height: w.height,
      openings: d.openings
        .filter((o) => o.wallId === w.id)
        .map((o) => ({
          kind: o.kind,
          from: Math.max(0, o.t * L - o.width / 2),
          to: Math.min(L, o.t * L + o.width / 2),
          bottom: o.kind === 'door' ? 0 : o.sill,
          top: Math.min(w.height - 0.05, o.sill + o.height),
        })),
    }
  })

  let rooms: Room[] = d.rooms.map((r) => {
    const [x0, z0] = P({ x: Math.min(r.a.x, r.b.x), y: Math.min(r.a.y, r.b.y) })
    const [x1, z1] = P({ x: Math.max(r.a.x, r.b.x), y: Math.max(r.a.y, r.b.y) })
    return {
      id: r.id,
      name: r.name,
      rect: [x0, z0, x1, z1],
      floor: texOf(r.floor),
      finish: r.floor,
      ceiling: true,
      spawn: [(x0 + x1) / 2, (z0 + z1) / 2, 0],
    }
  })

  // No rooms drawn yet: one floor under the whole drawing so it's still walkable.
  if (!rooms.length && walls.length) {
    const xs = walls.flatMap((w) => [w.a[0], w.b[0]])
    const zs = walls.flatMap((w) => [w.a[1], w.b[1]])
    const r: [number, number, number, number] = [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)]
    rooms = [{ id: 'all', name: 'הנכס', rect: r, floor: 'porcelain', finish: 'porcelain', ceiling: true, spawn: [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2, 0] }]
  }

  const first = rooms[0]
  return {
    name,
    eye: 1.62,
    walls,
    rooms,
    furniture: [],
    start: first ? [first.spawn[0], first.spawn[1], 0] : [0, 0, 0],
  }
}

export function projectPlan(p: Project): Plan {
  if (p.source === 'demo') return { ...demoApartment, name: p.name }
  return drawingToPlan(p.drawing, p.name)
}

/** Floor area of a room in m². */
export const roomArea = (r: Room) => Math.abs((r.rect[2] - r.rect[0]) * (r.rect[3] - r.rect[1]))
