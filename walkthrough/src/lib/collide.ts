// Circle-vs-oriented-rectangle collision on the floor plane. The visitor is a circle of radius R;
// every wall run and piece of furniture is a Blocker. Overlaps are pushed out along the shortest
// direction, which gives natural sliding along walls.
import type { Blocker } from './build'

export function resolve(x: number, z: number, r: number, blockers: Blocker[]): [number, number] {
  for (let iter = 0; iter < 4; iter++) {
    let moved = false
    for (const b of blockers) {
      const c = Math.cos(b.angle)
      const s = Math.sin(b.angle)
      // Into the blocker's local frame (u along its length, v across).
      const dx = x - b.x
      const dz = z - b.z
      const u = dx * c + dz * s
      const v = -dx * s + dz * c
      const cu = Math.max(-b.hx, Math.min(b.hx, u))
      const cv = Math.max(-b.hz, Math.min(b.hz, v))
      let nu = u - cu
      let nv = v - cv
      const d = Math.hypot(nu, nv)
      if (d >= r) continue
      let push: number
      if (d > 1e-6) {
        push = r - d
        nu /= d
        nv /= d
      } else {
        // Center is inside the rectangle: leave through the nearest side.
        const ex = b.hx - Math.abs(u)
        const ez = b.hz - Math.abs(v)
        if (ex < ez) { nu = Math.sign(u) || 1; nv = 0; push = ex + r }
        else { nu = 0; nv = Math.sign(v) || 1; push = ez + r }
      }
      x += (nu * c - nv * s) * push
      z += (nu * s + nv * c) * push
      moved = true
    }
    if (!moved) break
  }
  return [x, z]
}
