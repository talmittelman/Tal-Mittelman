// The 2D plan the inspector taps on site. Tap = drop a defect, tap a number = open it,
// pinch or wheel = zoom, drag = pan. Also used read-only (no handlers) in the printed report.
import { useMemo, useRef, useState } from 'react'
import type { Plan } from '../data/plan'
import { buildPlan } from '../lib/build'

export interface Marker {
  id: string
  no: number
  x: number
  z: number
  color: string
  /** Hollow marker = closed / carried over, so open items stand out. */
  faded?: boolean
}

interface Props {
  plan: Plan
  markers: Marker[]
  selected?: string | null
  /** A spot waiting for its defect form. */
  pending?: { x: number; z: number } | null
  onTap?: (x: number, z: number) => void
  onMarker?: (id: string) => void
  className?: string
  /** Bigger numbers for the printed report. */
  print?: boolean
}

export function PlanView({ plan, markers, selected, pending, onTap, onMarker, className, print }: Props) {
  const built = useMemo(() => buildPlan(plan), [plan])
  const { x0, z0, x1, z1 } = built.bounds
  const pad = 0.6
  const full = { x: x0 - pad, y: z0 - pad, w: x1 - x0 + pad * 2, h: z1 - z0 + pad * 2 }
  const [vb, setVb] = useState(full)
  const svg = useRef<SVGSVGElement>(null)
  const pts = useRef(new Map<number, { x: number; y: number }>())
  const gesture = useRef<{ moved: boolean; start: { x: number; y: number }; vb: typeof full; dist?: number; marker?: string | null } | null>(null)
  const interactive = !!onTap

  const toPlan = (cx: number, cy: number) => {
    const m = svg.current!.getScreenCTM()!.inverse()
    const p = new DOMPoint(cx, cy).matrixTransform(m)
    return { x: p.x, y: p.y }
  }
  const zoomAt = (cx: number, cy: number, k: number, from = vb) => {
    const p = toPlan(cx, cy)
    const w = Math.min(full.w * 1.2, Math.max(1.5, from.w / k))
    const h = (w / from.w) * from.h
    setVb({ x: p.x - ((p.x - from.x) * w) / from.w, y: p.y - ((p.y - from.y) * h) / from.h, w, h })
  }

  const r = print ? 0.32 : Math.max(0.22, vb.w / 38)
  const fs = r * 1.05

  return (
    <div className={`relative ${className ?? ''}`}>
      <svg
        ref={svg}
        viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
        className="h-full w-full touch-none select-none"
        preserveAspectRatio="xMidYMid meet"
        onWheel={interactive ? (e) => zoomAt(e.clientX, e.clientY, e.deltaY < 0 ? 1.2 : 1 / 1.2) : undefined}
        onPointerDown={
          interactive
            ? (e) => {
                ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
                pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
                const list = [...pts.current.values()]
                gesture.current = {
                  // Read now: with pointer capture, pointerup's target is the svg itself.
                  marker: (e.target as Element).closest('[data-marker]')?.getAttribute('data-marker'),
                  moved: list.length > 1,
                  start: { x: e.clientX, y: e.clientY },
                  vb,
                  dist: list.length === 2 ? Math.hypot(list[0].x - list[1].x, list[0].y - list[1].y) : undefined,
                }
              }
            : undefined
        }
        onPointerMove={
          interactive
            ? (e) => {
                const g = gesture.current
                if (!g || !pts.current.has(e.pointerId)) return
                pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
                const list = [...pts.current.values()]
                if (list.length === 2 && g.dist) {
                  const d = Math.hypot(list[0].x - list[1].x, list[0].y - list[1].y)
                  zoomAt((list[0].x + list[1].x) / 2, (list[0].y + list[1].y) / 2, d / g.dist, g.vb)
                  return
                }
                const dx = e.clientX - g.start.x
                const dy = e.clientY - g.start.y
                if (!g.moved && Math.hypot(dx, dy) < 8) return
                g.moved = true
                const rect = svg.current!.getBoundingClientRect()
                const s = Math.max(g.vb.w / rect.width, g.vb.h / rect.height)
                setVb({ ...g.vb, x: g.vb.x - dx * s, y: g.vb.y - dy * s })
              }
            : undefined
        }
        onPointerUp={
          interactive
            ? (e) => {
                const g = gesture.current
                pts.current.delete(e.pointerId)
                if (pts.current.size) return
                gesture.current = null
                if (!g || g.moved) return
                if (g.marker) return onMarker?.(g.marker)
                const p = toPlan(e.clientX, e.clientY)
                onTap?.(p.x, p.y)
              }
            : undefined
        }
        onPointerCancel={() => {
          pts.current.clear()
          gesture.current = null
        }}
      >
        <rect x={full.x - 50} y={full.y - 50} width={full.w + 100} height={full.h + 100} fill="#fbfaf7" />
        {plan.rooms.map((room) => {
          const [rx0, rz0, rx1, rz1] = room.rect
          return (
            <g key={room.id}>
              <rect x={rx0} y={rz0} width={rx1 - rx0} height={rz1 - rz0} fill={room.ceiling ? '#f1ede6' : '#e7efe9'} />
              <text x={(rx0 + rx1) / 2} y={(rz0 + rz1) / 2} fontSize={print ? 0.34 : Math.min(0.45, vb.w / 26)} fill="#00000066" textAnchor="middle" dominantBaseline="middle">
                {room.name}
              </text>
            </g>
          )
        })}
        {built.pieces
          .filter((p) => p.kind === 'plaster' || p.kind === 'glass' || p.kind === 'door' || p.kind === 'rail')
          .filter((p) => p.y - p.h / 2 < 0.05)
          .map((p, i) => (
            <rect
              key={i}
              x={-p.len / 2}
              y={-Math.max(p.thick, 0.06) / 2}
              width={p.len}
              height={Math.max(p.thick, 0.06)}
              fill={p.kind === 'plaster' ? '#2b2f36' : p.kind === 'door' ? '#c49a6c' : '#7cc0d8'}
              transform={`translate(${p.x} ${p.z}) rotate(${(p.angle * 180) / Math.PI})`}
            />
          ))}
        {markers.map((m) => (
          <g key={m.id} data-marker={m.id} transform={`translate(${m.x} ${m.z})`} className={onMarker ? 'cursor-pointer' : undefined}>
            {selected === m.id && <circle r={r * 1.6} fill="none" stroke="#111" strokeWidth={r * 0.18} />}
            <circle r={r} fill={m.faded ? '#fff' : m.color} stroke={m.faded ? m.color : '#fff'} strokeWidth={r * 0.2} />
            <text fontSize={fs} fontWeight={700} fill={m.faded ? m.color : '#fff'} textAnchor="middle" dominantBaseline="central">
              {m.no}
            </text>
          </g>
        ))}
        {pending && (
          <g transform={`translate(${pending.x} ${pending.z})`}>
            <circle r={r * 1.5} fill="#11111122" stroke="#111" strokeWidth={r * 0.15} strokeDasharray={`${r * 0.4} ${r * 0.3}`} />
            <circle r={r * 0.35} fill="#111" />
          </g>
        )}
      </svg>
      {interactive && (
        <div className="absolute bottom-3 left-3 flex flex-col gap-1.5">
          {[
            ['+', 1.4],
            ['−', 1 / 1.4],
          ].map(([l, k]) => (
            <button
              key={l as string}
              onClick={() => {
                const rect = svg.current!.getBoundingClientRect()
                zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, k as number)
              }}
              className="grid size-10 place-items-center rounded-full bg-white text-lg shadow ring-1 ring-black/10"
              aria-label={l === '+' ? 'הגדלה' : 'הקטנה'}
            >
              {l}
            </button>
          ))}
          <button onClick={() => setVb(full)} className="grid size-10 place-items-center rounded-full bg-white text-xs shadow ring-1 ring-black/10" aria-label="כל התוכנית">
            ⤢
          </button>
        </div>
      )}
    </div>
  )
}
