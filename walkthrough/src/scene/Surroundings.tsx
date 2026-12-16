// What you see through the windows. One scene per outside view (city, beach, sea, forest,
// mountains, desert, park, city at night), all drawn in code: no image or model files.
// The sky, sun and haze for each view live in outside/presets.ts and are applied in TourCanvas.
// GUESS: the apartment is on an upper floor (~5th), so the ground is 14 m below.
import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import {
  BufferGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DynamicDrawUsage,
  Float32BufferAttribute,
  IcosahedronGeometry,
  InstancedMesh,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  RepeatWrapping,
  SRGBColorSpace,
  Vector2,
  type Material,
  type Texture,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { makeFbm } from '../lib/textures'
import { isTouch } from '../store/useTour'
import { boxGeo, mat } from './kit'
import { type OutsideView } from './outside/presets'

const GROUND_Y = -14

/** Sky reflection map for outdoor surfaces (water), set by TourCanvas for the current view. */
export const outdoorEnv: { current: Texture | null } = { current: null }

function rng(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
}

// ---------- textures ----------

const texCache = new Map<string, CanvasTexture>()
function canvasTex(key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, srgb = true) {
  let t = texCache.get(key)
  if (!t) {
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    draw(c.getContext('2d')!)
    t = new CanvasTexture(c)
    t.wrapS = t.wrapT = RepeatWrapping
    if (srgb) t.colorSpace = SRGBColorSpace
    t.anisotropy = 4
    texCache.set(key, t)
  }
  return t
}

/** One facade tile = 2 bays x 4 floors (7.2 m x 12 m): render or stone, windows with frames and sky reflections. */
const FACADE_W = 7.2
const FACADE_H = 12
function facadeTextures(style: number, night: boolean) {
  const rand = rng(97 + style * 13)
  const walls = ['#ddd3c3', '#c9bfae', '#b9b2a8', '#d8c7ae', '#a9a7a2']
  const wall = walls[style % walls.length]
  const lit: boolean[] = Array.from({ length: 8 }, () => rand() < 0.3)
  const W = 256
  const H = 427
  const bay = W / 2
  const floor = H / 4
  const windows = (fill: (i: number, x: number, y: number, w: number, h: number) => void) => {
    for (let f = 0; f < 4; f++)
      for (let b = 0; b < 2; b++) {
        const x = b * bay + bay * 0.16
        const y = f * floor + floor * 0.22
        fill(f * 2 + b, x, y, bay * 0.68, floor * 0.58)
      }
  }
  const map = canvasTex(`facade${style}${night}`, W, H, (g) => {
    g.fillStyle = wall
    g.fillRect(0, 0, W, H)
    // Render texture and slab lines.
    for (let i = 0; i < 1800; i++) {
      g.fillStyle = `rgba(0,0,0,${rand() * 0.035})`
      g.fillRect(rand() * W, rand() * H, 2 + rand() * 4, 2 + rand() * 4)
    }
    g.fillStyle = 'rgba(0,0,0,0.08)'
    for (let f = 0; f < 4; f++) g.fillRect(0, f * floor + floor - 3, W, 3)
    windows((i, x, y, w, h) => {
      g.fillStyle = '#3d4044'
      g.fillRect(x - 3, y - 3, w + 6, h + 6)
      const grad = g.createLinearGradient(0, y, 0, y + h)
      if (night) {
        grad.addColorStop(0, lit[i] ? '#f6c98a' : '#1a1f27')
        grad.addColorStop(1, lit[i] ? '#d99b5a' : '#0f1319')
      } else {
        grad.addColorStop(0, '#9fb6c9')
        grad.addColorStop(0.55, '#6f8396')
        grad.addColorStop(1, '#4d5a66')
      }
      g.fillStyle = grad
      g.fillRect(x, y, w, h)
      g.fillStyle = '#3d4044'
      g.fillRect(x + w / 2 - 1.5, y, 3, h)
      // Balcony slab under every other window.
      if (i % 2 === 0) {
        g.fillStyle = 'rgba(255,255,255,0.55)'
        g.fillRect(x - 6, y + h + 4, w + 12, 5)
      }
    })
  })
  const emissive = night
    ? canvasTex(`facadeE${style}`, W, H, (g) => {
        g.fillStyle = '#000'
        g.fillRect(0, 0, W, H)
        windows((i, x, y, w, h) => {
          if (!lit[i]) return
          g.fillStyle = '#ffcf8f'
          g.fillRect(x, y, w, h)
        })
      })
    : null
  for (const t of [map, emissive]) t?.repeat.set(1 / FACADE_W, 1 / FACADE_H)
  return { map, emissive }
}

/** Tileable ripples for water: a sum of sine waves with whole-number frequencies. */
function waterNormals() {
  return canvasTex(
    'water',
    256,
    256,
    (g) => {
      const S = 256
      const img = g.createImageData(S, S)
      const rand = rng(7)
      const waves = Array.from({ length: 10 }, () => ({ fx: Math.round(rand() * 8 - 4), fy: Math.round(1 + rand() * 6), a: 0.3 + rand(), ph: rand() * 6.28 }))
      for (let y = 0; y < S; y++)
        for (let x = 0; x < S; x++) {
          let dx = 0
          let dy = 0
          for (const w of waves) {
            const t = ((x * w.fx + y * w.fy) / S) * Math.PI * 2 + w.ph
            const c = Math.cos(t) * w.a
            dx += c * w.fx * 0.05
            dy += c * w.fy * 0.05
          }
          const inv = 1 / Math.hypot(dx, dy, 1)
          const i = (y * S + x) * 4
          img.data[i] = (-dx * inv * 0.5 + 0.5) * 255
          img.data[i + 1] = (-dy * inv * 0.5 + 0.5) * 255
          img.data[i + 2] = (inv * 0.5 + 0.5) * 255
          img.data[i + 3] = 255
        }
      g.putImageData(img, 0, 0)
    },
    false,
  )
}

// ---------- pieces ----------

const VERTEX_COLORED = new MeshStandardMaterial({ vertexColors: true, roughness: 0.97 })

/** Ground with gentle relief and colour variation from vertex colours; flat under the building. */
function Terrain({ cx, cz, size, base, alt, relief, flat, seed = 1, shape }: { cx: number; cz: number; size: number; base: string; alt: string; relief: number; flat: number; seed?: number; shape?: (x: number, z: number, d: number) => number }) {
  const geo = useMemo(() => {
    const seg = isTouch ? 96 : 160
    const g = new PlaneGeometry(size, size, seg, seg).rotateX(-Math.PI / 2)
    const fbm = makeFbm(seed, 8, 5)
    const pos = g.getAttribute('position')
    const col = new Float32Array(pos.count * 3)
    const a = new Color(base)
    const b = new Color(alt)
    const c = new Color()
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i)
      const z = pos.getZ(i)
      const d = Math.hypot(x, z)
      const n = fbm(x / size + 0.5, z / size + 0.5)
      const ramp = Math.min(1, Math.max(0, (d - flat) / (flat * 2)))
      const h = (shape ? shape(x, z, d) : (n - 0.5) * relief) * ramp
      pos.setY(i, h)
      c.copy(a).lerp(b, Math.min(1, Math.max(0, (n - 0.35) * 2.2)))
      col[i * 3] = c.r
      col[i * 3 + 1] = c.g
      col[i * 3 + 2] = c.b
    }
    g.setAttribute('color', new Float32BufferAttribute(col, 3))
    g.computeVertexNormals()
    return g
  }, [size, base, alt, relief, flat, seed, shape])
  return <mesh geometry={geo} position={[cx, GROUND_Y, cz]} material={VERTEX_COLORED} receiveShadow userData={{ walk: false }} />
}

/** Animated sea surface: rippled normals sliding across a glossy plane that mirrors the sky. */
function Water({ cx, cz, color, from }: { cx: number; cz: number; color: string; from: number }) {
  const material = useMemo(() => {
    const n1 = waterNormals()
    const m = new MeshStandardMaterial({ color, roughness: 0.12, metalness: 0.0, normalMap: n1, normalScale: new Vector2(0.3, 0.3), envMapIntensity: 1.0 })
    n1.repeat.set(160, 160)
    return m
  }, [color])
  useFrame((_, dt) => {
    const t = material.normalMap!
    t.offset.x += dt * 0.004
    t.offset.y += dt * 0.007
    // Mirror the sky, not the indoor studio lighting.
    if (material.envMap !== outdoorEnv.current) {
      material.envMap = outdoorEnv.current
      material.needsUpdate = true
    }
  })
  return (
    <mesh position={[cx, GROUND_Y + 0.4, cz - from - 2000]} rotation={[-Math.PI / 2, 0, 0]} material={material} userData={{ walk: false }}>
      <planeGeometry args={[6000, 4000]} />
    </mesh>
  )
}

interface Spot {
  x: number
  z: number
  s: number
  tint: number
}

function scatter(seed: number, n: number, cx: number, cz: number, rmin: number, rmax: number, keep?: (x: number, z: number) => boolean): Spot[] {
  const rand = rng(seed)
  const out: Spot[] = []
  let guard = 0
  while (out.length < n && guard++ < n * 20) {
    const a = rand() * Math.PI * 2
    const r = rmin + Math.sqrt(rand()) * (rmax - rmin)
    const x = cx + Math.cos(a) * r
    const z = cz + Math.sin(a) * r
    if (keep && !keep(x, z)) continue
    out.push({ x, z, s: 0.75 + rand() * 0.6, tint: rand() })
  }
  return out
}

let pineGeo: BufferGeometry | null = null
let broadGeo: BufferGeometry | null = null
let palmGeo: BufferGeometry | null = null

/** Tree crowns built once and coloured per vertex (trunk brown, leaves green), then instanced. */
function treeGeometry(kind: 'pine' | 'broad' | 'palm') {
  const paint = (g: BufferGeometry, hex: string) => {
    const c = new Color(hex)
    const n = g.getAttribute('position').count
    const col = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) {
      col[i * 3] = c.r
      col[i * 3 + 1] = c.g
      col[i * 3 + 2] = c.b
    }
    g.setAttribute('color', new Float32BufferAttribute(col, 3))
    return g.index ? g.toNonIndexed() : g
  }
  if (kind === 'pine') {
    pineGeo ??= mergeGeometries([
      paint(new CylinderGeometry(0.18, 0.28, 3, 7).translate(0, 1.5, 0), '#5a4332'),
      paint(new ConeGeometry(2.6, 5, 9).translate(0, 4.5, 0), '#ffffff'),
      paint(new ConeGeometry(2.1, 4.2, 9).translate(0, 7, 0), '#f2f2f2'),
      paint(new ConeGeometry(1.4, 3.6, 9).translate(0, 9.4, 0), '#e6e6e6'),
    ])
    return pineGeo
  }
  if (kind === 'broad') {
    const blob = (r: number, x: number, y: number, z: number, shade: string) => paint(new IcosahedronGeometry(r, 1).translate(x, y, z), shade)
    broadGeo ??= mergeGeometries([
      paint(new CylinderGeometry(0.2, 0.32, 4, 7).translate(0, 2, 0), '#5d4a3a'),
      blob(2.6, 0, 5.6, 0, '#ffffff'),
      blob(1.9, 1.6, 5.0, 0.6, '#ececec'),
      blob(2.0, -1.4, 5.2, -0.8, '#f4f4f4'),
      blob(1.7, 0.3, 7.2, -0.4, '#fafafa'),
    ])
    return broadGeo
  }
  if (!palmGeo) {
    const parts: BufferGeometry[] = []
    // Slightly leaning trunk in segments.
    for (let i = 0; i < 6; i++) parts.push(paint(new CylinderGeometry(0.16, 0.2, 1.4, 7).translate(i * 0.08, 0.7 + i * 1.3, 0), '#8a7358'))
    // Fronds: long drooping leaves around the top.
    for (let k = 0; k < 9; k++) {
      const leaf = new PlaneGeometry(3.4, 0.7, 6, 1)
      const p = leaf.getAttribute('position')
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i) + 1.7
        p.setXYZ(i, x, -0.09 * x * x + 0.25 * x, p.getY(i) * (1 - x / 4))
      }
      leaf.rotateY((k / 9) * Math.PI * 2).translate(0.45, 8.1, 0)
      parts.push(paint(leaf, '#ffffff'))
    }
    palmGeo = mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)))
    palmGeo.computeVertexNormals()
  }
  return palmGeo
}

function Trees({ spots, kind, leaf }: { spots: Spot[]; kind: 'pine' | 'broad' | 'palm'; leaf: [string, string] }) {
  const ref = useRef<InstancedMesh>(null)
  const geo = treeGeometry(kind)
  const material = useMemo(() => {
    const m = new MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: kind === 'palm' ? 2 : 0 })
    return m
  }, [kind])
  const setup = (m: InstancedMesh | null) => {
    if (!m) return
    ;(ref as { current: InstancedMesh | null }).current = m
    const o = new Object3D()
    const a = new Color(leaf[0])
    const b = new Color(leaf[1])
    const c = new Color()
    spots.forEach((s, i) => {
      o.position.set(s.x, GROUND_Y, s.z)
      o.rotation.set(0, s.tint * 6.28, 0)
      o.scale.setScalar(s.s)
      o.updateMatrix()
      m.setMatrixAt(i, o.matrix)
      m.setColorAt(i, c.copy(a).lerp(b, s.tint))
    })
    m.instanceMatrix.setUsage(DynamicDrawUsage)
    m.instanceMatrix.needsUpdate = true
    if (m.instanceColor) m.instanceColor.needsUpdate = true
  }
  return <instancedMesh key={`${kind}${spots.length}`} ref={setup} args={[geo, material, spots.length]} userData={{ walk: false }} />
}

interface Block {
  x: number
  z: number
  w: number
  d: number
  h: number
  rot: number
  style: number
}

function Buildings({ blocks, night }: { blocks: Block[]; night?: boolean }) {
  const mats = useMemo(
    () =>
      Array.from({ length: 5 }, (_, s) => {
        const { map, emissive } = facadeTextures(s, !!night)
        const facade = new MeshStandardMaterial({ map, roughness: 0.85, emissiveMap: emissive, emissive: emissive ? new Color('#ffffff') : new Color('#000000'), emissiveIntensity: night ? 0.9 : 0 })
        const roof = mat({ surface: 'concrete', color: night ? '#3a3a3a' : '#bdb8b0' })
        // Box faces: +x, -x, +y (roof), -y, +z, -z.
        return [facade, facade, roof, roof, facade, facade] as Material[]
      }),
    [night],
  )
  return (
    <group>
      {blocks.map((b, i) => (
        <mesh key={i} geometry={boxGeo(b.w, b.h, b.d)} material={mats[b.style]} position={[b.x, GROUND_Y + b.h / 2, b.z]} rotation={[0, b.rot, 0]} castShadow={false} receiveShadow={false} userData={{ walk: false }} />
      ))}
    </group>
  )
}

function blocksAround(seed: number, n: number, cx: number, cz: number, rmin: number, rmax: number, hmin: number, hmax: number, keep?: (x: number, z: number) => boolean): Block[] {
  const rand = rng(seed)
  const out: Block[] = []
  let guard = 0
  while (out.length < n && guard++ < n * 20) {
    const a = rand() * Math.PI * 2
    const r = rmin + rand() * (rmax - rmin)
    const x = cx + Math.cos(a) * r
    const z = cz + Math.sin(a) * r
    if (keep && !keep(x, z)) continue
    // Heights snap to whole floors so the facade texture lines up.
    const floors = Math.round((hmin + rand() * (hmax - hmin)) / 3)
    out.push({ x, z, w: 14 + rand() * 18, d: 12 + rand() * 12, h: Math.max(2, floors) * 3, rot: Math.round(rand() * 4) * (Math.PI / 2) + (rand() - 0.5) * 0.3, style: Math.floor(rand() * 5) })
  }
  return out
}

/** Our own building under the apartment, with the same facade treatment as the neighbours. */
function OwnBuilding({ cx, cz, sx, sz, night }: { cx: number; cz: number; sx: number; sz: number; night?: boolean }) {
  return <Buildings blocks={[{ x: cx, z: cz, w: sx + 2, d: sz + 2, h: -GROUND_Y - 0.32, rot: 0, style: 0 }]} night={night} />
}

/** A street grid: asphalt bands with pale kerbs, under the city blocks. */
function Streets({ cx, cz }: { cx: number; cz: number }) {
  const asphalt = mat({ surface: 'concrete', color: '#6b6c6c' })
  return (
    <group position={[cx, GROUND_Y + 0.03, cz]}>
      {[-1, 1].map((s) => (
        <group key={s}>
          <mesh position={[0, 0, s * 22]} rotation={[-Math.PI / 2, 0, 0]} material={asphalt} receiveShadow userData={{ walk: false }}>
            <planeGeometry args={[900, 10]} />
          </mesh>
          <mesh position={[s * 22, 0.005, 0]} rotation={[-Math.PI / 2, 0, 0]} material={asphalt} receiveShadow userData={{ walk: false }}>
            <planeGeometry args={[10, 900]} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

/** Far mountain ring: ridged noise rising away from the site, grass to rock to snow by height. */
function Mountains({ cx, cz, snow }: { cx: number; cz: number; snow: boolean }) {
  const geo = useMemo(() => {
    const seg = isTouch ? 140 : 220
    const size = 5200
    const g = new PlaneGeometry(size, size, seg, seg).rotateX(-Math.PI / 2)
    const fbm = makeFbm(77, 6, 6)
    const pos = g.getAttribute('position')
    const col = new Float32Array(pos.count * 3)
    const grass = new Color('#6f7f4a')
    const rock = new Color('#7b756d')
    const white = new Color('#f4f6f8')
    const c = new Color()
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i)
      const z = pos.getZ(i)
      const d = Math.hypot(x, z)
      const n = fbm(x / size + 0.5, z / size + 0.5)
      const ridge = 1 - Math.abs(n - 0.5) * 2
      const rise = Math.min(1, Math.max(0, (d - 500) / 900))
      const h = rise * (Math.pow(ridge, 2.2) * 900 + n * 220) + (n - 0.5) * 20
      pos.setY(i, h)
      const k = h / 700
      c.copy(grass).lerp(rock, Math.min(1, Math.max(0, (k - 0.15) * 3)))
      if (snow) c.lerp(white, Math.min(1, Math.max(0, (k - 0.62) * 5)))
      col[i * 3] = c.r
      col[i * 3 + 1] = c.g
      col[i * 3 + 2] = c.b
    }
    g.setAttribute('color', new Float32BufferAttribute(col, 3))
    g.computeVertexNormals()
    return g
  }, [snow])
  return <mesh geometry={geo} position={[cx, GROUND_Y - 0.5, cz]} material={VERTEX_COLORED} userData={{ walk: false }} />
}

/** Low white houses with tiled roofs, for the coast and the park. */
function Houses({ spots }: { spots: Spot[] }) {
  const wall = mat({ color: '#f1ede4', rough: 0.9 })
  const roofM = mat({ color: '#b5654a', rough: 0.8 })
  const roof = useMemo(() => new ConeGeometry(1, 1, 4).rotateY(Math.PI / 4), [])
  return (
    <group>
      {spots.map((s, i) => (
        <group key={i} position={[s.x, GROUND_Y, s.z]} rotation={[0, s.tint * 3, 0]} scale={s.s * 1.4}>
          <mesh geometry={boxGeo(8, 5.5, 7)} material={wall} position={[0, 2.75, 0]} userData={{ walk: false }} />
          <mesh geometry={roof} material={roofM} position={[0, 7, 0]} scale={[6.2, 3, 5.4]} userData={{ walk: false }} />
        </group>
      ))}
    </group>
  )
}

// ---------- views ----------

export function Surroundings({ cx, cz, sx, sz, view = 'city' }: { cx: number; cz: number; sx: number; sz: number; view?: OutsideView }) {
  const night = view === 'night-city'
  const few = isTouch ? 0.6 : 1
  const content = useMemo(() => {
    const north = (dist: number) => (_x: number, z: number) => z > cz - dist
    switch (view) {
      case 'city':
      case 'night-city':
        return (
          <>
            <Terrain cx={cx} cz={cz} size={1400} base="#7c7f74" alt="#8a8f7a" relief={0} flat={1} />
            <Streets cx={cx} cz={cz} />
            <Buildings night={night} blocks={blocksAround(42, Math.round(70 * few), cx, cz, 75, 380, 12, 54, (x, z) => Math.abs(x - cx) > 60 || Math.abs(z - cz) > 60)} />
            <Trees kind="broad" leaf={['#4f6a3b', '#6b8048']} spots={scatter(5, Math.round(40 * few), cx, cz, 26, 120, (x, z) => Math.abs(Math.abs(z - cz) - 22) < 7 || Math.abs(Math.abs(x - cx) - 22) < 7)} />
          </>
        )
      case 'beach':
        return (
          <>
            <Terrain cx={cx} cz={cz} size={3000} base="#e8dcc2" alt="#dccdaa" relief={0} flat={1} shape={(_x, z) => (z < -40 ? Math.max(-6, (z + 40) * 0.06) : Math.min(5, (z + 40) * 0.01))} />
            <Water cx={cx} cz={cz} color="#1c7f93" from={46} />
            {/* Wet sand and a line of foam where the water meets the beach. */}
            <mesh position={[cx, GROUND_Y + 0.42, cz - 48]} rotation={[-Math.PI / 2, 0, 0]} material={mat({ color: '#f4f8f8', rough: 0.6 })} userData={{ walk: false }}>
              <planeGeometry args={[3000, 1.6]} />
            </mesh>
            <Trees kind="palm" leaf={['#4d7a3a', '#6e9444']} spots={scatter(9, Math.round(60 * few), cx, cz, 14, 90, north(36))} />
            <Houses spots={scatter(19, Math.round(24 * few), cx, cz + 200, 0, 220, (_x, z) => z > cz + 80)} />
          </>
        )
      case 'sea':
        return (
          <>
            <Terrain cx={cx} cz={cz} size={2400} base="#7f8a62" alt="#93966f" relief={0} flat={1} seed={3} shape={(x, z) => (z < -14 ? Math.max(-8, (z + 14) * 0.5) : Math.min(14, (z + 14) * 0.03) + Math.sin(x * 0.02) * 1.5)} />
            <Water cx={cx} cz={cz} color="#1b5f7a" from={12} />
            <Houses spots={scatter(29, Math.round(18 * few), cx, cz, 40, 260, (_x, z) => z > cz + 30)} />
            <Trees kind="pine" leaf={['#3e5a3a', '#56704a']} spots={scatter(31, Math.round(60 * few), cx, cz, 30, 300, (_x, z) => z > cz + 10)} />
          </>
        )
      case 'forest':
        return (
          <>
            <Terrain cx={cx} cz={cz} size={3000} base="#55663a" alt="#6c7a45" relief={40} flat={40} seed={11} />
            <Trees kind="pine" leaf={['#2f4a2f', '#486645']} spots={[...scatter(13, Math.round(520 * few), cx, cz, 22, 240), ...scatter(14, Math.round(500 * few), cx, cz, 240, 700)].map((t) => ({ ...t, s: t.s * 1.5 }))} />
            <Trees kind="broad" leaf={['#4a6a33', '#7a8e45']} spots={scatter(17, Math.round(260 * few), cx, cz, 20, 300).map((t) => ({ ...t, s: t.s * 1.3 }))} />
          </>
        )
      case 'mountains':
        return (
          <>
            <Terrain cx={cx} cz={cz} size={1600} base="#6f8a45" alt="#8a9a55" relief={30} flat={40} seed={21} />
            <Mountains cx={cx} cz={cz} snow />
            <Trees kind="pine" leaf={['#2c472e', '#41613f']} spots={scatter(23, Math.round(420 * few), cx, cz, 40, 600).map((t) => ({ ...t, s: t.s * 1.4 }))} />
          </>
        )
      case 'desert':
        return (
          <>
            <Terrain
              cx={cx}
              cz={cz}
              size={4000}
              base="#e0b781"
              alt="#cf9f68"
              relief={0}
              flat={50}
              seed={31}
              shape={(x, z, d) => (Math.sin(x * 0.012 + Math.sin(z * 0.004) * 3) * 0.5 + 0.5) * Math.min(60, d * 0.06) + Math.sin(z * 0.03 + x * 0.004) * 3}
            />
          </>
        )
      case 'park':
        return (
          <>
            <Terrain cx={cx} cz={cz} size={2000} base="#6f8f45" alt="#86a052" relief={8} flat={50} seed={41} />
            <mesh position={[cx - 40, GROUND_Y + 0.15, cz - 50]} rotation={[-Math.PI / 2, 0, 0]} material={mat({ color: '#3f6a6e', rough: 0.1 })} userData={{ walk: false }}>
              <circleGeometry args={[26, 48]} />
            </mesh>
            <Trees kind="broad" leaf={['#45682f', '#7e9a4a']} spots={scatter(43, Math.round(160 * few), cx, cz, 25, 260, (x, z) => Math.hypot(x - cx + 40, z - cz + 50) > 30)} />
            <Houses spots={scatter(47, Math.round(30 * few), cx, cz, 240, 420)} />
          </>
        )
    }
  }, [view, cx, cz, few, night])

  return (
    <group>
      <OwnBuilding cx={cx} cz={cz} sx={sx} sz={sz} night={night} />
      {content}
    </group>
  )
}

