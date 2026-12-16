// Furniture models, built in code from the shared kit (rounded boxes, cushions, tapered legs and
// real materials). Local frame: width w along x, depth d along z, the "front" (where you sit / face
// it) is +z, origin at the centre of the footprint on the floor. f.color tints the main body or
// fabric, which is what the assistant changes ("make the sofa green").
import { useMemo, type ReactNode } from 'react'
import { BufferGeometry, Color, Float32BufferAttribute, PlaneGeometry } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { rotOf, type Furniture } from '../data/plan'
import { extraModel } from './FurnitureExtra'
import { Ball, Cushion, Leg, Legs, M, mat, RBox } from './kit'

const OAK = '#ffffff' // timber texture as drawn
const WALNUT = '#7a5a45'
const BLACK_METAL = '#232527'
const SOFT_GREY = '#8d918c'

/** Painted cabinet with door fronts: shadow gaps between doors and a slim pull on each. */
function Cabinet({ w, h, d, y = 0, doors, m, pulls = 'bar', plinth = 0.08 }: { w: number; h: number; d: number; y?: number; doors: number; m: ReturnType<typeof M.lacquer>; pulls?: 'bar' | 'none'; plinth?: number }) {
  const dw = w / doors
  const gap = 0.003
  return (
    <group position={[0, y, 0]}>
      {plinth > 0 && <RBox p={[0, plinth / 2, -0.03]} s={[w - 0.02, plinth, d - 0.08]} r={0.002} m={mat({ color: '#2b2d30', rough: 0.7 })} />}
      <RBox p={[0, plinth + (h - plinth) / 2, -0.01]} s={[w, h - plinth, d - 0.02]} r={0.003} m={m} />
      {Array.from({ length: doors }, (_, i) => (
        <group key={i} position={[-w / 2 + dw * (i + 0.5), plinth + (h - plinth) / 2, d / 2 - 0.01]}>
          <RBox p={[0, 0, 0]} s={[dw - gap * 2, h - plinth - gap * 2, 0.018]} r={0.003} m={m} />
          {pulls === 'bar' && <RBox p={[(i % 2 ? -1 : 1) * (dw / 2 - 0.05), (h - plinth) / 2 - 0.12, 0.016]} s={[0.012, 0.16, 0.012]} r={0.005} m={M.steel()} shadow={false} />}
        </group>
      ))}
    </group>
  )
}

/** Mixer tap: round column with a curved spout, brushed steel. */
function Tap({ p, reach = 0.18 }: { p: [number, number, number]; reach?: number }) {
  return (
    <group position={p}>
      <Leg p={[0, 0.12, 0]} h={0.24} r0={0.014} r1={0.017} m={M.steel()} />
      <RBox p={[0, 0.24, reach / 2 - 0.01]} s={[0.022, 0.022, reach]} r={0.01} m={M.steel()} />
      <Leg p={[0, 0.225, reach - 0.015]} h={0.03} r0={0.011} m={M.steel()} />
    </group>
  )
}

/** Table lamp: ceramic base, linen drum shade that glows, and a little warm light. */
function TableLamp({ p, on = true }: { p: [number, number, number]; on?: boolean }) {
  return (
    <group position={p}>
      <Ball p={[0, 0.1, 0]} r={0.085} scale={[1, 1.2, 1]} m={M.ceramic('#d9cfc0')} />
      <Leg p={[0, 0.24, 0]} h={0.1} r0={0.008} m={M.brass()} />
      <mesh position={[0, 0.33, 0]} material={on ? mat({ color: '#f4ead8', emissive: '#ffd9a0', emissiveIntensity: 0.6, rough: 1, side: 'double' }) : M.linen()} castShadow>
        <cylinderGeometry args={[0.1, 0.13, 0.18, 32, 1, true]} />
      </mesh>
      {on && <pointLight position={[0, 0.3, 0]} intensity={0.35} distance={2.4} decay={2} color="#ffd2a0" />}
    </group>
  )
}

/** Leafy houseplant: curved leaves fanned out around a stem, built once and shared. */
let leafCluster: BufferGeometry | null = null
function leaves() {
  if (leafCluster) return leafCluster
  const parts: BufferGeometry[] = []
  const n = 26
  for (let k = 0; k < n; k++) {
    const len = 0.32 + ((k * 37) % 11) / 40
    const leaf = new PlaneGeometry(len, 0.11, 5, 1)
    const pos = leaf.getAttribute('position')
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) + len / 2
      const taper = Math.sin((x / len) * Math.PI) * 0.9 + 0.1
      pos.setXYZ(i, x, -0.9 * x * x + 0.55 * x, pos.getY(i) * taper)
    }
    const tilt = 0.35 + ((k * 53) % 7) / 10
    leaf.rotateZ(tilt).rotateY((k / n) * Math.PI * 2 * 2.618).translate(0, 0.05 + ((k * 29) % 13) / 30, 0)
    const g = leaf.toNonIndexed()
    const c = new Color('#ffffff').multiplyScalar(0.75 + ((k * 17) % 10) / 40)
    const col = new Float32Array(g.getAttribute('position').count * 3).map((_, i) => [c.r, c.g, c.b][i % 3])
    g.setAttribute('color', new Float32BufferAttribute(col, 3))
    parts.push(g)
  }
  leafCluster = mergeGeometries(parts)
  leafCluster.computeVertexNormals()
  return leafCluster
}

function Plant({ w, h }: { w: number; h: number }) {
  const geo = useMemo(() => leaves(), [])
  const foliage = useMemo(() => {
    const m = mat({ color: '#56794a', rough: 0.6, side: 'double' }).clone()
    ;(m as unknown as { vertexColors: boolean }).vertexColors = true
    return m
  }, [])
  const pot = Math.min(0.4, h * 0.3)
  const scale = (h - pot) / 0.75
  return (
    <>
      <Leg p={[0, pot / 2, 0]} h={pot} r0={w * 0.36} r1={w * 0.28} seg={32} m={M.ceramic('#cfc4b4')} />
      <Leg p={[0, pot - 0.02, 0]} h={0.02} r0={w * 0.33} seg={32} m={mat({ color: '#3b2d22', rough: 1 })} shadow={false} />
      <mesh geometry={geo} material={foliage} position={[0, pot - 0.02, 0]} scale={[scale * (w / 0.5), scale, scale * (w / 0.5)]} castShadow />
    </>
  )
}

function model(f: Furniture): ReactNode {
  const [w, d] = f.size
  const h = f.height
  const c = f.color
  switch (f.kind) {
    case 'sofa':
    case 'armchair': {
      const fab = M.fabric(c ?? (f.kind === 'sofa' ? SOFT_GREY : '#b49a7a'))
      const arm = f.kind === 'sofa' ? 0.2 : 0.16
      const legH = 0.1
      const seatTop = 0.44
      const seats = f.kind === 'sofa' ? Math.max(2, Math.round((w - 2 * arm) / 0.75)) : 1
      const sw = (w - 2 * arm) / seats
      const backD = 0.2
      return (
        <>
          <Legs w={w} d={d} h={legH} inset={0.07} r0={0.02} r1={0.014} m={M.wood(WALNUT)} />
          {/* Frame: base, back and arms, all padded. */}
          <RBox p={[0, legH + 0.13, 0]} s={[w, 0.26, d]} r={0.05} m={fab} />
          <Cushion p={[0, (legH + 0.2 + h) / 2, -d / 2 + backD / 2]} s={[w, h - legH - 0.2, backD]} m={fab} />
          {[-1, 1].map((sx) => (
            <Cushion key={sx} p={[sx * (w / 2 - arm / 2), legH + 0.27, 0.01]} s={[arm, 0.54 - legH + 0.12, d - 0.02]} m={fab} />
          ))}
          {/* Seat and back cushions. */}
          {Array.from({ length: seats }, (_, i) => {
            const x = -w / 2 + arm + sw * (i + 0.5)
            return (
              <group key={i}>
                <Cushion p={[x, seatTop - 0.07, backD / 2 + 0.01]} s={[sw - 0.01, 0.15, d - backD - 0.02]} m={fab} />
                <Cushion p={[x, seatTop + (h - seatTop) / 2 + 0.02, -d / 2 + backD + 0.07]} s={[sw - 0.02, h - seatTop - 0.02, 0.16]} m={fab} rot={[-0.14, 0, 0]} />
              </group>
            )
          })}
          {f.kind === 'sofa' && (
            <>
              <Cushion p={[-w / 2 + arm + 0.22, seatTop + 0.18, -d / 2 + backD + 0.2]} s={[0.42, 0.4, 0.13]} m={M.linen('#d8cbb4')} rot={[-0.25, 0.35, 0.1]} />
              <Cushion p={[w / 2 - arm - 0.22, seatTop + 0.18, -d / 2 + backD + 0.2]} s={[0.42, 0.4, 0.13]} m={M.fabric('#b98a5e')} rot={[-0.25, -0.35, -0.1]} />
            </>
          )}
        </>
      )
    }
    case 'coffeeTable':
      return (
        <>
          <RBox p={[0, h - 0.018, 0]} s={[w, 0.036, d]} r={0.012} m={M.oiledWood(c ?? WALNUT)} />
          <RBox p={[0, 0.12, 0]} s={[w - 0.12, 0.02, d - 0.12]} r={0.006} m={M.oiledWood(c ?? WALNUT)} />
          <Legs w={w} d={d} h={h - 0.036} inset={0.05} r0={0.016} r1={0.012} m={M.metal(BLACK_METAL)} />
          {/* A couple of books and a bowl. */}
          <RBox p={[-w * 0.2, h + 0.012, 0.02]} s={[0.24, 0.024, 0.17]} r={0.003} m={mat({ color: '#d8d0c0', rough: 0.8 })} />
          <RBox p={[-w * 0.2, h + 0.034, 0.01]} s={[0.21, 0.02, 0.15]} r={0.003} m={mat({ color: '#2f4b5a', rough: 0.8 })} rot={[0, 0.2, 0]} />
          <Ball p={[w * 0.22, h + 0.03, -0.03]} r={0.09} scale={[1, 0.35, 1]} m={M.ceramic('#efe9de')} />
        </>
      )
    case 'tvUnit':
      return (
        <>
          <Cabinet w={w} h={h} d={d} doors={Math.max(2, Math.round(w / 0.6))} m={M.wood(c ?? OAK)} pulls="none" plinth={0.04} />
          {/* Wall-mounted screen behind, with a thin bezel. */}
          <RBox p={[0, 1.25, -d / 2 + 0.025]} s={[1.45, 0.83, 0.03]} r={0.006} m={M.metal('#1a1b1d')} />
          <RBox p={[0, 1.25, -d / 2 + 0.041]} s={[1.43, 0.81, 0.002]} r={0} m={M.screen()} shadow={false} />
        </>
      )
    case 'rug':
      return <RBox p={[0, h / 2, 0]} s={[w, Math.max(h, 0.012), d]} r={0.005} m={mat({ color: c ?? '#cfc6b6', surface: 'fabric', rough: 1, relief: 1.6 })} shadow={false} />
    case 'diningTable':
      return (
        <>
          <RBox p={[0, h - 0.02, 0]} s={[w, 0.04, d]} r={0.012} m={M.oiledWood(c ?? OAK)} />
          <RBox p={[0, h - 0.07, 0]} s={[w - 0.2, 0.06, d - 0.2]} r={0.004} m={M.wood(c ?? OAK)} />
          {[-1, 1].map((sx) =>
            [-1, 1].map((sz) => <Leg key={`${sx}${sz}`} p={[sx * (w / 2 - 0.1), (h - 0.04) / 2, sz * (d / 2 - 0.1)]} h={h - 0.04} r0={0.028} r1={0.018} m={M.wood(c ?? OAK)} />),
          )}
        </>
      )
    case 'chair':
      return (
        <>
          <RBox p={[0, 0.45, 0.01]} s={[w, 0.03, d - 0.02]} r={0.012} m={M.oiledWood(c ?? OAK)} />
          <Cushion p={[0, 0.48, 0.03]} s={[w - 0.05, 0.04, d - 0.08]} m={M.fabric('#c9bda8')} />
          <RBox p={[0, 0.74, -d / 2 + 0.03]} s={[w - 0.02, 0.16, 0.022]} r={0.01} m={M.oiledWood(c ?? OAK)} rot={[0.12, 0, 0]} />
          {[-1, 1].map((sx) => (
            <group key={sx}>
              <Leg p={[sx * (w / 2 - 0.035), 0.22, d / 2 - 0.04]} h={0.44} r0={0.016} r1={0.012} m={M.wood(c ?? OAK)} />
              <Leg p={[sx * (w / 2 - 0.035), 0.42, -d / 2 + 0.04]} h={0.84} r0={0.016} r1={0.013} m={M.wood(c ?? OAK)} />
            </group>
          ))}
        </>
      )
    case 'counter':
    case 'island': {
      const body = M.lacquer(c ?? (f.kind === 'island' ? '#3c4a44' : '#f1efea'))
      const top = M.stone()
      return (
        <>
          <Cabinet w={w} h={h - 0.04} d={d - 0.02} doors={Math.max(2, Math.round(w / 0.6))} m={body} plinth={0.1} />
          <RBox p={[0, h - 0.02, f.kind === 'island' ? 0 : 0.01]} s={[w + 0.02, 0.04, d + (f.kind === 'island' ? 0.04 : 0.02)]} r={0.004} m={top} />
          {f.kind === 'counter' && (
            <>
              {/* Sink, tap, cooktop, splashback and wall cabinets. */}
              {/* GUESS: positions tuned to the demo kitchen so the cabinets clear the window. */}
              <RBox p={[0.3, h + 0.001, 0.02]} s={[0.62, 0.004, 0.42]} r={0.002} m={M.steel()} shadow={false} />
              <RBox p={[0.3, h - 0.004, 0.02]} s={[0.56, 0.006, 0.36]} r={0.002} m={mat({ color: '#6f7377', rough: 0.35, metal: 0.9 })} shadow={false} />
              <Tap p={[0.3, h, -d / 2 + 0.07]} />
              <RBox p={[-1.25, h + 0.003, 0.02]} s={[0.6, 0.006, 0.5]} r={0.003} m={mat({ color: '#0c0d0e', rough: 0.08, coat: 1 })} shadow={false} />
              {[[-0.14, -0.1], [0.14, -0.1], [-0.14, 0.12], [0.14, 0.12]].map(([x, z], i) => (
                <mesh key={i} position={[-1.25 + x, h + 0.0065, 0.02 + z]} rotation={[-Math.PI / 2, 0, 0]} material={mat({ color: '#3a3c40', rough: 0.5 })}>
                  <ringGeometry args={[0.075, 0.082, 40]} />
                </mesh>
              ))}
              <RBox p={[0, h + 0.3, -d / 2 + 0.006]} s={[w, 0.6, 0.012]} r={0.002} m={M.ceramic('#f4f2ee')} />
              <Cabinet w={1.1} h={0.7} d={0.35} y={1.6} doors={2} m={body} plinth={0} />
              <group position={[1.525, 0, 0]}>
                <Cabinet w={0.55} h={0.7} d={0.35} y={1.6} doors={1} m={body} plinth={0} />
              </group>
            </>
          )}
          {f.kind === 'island' && (
            <>
              {/* Turned wooden bowl with fruit. */}
              <Leg p={[-w * 0.25, h + 0.045, 0]} h={0.09} r0={0.15} r1={0.08} seg={40} m={M.oiledWood(WALNUT)} />
              <Ball p={[-w * 0.25 - 0.04, h + 0.1, 0.02]} r={0.04} m={mat({ color: '#d8a23a', rough: 0.5 })} />
              <Ball p={[-w * 0.25 + 0.05, h + 0.1, -0.02]} r={0.04} m={mat({ color: '#8fae3c', rough: 0.5 })} />
              <Ball p={[-w * 0.25, h + 0.11, -0.05]} r={0.038} m={mat({ color: '#b8402e', rough: 0.45 })} />
            </>
          )}
        </>
      )
    }
    case 'fridge':
      return (
        <>
          <RBox p={[0, h / 2 + 0.01, 0]} s={[w, h - 0.02, d]} r={0.012} m={mat({ color: c ?? '#cfd2d3', rough: 0.32, metal: 0.45 })} />
          <RBox p={[0, h * 0.36, d / 2 + 0.001]} s={[w - 0.02, 0.004, 0.004]} r={0} m={mat({ color: '#1d1f21', rough: 0.8 })} shadow={false} />
          <RBox p={[w / 2 - 0.07, h * 0.62, d / 2 + 0.03]} s={[0.018, 0.5, 0.02]} r={0.008} m={M.steel()} />
          <RBox p={[w / 2 - 0.07, h * 0.24, d / 2 + 0.03]} s={[0.018, 0.3, 0.02]} r={0.008} m={M.steel()} />
        </>
      )
    case 'bed': {
      const fab = M.fabric(c ?? '#a59c90')
      return (
        <>
          <RBox p={[0, 0.2, 0]} s={[w, 0.26, d]} r={0.03} m={fab} />
          <Legs w={w} d={d} h={0.07} inset={0.08} r0={0.02} m={M.wood(WALNUT)} />
          <Cushion p={[0, 0.43, 0.02]} s={[w - 0.06, 0.22, d - 0.08]} m={M.linen('#f3f0ea')} />
          {/* Duvet folded back over the lower two thirds, with a throw at the foot. */}
          <Cushion p={[0, 0.55, 0.2]} s={[w - 0.02, 0.08, d * 0.66]} m={M.linen(c ? '#e9e4da' : '#dfe3e4')} />
          <Cushion p={[0, 0.6, d / 2 - 0.3]} s={[w + 0.02, 0.05, 0.42]} m={M.fabric('#7e8f9a')} />
          {[-1, 1].map((sx) => (
            <RBox key={sx} p={[sx * (w / 4 - 0.01), 0.69, -d / 2 + 0.27]} s={[w / 2 - 0.14, 0.42, 0.15]} r={0.07} m={M.linen('#ffffff')} rot={[-0.45, 0, 0]} />
          ))}
          <Cushion p={[0, 0.7, -d / 2 + 0.05]} s={[w + 0.08, 1.0, 0.1]} m={fab} />
        </>
      )
    }
    case 'nightstand':
      return (
        <>
          <RBox p={[0, h / 2 + 0.06, 0]} s={[w, h - 0.12, d]} r={0.008} m={M.wood(c ?? OAK)} />
          <RBox p={[0, h - 0.11, d / 2 + 0.002]} s={[w - 0.04, 0.12, 0.004]} r={0.002} m={M.wood(c ?? OAK)} />
          <RBox p={[0, h - 0.11, d / 2 + 0.012]} s={[0.12, 0.012, 0.016]} r={0.006} m={M.brass()} />
          <Legs w={w} d={d} h={0.12} inset={0.04} r0={0.012} m={M.metal(BLACK_METAL)} />
          <TableLamp p={[0, h, -0.02]} />
        </>
      )
    case 'wardrobe': {
      const n = Math.max(2, Math.round(w / 0.6))
      return <Cabinet w={w} h={h} d={d} doors={n} m={M.lacquer(c ?? '#ece8e0')} plinth={0.06} />
    }
    case 'desk':
      return (
        <>
          <RBox p={[0, h - 0.016, 0]} s={[w, 0.032, d]} r={0.008} m={M.oiledWood(c ?? OAK)} />
          {[-1, 1].map((sx) => (
            <group key={sx} position={[sx * (w / 2 - 0.06), 0, 0]}>
              <RBox p={[0, (h - 0.032) / 2, d / 2 - 0.06]} s={[0.03, h - 0.032, 0.03]} r={0.006} m={M.metal(BLACK_METAL)} />
              <RBox p={[0, (h - 0.032) / 2, -d / 2 + 0.06]} s={[0.03, h - 0.032, 0.03]} r={0.006} m={M.metal(BLACK_METAL)} />
              <RBox p={[0, h - 0.05, 0]} s={[0.03, 0.03, d - 0.1]} r={0.006} m={M.metal(BLACK_METAL)} />
            </group>
          ))}
          {/* Monitor on a stand, and a keyboard. */}
          <RBox p={[0, h + 0.3, -d / 2 + 0.14]} s={[0.6, 0.36, 0.018]} r={0.006} m={M.metal('#1a1b1d')} />
          <RBox p={[0, h + 0.3, -d / 2 + 0.15]} s={[0.585, 0.345, 0.002]} r={0} m={M.screen()} shadow={false} />
          <Leg p={[0, h + 0.07, -d / 2 + 0.12]} h={0.14} r0={0.014} m={M.metal('#2a2c2f')} />
          <RBox p={[0, h + 0.004, -d / 2 + 0.12]} s={[0.2, 0.008, 0.14]} r={0.004} m={M.metal('#2a2c2f')} />
          <RBox p={[0, h + 0.008, 0.05]} s={[0.36, 0.014, 0.12]} r={0.004} m={mat({ color: '#e6e4df', rough: 0.6 })} />
        </>
      )
    case 'bathtub': {
      const porc = M.ceramic(c ?? '#f7f6f2')
      const rim = 0.07
      const floorY = 0.14
      return (
        <>
          {/* A real hollow tub: four rounded walls around a recessed floor. */}
          <RBox p={[0, floorY / 2, 0]} s={[w - 0.02, floorY, d - 0.02]} r={0.02} m={porc} />
          {[-1, 1].map((sx) => (
            <RBox key={`x${sx}`} p={[sx * (w / 2 - rim / 2), h / 2, 0]} s={[rim, h, d]} r={0.03} m={porc} />
          ))}
          {[-1, 1].map((sz) => (
            <RBox key={`z${sz}`} p={[0, h / 2, sz * (d / 2 - rim / 2)]} s={[w, h, rim]} r={0.03} m={porc} />
          ))}
          <Leg p={[w / 2 - 0.3, floorY + 0.003, 0]} h={0.006} r0={0.025} m={M.steel()} shadow={false} />
          <Tap p={[-w / 2 + 0.035, h, 0]} reach={0.14} />
        </>
      )
    }
    case 'vanity':
      return (
        <>
          <Cabinet w={w} h={h - 0.12} d={d} y={0.12} doors={Math.max(1, Math.round(w / 0.5))} m={M.wood(c ?? OAK)} plinth={0} pulls="none" />
          <RBox p={[0, h - 0.015, 0]} s={[w, 0.03, d]} r={0.01} m={M.ceramic()} />
          <Ball p={[0, h + 0.015, 0.03]} r={0.2} scale={[1, 0.22, 0.75]} m={M.ceramic()} />
          <Tap p={[0, h, -d / 2 + 0.06]} reach={0.13} />
          <RBox p={[0, 1.45, -d / 2 + 0.012]} s={[w * 0.8, 0.8, 0.012]} r={0.01} m={M.mirror()} />
        </>
      )
    case 'toilet':
      return (
        <>
          {/* Wall-hung pan: rounded bowl, seat and a slim flush panel. */}
          <Ball p={[0, 0.33, 0.05]} r={0.2} scale={[0.9, 0.55, 1.35]} m={M.ceramic()} />
          <RBox p={[0, 0.42, 0.04]} s={[0.36, 0.025, 0.48]} r={0.012} m={M.ceramic('#fbfaf7')} />
          <RBox p={[0, 0.58, -d / 2 + 0.08]} s={[w, 0.5, 0.16]} r={0.03} m={M.ceramic()} />
          <RBox p={[0, 0.835, -d / 2 + 0.08]} s={[0.14, 0.012, 0.07]} r={0.005} m={M.steel()} shadow={false} />
        </>
      )
    case 'plant':
      return <Plant w={w} h={h} />
    case 'bench':
      return (
        <>
          {Array.from({ length: 4 }, (_, i) => (
            <RBox key={i} p={[0, h - 0.02, -d / 2 + (d / 4) * (i + 0.5)]} s={[w, 0.04, d / 4 - 0.012]} r={0.008} m={M.oiledWood(c ?? '#d8b48c')} />
          ))}
          {[-1, 1].map((sx) => (
            <RBox key={sx} p={[sx * (w / 2 - 0.12), (h - 0.04) / 2, 0]} s={[0.04, h - 0.04, d - 0.04]} r={0.008} m={M.metal(BLACK_METAL)} />
          ))}
        </>
      )
    case 'shelf': {
      const n = Math.max(2, Math.round(h / 0.4))
      const wood = M.wood(c ?? OAK)
      const bookColours = ['#2f4b5a', '#b98a5e', '#d8d0c0', '#6d3b2f', '#3d5a45', '#e3ddd2']
      return (
        <>
          <RBox p={[0, h / 2, -d / 2 + 0.01]} s={[w, h, 0.02]} r={0.002} m={wood} />
          {[-1, 1].map((sx) => (
            <RBox key={sx} p={[sx * (w / 2 - 0.01), h / 2, 0]} s={[0.02, h, d]} r={0.003} m={wood} />
          ))}
          {Array.from({ length: n + 1 }, (_, i) => {
            const y = Math.min((i * h) / n, h - 0.015) + 0.01
            return (
              <group key={i}>
                <RBox p={[0, y, 0]} s={[w - 0.02, 0.022, d]} r={0.003} m={wood} />
                {i < n &&
                  Array.from({ length: 5 }, (_, k) => {
                    const bh = 0.2 + ((i * 7 + k * 3) % 5) * 0.025
                    return <RBox key={k} p={[-w / 2 + 0.08 + k * 0.045, y + 0.011 + bh / 2, 0]} s={[0.035, bh, d * 0.75]} r={0.003} m={mat({ color: bookColours[(i * 3 + k) % bookColours.length], rough: 0.8 })} />
                  })}
                {i < n && i % 2 === 1 && <Ball p={[w / 2 - 0.15, y + 0.09, 0]} r={0.07} scale={[1, 1.2, 1]} m={M.ceramic('#d9cfc0')} />}
              </group>
            )
          })}
        </>
      )
    }
    default:
      // New kinds without a model yet: a neat padded block so nothing looks broken.
      return extraModel(f)
  }
}

export function FurnitureModel({ f }: { f: Furniture }) {
  // userData.furn lets a click in the walk find which piece it hit, to pick and move it.
  return (
    <group position={[f.at[0], 0, f.at[1]]} rotation={[0, rotOf(f), 0]} userData={{ furn: f.id }}>
      {model(f)}
    </group>
  )
}
