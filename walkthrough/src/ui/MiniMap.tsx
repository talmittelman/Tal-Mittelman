// Top-down plan with a live "you are here" marker. Tap a room to jump there.
import { useEffect, useRef } from 'react'
import type { Plan } from '../data/plan'
import type { Built } from '../lib/build'
import { player, teleport } from '../lib/player'
import { useTour } from '../store/useTour'

export function MiniMap({ plan, built }: { plan: Plan; built: Built }) {
  const marker = useRef<SVGGElement>(null)
  const roomId = useTour((s) => s.roomId)
  const { x0, z0, x1, z1 } = built.bounds
  const pad = 0.4

  useEffect(() => {
    let raf = 0
    const tick = () => {
      // SVG rotate is clockwise; yaw is counter-clockwise seen from above.
      marker.current?.setAttribute('transform', `translate(${player.x} ${player.z}) rotate(${(-player.yaw * 180) / Math.PI})`)
      raf = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(raf)
  }, [])

  return (
    <svg
      viewBox={`${x0 - pad} ${z0 - pad} ${x1 - x0 + pad * 2} ${z1 - z0 + pad * 2}`}
      className="pointer-events-auto w-56 max-w-[42vw] rounded-xl border border-white/15 bg-black/45 backdrop-blur-md sm:w-64"
    >
      {plan.rooms.map((r) => {
        const [rx0, rz0, rx1, rz1] = r.rect
        const here = r.id === roomId
        return (
          <g
            key={r.id}
            className="cursor-pointer"
            onClick={() => teleport(r.spawn[0], r.spawn[1], r.spawn[2])}
          >
            <rect x={rx0} y={rz0} width={rx1 - rx0} height={rz1 - rz0} fill={here ? 'rgba(255,214,150,0.28)' : 'rgba(255,255,255,0.05)'} className="transition-colors hover:fill-white/20" />
            <text x={(rx0 + rx1) / 2} y={(rz0 + rz1) / 2} fontSize={0.42} fill="rgba(255,255,255,0.75)" textAnchor="middle" dominantBaseline="middle" style={{ pointerEvents: 'none' }}>
              {r.name}
            </text>
          </g>
        )
      })}
      {built.pieces
        .filter((p) => p.kind === 'plaster' || p.kind === 'glass' || p.kind === 'door')
        .filter((p) => p.y - p.h / 2 < 0.05) // only pieces that reach the floor (skip lintels)
        .map((p, i) => (
          <rect
            key={i}
            x={-p.len / 2}
            y={-p.thick / 2}
            width={p.len}
            height={Math.max(p.thick, 0.05)}
            fill={p.kind === 'plaster' ? '#e8e2d8' : p.kind === 'door' ? '#b59c7c' : '#8fc6d6'}
            transform={`translate(${p.x} ${p.z}) rotate(${(p.angle * 180) / Math.PI})`}
            style={{ pointerEvents: 'none' }}
          />
        ))}
      <g ref={marker} style={{ pointerEvents: 'none' }}>
        <path d="M0 0 L-0.9 -1.6 A1.8 1.8 0 0 1 0.9 -1.6 Z" fill="rgba(255,200,120,0.35)" />
        <circle r={0.2} fill="#ffb347" stroke="#fff" strokeWidth={0.06} />
      </g>
    </svg>
  )
}
