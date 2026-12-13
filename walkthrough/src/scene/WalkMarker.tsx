// Rings on the floor: a faint one under the cursor (where a click would take you) and a solid one
// at the destination while walking there.
import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import type { Mesh } from 'three'
import { input } from '../lib/player'

const noRaycast = () => {}

export function WalkMarker() {
  const hover = useRef<Mesh>(null)
  const target = useRef<Mesh>(null)

  useFrame(({ clock }) => {
    const h = hover.current!
    const t = target.current!
    h.visible = !!input.hover && !input.target
    if (input.hover) h.position.set(input.hover.x, 0.012, input.hover.z)
    t.visible = !!input.target
    if (input.target) {
      t.position.set(input.target.x, 0.014, input.target.z)
      const s = 1 + Math.sin(clock.elapsedTime * 6) * 0.08
      t.scale.set(s, s, s)
    }
  })

  return (
    <>
      <mesh ref={hover} rotation={[-Math.PI / 2, 0, 0]} raycast={noRaycast} userData={{ walk: false }} renderOrder={2}>
        <ringGeometry args={[0.16, 0.22, 40]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.55} depthWrite={false} />
      </mesh>
      <mesh ref={target} rotation={[-Math.PI / 2, 0, 0]} raycast={noRaycast} userData={{ walk: false }} renderOrder={2}>
        <ringGeometry args={[0.14, 0.24, 40]} />
        <meshBasicMaterial color="#ffcf8a" transparent opacity={0.9} depthWrite={false} />
      </mesh>
    </>
  )
}
