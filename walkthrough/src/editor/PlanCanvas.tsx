import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { dist, lerp, planBounds, projectOnSegment, wallLengthM, clampOpeningT } from './geometry'
import { useEditor } from './store'
import { DEFAULTS, type Opening, type Pt, type RoomRect, type Wall } from './types'

type View = { tx: number; ty: number; s: number }
type Drag =
  | { kind: 'pan'; sx: number; sy: number; v: View }
  | { kind: 'endpoint'; ends: { wallId: string; end: 'a' | 'b' }[] }
  | { kind: 'opening'; id: string }
  | null

const SNAP_PX = 12 // screen pixels
const ANGLE_SNAP_DEG = 7

const fmt = (m: number) => `${m.toFixed(2)} m`

/** Snap a point to wall endpoints, then (if drawing from `from`) to horizontal/vertical/45°. */
function snap(raw: Pt, walls: Wall[], scale: number, from: Pt | null, free: boolean): Pt {
  let best: Pt | null = null
  let bestD = SNAP_PX / scale
  for (const w of walls)
    for (const p of [w.a, w.b]) {
      const d = dist(raw, p)
      if (d < bestD) (best = p), (bestD = d)
    }
  if (best) return best
  if (!from || free) return raw
  const ang = Math.atan2(raw.y - from.y, raw.x - from.x)
  const step = Math.PI / 4
  const snapped = Math.round(ang / step) * step
  if (Math.abs(ang - snapped) < (ANGLE_SNAP_DEG * Math.PI) / 180) {
    const len = dist(from, raw)
    return { x: from.x + Math.cos(snapped) * len, y: from.y + Math.sin(snapped) * len }
  }
  return raw
}

export function PlanCanvas() {
  const plan = useEditor((s) => s.plan)
  const tool = useEditor((s) => s.tool)
  const selectedId = useEditor((s) => s.selectedId)
  const calibration = useEditor((s) => s.calibration)
  const ref = useRef<HTMLDivElement>(null)
  const [view, setView] = useState<View>({ tx: 40, ty: 40, s: 0.5 })
  const [cursor, setCursor] = useState<Pt | null>(null)
  const [shift, setShift] = useState(false)
  const [wallStart, setWallStart] = useState<Pt | null>(null)
  const [calibStart, setCalibStart] = useState<Pt | null>(null)
  const [roomStart, setRoomStart] = useState<Pt | null>(null)
  const drag = useRef<Drag>(null)
  const spaceDown = useRef(false)
  const mpp = plan.metersPerPx

  const fit = useCallback(() => {
    const el = ref.current
    if (!el) return
    const b = planBounds(plan)
    const w = Math.max(1, b.maxX - b.minX)
    const h = Math.max(1, b.maxY - b.minY)
    const s = Math.min((el.clientWidth - 60) / w, (el.clientHeight - 60) / h)
    setView({ s, tx: (el.clientWidth - w * s) / 2 - b.minX * s, ty: (el.clientHeight - h * s) / 2 - b.minY * s })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan.image?.src, plan.walls.length === 0, plan.stamp])
  useLayoutEffect(fit, [fit])

  // Tool switches abandon any half-finished gesture.
  useEffect(() => {
    setWallStart(null)
    setCalibStart(null)
    setRoomStart(null)
  }, [tool])

  // Wheel zoom around the cursor (non-passive so we can stop page scroll).
  useEffect(() => {
    const el = ref.current!
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const r = el.getBoundingClientRect()
      const mx = e.clientX - r.left
      const my = e.clientY - r.top
      setView((v) => {
        const s = Math.min(20, Math.max(0.02, v.s * Math.exp(-e.deltaY * 0.0015)))
        return { s, tx: mx - ((mx - v.tx) * s) / v.s, ty: my - ((my - v.ty) * s) / v.s }
      })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === 'Shift') setShift(true)
      if (e.code === 'Space' && !(e.target instanceof HTMLInputElement)) spaceDown.current = true
      if (e.key === 'Escape') {
        setWallStart(null)
        setCalibStart(null)
        setRoomStart(null)
        useEditor.getState().setCalibrationPoints(null)
      }
      if (e.key === 'f' && !(e.target instanceof HTMLInputElement)) fit()
    }
    const up = (e: KeyboardEvent) => {
      if (e.key === 'Shift') setShift(false)
      if (e.code === 'Space') spaceDown.current = false
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
    }
  }, [fit])

  const toPlan = (e: { clientX: number; clientY: number }): Pt => {
    const r = ref.current!.getBoundingClientRect()
    return { x: (e.clientX - r.left - view.tx) / view.s, y: (e.clientY - r.top - view.ty) / view.s }
  }

  const hitOpening = (p: Pt): Opening | null => {
    for (const o of plan.openings) {
      const w = plan.walls.find((w) => w.id === o.wallId)
      if (!w) continue
      const c = lerp(w.a, w.b, o.t)
      if (dist(p, c) < Math.max(o.width / mpp / 2, 8 / view.s)) return o
    }
    return null
  }
  const hitWall = (p: Pt): { wall: Wall; t: number } | null => {
    let best: { wall: Wall; t: number; d: number } | null = null
    for (const w of plan.walls) {
      const { t, d } = projectOnSegment(p, w.a, w.b)
      const tol = Math.max(w.thickness / mpp / 2, 8 / view.s)
      if (d < tol && (!best || d < best.d)) best = { wall: w, t, d }
    }
    return best
  }

  const hitRoom = (p: Pt): RoomRect | null =>
    plan.rooms.find((r) => p.x >= Math.min(r.a.x, r.b.x) && p.x <= Math.max(r.a.x, r.b.x) && p.y >= Math.min(r.a.y, r.b.y) && p.y <= Math.max(r.a.y, r.b.y)) ?? null

  const onPointerDown = (e: React.PointerEvent) => {
    ;(e.target as Element).setPointerCapture?.(e.pointerId)
    const st = useEditor.getState()
    const raw = toPlan(e)
    if (e.button === 1 || e.button === 2 || spaceDown.current) {
      if (e.button === 2 && wallStart) return setWallStart(null) // right-click ends the wall chain
      drag.current = { kind: 'pan', sx: e.clientX, sy: e.clientY, v: view }
      return
    }
    if (tool === 'wall') {
      const p = snap(raw, plan.walls, view.s, wallStart, e.shiftKey)
      if (!wallStart) return setWallStart(p)
      if (dist(p, wallStart) * mpp < 0.05) return setWallStart(null) // click on the same spot = finish
      st.addWall(wallStart, p)
      // Closing a loop on an existing endpoint ends the chain.
      const closed = plan.walls.some((w) => dist(w.a, p) < 1e-6 || dist(w.b, p) < 1e-6)
      setWallStart(closed ? null : p)
      return
    }
    if (tool === 'room') {
      // Rooms snap to wall corners so floors meet the walls.
      setRoomStart(snap(raw, plan.walls, view.s, null, e.shiftKey))
      return
    }
    if (tool === 'calibrate') {
      if (!calibStart) {
        setCalibStart(raw)
        st.setCalibrationPoints(null)
      } else {
        st.setCalibrationPoints({ a: calibStart, b: snap(raw, [], view.s, calibStart, e.shiftKey) })
        setCalibStart(null)
      }
      return
    }
    if (tool === 'door' || tool === 'window') {
      const h = hitWall(raw)
      if (h) st.addOpening(h.wall.id, h.t, tool)
      return
    }
    // select
    const sel = st.selectedId ? plan.walls.find((w) => w.id === st.selectedId) : null
    if (sel) {
      for (const end of ['a', 'b'] as const) {
        if (dist(raw, sel[end]) < 10 / view.s) {
          const pt = sel[end]
          // Drag every endpoint sitting on this spot, so connected walls stay connected.
          const ends = plan.walls.flatMap((w) =>
            (['a', 'b'] as const).filter((k) => dist(w[k], pt) < 0.5).map((k) => ({ wallId: w.id, end: k })),
          )
          st.commit((p) => ({ ...p })) // one undo step for the whole drag
          drag.current = { kind: 'endpoint', ends }
          return
        }
      }
    }
    const o = hitOpening(raw)
    if (o) {
      st.select(o.id)
      st.commit((p) => ({ ...p }))
      drag.current = { kind: 'opening', id: o.id }
      return
    }
    const w = hitWall(raw)
    if (w) return st.select(w.wall.id)
    const rm = hitRoom(raw)
    if (rm) return st.select(rm.id)
    st.select(null)
    drag.current = { kind: 'pan', sx: e.clientX, sy: e.clientY, v: view }
  }

  const onPointerMove = (e: React.PointerEvent) => {
    const raw = toPlan(e)
    const d = drag.current
    if (d?.kind === 'pan') {
      return setView({ ...d.v, tx: d.v.tx + e.clientX - d.sx, ty: d.v.ty + e.clientY - d.sy })
    }
    if (d?.kind === 'endpoint') {
      const others = plan.walls.filter((w) => !d.ends.some((x) => x.wallId === w.id))
      const p = snap(raw, others, view.s, null, e.shiftKey)
      useEditor.setState((s) => ({
        plan: {
          ...s.plan,
          walls: s.plan.walls.map((w) => {
            const hits = d.ends.filter((x) => x.wallId === w.id)
            return hits.length ? { ...w, ...Object.fromEntries(hits.map((h) => [h.end, p])) } : w
          }),
        },
      }))
      return
    }
    if (d?.kind === 'opening') {
      useEditor.setState((s) => ({
        plan: {
          ...s.plan,
          openings: s.plan.openings.map((o) => {
            if (o.id !== d.id) return o
            const w = s.plan.walls.find((w) => w.id === o.wallId)
            if (!w) return o
            const { t } = projectOnSegment(raw, w.a, w.b)
            return { ...o, t: clampOpeningT(t, o.width, wallLengthM(w, s.plan.metersPerPx)) }
          }),
        },
      }))
      return
    }
    setCursor(raw)
  }

  const onPointerUp = (e: React.PointerEvent) => {
    drag.current = null
    if (tool === 'room' && roomStart) {
      const end = snap(toPlan(e), plan.walls, view.s, null, e.shiftKey)
      if (Math.abs(end.x - roomStart.x) * mpp > 0.5 && Math.abs(end.y - roomStart.y) * mpp > 0.5) useEditor.getState().addRoom(roomStart, end)
      setRoomStart(null)
    }
  }

  // ---- derived preview geometry ----
  const k = 1 / view.s // screen px → plan px
  const preview = tool === 'wall' && wallStart && cursor ? snap(cursor, plan.walls, view.s, wallStart, shift) : null
  const hoverSnap = (tool === 'wall' && !wallStart) || tool === 'room' ? (cursor ? snap(cursor, plan.walls, view.s, null, true) : null) : null
  const hoverWall = (tool === 'door' || tool === 'window') && cursor ? hitWall(cursor) : null
  const imgW = plan.image?.w ?? DEFAULTS.blankCanvas.w
  const imgH = plan.image?.h ?? DEFAULTS.blankCanvas.h
  const gridPx = 1 / mpp // one meter
  const cursorStyle = tool === 'select' ? 'default' : 'crosshair'

  return (
    <div
      ref={ref}
      className="relative h-full w-full overflow-hidden bg-[#1b1e24]"
      style={{ cursor: cursorStyle, touchAction: 'none' }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerLeave={() => setCursor(null)}
      onContextMenu={(e) => e.preventDefault()}
      onDoubleClick={() => setWallStart(null)}
      dir="ltr"
    >
      <svg className="absolute inset-0 h-full w-full">
        <defs>
          <pattern id="grid" width={gridPx} height={gridPx} patternUnits="userSpaceOnUse">
            <path d={`M ${gridPx} 0 L 0 0 0 ${gridPx}`} fill="none" stroke="#ffffff14" strokeWidth={k} />
          </pattern>
        </defs>
        <g transform={`translate(${view.tx} ${view.ty}) scale(${view.s})`}>
          {plan.image ? (
            <image href={plan.image.src} x={0} y={0} width={imgW} height={imgH} opacity={0.9} style={{ imageRendering: 'auto' }} />
          ) : (
            <rect x={0} y={0} width={imgW} height={imgH} fill="#23272f" />
          )}
          <rect x={0} y={0} width={imgW} height={imgH} fill="url(#grid)" pointerEvents="none" />

          {plan.rooms.map((r) => {
            const x = Math.min(r.a.x, r.b.x)
            const y = Math.min(r.a.y, r.b.y)
            const w = Math.abs(r.b.x - r.a.x)
            const h = Math.abs(r.b.y - r.a.y)
            const sel = r.id === selectedId
            return (
              <g key={r.id} pointerEvents="none">
                <rect x={x} y={y} width={w} height={h} fill={sel ? '#f5b54433' : '#22c55e1f'} stroke={sel ? '#f5b544' : '#22c55e'} strokeWidth={1.5 * k} strokeDasharray={`${6 * k} ${4 * k}`} />
                <text x={x + w / 2} y={y + h / 2} fontSize={14 * k} fill="#fff" textAnchor="middle" dominantBaseline="middle" fontFamily="system-ui">
                  {r.name} · {(w * h * mpp * mpp).toFixed(1)} m²
                </text>
              </g>
            )
          })}
          {roomStart && cursor && (
            <rect pointerEvents="none" x={Math.min(roomStart.x, cursor.x)} y={Math.min(roomStart.y, cursor.y)} width={Math.abs(cursor.x - roomStart.x)} height={Math.abs(cursor.y - roomStart.y)} fill="#22c55e22" stroke="#22c55e" strokeWidth={2 * k} />
          )}

          {plan.walls.map((w) => {
            const sel = w.id === selectedId
            return (
              <g key={w.id}>
                <line x1={w.a.x} y1={w.a.y} x2={w.b.x} y2={w.b.y} stroke={sel ? '#f5b544' : '#3b82f6'} strokeOpacity={0.75} strokeWidth={w.thickness / mpp} strokeLinecap="square" />
                {sel && <WallLabel w={w} mpp={mpp} k={k} />}
              </g>
            )
          })}

          {plan.openings.map((o) => {
            const w = plan.walls.find((w) => w.id === o.wallId)
            return w ? <OpeningMark key={o.id} o={o} w={w} mpp={mpp} k={k} selected={o.id === selectedId} /> : null
          })}

          {/* endpoint handles of the selected wall */}
          {tool === 'select' &&
            plan.walls
              .filter((w) => w.id === selectedId)
              .flatMap((w) => [w.a, w.b])
              .map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={6 * k} fill="#fff" stroke="#f5b544" strokeWidth={2 * k} />)}

          {preview && wallStart && (
            <g pointerEvents="none">
              <line x1={wallStart.x} y1={wallStart.y} x2={preview.x} y2={preview.y} stroke="#60a5fa" strokeWidth={DEFAULTS.wallThickness / mpp} strokeOpacity={0.45} strokeLinecap="square" />
              <line x1={wallStart.x} y1={wallStart.y} x2={preview.x} y2={preview.y} stroke="#fff" strokeWidth={1.5 * k} strokeDasharray={`${6 * k} ${4 * k}`} />
              <Label p={lerp(wallStart, preview, 0.5)} k={k} text={fmt(dist(wallStart, preview) * mpp)} />
            </g>
          )}
          {(hoverSnap || preview) && (
            <circle cx={(preview ?? hoverSnap)!.x} cy={(preview ?? hoverSnap)!.y} r={4 * k} fill="#fff" pointerEvents="none" />
          )}

          {hoverWall && (
            <circle cx={lerp(hoverWall.wall.a, hoverWall.wall.b, hoverWall.t).x} cy={lerp(hoverWall.wall.a, hoverWall.wall.b, hoverWall.t).y} r={(DEFAULTS[tool as 'door'].width / mpp) / 2} fill="none" stroke={tool === 'door' ? '#fb923c' : '#22d3ee'} strokeWidth={2 * k} strokeDasharray={`${4 * k} ${3 * k}`} pointerEvents="none" />
          )}

          {/* calibration */}
          {tool === 'calibrate' && calibStart && cursor && (
            <line x1={calibStart.x} y1={calibStart.y} x2={cursor.x} y2={cursor.y} stroke="#f43f5e" strokeWidth={2 * k} pointerEvents="none" />
          )}
          {calibration && (
            <g pointerEvents="none">
              <line x1={calibration.a.x} y1={calibration.a.y} x2={calibration.b.x} y2={calibration.b.y} stroke="#f43f5e" strokeWidth={2.5 * k} />
              {[calibration.a, calibration.b].map((p, i) => (
                <circle key={i} cx={p.x} cy={p.y} r={5 * k} fill="#f43f5e" />
              ))}
            </g>
          )}
        </g>
      </svg>
      <div className="pointer-events-none absolute bottom-2 left-2 rounded bg-black/50 px-2 py-1 text-[11px] text-white/70">
        Wheel = zoom · Space-drag or right button = pan · F = fit to screen · Shift = no snapping
      </div>
    </div>
  )
}

function Label({ p, k, text }: { p: Pt; k: number; text: string }) {
  return (
    <g transform={`translate(${p.x} ${p.y}) scale(${k})`} pointerEvents="none">
      <rect x={-34} y={-22} width={68} height={18} rx={4} fill="#000000b0" />
      <text x={0} y={-9} fontSize={12} fill="#fff" textAnchor="middle" fontFamily="system-ui">
        {text}
      </text>
    </g>
  )
}

function WallLabel({ w, mpp, k }: { w: Wall; mpp: number; k: number }) {
  return <Label p={lerp(w.a, w.b, 0.5)} k={k} text={fmt(dist(w.a, w.b) * mpp)} />
}

function OpeningMark({ o, w, mpp, k, selected }: { o: Opening; w: Wall; mpp: number; k: number; selected: boolean }) {
  const L = dist(w.a, w.b)
  const half = o.width / mpp / 2 / L
  const p0 = lerp(w.a, w.b, o.t - half)
  const p1 = lerp(w.a, w.b, o.t + half)
  const color = o.kind === 'door' ? '#fb923c' : '#22d3ee'
  const ux = (w.b.x - w.a.x) / L
  const uy = (w.b.y - w.a.y) / L
  const r = o.width / mpp
  // Door swing: quarter circle hinged at p0, opening to the wall's left normal.
  const leaf = { x: p0.x - uy * r, y: p0.y + ux * r }
  return (
    <g pointerEvents="none">
      <line x1={p0.x} y1={p0.y} x2={p1.x} y2={p1.y} stroke="#1b1e24" strokeWidth={w.thickness / mpp + 1} />
      <line x1={p0.x} y1={p0.y} x2={p1.x} y2={p1.y} stroke={color} strokeWidth={(selected ? 4 : 2.5) * k} />
      {o.kind === 'door' && (
        <>
          <line x1={p0.x} y1={p0.y} x2={leaf.x} y2={leaf.y} stroke={color} strokeWidth={1.5 * k} />
          <path d={`M ${leaf.x} ${leaf.y} A ${r} ${r} 0 0 0 ${p1.x} ${p1.y}`} fill="none" stroke={color} strokeWidth={1 * k} strokeDasharray={`${4 * k} ${3 * k}`} />
        </>
      )}
      {selected && <circle cx={(p0.x + p1.x) / 2} cy={(p0.y + p1.y) / 2} r={5 * k} fill={color} />}
    </g>
  )
}
