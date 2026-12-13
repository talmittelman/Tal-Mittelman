// The 2D plan the inspector taps on site. Tap = drop a defect, tap a number = open it,
// pinch or wheel = zoom, drag = pan. Also used read-only (no handlers) in the printed report.
import { useMemo, useRef, useState } from 'react'
import { color } from '../design/tokens.gen'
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
  // Markers present on first render are old news; anything added later gets circled in red pen.
  const seen = useRef<Set<string> | null>(null)
  if (!seen.current) seen.current = new Set(markers.map((m) => m.id))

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
        <defs>
          <pattern id="plan-grid" width="1" height="1" patternUnits="userSpaceOnUse">
            <path d="M1 0H0V1" fill="none" stroke={color.line} strokeWidth={0.014} />
          </pattern>
          <pattern id="plan-hatch" width="0.22" height="0.22" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <path d="M0 0V0.22" stroke={color["line-strong"]} strokeWidth={0.018} />
          </pattern>
        </defs>
        <rect x={full.x - 50} y={full.y - 50} width={full.w + 100} height={full.h + 100} fill={print ? color.surface : color.canvas} />
        {!print && <rect x={full.x - 50} y={full.y - 50} width={full.w + 100} height={full.h + 100} fill="url(#plan-grid)" />}
        {plan.rooms.map((room) => {
          const [rx0, rz0, rx1, rz1] = room.rect
          return (
            <g key={room.id}>
              <rect x={rx0} y={rz0} width={rx1 - rx0} height={rz1 - rz0} fill={room.ceiling ? color.surface : 'url(#plan-hatch)'} />
              <text x={(rx0 + rx1) / 2} y={(rz0 + rz1) / 2} fontSize={print ? 0.34 : Math.min(0.42, vb.w / 28)} fill={color.muted} textAnchor="middle" dominantBaseline="middle">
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
              fill={p.kind === 'plaster' ? color.ink : p.kind === 'door' ? '#b5aa98' : '#8fb3d1'}
              transform={`translate(${p.x} ${p.z}) rotate(${(p.angle * 180) / Math.PI})`}
            />
          ))}
        {markers.map((m) => {
          const fresh = !seen.current!.has(m.id)
          return (
            <g key={m.id} data-marker={m.id} transform={`translate(${m.x} ${m.z})`} className={onMarker ? 'cursor-pointer' : undefined} opacity={m.faded ? 0.75 : 1}>
              {/* Report-grade pin: a solid numbered disc in the severity colour on a paper halo.
                  Defects carried from earlier visits are outlined, not filled. */}
              <circle r={r * 1.18} fill={color.surface} />
              {selected === m.id && <circle r={r * 1.6} fill="none" stroke={color.ink} strokeWidth={r * 0.1} />}
              <circle
                r={r * 0.95}
                fill={m.faded ? color.surface : m.color}
                stroke={m.color}
                strokeWidth={r * (m.faded ? 0.14 : 0)}
                strokeDasharray={m.faded ? `${r * 0.32} ${r * 0.2}` : undefined}
                className={fresh && !m.faded ? 'pin-drop' : undefined}
              />
              <text fontSize={fs} fontWeight={700} fill={m.faded ? m.color : color.surface} textAnchor="middle" dominantBaseline="central">
                {m.no}
              </text>
            </g>
          )
        })}
        {pending && (
          <g transform={`translate(${pending.x} ${pending.z})`} stroke={color.action} strokeLinecap="round" fill="none">
            <circle r={r * 1.1} fill={color['action-soft']} fillOpacity={0.7} strokeWidth={r * 0.14} />
            <path d={`M0 ${-r * 1.8}V${-r * 0.6}M0 ${r * 0.6}V${r * 1.8}M${-r * 1.8} 0H${-r * 0.6}M${r * 0.6} 0H${r * 1.8}`} strokeWidth={r * 0.14} />
          </g>
        )}
      </svg>
      {interactive && (
        <span className="pointer-events-none absolute bottom-3 left-3 rounded-control bg-surface/90 px-1.5 py-0.5 text-[11px] text-muted ring-1 ring-line">Square = 1 m</span>
      )}
      {interactive && (
        <div className="absolute bottom-3 right-3 flex flex-col gap-1.5">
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
              className="grid size-11 place-items-center rounded-control bg-surface text-lg text-ink ring-1 ring-line active:bg-canvas"
              aria-label={l === '+' ? 'Zoom in' : 'Zoom out'}
            >
              {l}
            </button>
          ))}
          <button onClick={() => setVb(full)} className="grid size-11 place-items-center rounded-control bg-surface text-sm text-ink ring-1 ring-line active:bg-canvas" aria-label="Whole plan">
            ⤢
          </button>
        </div>
      )}
    </div>
  )
}

/** A defect number on a disc in its severity colour, for lists. Same mark as the pins on the plan. */
export function PenNo({ no, color: c, size = 32 }: { no: number; color: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="-1 -1 2 2" className="shrink-0" aria-label={`Defect ${no}`}>
      <circle r={0.92} fill={c} />
      <text fontSize={no > 99 ? 0.62 : 0.8} fontWeight={700} fill={color.surface} textAnchor="middle" dominantBaseline="central">
        {no}
      </text>
    </svg>
  )
}
