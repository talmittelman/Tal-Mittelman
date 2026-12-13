import { useThree } from '@react-three/fiber'
import { useMemo } from 'react'
import { DoubleSide } from 'three'
import type { Plan, Room } from '../data/plan'
import type { Built, PieceKind } from '../lib/build'
import { floorTexture, TILE_M } from '../lib/textures'
import type { FinishOption, StageId } from '../project/types'
import { FurnitureModel } from './FurnitureModel'
import { Surroundings } from './Surroundings'

export interface Look {
  stage: StageId
  /** Finish chosen for a room's floor (catalog option), if any. */
  floorOf: (r: Room) => FinishOption | undefined
  wallColor: string
}

const CONCRETE = '#a3a09a'
const SCREED = '#b9b4ab'

const MATERIAL: Record<PieceKind, { color: string; roughness: number; metalness?: number; transparent?: boolean; opacity?: number }> = {
  plaster: { color: '#efebe4', roughness: 0.95 },
  frame: { color: '#34383c', roughness: 0.5, metalness: 0.3 },
  trim: { color: '#e4dccd', roughness: 0.7 },
  glass: { color: '#cfe3ea', roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.18 },
  rail: { color: '#3a3d40', roughness: 0.4, metalness: 0.6 },
  door: { color: '#ddd6c9', roughness: 0.6 },
}

export function Apartment({ plan, built, look }: { plan: Plan; built: Built; look: Look }) {
  const maxAniso = useThree((s) => s.gl.capabilities.getMaxAnisotropy())

  const { stage } = look
  const bare = stage === 'structure' || stage === 'plaster'
  const floors = useMemo(
    () =>
      plan.rooms.map((r) => {
        const [x0, z0, x1, z1] = r.rect
        const w = x1 - x0
        const d = z1 - z0
        const opt = look.floorOf(r)
        const finish = opt?.texture ?? r.floor
        const tex = floorTexture(finish, maxAniso).clone()
        tex.repeat.set(w / TILE_M[finish], d / TILE_M[finish])
        tex.offset.set(x0 / TILE_M[finish], z0 / TILE_M[finish])
        tex.needsUpdate = true
        return { r, w, d, tex, tint: opt?.color ?? '#ffffff', finish }
      }),
    [plan, maxAniso, look],
  )

  const pieceMaterial = (k: PieceKind) => {
    if (k === 'plaster') {
      if (stage === 'structure') return { color: CONCRETE, roughness: 1 }
      if (stage === 'plaster') return MATERIAL.plaster
      return { ...MATERIAL.plaster, color: look.wallColor }
    }
    return MATERIAL[k]
  }
  // Frames, glass and doors arrive after the shell; railings are part of the structure.
  const visiblePiece = (k: PieceKind) => stage !== 'structure' || k === 'plaster' || k === 'rail' || k === 'glass'

  const ceilingHeight = Math.max(2.4, ...plan.walls.map((w) => w.height))
  const { x0, z0, x1, z1 } = built.bounds
  const [cx, cz, sx, sz] = [(x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0]

  return (
    <group>
      {/* Walls, sills, lintels, frames, glass. */}
      {built.pieces.map((p, i) =>
        visiblePiece(p.kind) && !(stage === 'structure' && p.kind === 'glass' && p.thick < 0.03) ? (
          <mesh key={i} position={[p.x, p.y, p.z]} rotation={[0, -p.angle, 0]} renderOrder={p.kind === 'glass' ? 1 : 0}>
            <boxGeometry args={[p.len, p.h, p.thick]} />
            <meshStandardMaterial {...pieceMaterial(p.kind)} depthWrite={p.kind !== 'glass'} />
          </mesh>
        ) : null,
      )}

      {/* Floors (slightly oversized so they tuck under the walls) and ceilings. */}
      {floors.map(({ r, w, d, tex, tint, finish }) => (
        <group key={r.id} position={[(r.rect[0] + r.rect[2]) / 2, 0, (r.rect[1] + r.rect[3]) / 2]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[w + 0.12, d + 0.12]} />
            {bare ? (
              <meshStandardMaterial key="bare" map={null} color={stage === 'structure' ? CONCRETE : SCREED} roughness={1} />
            ) : (
              <meshStandardMaterial key="finish" map={tex} color={tint} roughness={finish === 'oak' ? 0.55 : 0.35} />
            )}
          </mesh>
          {r.ceiling && (
            <>
              <mesh position={[0, ceilingHeight, 0]} rotation={[Math.PI / 2, 0, 0]}>
                <planeGeometry args={[w + 0.12, d + 0.12]} />
                <meshStandardMaterial color={stage === 'structure' ? CONCRETE : '#f6f4ef'} roughness={1} />
              </mesh>
              {/* Recessed light: a glowing disc and the actual light source. */}
              <mesh position={[0, ceilingHeight - 0.005, 0]} rotation={[Math.PI / 2, 0, 0]}>
                <circleGeometry args={[0.12, 24]} />
                <meshBasicMaterial color="#fff6e6" side={DoubleSide} />
              </mesh>
              <pointLight position={[0, ceilingHeight - 0.6, 0]} intensity={Math.min(3.5, w * d * 0.22)} distance={Math.max(w, d) * 1.6} decay={1.4} color="#ffe9cc" />
            </>
          )}
        </group>
      ))}

      {stage === 'furniture' && plan.furniture.map((f, i) => <FurnitureModel key={i} f={f} />)}

      {/* Building slab edge outside, and the street far below: the apartment is on an upper floor. */}
      <mesh position={[cx, -0.16, cz]}>
        <boxGeometry args={[sx + 0.6, 0.3, sz + 0.6]} />
        <meshStandardMaterial color="#cfcac2" roughness={1} />
      </mesh>
      <Surroundings cx={cx} cz={cz} sx={sx} sz={sz} />
    </group>
  )
}
