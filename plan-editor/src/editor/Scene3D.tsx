import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Grid, OrbitControls, PointerLockControls, useGLTF, useTexture } from '@react-three/drei'
import { Suspense, useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { dist, planBounds, toWorld, wallPieces } from './geometry'
import { exportTarget } from './io'
import { useEditor } from './store'
import { GLB_UNIT_SCALE, type Plan, type Wall } from './types'

const EYE_HEIGHT = 1.6
const WALK_SPEED = 2.2 // m/s, relaxed walking pace

function planCenter(plan: Plan) {
  const b = planBounds(plan)
  return { x: ((b.minX + b.maxX) / 2) * plan.metersPerPx, z: ((b.minY + b.maxY) / 2) * plan.metersPerPx, size: Math.max(b.maxX - b.minX, b.maxY - b.minY) * plan.metersPerPx }
}

const wallMat = new THREE.MeshStandardMaterial({ color: '#f1ede6', roughness: 0.9 })
const glassMat = new THREE.MeshPhysicalMaterial({ color: '#bfe3ff', transparent: true, opacity: 0.25, roughness: 0.05, metalness: 0, side: THREE.DoubleSide })
const frameMat = new THREE.MeshStandardMaterial({ color: '#5b5f66', roughness: 0.6 })

function WallMesh({ wall, plan }: { wall: Wall; plan: Plan }) {
  const mpp = plan.metersPerPx
  const a = toWorld(wall.a, mpp)
  const b = toWorld(wall.b, mpp)
  const L = dist(wall.a, wall.b) * mpp
  if (L < 0.01) return null
  const angle = -Math.atan2(b.z - a.z, b.x - a.x)
  const pieces = wallPieces(wall, plan.openings, mpp)
  const ops = plan.openings.filter((o) => o.wallId === wall.id)
  return (
    <group position={[a.x, 0, a.z]} rotation={[0, angle, 0]} name={`wall-${wall.id}`}>
      {pieces.map((p, i) => (
        <mesh key={i} material={wallMat} position={[(p.s0 + p.s1) / 2, (p.y0 + p.y1) / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[p.s1 - p.s0, p.y1 - p.y0, wall.thickness]} />
        </mesh>
      ))}
      {ops.map((o) =>
        o.kind === 'window' ? (
          <group key={o.id} position={[o.t * L, o.sill + o.height / 2, 0]} name={`window-${o.id}`}>
            <mesh material={glassMat}>
              <boxGeometry args={[o.width, o.height, 0.02]} />
            </mesh>
            <mesh material={frameMat} position={[0, -o.height / 2 + 0.02, 0]}>
              <boxGeometry args={[o.width, 0.04, wall.thickness + 0.02]} />
            </mesh>
          </group>
        ) : (
          // Doors stay open (no leaf) so the walkthrough can pass; a thin frame marks the opening.
          <group key={o.id} position={[o.t * L, 0, 0]} name={`door-${o.id}`}>
            {[-1, 1].map((s) => (
              <mesh key={s} material={frameMat} position={[(s * o.width) / 2, o.height / 2, 0]}>
                <boxGeometry args={[0.05, o.height, wall.thickness + 0.02]} />
              </mesh>
            ))}
          </group>
        ),
      )}
    </group>
  )
}

function PlanFloor({ plan }: { plan: Plan }) {
  const tex = useTexture(plan.image!.src)
  tex.colorSpace = THREE.SRGBColorSpace
  const w = plan.image!.w * plan.metersPerPx
  const h = plan.image!.h * plan.metersPerPx
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[w / 2, 0.002, h / 2]} receiveShadow name="plan-floor">
      <planeGeometry args={[w, h]} />
      <meshStandardMaterial map={tex} roughness={1} />
    </mesh>
  )
}

function TracedModel() {
  const plan = useEditor((s) => s.plan)
  const showPlanOnFloor = useEditor((s) => s.showPlanOnFloor)
  const group = useRef<THREE.Group>(null)
  useEffect(() => {
    exportTarget.current = group.current
  })
  const c = planCenter(plan)
  const floorSize = Math.max(4, c.size + 2)
  return (
    <group ref={group} name="traced-model">
      {plan.walls.map((w) => (
        <WallMesh key={w.id} wall={w} plan={plan} />
      ))}
      {plan.image && showPlanOnFloor ? (
        <Suspense fallback={null}>
          <PlanFloor plan={plan} />
        </Suspense>
      ) : (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[c.x, 0, c.z]} receiveShadow name="floor">
          <planeGeometry args={[floorSize, floorSize]} />
          <meshStandardMaterial color="#d9d4cc" roughness={1} />
        </mesh>
      )}
    </group>
  )
}

function ImportedGlb() {
  const glb = useEditor((s) => s.glb)!
  const plan = useEditor((s) => s.plan)
  const { scene } = useGLTF(glb.url)
  const c = planCenter(plan)
  const placed = useMemo(() => {
    const root = scene.clone(true)
    const s = GLB_UNIT_SCALE[glb.unit]
    root.scale.setScalar(s)
    root.updateMatrixWorld(true)
    // Sit the model on the floor and center it over the plan — exporters disagree on origins.
    const box = new THREE.Box3().setFromObject(root)
    const center = box.getCenter(new THREE.Vector3())
    root.position.set(-center.x, -box.min.y, -center.z)
    root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = o.receiveShadow = true
    })
    const wrap = new THREE.Group()
    wrap.add(root)
    return wrap
  }, [scene, glb.unit])
  return <primitive object={placed} position={[c.x, 0, c.z]} visible={glb.visible} />
}

function WalkControls() {
  const plan = useEditor((s) => s.plan)
  const { camera } = useThree()
  const keys = useRef<Record<string, boolean>>({})
  useEffect(() => {
    const c = planCenter(plan)
    camera.position.set(c.x, EYE_HEIGHT, c.z)
    camera.lookAt(c.x, EYE_HEIGHT, c.z - 1) // level gaze; orbit view leaves the camera pitched down
    const down = (e: KeyboardEvent) => (keys.current[e.code] = true)
    const up = (e: KeyboardEvent) => (keys.current[e.code] = false)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const fwd = useMemo(() => new THREE.Vector3(), [])
  const side = useMemo(() => new THREE.Vector3(), [])
  useFrame((_, dt) => {
    const k = keys.current
    camera.getWorldDirection(fwd)
    fwd.y = 0
    fwd.normalize()
    side.crossVectors(fwd, camera.up).normalize()
    const f = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0)
    const r = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0)
    camera.position.addScaledVector(fwd, f * WALK_SPEED * dt).addScaledVector(side, r * WALK_SPEED * dt)
    camera.position.y = EYE_HEIGHT // no collisions in v1 — you can walk through walls
  })
  return <PointerLockControls selector="#walk-start" onUnlock={() => useEditor.getState().set({ walkMode: false })} />
}

export function Scene3D() {
  const walkMode = useEditor((s) => s.walkMode)
  const showTraced = useEditor((s) => s.showTraced)
  const glb = useEditor((s) => s.glb)
  const plan = useEditor((s) => s.plan)
  const c = planCenter(plan)
  return (
    <div className="relative h-full w-full bg-[#cfd8e3]">
      <Canvas shadows camera={{ fov: 60, near: 0.05, far: 2000, position: [c.x + 12, 14, c.z + 16] }} gl={{ preserveDrawingBuffer: true }}>
        <color attach="background" args={['#cfd8e3']} />
        <hemisphereLight args={['#ffffff', '#8a8070', 1.4]} />
        <directionalLight position={[c.x + 15, 25, c.z + 10]} intensity={2} castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-40} shadow-camera-right={40} shadow-camera-top={40} shadow-camera-bottom={-40} />
        <Grid position={[c.x, -0.01, c.z]} args={[200, 200]} cellSize={1} sectionSize={5} cellColor="#9aa6b5" sectionColor="#7d8a9b" fadeDistance={80} infiniteGrid />
        {showTraced && <TracedModel />}
        {glb && (
          <Suspense fallback={null}>
            <ImportedGlb key={glb.url} />
          </Suspense>
        )}
        {walkMode ? <WalkControls /> : <OrbitControls makeDefault target={[c.x, 1, c.z]} maxPolarAngle={Math.PI / 2 - 0.02} />}
      </Canvas>
      {walkMode && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div id="walk-start" className="pointer-events-auto cursor-pointer rounded-lg bg-black/60 px-4 py-3 text-center text-sm text-white">
            לחצו כאן כדי להיכנס · W/A/S/D להליכה · עכבר להסתכלות · Esc ליציאה
          </div>
        </div>
      )}
    </div>
  )
}
