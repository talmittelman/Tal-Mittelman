// Top-down plan with a live "you are here" marker. Tap a room to jump there.
import { useEffect, useRef } from 'react'
import type { Plan } from '../data/plan'
import type { Built } from '../lib/build'
import { player, teleport } from '../lib/player'
import { color } from '../design/tokens.gen'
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
      className="pointer-events-auto w-36 rounded-button border border-line bg-surface/95 shadow-[0_6px_24px_-10px_rgb(26_28_30/0.45)] backdrop-blur sm:w-56"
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
            <rect x={rx0} y={rz0} width={rx1 - rx0} height={rz1 - rz0} fill={here ? color['action-soft'] : color.surface} className="transition-colors hover:fill-panel" />
            <text x={(rx0 + rx1) / 2} y={(rz0 + rz1) / 2} fontSize={0.42} fill={color.muted} textAnchor="middle" dominantBaseline="middle" style={{ pointerEvents: 'none' }}>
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
            fill={p.kind === 'plaster' ? color.ink : p.kind === 'door' ? color['line-strong'] : color.minor}
            transform={`translate(${p.x} ${p.z}) rotate(${(p.angle * 180) / Math.PI})`}
            style={{ pointerEvents: 'none' }}
          />
        ))}
      <g ref={marker} style={{ pointerEvents: 'none' }}>
        <path d="M0 0 L-0.9 -1.6 A1.8 1.8 0 0 1 0.9 -1.6 Z" fill={color.action} fillOpacity={0.25} />
        <circle r={0.22} fill={color.action} stroke="#fff" strokeWidth={0.08} />
      </g>
    </svg>
  )
}
