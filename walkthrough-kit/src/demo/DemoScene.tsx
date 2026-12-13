import { OrbitControls } from '@react-three/drei'
import { StageLayer } from '../stages'
import type { DemoModel, Wall } from './model'

// Orbit view only: the first-person walk is built in the walkthrough app.
// What matters here is the tagging: every mesh sits inside the StageLayer it belongs to.

function WallMesh({ wall, h, thickness, color }: { wall: Wall; h: number; thickness: number; color: string }) {
  const [x1, z1, x2, z2] = wall
  const len = Math.hypot(x2 - x1, z2 - z1)
  const angle = -Math.atan2(z2 - z1, x2 - x1)
  return (
    <mesh position={[(x1 + x2) / 2, h / 2, (z1 + z2) / 2]} rotation={[0, angle, 0]} castShadow receiveShadow>
      <boxGeometry args={[len + thickness, h, thickness]} />
      <meshStandardMaterial color={color} roughness={0.9} />
    </mesh>
  )
}

export function DemoScene({ model }: { model: DemoModel }) {
  const [w, d] = model.size
  return (
    <>
      <color attach="background" args={['#1b1d22']} />
      <ambientLight intensity={0.6} />
      <directionalLight position={[6, 10, 4]} intensity={1.6} castShadow shadow-mapSize={[2048, 2048]} />
      <OrbitControls makeDefault target={[0, 0.8, 0]} maxPolarAngle={Math.PI / 2.1} />

      <StageLayer stage="structure">
        {/* slab + bare concrete walls */}
        <mesh position={[0, -0.1, 0]} receiveShadow>
          <boxGeometry args={[w + 0.6, 0.2, d + 0.6]} />
          <meshStandardMaterial color="#8a8a86" roughness={1} />
        </mesh>
        {model.walls.map((wall, i) => (
          <WallMesh key={i} wall={wall} h={model.wallHeight} thickness={0.2} color="#9a9893" />
        ))}
      </StageLayer>

      <StageLayer stage="finishes">
        {/* flooring and plaster/paint, slightly thicker so they cover the concrete */}
        <mesh position={[0, 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[w, d]} />
          <meshStandardMaterial color={model.floorColor} roughness={0.6} />
        </mesh>
        {model.walls.map((wall, i) => (
          <WallMesh key={i} wall={wall} h={model.wallHeight - 0.02} thickness={0.24} color={model.wallColor} />
        ))}
      </StageLayer>

      <StageLayer stage="furniture">
        {model.furniture.map((p) => (
          <mesh key={p.name} position={[p.x, p.h / 2, p.z]} castShadow receiveShadow>
            <boxGeometry args={[p.w, p.h, p.d]} />
            <meshStandardMaterial color={p.color} roughness={0.7} />
          </mesh>
        ))}
      </StageLayer>
    </>
  )
}
