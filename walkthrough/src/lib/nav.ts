// Finding your way around the apartment: a path through doorways for click-to-walk, and the
// direction with the longest view for where to face when the tour opens.
import type { Plan } from '../data/plan'
import type { Blocker } from './build'

const CELL = 0.15 // m
const BODY = 0.24 // m, a little more than the collision radius so paths keep off the walls

function hits(x: number, z: number, r: number, blockers: Blocker[]) {
  for (const b of blockers) {
    const c = Math.cos(b.angle)
    const s = Math.sin(b.angle)
    const dx = x - b.x
    const dz = z - b.z
    const u = Math.abs(dx * c + dz * s) - b.hx
    const v = Math.abs(-dx * s + dz * c) - b.hz
    if (Math.hypot(Math.max(u, 0), Math.max(v, 0)) < r) return true
  }
  return false
}

/** Inside a room, or in the doorway between two (rooms stop at the wall face). */
function indoors(plan: Plan, x: number, z: number) {
  const m = 0.35
  return plan.rooms.some((r) => x >= r.rect[0] - m && x <= r.rect[2] + m && z >= r.rect[1] - m && z <= r.rect[3] + m)
}

/** Walkable grid over the rooms, built once per plan. */
export function navGrid(plan: Plan, blockers: Blocker[]) {
  const xs = plan.rooms.flatMap((r) => [r.rect[0], r.rect[2]])
  const zs = plan.rooms.flatMap((r) => [r.rect[1], r.rect[3]])
  const x0 = Math.min(...xs), z0 = Math.min(...zs)
  const w = Math.max(1, Math.ceil((Math.max(...xs) - x0) / CELL) + 1)
  const h = Math.max(1, Math.ceil((Math.max(...zs) - z0) / CELL) + 1)
  const free = new Uint8Array(w * h)
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const x = x0 + i * CELL, z = z0 + j * CELL
      free[j * w + i] = indoors(plan, x, z) && !hits(x, z, BODY, blockers) ? 1 : 0
    }
  return { x0, z0, w, h, free }
}
export type NavGrid = ReturnType<typeof navGrid>

const cellOf = (g: NavGrid, x: number, z: number) => [Math.round((x - g.x0) / CELL), Math.round((z - g.z0) / CELL)] as const
const ok = (g: NavGrid, i: number, j: number) => i >= 0 && j >= 0 && i < g.w && j < g.h && g.free[j * g.w + i] === 1

/** Nearest free cell, for clicks that land right against a wall. */
function nearestFree(g: NavGrid, i: number, j: number): [number, number] | null {
  for (let r = 0; r < 6; r++)
    for (let dj = -r; dj <= r; dj++)
      for (let di = -r; di <= r; di++) if (Math.max(Math.abs(di), Math.abs(dj)) === r && ok(g, i + di, j + dj)) return [i + di, j + dj]
  return null
}

function clear(g: NavGrid, a: [number, number], b: [number, number]) {
  const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 2)
  for (let k = 0; k <= n; k++) {
    const t = k / Math.max(1, n)
    if (!ok(g, Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t))) return false
  }
  return true
}

/**
 * Waypoints (meters) from one floor point to another, around walls and through doorways.
 * Null when there is no way there (a closed room).
 */
export function findPath(g: NavGrid, from: { x: number; z: number }, to: { x: number; z: number }): { x: number; z: number }[] | null {
  const s0 = cellOf(g, from.x, from.z)
  const t0 = cellOf(g, to.x, to.z)
  const s = ok(g, s0[0], s0[1]) ? ([s0[0], s0[1]] as [number, number]) : nearestFree(g, s0[0], s0[1])
  const t = ok(g, t0[0], t0[1]) ? ([t0[0], t0[1]] as [number, number]) : nearestFree(g, t0[0], t0[1])
  if (!s || !t) return null
  if (clear(g, s, t)) return [to]
  const N = g.w * g.h
  const cost = new Float32Array(N).fill(Infinity)
  const prev = new Int32Array(N).fill(-1)
  const done = new Uint8Array(N)
  const goal = t[1] * g.w + t[0]
  const start = s[1] * g.w + s[0]
  // A* with a simple binary heap.
  const heap: [number, number][] = []
  const push = (f: number, i: number) => {
    heap.push([f, i])
    let k = heap.length - 1
    while (k > 0) {
      const p = (k - 1) >> 1
      if (heap[p][0] <= heap[k][0]) break
      ;[heap[p], heap[k]] = [heap[k], heap[p]]
      k = p
    }
  }
  const pop = () => {
    const top = heap[0]
    const last = heap.pop()!
    if (heap.length) {
      heap[0] = last
      let k = 0
      for (;;) {
        const l = 2 * k + 1, r = l + 1
        let m = k
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r
        if (m === k) break
        ;[heap[m], heap[k]] = [heap[k], heap[m]]
        k = m
      }
    }
    return top
  }
  const hx = (i: number) => Math.hypot((i % g.w) - t[0], ((i / g.w) | 0) - t[1])
  cost[start] = 0
  push(hx(start), start)
  while (heap.length) {
    const [, i] = pop()
    if (done[i]) continue
    done[i] = 1
    if (i === goal) break
    const ci = i % g.w, cj = (i / g.w) | 0
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue
        const ni = ci + di, nj = cj + dj
        if (!ok(g, ni, nj)) continue
        if (di && dj && (!ok(g, ci + di, cj) || !ok(g, ci, cj + dj))) continue // no corner cutting
        const n = nj * g.w + ni
        const c = cost[i] + (di && dj ? Math.SQRT2 : 1)
        if (c < cost[n]) {
          cost[n] = c
          prev[n] = i
          push(c + hx(n), n)
        }
      }
  }
  if (prev[goal] < 0 && goal !== start) return null
  // Walk back, then keep only the turns you can't see past.
  const cells: [number, number][] = []
  for (let i = goal; i !== -1; i = prev[i]) cells.unshift([i % g.w, (i / g.w) | 0])
  const keep: [number, number][] = []
  let a = cells[0]
  for (let k = 1; k < cells.length; k++) {
    if (!clear(g, a, cells[k])) {
      a = cells[k - 1]
      keep.push(a)
    }
  }
  const pts = keep.map(([i, j]) => ({ x: g.x0 + i * CELL, z: g.z0 + j * CELL }))
  pts.push(to)
  return pts
}

/**
 * The way to face from a spot: the direction you can see furthest in, so the tour opens on a
 * view through the flat rather than at a blank wall. Yaw 0 looks toward -z.
 */
export function bestYaw(plan: Plan, blockers: Blocker[], x: number, z: number): number {
  let best = 0
  let bestD = -1
  for (let k = 0; k < 24; k++) {
    const yaw = (k / 24) * Math.PI * 2
    const dx = -Math.sin(yaw)
    const dz = -Math.cos(yaw)
    let d = 0
    while (d < 16) {
      d += 0.1
      const px = x + dx * d, pz = z + dz * d
      if (!indoors(plan, px, pz) || hits(px, pz, 0.05, blockers)) break
    }
    if (d > bestD + 0.05) (bestD = d), (best = yaw)
  }
  return best
}
