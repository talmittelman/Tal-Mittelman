// The picked piece of furniture in the 3D walk: a bright outline on the floor around it.
// Tagged with userData.furnSel so the walk can slide it along with the piece while dragging.
import { useMemo } from 'react'
import { MeshBasicMaterial } from 'three'
import { rotOf, type Plan } from '../data/plan'
import { color } from '../design/tokens.gen'
import { useEditor } from '../editor/store'

const LINE = 0.035 // m, width of the outline
const GAP = 0.06 // m, between the piece and the outline

const noRay = () => {}

export function FurnitureSelection({ plan }: { plan: Plan }) {
  const id = useEditor((s) => s.selectedId)
  const f = plan.furniture.find((x) => x.id && x.id === id)
  const material = useMemo(() => new MeshBasicMaterial({ color: color.action, toneMapped: false, transparent: true, opacity: 0.95, depthWrite: false }), [])
  if (!f) return null
  const w = f.size[0] / 2 + GAP
  const d = f.size[1] / 2 + GAP
  const bars: [number, number, number, number][] = [
    [0, -d, 2 * w + LINE, LINE],
    [0, d, 2 * w + LINE, LINE],
    [-w, 0, LINE, 2 * d],
    [w, 0, LINE, 2 * d],
  ]
  return (
    <group position={[f.at[0], 0.015, f.at[1]]} rotation={[0, rotOf(f), 0]} userData={{ furnSel: f.id, walk: false }}>
      {bars.map(([x, z, sx, sz], i) => (
        <mesh key={i} position={[x, 0, z]} rotation={[-Math.PI / 2, 0, 0]} material={material} raycast={noRay} renderOrder={2} userData={{ walk: false }}>
          <planeGeometry args={[sx, sz]} />
        </mesh>
      ))}
      {/* a small notch on the front edge: the side that faces the room */}
      <mesh position={[0, 0, d + 0.08]} rotation={[-Math.PI / 2, 0, Math.PI / 4]} material={material} raycast={noRay} userData={{ walk: false }}>
        <planeGeometry args={[0.1, 0.1]} />
      </mesh>
    </group>
  )
}
