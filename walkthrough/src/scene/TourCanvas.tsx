import { Sky } from '@react-three/drei'
import { Canvas } from '@react-three/fiber'
import { ACESFilmicToneMapping } from 'three'
import { Walker } from '../controls/Walker'
import type { Plan } from '../data/plan'
import type { Built } from '../lib/build'
import type { PinComment } from '../project/types'
import { Apartment, type Look } from './Apartment'
import { Pins } from './Pins'
import { WalkMarker } from './WalkMarker'

export function TourCanvas({ plan, built, look, pins }: { plan: Plan; built: Built; look: Look; pins: PinComment[] }) {
  return (
    <Canvas
      className="!absolute inset-0"
      dpr={[1, 2]}
      gl={{ antialias: true, toneMapping: ACESFilmicToneMapping, toneMappingExposure: 1.05 }}
      camera={{ fov: 72, near: 0.05, far: 2000 }}
    >
      <Sky sunPosition={[-60, 40, -80]} turbidity={6} rayleigh={1.2} mieCoefficient={0.004} />
      <hemisphereLight args={['#dfe9f5', '#b9a58c', 0.9]} />
      <ambientLight intensity={0.35} />
      {/* Daylight from one side; no shadows yet, it keeps phones fast. */}
      <directionalLight position={[-6, 10, -12]} intensity={1.1} color="#fff4e2" />
      <directionalLight position={[10, 6, 14]} intensity={0.35} color="#dfe8ff" />
      <Apartment plan={plan} built={built} look={look} />
      <Pins pins={pins} />
      <WalkMarker />
      <Walker plan={plan} built={built} />
    </Canvas>
  )
}
