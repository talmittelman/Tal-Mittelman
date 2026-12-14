// Shared building blocks for everything drawn in the walk: rounded boxes, cushions, legs and a
// small set of real-world materials (fabric, timber, metal, ceramic, glass...). Furniture, doors
// and the apartment shell are all built from these, so the whole scene keeps one look.
//
// Conventions for furniture models: local frame width along x, depth along z, front (where you
// sit or face it) is +z, origin at the centre of the footprint on the floor (y = 0).
import { useMemo } from 'react'
import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  SphereGeometry,
  Vector2,
  type Material,
} from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { surface, TILE_M, type Surface } from '../lib/textures'

// ---------- geometry ----------

/**
 * Replace a geometry's UVs with a box projection in meters (each face uses the two axes it spans),
 * so textures keep real-world scale on any size of box, rounded or not.
 */
export function meterUV<G extends BufferGeometry>(g: G, scale = 1): G {
  const pos = g.getAttribute('position')
  const nor = g.getAttribute('normal')
  const uv = new Float32Array(pos.count * 2)
  for (let i = 0; i < pos.count; i++) {
    const ax = Math.abs(nor.getX(i))
    const ay = Math.abs(nor.getY(i))
    const az = Math.abs(nor.getZ(i))
    let u: number
    let v: number
    if (ay >= ax && ay >= az) {
      u = pos.getX(i)
      v = pos.getZ(i)
    } else if (ax >= az) {
      u = pos.getZ(i)
      v = pos.getY(i)
    } else {
      u = pos.getX(i)
      v = pos.getY(i)
    }
    uv[i * 2] = u * scale
    uv[i * 2 + 1] = v * scale
  }
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  return g
}

const geoCache = new Map<string, BufferGeometry>()
const mm = (v: number) => Math.round(v * 1000)

/** A box with real-world UVs; `r` > 0 rounds its edges (radius in meters). Cached by size. */
export function boxGeo(w: number, h: number, d: number, r = 0): BufferGeometry {
  const rr = Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4)
  const key = `b${mm(w)},${mm(h)},${mm(d)},${rr > 0.0005 ? mm(rr) : 0}`
  let g = geoCache.get(key)
  if (!g) {
    g = meterUV(rr > 0.0005 ? new RoundedBoxGeometry(w, h, d, rr > 0.03 ? 4 : 2, rr) : new BoxGeometry(w, h, d))
    geoCache.set(key, g)
  }
  return g
}

export function cylGeo(r0: number, r1: number, h: number, seg = 20): BufferGeometry {
  const key = `c${mm(r0)},${mm(r1)},${mm(h)},${seg}`
  let g = geoCache.get(key)
  if (!g) {
    g = new CylinderGeometry(r0, r1, h, seg)
    geoCache.set(key, g)
  }
  return g
}

export function sphereGeo(r: number, seg = 20): BufferGeometry {
  const key = `s${mm(r)},${seg}`
  let g = geoCache.get(key)
  if (!g) {
    g = new SphereGeometry(r, seg, Math.round(seg * 0.75))
    geoCache.set(key, g)
  }
  return g
}

// ---------- materials ----------

export interface MatSpec {
  color?: string
  surface?: Surface
  rough?: number
  metal?: number
  /** Varnish / glaze layer (physical material). */
  coat?: number
  /** See-through amount 0..1 (glass). */
  clear?: number
  emissive?: string
  emissiveIntensity?: number
  side?: 'double'
  /** Strength of the surface relief (normal map), 1 = default. */
  relief?: number
}

const matCache = new Map<string, Material>()

/** A shared material for this spec: one instance per distinct look keeps phones fast. */
export function mat(spec: MatSpec): Material {
  const key = JSON.stringify(spec)
  const hit = matCache.get(key)
  if (hit) return hit
  const physical = spec.coat !== undefined || spec.clear !== undefined
  const m = physical ? new MeshPhysicalMaterial() : new MeshStandardMaterial()
  m.color = new Color(spec.color ?? '#ffffff')
  // With a texture, roughness multiplies the surface's own gloss map, so 1 = as drawn.
  m.roughness = spec.rough ?? (spec.surface ? 1 : 0.8)
  m.metalness = spec.metal ?? 0
  if (spec.surface) {
    const p = surface(spec.surface)
    const rep = 1 / TILE_M[spec.surface]
    for (const t of [p.map, p.normalMap, p.roughnessMap]) t.repeat.set(rep, rep)
    m.map = p.map
    m.normalMap = p.normalMap
    m.roughnessMap = p.roughnessMap
    const k = spec.relief ?? 1
    m.normalScale = new Vector2(k, -k)
  }
  if (spec.emissive) {
    m.emissive = new Color(spec.emissive)
    m.emissiveIntensity = spec.emissiveIntensity ?? 1
  }
  if (m instanceof MeshPhysicalMaterial) {
    if (spec.coat) {
      m.clearcoat = spec.coat
      m.clearcoatRoughness = 0.18
    }
    if (spec.clear !== undefined) {
      m.transparent = true
      m.opacity = 1 - spec.clear
      m.depthWrite = false
      m.envMapIntensity = 1.4
      m.specularIntensity = 1
    }
  }
  if (spec.side === 'double') m.side = DoubleSide
  matCache.set(key, m)
  return m
}

/** Ready-made looks. Pass a colour to tint (the assistant's "make the sofa green" sets f.color). */
export const M = {
  fabric: (color = '#8d918c') => mat({ color, surface: 'fabric', rough: 1, relief: 0.8 }),
  linen: (color = '#ece7dd') => mat({ color, surface: 'fabric', rough: 1, relief: 0.5 }),
  leather: (color = '#6b4a32') => mat({ color, surface: 'leather', rough: 1 }),
  /** Natural timber; `color` multiplies the grain (white = as is, darker = stained). */
  wood: (color = '#ffffff') => mat({ color, surface: 'wood', rough: 1.1, relief: 0.6 }),
  oiledWood: (color = '#ffffff') => mat({ color, surface: 'wood', rough: 0.9, coat: 0.25, relief: 0.6 }),
  lacquer: (color = '#f1efea') => mat({ color, rough: 0.35, coat: 0.4 }),
  matte: (color = '#f1efea') => mat({ color, rough: 0.75 }),
  metal: (color = '#2a2c2f') => mat({ color, rough: 0.38, metal: 0.85 }),
  steel: () => mat({ color: '#d4d7d9', rough: 0.3, metal: 0.75 }),
  brass: () => mat({ color: '#c9a46a', rough: 0.3, metal: 1 }),
  ceramic: (color = '#f7f6f2') => mat({ color, rough: 0.08, coat: 1 }),
  stone: (color = '#ffffff') => mat({ color, surface: 'stone', rough: 1, relief: 0.4, coat: 0.3 }),
  glass: (tint = '#dfeef0') => mat({ color: tint, rough: 0.02, clear: 0.86 }),
  mirror: () => mat({ color: '#e8eef0', rough: 0.02, metal: 1 }),
  screen: () => mat({ color: '#07090b', rough: 0.12, coat: 1 }),
  plant: (color = '#4c6b3c') => mat({ color, rough: 0.7, side: 'double' }),
  glow: (color = '#fff3dc', k = 2.5) => mat({ color, emissive: color, emissiveIntensity: k, rough: 1 }),
}

// ---------- parts ----------

type V3 = [number, number, number]

interface PartProps {
  p: V3
  m: Material
  rot?: V3
  /** Furniture and walls cast shadows by default; thin trims don't need to. */
  shadow?: boolean
}

/** Rounded box. `r` defaults to a small 6 mm bevel, enough to catch a highlight on every edge. */
export function RBox({ p, s, r = 0.006, m, rot, shadow = true }: PartProps & { s: V3; r?: number }) {
  const g = useMemo(() => boxGeo(s[0], s[1], s[2], r), [s[0], s[1], s[2], r])
  return <mesh geometry={g} material={m} position={p} rotation={rot} castShadow={shadow} receiveShadow />
}

/** Soft upholstered block: generous radius, so it reads as padding, not a crate. */
export function Cushion({ p, s, m, rot }: PartProps & { s: V3 }) {
  const r = Math.min(s[0], s[1], s[2]) * 0.42
  return <RBox p={p} s={s} r={r} m={m} rot={rot} />
}

/** Round leg or post, optionally tapered (r0 = top radius, r1 = bottom). Origin = its centre. */
export function Leg({ p, h, r0 = 0.018, r1, m, seg = 16, shadow = true }: PartProps & { h: number; r0?: number; r1?: number; seg?: number }) {
  const g = useMemo(() => cylGeo(r0, r1 ?? r0 * 0.75, h, seg), [r0, r1, h, seg])
  return <mesh geometry={g} material={m} position={p} castShadow={shadow} receiveShadow />
}

export function Ball({ p, r, m, scale, shadow = true }: PartProps & { r: number; scale?: V3 }) {
  const g = useMemo(() => sphereGeo(r), [r])
  return <mesh geometry={g} material={m} position={p} scale={scale} castShadow={shadow} receiveShadow />
}

/** Four legs under a w x d footprint, inset by `inset`, standing on the floor up to height h. */
export function Legs({ w, d, h, inset = 0.06, m, r0 = 0.018, r1 }: { w: number; d: number; h: number; inset?: number; m: Material; r0?: number; r1?: number }) {
  return (
    <>
      {[-1, 1].map((sx) =>
        [-1, 1].map((sz) => <Leg key={`${sx}${sz}`} p={[sx * (w / 2 - inset), h / 2, sz * (d / 2 - inset)]} h={h} r0={r0} r1={r1} m={m} />),
      )}
    </>
  )
}
