import { PerformanceMonitor, Sky, Stars } from '@react-three/drei'
import { Canvas, useThree } from '@react-three/fiber'
import { EffectComposer, N8AO, SMAA, ToneMapping } from '@react-three/postprocessing'
import { ToneMappingMode } from 'postprocessing'
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { Fog, PCFShadowMap, PMREMGenerator, type DirectionalLight } from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { Walker } from '../controls/Walker'
import type { Plan } from '../data/plan'
import type { Built } from '../lib/build'
import type { PinComment } from '../project/types'
import { isTouch } from '../store/useTour'
import { Apartment, type Look } from './Apartment'
import { outsidePreset, sunDirection, type OutsidePreset } from './outside/presets'
import { MarkerPins, Pins, type TourMarker } from './Pins'
import { WalkMarker } from './WalkMarker'

/**
 * Picture quality. "high" on desktops; phones start at "medium" and both drop a step on their own
 * if the frame rate sags (PerformanceMonitor), so walking always stays smooth.
 *   high:   4x MSAA, full-res ambient occlusion, 2048 shadow map, up to 2x pixel density
 *   medium: SMAA, half-res ambient occlusion, 1024 shadow map, up to 1.75x pixel density
 *   low:    SMAA, no ambient occlusion, 1024 shadow map, 1x-1.25x pixel density
 */
type Quality = 'high' | 'medium' | 'low'
const DPR: Record<Quality, [number, number]> = { high: [1, 2], medium: [1, 1.75], low: [1, 1.25] }

/** Soft indoor reflections and fill: a neutral studio room, prefiltered once. */
function Environment({ intensity }: { intensity: number }) {
  const { gl, scene } = useThree()
  useEffect(() => {
    const pmrem = new PMREMGenerator(gl)
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    scene.environment = env
    return () => {
      scene.environment = null
      env.dispose()
      pmrem.dispose()
    }
  }, [gl, scene])
  useEffect(() => {
    scene.environmentIntensity = intensity
  }, [scene, intensity])
  return null
}

/** Sunlight with soft shadows, aimed at the apartment so its shadow map covers just the rooms. */
function Sun({ preset, built, quality }: { preset: OutsidePreset; built: Built; quality: Quality }) {
  const ref = useRef<DirectionalLight>(null)
  const { x0, z0, x1, z1 } = built.bounds
  const cx = (x0 + x1) / 2
  const cz = (z0 + z1) / 2
  const half = Math.max(x1 - x0, z1 - z0) / 2 + 3
  const [dx, dy, dz] = sunDirection(preset)
  const size = quality === 'high' ? 2048 : 1024
  useEffect(() => {
    const l = ref.current
    if (!l) return
    l.target.position.set(cx, 0, cz)
    l.target.updateMatrixWorld()
    const cam = l.shadow.camera
    cam.left = cam.bottom = -half
    cam.right = cam.top = half
    cam.near = 1
    cam.far = 120
    cam.updateProjectionMatrix()
    l.shadow.mapSize.set(size, size)
    l.shadow.map?.dispose()
    l.shadow.map = null
    l.shadow.bias = -0.0003
    l.shadow.normalBias = 0.025
    l.shadow.radius = quality === 'high' ? 5 : 3
    l.shadow.blurSamples = quality === 'high' ? 16 : 8
  }, [cx, cz, half, size, quality])
  return (
    <directionalLight
      ref={ref}
      position={[cx + dx * 60, dy * 60, cz + dz * 60]}
      intensity={preset.sun.intensity * preset.exposure}
      color={preset.sun.color}
      castShadow={!preset.night}
    />
  )
}

function Atmosphere({ preset }: { preset: OutsidePreset }) {
  const scene = useThree((s) => s.scene)
  useEffect(() => {
    scene.fog = new Fog(preset.fog.color, preset.fog.near, preset.fog.far)
    return () => {
      scene.fog = null
    }
  }, [scene, preset])
  const [dx, dy, dz] = sunDirection(preset)
  if (preset.night) {
    return (
      <>
        <color attach="background" args={['#070b14']} />
        <Stars radius={600} depth={200} count={isTouch ? 2500 : 5000} factor={6} fade saturation={0} />
      </>
    )
  }
  return <Sky distance={4500} sunPosition={[dx * 100, dy * 100, dz * 100]} turbidity={preset.sky.turbidity} rayleigh={preset.sky.rayleigh} mieCoefficient={preset.sky.mie} mieDirectionalG={preset.sky.mieG} />
}

export function TourCanvas({ plan, built, look, pins, markers = [] }: { plan: Plan; built: Built; look: Look; pins: PinComment[]; markers?: TourMarker[] }) {
  // Pin labels (drei <Html>) go into this layer instead of the canvas wrapper: React owns the
  // wrapper's children, and leaving the tour then crashed with "removeChild … not a child".
  const labels = useRef<HTMLDivElement>(null)
  const portal = labels as RefObject<HTMLElement>
  const [quality, setQuality] = useState<Quality>(isTouch ? 'medium' : 'high')
  const preset = useMemo(() => outsidePreset(plan.outside), [plan.outside])
  const lamps = preset.lamps
  const down = () => setQuality((q) => (q === 'high' ? 'medium' : 'low'))

  return (
    <>
      <Canvas
        className="!absolute inset-0"
        dpr={DPR[quality]}
        shadows={{ type: PCFShadowMap }}
        // The composer does the anti-aliasing (MSAA or SMAA), so the default buffer doesn't need it.
        gl={{ antialias: false, powerPreference: 'high-performance', stencil: false }}
        camera={{ fov: 70, near: 0.05, far: 6000 }}
      >
        <PerformanceMonitor onDecline={down} flipflops={2} />
        <Atmosphere preset={preset} />
        <Environment intensity={(preset.night ? 0.08 : 0.3) * preset.exposure} />
        <hemisphereLight args={[preset.fill.sky, preset.fill.ground, preset.fill.intensity * preset.exposure]} />
        <Sun preset={preset} built={built} quality={quality} />
        <Apartment plan={plan} built={built} look={look} outside={plan.outside} lamps={lamps} />
        <Pins pins={pins} portal={portal} />
        <MarkerPins markers={markers} portal={portal} />
        <WalkMarker />
        <Walker plan={plan} built={built} />
        <EffectComposer multisampling={quality === 'high' ? 4 : 0} enableNormalPass={false}>
          {quality !== 'low' ? (
            <N8AO aoRadius={0.9} distanceFalloff={0.6} intensity={2.2} aoSamples={quality === 'high' ? 16 : 8} denoiseSamples={quality === 'high' ? 8 : 4} halfRes={quality !== 'high'} color="#2a211a" />
          ) : (
            <></>
          )}
          {quality !== 'high' ? <SMAA /> : <></>}
          <ToneMapping mode={ToneMappingMode.NEUTRAL} />
        </EffectComposer>
      </Canvas>
      <div ref={labels} className="pointer-events-none absolute inset-0 overflow-hidden" />
    </>
  )
}
