import { useThree } from '@react-three/fiber'
import { useMemo } from 'react'
import { DoubleSide } from 'three'
import type { Plan } from '../data/plan'
import type { Built, PieceKind } from '../lib/build'
import { floorTexture, TILE_M } from '../lib/textures'
import { FurnitureModel } from './FurnitureModel'
import { Surroundings } from './Surroundings'

const MATERIAL: Record<PieceKind, { color: string; roughness: number; metalness?: number; transparent?: boolean; opacity?: number }> = {
  plaster: { color: '#efebe4', roughness: 0.95 },
  frame: { color: '#34383c', roughness: 0.5, metalness: 0.3 },
  trim: { color: '#e4dccd', roughness: 0.7 },
  glass: { color: '#cfe3ea', roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.18 },
  rail: { color: '#3a3d40', roughness: 0.4, metalness: 0.6 },
  door: { color: '#ddd6c9', roughness: 0.6 },
}

export function Apartment({ plan, built }: { plan: Plan; built: Built }) {
  const maxAniso = useThree((s) => s.gl.capabilities.getMaxAnisotropy())

  const floors = useMemo(
    () =>
      plan.rooms.map((r) => {
        const [x0, z0, x1, z1] = r.rect
        const w = x1 - x0
        const d = z1 - z0
        const tex = floorTexture(r.floor, maxAniso).clone()
        tex.repeat.set(w / TILE_M[r.floor], d / TILE_M[r.floor])
        tex.offset.set(x0 / TILE_M[r.floor], z0 / TILE_M[r.floor])
        tex.needsUpdate = true
        return { r, w, d, tex }
      }),
    [plan, maxAniso],
  )

  const ceilingHeight = Math.max(...plan.walls.map((w) => w.height))

  return (
    <group>
      {/* Walls, sills, lintels, frames, glass. */}
      {built.pieces.map((p, i) => (
        <mesh key={i} position={[p.x, p.y, p.z]} rotation={[0, -p.angle, 0]} renderOrder={p.kind === 'glass' ? 1 : 0}>
          <boxGeometry args={[p.len, p.h, p.thick]} />
          <meshStandardMaterial {...MATERIAL[p.kind]} depthWrite={p.kind !== 'glass'} />
        </mesh>
      ))}

      {/* Floors (slightly oversized so they tuck under the walls) and ceilings. */}
      {floors.map(({ r, w, d, tex }) => (
        <group key={r.id} position={[(r.rect[0] + r.rect[2]) / 2, 0, (r.rect[1] + r.rect[3]) / 2]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[w + 0.12, d + 0.12]} />
            <meshStandardMaterial map={tex} roughness={r.floor === 'oak' ? 0.55 : 0.35} />
          </mesh>
          {r.ceiling && (
            <>
              <mesh position={[0, ceilingHeight, 0]} rotation={[Math.PI / 2, 0, 0]}>
                <planeGeometry args={[w + 0.12, d + 0.12]} />
                <meshStandardMaterial color="#f6f4ef" roughness={1} />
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

      {plan.furniture.map((f, i) => (
        <FurnitureModel key={i} f={f} />
      ))}

      {/* Building slab edge outside, and the street far below: the apartment is on an upper floor. */}
      <mesh position={[6, -0.16, 3.5]}>
        <boxGeometry args={[12.6, 0.3, 11.6]} />
        <meshStandardMaterial color="#cfcac2" roughness={1} />
      </mesh>
      <Surroundings />
    </group>
  )
}
