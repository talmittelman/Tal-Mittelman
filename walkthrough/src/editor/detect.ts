// Reading a plan image: find the walls, the gaps in them (doors and windows) and the rooms,
// so an uploaded plan becomes a drawing in a few seconds instead of ten minutes of tracing.
//
// Works on architects' plans where walls are drawn thick (solid, grey, hatched, or as a two-line
// outline) and everything else (text, dimensions, furniture, door swings) is drawn with thin
// lines, and on hand sketches where each wall is a pen line or a pair of lines. Photos are evened
// out and straightened first. Only straight horizontal/vertical walls are found; slanted or
// curved walls are left for hand tracing.
//
// On drawn plans, a wall piece must be a clean bar (even thickness, filled), which keeps
// lettering, symbols and furniture out. A gap between two pieces of one wall line is read by what
// is drawn in it: a door swing (an arc from a jamb, the swept area clear) makes a door, glass lines
// running the whole gap make a window, and an empty gap is a doorway or, on plans that draw their
// doors, an open passage with no wall. Tested with scripts/plan-bench (synthetic plans with known
// answers) and real uploads.
// Runs in the browser, no server and no key. Everything is a first guess the user corrects.

import type { Drawing, Opening, PlanImage, RoomRect, Wall } from './types'
import { DEFAULTS } from './types'

export interface DetectResult {
  drawing: Drawing
  walls: number
  doors: number
  windows: number
  rooms: number
  /** The photo was turned by this much (radians) to straighten it; the drawing's image is the straight copy. */
  angle?: number
  /** Read as a pen sketch (lines, no wall thickness), not a drawn plan. */
  sketch?: boolean
}

type Mask = { w: number; h: number; d: Uint8Array }
type Seg = { o: 'h' | 'v'; c: number; a: number; b: number; t: number; joined?: number; thick?: boolean } // centre line, span a..b, thickness (all px)

const WORK = 2000 // px, long side of the working copy for drawn plans
const WORK_SKETCH = 1400 // pen sketches are read at the size their settings were tuned for
/** Developer aid: localStorage['detect-debug']=1 logs each step; ['detect-force']='drawn'|'sketch' picks the reader. */
const DBG = typeof localStorage !== 'undefined' && !!localStorage.getItem('detect-debug')

// ---------- image → mask ----------

export async function loadGray(img: PlanImage, work = WORK): Promise<{ g: Uint8Array; w: number; h: number; s: number }> {
  const el = new Image()
  el.src = img.src
  await el.decode()
  const s = Math.min(1, work / Math.max(img.w, img.h))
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
export function threshold(g: Uint8Array) {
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
export function flatten(g: Uint8Array, w: number, h: number) {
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
    const m = s.thick ? undefined : out.find((q) => !q.thick && q.o === s.o && Math.abs(q.c - s.c) <= tol && s.a <= q.b + 2 && q.a <= s.b + 2)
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

/** Gaps in pen-line walls (hand sketches): ink across the gap is a window, an empty gap a door. */
function sketchGaps(segs: Seg[], raw: Mask, mpp: number, outer: number, sketch: boolean) {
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

type Gap = { from: number; to: number; kind: 'door' | 'window' | 'empty' | 'line' | 'pass'; arc: boolean }

/**
 * What fills the gap between two pieces of one wall line:
 *  - a door swing (an arc from a jamb, often with the leaf drawn) → door,
 *  - glass: thin lines running the whole length of the gap inside the wall → window,
 *  - one line only → 'line' (a sill or a threshold; decided later),
 *  - nothing → 'empty' (a doorway or an open passage; decided later).
 * Text and furniture that happen to cross the gap don't run its whole length, so they don't count.
 */
function classifyGap(cur: Seg, next: Seg, ink: Mask, sketch: boolean, inner = false, strict: Mask = ink): Gap['kind'] | 'arc' {
  const o = cur.o
  const t = Math.max(cur.t, next.t)
  const c = (cur.c + next.c) / 2
  const g = next.a - cur.b
  const at = (along: number, across: number) => {
    const x = Math.round(o === 'h' ? along : across), y = Math.round(o === 'h' ? across : along)
    return x >= 0 && y >= 0 && x < ink.w && y < ink.h ? ink.d[y * ink.w + x] : 0
  }
  // the swept area is checked for real ink only: watermarks, tints and faint print don't block a door
  const atStrict = (along: number, across: number) => {
    const x = Math.round(o === 'h' ? along : across), y = Math.round(o === 'h' ? across : along)
    return x >= 0 && y >= 0 && x < strict.w && y < strict.h ? strict.d[y * strict.w + x] : 0
  }
  // 1) door swing: a quarter circle of radius = gap, hinged at either jamb, on either side
  const rad = Math.max(2, Math.round(g * 0.03))
  // Swing: ink on the circle at most angles, and the swept area inside it clear (a door
  // needs room to open, so furniture and text never sit there).
  const arcScore = (hinge: number, dir: number, side: number, r: number) => {
    const face = c + (side * t) / 2
    // hits per third of the quarter circle: a swing is spread evenly, a stray line is not
    const thirds = [0, 0, 0], per = [0, 0, 0]
    let hit = 0, n = 0
    for (let deg = 10; deg <= 80; deg += 2) {
      const th = (deg * Math.PI) / 180
      const ca = dir * Math.cos(th), sa = side * Math.sin(th)
      let on = 0
      for (let k = -rad; k <= rad && !on; k++) on = at(hinge + ca * (r + k), face + sa * (r + k))
      const third = Math.min(2, Math.floor((deg - 10) / 24))
      thirds[third] += on
      per[third]++
      hit += on
      n++
    }
    if (thirds.some((v, i) => v / per[i] < 0.2)) return 0
    if (hit / n < 0.3) return 0
    let filled = 0, m = 0
    for (let deg = 15; deg <= 75; deg += 5) {
      const th = (deg * Math.PI) / 180
      for (let f = 0.2; f <= 0.8; f += 0.05) {
        filled += atStrict(hinge + dir * Math.cos(th) * r * f, face + side * Math.sin(th) * r * f)
        m++
      }
    }
    return filled / m > 0.04 ? 0 : hit / n
  }
  // The leaf can be a little shorter than the gap (frames, returns), so try a few radii.
  // The hinge can sit a frame's width inside the jamb (the leaf drawn from the door frame).
  let arc = 0
  for (const side of [-1, 1])
    for (const k of [0, 0.5, 1, 2, 3])
      for (let r = g * 0.7; r <= g * 1.05; r += Math.max(1, rad)) {
        const off = k * t
        if (off > g * 0.3) continue
        arc = Math.max(arc, arcScore(cur.b + off, 1, side, r - off), arcScore(next.a - off, -1, side, r - off))
        // double door: two half-width leaves
        if (!k) arc = Math.max(arc, Math.min(arcScore(cur.b, 1, side, r / 2), arcScore(next.a, -1, side, r / 2)))
      }
  if (DBG) console.info('detect gap', o, Math.round(c), Math.round(cur.b), Math.round(next.a), 't', t, 'arc', arc.toFixed(2))
  // 2) lines along the wall across the whole gap
  const from = Math.ceil(cur.b) + 2, to = Math.floor(next.a) - 2
  if (to - from < 3) return 'empty'
  let lines = 0, inLine = false
  for (let k = Math.floor(c - t / 2) - 1; k <= Math.ceil(c + t / 2) + 1; k++) {
    let hit = 0
    for (let al = from; al <= to; al++) hit += at(al, k) | at(al, k - 1) ? 1 : 0
    const full = hit >= (to - from + 1) * 0.85
    if (full && !inLine) lines++
    inLine = full
  }
  if (DBG) console.info('detect gap lines', lines)
  // A swing beats lines across the gap: many plans draw the frame or the closed leaf there too.
  // Only glass of three or more lines on the facade outranks a swing.
  if (lines >= 3 && arc < 0.8) return 'window'
  // An opening marked with a tick across the wall at each jamb (scan apps draw doorless openings
  // this way): the tick sticks out past both faces of the wall. An open passage.
  if (!sketch && arc < 0.3) {
    const tick = (al0: number) => {
      for (let al = Math.round(al0) - 3; al <= Math.round(al0) + 3; al++) {
        let ok = true
        for (const side of [-1, 1]) {
          let run = 0
          for (let k = 1; k <= Math.ceil(t * 0.9); k++) run += atStrict(al, c + side * (t / 2 + k)) || atStrict(al + 1, c + side * (t / 2 + k)) ? 1 : 0
          if (run < Math.max(3, t * 0.35)) ok = false
        }
        if (ok) return true
      }
      return false
    }
    if (tick(cur.b) && tick(next.a)) return 'pass'
  }
  // glass in a facade wall with only a faint swing nearby (a basin, a toilet drawn at the wall)
  if (lines >= 2 && arc < 0.6 && !inner) return 'window'
  if (arc >= 0.3) return 'arc'
  if (lines >= 2) return 'window'
  if (lines === 1) return sketch ? 'window' : 'line'
  return 'empty'
}

function gaps(segs: Seg[], ink: Mask, mpp: number, outer: number, sketch: boolean, strict: Mask = ink) {
  // Collinear neighbours with a door- or window-sized gap become one wall with an opening.
  type Chain = { seg: Seg; outer: boolean; openings: Gap[] }
  const out: Chain[] = []
  const used = new Set<Seg>()
  const crosses = (cur: Seg, next: Seg) =>
    segs.some((q) => q.o !== cur.o && q.c > cur.b + 1 && q.c < next.a - 1 && q.a <= cur.c + cur.t && q.b >= cur.c - cur.t)
  // Left/top-most piece first, so each chain starts at its first piece.
  const sorted = [...segs].sort((p, q) => p.a - q.a)
  for (const s of sorted) {
    if (used.has(s)) continue
    used.add(s)
    const chain: Chain = { seg: { ...s }, outer: false, openings: [] }
    for (;;) {
      if (s.thick) break
      const cur = chain.seg
      const next = sorted
        .filter((q) => !used.has(q) && !q.thick && q.o === cur.o && Math.abs(q.c - cur.c) <= Math.max(cur.t, q.t) * 0.6 && q.b > cur.b && q.a >= cur.b - Math.max(cur.t, q.t))
        .sort((p, q) => p.a - q.a)[0]
      if (!next) break
      const gap = (next.a - cur.b) * mpp
      if (gap < 0.45) {
        // the same wall continuing (through a junction, or split by a smudge)
        used.add(next)
        cur.b = Math.max(cur.b, next.b)
        cur.t = Math.max(cur.t, next.t)
        cur.joined = (cur.joined ?? 0) + (next.joined ?? 0)
        continue
      }
      if (gap > 5 || crosses(cur, next)) break
      const kind0 = classifyGap(cur, next, ink, sketch, Math.max(cur.t, next.t) < outer * 0.75, strict)
      const kind = kind0 === 'arc' ? 'door' : kind0
      // Only glass spans more than a wide door.
      if (kind !== 'window' && gap > 2.8) break
      chain.openings.push({ from: cur.b, to: next.a, kind, arc: kind0 === 'arc' })
      used.add(next)
      cur.b = next.b
      cur.t = Math.max(cur.t, next.t)
      cur.joined = (cur.joined ?? 0) + (next.joined ?? 0) + 1
    }
    chain.outer = !s.thick && chain.seg.t >= outer * 0.75
    out.push(chain)
  }
  // A door right next to a corner: the wall stops at the door and the next "piece" is the
  // crossing wall itself. Look past each loose end for a crossing wall a door-width away.
  for (const ch of out) {
    const w0 = ch.seg
    for (const dir of [1, -1]) {
      const e = dir > 0 ? w0.b : w0.a
      let best: Seg | null = null
      for (const q of segs) {
        if (q.o === w0.o || w0.c < q.a - q.t || w0.c > q.b + q.t) continue
        const face = q.c - (dir * q.t) / 2
        const d = (face - e) * dir * mpp
        if (d < 0.45 || d > 1.9) continue
        if (!best || (q.c - e) * dir < (best.c - e) * dir) best = q
      }
      if (!best) continue
      const face = best.c - (dir * best.t) / 2
      // nothing else of this wall line in between
      if (segs.some((q) => q.o === w0.o && Math.abs(q.c - w0.c) <= w0.t && (dir > 0 ? q.a > e && q.a < face : q.b < e && q.b > face))) continue
      const lo = dir > 0 ? e : face, hi = dir > 0 ? face : e
      const k = classifyGap({ ...w0, b: lo }, { ...w0, a: hi }, ink, sketch, w0.t < outer * 0.75, strict)
      if (k !== 'arc' && k !== 'window') continue
      ch.openings.push({ from: lo, to: hi, kind: k === 'arc' ? 'door' : 'window', arc: k === 'arc' })
      if (dir > 0) w0.b = best.c
      else w0.a = best.c
    }
    ch.openings.sort((p, q) => p.from - q.from)
  }
  // A door that is the whole of a short wall (a WC, a closet): a wall stops at a free end, a
  // parallel wall runs a door-width away, and a swing is drawn between them. The wall the door
  // sits in has no ink of its own, so it is made here.
  if (!sketch) {
    // the solid pieces: each wall cut at its openings
    const all: Seg[] = []
    for (const c of out) {
      let a = c.seg.a
      for (const o of [...c.openings].sort((p, q) => p.from - q.from)) {
        all.push({ ...c.seg, a, b: o.from })
        a = o.to
      }
      all.push({ ...c.seg, a, b: c.seg.b })
    }
    const made: Chain[] = []
    for (const s of all) {
      if (s.thick) continue
      for (const end of ['a', 'b'] as const) {
        const e = s[end]
        // a free end: no crossing wall there
        if (all.some((q) => q.o !== s.o && Math.abs(q.c - e) <= q.t / 2 + s.t + 3 && s.c >= q.a - q.t - 3 && s.c <= q.b + q.t + 3)) continue
        for (const q of all) {
          if (q === s || q.o !== s.o || q.thick || e < q.a - 2 || e > q.b + 2) continue
          const lo = Math.min(s.c, q.c) + (s.c < q.c ? s.t : q.t) / 2, hi = Math.max(s.c, q.c) - (s.c < q.c ? q.t : s.t) / 2
          const d = (hi - lo) * mpp
          if (d < 0.55 || d > 1.15) continue
          const po = s.o === 'h' ? 'v' : 'h'
          // nothing already standing there
          if ([...all, ...made.map((c) => c.seg)].some((r) => r.o === po && Math.abs(r.c - e) < d / mpp / 2 && r.b > lo + 2 && r.a < hi - 2)) continue
          const t = Math.min(s.t, q.t)
          const k = classifyGap({ o: po, c: e, a: lo - 1, b: lo, t }, { o: po, c: e, a: hi, b: hi + 1, t }, ink, false, true, strict)
          if (k !== 'arc') continue
          made.push({ seg: { o: po, c: e, a: Math.min(s.c, q.c), b: Math.max(s.c, q.c), t, joined: 2 }, outer: false, openings: [{ from: lo, to: hi, kind: 'door', arc: true }] })
          break
        }
      }
    }
    out.push(...made)
  }
  // Settle the gaps that had no clear sign. When this plan draws its doors with a swing,
  // an empty gap inside the flat is an open passage, not a door; on the facade it is a
  // sliding door (balcony) or, with one line, a window.
  const swings = out.reduce((n, ch) => n + ch.openings.filter((o) => o.arc).length, 0)
  const result: { seg: Seg; openings: { from: number; to: number; kind: 'door' | 'window' }[] }[] = []
  for (const ch of out) {
    let piece: Seg = { ...ch.seg, b: ch.seg.a }
    let openings: { from: number; to: number; kind: 'door' | 'window' }[] = []
    const end = ch.seg.b
    for (const o of ch.openings) {
      const len = (o.to - o.from) * mpp
      let kind: 'door' | 'window' | null
      if (o.kind === 'door' || o.kind === 'window') kind = o.kind
      else if (o.kind === 'pass') kind = null
      else if (o.kind === 'line') kind = ch.outer ? 'window' : 'door'
      else kind = ch.outer ? 'door' : swings >= 2 || len > 1.3 ? null : 'door'
      if (kind) {
        openings.push({ from: o.from, to: o.to, kind })
        continue
      }
      // open passage: end the wall here, start a new one after the gap
      result.push({ seg: { ...piece, b: o.from }, openings })
      piece = { ...ch.seg, a: o.to, b: o.to }
      openings = []
    }
    result.push({ seg: { ...piece, b: end }, openings })
  }
  return result
}

// ---------- free space → rooms ----------

/** Close every door-, window- and passage-sized gap between pieces of one wall line. */
function bridges(segs: Seg[], mpp: number, toCrossing = false): Seg[] {
  const out: Seg[] = []
  for (const s of segs) {
    const next = segs
      .filter((q) => q !== s && q.o === s.o && Math.abs(q.c - s.c) <= Math.max(s.t, q.t) * 0.6 && q.a >= s.b)
      .sort((p, q) => p.a - q.a)[0]
    if (next && (next.a - s.b) * mpp <= 2.6) out.push({ o: s.o, c: (s.c + next.c) / 2, a: s.b, b: next.a, t: Math.min(s.t, next.t) })
  }
  // A wall that stops short of the wall it runs toward (a door by a corner, a missed stub):
  // close that stretch too, so the room on each side stays a room.
  for (const s of toCrossing ? segs : []) {
    for (const dir of [1, -1]) {
      const e = dir > 0 ? s.b : s.a
      let best: number | null = null
      for (const q of segs) {
        if (q.o === s.o || s.c < q.a - q.t || s.c > q.b + q.t) continue
        const d = (q.c - e) * dir
        if (d < -q.t || d * mpp > 2.6) continue
        if (best === null || d < (best - e) * dir) best = q.c
      }
      if (best === null || Math.abs(best - e) < 2) continue
      // not when this wall line already continues in between
      if (segs.some((q) => q !== s && q.o === s.o && Math.abs(q.c - s.c) <= Math.max(s.t, q.t) * 0.6 && (dir > 0 ? q.a >= e && q.a < best! : q.b <= e && q.b > best!))) continue
      out.push({ o: s.o, c: s.c, a: Math.min(e, best), b: Math.max(e, best), t: s.t })
    }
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
    if (edge || area < 1.2 || area > 160) continue
    if (fill > 0.8) {
      rooms.push({ x0, y0, x1, y1 })
      continue
    }
    // Not a rectangle (an L, a hall with arms, open-plan spaces running into each other): cut it
    // into its biggest rectangles, largest first, so each part is a room of its own.
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1
    const free = new Uint8Array(bw * bh)
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) free[y * bw + x] = label[(y + y0) * w + x + x0] === id - 1 ? 1 : 0
    const minSide = 0.7 / mpp
    for (let round = 0; round < 8; round++) {
      // largest rectangle of free cells (row histogram + stack)
      const hgt = new Int32Array(bw)
      let best = { a: 0, x0: 0, y0: 0, x1: 0, y1: 0 }
      for (let y = 0; y < bh; y++) {
        for (let x = 0; x < bw; x++) hgt[x] = free[y * bw + x] ? hgt[x] + 1 : 0
        const st: number[] = []
        for (let x = 0; x <= bw; x++) {
          const cur = x < bw ? hgt[x] : 0
          while (st.length && hgt[st[st.length - 1]] >= cur) {
            const hh = hgt[st.pop()!]
            const left = st.length ? st[st.length - 1] + 1 : 0
            const a = hh * (x - left)
            // a room, not a sliver: both sides must be walkable
            if (a > best.a && hh >= minSide && x - left >= minSide) best = { a, x0: left, x1: x - 1, y0: y - hh + 1, y1: y }
          }
          st.push(x)
        }
      }
      if (best.a * mpp * mpp < 1.2) break
      rooms.push({ x0: best.x0 + x0, y0: best.y0 + y0, x1: best.x1 + x0, y1: best.y1 + y0 })
      for (let y = best.y0; y <= best.y1; y++) free.fill(0, y * bw + best.x0, y * bw + best.x1 + 1)
    }
  }
  return rooms
}

// ---------- put it together ----------

/** A tilted photo: the image itself straightened (and the angle), so text and walls are read off the same copy. */
export async function straightenPlan(base: Drawing): Promise<{ base: Drawing; angle: number }> {
  if (!base.image) throw new Error('There is no background plan to read.')
  const small = await loadPage(base.image, WORK_SKETCH)
  const a = skewAngle(small.raw)
  return a ? { base: { ...base, image: await straighten(base.image, a) }, angle: a } : { base, angle: 0 }
}

export type DetectOpts = {
  /** boxes of lettering (image px) to wipe before looking for walls */
  erase?: { x0: number; y0: number; x1: number; y1: number }[]
  /** the image is already straight: don't look for a tilt */
  straight?: boolean
}

export async function detectPlan(base: Drawing, opts: DetectOpts = {}): Promise<DetectResult> {
  if (!base.image) throw new Error('There is no background plan to read.')
  ERASE = opts.erase ?? []
  try {
    let small = await loadPage(base.image, WORK_SKETCH)
    // A tilted photo: straighten the image itself, then read the straight copy.
    const a = opts.straight ? 0 : skewAngle(small.raw)
    if (a) {
      base = { ...base, image: await straighten(base.image, a) }
      small = await loadPage(base.image!, WORK_SKETCH)
    }
    const r = await readPage(base, small)
    return a ? { ...r, angle: a } : r
  } finally {
    ERASE = []
  }
}
let ERASE: NonNullable<DetectOpts['erase']> = []

async function readPage(base: Drawing, small: Page): Promise<DetectResult> {
  // Drawn plans are read at a larger size, so thin glass lines and door swings survive.
  const page = Math.max(base.image!.w, base.image!.h) * small.s < WORK_SKETCH - 1 ? small : await loadPage(base.image!)
  const attempt = (read: () => DetectResult | null) => {
    try {
      return read()
    } catch {
      return null
    }
  }
  const force = typeof localStorage !== 'undefined' ? localStorage.getItem('detect-force') : null
  if (force === 'drawn') return readDrawn(page, base)
  if (force === 'sketch') return readSketch(small, base)!
  const drawn = attempt(() => readDrawn(page, base))
  // A plan without thick walls (a pen sketch) finds few walls and rooms the first way.
  if (drawn && drawn.rooms >= 2 && drawn.walls >= 5) return drawn
  const sketch = attempt(() => readSketch(small, base))
  if (!sketch || !drawn) {
    if (sketch || drawn) return (sketch ?? drawn)!
    throw new Error('No walls found in the image. You can draw them by hand over the plan.')
  }
  return sketch.rooms > drawn.rooms || (sketch.rooms === drawn.rooms && drawn.walls < 4 && sketch.walls > drawn.walls) ? sketch : drawn
}

type Page = { g: Uint8Array; w: number; h: number; s: number; t: number; raw: Mask; line: number }

async function loadPage(img: PlanImage, work = WORK): Promise<Page> {
  const { g, w, h, s } = await loadGray(img, work)
  flatten(g, w, h)
  // lettering found by the text reader is wiped: bold names and numbers otherwise pass for wall pieces
  for (const b of ERASE) {
    if (b.y1 - b.y0 > 0.06 * Math.max(img.w, img.h)) continue
    for (let y = Math.max(0, Math.floor(b.y0 * s) - 1); y <= Math.min(h - 1, Math.ceil(b.y1 * s) + 1); y++)
      for (let x = Math.max(0, Math.floor(b.x0 * s) - 1); x <= Math.min(w - 1, Math.ceil(b.x1 * s) + 1); x++) g[y * w + x] = 255
  }
  const t = threshold(g)
  const raw: Mask = { w, h, d: Uint8Array.from(g, (v) => (v < t ? 1 : 0)) }
  return { g, w, h, s, t, raw, line: strokeWidth(raw) }
}

/** Architect's plan: walls are the thick ink. */
function readDrawn({ g, w, h, s, t, raw, line }: Page, base: Drawing): DetectResult {
  // A looser threshold keeps anti-aliased hatch lines and grey wall fill whole.
  const ink: Mask = { w, h, d: Uint8Array.from(g, (v) => (v < Math.max(t, 200) ? 1 : 0)) }
  const thinK = Math.max(4, line * 2 + 1)
  // Solid and grey walls survive wiping out the thin strokes as they are; their usual thickness
  // says how big a closed cell can be and still be the inside of a hatched wall. Without solid
  // walls the plan is hatched or outlined, and the cell size falls back to a size guess.
  const plain = open(close(ink, 3), thinK)
  const t0 = wallThickness(plain, thinK)
  const maxCell = t0 ? Math.round(t0 * 1.1) : Math.round(Math.max(w, h) / 70)
  const solid = fillCells(close(ink, 3), maxCell)
  const walls = open(solid, thinK)

  if (localStorage.getItem('detect-debug')) {
    debugMasks({ raw, solid, walls })
    console.info('detect', JSON.stringify({ w, h, s, t, line, t0, maxCell }))
  }

  const T = wallThickness(walls, thinK) || t0 || thinK * 2
  let segs = wallRects(walls, T, thinK)
  // Walls drawn as an outline only (two thin lines, nothing between): fill them in and read again.
  if (outlineWalls(raw, walls, segs, T, line)) segs = wallRects(walls, T, thinK)
  // Furniture drawn in pale lines can close into wall-thick bars in the loose mask: a wall has dark ink.
  const dark = (q: Seg) => {
    let n = 0, on = 0
    for (let al = Math.round(q.a); al < q.b; al += 2)
      for (let ac = Math.round(q.c - q.t / 2); ac <= Math.round(q.c + q.t / 2); ac++) {
        const i = q.o === 'h' ? ac * w + al : al * w + ac
        if (i < 0 || i >= raw.d.length) continue
        n++
        on += raw.d[i]
      }
    return n ? on / n : 0
  }
  segs = segs.filter((q) => dark(q) >= 0.1)
  if (DBG) console.info('detect rects', T, JSON.stringify(segs.map((q) => [q.o, Math.round(q.c), q.a, q.b, q.t])))
  segs = mergeSame(segs, Math.max(2, T * 0.35))
  if (DBG) console.info('detect merged', JSON.stringify(segs.map((q) => [q.o, Math.round(q.c), q.a, q.b, q.t])))
  if (!segs.length) return finish([], raw, s, 1, 1, base)

  // Scale guess: the thick outer walls of an Israeli apartment are about 25 cm.
  const outer = outerThickness(segs)
  const workMpp = base.calibrated ? base.metersPerPx / s : 0.25 / Math.max(2, outer)
  // Lines thinner than the wall ink (glass, door swings, thresholds) are read from a looser mask.
  const lines: Mask = { w, h, d: Uint8Array.from(g, (v) => (v < 232 ? 1 : 0)) }
  return finish(segs, lines, s, workMpp, outer, base, false, raw)
}

/**
 * Block walls are often drawn as two thin parallel lines with white between. Find such pairs
 * (wall-thick apart, long, empty between) and paint them into the wall mask. A pair that sits
 * between two pieces of a solid wall of its own line is glass in a window, so it is left alone.
 * Returns whether anything was added.
 */
function outlineWalls(raw: Mask, walls: Mask, segs: Seg[], T: number, line: number): boolean {
  const { w, h } = raw
  // thin ink only: what is not already wall
  const near = morph(walls, 5, false)
  const thin: Mask = { w, h, d: Uint8Array.from(raw.d, (v, i) => (v && !near.d[i] ? 1 : 0)) }
  const minLen = Math.max(T * 3.5, 30)
  const dMin = Math.max(4, T * 0.3), dMax = T * 1.25
  let lines: Seg[] = []
  for (const o of ['h', 'v'] as const) lines.push(...bands(smearAcross(thin, o, 1), o, minLen, line + 4))
  lines = mergeSame(lines, 2)
  const at = (o: 'h' | 'v', al: number, ac: number) => (o === 'h' ? raw.d[ac * w + al] : raw.d[al * w + ac])
  let added = false
  const used = new Set<Seg>()
  for (const s of lines) {
    if (used.has(s)) continue
    for (const q of lines) {
      if (q === s || used.has(q) || q.o !== s.o || q.c <= s.c) continue
      const dc = q.c - s.c
      if (dc < dMin || dc > dMax) continue
      const a = Math.max(s.a, q.a), b = Math.min(s.b, q.b)
      if (b - a < Math.max(minLen, 0.8 * Math.min(s.b - s.a, q.b - q.a))) continue
      // white between the lines
      let ink = 0, n = 0
      for (let al = a; al < b; al += 2)
        for (let ac = Math.ceil(s.c + s.t / 2 + 1); ac <= Math.floor(q.c - q.t / 2 - 1); ac++) {
          ink += at(s.o, al, ac)
          n++
        }
      if (!n || ink / n > 0.08) continue
      // a third line close by on either side: a repeated pattern (stair treads, a grid), not a wall
      if (lines.some((r) => r !== s && r !== q && r.o === s.o && Math.min(r.b, b) - Math.max(r.a, a) > (b - a) * 0.5 && ((r.c < s.c && s.c - r.c < dMax * 1.5) || (r.c > q.c && r.c - q.c < dMax * 1.5)))) continue
      // glass between two wall pieces of the same line
      const c = (s.c + q.c) / 2
      const touch = (e: number) => segs.some((g) => g.o === s.o && Math.abs(g.c - c) < g.t / 2 && (Math.abs(g.b - e) < T * 0.6 || Math.abs(g.a - e) < T * 0.6))
      if (touch(a) || touch(b)) continue
      // and it must meet the walls already found at one end at least (furniture and
      // dimension lines float free)
      const meets = (e: number) =>
        segs.some((g) => g.o !== s.o && c >= g.a - T && c <= g.b + T && Math.abs(g.c - e) < g.t / 2 + T * 0.8)
      if (!meets(a) && !meets(b)) continue
      used.add(s).add(q)
      segs.push({ o: s.o, c, a, b, t: q.c - s.c + s.t })
      for (let al = a; al < b; al++)
        for (let ac = Math.round(s.c - s.t / 2); ac <= Math.round(q.c + q.t / 2); ac++) {
          const i = s.o === 'h' ? ac * w + al : al * w + ac
          if (i >= 0 && i < walls.d.length) walls.d[i] = 1
        }
      added = true
      break
    }
  }
  return added
}

/** Length of the run through every pixel, along rows (h) or columns (v). */
function runLengths(m: Mask, o: 'h' | 'v'): Uint16Array {
  const { w, h, d } = m
  const out = new Uint16Array(w * h)
  const W = o === 'h' ? w : h, H = o === 'h' ? h : w
  for (let y = 0; y < H; y++) {
    let x = 0
    while (x < W) {
      const i = o === 'h' ? y * w + x : x * w + y
      if (!d[i]) {
        x++
        continue
      }
      let e = x
      while (e < W && d[o === 'h' ? y * w + e : e * w + y]) e++
      const n = Math.min(65535, e - x)
      for (let k = x; k < e; k++) out[o === 'h' ? y * w + k : k * w + y] = n
      x = e
    }
  }
  return out
}

/**
 * The usual wall thickness in a mask: the short side of ink that is long one way and short the
 * other, weighted by area. 0 when there is too little of it to tell.
 */
function wallThickness(m: Mask, minT: number): number {
  const hr = runLengths(m, 'h'), vr = runLengths(m, 'v')
  const hist = new Float64Array(200)
  let n = 0
  for (let i = 0; i < m.d.length; i++) {
    if (!m.d[i]) continue
    const a = Math.min(hr[i], vr[i]), b = Math.max(hr[i], vr[i])
    if (a < minT || a >= 200 || b < a * 4) continue
    hist[a]++
    n++
  }
  if (n < 200) return 0
  // smooth a little, take the peak
  let best = 0, bestV = 0
  for (let i = 1; i < 199; i++) {
    const v = hist[i - 1] + 2 * hist[i] + hist[i + 1]
    if (v > bestV) (bestV = v), (best = i)
  }
  return best
}

/**
 * Straight wall pieces: ink that runs long one way and is wall-thick the other. Each piece must
 * be a clean bar (even thickness, filled), which leaves out lettering, symbols and furniture
 * that survived as blobs.
 */
function wallRects(m: Mask, T: number, minT: number): Seg[] {
  const { w, h } = m
  const hr = runLengths(m, 'h'), vr = runLengths(m, 'v')
  const maxT = Math.max(T * 1.7, T + 6)
  const minLen = Math.max(T * 2.5, 10)
  const out: Seg[] = []
  const thinnest = Math.max(minT, T * 0.35)
  for (const o of ['h', 'v'] as const) {
    const along = o === 'h' ? hr : vr, across = o === 'h' ? vr : hr
    const mk = new Uint8Array(w * h)
    for (let i = 0; i < mk.length; i++) if (m.d[i] && along[i] >= minLen && across[i] <= maxT && across[i] >= thinnest) mk[i] = 1
    // connected pieces of the bar mask
    const seen = new Uint8Array(w * h)
    const stack: number[] = []
    for (let st = 0; st < mk.length; st++) {
      if (!mk[st] || seen[st]) continue
      const px: number[] = []
      stack.push(st)
      seen[st] = 1
      while (stack.length) {
        const i = stack.pop()!
        px.push(i)
        const x = i % w
        if (x > 0 && mk[i - 1] && !seen[i - 1]) (seen[i - 1] = 1), stack.push(i - 1)
        if (x < w - 1 && mk[i + 1] && !seen[i + 1]) (seen[i + 1] = 1), stack.push(i + 1)
        if (i >= w && mk[i - w] && !seen[i - w]) (seen[i - w] = 1), stack.push(i - w)
        if (i + w < mk.length && mk[i + w] && !seen[i + w]) (seen[i + w] = 1), stack.push(i + w)
      }
      out.push(...barsOf(px, w, o, T))
    }
  }
  // Short stubs are kept only where they meet a long wall: the leg of a corner, a jamb.
  const long = out.filter((q) => q.b - q.a >= minLen)
  // Solid blocks much thicker than the walls (a structural wall, a shaft, a chimney breast): kept
  // as one thick wall when they are a clean rectangle that meets the walls.
  {
    const mk = new Uint8Array(w * h)
    for (let i = 0; i < mk.length; i++) if (m.d[i] && Math.min(hr[i], vr[i]) > maxT && Math.min(hr[i], vr[i]) <= T * 6 && Math.max(hr[i], vr[i]) >= Math.min(hr[i], vr[i]) * 1.5) mk[i] = 1
    const seen = new Uint8Array(w * h)
    const stack: number[] = []
    for (let st = 0; st < mk.length; st++) {
      if (!mk[st] || seen[st]) continue
      let x0 = w, x1 = 0, y0 = h, y1 = 0, n = 0
      stack.push(st)
      seen[st] = 1
      while (stack.length) {
        const i = stack.pop()!
        const x = i % w, y = (i / w) | 0
        n++
        if (x < x0) x0 = x
        if (x > x1) x1 = x
        if (y < y0) y0 = y
        if (y > y1) y1 = y
        if (x > 0 && mk[i - 1] && !seen[i - 1]) (seen[i - 1] = 1), stack.push(i - 1)
        if (x < w - 1 && mk[i + 1] && !seen[i + 1]) (seen[i + 1] = 1), stack.push(i + 1)
        if (i >= w && mk[i - w] && !seen[i - w]) (seen[i - w] = 1), stack.push(i - w)
        if (i + w < mk.length && mk[i + w] && !seen[i + w]) (seen[i + w] = 1), stack.push(i + w)
      }
      const bw = x1 - x0 + 1, bh = y1 - y0 + 1
      if (n < bw * bh * 0.92 || Math.max(bw, bh) < Math.min(bw, bh) * 1.5 || Math.max(bw, bh) < minLen) continue
      const s: Seg = bw >= bh ? { o: 'h', c: (y0 + y1) / 2, a: x0, b: x1 + 1, t: bh } : { o: 'v', c: (x0 + x1) / 2, a: y0, b: y1 + 1, t: bw }
      // it must meet a wall: at an end, or along its side
      const pad = T
      if (long.some((q) => {
        const r = q.o === 'h' ? { x0: q.a, x1: q.b, y0: q.c - q.t / 2, y1: q.c + q.t / 2 } : { x0: q.c - q.t / 2, x1: q.c + q.t / 2, y0: q.a, y1: q.b }
        return r.x0 <= x1 + pad && r.x1 >= x0 - pad && r.y0 <= y1 + pad && r.y1 >= y0 - pad
      })) out.push({ ...s, thick: true })
    }
  }
  const rect = (q: Seg) => (q.o === 'h' ? { x0: q.a, x1: q.b, y0: q.c - q.t / 2, y1: q.c + q.t / 2 } : { x0: q.c - q.t / 2, x1: q.c + q.t / 2, y0: q.a, y1: q.b })
  const touches = (s: Seg) =>
    long.some((q) => {
      if (q.o === s.o) return false
      const r = rect(q), pad = s.t * 0.75 + 3
      return [s.a, s.b].some((e) => {
        const x = s.o === 'h' ? e : s.c, y = s.o === 'h' ? s.c : e
        return x >= r.x0 - pad && x <= r.x1 + pad && y >= r.y0 - pad && y <= r.y1 + pad
      })
    })
  return out.filter((q) => q.b - q.a >= minLen || touches(q))
}

/** One connected bar region → wall pieces, split where its thickness jumps. */
function barsOf(px: number[], w: number, o: 'h' | 'v', minLen: number): Seg[] {
  let a = Infinity, b = -Infinity
  for (const i of px) {
    const al = o === 'h' ? i % w : (i / w) | 0
    if (al < a) a = al
    if (al > b) b = al
  }
  const L = b - a + 1
  if (L < minLen) return []
  const lo = new Float64Array(L).fill(Infinity), hi = new Float64Array(L).fill(-Infinity), cnt = new Uint32Array(L)
  for (const i of px) {
    const al = (o === 'h' ? i % w : (i / w) | 0) - a
    const ac = o === 'h' ? (i / w) | 0 : i % w
    cnt[al]++
    if (ac < lo[al]) lo[al] = ac
    if (ac > hi[al]) hi[al] = ac
  }
  // split into stretches of steady thickness and centre
  const segs: Seg[] = []
  let s0 = 0
  const flush = (e: number) => {
    const n = e - s0
    const why = (r: string) => DBG && console.info('detect reject', o, a + s0, a + e, Math.round(lo[s0]), r)
    if (n < minLen) return why('short')
    const ts: number[] = [], cs: number[] = []
    let full = 0
    for (let k = s0; k < e; k++) {
      if (!cnt[k]) continue
      ts.push(hi[k] - lo[k] + 1)
      cs.push((hi[k] + lo[k]) / 2)
      if (cnt[k] >= hi[k] - lo[k] + 1 - 1) full++
    }
    if (ts.length < n * 0.85 || full < ts.length * 0.8) return why(`fill ${ts.length}/${n} full ${full}`)
    ts.sort((p, q) => p - q)
    cs.sort((p, q) => p - q)
    const t = ts[ts.length >> 1]
    // a lettering blob has ragged edges: the thickness wanders a lot along it
    let ragged = 0
    for (let k = s0; k < e; k++) if (cnt[k] && Math.abs(hi[k] - lo[k] + 1 - t) > Math.max(2, t * 0.25)) ragged++
    if (n < t) return why(`ragged ${ragged} t ${t}`)
    if (ragged > ts.length * 0.2) {
      // A long wall with things drawn against one face (cabinets, a counter): that face is
      // ragged, the other runs dead straight. Lettering is ragged on both.
      const edge = (v: Float64Array) => {
        const vs: number[] = []
        for (let k = s0; k < e; k++) if (cnt[k]) vs.push(v[k])
        vs.sort((p, q) => p - q)
        const m = vs[vs.length >> 1]
        return { m, straight: vs.filter((x) => Math.abs(x - m) <= 1).length >= vs.length * 0.9 }
      }
      const L0 = edge(lo), H0 = edge(hi)
      if (n < t * 8 || ragged > ts.length * 0.5 || L0.straight === H0.straight) return why(`ragged ${ragged} t ${t}`)
      segs.push({ o, c: L0.straight ? L0.m + (t - 1) / 2 : H0.m - (t - 1) / 2, a: a + s0, b: a + e, t })
      return
    }
    segs.push({ o, c: cs[cs.length >> 1], a: a + s0, b: a + e, t })
  }
  for (let k = 1; k <= L; k++) {
    if (k === L) {
      flush(k)
      break
    }
    const jump = !cnt[k] || !cnt[k - 1] || Math.abs(lo[k] - lo[k - 1]) > 2 || Math.abs(hi[k] - hi[k - 1]) > 2
    if (jump) {
      // look ahead: a one-pixel wobble is not a step
      const k2 = Math.min(L - 1, k + 2)
      const steady = cnt[k2] && cnt[k - 1] && Math.abs(lo[k2] - lo[k - 1]) <= 2 && Math.abs(hi[k2] - hi[k - 1]) <= 2
      if (!steady) {
        flush(k)
        s0 = k
      }
    }
  }
  return segs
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
  const byLen = segs.filter((q) => !q.thick).sort((p, q) => p.t - q.t)
  if (!byLen.length) return segs[0]?.t ?? 1
  const total = byLen.reduce((n, q) => n + (q.b - q.a), 0)
  let acc = 0
  for (const q of byLen) {
    acc += q.b - q.a
    if (acc >= total * 0.8) return q.t
  }
  return byLen[byLen.length - 1].t
}

function finish(segs: Seg[], raw: Mask, s: number, workMpp: number, outer: number, base: Drawing, sketch = false, strict: Mask = raw): DetectResult {
  const { w, h } = raw
  joinEnds(segs)
  const chains = sketch ? sketchGaps(segs, raw, workMpp, outer, true) : gaps(segs, raw, workMpp, outer, false, strict)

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
    if (!q.thick && len * workMpp < (q.joined ? 0.3 : 2)) continue
    outWalls.push({ id: wallId, a, b, thickness: Math.round(Math.min(q.thick ? 1.5 : 0.45, Math.max(0.08, q.t * workMpp)) * 100) / 100, height: DEFAULTS.wallHeight })
    for (const o of openings) {
      const d = o.kind === 'door' ? DEFAULTS.door : DEFAULTS.window
      outOpenings.push({ id: id(), wallId, t: ((o.from + o.to) / 2 - q.a) / len, kind: o.kind, width: Math.round((o.to - o.from) * workMpp * 100) / 100, height: d.height, sill: d.sill })
    }
  }
  if (!outWalls.length) throw new Error('No walls found in the image. You can draw them by hand over the plan.')

  const lines = chains.map((c) => c.seg)
  const found = findRooms(w, h, [...lines, ...bridges(lines, workMpp, !sketch)], workMpp).sort((p, q) => (q.x1 - q.x0) * (q.y1 - q.y0) - (p.x1 - p.x0) * (p.y1 - p.y0))
  const rooms: RoomRect[] = found.map((r, i) => ({
    id: id(),
    name: `Room ${i + 1}`,
    a: { x: toImg(r.x0), y: toImg(r.y0) },
    b: { x: toImg(r.x1 + 1), y: toImg(r.y1 + 1) },
    floor: 'porcelain',
  }))

  return {
    sketch,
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
