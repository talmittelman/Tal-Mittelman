// Reading a plan image: find the walls, the gaps in them (doors and windows) and the rooms,
// so an uploaded plan becomes a drawing in a few seconds instead of ten minutes of tracing.
//
// Works on architects' plans where walls are drawn thick (solid, grey or hatched) and everything
// else (text, dimensions, furniture, door swings) is drawn with thin lines, and on hand sketches
// where each wall is a pen line or a pair of lines. Photos are evened out and straightened first.
// Only straight
// horizontal/vertical walls are found; slanted or curved walls are left for hand tracing.
// Runs in the browser, no server and no key. Everything is a first guess the user corrects.

import type { Drawing, Opening, PlanImage, RoomRect, Wall } from './types'
import { DEFAULTS } from './types'

export interface DetectResult {
  drawing: Drawing
  walls: number
  doors: number
  windows: number
  rooms: number
}

type Mask = { w: number; h: number; d: Uint8Array }
type Seg = { o: 'h' | 'v'; c: number; a: number; b: number; t: number; joined?: number } // centre line, span a..b, thickness (all px)

const WORK = 1400 // px, long side of the working copy

// ---------- image → mask ----------

async function loadGray(img: PlanImage): Promise<{ g: Uint8Array; w: number; h: number; s: number }> {
  const el = new Image()
  el.src = img.src
  await el.decode()
  const s = Math.min(1, WORK / Math.max(img.w, img.h))
  const w = Math.round(img.w * s)
  const h = Math.round(img.h * s)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(el, 0, 0, w, h)
  const rgba = ctx.getImageData(0, 0, w, h).data
  const g = new Uint8Array(w * h)
  for (let i = 0; i < g.length; i++) g[i] = (rgba[i * 4] * 0.3 + rgba[i * 4 + 1] * 0.59 + rgba[i * 4 + 2] * 0.11) | 0
  return { g, w, h, s }
}

/** Otsu threshold, kept on the dark side so light grey shading and paper texture stay out. */
function threshold(g: Uint8Array) {
  const hist = new Array(256).fill(0)
  for (const v of g) hist[v]++
  const n = g.length
  let sum = 0
  for (let i = 0; i < 256; i++) sum += i * hist[i]
  let sb = 0, wb = 0, best = 0, t = 128
  for (let i = 0; i < 256; i++) {
    wb += hist[i]
    if (!wb || wb === n) continue
    sb += i * hist[i]
    const mb = sb / wb
    const mf = (sum - sb) / (n - wb)
    const between = wb * (n - wb) * (mb - mf) ** 2
    if (between > best) {
      best = between
      t = i
    }
  }
  return Math.min(t, 170)
}

/**
 * Paper in a photo is never evenly lit. Divide each pixel by the local paper level (a bright
 * percentile per block, interpolated), so ink reads the same in the bright middle and dim corners.
 * A clean scan or PDF has the same level everywhere and is left alone.
 */
function flatten(g: Uint8Array, w: number, h: number) {
  const B = Math.max(16, Math.round(Math.max(w, h) / 16))
  const nx = Math.ceil(w / B), ny = Math.ceil(h / B)
  const level = new Float32Array(nx * ny)
  const hist = new Uint32Array(256)
  for (let by = 0; by < ny; by++)
    for (let bx = 0; bx < nx; bx++) {
      hist.fill(0)
      let n = 0
      for (let y = by * B; y < Math.min(h, (by + 1) * B); y += 2)
        for (let x = bx * B; x < Math.min(w, (bx + 1) * B); x += 2) {
          hist[g[y * w + x]]++
          n++
        }
      let acc = 0, v = 255
      for (; v > 0; v--) if ((acc += hist[v]) >= n * 0.1) break
      level[by * nx + bx] = Math.max(60, v)
    }
  let lo = 255, hi = 0
  for (const v of level) {
    lo = Math.min(lo, v)
    hi = Math.max(hi, v)
  }
  if (hi - lo < 14) return
  for (let y = 0; y < h; y++) {
    const fy = Math.min(ny - 1, Math.max(0, (y + 0.5) / B - 0.5))
    const y0 = Math.floor(fy), y1 = Math.min(ny - 1, y0 + 1), ty = fy - y0
    for (let x = 0; x < w; x++) {
      const fx = Math.min(nx - 1, Math.max(0, (x + 0.5) / B - 0.5))
      const x0 = Math.floor(fx), x1 = Math.min(nx - 1, x0 + 1), tx = fx - x0
      const top = level[y0 * nx + x0] * (1 - tx) + level[y0 * nx + x1] * tx
      const bot = level[y1 * nx + x0] * (1 - tx) + level[y1 * nx + x1] * tx
      const bg = top * (1 - ty) + bot * ty
      const i = y * w + x
      g[i] = Math.min(255, (g[i] * 255) / bg)
    }
  }
}

/**
 * How far the plan is turned (radians, up to ±6°): the angle at which ink piles up into the
 * sharpest rows. A phone photo of a sketch is rarely square to the page.
 */
function skewAngle(m: Mask): number {
  const { w, h, d } = m
  const xs: number[] = [], ys: number[] = []
  let count = 0
  for (const v of d) count += v
  const step = Math.max(1, Math.round(count / 60000))
  let k = 0
  for (let i = 0; i < d.length; i++) if (d[i] && k++ % step === 0) xs.push(i % w), ys.push((i / w) | 0)
  if (xs.length < 500) return 0
  const n = w + h + 2
  const score = (a: number) => {
    const sin = Math.sin(a), cos = Math.cos(a)
    const bins = new Float64Array(2 * n)
    for (let i = 0; i < xs.length; i++) {
      bins[Math.round(ys[i] * cos - xs[i] * sin) + n]++
      bins[Math.round(xs[i] * cos + ys[i] * sin) + n]++
    }
    let s = 0
    for (const v of bins) s += v * v
    return s
  }
  const deg = Math.PI / 180
  let best = 0, bestScore = score(0)
  const flat = bestScore
  for (let a = -6; a <= 6.001; a += 0.25) {
    const v = score(a * deg)
    if (v > bestScore) (bestScore = v), (best = a)
  }
  for (let a = best - 0.2; a <= best + 0.2001; a += 0.05) {
    const v = score(a * deg)
    if (v > bestScore) (bestScore = v), (best = a)
  }
  return Math.abs(best) >= 0.4 && bestScore > flat * 1.1 ? best * deg : 0
}

/** A straightened copy of the uploaded image, so walls come out square and the backdrop matches. */
async function straighten(img: PlanImage, a: number): Promise<PlanImage> {
  const el = new Image()
  el.src = img.src
  await el.decode()
  const c = document.createElement('canvas')
  c.width = img.w
  c.height = img.h
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, img.w, img.h)
  ctx.translate(img.w / 2, img.h / 2)
  ctx.rotate(-a)
  ctx.drawImage(el, -img.w / 2, -img.h / 2, img.w, img.h)
  return { ...img, src: c.toDataURL('image/jpeg', 0.88) }
}

// Square erosion/dilation, done as two 1-D passes of a running count.
function morph(m: Mask, k: number, erode: boolean): Mask {
  if (k <= 1) return m
  const { w, h } = m
  const r0 = Math.floor((k - 1) / 2)
  const r1 = k - 1 - r0
  const pass = (src: Uint8Array, horizontal: boolean) => {
    const out = new Uint8Array(w * h)
    const len = horizontal ? w : h
    const lines = horizontal ? h : w
    for (let L = 0; L < lines; L++) {
      const at = (i: number) => (horizontal ? L * w + i : i * w + L)
      // prefix sums along the line
      const pre = new Int32Array(len + 1)
      for (let i = 0; i < len; i++) pre[i + 1] = pre[i] + src[at(i)]
      for (let i = 0; i < len; i++) {
        const lo = Math.max(0, i - r0)
        const hi = Math.min(len - 1, i + r1)
        const cnt = pre[hi + 1] - pre[lo]
        out[at(i)] = erode ? (cnt === hi - lo + 1 && i - r0 >= 0 && i + r1 < len ? 1 : 0) : cnt > 0 ? 1 : 0
      }
    }
    return out
  }
  return { w, h, d: pass(pass(m.d, true), false) }
}
/**
 * Walls drawn as an outline with hatching inside: the hatch cuts the inside of the wall into
 * many small closed cells. Fill every closed white cell that is small in both directions;
 * rooms, and the long thin strips between window glass lines, stay open.
 */
function fillCells(m: Mask, maxSide: number): Mask {
  const { w, h } = m
  const d = Uint8Array.from(m.d)
  const seen = new Uint8Array(w * h)
  const stack: number[] = []
  const cell: number[] = []
  for (let start = 0; start < w * h; start++) {
    if (d[start] || seen[start]) continue
    let x0 = w, y0 = h, x1 = 0, y1 = 0, edge = false, big = false
    cell.length = 0
    stack.push(start)
    seen[start] = 1
    while (stack.length) {
      const i = stack.pop()!
      const x = i % w, y = (i / w) | 0
      if (!big) cell.push(i)
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
      if (x1 - x0 > maxSide || y1 - y0 > maxSide) big = true
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) edge = true
      if (x > 0 && !d[i - 1] && !seen[i - 1]) (seen[i - 1] = 1), stack.push(i - 1)
      if (x < w - 1 && !d[i + 1] && !seen[i + 1]) (seen[i + 1] = 1), stack.push(i + 1)
      if (y > 0 && !d[i - w] && !seen[i - w]) (seen[i - w] = 1), stack.push(i - w)
      if (y < h - 1 && !d[i + w] && !seen[i + w]) (seen[i + w] = 1), stack.push(i + w)
    }
    if (!big && !edge) for (const i of cell) d[i] = 1
  }
  return { w, h, d }
}
const open = (m: Mask, k: number) => morph(morph(m, k, true), k, false)
const close = (m: Mask, k: number) => morph(morph(m, k, false), k, true)

/** The most common width of ink runs, across both directions: the plan's thin-line width. */
function strokeWidth(m: Mask) {
  const hist = new Array(40).fill(0)
  const { w, h, d } = m
  for (let y = 0; y < h; y += 2) {
    let run = 0
    for (let x = 0; x <= w; x++) {
      if (x < w && d[y * w + x]) run++
      else if (run) {
        if (run < 40) hist[run]++
        run = 0
      }
    }
  }
  for (let x = 0; x < w; x += 2) {
    let run = 0
    for (let y = 0; y <= h; y++) {
      if (y < h && d[y * w + x]) run++
      else if (run) {
        if (run < 40) hist[run]++
        run = 0
      }
    }
  }
  // 1-px runs are mostly paper grain and anti-aliasing, so they don't vote.
  let best = 2
  for (let i = 2; i <= 5; i++) if (hist[i] > hist[best]) best = i
  return best
}

// ---------- mask → straight wall pieces ----------

/** Bands of pixels that belong to long runs in one direction and are thin across it. */
function bands(m: Mask, o: 'h' | 'v', minLen: number, maxThick: number): Seg[] {
  const { w, h, d } = m
  const W = o === 'h' ? w : h // along
  const H = o === 'h' ? h : w // across
  const at = (along: number, across: number) => (o === 'h' ? across * w + along : along * w + across)
  // 1) mark pixels inside long runs along the direction
  const keep = new Uint8Array(w * h)
  for (let y = 0; y < H; y++) {
    let x = 0
    while (x < W) {
      if (!d[at(x, y)]) {
        x++
        continue
      }
      let e = x
      while (e < W && d[at(e, y)]) e++
      if (e - x >= minLen) for (let i = x; i < e; i++) keep[at(i, y)] = 1
      x = e
    }
  }
  // 2) group consecutive across-lines into bands; split where the run set changes a lot
  const segs: Seg[] = []
  const seen = new Uint8Array(w * h)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = at(x, y)
      if (!keep[i] || seen[i]) continue
      // run on this line
      let e = x
      while (e < W && keep[at(e, y)]) e++
      let a = x, b = e - 1, y1 = y
      for (let k = x; k < e; k++) seen[at(k, y)] = 1
      // grow across while the next line covers most of this run
      for (let yy = y + 1; yy < H && yy - y < maxThick * 1.6; yy++) {
        let cover = 0
        for (let k = a; k <= b; k++) if (keep[at(k, yy)]) cover++
        if (cover < (b - a + 1) * 0.7) break
        for (let k = a; k <= b; k++) if (keep[at(k, yy)]) seen[at(k, yy)] = 1
        // let the band take the extent of runs that overlap it
        y1 = yy
      }
      const t = y1 - y + 1
      if (t >= 2 && t <= maxThick && b - a + 1 >= Math.max(minLen, t * 2.5)) segs.push({ o, c: (y + y1) / 2, a, b: b + 1, t })
      x = e
    }
  }
  return segs
}

/** Merge pieces of the same wall: same line, overlapping or touching spans. */
function mergeSame(segs: Seg[], tol: number): Seg[] {
  const out: Seg[] = []
  for (const s of [...segs].sort((p, q) => p.c - q.c || p.a - q.a)) {
    const m = out.find((q) => q.o === s.o && Math.abs(q.c - s.c) <= tol && s.a <= q.b + 2 && q.a <= s.b + 2)
    if (m) {
      const len = m.b - m.a + (s.b - s.a)
      m.c = (m.c * (m.b - m.a) + s.c * (s.b - s.a)) / len
      m.t = Math.max(m.t, s.t)
      m.a = Math.min(m.a, s.a)
      m.b = Math.max(m.b, s.b)
    } else out.push({ ...s })
  }
  return out
}

/** Pull wall ends onto the centre line of the wall they run into, so corners and T-joints close. */
function joinEnds(segs: Seg[]) {
  for (const s of segs) {
    for (const end of ['a', 'b'] as const) {
      const p = s[end]
      let best: number | null = null
      for (const q of segs) {
        if (q.o === s.o) continue
        // q crosses s's line near this end?
        if (s.c < q.a - q.t || s.c > q.b + q.t) continue
        const dist = Math.abs(q.c - p)
        if (dist <= q.t / 2 + s.t + 3 && (best === null || dist < Math.abs(best - p))) best = q.c
      }
      if (best !== null) {
        s[end] = best
        s.joined = (s.joined ?? 0) + 1
      }
    }
  }
}

// ---------- hand sketches: walls are pen lines ----------

/** Thicken lines across one direction only, so a wobbly pen line still gives long runs along it. */
function smearAcross(m: Mask, o: 'h' | 'v', r: number): Mask {
  const { w, h, d } = m
  const out = new Uint8Array(w * h)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!d[y * w + x]) continue
      for (let k = -r; k <= r; k++) {
        const xx = o === 'v' ? x + k : x
        const yy = o === 'h' ? y + k : y
        if (xx >= 0 && yy >= 0 && xx < w && yy < h) out[yy * w + xx] = 1
      }
    }
  return { w, h, d: out }
}

/**
 * Pen lines of a sketch. When most lines come in parallel pairs, each pair is one wall (the
 * distance between them is its thickness) and the leftover single lines are window glass and
 * notes. Otherwise every line is a wall.
 */
function sketchWalls(raw: Mask, line: number) {
  const { w, h } = raw
  const side = Math.max(w, h)
  const minLen = Math.max(24, Math.round(side / 28))
  const r = 2
  const maxThick = line + 2 * r + 10
  let lines: Seg[] = []
  for (const o of ['h', 'v'] as const) lines.push(...bands(smearAcross(raw, o, r), o, minLen, maxThick))
  lines = mergeSame(lines, 5)
  const thin = line + 2 * r
  const maxGap = side / 30
  const used = new Set<Seg>()
  const pairs: Seg[] = []
  for (const s of [...lines].sort((p, q) => q.b - q.a - (p.b - p.a))) {
    if (used.has(s)) continue
    let best: Seg | null = null
    for (const q of lines) {
      if (q === s || used.has(q) || q.o !== s.o) continue
      const dc = Math.abs(q.c - s.c)
      if (dc < thin || dc > maxGap) continue
      const overlap = Math.min(s.b, q.b) - Math.max(s.a, q.a)
      if (overlap < 0.6 * Math.min(s.b - s.a, q.b - q.a)) continue
      if (!best || dc < Math.abs(best.c - s.c)) best = q
    }
    if (!best) continue
    used.add(s).add(best)
    pairs.push({ o: s.o, c: (s.c + best.c) / 2, a: Math.min(s.a, best.a), b: Math.max(s.b, best.b), t: Math.abs(s.c - best.c) + line })
  }
  const len = (xs: Seg[]) => xs.reduce((n, q) => n + q.b - q.a, 0)
  const singles = lines.filter((q) => !used.has(q))
  // Two close lines that touched after smearing read as one thick band: still a double wall.
  const fused = singles.filter((q) => q.t > thin + 6)
  const paired = 2 * len(pairs) + len(fused) >= len(lines) * 0.5
  // A single wobbly line breaks into pieces a few pixels apart: put them back together.
  return paired ? { segs: [...pairs, ...fused], paired } : { segs: mergeSame(lines, thin + 6), paired }
}

// ---------- gaps → doors and windows ----------

function gaps(segs: Seg[], raw: Mask, mpp: number, outer: number, sketch: boolean) {
  // collinear neighbours with a door- or window-sized gap become one wall with an opening
  const out: { seg: Seg; openings: { from: number; to: number; kind: 'door' | 'window' }[] }[] = []
  const used = new Set<Seg>()
  // Left/top-most piece first, so each chain starts at its first piece.
  const sorted = [...segs].sort((p, q) => p.a - q.a)
  for (const s of sorted) {
    if (used.has(s)) continue
    used.add(s)
    const chain = { seg: { ...s }, openings: [] as { from: number; to: number; kind: 'door' | 'window' }[] }
    for (;;) {
      const cur = chain.seg
      const next = sorted
        .filter((q) => !used.has(q) && q.o === cur.o && Math.abs(q.c - cur.c) <= Math.max(cur.t, q.t) * 0.6 && q.a > cur.b)
        .sort((p, q) => p.a - q.a)[0]
      if (!next) break
      const gap = (next.a - cur.b) * mpp
      if (gap < 0.5 || gap > 2.6) break
      // Thin lines across the gap (glass, sill) make it a window; an empty gap is a door.
      const t = Math.max(cur.t, next.t)
      let ink = 0, all = 0, cols = 0, inked = 0
      for (let along = Math.ceil(cur.b) + 1; along < next.a - 1; along++) {
        let any = 0
        for (let k = -t / 2; k <= t / 2; k++) {
          const x = cur.o === 'h' ? along : Math.round(cur.c + k)
          const y = cur.o === 'h' ? Math.round(cur.c + k) : along
          if (x < 0 || y < 0 || x >= raw.w || y >= raw.h) continue
          all++
          ink += raw.d[y * raw.w + x]
          any |= raw.d[y * raw.w + x]
        }
        cols++
        inked += any
      }
      // A sketch window is one pen line across the gap: little ink, but in almost every column.
      const kind = (all && ink / all > 0.12) || (sketch && cols > 4 && inked / cols > 0.8) ? 'window' : 'door'
      // A wide empty gap inside the apartment is an open passage; in an outer wall it is a
      // sliding door to the balcony, so the facade stays closed.
      if (kind === 'door' && gap > 1.3 && t < outer * 0.75) break
      chain.openings.push({ from: cur.b, to: next.a, kind })
      used.add(next)
      cur.b = next.b
      cur.t = Math.max(cur.t, next.t)
      cur.joined = (cur.joined ?? 0) + (next.joined ?? 0) + 1
    }
    out.push(chain)
  }
  return out
}

// ---------- free space → rooms ----------

/** Close every door-, window- and passage-sized gap between pieces of one wall line. */
function bridges(segs: Seg[], mpp: number): Seg[] {
  const out: Seg[] = []
  for (const s of segs) {
    const next = segs
      .filter((q) => q !== s && q.o === s.o && Math.abs(q.c - s.c) <= Math.max(s.t, q.t) * 0.6 && q.a >= s.b)
      .sort((p, q) => p.a - q.a)[0]
    if (next && (next.a - s.b) * mpp <= 2.6) out.push({ o: s.o, c: (s.c + next.c) / 2, a: s.b, b: next.a, t: Math.min(s.t, next.t) })
  }
  return out
}

function findRooms(w: number, h: number, segs: Seg[], mpp: number): { x0: number; y0: number; x1: number; y1: number }[] {
  // Rasterise the walls with their openings closed, then flood the free space.
  const wall = new Uint8Array(w * h)
  const pad = 2
  for (const s of segs) {
    const half = s.t / 2 + pad
    const [x0, x1, y0, y1] = s.o === 'h' ? [s.a - pad, s.b + pad, s.c - half, s.c + half] : [s.c - half, s.c + half, s.a - pad, s.b + pad]
    for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(h - 1, Math.ceil(y1)); y++)
      for (let x = Math.max(0, Math.floor(x0)); x <= Math.min(w - 1, Math.ceil(x1)); x++) wall[y * w + x] = 1
  }
  const label = new Int32Array(w * h).fill(-1)
  const rooms: { x0: number; y0: number; x1: number; y1: number }[] = []
  const stack: number[] = []
  let id = 0
  for (let start = 0; start < w * h; start++) {
    if (wall[start] || label[start] >= 0) continue
    let x0 = w, y0 = h, x1 = 0, y1 = 0, n = 0, edge = false
    stack.push(start)
    label[start] = id
    while (stack.length) {
      const i = stack.pop()!
      const x = i % w, y = (i / w) | 0
      n++
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) edge = true
      for (const j of [i - 1, i + 1, i - w, i + w]) {
        if (j < 0 || j >= w * h || wall[j] || label[j] >= 0) continue
        if ((j === i - 1 && x === 0) || (j === i + 1 && x === w - 1)) continue
        label[j] = id
        stack.push(j)
      }
    }
    id++
    const area = n * mpp * mpp
    const fill = n / ((x1 - x0 + 1) * (y1 - y0 + 1))
    if (!edge && area >= 1.2 && area <= 120 && fill > 0.45) rooms.push({ x0, y0, x1, y1 })
  }
  return rooms
}

// ---------- put it together ----------

export async function detectPlan(base: Drawing): Promise<DetectResult> {
  if (!base.image) throw new Error('There is no background plan to read.')
  let page = await loadPage(base.image)
  // A tilted photo: straighten the image itself, then read the straight copy.
  const a = skewAngle(page.raw)
  if (a) {
    base = { ...base, image: await straighten(base.image, a) }
    page = await loadPage(base.image!)
  }
  const attempt = (read: () => DetectResult | null) => {
    try {
      return read()
    } catch {
      return null
    }
  }
  const drawn = attempt(() => readDrawn(page, base))
  // A plan without thick walls (a pen sketch) finds few walls and rooms the first way.
  if (drawn && drawn.rooms >= 2 && drawn.walls >= 5) return drawn
  const sketch = attempt(() => readSketch(page, base))
  if (!sketch || !drawn) {
    if (sketch || drawn) return (sketch ?? drawn)!
    throw new Error('No walls found in the image. You can draw them by hand over the plan.')
  }
  return sketch.rooms > drawn.rooms || (sketch.rooms === drawn.rooms && drawn.walls < 4 && sketch.walls > drawn.walls) ? sketch : drawn
}

type Page = { g: Uint8Array; w: number; h: number; s: number; t: number; raw: Mask; line: number }

async function loadPage(img: PlanImage): Promise<Page> {
  const { g, w, h, s } = await loadGray(img)
  flatten(g, w, h)
  const t = threshold(g)
  const raw: Mask = { w, h, d: Uint8Array.from(g, (v) => (v < t ? 1 : 0)) }
  return { g, w, h, s, t, raw, line: strokeWidth(raw) }
}

/** Architect's plan: walls are the thick ink. */
function readDrawn({ g, w, h, s, t, raw, line }: Page, base: Drawing): DetectResult {
  // Hatched or outlined walls become solid, then thin strokes (text, dimensions, furniture,
  // door swings, window glass) are wiped out. What survives is wall.
  // A looser threshold keeps anti-aliased hatch lines whole, so their cells close.
  const ink: Mask = { w, h, d: Uint8Array.from(g, (v) => (v < Math.max(t, 200) ? 1 : 0)) }
  const solid = fillCells(close(ink, 4), Math.round(Math.max(w, h) / 45))
  // Most ink on a plan is thin lines; their usual width says how thick "thin" is in this image
  // (a crisp PDF ~1-2 px, a blurry scan 3-4 px). Anything not clearly thicker is wiped out.
  const walls = open(solid, Math.max(4, line * 2 + 1))

  if (localStorage.getItem('detect-debug')) {
    debugMasks({ raw, solid, walls })
    console.info('detect', JSON.stringify({ w, h, s, t, line }))
  }

  const minLen = Math.max(12, Math.round(Math.max(w, h) / 70))
  const maxThick = Math.round(Math.max(w, h) / 22)
  let segs = [...bands(walls, 'h', minLen, maxThick), ...bands(walls, 'v', minLen, maxThick)]
  segs = mergeSame(segs, 2)
  if (!segs.length) return finish([], raw, s, 1, 1, base)

  // Scale guess: the thick outer walls of an Israeli apartment are about 25 cm.
  const outer = outerThickness(segs)
  const workMpp = base.calibrated ? base.metersPerPx / s : 0.25 / Math.max(2, outer)
  return finish(segs, raw, s, workMpp, outer, base)
}

/** Hand sketch: walls are pen lines, single or doubled. */
function readSketch({ s, raw, line }: Page, base: Drawing): DetectResult | null {
  const { segs, paired } = sketchWalls(raw, line)
  if (segs.length < 3) return null
  if (localStorage.getItem('detect-debug')) console.info('detect sketch', JSON.stringify({ lines: segs.length, paired }))
  let workMpp: number
  let outer: number
  if (paired) {
    outer = outerThickness(segs)
    workMpp = base.calibrated ? base.metersPerPx / s : 0.25 / Math.max(2, outer)
  } else {
    // Single lines carry no thickness, so guess the scale from the size: most flats are about
    // 11 m across. The calibration step fixes it.
    const x0 = Math.min(...segs.map((q) => (q.o === 'h' ? q.a : q.c))), x1 = Math.max(...segs.map((q) => (q.o === 'h' ? q.b : q.c)))
    const y0 = Math.min(...segs.map((q) => (q.o === 'v' ? q.a : q.c))), y1 = Math.max(...segs.map((q) => (q.o === 'v' ? q.b : q.c)))
    workMpp = base.calibrated ? base.metersPerPx / s : 11 / Math.max(1, x1 - x0, y1 - y0)
    // Lines on the outline are outer walls (25 cm), the rest are partitions (12 cm).
    const edge = 0.04 * Math.max(x1 - x0, y1 - y0)
    for (const q of segs) {
      const lo = q.o === 'h' ? y0 : x0, hi = q.o === 'h' ? y1 : x1
      q.t = (Math.min(Math.abs(q.c - lo), Math.abs(q.c - hi)) < edge ? 0.25 : 0.12) / workMpp
    }
    outer = 0.25 / workMpp
  }
  return finish(segs, raw, s, workMpp, outer, base, true)
}

/** Thickness that 80% of the wall length is at or below: the outer walls. */
function outerThickness(segs: Seg[]) {
  const byLen = [...segs].sort((p, q) => p.t - q.t)
  const total = byLen.reduce((n, q) => n + (q.b - q.a), 0)
  let acc = 0
  for (const q of byLen) {
    acc += q.b - q.a
    if (acc >= total * 0.8) return q.t
  }
  return byLen[byLen.length - 1].t
}

function finish(segs: Seg[], raw: Mask, s: number, workMpp: number, outer: number, base: Drawing, sketch = false): DetectResult {
  const { w, h } = raw
  joinEnds(segs)
  const chains = gaps(segs, raw, workMpp, outer, sketch)

  const id = () => Math.random().toString(36).slice(2, 10)
  const toImg = (v: number) => v / s
  const mpp = workMpp * s // meters per *stored image* pixel
  const outWalls: Wall[] = []
  const outOpenings: Opening[] = []
  for (const { seg: q, openings } of chains) {
    const wallId = id()
    const a = q.o === 'h' ? { x: toImg(q.a), y: toImg(q.c) } : { x: toImg(q.c), y: toImg(q.a) }
    const b = q.o === 'h' ? { x: toImg(q.b), y: toImg(q.c) } : { x: toImg(q.c), y: toImg(q.b) }
    const len = q.b - q.a
    // Short loose pieces are usually text or symbols; short pieces between walls are real stubs.
    if (len * workMpp < (q.joined ? 0.3 : 2)) continue
    outWalls.push({ id: wallId, a, b, thickness: Math.round(Math.min(0.45, Math.max(0.08, q.t * workMpp)) * 100) / 100, height: DEFAULTS.wallHeight })
    for (const o of openings) {
      const d = o.kind === 'door' ? DEFAULTS.door : DEFAULTS.window
      outOpenings.push({ id: id(), wallId, t: ((o.from + o.to) / 2 - q.a) / len, kind: o.kind, width: Math.round((o.to - o.from) * workMpp * 100) / 100, height: d.height, sill: d.sill })
    }
  }
  if (!outWalls.length) throw new Error('No walls found in the image. You can draw them by hand over the plan.')

  const lines = chains.map((c) => c.seg)
  const found = findRooms(w, h, [...lines, ...bridges(lines, workMpp)], workMpp).sort((p, q) => (q.x1 - q.x0) * (q.y1 - q.y0) - (p.x1 - p.x0) * (p.y1 - p.y0))
  const rooms: RoomRect[] = found.map((r, i) => ({
    id: id(),
    name: `Room ${i + 1}`,
    a: { x: toImg(r.x0), y: toImg(r.y0) },
    b: { x: toImg(r.x1 + 1), y: toImg(r.y1 + 1) },
    floor: 'porcelain',
  }))

  return {
    drawing: { ...base, metersPerPx: base.calibrated ? base.metersPerPx : mpp, walls: outWalls, openings: outOpenings, rooms, auto: true, program: undefined, stamp: undefined, furniture: undefined },
    walls: outWalls.length,
    doors: outOpenings.filter((o) => o.kind === 'door').length,
    windows: outOpenings.filter((o) => o.kind === 'window').length,
    rooms: rooms.length,
  }
}

/** Developer aid: localStorage['detect-debug']=1 puts the intermediate masks on window.__masks. */
function debugMasks(ms: Record<string, Mask>) {
  const out: Record<string, string> = {}
  for (const [k, m] of Object.entries(ms)) {
    const c = document.createElement('canvas')
    c.width = m.w
    c.height = m.h
    const ctx = c.getContext('2d')!
    const im = ctx.createImageData(m.w, m.h)
    for (let i = 0; i < m.d.length; i++) {
      const v = m.d[i] ? 0 : 255
      im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v
      im.data[i * 4 + 3] = 255
    }
    ctx.putImageData(im, 0, 0)
    out[k] = c.toDataURL('image/png')
  }
  ;(window as unknown as { __masks: Record<string, string> }).__masks = out
}
