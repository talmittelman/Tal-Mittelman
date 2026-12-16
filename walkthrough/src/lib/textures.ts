// Procedural PBR materials drawn on canvases at startup: colour, relief (normal map) and gloss
// (roughness map) for every finish. No image files to download and no licences to track; each
// finish is one function to tweak. One texture tile covers TILE_M meters of surface.
import { CanvasTexture, LinearSRGBColorSpace, RepeatWrapping, SRGBColorSpace, type Texture } from 'three'
import type { FloorFinish } from '../data/plan'
import { isTouch } from '../store/useTour'

export type Surface = FloorFinish | 'stone' | 'plaster' | 'concrete' | 'screed' | 'fabric' | 'wood' | 'leather'

/** Meters of surface covered by one texture tile. */
export const TILE_M: Record<Surface, number> = {
  oak: 2.4,
  porcelain: 1.2,
  stone: 1.6,
  tile: 0.9,
  deck: 1.8,
  plaster: 2.0,
  concrete: 2.5,
  screed: 2.5,
  fabric: 0.25,
  wood: 1.0,
  leather: 0.6,
}

export interface PBR {
  map: Texture
  normalMap: Texture
  roughnessMap: Texture
  /** Relief strength the material should use. */
  normalScale: number
}

// ---------- noise ----------

function rng(seed: number) {
  let s = seed % 2147483647
  if (s <= 0) s += 2147483646
  return () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
}

/** Tileable value noise with an integer period, so textures repeat without seams. */
function makeNoise(seed: number, period: number) {
  const rand = rng(seed)
  const lat = new Float32Array(period * period)
  for (let i = 0; i < lat.length; i++) lat[i] = rand()
  return (x: number, y: number) => {
    const xi = Math.floor(x)
    const yi = Math.floor(y)
    const fx = x - xi
    const fy = y - yi
    const sx = fx * fx * (3 - 2 * fx)
    const sy = fy * fy * (3 - 2 * fy)
    const x0 = ((xi % period) + period) % period
    const y0 = ((yi % period) + period) % period
    const x1 = (x0 + 1) % period
    const y1 = (y0 + 1) % period
    const a = lat[y0 * period + x0]
    const b = lat[y0 * period + x1]
    const c = lat[y1 * period + x0]
    const d = lat[y1 * period + x1]
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy
  }
}

/** Fractal noise in 0..1; u,v in 0..1 tile space, `base` cells across the tile at the first octave. */
export function makeFbm(seed: number, base: number, octaves: number) {
  const layers = Array.from({ length: octaves }, (_, i) => makeNoise(seed + i * 101, base << i))
  return (u: number, v: number) => {
    let sum = 0
    let amp = 0.5
    let norm = 0
    for (let i = 0; i < octaves; i++) {
      const f = base << i
      sum += layers[i](u * f, v * f) * amp
      norm += amp
      amp *= 0.5
    }
    return sum / norm
  }
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
const mix = (a: number, b: number, t: number) => a + (b - a) * t

// ---------- surfaces ----------

interface Layers {
  S: number
  rgb: Float32Array // 0..1 linear-ish sRGB values
  height: Float32Array // 0..1
  rough: Float32Array // 0..1
}

function layers(S: number): Layers {
  return { S, rgb: new Float32Array(S * S * 3), height: new Float32Array(S * S), rough: new Float32Array(S * S) }
}

type Tone = [number, number, number]
const rgb = (hex: string): Tone => [parseInt(hex.slice(1, 3), 16) / 255, parseInt(hex.slice(3, 5), 16) / 255, parseInt(hex.slice(5, 7), 16) / 255]

/** Boards laid in rows along u: oak floor, decking and furniture timber share this. */
function boards(L: Layers, o: { seed: number; rows: number; minLen: number; maxLen: number; light: Tone; dark: Tone; gap: number; gapDepth: number; bevel: number; rough: [number, number]; ringFreq: number }) {
  const { S, rgb: C, height: H, rough: R } = L
  const rand = rng(o.seed)
  const grain = makeFbm(o.seed + 7, 4, 5)
  const fine = makeFbm(o.seed + 13, 32, 3)
  const rowH = 1 / o.rows
  // Each row: a list of board start positions (wrapping) with its own tone and grain offset.
  const rows = Array.from({ length: o.rows }, () => {
    const starts: { at: number; tone: number; off: number; knot: [number, number] | null }[] = []
    let at = rand()
    const first = at
    while (at < first + 1 - o.minLen * 0.5) {
      starts.push({ at, tone: rand(), off: rand() * 50, knot: rand() < 0.35 ? [rand(), rand()] : null })
      at += o.minLen + rand() * (o.maxLen - o.minLen)
    }
    return { starts, first }
  })
  for (let y = 0; y < S; y++) {
    const v = (y + 0.5) / S
    const r = Math.min(o.rows - 1, Math.floor(v / rowH))
    const vy = (v - r * rowH) / rowH // 0..1 across the board
    const row = rows[r]
    for (let x = 0; x < S; x++) {
      const u = (x + 0.5) / S
      // Which board along the row (positions wrap around the tile).
      let uu = u
      if (uu < row.first) uu += 1
      let bi = row.starts.length - 1
      for (let k = 0; k < row.starts.length; k++) if (row.starts[k].at > uu) { bi = k - 1; break }
      if (bi < 0) bi = row.starts.length - 1
      const b = row.starts[bi]
      const next = bi + 1 < row.starts.length ? row.starts[bi + 1].at : row.first + 1
      const du = Math.min(uu - b.at, next - uu) // distance to the board's end joint
      const dv = Math.min(vy, 1 - vy) * rowH // distance to the long seam
      // Grain: long streaks along the board plus growth rings bent by noise.
      const g = grain(u * 0.25 + b.off, v * 3 + b.off * 0.1)
      const lu = u * 1 + b.off
      let ring = Math.sin((vy * 2.2 + g * 2.4 + Math.sin(lu * 6.283) * 0.35) * o.ringFreq) * 0.5 + 0.5
      ring = Math.pow(ring, 3)
      const f = fine(u * 1.0 + b.off, v * 8)
      let t = clamp01(0.35 + (b.tone - 0.5) * 0.55 + (g - 0.5) * 0.9 + ring * 0.35 + (f - 0.5) * 0.35)
      if (b.knot) {
        const kx = (uu - b.at - (next - b.at) * b.knot[0]) * S
        const ky = (vy - 0.2 - 0.6 * b.knot[1]) * rowH * S
        const kd = Math.hypot(kx * 0.6, ky)
        if (kd < 14) t = Math.max(t, 1 - kd / 14) * 0.9 + t * 0.1
      }
      const i = y * S + x
      C[i * 3] = mix(o.light[0], o.dark[0], t)
      C[i * 3 + 1] = mix(o.light[1], o.dark[1], t)
      C[i * 3 + 2] = mix(o.light[2], o.dark[2], t)
      // Relief: micro bevel on every edge and a dark gap between boards.
      const edge = Math.min(du * 1.0, dv * 1.0)
      let h = 0.75 + (f - 0.5) * 0.06 - ring * 0.04
      if (edge < o.bevel) h -= (1 - edge / o.bevel) * 0.35
      if (dv < o.gap || du < o.gap * 0.6) {
        h = 0.2
        C[i * 3] *= o.gapDepth
        C[i * 3 + 1] *= o.gapDepth
        C[i * 3 + 2] *= o.gapDepth
      }
      H[i] = h
      R[i] = mix(o.rough[0], o.rough[1], clamp01(t * 0.6 + (f - 0.5) * 0.8)) + (edge < o.bevel ? 0.1 : 0)
    }
  }
}

/** Square tiles with grout lines; stone-like cloudiness and faint veins for porcelain. */
function tiles(L: Layers, o: { seed: number; n: number; base: Tone; vein: Tone; veins: number; cloud: number; grout: Tone; groutW: number; rough: number; bevel: number }) {
  const { S, rgb: C, height: H, rough: R } = L
  const cloud = makeFbm(o.seed, 3, 6)
  const warp = makeFbm(o.seed + 31, 2, 4)
  const speck = makeNoise(o.seed + 5, 256)
  const rand = rng(o.seed + 99)
  const tone = Array.from({ length: o.n * o.n }, () => (rand() - 0.5) * 0.04)
  const cell = 1 / o.n
  for (let y = 0; y < S; y++) {
    const v = (y + 0.5) / S
    for (let x = 0; x < S; x++) {
      const u = (x + 0.5) / S
      const ci = Math.min(o.n - 1, Math.floor(u / cell))
      const cj = Math.min(o.n - 1, Math.floor(v / cell))
      const du = Math.min(u - ci * cell, (ci + 1) * cell - u)
      const dv = Math.min(v - cj * cell, (cj + 1) * cell - v)
      const d = Math.min(du, dv) // to the nearest grout line, in tile units
      const c = cloud(u, v)
      const w = warp(u, v)
      const vein = Math.pow(1 - Math.abs(Math.sin((u * 1.3 + v * 0.7 + w * 1.8) * Math.PI * 3)), 18) * o.veins
      const sp = speck(u * 256, v * 256)
      const k = 1 + tone[cj * o.n + ci] + (c - 0.5) * o.cloud + (sp - 0.5) * 0.025
      const i = y * S + x
      for (let ch = 0; ch < 3; ch++) C[i * 3 + ch] = mix(o.base[ch] * k, o.vein[ch], vein)
      let h = 0.8 + (c - 0.5) * 0.01
      R[i] = o.rough + (c - 0.5) * 0.08 + vein * 0.05
      if (d < o.bevel) h -= Math.pow(1 - d / o.bevel, 2) * 0.3
      if (d < o.groutW) {
        h = 0.35 + (sp - 0.5) * 0.08
        for (let ch = 0; ch < 3; ch++) C[i * 3 + ch] = o.grout[ch] * (0.95 + sp * 0.1)
        R[i] = 0.92
      }
      H[i] = h
    }
  }
}

/** Fine-grained mineral surface: paint over plaster, bare concrete, screed. */
function mineral(L: Layers, o: { seed: number; base: Tone; blotch: number; pores: number; relief: number; rough: number }) {
  const { S, rgb: C, height: H, rough: R } = L
  const big = makeFbm(o.seed, 3, 5)
  const fine = makeFbm(o.seed + 17, 64, 3)
  const pore = makeNoise(o.seed + 3, 512)
  for (let y = 0; y < S; y++) {
    const v = (y + 0.5) / S
    for (let x = 0; x < S; x++) {
      const u = (x + 0.5) / S
      const b = big(u, v)
      const f = fine(u, v)
      const p = pore(u * 512, v * 512)
      const hole = p > 1 - o.pores * 0.1 ? (p - (1 - o.pores * 0.1)) / (o.pores * 0.1) : 0
      const k = 1 + (b - 0.5) * o.blotch + (f - 0.5) * o.blotch * 0.35 - hole * 0.25
      const i = y * S + x
      C[i * 3] = o.base[0] * k
      C[i * 3 + 1] = o.base[1] * k
      C[i * 3 + 2] = o.base[2] * k
      H[i] = 0.5 + (f - 0.5) * o.relief + (b - 0.5) * o.relief * 0.3 - hole * 0.3
      R[i] = o.rough + (f - 0.5) * 0.06
    }
  }
}

/** Woven upholstery: a basket weave with slub yarn variation. Greyscale, tinted by the material colour. */
function weave(L: Layers, o: { seed: number; threads: number }) {
  const { S, rgb: C, height: H, rough: R } = L
  const slub = makeFbm(o.seed, 8, 4)
  const n = o.threads
  for (let y = 0; y < S; y++) {
    const v = (y + 0.5) / S
    for (let x = 0; x < S; x++) {
      const u = (x + 0.5) / S
      const tu = u * n
      const tv = v * n
      const over = (Math.floor(tu) + Math.floor(tv)) % 2 === 0
      const fu = tu - Math.floor(tu)
      const fv = tv - Math.floor(tv)
      // Thread profile: rounded across the thread, warp or weft depending on which is on top.
      const across = over ? fv : fu
      const prof = Math.sin(across * Math.PI)
      const s = slub(over ? u * 0.5 : u * 4, over ? v * 4 : v * 0.5)
      const i = y * S + x
      const k = 0.84 + prof * 0.12 + (s - 0.5) * 0.18
      C[i * 3] = C[i * 3 + 1] = C[i * 3 + 2] = k
      H[i] = 0.3 + prof * 0.6 + (s - 0.5) * 0.1
      R[i] = 0.92
    }
  }
}

/** Pebbled hide for leather upholstery. Greyscale, tinted by the material colour. */
function hide(L: Layers, o: { seed: number }) {
  const { S, rgb: C, height: H, rough: R } = L
  const cells = makeNoise(o.seed, 128)
  const big = makeFbm(o.seed + 3, 4, 4)
  for (let y = 0; y < S; y++) {
    const v = (y + 0.5) / S
    for (let x = 0; x < S; x++) {
      const u = (x + 0.5) / S
      const c = cells(u * 128, v * 128)
      const ridge = 1 - Math.abs(c - 0.5) * 2
      const b = big(u, v)
      const i = y * S + x
      const k = 0.9 + (b - 0.5) * 0.2 - Math.pow(ridge, 4) * 0.08
      C[i * 3] = C[i * 3 + 1] = C[i * 3 + 2] = k
      H[i] = 0.5 - Math.pow(ridge, 4) * 0.4
      R[i] = 0.5 + Math.pow(ridge, 4) * 0.2 + (b - 0.5) * 0.1
    }
  }
}

function render(s: Surface, S: number): Layers {
  const L = layers(S)
  switch (s) {
    case 'oak':
      boards(L, { seed: 11, rows: 12, minLen: 0.45, maxLen: 0.85, light: rgb('#c9a57c'), dark: rgb('#8f6740'), gap: 0.0007, gapDepth: 0.45, bevel: 0.0035, rough: [0.42, 0.6], ringFreq: 11 })
      break
    case 'deck':
      boards(L, { seed: 23, rows: 12, minLen: 0.9, maxLen: 1.4, light: rgb('#9a7354'), dark: rgb('#5e4330'), gap: 0.0035, gapDepth: 0.18, bevel: 0.006, rough: [0.72, 0.9], ringFreq: 9 })
      break
    case 'wood':
      boards(L, { seed: 37, rows: 6, minLen: 1.2, maxLen: 1.6, light: rgb('#b08a63'), dark: rgb('#73502f'), gap: 0, gapDepth: 1, bevel: 0, rough: [0.45, 0.6], ringFreq: 14 })
      break
    case 'porcelain':
      tiles(L, { seed: 5, n: 2, base: rgb('#dcd6cc'), vein: rgb('#b9b1a5'), veins: 0.35, cloud: 0.08, grout: rgb('#b7b0a6'), groutW: 0.0016, rough: 0.22, bevel: 0.003 })
      break
    case 'stone':
      // Engineered quartz: one seamless slab, soft cloud and fine veining.
      tiles(L, { seed: 61, n: 1, base: rgb('#ebe7e0'), vein: rgb('#c9c2b8'), veins: 0.25, cloud: 0.06, grout: rgb('#ebe7e0'), groutW: 0, rough: 0.2, bevel: 0 })
      break
    case 'tile':
      tiles(L, { seed: 9, n: 3, base: rgb('#d3d8d8'), vein: rgb('#c6cccc'), veins: 0.05, cloud: 0.04, grout: rgb('#a8aba8'), groutW: 0.0022, rough: 0.16, bevel: 0.006 })
      break
    case 'plaster':
      // Near-white so the paint colour (material colour) comes through as chosen.
      mineral(L, { seed: 41, base: [0.985, 0.985, 0.985], blotch: 0.035, pores: 0.05, relief: 0.5, rough: 0.9 })
      break
    case 'concrete':
      mineral(L, { seed: 43, base: rgb('#a6a39d'), blotch: 0.22, pores: 0.6, relief: 0.8, rough: 0.95 })
      break
    case 'screed':
      mineral(L, { seed: 47, base: rgb('#bdb7ad'), blotch: 0.12, pores: 0.25, relief: 0.6, rough: 0.97 })
      break
    case 'fabric':
      weave(L, { seed: 53, threads: 48 })
      break
    case 'leather':
      hide(L, { seed: 59 })
      break
  }
  return L
}

const NORMAL_STRENGTH: Record<Surface, number> = {
  oak: 6, deck: 8, wood: 3, porcelain: 6, stone: 1, tile: 6, plaster: 0.45, concrete: 1.2, screed: 0.9, fabric: 3, leather: 2,
}

function toCanvas(S: number, fill: (data: Uint8ClampedArray) => void) {
  const c = document.createElement('canvas')
  c.width = c.height = S
  const g = c.getContext('2d')!
  const img = g.createImageData(S, S)
  fill(img.data)
  g.putImageData(img, 0, 0)
  return c
}

const cache = new Map<Surface, PBR>()
/** Phones get half-size textures: a quarter of the memory and of the start-up drawing time. */
const SIZE = isTouch ? 512 : 1024

export function surface(s: Surface, maxAnisotropy = 8): PBR {
  const hit = cache.get(s)
  if (hit) return hit
  const S = s === 'fabric' || s === 'leather' ? Math.min(512, SIZE) : SIZE
  const L = render(s, S)
  const strength = NORMAL_STRENGTH[s] * (S / 1024)
  const map = toCanvas(S, (d) => {
    for (let i = 0; i < S * S; i++) {
      d[i * 4] = clamp01(L.rgb[i * 3]) * 255
      d[i * 4 + 1] = clamp01(L.rgb[i * 3 + 1]) * 255
      d[i * 4 + 2] = clamp01(L.rgb[i * 3 + 2]) * 255
      d[i * 4 + 3] = 255
    }
  })
  const normal = toCanvas(S, (d) => {
    const H = L.height
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const xl = (x - 1 + S) % S
        const xr = (x + 1) % S
        const yu = (y - 1 + S) % S
        const yd = (y + 1) % S
        const dx = (H[y * S + xr] - H[y * S + xl]) * strength
        const dy = (H[yd * S + x] - H[yu * S + x]) * strength
        const inv = 1 / Math.hypot(dx, dy, 1)
        const i = (y * S + x) * 4
        d[i] = (-dx * inv * 0.5 + 0.5) * 255
        d[i + 1] = (dy * inv * 0.5 + 0.5) * 255
        d[i + 2] = (inv * 0.5 + 0.5) * 255
        d[i + 3] = 255
      }
  })
  const rough = toCanvas(S, (d) => {
    for (let i = 0; i < S * S; i++) {
      const r = clamp01(L.rough[i]) * 255
      d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = r
      d[i * 4 + 3] = 255
    }
  })
  const tex = (c: HTMLCanvasElement, srgb: boolean) => {
    const t = new CanvasTexture(c)
    t.wrapS = t.wrapT = RepeatWrapping
    t.colorSpace = srgb ? SRGBColorSpace : LinearSRGBColorSpace
    t.anisotropy = maxAnisotropy
    return t
  }
  const pbr: PBR = { map: tex(map, true), normalMap: tex(normal, false), roughnessMap: tex(rough, false), normalScale: 1 }
  cache.set(s, pbr)
  return pbr
}

/** Back-compat for callers that only want the colour map of a floor finish. */
export function floorTexture(finish: FloorFinish, maxAnisotropy: number) {
  return surface(finish, maxAnisotropy).map
}
