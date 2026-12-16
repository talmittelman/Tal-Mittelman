import { useMemo } from 'react'
import { PlaneGeometry } from 'three'
import type { Plan, Room } from '../data/plan'
import type { Built, Piece, PieceKind } from '../lib/build'
import type { FinishOption, StageId } from '../project/types'
import { FurnitureModel } from './FurnitureModel'
import { FurnitureSelection } from './FurnitureSelection'
import { boxGeo, M, mat, meterUV, RBox } from './kit'
import { Surroundings } from './Surroundings'
import type { OutsideView } from './outside/presets'

export interface Look {
  stage: StageId
  /** Finish chosen for a room's floor (catalog option), if any. */
  floorOf: (r: Room) => FinishOption | undefined
  wallColor: string
}

const CONCRETE = mat({ surface: 'concrete', color: '#ffffff' })
const SCREED = mat({ surface: 'screed', color: '#ffffff' })
const FRESH_PLASTER = mat({ surface: 'plaster', color: '#e2dcd2', relief: 1.4 })
// A touch of glow stands in for light bouncing off the floor, which real ceilings get plenty of.
const CEILING = mat({ surface: 'plaster', color: '#f7f5f0', relief: 0.6, emissive: '#efe9df', emissiveIntensity: 0.12 })
const ALU = mat({ color: '#2d3034', rough: 0.42, metal: 0.7 })
const TRIM = mat({ color: '#f3f1ec', rough: 0.45, coat: 0.2 })
const SILL = M.stone('#f1ede6')
const GLASS = M.glass()
const RAIL = mat({ color: '#3a3d40', rough: 0.35, metal: 0.8 })
const DOOR = mat({ color: '#efece6', rough: 0.5, coat: 0.3 })

/** A closed door: leaf with a shadow gap, and a lever handle on both faces. */
function DoorLeaf({ p }: { p: Piece }) {
  const hx = p.len / 2 - 0.09
  return (
    <group position={[p.x, p.y, p.z]} rotation={[0, -p.angle, 0]}>
      <RBox p={[0, 0, 0]} s={[p.len - 0.006, p.h - 0.006, 0.042]} r={0.004} m={DOOR} />
      {[1, -1].map((side) => (
        <group key={side} position={[hx, 1.0 - p.y, side * 0.035]}>
          <RBox p={[0, 0, 0]} s={[0.05, 0.05, 0.012]} r={0.006} m={M.steel()} />
          <RBox p={[-0.06, 0, side * 0.03]} s={[0.13, 0.018, 0.018]} r={0.008} m={M.steel()} />
        </group>
      ))}
    </group>
  )
}

export function Apartment({ plan, built, look, outside, lamps = 1 }: { plan: Plan; built: Built; look: Look; outside?: OutsideView; lamps?: number }) {
  const { stage } = look
  const bare = stage === 'structure' || stage === 'plaster'
  const paint = useMemo(() => mat({ surface: 'plaster', color: look.wallColor }), [look.wallColor])

  const floors = useMemo(
    () =>
      plan.rooms.map((r) => {
        const [x0, z0, x1, z1] = r.rect
        const opt = look.floorOf(r)
        const finish = opt?.texture ?? r.floor
        // Built in world space so the texture runs continuously from room to room.
        const geo = meterUV(new PlaneGeometry(x1 - x0 + 0.12, z1 - z0 + 0.12).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, 0, (z0 + z1) / 2))
        const material = mat({ surface: finish, color: opt?.color ?? '#ffffff', coat: finish === 'oak' ? 0.15 : finish === 'deck' ? undefined : 0.3 })
        return { r, geo, material }
      }),
    [plan, look],
  )

  const pieceMaterial = (k: PieceKind) => {
    switch (k) {
      case 'plaster':
        return stage === 'structure' ? CONCRETE : stage === 'plaster' ? FRESH_PLASTER : paint
      case 'frame':
        return ALU
      case 'trim':
      case 'skirt':
        return TRIM
      case 'sill':
        return stage === 'structure' ? CONCRETE : SILL
      case 'glass':
        return GLASS
      case 'rail':
        return RAIL
      case 'door':
        return DOOR
    }
  }
  // Frames, glass, doors and trims arrive after the shell; railings are part of the structure.
  const visiblePiece = (p: Piece) => {
    if (p.kind === 'skirt' || p.kind === 'trim') return !bare
    if (stage === 'structure') return p.kind === 'plaster' || p.kind === 'rail' || p.kind === 'sill' || (p.kind === 'glass' && p.thick >= 0.03)
    return true
  }

  const ceilingHeight = Math.max(2.4, ...plan.walls.map((w) => w.height))
  const { x0, z0, x1, z1 } = built.bounds
  const [cx, cz, sx, sz] = [(x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0]

  return (
    <group>
      {/* Walls, sills, lintels, frames, glass, skirting. */}
      {built.pieces.map((p, i) => {
        if (!visiblePiece(p)) return null
        if (p.kind === 'door') return <DoorLeaf key={i} p={p} />
        const round = p.kind === 'frame' || p.kind === 'trim' || p.kind === 'sill' || p.kind === 'skirt' ? 0.004 : 0
        const glass = p.kind === 'glass'
        return (
          <mesh
            key={i}
            geometry={boxGeo(p.len, p.h, p.thick, round)}
            material={pieceMaterial(p.kind)}
            position={[p.x, p.y, p.z]}
            rotation={[0, -p.angle, 0]}
            renderOrder={glass ? 1 : 0}
            castShadow={!glass}
            receiveShadow={!glass}
          />
        )
      })}

      {/* Floors (slightly oversized so they tuck under the walls) and ceilings. */}
      {floors.map(({ r, geo, material }) => {
        const w = r.rect[2] - r.rect[0]
        const d = r.rect[3] - r.rect[1]
        return (
          <group key={r.id}>
            <mesh geometry={geo} material={bare ? (stage === 'structure' ? CONCRETE : SCREED) : material} receiveShadow />
            {r.ceiling && (
              <group position={[(r.rect[0] + r.rect[2]) / 2, 0, (r.rect[1] + r.rect[3]) / 2]}>
                <mesh position={[0, ceilingHeight, 0]} rotation={[Math.PI / 2, 0, 0]} material={stage === 'structure' ? CONCRETE : CEILING} receiveShadow>
                  <planeGeometry args={[w + 0.12, d + 0.12]} />
                </mesh>
                {stage !== 'structure' && (
                  <>
                    {/* Recessed downlight: trim ring, glowing lens and the light it gives. */}
                    <mesh position={[0, ceilingHeight - 0.004, 0]} rotation={[Math.PI / 2, 0, 0]} material={TRIM}>
                      <ringGeometry args={[0.055, 0.075, 32]} />
                    </mesh>
                    <mesh position={[0, ceilingHeight - 0.006, 0]} rotation={[Math.PI / 2, 0, 0]} material={M.glow('#fff4e0', 4)}>
                      <circleGeometry args={[0.055, 32]} />
                    </mesh>
                    <pointLight position={[0, ceilingHeight - 0.35, 0]} intensity={Math.min(2.2, w * d * 0.12) * lamps} distance={Math.max(w, d) * 1.8} decay={1.6} color="#ffe6c4" />
                  </>
                )}
              </group>
            )}
          </group>
        )
      })}

      {stage === 'furniture' && plan.furniture.map((f, i) => <FurnitureModel key={f.id ?? i} f={f} />)}
      {stage === 'furniture' && <FurnitureSelection plan={plan} />}

      {/* Building slab edge outside, and our building below: the apartment is on an upper floor. */}
      <mesh position={[cx, -0.16, cz]} material={mat({ surface: 'concrete', color: '#e4dfd6' })} receiveShadow>
        <boxGeometry args={[sx + 0.6, 0.3, sz + 0.6]} />
      </mesh>
      <Surroundings cx={cx} cz={cz} sx={sx} sz={sz} view={outside} />
    </group>
  )
}
