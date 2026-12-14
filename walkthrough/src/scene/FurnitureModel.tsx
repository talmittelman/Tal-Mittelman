// Furniture is drawn from simple blocks: enough to read scale and layout while walking, and a
// placeholder for real GLB models later. Local frame: width w along x, depth d along z,
// the "front" (where you sit / face it) is +z.
import type { ReactNode } from 'react'
import type { Furniture } from '../data/plan'
import { extraModel } from './FurnitureExtra'

interface BoxProps {
  p: [number, number, number]
  s: [number, number, number]
  c: string
  rough?: number
  metal?: number
}

function B({ p, s, c, rough = 0.8, metal = 0 }: BoxProps) {
  return (
    <mesh position={p}>
      <boxGeometry args={s} />
      <meshStandardMaterial color={c} roughness={rough} metalness={metal} />
    </mesh>
  )
}

function Cyl({ p, r, h, c, rough = 0.6 }: { p: [number, number, number]; r: [number, number]; h: number; c: string; rough?: number }) {
  return (
    <mesh position={p}>
      <cylinderGeometry args={[r[0], r[1], h, 24]} />
      <meshStandardMaterial color={c} roughness={rough} />
    </mesh>
  )
}

const WOOD = '#9a7350'
const DARK = '#2b2d30'
const WHITE = '#f2f0eb'
const FABRIC = '#8b8f8a'
const LINEN = '#e9e4da'

function model(f: Furniture): ReactNode {
  const [w, d] = f.size
  const h = f.height
  const c = f.color
  switch (f.kind) {
    case 'sofa':
      return (
        <>
          <B p={[0, 0.22, 0.05]} s={[w, 0.3, d - 0.1]} c={c ?? FABRIC} rough={1} />
          <B p={[0, 0.42, 0.08]} s={[w - 0.3, 0.12, d - 0.3]} c={c ?? '#9a9e98'} rough={1} />
          <B p={[0, h / 2 + 0.05, -d / 2 + 0.11]} s={[w, h - 0.1, 0.22]} c={c ?? FABRIC} rough={1} />
          <B p={[-w / 2 + 0.1, 0.32, 0]} s={[0.2, 0.5, d]} c={c ?? FABRIC} rough={1} />
          <B p={[w / 2 - 0.1, 0.32, 0]} s={[0.2, 0.5, d]} c={c ?? FABRIC} rough={1} />
          <B p={[0, 0.035, 0]} s={[w - 0.1, 0.07, d - 0.1]} c={DARK} />
        </>
      )
    case 'armchair':
      return (
        <>
          <B p={[0, 0.25, 0.04]} s={[w - 0.2, 0.3, d - 0.15]} c={c ?? '#b49a7a'} rough={1} />
          <B p={[0, h / 2 + 0.05, -d / 2 + 0.08]} s={[w, h - 0.1, 0.16]} c={c ?? '#b49a7a'} rough={1} />
          <B p={[-w / 2 + 0.08, 0.3, 0]} s={[0.16, 0.42, d]} c={c ?? '#b49a7a'} rough={1} />
          <B p={[w / 2 - 0.08, 0.3, 0]} s={[0.16, 0.42, d]} c={c ?? '#b49a7a'} rough={1} />
        </>
      )
    case 'coffeeTable':
      return (
        <>
          <B p={[0, h - 0.02, 0]} s={[w, 0.04, d]} c={c ?? '#5b4634'} rough={0.5} />
          <B p={[0, h / 2 - 0.02, 0]} s={[w - 0.2, h - 0.04, d - 0.2]} c={DARK} />
        </>
      )
    case 'tvUnit':
      return (
        <>
          <B p={[0, h / 2, 0]} s={[w, h, d]} c={c ?? WOOD} rough={0.6} />
          {/* screen on the wall behind */}
          <B p={[0, 1.25, -d / 2 + 0.03]} s={[1.45, 0.82, 0.04]} c="#0d0f12" rough={0.2} metal={0.3} />
        </>
      )
    case 'rug':
      return <B p={[0, h / 2, 0]} s={[w, h, d]} c={c ?? '#cfc6b6'} rough={1} />
    case 'diningTable':
      return (
        <>
          <B p={[0, h - 0.02, 0]} s={[w, 0.04, d]} c={c ?? WOOD} rough={0.5} />
          {[-1, 1].map((sx) => [-1, 1].map((sz) => <B key={`${sx}${sz}`} p={[sx * (w / 2 - 0.08), (h - 0.04) / 2, sz * (d / 2 - 0.08)]} s={[0.05, h - 0.04, 0.05]} c={DARK} />))}
        </>
      )
    case 'chair':
      return (
        <>
          <B p={[0, 0.45, 0]} s={[w, 0.04, d]} c={c ?? WOOD} />
          <B p={[0, 0.68, -d / 2 + 0.02]} s={[w, 0.44, 0.03]} c={c ?? WOOD} />
          {[-1, 1].map((sx) => [-1, 1].map((sz) => <B key={`${sx}${sz}`} p={[sx * (w / 2 - 0.03), 0.22, sz * (d / 2 - 0.03)]} s={[0.03, 0.44, 0.03]} c={DARK} />))}
        </>
      )
    case 'counter':
    case 'island':
      return (
        <>
          <B p={[0, (h - 0.04) / 2 + 0.05, 0]} s={[w, h - 0.09, d - 0.02]} c={c ?? (f.kind === 'island' ? '#3c4a44' : WHITE)} rough={0.5} />
          <B p={[0, 0.025, 0.03]} s={[w, 0.05, d - 0.1]} c={DARK} />
          <B p={[0, h - 0.02, 0]} s={[w + 0.02, 0.04, d + 0.02]} c="#d9d6cf" rough={0.25} />
          {f.kind === 'counter' && (
            <>
              {/* sink, cooktop and wall cabinets */}
              {/* GUESS: positions tuned to the demo kitchen so the cabinets clear the window. */}
              <B p={[0.3, h + 0.001, 0]} s={[0.7, 0.004, 0.42]} c="#9aa0a5" metal={0.8} rough={0.3} />
              <B p={[-1.25, h + 0.001, 0]} s={[0.6, 0.004, 0.5]} c="#111" rough={0.2} />
              <B p={[-1.25, 1.95, -d / 2 + 0.18]} s={[1.1, 0.7, 0.35]} c={WHITE} rough={0.5} />
              <B p={[1.525, 1.95, -d / 2 + 0.18]} s={[0.55, 0.7, 0.35]} c={WHITE} rough={0.5} />
            </>
          )}
        </>
      )
    case 'fridge':
      return <B p={[0, h / 2, 0]} s={[w, h, d]} c={c ?? '#c9ccce'} metal={0.5} rough={0.35} />
    case 'bed':
      return (
        <>
          <B p={[0, 0.17, 0]} s={[w, 0.26, d]} c={c ?? '#6d5a48'} />
          <B p={[0, 0.4, 0.02]} s={[w - 0.06, 0.2, d - 0.08]} c={LINEN} rough={1} />
          <B p={[0, 0.52, 0.25]} s={[w - 0.04, 0.05, d * 0.6]} c={c ? c : '#7e8f9a'} rough={1} />
          <B p={[0, 0.58, -d / 2 + 0.3]} s={[w - 0.3, 0.12, 0.38]} c="#ffffff" rough={1} />
          <B p={[0, 0.6, -d / 2 + 0.04]} s={[w + 0.06, 1.0, 0.08]} c={c ?? '#6d5a48'} />
        </>
      )
    case 'nightstand':
      return (
        <>
          <B p={[0, h / 2, 0]} s={[w, h, d]} c={c ?? WOOD} />
          <Cyl p={[0, h + 0.2, 0]} r={[0.09, 0.12]} h={0.28} c="#efe6d2" />
          <pointLight position={[0, h + 0.3, 0]} intensity={0.25} distance={2.2} color="#ffd9a8" />
        </>
      )
    case 'wardrobe':
      return (
        <>
          <B p={[0, h / 2, 0]} s={[w, h, d]} c={c ?? '#ece8e0'} rough={0.6} />
          {Array.from({ length: Math.max(2, Math.round(w / 0.6)) - 1 }, (_, i) => {
            const n = Math.max(2, Math.round(w / 0.6))
            return <B key={i} p={[-w / 2 + ((i + 1) * w) / n, h / 2, d / 2 + 0.002]} s={[0.006, h - 0.04, 0.004]} c="#b8b2a8" />
          })}
        </>
      )
    case 'desk':
      return (
        <>
          <B p={[0, h - 0.02, 0]} s={[w, 0.04, d]} c={c ?? WOOD} rough={0.5} />
          <B p={[-w / 2 + 0.02, (h - 0.04) / 2, 0]} s={[0.04, h - 0.04, d]} c={DARK} />
          <B p={[w / 2 - 0.02, (h - 0.04) / 2, 0]} s={[0.04, h - 0.04, d]} c={DARK} />
          <B p={[0, h + 0.18, -d / 2 + 0.12]} s={[0.55, 0.33, 0.02]} c="#15181b" rough={0.3} />
        </>
      )
    case 'bathtub':
      return (
        <>
          <B p={[0, h / 2, 0]} s={[w, h, d]} c={c ?? WHITE} rough={0.25} />
          <B p={[0, h - 0.06, 0]} s={[w - 0.12, 0.13, d - 0.12]} c="#cfe0e6" rough={0.1} />
        </>
      )
    case 'vanity':
      return (
        <>
          <B p={[0, h / 2 + 0.1, 0]} s={[w, h - 0.2, d]} c={c ?? WOOD} />
          <B p={[0, h - 0.01, 0]} s={[w, 0.03, d]} c={WHITE} rough={0.2} />
          <B p={[0, 1.45, -d / 2 + 0.02]} s={[w * 0.8, 0.8, 0.02]} c="#c8d6dd" metal={0.9} rough={0.05} />
        </>
      )
    case 'toilet':
      return (
        <>
          <Cyl p={[0, 0.2, 0.07]} r={[0.18, 0.14]} h={0.4} c={WHITE} rough={0.25} />
          <B p={[0, 0.58, -d / 2 + 0.1]} s={[w, 0.4, 0.18]} c={WHITE} rough={0.25} />
        </>
      )
    case 'plant':
      return (
        <>
          <Cyl p={[0, 0.2, 0]} r={[w * 0.38, w * 0.3]} h={0.4} c="#c7b8a3" />
          <mesh position={[0, 0.4 + (h - 0.4) / 2, 0]}>
            <icosahedronGeometry args={[(h - 0.4) / 2, 1]} />
            <meshStandardMaterial color="#4f6b45" roughness={1} flatShading />
          </mesh>
        </>
      )
    case 'bench':
      return (
        <>
          <B p={[0, h - 0.03, 0]} s={[w, 0.06, d]} c={c ?? '#a07a55'} />
          <B p={[-w / 2 + 0.1, (h - 0.06) / 2, 0]} s={[0.06, h - 0.06, d]} c={DARK} />
          <B p={[w / 2 - 0.1, (h - 0.06) / 2, 0]} s={[0.06, h - 0.06, d]} c={DARK} />
        </>
      )
    case 'shelf':
      return (
        <>
          <B p={[0, h / 2, -d / 2 + 0.01]} s={[w, h, 0.02]} c={c ?? WOOD} />
          {Array.from({ length: Math.max(2, Math.round(h / 0.4)) + 1 }, (_, i) => {
            const y = (i * h) / Math.max(2, Math.round(h / 0.4))
            return <B key={i} p={[0, Math.min(y, h - 0.015) + 0.015, 0]} s={[w, 0.03, d]} c={c ?? WOOD} />
          })}
        </>
      )
    default:
      return extraModel(f)
  }
}

export function FurnitureModel({ f }: { f: Furniture }) {
  return (
    <group position={[f.at[0], 0, f.at[1]]} rotation={[0, ((f.turn ?? 0) * Math.PI) / 2, 0]}>
      {model(f)}
    </group>
  )
}
