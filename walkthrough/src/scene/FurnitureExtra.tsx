// Models for the furniture the assistant can add on top of the generator's set (lamps, bookcases,
// piano, crib…). Same local frame and building kit as FurnitureModel: width w along x, depth d
// along z, front (where you stand to use it) +z, origin on the floor. f.color tints the main
// fabric or body, so "make the armchair red" shows.
import type { ReactNode } from 'react'
import type { Furniture } from '../data/plan'
import { Ball, Cushion, Leg, Legs, M, mat, RBox } from './kit'

const OAK = '#e8d3b8'
const WALNUT = '#8a6a50'

/** A lampshade that glows, with a soft light under it. */
function Shade({ y, r, h }: { y: number; r: [number, number]; h: number }) {
  return (
    <>
      <mesh position={[0, y, 0]} material={mat({ color: '#f4ead8', emissive: '#ffd9a0', emissiveIntensity: 0.6, rough: 1, side: 'double' })} castShadow>
        <cylinderGeometry args={[r[0], r[1], h, 32, 1, true]} />
      </mesh>
      <pointLight position={[0, y - h * 0.2, 0]} intensity={0.4} distance={3} decay={2} color="#ffd2a0" />
    </>
  )
}

/** Doors or drawers as shallow grooves on a cabinet front, with small brass pulls. */
function Fronts({ w, h, y0, d, cols, rows }: { w: number; h: number; y0: number; d: number; cols: number; rows: number }) {
  const out: ReactNode[] = []
  const line = M.matte('#bdb5a8')
  for (let i = 1; i < cols; i++) out.push(<RBox key={`c${i}`} p={[-w / 2 + (w / cols) * i, y0 + h / 2, d / 2 + 0.001]} s={[0.004, h - 0.03, 0.004]} r={0} m={line} shadow={false} />)
  for (let j = 1; j < rows; j++) out.push(<RBox key={`r${j}`} p={[0, y0 + (h / rows) * j, d / 2 + 0.001]} s={[w - 0.03, 0.004, 0.004]} r={0} m={line} shadow={false} />)
  for (let i = 0; i < cols; i++)
    for (let j = 0; j < rows; j++)
      out.push(<Ball key={`k${i}${j}`} p={[-w / 2 + (w / cols) * (i + 0.5), y0 + (h / rows) * (j + 0.5) + (rows === 1 ? h * 0.25 : 0), d / 2 + 0.012]} r={0.012} m={M.brass()} shadow={false} />)
  return <>{out}</>
}

export function extraModel(f: Furniture): ReactNode {
  const [w, d] = f.size
  const h = f.height
  const c = f.color
  switch (f.kind) {
    case 'lamp': {
      // `height` is the top of the lamp; it may stand on a sideboard, desk or dresser.
      const base = Math.max(0, h - 0.55)
      return (
        <group position={[0, base, 0]}>
          <Ball p={[0, 0.12, 0]} r={0.1} scale={[1, 1.25, 1]} m={M.ceramic(c ?? '#d9cfc0')} />
          <Leg p={[0, 0.3, 0]} h={0.14} r0={0.008} m={M.brass()} />
          <Shade y={0.43} r={[0.12, 0.16]} h={0.22} />
        </group>
      )
    }
    case 'floorLamp':
      return (
        <>
          <Leg p={[0, 0.012, 0]} h={0.024} r0={0.15} r1={0.16} m={M.metal('#2a2c2f')} seg={32} />
          <Leg p={[0, (h - 0.28) / 2, 0]} h={h - 0.28} r0={0.012} r1={0.012} m={c ? M.metal(c) : M.brass()} />
          <Shade y={h - 0.15} r={[0.17, 0.22]} h={0.3} />
        </>
      )
    case 'bookcase': {
      const rows = Math.max(3, Math.round(h / 0.38))
      const frame = M.oiledWood(c ?? OAK)
      const books = ['#7d4b3a', '#3e5a6b', '#c9b38a', '#5b6b4a', '#a0463c', '#2f3b4f', '#d8cfc0']
      return (
        <>
          <RBox p={[0, h / 2, -d / 2 + 0.01]} s={[w, h, 0.02]} m={frame} />
          <RBox p={[-w / 2 + 0.012, h / 2, 0]} s={[0.024, h, d]} m={frame} />
          <RBox p={[w / 2 - 0.012, h / 2, 0]} s={[0.024, h, d]} m={frame} />
          {Array.from({ length: rows + 1 }, (_, i) => (
            <RBox key={`s${i}`} p={[0, Math.min((i * h) / rows, h - 0.012) + 0.012, 0]} s={[w - 0.02, 0.024, d]} m={frame} />
          ))}
          {Array.from({ length: rows }, (_, i) =>
            Array.from({ length: Math.floor((w - 0.1) / 0.075) }, (_, j) => {
              // Leave gaps and vary heights, so the shelves look lived in.
              if ((i * 5 + j * 3) % 9 === 0 || (j > 4 && j < 7 && i % 2)) return null
              const bh = 0.2 + ((i * 7 + j * 3) % 5) * 0.022
              return <RBox key={`b${i}-${j}`} p={[-w / 2 + 0.07 + j * 0.075, (i * h) / rows + 0.024 + bh / 2, 0.01]} s={[0.06, bh, d - 0.1]} r={0.004} m={M.matte(books[(i * 3 + j) % books.length])} />
            }),
          )}
        </>
      )
    }
    case 'sideboard':
    case 'dresser': {
      const body = f.kind === 'sideboard' ? M.oiledWood(c ?? WALNUT) : M.lacquer(c ?? '#efece6')
      const legH = 0.14
      return (
        <>
          <RBox p={[0, legH + (h - legH) / 2, 0]} s={[w, h - legH, d]} r={0.01} m={body} />
          <Fronts w={w} h={h - legH - 0.02} y0={legH + 0.01} d={d} cols={f.kind === 'sideboard' ? 3 : 2} rows={f.kind === 'sideboard' ? 1 : 3} />
          <Legs w={w} d={d} h={legH} inset={0.07} r0={0.016} r1={0.01} m={M.oiledWood(OAK)} />
        </>
      )
    }
    case 'pouf':
      return <Cushion p={[0, h / 2, 0]} s={[w, h, d]} m={M.fabric(c ?? '#b9a48a')} />
    case 'sectional': {
      // Long seat along w; a chaise reaches forward on the +x end.
      const seat = 0.95
      const fab = M.fabric(c)
      const base = 0.12
      return (
        <>
          <RBox p={[0, base / 2 + 0.04, -d / 2 + seat / 2]} s={[w, base, seat]} m={fab} />
          <RBox p={[w / 2 - 0.45, base / 2 + 0.04, seat / 2]} s={[0.9, base, d - seat]} m={fab} />
          <Cushion p={[-0.45, 0.3, -d / 2 + seat / 2 + 0.1]} s={[w - 1.3, 0.18, seat - 0.2]} m={fab} />
          <Cushion p={[w / 2 - 0.45, 0.3, 0.05]} s={[0.86, 0.18, d - 0.3]} m={fab} />
          <Cushion p={[0, 0.55, -d / 2 + 0.13]} s={[w - 0.1, 0.5, 0.24]} m={fab} />
          <Cushion p={[-w / 2 + 0.11, 0.42, -d / 2 + seat / 2]} s={[0.22, 0.4, seat]} m={fab} />
          <Legs w={w} d={seat} h={0.04} inset={0.08} m={M.metal()} />
        </>
      )
    }
    case 'piano': {
      const black = mat({ color: c ?? '#0d0d0f', rough: 0.12, coat: 1 })
      const keys = Math.floor((w - 0.24) / 0.033)
      return (
        <>
          <RBox p={[0, h / 2 + 0.04, -d / 2 + 0.18]} s={[w, h - 0.08, 0.36]} r={0.012} m={black} />
          <RBox p={[0, 0.7, 0.04]} s={[w - 0.08, 0.08, 0.28]} m={black} />
          {/* keys: a white bed with the black keys in the usual 2 + 3 pattern */}
          <RBox p={[0, 0.747, 0.09]} s={[w - 0.2, 0.014, 0.15]} r={0.002} m={M.ceramic('#f7f5ef')} shadow={false} />
          {Array.from({ length: keys }, (_, i) =>
            [0, 1, 3, 4, 5].includes(i % 7) ? <RBox key={i} p={[-(w - 0.24) / 2 + (i + 1) * 0.033, 0.758, 0.06]} s={[0.016, 0.012, 0.09]} r={0.002} m={black} shadow={false} /> : null,
          )}
          <RBox p={[-w / 2 + 0.05, 0.33, 0.1]} s={[0.06, 0.66, 0.06]} m={black} />
          <RBox p={[w / 2 - 0.05, 0.33, 0.1]} s={[0.06, 0.66, 0.06]} m={black} />
          <group position={[0, 0, d / 2 + 0.3]}>
            <Cushion p={[0, 0.49, 0]} s={[0.75, 0.06, 0.34]} m={M.leather('#1b1b1d')} />
            <Legs w={0.75} d={0.34} h={0.46} inset={0.04} m={black} />
          </group>
        </>
      )
    }
    case 'crib': {
      const wood = M.lacquer(c ?? '#f3f1ec')
      const bars = Math.floor((w - 0.1) / 0.08)
      return (
        <>
          <Cushion p={[0, 0.36, 0]} s={[w - 0.08, 0.12, d - 0.06]} m={M.linen('#ffffff')} />
          {[-1, 1].map((s) => (
            <RBox key={`e${s}`} p={[(s * (w - 0.04)) / 2, h / 2, 0]} s={[0.04, h, d]} r={0.01} m={wood} />
          ))}
          {[-1, 1].flatMap((s) => [
            <RBox key={`t${s}`} p={[0, h - 0.02, (s * (d - 0.03)) / 2]} s={[w, 0.04, 0.03]} m={wood} />,
            <RBox key={`u${s}`} p={[0, 0.3, (s * (d - 0.03)) / 2]} s={[w, 0.04, 0.03]} m={wood} />,
            ...Array.from({ length: bars }, (_, i) => <Leg key={`r${s}${i}`} p={[-w / 2 + 0.09 + i * 0.08, 0.3 + (h - 0.32) / 2, (s * (d - 0.03)) / 2]} h={h - 0.32} r0={0.01} r1={0.01} m={wood} />),
          ])}
        </>
      )
    }
    case 'bunkBed': {
      const wood = M.oiledWood(c ?? OAK)
      return (
        <>
          {[0.32, 1.27].map((y, i) => (
            <group key={i}>
              <RBox p={[0, y, 0]} s={[w, 0.08, d]} m={wood} />
              <Cushion p={[0, y + 0.12, 0.02]} s={[w - 0.08, 0.16, d - 0.1]} m={M.linen()} />
              <Cushion p={[0, y + 0.24, -d / 2 + 0.3]} s={[w - 0.25, 0.1, 0.35]} m={M.linen('#ffffff')} />
              <Cushion p={[0, y + 0.22, 0.25]} s={[w - 0.06, 0.05, d * 0.55]} m={M.fabric(i ? '#7e8f9a' : '#b98b6e')} />
            </group>
          ))}
          {[-1, 1].flatMap((sx) => [-1, 1].map((sz) => <RBox key={`${sx}${sz}`} p={[sx * (w / 2 - 0.03), h / 2, sz * (d / 2 - 0.03)]} s={[0.06, h, 0.06]} m={wood} />))}
          <RBox p={[0, 1.55, d / 2 - 0.03]} s={[w, 0.06, 0.04]} m={wood} />
          <RBox p={[0, 1.55, -d / 2 + 0.03]} s={[w, 0.06, 0.04]} m={wood} />
          {[0.55, 0.85, 1.15].map((y) => (
            <RBox key={y} p={[w / 2 + 0.02, y, d / 2 - 0.4]} s={[0.04, 0.03, 0.42]} m={wood} />
          ))}
        </>
      )
    }
    case 'mirror':
      return (
        <>
          <RBox p={[0, h / 2, -d / 2 + 0.025]} s={[w, h, 0.03]} r={0.01} m={c ? M.matte(c) : M.brass()} />
          <RBox p={[0, h / 2, -d / 2 + 0.042]} s={[w - 0.07, h - 0.07, 0.006]} r={0.002} m={M.mirror()} shadow={false} />
        </>
      )
    case 'washer':
      return (
        <>
          <RBox p={[0, h / 2, 0]} s={[w, h, d]} r={0.02} m={M.lacquer(c ?? '#f4f4f2')} />
          <mesh position={[0, h * 0.44, d / 2 + 0.005]} rotation={[Math.PI / 2, 0, 0]} material={M.metal('#9aa0a5')}>
            <torusGeometry args={[0.19, 0.025, 12, 40]} />
          </mesh>
          <mesh position={[0, h * 0.44, d / 2 + 0.004]} rotation={[Math.PI / 2, 0, 0]} material={M.glass('#9fb6c2')}>
            <cylinderGeometry args={[0.18, 0.18, 0.01, 40]} />
          </mesh>
          <RBox p={[0, h - 0.07, d / 2 + 0.002]} s={[w - 0.05, 0.09, 0.006]} r={0.002} m={M.matte('#d9d6cf')} shadow={false} />
        </>
      )
    case 'sunLounger': {
      const frame = M.oiledWood('#c79d72')
      const fab = M.fabric(c ?? '#ece4d4')
      return (
        <>
          <RBox p={[0, 0.25, 0.2]} s={[w, 0.05, d - 0.55]} m={frame} />
          <Cushion p={[0, 0.3, 0.2]} s={[w - 0.06, 0.07, d - 0.6]} m={fab} />
          <group position={[0, 0.3, -d / 2 + 0.32]} rotation={[-0.7, 0, 0]}>
            <RBox p={[0, 0, -0.3]} s={[w, 0.05, 0.62]} m={frame} />
            <Cushion p={[0, 0.05, -0.3]} s={[w - 0.06, 0.07, 0.6]} m={fab} />
          </group>
          <Legs w={w} d={d} h={0.23} inset={0.06} r0={0.02} m={frame} />
        </>
      )
    }
    case 'grill': {
      const body = M.metal(c ?? '#26282a')
      return (
        <>
          <RBox p={[0, 0.5, 0]} s={[w * 0.7, 0.36, d]} r={0.03} m={body} />
          <RBox p={[w * 0.42, 0.78, 0]} s={[w * 0.16, 0.03, d - 0.05]} m={M.steel()} />
          <RBox p={[-w * 0.42, 0.78, 0]} s={[w * 0.16, 0.03, d - 0.05]} m={M.steel()} />
          <group position={[0, 0.7, -d / 2 + 0.05]} rotation={[-0.45, 0, 0]}>
            <RBox p={[0, 0.2, 0]} s={[w * 0.7, 0.4, 0.05]} r={0.02} m={body} />
          </group>
          <RBox p={[0, 0.12, 0]} s={[w * 0.66, 0.02, d - 0.1]} m={M.steel()} />
          <Legs w={w * 0.66} d={d - 0.04} h={0.33} inset={0.03} m={M.steel()} />
        </>
      )
    }
    case 'artwork': {
      // Hung on the wall it backs onto, centred at 1.5 m.
      const y = 1.5
      return (
        <>
          <RBox p={[0, y, -d / 2 + 0.02]} s={[w, h, 0.03]} r={0.004} m={M.oiledWood(WALNUT)} />
          <RBox p={[0, y, -d / 2 + 0.036]} s={[w - 0.08, h - 0.08, 0.004]} r={0} m={M.matte('#f4f1ea')} shadow={false} />
          <RBox p={[-w * 0.12, y + 0.02, -d / 2 + 0.04]} s={[w * 0.42, h * 0.55, 0.003]} r={0} m={M.matte(c ?? '#c46a3c')} shadow={false} />
          <RBox p={[w * 0.18, y - 0.06, -d / 2 + 0.042]} s={[w * 0.3, h * 0.38, 0.003]} r={0} m={M.matte('#25365a')} shadow={false} />
          <Ball p={[w * 0.22, y + 0.12, -d / 2 + 0.043]} r={0.06} scale={[1, 1, 0.05]} m={M.matte('#d7a93b')} shadow={false} />
        </>
      )
    }
    case 'officeChair': {
      const fab = M.fabric(c ?? '#3a3c3f')
      return (
        <>
          {Array.from({ length: 5 }, (_, i) => {
            const a = (i / 5) * Math.PI * 2
            return (
              <group key={i}>
                <RBox p={[Math.sin(a) * 0.14, 0.05, Math.cos(a) * 0.14]} s={[0.04, 0.03, 0.28]} rot={[0, a, 0]} m={M.metal()} />
                <Ball p={[Math.sin(a) * 0.27, 0.025, Math.cos(a) * 0.27]} r={0.025} m={M.matte('#1d1e20')} />
              </group>
            )
          })}
          <Leg p={[0, 0.27, 0]} h={0.42} r0={0.025} r1={0.025} m={M.steel()} />
          <Cushion p={[0, 0.5, 0.03]} s={[0.5, 0.08, 0.48]} m={fab} />
          <Cushion p={[0, 0.82, -0.22]} s={[0.46, 0.5, 0.07]} m={fab} />
        </>
      )
    }
    default:
      return <RBox p={[0, h / 2, 0]} s={[w, h, d]} r={0.02} m={M.matte(c ?? '#d6d0c6')} />
  }
}
