// Models for the furniture the assistant can add on top of the generator's set (lamps, bookcases,
// piano, crib…). Same local frame as FurnitureModel: width w along x, depth d along z, the front
// (where you stand to use it) is +z, origin on the floor. Built from simple shapes for now; the
// rendering pass swaps in the shared detailed kit.
import type { ReactNode } from 'react'
import type { Furniture } from '../data/plan'

type V3 = [number, number, number]

function B({ p, s, c, rough = 0.8, metal = 0 }: { p: V3; s: V3; c: string; rough?: number; metal?: number }) {
  return (
    <mesh position={p}>
      <boxGeometry args={s} />
      <meshStandardMaterial color={c} roughness={rough} metalness={metal} />
    </mesh>
  )
}

function Cyl({ p, r, h, c, rough = 0.6, metal = 0, seg = 24 }: { p: V3; r: [number, number]; h: number; c: string; rough?: number; metal?: number; seg?: number }) {
  return (
    <mesh position={p}>
      <cylinderGeometry args={[r[0], r[1], h, seg]} />
      <meshStandardMaterial color={c} roughness={rough} metalness={metal} />
    </mesh>
  )
}

const WOOD = '#9a7350'
const DARK = '#2b2d30'
const WHITE = '#f2f0eb'
const FABRIC = '#8b8f8a'
const SHADE = '#f3ead8'
const METAL = '#3a3d40'

/** A glowing lampshade with a soft light under it. */
function Shade({ y, r, h }: { y: number; r: [number, number]; h: number }) {
  return (
    <>
      <mesh position={[0, y, 0]}>
        <cylinderGeometry args={[r[0], r[1], h, 28, 1, true]} />
        <meshStandardMaterial color={SHADE} emissive="#ffdcae" emissiveIntensity={0.55} roughness={1} side={2} />
      </mesh>
      <pointLight position={[0, y - h * 0.2, 0]} intensity={0.35} distance={3} decay={1.6} color="#ffd9a8" />
    </>
  )
}

function legs4(w: number, d: number, h: number, inset = 0.05, t = 0.04, c = DARK) {
  return [-1, 1].flatMap((sx) => [-1, 1].map((sz) => <B key={`${sx}${sz}`} p={[sx * (w / 2 - inset), h / 2, sz * (d / 2 - inset)]} s={[t, h, t]} c={c} />))
}

export function extraModel(f: Furniture): ReactNode {
  const [w, d] = f.size
  const h = f.height
  const c = f.color
  switch (f.kind) {
    case 'lamp': {
      // `height` is the top of the lamp; it may stand on a nightstand or sideboard.
      const base = Math.max(0, h - 0.55)
      return (
        <group position={[0, base, 0]}>
          <Cyl p={[0, 0.02, 0]} r={[0.08, 0.09]} h={0.04} c={c ?? '#c9b79c'} rough={0.4} />
          <Cyl p={[0, 0.17, 0]} r={[0.012, 0.012]} h={0.28} c={METAL} metal={0.6} rough={0.3} />
          <Shade y={0.42} r={[0.11, 0.16]} h={0.22} />
        </group>
      )
    }
    case 'floorLamp':
      return (
        <>
          <Cyl p={[0, 0.015, 0]} r={[0.16, 0.17]} h={0.03} c={METAL} metal={0.6} rough={0.35} />
          <Cyl p={[0, (h - 0.3) / 2, 0]} r={[0.014, 0.014]} h={h - 0.3} c={c ?? METAL} metal={0.6} rough={0.35} />
          <Shade y={h - 0.15} r={[0.16, 0.2]} h={0.3} />
        </>
      )
    case 'bookcase': {
      const rows = Math.max(3, Math.round(h / 0.38))
      const books = ['#7d4b3a', '#3e5a6b', '#c9b38a', '#5b6b4a', '#a0463c', '#2f3b4f', '#d8cfc0']
      return (
        <>
          <B p={[0, h / 2, -d / 2 + 0.01]} s={[w, h, 0.02]} c={c ?? WOOD} />
          <B p={[-w / 2 + 0.015, h / 2, 0]} s={[0.03, h, d]} c={c ?? WOOD} />
          <B p={[w / 2 - 0.015, h / 2, 0]} s={[0.03, h, d]} c={c ?? WOOD} />
          {Array.from({ length: rows + 1 }, (_, i) => (
            <B key={`s${i}`} p={[0, Math.min((i * h) / rows, h - 0.015) + 0.015, 0]} s={[w, 0.03, d]} c={c ?? WOOD} />
          ))}
          {Array.from({ length: rows }, (_, i) =>
            Array.from({ length: Math.floor((w - 0.1) / 0.09) }, (_, j) => {
              const bh = 0.22 + ((i * 7 + j * 3) % 5) * 0.025
              // Leave gaps so the shelves don't look stuffed.
              if ((i + j * 5) % 7 === 0) return null
              return <B key={`b${i}-${j}`} p={[-w / 2 + 0.08 + j * 0.09, (i * h) / rows + 0.03 + bh / 2, 0]} s={[0.07, bh, d - 0.08]} c={books[(i * 3 + j) % books.length]} rough={0.9} />
            }),
          )}
        </>
      )
    }
    case 'sideboard':
    case 'dresser':
      return (
        <>
          <B p={[0, (h - 0.12) / 2 + 0.12, 0]} s={[w, h - 0.12, d]} c={c ?? (f.kind === 'sideboard' ? '#6b4a33' : WHITE)} rough={0.6} />
          {legs4(w, d, 0.12, 0.06, 0.03)}
          {Array.from({ length: f.kind === 'dresser' ? 3 : 1 }, (_, i) => {
            const rows = f.kind === 'dresser' ? 3 : 1
            const hh = (h - 0.16) / rows
            return <B key={i} p={[0, 0.14 + hh * (i + 0.5), d / 2 + 0.003]} s={[w - 0.04, hh - 0.02, 0.006]} c="#cfc8bc" />
          })}
          {Array.from({ length: f.kind === 'sideboard' ? 3 : 0 }, (_, i) => (
            <B key={`d${i}`} p={[-w / 2 + (w / 3) * (i + 0.5), 0.12 + (h - 0.12) / 2, d / 2 + 0.004]} s={[0.006, h - 0.16, 0.006]} c="#2a201a" />
          ))}
        </>
      )
    case 'pouf':
      return <Cyl p={[0, h / 2, 0]} r={[w / 2, w / 2 - 0.02]} h={h} c={c ?? '#b9a48a'} rough={1} seg={32} />
    case 'sectional': {
      // Long seat along w; a chaise sticks forward on the +x end.
      const seat = 0.95
      const fab = c ?? FABRIC
      return (
        <>
          <B p={[0, 0.22, -d / 2 + seat / 2]} s={[w, 0.3, seat]} c={fab} rough={1} />
          <B p={[w / 2 - 0.45, 0.22, seat / 2]} s={[0.9, 0.3, d - seat]} c={fab} rough={1} />
          <B p={[0, 0.42, -d / 2 + seat / 2 + 0.08]} s={[w - 0.3, 0.12, seat - 0.3]} c="#9a9e98" rough={1} />
          <B p={[w / 2 - 0.5, 0.42, seat / 2]} s={[0.8, 0.12, d - seat]} c="#9a9e98" rough={1} />
          <B p={[0, h / 2 + 0.05, -d / 2 + 0.11]} s={[w, h - 0.1, 0.22]} c={fab} rough={1} />
          <B p={[-w / 2 + 0.1, 0.32, -d / 2 + seat / 2]} s={[0.2, 0.5, seat]} c={fab} rough={1} />
          <B p={[w / 2 - 0.1, 0.32, 0]} s={[0.2, 0.5, d]} c={fab} rough={1} />
        </>
      )
    }
    case 'piano':
      return (
        <>
          <B p={[0, h / 2 + 0.05, -d / 2 + 0.17]} s={[w, h - 0.1, 0.34]} c={c ?? '#121214'} rough={0.15} metal={0.1} />
          <B p={[0, 0.7, 0.05]} s={[w - 0.1, 0.08, 0.3]} c={c ?? '#121214'} rough={0.15} metal={0.1} />
          <B p={[0, 0.745, 0.08]} s={[w - 0.2, 0.012, 0.15]} c={WHITE} rough={0.3} />
          <B p={[0, 0.3, 0.12]} s={[0.07, 0.6, 0.07]} c="#121214" rough={0.2} />
          <B p={[-w / 2 + 0.05, 0.33, 0.1]} s={[0.06, 0.66, 0.06]} c="#121214" rough={0.2} />
          <B p={[w / 2 - 0.05, 0.33, 0.1]} s={[0.06, 0.66, 0.06]} c="#121214" rough={0.2} />
          {/* bench */}
          <B p={[0, 0.48, d / 2 + 0.28]} s={[0.75, 0.05, 0.35]} c="#121214" rough={0.2} />
          {legs4(0.75, 0.35, 0.46, 0.04, 0.035, '#121214').map((l, i) => (
            <group key={i} position={[0, 0, d / 2 + 0.28]}>
              {l}
            </group>
          ))}
        </>
      )
    case 'crib':
      return (
        <>
          <B p={[0, 0.35, 0]} s={[w - 0.04, 0.12, d - 0.04]} c="#ffffff" rough={1} />
          {[-1, 1].map((s) => (
            <B key={`e${s}`} p={[(s * (w - 0.04)) / 2, h / 2, 0]} s={[0.04, h, d]} c={c ?? WHITE} rough={0.6} />
          ))}
          {[-1, 1].flatMap((s) =>
            Array.from({ length: Math.floor(w / 0.09) }, (_, i) => (
              <B key={`r${s}${i}`} p={[-w / 2 + 0.06 + i * 0.09, 0.62, (s * (d - 0.02)) / 2]} s={[0.02, 0.5, 0.02]} c={c ?? WHITE} rough={0.6} />
            )),
          )}
          {[-1, 1].map((s) => (
            <B key={`t${s}`} p={[0, h - 0.02, (s * (d - 0.02)) / 2]} s={[w, 0.04, 0.03]} c={c ?? WHITE} rough={0.6} />
          ))}
        </>
      )
    case 'bunkBed':
      return (
        <>
          {[0.3, 1.25].map((y, i) => (
            <group key={i}>
              <B p={[0, y, 0]} s={[w, 0.1, d]} c={c ?? WOOD} />
              <B p={[0, y + 0.12, 0.02]} s={[w - 0.08, 0.15, d - 0.1]} c="#e9e4da" rough={1} />
              <B p={[0, y + 0.22, -d / 2 + 0.3]} s={[w - 0.25, 0.1, 0.35]} c="#ffffff" rough={1} />
            </group>
          ))}
          {[-1, 1].flatMap((sx) => [-1, 1].map((sz) => <B key={`${sx}${sz}`} p={[sx * (w / 2 - 0.03), h / 2, sz * (d / 2 - 0.03)]} s={[0.06, h, 0.06]} c={c ?? WOOD} />))}
          <B p={[0, 1.55, d / 2 - 0.03]} s={[w, 0.06, 0.04]} c={c ?? WOOD} />
          {/* ladder */}
          {[0.5, 0.8, 1.1].map((y) => (
            <B key={y} p={[w / 2 + 0.02, y, d / 2 - 0.35]} s={[0.04, 0.03, 0.4]} c={c ?? WOOD} />
          ))}
        </>
      )
    case 'mirror':
      return (
        <>
          <B p={[0, h / 2, -d / 2 + 0.03]} s={[w, h, 0.03]} c={c ?? '#b89a6a'} rough={0.4} metal={0.4} />
          <B p={[0, h / 2, -d / 2 + 0.05]} s={[w - 0.08, h - 0.08, 0.01]} c="#dfe8ec" rough={0.02} metal={1} />
        </>
      )
    case 'washer':
      return (
        <>
          <B p={[0, h / 2, 0]} s={[w, h, d]} c={c ?? WHITE} rough={0.35} />
          <mesh position={[0, h * 0.45, d / 2 + 0.005]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.2, 0.2, 0.02, 32]} />
            <meshStandardMaterial color="#9fb3bd" roughness={0.1} metalness={0.3} />
          </mesh>
          <B p={[0, h - 0.06, d / 2 + 0.002]} s={[w - 0.04, 0.08, 0.004]} c="#d9d6cf" />
        </>
      )
    case 'sunLounger':
      return (
        <>
          <B p={[0, 0.3, 0.15]} s={[w, 0.06, d - 0.5]} c={c ?? '#e8e1d2'} rough={1} />
          <mesh position={[0, 0.48, -d / 2 + 0.3]} rotation={[-0.75, 0, 0]}>
            <boxGeometry args={[w, 0.06, 0.65]} />
            <meshStandardMaterial color={c ?? '#e8e1d2'} roughness={1} />
          </mesh>
          <B p={[0, 0.22, 0]} s={[w + 0.04, 0.05, d]} c="#a07a55" />
          {legs4(w, d, 0.2, 0.06, 0.05, '#a07a55')}
        </>
      )
    case 'grill':
      return (
        <>
          <B p={[0, 0.45, 0]} s={[w, 0.7, d]} c={c ?? '#2d2f31'} rough={0.4} metal={0.5} />
          <B p={[0, 0.82, 0]} s={[w - 0.1, 0.04, d - 0.1]} c="#151617" rough={0.6} metal={0.7} />
          <mesh position={[0, 0.85, -d / 2 + 0.05]} rotation={[-0.35, 0, 0]}>
            <boxGeometry args={[w * 0.7, 0.45, 0.04]} />
            <meshStandardMaterial color="#2d2f31" roughness={0.4} metalness={0.6} />
          </mesh>
          {legs4(w, d, 0.1, 0.06, 0.05)}
        </>
      )
    case 'artwork': {
      // Hung on the wall it backs onto, centred at 1.5 m.
      const y = 1.5
      return (
        <>
          <B p={[0, y, -d / 2 + 0.02]} s={[w, h, 0.03]} c="#1e1e1e" rough={0.5} />
          <B p={[0, y, -d / 2 + 0.036]} s={[w - 0.08, h - 0.08, 0.004]} c="#f4f1ea" rough={1} />
          <B p={[-w * 0.12, y + 0.02, -d / 2 + 0.04]} s={[w * 0.42, h * 0.55, 0.004]} c={c ?? '#c46a3c'} rough={1} />
          <B p={[w * 0.18, y - 0.06, -d / 2 + 0.041]} s={[w * 0.3, h * 0.38, 0.004]} c="#25365a" rough={1} />
        </>
      )
    }
    case 'officeChair':
      return (
        <>
          <Cyl p={[0, 0.04, 0]} r={[0.28, 0.28]} h={0.03} c={DARK} seg={5} />
          <Cyl p={[0, 0.25, 0]} r={[0.03, 0.03]} h={0.4} c={METAL} metal={0.6} rough={0.3} />
          <B p={[0, 0.48, 0.02]} s={[0.5, 0.08, 0.48]} c={c ?? DARK} rough={0.9} />
          <B p={[0, 0.8, -0.22]} s={[0.46, 0.5, 0.06]} c={c ?? DARK} rough={0.9} />
        </>
      )
    default:
      return <B p={[0, h / 2, 0]} s={[w, h, d]} c={c ?? '#c9c3b8'} />
  }
}
