// What you see through the windows: the street far below and a ring of neighbouring blocks.
// Pure set dressing (GUESS: 5th floor, suburban density); a real project would place its own context.
import { useMemo } from 'react'

const GROUND_Y = -14

function rng(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
}

export function Surroundings({ cx, cz, sx, sz }: { cx: number; cz: number; sx: number; sz: number }) {
  const blocks = useMemo(() => {
    const rand = rng(42)
    return Array.from({ length: 46 }, () => {
      const a = rand() * Math.PI * 2
      const r = 45 + rand() * 160
      const h = 12 + rand() * 40
      const w = 14 + rand() * 18
      const d = 12 + rand() * 14
      const tone = 0.78 + rand() * 0.16
      return { x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r, h, w, d, rot: rand() * Math.PI, tone }
    })
  }, [cx, cz])

  return (
    <group>
      <mesh position={[cx, GROUND_Y, cz]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[900, 900]} />
        <meshStandardMaterial color="#9a9d8c" roughness={1} />
      </mesh>
      {/* Our own building below the apartment. */}
      <mesh position={[cx, GROUND_Y / 2 - 0.2, cz]}>
        <boxGeometry args={[sx + 2, -GROUND_Y - 0.4, sz + 2]} />
        <meshStandardMaterial color="#d8d2c8" roughness={1} />
      </mesh>
      {blocks.map((b, i) => (
        <mesh key={i} position={[b.x, GROUND_Y + b.h / 2, b.z]} rotation={[0, b.rot, 0]}>
          <boxGeometry args={[b.w, b.h, b.d]} />
          <meshStandardMaterial color={`rgb(${Math.round(232 * b.tone)},${Math.round(226 * b.tone)},${Math.round(214 * b.tone)})`} roughness={1} />
        </mesh>
      ))}
    </group>
  )
}
