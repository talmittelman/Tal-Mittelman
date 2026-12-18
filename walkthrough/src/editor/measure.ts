// True sizes from the numbers written on a plan.
//
// 1. Find the numbers (ocr.ts in the browser, or Claude when connected) and where they are.
// 2. Work out what each one measures:
//    - a number on a dimension line: the stretch between the ticks / extension lines around it
//    - a number inside a room: "3.40 x 2.80" is the room's width and depth; a single number near
//      the top/bottom wall is the width, near a side wall (or written sideways) the depth
// 3. Decide the unit for the whole plan (m with decimals, cm, or mm).
// 4. Fit the plan to the numbers, each direction on its own. A drawn plan comes out with one
//    scale (meters per pixel). A hand sketch is usually not to scale, so when the numbers
//    disagree with the drawing in a consistent way the plan is stretched piece by piece (each
//    stretch between walls gets its written length) and the photo underneath is warped the same
//    way so it still lines up.
// Numbers that disagree with the rest (misread, or measuring something else) are dropped.

import { flatten, loadGray, threshold } from './detect'
import { parseLength, readWords, type Word } from './ocr'
import type { Drawing, Measure, PlanImage, Pt } from './types'

export type Axis = 'x' | 'y'
/** One written number and the stretch of the drawing it measures (image px along its axis). */
export type DimReading = { axis: Axis; a: number; b: number; value: number; text: string; at: Pt; how: 'line' | 'room' | 'bar'; meters?: number; dropped?: boolean }
/** Image px -> meters along one axis: breakpoints, straight between them, extended at `r` beyond. */
export type AxisMap = { px: number[]; m: number[]; r: number }

const WORK = 3000

type Gray = { g: Uint8Array; w: number; h: number; s: number; t: number }

async function gray(img: PlanImage): Promise<Gray> {
  const { g, w, h, s } = await loadGray(img, WORK)
  flatten(g, w, h)
  return { g, w, h, s, t: threshold(g) }
}

// ---------- numbers -> tokens ----------

type Token = { text: string; x0: number; y0: number; x1: number; y1: number; vertical: boolean }

/** Words on one line that touch become one token, so "310", "x", "280" reads as "310x280". */
export function tokens(words: Word[]): Token[] {
  const out: Token[] = []
  for (const vertical of [false, true]) {
    const ws = words.filter((w) => w.vertical === vertical).map((w) => ({ text: w.text, ...w.box, vertical }))
    const along = (t: Token) => (vertical ? [t.y0, t.y1] : [t.x0, t.x1])
    const across = (t: Token) => (vertical ? [t.x0, t.x1] : [t.y0, t.y1])
    ws.sort((p, q) => along(p)[0] - along(q)[0])
    const used = new Set<number>()
    for (let i = 0; i < ws.length; i++) {
      if (used.has(i)) continue
      const cur = { ...ws[i] }
      for (let j = i + 1; j < ws.length; j++) {
        if (used.has(j)) continue
        const [c0, c1] = across(cur), [d0, d1] = across(ws[j])
        const hgt = c1 - c0
        const mid = (d0 + d1) / 2
        if (Math.abs(mid - (c0 + c1) / 2) > hgt * 0.5) continue
        const gap = along(ws[j])[0] - along(cur)[1]
        if (gap > hgt * 0.9 || gap < -hgt) continue
        // join only number + x + number
        const joined = cur.text + ws[j].text
        if (!/^[\d.,]+[xX×]?[\d.,]*m?$|^[\d.,]+m?[xX×][\d.,]*m?$|^[\d.,]+c?m$/.test(joined)) continue
        cur.text = joined
        cur.x0 = Math.min(cur.x0, ws[j].x0)
        cur.y0 = Math.min(cur.y0, ws[j].y0)
        cur.x1 = Math.max(cur.x1, ws[j].x1)
        cur.y1 = Math.max(cur.y1, ws[j].y1)
        used.add(j)
      }
      out.push(cur)
    }
  }
  return out
}

function parseToken(t: string): { one?: number; pair?: [number, number]; decimal: boolean } | null {
  const s = t.replace(/×/g, 'x').replace(/X/g, 'x')
  const m = /^([\d.,]+)m?x([\d.,]+)m?$/.exec(s)
  if (m) {
    const a = parseLength(m[1]), b = parseLength(m[2])
    return a && b ? { pair: [a, b], decimal: /[.,]/.test(s) } : null
  }
  const v = parseLength(s)
  return v ? { one: v, decimal: /[.,]/.test(s) } : null
}

// ---------- what does each number measure ----------

/** Looks along a dimension line from a number to the ticks / extension lines on both sides. */
/** The drawn scale bar next to its label ("2 m", "1 m"): the whole bar, end to end, in image px. */
function barSpan(G: Gray, tk: Token): [number, number] | null {
  if (tk.vertical) return null
  const { g, w, h, s } = G
  const t = Math.min(200, Math.max(G.t, (G.t + 255) / 2))
  const dark = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && g[y * w + x] < t
  const th = (tk.y1 - tk.y0) * s
  const x0 = Math.round(tk.x0 * s - th), x1 = Math.round(tk.x1 * s + th)
  let best: [number, number] | null = null
  for (let d = 0; d <= 3.5 * th && !best; d++) {
    for (const y of [Math.round(tk.y0 * s - d), Math.round(tk.y1 * s + d)]) {
      for (let x = x0; x <= x1; x++) {
        if (!dark(x, y)) continue
        // the dark run through this point, small breaks allowed
        let a = x, b = x
        for (let gap = 0, u = x; u >= 0 && gap <= 2; u--) dark(u, y) || dark(u, y - 1) || dark(u, y + 1) ? ((a = u), (gap = 0)) : gap++
        for (let gap = 0, u = x; u < w && gap <= 2; u++) dark(u, y) || dark(u, y - 1) || dark(u, y + 1) ? ((b = u), (gap = 0)) : gap++
        if (b - a >= 3 * th && b - a < 0.4 * w && (!best || b - a > best[1] - best[0])) best = [a, b]
        x = b + 1
      }
      if (best) break
    }
  }
  return best ? [best[0] / s, best[1] / s] : null
}

function lineSpan(G: Gray, tk: Token, boxes: Token[]): { span: [number, number]; at: number } | null {
  const { g, w, h, s } = G
  // dimension lines are drawn thin and often come out faint in photos: a looser level than for walls
  const t = Math.min(200, Math.max(G.t, (G.t + 255) / 2))
  const axis: Axis = tk.vertical ? 'y' : 'x'
  const darkAt = (u: number, v: number, lim: number) => {
    const x = Math.round((axis === 'x' ? u : v) * s), y = Math.round((axis === 'x' ? v : u) * s)
    return x >= 0 && y >= 0 && x < w && y < h && g[y * w + x] < lim
  }
  const dark = (u: number, v: number) => darkAt(u, v, t)
  // ticks must be a little darker than that, so grid paper lines don't count as ticks
  const tTick = (t + G.t) / 2
  const inkAt = (u: number, v: number) => darkAt(u, v, tTick)
  const u0 = axis === 'x' ? tk.x0 : tk.y0, u1 = axis === 'x' ? tk.x1 : tk.y1
  const v0 = axis === 'x' ? tk.y0 : tk.x0, v1 = axis === 'x' ? tk.y1 : tk.x1
  const th = v1 - v0
  const step = 1 / s
  const near = 2 * step
  // share of the number's length with a line under it (photos are often a little turned: try slight slopes)
  const cu = (u0 + u1) / 2
  const covered = (v: number, slope: number) => {
    let n = 0, all = 0
    for (let u = u0 - 0.1 * (u1 - u0); u <= u1 + 0.1 * (u1 - u0); u += step) {
      all++
      const vv = v + (u - cu) * slope
      for (let dv = -near; dv <= near; dv += step) if (dark(u, vv + dv)) {
        n++
        break
      }
    }
    return all ? n / all : 0
  }
  // nearest line under or over the number
  let best: number | null = null
  let slope = 0
  for (let d = -0.25 * th; d <= 1.9 * th && best === null; d += step) {
    for (const v of [v1 + d, v0 - d]) {
      for (const sl of [0, -0.03, 0.03, -0.06, 0.06]) if (covered(v, sl) > 0.93) {
        best = v
        slope = sl
        break
      }
      if (best !== null) break
    }
  }
  if (best === null) return null
  const inText = (u: number, v: number) =>
    boxes.some((b) => {
      const pad = 0.15 * th
      const bu0 = axis === 'x' ? b.x0 : b.y0, bu1 = axis === 'x' ? b.x1 : b.y1, bv0 = axis === 'x' ? b.y0 : b.x0, bv1 = axis === 'x' ? b.y1 : b.x1
      return u >= bu0 - pad && u <= bu1 + pad && v >= bv0 - pad - th && v <= bv1 + pad + th
    })
  // a tick or extension line: ink running off the line, on either side, for a few pixels
  const K = Math.max(4 * step, Math.min(0.25 * th, 6 * step))
  // straight across (extension lines, pen ticks) or slanted (architects' 45° slashes)
  const perp = (u: number, v: number) => {
    let best = 0
    for (const side of [-1, 1])
      for (const slant of [0, -1, 1]) {
        let run = 0
        for (let k = near + step; k <= near + K + step; k += step) {
          let hit = false
          const cu = u + slant * k
          for (let du = -1.5 * step; du <= 1.5 * step && !hit; du += step) hit = inkAt(cu + du, v + side * k)
          if (!hit) break
          run += step
        }
        best = Math.max(best, run / K)
      }
    return Math.min(1, best)
  }
  const walk = (dir: 1 | -1) => {
    let v = best!
    let gap = 0
    let last = cu
    for (let u = last; u > 0 && u < (axis === 'x' ? w : h) / s; u += dir * step) {
      let hit: number | null = null
      for (let dv = 0; dv <= near; dv += step) {
        if (dark(u, v + dv)) {
          hit = v + dv
          break
        }
        if (dark(u, v - dv)) {
          hit = v - dv
          break
        }
      }
      if (hit === null) {
        if (++gap > 3) return last
        continue
      }
      gap = 0
      v += Math.sign(hit - v) * Math.min(Math.abs(hit - v), step * 0.5) + dir * slope * step
      last = u
      if (Math.abs(u - (u0 + u1) / 2) < (u1 - u0) / 2 || inText(u, v)) continue
      if (perp(u, v) >= 1) {
        // the middle of the tick, not its near edge (else every stretch comes out a little short)
        const first = u
        let lastHit = u
        for (let q = u; Math.abs(q - u) <= 3 * K; q += dir * step) {
          if (perp(q, v) >= 1) lastHit = q
          else if (Math.abs(q - lastHit) > 2 * step) break
        }
        return (first + lastHit) / 2
      }
    }
    return last
  }
  const a = walk(-1), b = walk(1)
  if (b - a < 0.6 * (u1 - u0)) return null
  return { span: [a, b], at: best }
}

export function readingsFrom(words: Word[], G: Gray | null, d: Drawing): DimReading[] {
  const toks = tokens(words)
  const out: DimReading[] = []
  // A number written inside a room is its clear inside size (Tal, 2026-12-15): rooms are found
  // between wall faces, so the room's own rectangle is what it measures.
  const rooms = d.rooms.map((r) => ({ x0: Math.min(r.a.x, r.b.x), x1: Math.max(r.a.x, r.b.x), y0: Math.min(r.a.y, r.b.y), y1: Math.max(r.a.y, r.b.y) }))

  // nearest wall face each way from a point
  const faces = d.walls.map((w) => {
    const half = w.thickness / d.metersPerPx / 2
    const horiz = Math.abs(w.a.y - w.b.y) < Math.abs(w.a.x - w.b.x)
    return horiz
      ? { horiz, c: (w.a.y + w.b.y) / 2, a: Math.min(w.a.x, w.b.x) - half, b: Math.max(w.a.x, w.b.x) + half, half }
      : { horiz, c: (w.a.x + w.b.x) / 2, a: Math.min(w.a.y, w.b.y) - half, b: Math.max(w.a.y, w.b.y) + half, half }
  })
  const around = (at: Pt) => {
    let x0 = -Infinity, x1 = Infinity, y0 = -Infinity, y1 = Infinity
    for (const f of faces) {
      const along = f.horiz ? at.x : at.y, across = f.horiz ? at.y : at.x
      if (along < f.a || along > f.b) continue
      if (f.c < across) f.horiz ? (y0 = Math.max(y0, f.c + f.half)) : (x0 = Math.max(x0, f.c + f.half))
      else f.horiz ? (y1 = Math.min(y1, f.c - f.half)) : (x1 = Math.min(x1, f.c - f.half))
    }
    return [x0, x1, y0, y1].every(Number.isFinite) && x1 > x0 && y1 > y0 ? { x0, x1, y0, y1 } : null
  }

  for (const tk of toks) {
    // A scale bar: "1 m", "2m", "50 cm" next to a plain bar. Its unit is written, so it needs no others.
    const unitd = /^(\d+(?:[.,]\d+)?)(cm|mm|m)$/.exec(tk.text)
    if (unitd && G) {
      const span = barSpan(G, tk)
      const v = parseFloat(unitd[1].replace(',', '.')) * (unitd[2] === 'cm' ? 0.01 : unitd[2] === 'mm' ? 0.001 : 1)
      // a bar is labelled with a round number and stands clear of the building
      const wx = d.walls.flatMap((w) => [w.a.x, w.b.x]), wy = d.walls.flatMap((w) => [w.a.y, w.b.y])
      const cx = (tk.x0 + tk.x1) / 2, cy = (tk.y0 + tk.y1) / 2
      const inside = wx.length > 0 && cx > Math.min(...wx) && cx < Math.max(...wx) && cy > Math.min(...wy) && cy < Math.max(...wy)
      const round = /^\d+$/.test(unitd[1]) || unitd[1] === '0.5'
      if (span && !inside && round && v > 0) {
        out.push({ axis: 'x', a: span[0], b: span[1], value: v, meters: v, text: tk.text, at: { x: (tk.x0 + tk.x1) / 2, y: (tk.y0 + tk.y1) / 2 }, how: 'bar' })
        continue
      }
    }
    const p = parseToken(tk.text)
    if (!p) continue
    const at = { x: (tk.x0 + tk.x1) / 2, y: (tk.y0 + tk.y1) / 2 }
    const room = rooms
      .filter((r) => at.x > r.x0 + (r.x1 - r.x0) * 0.02 && at.x < r.x1 - (r.x1 - r.x0) * 0.02 && at.y > r.y0 + (r.y1 - r.y0) * 0.02 && at.y < r.y1 - (r.y1 - r.y0) * 0.02)
      .sort((a, b) => (a.x1 - a.x0) * (a.y1 - a.y0) - (b.x1 - b.x0) * (b.y1 - b.y0))[0]
    if (p.pair) {
      // the walls around the label say more than a found room: they are there even when the room
      // is not closed all round (an open doorway, a wall the reader missed further along)
      const box = around(at)
      if (box) {
        out.push({ axis: 'x', a: box.x0, b: box.x1, value: p.pair[0], text: tk.text, at, how: 'room' })
        out.push({ axis: 'y', a: box.y0, b: box.y1, value: p.pair[1], text: tk.text, at, how: 'room' })
        continue
      }
      if (!room) continue
      // order decided later (fit), stored as width then depth
      out.push({ axis: 'x', a: room.x0, b: room.x1, value: p.pair[0], text: tk.text, at, how: 'room' })
      out.push({ axis: 'y', a: room.y0, b: room.y1, value: p.pair[1], text: tk.text, at, how: 'room' })
      continue
    }
    const v = p.one!
    // a dimension line first (outside the rooms, or a chain drawn inside)
    const found = G ? lineSpan(G, tk, toks.filter((o) => o !== tk)) : null
    const span = found?.span
    // inside a room, a line along the room's own wall is the wall (with door gaps): the room says more
    const ownWall = room && found && (tk.vertical ? Math.min(Math.abs(found.at - room.x0), Math.abs(found.at - room.x1)) < 0.08 * (room.x1 - room.x0) : Math.min(Math.abs(found.at - room.y0), Math.abs(found.at - room.y1)) < 0.08 * (room.y1 - room.y0))
    if (span && !ownWall && (!room || span[1] - span[0] < (tk.vertical ? room.y1 - room.y0 : room.x1 - room.x0) * 1.05)) {
      out.push({ axis: tk.vertical ? 'y' : 'x', a: span[0], b: span[1], value: v, text: tk.text, at, how: 'line' })
      continue
    }
    if (!room) continue
    let axis: Axis
    if (tk.vertical) axis = 'y'
    else {
      const ny = Math.min(at.y - room.y0, room.y1 - at.y) / (room.y1 - room.y0)
      const nx = Math.min(at.x - room.x0, room.x1 - at.x) / (room.x1 - room.x0)
      if (Math.min(nx, ny) > 0.3) continue // in the middle: can't tell what it measures
      axis = ny <= nx ? 'x' : 'y'
    }
    out.push({ axis, a: axis === 'x' ? room.x0 : room.y0, b: axis === 'x' ? room.x1 : room.y1, value: v, text: tk.text, at, how: 'room' })
  }
  return out
}

// ---------- unit ----------

export function unitOf(rs: DimReading[]): { unit: 'm' | 'cm' | 'mm'; k: number } {
  const dec = rs.filter((r) => /[.,]\d/.test(r.text)).length
  if (dec >= rs.length / 2) return { unit: 'm', k: 1 }
  const vs = rs.map((r) => r.value).sort((a, b) => a - b)
  const med = vs[Math.floor(vs.length / 2)] ?? 0
  if (med >= 1000) return { unit: 'mm', k: 0.001 }
  if (med >= 30) return { unit: 'cm', k: 0.01 }
  return { unit: 'm', k: 1 }
}

// ---------- fit ----------

function median(v: number[]) {
  const s = [...v].sort((a, b) => a - b)
  return s.length ? s[Math.floor(s.length / 2)] : NaN
}

/** Least squares for a small dense system (normal equations, Gaussian elimination). */
function solve(A: number[][], b: number[]): number[] {
  const n = A.length
  const M = A.map((row, i) => [...row, b[i]])
  for (let c = 0; c < n; c++) {
    let p = c
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r
    ;[M[c], M[p]] = [M[p], M[c]]
    const d = M[c][c] || 1e-12
    for (let r = 0; r < n; r++) {
      if (r === c) continue
      const f = M[r][c] / d
      if (f) for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]
    }
  }
  return M.map((row, i) => row[n] / (row[i] || 1e-12))
}

/** Rubber-sheet fit of one axis: each reading pins the distance between two breakpoints. */
function fitAxis(rs: DimReading[], r: number, tol: number): AxisMap {
  if (!rs.length) return { px: [], m: [], r }
  const ends = rs.flatMap((q) => [q.a, q.b]).sort((a, b) => a - b)
  const px: number[] = []
  for (const e of ends) if (!px.length || e - px[px.length - 1] > tol) px.push(e)
  else px[px.length - 1] = (px[px.length - 1] + e) / 2
  const idx = (v: number) => px.reduce((bi, p, i) => (Math.abs(p - v) < Math.abs(px[bi] - v) ? i : bi), 0)
  const n = px.length
  const A = Array.from({ length: n }, () => new Array(n).fill(0))
  const B = new Array(n).fill(0)
  const add = (coef: [number, number][], rhs: number, wgt: number) => {
    for (const [i, ci] of coef) {
      for (const [j, cj] of coef) A[i][j] += wgt * ci * cj
      B[i] += wgt * ci * rhs
    }
  }
  for (const q of rs) {
    const i = idx(q.a), j = idx(q.b)
    if (i !== j) add([[j, 1], [i, -1]], q.meters!, 1 / Math.max(0.5, q.meters!))
  }
  // Stretches nobody wrote a number for keep the drawing's own proportion (weakly).
  for (let k = 0; k + 1 < n; k++) add([[k + 1, 1], [k, -1]], r * (px[k + 1] - px[k]), 0.02)
  add([[0, 1]], r * px[0], 1)
  const m = solve(A, B)
  return { px, m, r }
}

export function mapAt(M: AxisMap, v: number) {
  const { px, m, r } = M
  if (!px.length) return v * r
  if (v <= px[0]) return m[0] + (v - px[0]) * r
  for (let i = 0; i + 1 < px.length; i++) if (v <= px[i + 1]) return m[i] + ((v - px[i]) * (m[i + 1] - m[i])) / (px[i + 1] - px[i] || 1)
  return m[px.length - 1] + (v - px[px.length - 1]) * r
}

export type Fit = { x: AxisMap; y: AxisMap; r: number; used: DimReading[]; dropped: DimReading[]; spread: number; warped: boolean; unit: 'm' | 'cm' | 'mm' }

export function fit(all: DimReading[], extent: number, sketch = true): Fit | null {
  if (!all.length) return null
  const { unit, k } = unitOf(all.filter((q) => q.how !== 'bar').length ? all.filter((q) => q.how !== 'bar') : all)
  let rs = all.map((q) => ({ ...q, meters: q.how === 'bar' ? q.meters : q.value * k })).filter((q) => q.meters! >= 0.3 && q.meters! <= 80 && q.b - q.a > 3)
  // "a x b" in a room: width x depth, unless the other way round fits the drawing much better
  const ratio0 = () => median(rs.filter((q) => q.how === 'line' || !rs.some((o) => o !== q && o.at === q.at)).map((q) => q.meters! / (q.b - q.a)))
  let r0 = ratio0()
  if (!Number.isFinite(r0)) r0 = median(rs.map((q) => q.meters! / (q.b - q.a)))
  const byAt = new Map<Pt, DimReading[]>()
  for (const q of rs) if (q.how === 'room') byAt.set(q.at, [...(byAt.get(q.at) ?? []), q])
  for (const pair of byAt.values()) {
    if (pair.length !== 2) continue
    const [qx, qy] = pair
    const err = (mx: number, my: number) => Math.abs(Math.log(mx / (r0 * (qx.b - qx.a)))) + Math.abs(Math.log(my / (r0 * (qy.b - qy.a))))
    if (err(qy.meters!, qx.meters!) + 0.15 < err(qx.meters!, qy.meters!)) [qx.meters, qy.meters] = [qy.meters, qx.meters]
  }
  // Different numbers claiming the very same stretch: the stops between them were missed. Drop them all.
  const same = (p: DimReading, q: DimReading) => p.axis === q.axis && Math.abs(p.a - q.a) < 0.01 * extent && Math.abs(p.b - q.b) < 0.01 * extent
  const clash = rs.filter((q) => rs.some((o) => o !== q && o.how === 'line' && q.how === 'line' && same(o, q) && Math.abs(Math.log(o.meters! / q.meters!)) > 0.1))
  const dropped: DimReading[] = [...clash]
  rs = rs.filter((q) => !clash.includes(q))
  if (!rs.length) return null
  // one scale for the whole plan: length-weighted, after dropping wild ones
  // A drawn scale bar is the plan's own word on its scale: the other numbers are held against it.
  let bar = rs.find((q) => q.how === 'bar')
  let barR = bar ? bar.meters! / (bar.b - bar.a) : 0
  // ...unless the written sizes agree among themselves on something else (then it was no scale bar)
  const others = rs.filter((q) => q.how !== 'bar')
  if (bar && others.length >= 3 && Math.abs(Math.log(barR / median(others.map((q) => q.meters! / (q.b - q.a))))) > Math.log(1.25)) {
    rs = others
    dropped.push(bar)
    bar = undefined
    barR = 0
  }
  const wild = (q: DimReading, r: number) => Math.abs(Math.log(q.meters! / (r * (q.b - q.a)))) > Math.log(bar && !sketch ? 1.2 : 1.8)
  let r = barR || median(rs.map((q) => q.meters! / (q.b - q.a)))
  dropped.push(...rs.filter((q) => wild(q, r)))
  rs = rs.filter((q) => !wild(q, r))
  if (!rs.length) return null
  // long stretches are read most exactly (a pixel or two off matters less): least squares through zero
  r = rs.reduce((n, q) => n + q.meters! * (q.b - q.a), 0) / rs.reduce((n, q) => n + (q.b - q.a) ** 2, 0)
  const tol = Math.max(4, extent * 0.012)
  let x: AxisMap, y: AxisMap
  // refit, dropping the reading that disagrees most, while one disagrees clearly
  for (;;) {
    x = fitAxis(rs.filter((q) => q.axis === 'x'), r, tol)
    y = fitAxis(rs.filter((q) => q.axis === 'y'), r, tol)
    let worst: DimReading | null = null, we = 0
    for (const q of rs) {
      const M = q.axis === 'x' ? x : y
      const e = Math.abs(mapAt(M, q.b) - mapAt(M, q.a) - q.meters!)
      if (e > Math.max(0.12, 0.08 * q.meters!) && e / q.meters! > we) (we = e / q.meters!), (worst = q)
    }
    // a stretch squashed flat, folded back or blown up means two numbers fight over it
    if (!worst)
      for (const [ax, M] of [['x', x], ['y', y]] as const)
        for (let i = 0; i + 1 < M.px.length && !worst; i++) {
          const ri = (M.m[i + 1] - M.m[i]) / (M.px[i + 1] - M.px[i] || 1)
          if (ri > 0.4 * r && ri < 2.5 * r) continue
          const mid = (M.px[i] + M.px[i + 1]) / 2
          const cands = rs.filter((q) => q.axis === ax && q.a <= mid && q.b >= mid)
          worst = cands.sort((p, q) => Math.abs(Math.log(q.meters! / (r * (q.b - q.a)))) - Math.abs(Math.log(p.meters! / (r * (p.b - p.a)))))[0] ?? null
        }
    if (!worst) break
    if (rs.length <= 2) {
      // two numbers that disagree: no way to tell which is right
      dropped.push(...rs)
      return null
    }
    dropped.push(worst)
    rs = rs.filter((q) => q !== worst)
  }
  const spread = median(rs.map((q) => Math.abs(Math.log(q.meters! / (r * (q.b - q.a))))))
  // stretched (a sketch not to scale) when the fitted map bends away from one straight scale
  const bend = (M: AxisMap) => {
    if (M.px.length < 2) return 0
    const lr = (M.m[M.m.length - 1] - M.m[0]) / (M.px[M.px.length - 1] - M.px[0] || 1)
    let worst = 0
    for (let i = 0; i < M.px.length; i++) worst = Math.max(worst, Math.abs(M.m[i] - (M.m[0] + lr * (M.px[i] - M.px[0]))))
    return worst / Math.max(1, M.m[M.m.length - 1] - M.m[0])
  }
  // drawn plans are to scale: only a clear bend counts there; sketches bend all the time
  const warped = !(bar && !sketch) && Math.max(bend(x), bend(y)) > (sketch ? 0.025 : 0.06)
  if (!warped) {
    // one straight scale each way; with readings on both axes they should agree
    x = { px: [], m: [], r }
    y = { px: [], m: [], r }
  }
  return { x, y, r, used: rs, dropped, spread, warped, unit }
}

// ---------- apply ----------

async function warpImage(img: PlanImage, X: (v: number) => number, Y: (v: number) => number, xs: number[], ys: number[]): Promise<PlanImage> {
  const el = new Image()
  el.src = img.src
  await el.decode()
  const W = Math.round(X(img.w)), H = Math.round(Y(img.h))
  const c = document.createElement('canvas')
  c.width = Math.max(1, W)
  c.height = Math.max(1, H)
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, c.width, c.height)
  const bx = [0, ...xs.filter((v) => v > 0 && v < img.w), img.w]
  const by = [0, ...ys.filter((v) => v > 0 && v < img.h), img.h]
  for (let i = 0; i + 1 < bx.length; i++)
    for (let j = 0; j + 1 < by.length; j++) {
      const sw = bx[i + 1] - bx[i], sh = by[j + 1] - by[j]
      const dx = X(bx[i]), dy = Y(by[j]), dw = X(bx[i + 1]) - dx, dh = Y(by[j + 1]) - dy
      if (sw > 0 && sh > 0 && dw > 0 && dh > 0) ctx.drawImage(el, bx[i], by[j], sw, sh, dx, dy, dw + 0.5, dh + 0.5)
    }
  return { ...img, src: c.toDataURL('image/jpeg', 0.88), w: c.width, h: c.height }
}

/** The drawing with sizes from the fit: one scale, or stretched piece by piece (and its image too). */
export async function applyFit(d: Drawing, f: Fit, reader: Measure['reader']): Promise<Drawing> {
  const k = f.r / d.metersPerPx
  const rr = (v: number, lo: number, hi: number) => Math.round(Math.min(hi, Math.max(lo, v)) * 100) / 100
  const measure: Measure = { source: 'dims', reader, count: f.used.length + f.dropped.length, used: f.used.length, spread: f.spread, warped: f.warped, unit: f.unit }
  const base = {
    ...d,
    metersPerPx: f.r,
    calibrated: true,
    measure,
    walls: d.walls.map((w) => ({ ...w, thickness: d.auto ? rr(w.thickness * k, 0.08, 0.45) : w.thickness })),
    openings: d.openings.map((o) => ({ ...o, width: d.auto ? rr(o.width * k, 0.5, 4) : o.width })),
  }
  if (!f.warped || !d.image) return base
  const x0 = mapAt(f.x, 0), y0 = mapAt(f.y, 0)
  const X = (v: number) => (mapAt(f.x, v) - x0) / f.r
  const Y = (v: number) => (mapAt(f.y, v) - y0) / f.r
  const P = (p: Pt) => ({ x: X(p.x), y: Y(p.y) })
  return {
    ...base,
    image: await warpImage(d.image, X, Y, f.x.px, f.y.px),
    walls: base.walls.map((w) => ({ ...w, a: P(w.a), b: P(w.b) })),
    rooms: d.rooms.map((r) => ({ ...r, a: P(r.a), b: P(r.b) })),
    furniture: d.furniture,
  }
}

export type MeasureResult = { drawing: Drawing; fit: Fit | null; readings: DimReading[]; words: Word[] }

/** Read the numbers on the drawing's image and size the drawing by them. Leaves it alone if none are usable. */
export async function measurePlan(d: Drawing, opts: { words?: Word[]; reader?: Measure['reader']; sketch?: boolean; onProgress?: (f: number) => void } = {}): Promise<MeasureResult> {
  if (!d.image) return { drawing: d, fit: null, readings: [], words: [] }
  const words = opts.words ?? (await readWords(d.image, opts.onProgress))
  const G = await gray(d.image)
  const readings = readingsFrom(words, G, d)
  const f = fit(readings, Math.max(d.image.w, d.image.h), opts.sketch ?? true)
  // Trust the numbers only when at least two agree and the result is a building-sized building.
  const xs = d.walls.flatMap((w) => [w.a.x, w.b.x]), ys = d.walls.flatMap((w) => [w.a.y, w.b.y])
  const span = f && xs.length ? Math.max(mapAt(f.x, Math.max(...xs)) - mapAt(f.x, Math.min(...xs)), mapAt(f.y, Math.max(...ys)) - mapAt(f.y, Math.min(...ys))) : 10
  const enough = f && (f.used.length >= 2 || f.used.some((q) => q.how === 'bar'))
  if (!f || !enough || span < 2.5 || span > 80) return { drawing: { ...d, measure: { source: 'guess', count: readings.length, used: 0, spread: 0, warped: false } }, fit: f, readings, words }
  return { drawing: await applyFit(d, f, opts.reader ?? 'ocr'), fit: f, readings, words }
}
