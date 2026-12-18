// The plan sheet you draw on. It looks like the deliverable (black walls on white paper, a 1 m
// grid), not like a CAD screen, and every tool is one gesture:
//   Wall, Room, Scale  → drag from one point to the other, or click the two points.
//   Door, Window       → click a wall; the tool then hands back to Select with the new opening picked.
//   Select             → click to pick, drag ends and openings, drag empty paper to move around.
// Nothing follows the mouse between gestures except a small snap dot.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { player, teleport } from '../lib/player'
import { clampOpeningT, dist, lerp, planBounds, projectOnSegment, wallLengthM } from './geometry'
import { FurnGlyph } from './furnGlyph'
import { C, roomKind } from './planStyle'
import { useEditor } from './store'
import { DEFAULTS, type Drawing, type Opening, type Pt, type RoomRect, type Tool, type Wall } from './types'
import { rotOf, type Furniture } from '../data/plan'
import { furnName, hitFurniture, keepInside, movedTo, roomAtM, snapM, toWorld, TURN_STEP } from './furniture'
import type { FurnitureKind } from '../data/plan'

/** Drag-and-drop type for a catalog piece (its FurnitureKind). */
export const FURN_MIME = 'application/x-redwalk-furniture'

type View = { tx: number; ty: number; s: number }
type DrawTool = 'wall' | 'room' | 'calibrate'
type Gesture =
  | { kind: 'pan'; sx: number; sy: number; v: View }
  | { kind: 'draw'; tool: DrawTool; start: Pt; sx: number; sy: number; moved: boolean }
  | { kind: 'endpoint'; ends: { wallId: string; end: 'a' | 'b' }[]; moved: boolean }
  | { kind: 'opening'; id: string }
  | { kind: 'walker' }
  | { kind: 'wall'; id: string; start: Pt; sx: number; sy: number; moved: boolean; base: Drawing }
  | { kind: 'room'; id: string; x: 'a' | 'b'; y: 'a' | 'b'; moved: boolean }
  | { kind: 'pinch'; d0: number; mx: number; my: number; v: View }
  | { kind: 'furn'; id: string; grab: [number, number]; at0: [number, number]; from: RoomRect | null; sx: number; sy: number; moved: boolean }
  | { kind: 'furnTurn'; id: string; moved: boolean }
  | null

const SNAP_PX = 12 // screen pixels
const ANGLE_SNAP_DEG = 7
const CLICK_PX = 4 // a press that moves less than this is a click
const STEP_M = 0.05 // a dragged wall moves in 5 cm steps

/**
 * Slide a wall sideways by `d` pixels along its normal. Walls that end on it stretch to follow and
 * rooms that sit against it grow or shrink, so the plan stays closed.
 */
function slideWall(base: Drawing, id: string, d: number): Drawing {
  const w = base.walls.find((x) => x.id === id)
  if (!w) return base
  const L = dist(w.a, w.b) || 1
  const ux = (w.b.x - w.a.x) / L
  const uy = (w.b.y - w.a.y) / L
  const n = { x: -uy * d, y: ux * d }
  const move = (p: Pt): Pt => ({ x: p.x + n.x, y: p.y + n.y })
  const near = w.thickness / base.metersPerPx / 2 + 2
  const walls = base.walls.map((o) => {
    if (o.id === id) return { ...o, a: move(o.a), b: move(o.b) }
    const oL = dist(o.a, o.b) || 1
    // A wall running the same way is a continuation, not a wall that ends here: leave it.
    if (Math.abs(((o.b.x - o.a.x) / oL) * uy - ((o.b.y - o.a.y) / oL) * ux) < 0.05) return o
    const on = (p: Pt) => projectOnSegment(p, w.a, w.b).d < 1.5
    return { ...o, a: on(o.a) ? move(o.a) : o.a, b: on(o.b) ? move(o.b) : o.b }
  })
  const upright = Math.abs(ux) < 0.02
  const level = Math.abs(uy) < 0.02
  const rooms = base.rooms.map((r) => {
    if (upright) {
      if (Math.max(r.a.y, r.b.y) < Math.min(w.a.y, w.b.y) || Math.min(r.a.y, r.b.y) > Math.max(w.a.y, w.b.y)) return r
      const fix = (p: Pt) => (Math.abs(p.x - w.a.x) < near ? { ...p, x: p.x + n.x } : p)
      return { ...r, a: fix(r.a), b: fix(r.b) }
    }
    if (level) {
      if (Math.max(r.a.x, r.b.x) < Math.min(w.a.x, w.b.x) || Math.min(r.a.x, r.b.x) > Math.max(w.a.x, w.b.x)) return r
      const fix = (p: Pt) => (Math.abs(p.y - w.a.y) < near ? { ...p, y: p.y + n.y } : p)
      return { ...r, a: fix(r.a), b: fix(r.b) }
    }
    return r
  })
  return { ...base, walls, rooms }
}

const fmt = (m: number) => `${m.toFixed(2)} m`

/** Snap a point to wall endpoints, then (if drawing from `from`) to horizontal/vertical/45°. */
function snap(raw: Pt, walls: Wall[], scale: number, from: Pt | null, free: boolean): { p: Pt; onEnd: boolean } {
  let best: Pt | null = null
  let bestD = SNAP_PX / scale
  for (const w of walls)
    for (const p of [w.a, w.b]) {
      const d = dist(raw, p)
      if (d < bestD) (best = p), (bestD = d)
    }
  if (best) return { p: best, onEnd: true }
  if (!from || free) return { p: raw, onEnd: false }
  const ang = Math.atan2(raw.y - from.y, raw.x - from.x)
  const step = Math.PI / 4
  const snapped = Math.round(ang / step) * step
  if (Math.abs(ang - snapped) < (ANGLE_SNAP_DEG * Math.PI) / 180) {
    const len = dist(from, raw)
    return { p: { x: from.x + Math.cos(snapped) * len, y: from.y + Math.sin(snapped) * len }, onEnd: false }
  }
  return { p: raw, onEnd: false }
}

/**
 * `walker` shows where the 3D walk is standing (and looking) on the plan. Drag that marker, or
 * double-click any spot, to stand there.
 */
/** A numbered comment pin on the plan, in meters. */
export type PlanPin = { id: string; no: number; x: number; z: number }

export function PlanCanvas({ walker = false, pins = [], onPin, hideFurniture = false }: { walker?: boolean; pins?: PlanPin[]; onPin?: (id: string) => void; hideFurniture?: boolean }) {
  const plan = useEditor((s) => s.plan)
  const tool = useEditor((s) => s.tool)
  const selectedId = useEditor((s) => s.selectedId)
  const calibration = useEditor((s) => s.calibration)
  const showImage = useEditor((s) => s.showImage)
  const ref = useRef<HTMLDivElement>(null)
  const [view, setView] = useState<View>({ tx: 40, ty: 40, s: 0.5 })
  const [cursor, setCursor] = useState<Pt | null>(null)
  const [shift, setShift] = useState(false)
  // A click-click gesture in progress: first point placed, waiting for the second click.
  const [anchor, setAnchor] = useState<{ tool: DrawTool; start: Pt } | null>(null)
  const [dragging, setDragging] = useState<Gesture>(null)
  const gesture = useRef<Gesture>(null)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const spaceDown = useRef(false)
  const mpp = plan.metersPerPx

  const setGesture = (g: Gesture) => {
    gesture.current = g
    setDragging(g)
  }

  const fit = useCallback(() => {
    const el = ref.current
    if (!el) return
    // Once there are walls, frame the drawing itself, not the whole uploaded page with its title block.
    const b = planBounds(plan.walls.length ? { ...plan, image: null } : plan)
    const w = Math.max(1, b.maxX - b.minX)
    const h = Math.max(1, b.maxY - b.minY)
    // Leave room for the floating controls: dock on top (desktop) or at the bottom with its hint (phone).
    const phone = el.clientWidth < 768
    const top = phone ? 76 : 100
    const dims = 36 // the dimension strings sit outside the walls
    const bottom = (phone ? 150 : 64) + dims
    const side = (phone ? 16 : 48) + dims
    const s = Math.min((el.clientWidth - side * 2) / w, (el.clientHeight - top - bottom) / h)
    setView({ s, tx: (el.clientWidth - w * s) / 2 - b.minX * s, ty: top + (el.clientHeight - top - bottom - h * s) / 2 - b.minY * s })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan.image?.src, plan.walls.length === 0, plan.stamp])
  useLayoutEffect(fit, [fit])

  const zoomAt = useCallback((f: number, mx?: number, my?: number) => {
    const el = ref.current
    if (!el) return
    const x = mx ?? el.clientWidth / 2
    const y = my ?? el.clientHeight / 2
    setView((v) => {
      const s = Math.min(20, Math.max(0.02, v.s * f))
      return { s, tx: x - ((x - v.tx) * s) / v.s, ty: y - ((y - v.ty) * s) / v.s }
    })
  }, [])

  // A tool change abandons any half-finished gesture.
  useEffect(() => {
    setAnchor(null)
    setGesture(null)
  }, [tool])

  // Wheel zooms around the cursor; a sideways two-finger swipe pans.
  useEffect(() => {
    const el = ref.current!
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const r = el.getBoundingClientRect()
      if (!e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        setView((v) => ({ ...v, tx: v.tx - e.deltaX }))
        return
      }
      zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX - r.left, e.clientY - r.top)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoomAt])

  useEffect(() => {
    const typing = (e: KeyboardEvent) => e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement
    const down = (e: KeyboardEvent) => {
      if (e.key === 'Shift') setShift(true)
      if (e.code === 'Space' && !typing(e)) spaceDown.current = true
      if (e.key === 'Escape') {
        const st = useEditor.getState()
        // Step back one level at a time: the open gesture, the scale line, the tool, the selection.
        if (gesture.current?.kind === 'draw' || anchor) {
          setAnchor(null)
          setGesture(null)
        } else if (st.calibration) st.setCalibrationPoints(null)
        else if (st.tool !== 'select') st.setTool('select')
        else st.select(null)
      }
      if (e.key.toLowerCase() === 'f' && !typing(e) && !e.ctrlKey && !e.metaKey) fit()
      if ((e.key === '+' || e.key === '=') && !typing(e)) zoomAt(1.25)
      if (e.key === '-' && !typing(e)) zoomAt(0.8)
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
  }, [fit, zoomAt, anchor])

  const local = (e: { clientX: number; clientY: number }) => {
    const r = ref.current!.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }
  const toPlan = (e: { clientX: number; clientY: number }): Pt => {
    const l = local(e)
    return { x: (l.x - view.tx) / view.s, y: (l.y - view.ty) / view.s }
  }
  const toScreen = (p: Pt) => ({ x: p.x * view.s + view.tx, y: p.y * view.s + view.ty })

  const hitOpening = (p: Pt): Opening | null => {
    for (const o of plan.openings) {
      const w = plan.walls.find((w) => w.id === o.wallId)
      if (!w) continue
      const c = lerp(w.a, w.b, o.t)
      if (dist(p, c) < Math.max(o.width / mpp / 2, 10 / view.s)) return o
    }
    return null
  }
  const hitWall = (p: Pt): { wall: Wall; t: number } | null => {
    let best: { wall: Wall; t: number; d: number } | null = null
    for (const w of plan.walls) {
      const { t, d } = projectOnSegment(p, w.a, w.b)
      const tol = Math.max(w.thickness / mpp / 2, 9 / view.s)
      if (d < tol && (!best || d < best.d)) best = { wall: w, t, d }
    }
    return best
  }
  const hitRoom = (p: Pt): RoomRect | null =>
    plan.rooms.find((r) => p.x >= Math.min(r.a.x, r.b.x) && p.x <= Math.max(r.a.x, r.b.x) && p.y >= Math.min(r.a.y, r.b.y) && p.y <= Math.max(r.a.y, r.b.y)) ?? null
  const hitEnd = (p: Pt) => {
    const sel = plan.walls.find((w) => w.id === useEditor.getState().selectedId)
    if (!sel) return null
    for (const end of ['a', 'b'] as const) if (dist(p, sel[end]) < 12 / view.s) return sel[end]
    return null
  }

  /** A corner handle of the picked room: which of its two points holds that corner's x and y. */
  const hitRoomCorner = (p: Pt): { id: string; x: 'a' | 'b'; y: 'a' | 'b' } | null => {
    const r = plan.rooms.find((r) => r.id === useEditor.getState().selectedId)
    if (!r) return null
    for (const x of ['a', 'b'] as const) for (const y of ['a', 'b'] as const) if (dist(p, { x: r[x].x, y: r[y].y }) < 12 / view.s) return { id: r.id, x, y }
    return null
  }

  /** The picked piece of furniture, if any. */
  const pickedFurn = (): Furniture | null => plan.furniture?.find((f) => f.id === useEditor.getState().selectedId) ?? null
  /** Where the turn handle of a piece sits: in front of it, at least a thumb away. */
  const turnHandle = (f: Furniture): Pt => {
    const [x, z] = toWorld(f, 0, f.size[1] / 2 + Math.max(0.3, 26 / view.s * mpp))
    return { x: x / mpp, y: z / mpp }
  }
  const hitTurn = (p: Pt) => {
    const f = pickedFurn()
    return f && dist(p, turnHandle(f)) < 12 / view.s ? f : null
  }
  const hitFurn = (p: Pt) => {
    const sel = pickedFurn()
    // The picked piece first, so a piece on a rug stays easy to grab once picked.
    if (sel && hitFurniture({ ...plan, furniture: [sel] }, p.x * mpp, p.y * mpp, 4 / view.s * mpp)) return sel
    return hitFurniture(plan, p.x * mpp, p.y * mpp, 3 / view.s * mpp)
  }

  /** Stand the 3D walk on a spot of the plan, if it is inside a room, kept clear of that room's walls. */
  const standAt = (p: Pt, turn: boolean) => {
    const r = hitRoom(p)
    if (!r) return
    const pad = Math.min(0.4 / mpp, Math.abs(r.b.x - r.a.x) / 2, Math.abs(r.b.y - r.a.y) / 2)
    const x = Math.min(Math.max(p.x, Math.min(r.a.x, r.b.x) + pad), Math.max(r.a.x, r.b.x) - pad) * mpp
    const z = Math.min(Math.max(p.y, Math.min(r.a.y, r.b.y) + pad), Math.max(r.a.y, r.b.y) - pad) * mpp
    // Arriving by double-click, keep looking the way you travelled, so the jump reads as a step forward.
    teleport(x, z, turn ? Math.atan2(-(x - player.x), -(z - player.z)) : player.yaw)
  }

  const finish = (t: DrawTool, a: Pt, b: Pt) => {
    const st = useEditor.getState()
    setAnchor(null)
    if (t === 'wall') {
      if (dist(a, b) * mpp >= 0.1) st.addWall(a, b)
      return
    }
    if (t === 'room') {
      if (Math.abs(b.x - a.x) * mpp > 0.5 && Math.abs(b.y - a.y) * mpp > 0.5) {
        st.addRoom(a, b)
        const id = useEditor.getState().selectedId
        st.setTool('select')
        st.select(id)
      }
      return
    }
    if (dist(a, b) * view.s > 8) st.setCalibrationPoints({ a, b })
  }

  const pointFor = (t: DrawTool, raw: Pt, from: Pt | null, free: boolean) =>
    t === 'calibrate' ? snap(raw, [], view.s, from, free).p : snap(raw, plan.walls, view.s, t === 'room' ? null : from, free).p

  const onPointerDown = (e: React.PointerEvent) => {
    ref.current?.setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, local(e))
    // Two fingers: pinch to zoom and move, whatever the tool.
    if (pointers.current.size === 2) {
      const [p, q] = [...pointers.current.values()]
      setAnchor(null)
      setGesture({ kind: 'pinch', d0: Math.hypot(p.x - q.x, p.y - q.y), mx: (p.x + q.x) / 2, my: (p.y + q.y) / 2, v: view })
      return
    }
    const st = useEditor.getState()
    const raw = toPlan(e)
    if (e.button === 1 || e.button === 2 || spaceDown.current) {
      setGesture({ kind: 'pan', sx: e.clientX, sy: e.clientY, v: view })
      return
    }
    if (tool === 'wall' || tool === 'room' || tool === 'calibrate') {
      if (anchor && anchor.tool === tool) {
        finish(tool, anchor.start, pointFor(tool, raw, anchor.start, e.shiftKey))
        return
      }
      if (tool === 'calibrate') st.setCalibrationPoints(null)
      setGesture({ kind: 'draw', tool, start: pointFor(tool, raw, null, e.shiftKey), sx: e.clientX, sy: e.clientY, moved: false })
      return
    }
    if (tool === 'door' || tool === 'window') {
      const h = hitWall(raw)
      if (!h) return
      st.addOpening(h.wall.id, h.t, tool)
      const id = useEditor.getState().selectedId
      st.setTool('select')
      st.select(id)
      return
    }
    // select
    if (walker && Math.hypot(raw.x - player.x / mpp, raw.y - player.z / mpp) < 14 / view.s) {
      setGesture({ kind: 'walker' })
      return
    }
    const end = hitEnd(raw)
    if (end) {
      // Drag every endpoint sitting on this spot, so connected walls stay connected.
      const ends = plan.walls.flatMap((w) => (['a', 'b'] as const).filter((k) => dist(w[k], end) < 0.5).map((k) => ({ wallId: w.id, end: k })))
      st.commit((p) => ({ ...p })) // one undo step for the whole drag
      setGesture({ kind: 'endpoint', ends, moved: false })
      return
    }
    const o = hitOpening(raw)
    if (o) {
      st.select(o.id)
      st.commit((p) => ({ ...p }))
      setGesture({ kind: 'opening', id: o.id })
      return
    }
    const corner = hitRoomCorner(raw)
    if (corner) {
      setGesture({ kind: 'room', ...corner, moved: false })
      return
    }
    const turn = hitTurn(raw)
    if (turn?.id) {
      setGesture({ kind: 'furnTurn', id: turn.id, moved: false })
      return
    }
    const fu = hitFurn(raw)
    if (fu?.id) {
      st.select(fu.id)
      // Held and dragged, the piece moves; a plain click only picks it.
      setGesture({ kind: 'furn', id: fu.id, grab: [raw.x * mpp - fu.at[0], raw.y * mpp - fu.at[1]], at0: fu.at, from: roomAtM(plan, fu.at[0], fu.at[1]), sx: e.clientX, sy: e.clientY, moved: false })
      return
    }
    const w = hitWall(raw)
    if (w) {
      st.select(w.wall.id, w.t)
      // Held and dragged, the wall slides sideways; a plain click only picks it.
      setGesture({ kind: 'wall', id: w.wall.id, start: raw, sx: e.clientX, sy: e.clientY, moved: false, base: plan })
      return
    }
    const rm = hitRoom(raw)
    st.select(rm?.id ?? null)
    setGesture({ kind: 'pan', sx: e.clientX, sy: e.clientY, v: view })
  }

  const onPointerMove = (e: React.PointerEvent) => {
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, local(e))
    const raw = toPlan(e)
    const g = gesture.current
    if (g?.kind === 'pinch') {
      const [p, q] = [...pointers.current.values()]
      if (!q) return
      const d = Math.hypot(p.x - q.x, p.y - q.y)
      const mx = (p.x + q.x) / 2
      const my = (p.y + q.y) / 2
      const s = Math.min(20, Math.max(0.02, g.v.s * (d / g.d0)))
      setView({ s, tx: mx - ((g.mx - g.v.tx) * s) / g.v.s, ty: my - ((g.my - g.v.ty) * s) / g.v.s })
      return
    }
    if (g?.kind === 'pan') return setView({ ...g.v, tx: g.v.tx + e.clientX - g.sx, ty: g.v.ty + e.clientY - g.sy })
    if (g?.kind === 'draw' && !g.moved && Math.hypot(e.clientX - g.sx, e.clientY - g.sy) >= CLICK_PX) {
      g.moved = true
      setDragging({ ...g })
    }
    if (g?.kind === 'endpoint') {
      g.moved = true
      const others = plan.walls.filter((w) => !g.ends.some((x) => x.wallId === w.id))
      const p = snap(raw, others, view.s, null, e.shiftKey).p
      useEditor.setState((s) => ({
        plan: {
          ...s.plan,
          walls: s.plan.walls.map((w) => {
            const hits = g.ends.filter((x) => x.wallId === w.id)
            return hits.length ? { ...w, ...Object.fromEntries(hits.map((h) => [h.end, p])) } : w
          }),
        },
      }))
    }
    if (g?.kind === 'wall') {
      if (!g.moved && Math.hypot(e.clientX - g.sx, e.clientY - g.sy) < CLICK_PX) return
      const w = g.base.walls.find((x) => x.id === g.id)
      if (!w) return
      if (!g.moved) {
        g.moved = true
        useEditor.getState().commit((p) => ({ ...p })) // one undo step for the whole drag
        setDragging({ ...g })
      }
      const L = dist(w.a, w.b) || 1
      const along = ((raw.x - g.start.x) * -(w.b.y - w.a.y) + (raw.y - g.start.y) * (w.b.x - w.a.x)) / L
      const step = STEP_M / mpp
      const d = e.shiftKey ? along : Math.round(along / step) * step
      const next = slideWall(g.base, g.id, d)
      useEditor.setState((s) => ({ plan: { ...s.plan, walls: next.walls, rooms: next.rooms }, pickedAt: null }))
    }
    if (g?.kind === 'room') {
      if (!g.moved) {
        g.moved = true
        useEditor.getState().commit((p) => ({ ...p }))
      }
      const p = snap(raw, plan.walls, view.s, null, e.shiftKey).p
      useEditor.setState((s) => ({
        plan: {
          ...s.plan,
          rooms: s.plan.rooms.map((r) => {
            if (r.id !== g.id) return r
            const next = { ...r, a: { ...r.a }, b: { ...r.b } }
            next[g.x].x = p.x
            next[g.y].y = p.y
            return next
          }),
        },
      }))
    }
    if (g?.kind === 'furn') {
      if (!g.moved && Math.hypot(e.clientX - g.sx, e.clientY - g.sy) < CLICK_PX) return
      const st = useEditor.getState()
      const f = st.plan.furniture?.find((x) => x.id === g.id)
      if (!f) return
      if (!g.moved) {
        g.moved = true
        st.commit((p) => ({ ...p })) // one undo step for the whole drag
        setDragging({ ...g })
      }
      const want: [number, number] = [snapM(raw.x * mpp - g.grab[0], e.shiftKey), snapM(raw.y * mpp - g.grab[1], e.shiftKey)]
      const to = keepInside(st.plan, f, want, g.from)
      st.updateFurniture(g.id, movedTo(to.at, to.room), false)
    }
    if (g?.kind === 'furnTurn') {
      const st = useEditor.getState()
      const f = st.plan.furniture?.find((x) => x.id === g.id)
      if (!f) return
      if (!g.moved) {
        g.moved = true
        st.commit((p) => ({ ...p }))
        setDragging({ ...g })
      }
      // The handle points where the piece's front should face.
      let a = Math.atan2(raw.x * mpp - f.at[0], raw.y * mpp - f.at[1])
      if (!e.shiftKey) a = Math.round(a / TURN_STEP) * TURN_STEP
      const q = Math.round(a / (Math.PI / 2))
      const turned = Math.abs(a - q * (Math.PI / 2)) < 1e-6 ? { turn: (((q % 4) + 4) % 4) as 0 | 1 | 2 | 3, angle: undefined } : { angle: a }
      const to = keepInside(st.plan, { ...f, ...turned }, f.at, roomAtM(st.plan, f.at[0], f.at[1]))
      st.updateFurniture(g.id, { ...turned, at: to.at }, false)
    }
    if (g?.kind === 'walker') standAt(raw, false)
    if (g?.kind === 'opening') {
      useEditor.setState((s) => ({
        plan: {
          ...s.plan,
          openings: s.plan.openings.map((o) => {
            if (o.id !== g.id) return o
            const w = s.plan.walls.find((w) => w.id === o.wallId)
            if (!w) return o
            const { t } = projectOnSegment(raw, w.a, w.b)
            return { ...o, t: clampOpeningT(t, o.width, wallLengthM(w, s.plan.metersPerPx)) }
          }),
        },
      }))
    }
    setCursor(raw)
  }

  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId)
    const g = gesture.current
    if (g?.kind === 'pinch') {
      // One finger stays down: carry on moving the plan with it.
      const rest = [...pointers.current.values()][0]
      setGesture(rest ? { kind: 'pan', sx: rest.x + (ref.current?.getBoundingClientRect().left ?? 0), sy: rest.y + (ref.current?.getBoundingClientRect().top ?? 0), v: view } : null)
      return
    }
    setGesture(null)
    if (g?.kind === 'draw') {
      if (g.moved) finish(g.tool, g.start, pointFor(g.tool, toPlan(e), g.start, e.shiftKey))
      else setAnchor({ tool: g.tool, start: g.start }) // a click: wait for the second point
    }
  }

  // ---- what to draw on top of the plan ----
  const k = 1 / view.s // screen px → plan px
  const live = dragging?.kind === 'draw' && dragging.moved ? { tool: dragging.tool, start: dragging.start } : anchor
  const end = live && cursor ? pointFor(live.tool, cursor, live.start, shift) : null
  const snapDot =
    cursor && (tool === 'wall' || tool === 'room') && !dragging
      ? snap(live ? end ?? cursor : cursor, plan.walls, view.s, null, true)
      : null
  const turnHover = tool === 'select' && cursor && !dragging ? hitTurn(cursor) : null
  const furnHover = tool === 'select' && cursor && !dragging && !turnHover && !hitEnd(cursor) && !hitRoomCorner(cursor) && !hitOpening(cursor) ? hitFurn(cursor) : null
  const hover = tool === 'select' && cursor && !dragging ? hitEnd(cursor) ?? hitRoomCorner(cursor) ?? hitOpening(cursor) ?? furnHover ?? hitWall(cursor)?.wall ?? hitRoom(cursor) : null
  const hoverId = hover && 'id' in hover && !('y' in hover) ? hover.id : null
  const placeOn = (tool === 'door' || tool === 'window') && cursor ? hitWall(cursor) : null
  const imgW = plan.image?.w ?? DEFAULTS.blankCanvas.w
  const imgH = plan.image?.h ?? DEFAULTS.blankCanvas.h
  const gridPx = 1 / mpp // one meter
    const cursorStyle =
    dragging?.kind === 'pan' || dragging?.kind === 'pinch' || dragging?.kind === 'walker' || dragging?.kind === 'furnTurn' || ((dragging?.kind === 'wall' || dragging?.kind === 'furn') && dragging.moved)
      ? 'grabbing'
      : tool === 'select'
        ? turnHover
          ? 'alias'
          : furnHover
          ? 'move'
          : hover && (!('id' in hover) || 'y' in hover)
          ? 'move'
          : hover
            ? 'pointer'
            : 'grab'
        : (tool === 'door' || tool === 'window') && !placeOn
          ? 'not-allowed'
          : 'crosshair'

  return (
    <div
      ref={ref}
      className="relative h-full w-full touch-none select-none overflow-hidden"
      style={{ cursor: cursorStyle, background: C.ground }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerLeave={() => setCursor(null)}
      // A piece dragged in from the furniture catalog lands where it is dropped.
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes(FURN_MIME)) e.preventDefault()
      }}
      onDrop={(e) => {
        const kind = e.dataTransfer.getData(FURN_MIME) as FurnitureKind
        if (!kind) return
        e.preventDefault()
        const p = toPlan(e)
        useEditor.getState().addFurnitureAt(kind, [p.x * mpp, p.y * mpp])
      }}
      onContextMenu={(e) => e.preventDefault()}
      onDoubleClick={(e) => {
        if (!walker || tool !== 'select') return
        standAt(toPlan(e), true)
      }}
      dir="ltr"
      data-tool={tool}
    >
      <svg className="absolute inset-0 h-full w-full">
        <defs>
          <pattern id="grid" x={-gridPx / 2} y={-gridPx / 2} width={gridPx} height={gridPx} patternUnits="userSpaceOnUse">
            <circle cx={gridPx / 2} cy={gridPx / 2} r={1.4 * k} fill={C.grid} />
          </pattern>
          <filter id="sheet-shadow" x="-5%" y="-5%" width="110%" height="110%">
            <feDropShadow dx="0" dy={2 * k} stdDeviation={6 * k} floodColor="#1a1c1e" floodOpacity="0.08" />
          </filter>
        </defs>
        <g transform={`translate(${view.tx} ${view.ty}) scale(${view.s})`}>
          {/* The sheet */}
          <rect x={0} y={0} width={imgW} height={imgH} fill={C.paper} filter="url(#sheet-shadow)" />
          {plan.image && showImage && <image href={plan.image.src} x={0} y={0} width={imgW} height={imgH} opacity={0.22} style={{ filter: 'grayscale(1)' }} />}
          <rect x={0} y={0} width={imgW} height={imgH} fill="url(#grid)"  pointerEvents="none" />

          {plan.rooms.map((r) => (
            <RoomShape key={r.id} r={r} mpp={mpp} k={k} selected={r.id === selectedId} hovered={r.id === hoverId} overImage={!!plan.image && showImage} part="fill" />
          ))}

          {!hideFurniture && plan.furniture?.map((f) => (
            <FurnShape key={f.id ?? `${f.kind}${f.at}`} f={f} mpp={mpp} k={k} selected={!!f.id && f.id === selectedId} hovered={!!f.id && f.id === furnHover?.id} />
          ))}

          {/* room names on top of the furniture, so a bed never hides which room it is in */}
          {plan.rooms.map((r) => (
            <RoomShape key={r.id} r={r} mpp={mpp} k={k} selected={false} hovered={false} overImage={false} part="label" />
          ))}

          {plan.walls.map((w) => (
              <line key={w.id} x1={w.a.x} y1={w.a.y} x2={w.b.x} y2={w.b.y} stroke={C.wallEdge} strokeWidth={Math.max(w.thickness / mpp, 2 * k) + 2.5 * k} strokeLinecap="square" />
          ))}
          {plan.walls.map((w) => {
            const sel = w.id === selectedId
            const hov = w.id === hoverId
            return (
              <line key={w.id} x1={w.a.x} y1={w.a.y} x2={w.b.x} y2={w.b.y} stroke={sel ? C.pick : C.wall} strokeOpacity={hov && !sel ? 0.72 : 1} strokeWidth={Math.max(w.thickness / mpp, 2 * k)} strokeLinecap="square" />
            )
          })}

          {plan.openings.map((o) => {
            const w = plan.walls.find((w) => w.id === o.wallId)
            return w ? <OpeningMark key={o.id} o={o} w={w} mpp={mpp} k={k} selected={o.id === selectedId} hovered={o.id === hoverId} /> : null
          })}

          {plan.walls.length > 1 && <OverallDims walls={plan.walls} mpp={mpp} k={k} />}

          {/* the selected wall: its length and its two draggable ends */}
          {tool === 'select' &&
            plan.walls
              .filter((w) => w.id === selectedId)
              .map((w) => (
                <g key={w.id}>
                  <Chip p={lerp(w.a, w.b, 0.5)} k={k} text={fmt(wallLengthM(w, mpp))} />
                  {[w.a, w.b].map((p, i) => (
                    <circle key={i} cx={p.x} cy={p.y} r={(hover === p ? 8 : 6.5) * k} fill={C.paper} stroke={C.pick} strokeWidth={2.5 * k} />
                  ))}
                </g>
              ))}

          {/* the picked room: a handle on each corner */}
          {tool === 'select' &&
            plan.rooms
              .filter((r) => r.id === selectedId)
              .flatMap((r) => [r.a.x, r.b.x].flatMap((x) => [r.a.y, r.b.y].map((y) => <rect key={`${x} ${y}`} x={x - 5.5 * k} y={y - 5.5 * k} width={11 * k} height={11 * k} rx={2 * k} fill={C.paper} stroke={C.pick} strokeWidth={2.5 * k} />)))}

          {/* the picked piece: a handle in front of it to turn it, and its size while it moves */}
          {tool === 'select' &&
            plan.furniture
              ?.filter((f) => f.id === selectedId)
              .map((f) => {
                const h = turnHandle(f)
                const [fx, fz] = toWorld(f, 0, f.size[1] / 2)
                const deg = Math.round((((rotOf(f) * 180) / Math.PI) % 360 + 360) % 360)
                return (
                  <g key={f.id}>
                    <line x1={fx / mpp} y1={fz / mpp} x2={h.x} y2={h.y} stroke={C.pick} strokeWidth={1.5 * k} />
                    <circle cx={h.x} cy={h.y} r={(turnHover ? 8 : 6.5) * k} fill={C.paper} stroke={C.pick} strokeWidth={2.5 * k} />
                    <path d={`M ${h.x - 3 * k} ${h.y - 1.5 * k} a ${3 * k} ${3 * k} 0 1 1 ${1 * k} ${3.5 * k}`} fill="none" stroke={C.pick} strokeWidth={1.3 * k} />
                    {(dragging?.kind === 'furnTurn' || (dragging?.kind === 'furn' && dragging.moved)) && (
                      <Chip p={{ x: f.at[0] / mpp, y: f.at[1] / mpp - (Math.max(f.size[0], f.size[1]) / 2 / mpp + 18 * k) }} k={k} text={dragging.kind === 'furnTurn' ? `${deg}°` : `${f.size[0].toFixed(2)} × ${f.size[1].toFixed(2)} m`} />
                    )}
                  </g>
                )
              })}

          {/* the wall, room or scale line being drawn */}
          {live && end && live.tool === 'wall' && (
            <g pointerEvents="none">
              <line x1={live.start.x} y1={live.start.y} x2={end.x} y2={end.y} stroke={C.wall} strokeOpacity={0.35} strokeWidth={DEFAULTS.wallThickness / mpp} strokeLinecap="square" />
              <line x1={live.start.x} y1={live.start.y} x2={end.x} y2={end.y} stroke={C.pick} strokeWidth={1.5 * k} />
              <circle cx={live.start.x} cy={live.start.y} r={4 * k} fill={C.pick} />
              <Chip p={lerp(live.start, end, 0.5)} k={k} text={fmt(dist(live.start, end) * mpp)} />
            </g>
          )}
          {live && end && live.tool === 'room' && (
            <g pointerEvents="none">
              <rect x={Math.min(live.start.x, end.x)} y={Math.min(live.start.y, end.y)} width={Math.abs(end.x - live.start.x)} height={Math.abs(end.y - live.start.y)} fill={C.soft} fillOpacity={0.7} stroke={C.pick} strokeWidth={1.5 * k} strokeDasharray={`${6 * k} ${4 * k}`} />
              <Chip p={{ x: (live.start.x + end.x) / 2, y: (live.start.y + end.y) / 2 }} k={k} text={`${(Math.abs(end.x - live.start.x) * mpp).toFixed(1)} × ${(Math.abs(end.y - live.start.y) * mpp).toFixed(1)} m`} />
            </g>
          )}
          {live && end && live.tool === 'calibrate' && <ScaleLine a={live.start} b={end} k={k} />}
          {calibration && !live && <ScaleLine a={calibration.a} b={calibration.b} k={k} />}

          {snapDot && <circle cx={snapDot.p.x} cy={snapDot.p.y} r={(snapDot.onEnd ? 7 : 3.5) * k} fill={snapDot.onEnd ? 'none' : C.pick} stroke={C.pick} strokeWidth={2 * k} pointerEvents="none" />}

          {/* the picked piece's size, under it, while it is not being dragged */}
          {tool === 'select' &&
            !(dragging?.kind === 'furnTurn' || (dragging?.kind === 'furn' && dragging.moved)) &&
            plan.furniture
              ?.filter((f) => f.id === selectedId)
              .map((f) => {
                const ext = (Math.abs(Math.cos(rotOf(f))) * f.size[1] + Math.abs(Math.sin(rotOf(f))) * f.size[0]) / 2
                return <Chip key={f.id} p={{ x: f.at[0] / mpp, y: (f.at[1] + ext) / mpp + 36 * k }} k={k} fill={C.pick} text={`${Math.round(f.size[0] * 100)} × ${Math.round(f.size[1] * 100)}`} />
              })}

          {pins.map((c) => (
            <g
              key={c.id}
              transform={`translate(${c.x / mpp} ${c.z / mpp})`}
              style={{ cursor: onPin ? 'pointer' : undefined }}
              onPointerDown={(e) => {
                if (!onPin) return
                e.stopPropagation()
                onPin(c.id)
              }}
            >
              <circle r={13 * k} fill={C.paper} stroke="var(--color-critical)" strokeWidth={2.2 * k} />
              <text textAnchor="middle" dominantBaseline="central" fontSize={12 * k} fontWeight={700} fill="var(--color-critical)">
                {c.no}
              </text>
            </g>
          ))}

          {walker && <YouAreHere mpp={mpp} k={k} />}

          {/* where a door or window would go */}
          {placeOn && (
            <OpeningMark
              o={{ id: 'ghost', wallId: placeOn.wall.id, kind: tool as 'door' | 'window', t: clampOpeningT(placeOn.t, DEFAULTS[tool as 'door'].width, wallLengthM(placeOn.wall, mpp)), ...DEFAULTS[tool as 'door'] }}
              w={placeOn.wall}
              mpp={mpp}
              k={k}
              selected
              hovered={false}
            />
          )}
        </g>
      </svg>

      {calibration && <ScaleForm at={toScreen(lerp(calibration.a, calibration.b, 0.5))} />}

      {/* uncalibrated reads have the "Plan read" notice in that corner instead */}
      {plan.image && plan.walls.length > 0 && !calibration && (plan.calibrated || !plan.auto) && <SizeChip />}

      <div className="absolute bottom-4 right-4 hidden w-10 flex-col items-center overflow-hidden rounded-button border border-line bg-surface text-lg shadow-sm md:flex" onPointerDown={(e) => e.stopPropagation()}>
        <button className="grid h-9 w-10 place-items-center hover:bg-panel" onClick={() => zoomAt(1.25)} aria-label="Zoom in" title="Zoom in (+)">
          +
        </button>
        <button className="h-6 w-10 border-y border-line text-[10px] tabular-nums text-muted hover:bg-panel" onClick={fit} title="Fit the plan to the screen (F)">
          {Math.round(view.s * 100)}%
        </button>
        <button className="grid h-9 w-10 place-items-center hover:bg-panel" onClick={() => zoomAt(0.8)} aria-label="Zoom out" title="Zoom out (−)">
          −
        </button>
      </div>
      <button
        className="absolute right-3 top-3 grid h-10 w-10 place-items-center rounded-control border border-line bg-surface shadow-sm md:hidden"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={fit}
        aria-label="Fit the plan to the screen"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
          <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
        </svg>
      </button>
    </div>
  )
}

/** Where the sizes come from, on the plan itself: read from its numbers, set by hand, or a guess to fix. */
function SizeChip() {
  const m = useEditor((s) => s.plan.measure)
  const calibrated = useEditor((s) => s.plan.calibrated)
  const setTool = useEditor((s) => s.setTool)
  const ok = calibrated
  const text =
    m?.source === 'dims'
      ? `Sizes from ${m.used} numbers on the plan${m.warped ? ', sketch stretched to fit them' : ''}`
      : calibrated
        ? 'Sizes set from your length'
        : 'Sizes are estimates'
  return (
    <div
      className="absolute bottom-3 left-3 flex max-w-[calc(100%-1.5rem)] items-center gap-2 rounded-control border border-line bg-surface py-1 pl-3 pr-1 text-sm shadow-sm md:max-w-[calc(100%-12rem)]"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <span className={`h-2 w-2 shrink-0 rounded-full ${ok ? 'bg-verified' : 'bg-medium'}`} aria-hidden />
      <span className="truncate">{text}</span>
      <button className={`h-8 shrink-0 rounded-control px-2 font-semibold ${ok ? 'text-muted hover:bg-panel' : 'bg-action text-on-action hover:bg-action-hover'}`} onClick={() => setTool('calibrate')}>
        {ok ? 'Check a length' : 'Set one length'}
      </button>
    </div>
  )
}

/** Type the real length of the line you just drew; the whole plan rescales to it. */
function ScaleForm({ at }: { at: { x: number; y: number } }) {
  const [m, setM] = useState('')
  const s = useEditor.getState()
  return (
    <form
      className="absolute z-20 flex -translate-x-1/2 translate-y-3 items-center gap-2 rounded-control border border-ink bg-surface p-2 shadow-lg"
      style={{ left: at.x, top: at.y }}
      onPointerDown={(e) => e.stopPropagation()}
      onSubmit={(e) => {
        e.preventDefault()
        const v = parseFloat(m.replace(',', '.'))
        if (v > 0) s.applyCalibration(v)
      }}
    >
      <label className="flex items-center gap-1.5 text-sm">
        <span className="whitespace-nowrap text-muted">Real length</span>
        <input autoFocus inputMode="decimal" className="w-20 rounded-[6px] bg-surface px-2 py-1.5 text-base tabular-nums outline-none ring-1 ring-line-strong focus:ring-2 focus:ring-focus" value={m} onChange={(e) => setM(e.target.value)} placeholder="0.90" />
        <span className="text-muted">m</span>
      </label>
      <button disabled={!(parseFloat(m.replace(',', '.')) > 0)} className="rounded-[6px] bg-ink px-3 py-1.5 text-sm font-bold text-surface disabled:opacity-40">
        Set scale
      </button>
      <button type="button" onClick={() => s.setCalibrationPoints(null)} className="rounded-[6px] px-2 py-1.5 text-sm text-muted hover:bg-panel" aria-label="Cancel">
        ✕
      </button>
    </form>
  )
}

function ScaleLine({ a, b, k }: { a: Pt; b: Pt; k: number }) {
  const L = dist(a, b) || 1
  const nx = (-(b.y - a.y) / L) * 7 * k
  const ny = ((b.x - a.x) / L) * 7 * k
  return (
    <g pointerEvents="none" stroke={C.scale} strokeWidth={2 * k}>
      <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
      {[a, b].map((p, i) => (
        <line key={i} x1={p.x - nx} y1={p.y - ny} x2={p.x + nx} y2={p.y + ny} />
      ))}
    </g>
  )
}

/** A dimension readout: ink chip, white numbers, always the same size on screen. */
function Chip({ p, k, text, fill = C.wall }: { p: Pt; k: number; text: string; fill?: string }) {
  const w = text.length * 7 + 14
  return (
    <g transform={`translate(${p.x} ${p.y}) scale(${k})`} pointerEvents="none">
      <rect x={-w / 2} y={-30} width={w} height={22} rx={fill === C.wall ? 6 : 11} fill={fill} />
      <text x={0} y={-15} fontSize={12.5} fontWeight={700} fill={C.paper} textAnchor="middle" style={{ fontVariantNumeric: 'tabular-nums' }}>
        {text}
      </text>
    </g>
  )
}

/** Shrink, wrap or shorten a room name so it stays inside its room on screen. */
function fitLabel(name: string, room: number, tall: number): { lines: string[]; fs: number; area: boolean } {
  const per = 0.6 // rough width of one bold character per px of font size
  const width = (t: string) => t.length * per
  const one = Math.min(13, room / width(name))
  if (one >= 10) return { lines: [name], fs: one, area: tall > 46 }
  const words = name.split(/\s+/)
  if (words.length > 1) {
    const half = Math.ceil(words.length / 2)
    const lines = [words.slice(0, half).join(' '), words.slice(half).join(' ')]
    const two = Math.min(13, room / Math.max(...lines.map(width)))
    if (two >= 9) return { lines, fs: two, area: tall > 62 }
  }
  const fs = Math.max(9, one)
  const fitChars = Math.max(2, Math.floor(room / (fs * per)) - 1)
  return { lines: [name.length > fitChars ? name.slice(0, fitChars) + '…' : name], fs, area: tall > 46 }
}

/** A piece of furniture seen from above: its outline, a band along its back, its name when it fits. */
function FurnShape({ f, mpp, k, selected, hovered }: { f: Furniture; mpp: number; k: number; selected: boolean; hovered: boolean }) {
  const w = f.size[0] / mpp
  const d = f.size[1] / mpp
  const deg = (-rotOf(f) * 180) / Math.PI
  const flat = f.kind === 'rug'
  const stroke = selected ? C.pick : C.label
  const name = furnName(f)
  const fs = 10.5
  // Only label pieces whose name fits across them at this zoom.
  const fits = name.length * fs * 0.58 * k < w * 0.9 && fs * 1.4 * k < d
  return (
    <g transform={`translate(${f.at[0] / mpp} ${f.at[1] / mpp}) rotate(${deg})`} pointerEvents="none">
      <g strokeOpacity={selected ? 1 : hovered ? 0.85 : 0.6} fillOpacity={selected ? 0.9 : hovered ? 0.75 : 0.92}>
        <FurnGlyph kind={f.kind} w={w} d={d} sw={selected ? 2 : 1.1} stroke={stroke} fill={selected ? C.soft : flat ? 'none' : C.paper} />
      </g>
      {fits && (
        <text y={d * 0.08} textAnchor="middle" dominantBaseline="middle" fill={selected ? C.pick : C.sub} fontSize={fs * k} transform={`rotate(${(((deg % 360) + 360) % 360 > 90 && ((deg % 360) + 360) % 360 < 270) ? 180 : 0})`}>
          {name}
        </text>
      )}
    </g>
  )
}

function RoomShape({ r, mpp, k, selected, hovered, overImage, part }: { r: RoomRect; mpp: number; k: number; selected: boolean; hovered: boolean; overImage: boolean; part: 'fill' | 'label' }) {
  const x = Math.min(r.a.x, r.b.x)
  const y = Math.min(r.a.y, r.b.y)
  const w = Math.abs(r.b.x - r.a.x)
  const h = Math.abs(r.b.y - r.a.y)
  const area = w * h * mpp * mpp
  const label = fitLabel(r.name, w / k - 10, h / k)
  const tint = C.tint[roomKind(r)]
  const sides = `${(w * mpp).toFixed(2)} × ${(h * mpp).toFixed(2)}`
  return (
    <g pointerEvents="none" style={{ paintOrder: 'stroke' }} stroke={tint} strokeWidth={3 * k} strokeLinejoin="round">
      {part === 'fill' && <rect x={x} y={y} width={w} height={h} fill={tint} fillOpacity={overImage ? 0.55 : 1} stroke="none" />}
      {part === 'fill' && (selected || hovered) && <rect x={x} y={y} width={w} height={h} fill={C.soft} fillOpacity={selected ? 0.9 : 0.5} stroke={selected ? C.pick : 'none'} strokeWidth={1.5 * k} strokeDasharray={`${6 * k} ${4 * k}`} />}
      {part === 'label' && label.lines.map((line, i) => (
        <text key={i} x={x + w / 2} y={y + h / 2 + (i - (label.lines.length - 1) / 2) * label.fs * 1.15 * k} textAnchor="middle" fill={C.label} fontSize={label.fs * k} fontWeight={700}>
          {line}
        </text>
      ))}
      {part === 'label' && label.area && (
        <text x={x + w / 2} y={y + h / 2 + ((label.lines.length - 1) / 2 * 1.15 * label.fs + 15) * k} textAnchor="middle" fill={C.sub} fontSize={Math.min(11.5, label.fs) * k} style={{ fontVariantNumeric: 'tabular-nums' }}>
          {area.toFixed(1)} m²{w / k > 120 ? ` · ${sides}` : ''}
        </text>
      )}
    </g>
  )
}

/** Openings drawn the way architects do: the wall is cut, a window is three thin lines, a door swings. */
function OpeningMark({ o, w, mpp, k, selected, hovered }: { o: Opening; w: Wall; mpp: number; k: number; selected: boolean; hovered: boolean }) {
  const L = dist(w.a, w.b)
  const half = o.width / mpp / 2 / L
  const p0 = lerp(w.a, w.b, o.t - half)
  const p1 = lerp(w.a, w.b, o.t + half)
  const ux = (w.b.x - w.a.x) / L
  const uy = (w.b.y - w.a.y) / L
  const th = Math.max(w.thickness / mpp, 2 * k)
  const ink = selected ? C.pick : C.wall
  const r = o.width / mpp
  const leaf = { x: p0.x - uy * r, y: p0.y + ux * r }
  const off = (d: number) => ({ x: -uy * d, y: ux * d })
  return (
    <g pointerEvents="none" opacity={hovered && !selected ? 0.7 : 1}>
      <line x1={p0.x} y1={p0.y} x2={p1.x} y2={p1.y} stroke={C.paper} strokeWidth={th + k} />
      {o.kind === 'window' && <line x1={p0.x} y1={p0.y} x2={p1.x} y2={p1.y} stroke={selected ? C.soft : C.glass} strokeWidth={th} />}
      {o.kind === 'window' ? (
        [-th / 2, 0, th / 2].map((d, i) => {
          const q = off(d)
          return <line key={i} x1={p0.x + q.x} y1={p0.y + q.y} x2={p1.x + q.x} y2={p1.y + q.y} stroke={ink} strokeWidth={(i === 1 ? 1 : 1.5) * k} />
        })
      ) : (
        <>
          <line x1={p0.x} y1={p0.y} x2={leaf.x} y2={leaf.y} stroke={ink} strokeWidth={2 * k} />
          <path d={`M ${leaf.x} ${leaf.y} A ${r} ${r} 0 0 0 ${p1.x} ${p1.y}`} fill="none" stroke={ink} strokeOpacity={0.6} strokeWidth={1 * k} />
        </>
      )}
      {/* jambs */}
      {[p0, p1].map((p, i) => {
        const q = off(th / 2)
        return <line key={i} x1={p.x - q.x} y1={p.y - q.y} x2={p.x + q.x} y2={p.y + q.y} stroke={ink} strokeWidth={1.5 * k} />
      })}
      {selected && o.id !== 'ghost' && <Chip p={lerp(p0, p1, 0.5)} k={k} text={fmt(o.width)} />}
    </g>
  )
}

export type { Tool }

/** Where the 3D walk stands and looks, kept in step with it every frame without re-rendering. */
function YouAreHere({ mpp, k }: { mpp: number; k: number }) {
  const g = useRef<SVGGElement>(null)
  useEffect(() => {
    let raf = 0
    const tick = () => {
      // SVG rotate is clockwise; yaw is counter-clockwise seen from above.
      g.current?.setAttribute('transform', `translate(${player.x / mpp} ${player.z / mpp}) rotate(${(-player.yaw * 180) / Math.PI}) scale(${k})`)
      raf = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(raf)
  }, [mpp, k])
  return (
    <g ref={g} pointerEvents="none">
      <path d="M0 0 L-26 -46 A53 53 0 0 1 26 -46 Z" fill={C.walker} fillOpacity={0.18} />
      <circle r={8} fill={C.walker} stroke={C.paper} strokeWidth={2.5} />
      <path d="M0 -4.5 L3.6 2.6 L-3.6 2.6 Z" fill={C.paper} />
    </g>
  )
}

/** Overall width and depth, drawn outside the walls the way a dimensioned plan carries them. */
function OverallDims({ walls, mpp, k }: { walls: Wall[]; mpp: number; k: number }) {
  const solid = walls.filter((w) => w.style !== 'railing')
  const use = solid.length > 1 ? solid : walls
  const half = (w: Wall) => w.thickness / mpp / 2
  const x0 = Math.min(...use.map((w) => Math.min(w.a.x, w.b.x) - half(w)))
  const x1 = Math.max(...use.map((w) => Math.max(w.a.x, w.b.x) + half(w)))
  const y1 = Math.max(...use.map((w) => Math.max(w.a.y, w.b.y) + half(w)))
  const y0 = Math.min(...use.map((w) => Math.min(w.a.y, w.b.y) - half(w)))
  if ((x1 - x0) * mpp < 1 || (y1 - y0) * mpp < 1) return null
  const off = 26 * k
  const tick = 5 * k
  const text = { fill: C.dim, fontSize: 11.5 * k, textAnchor: 'middle' as const, style: { fontVariantNumeric: 'tabular-nums', paintOrder: 'stroke' } as const, stroke: C.paper, strokeWidth: 4 * k }
  const y = y1 + off
  const x = x0 - off
  return (
    <g pointerEvents="none" stroke={C.dim} strokeWidth={k} fill="none">
      <path d={`M ${x0} ${y} H ${x1} M ${x0} ${y - tick} V ${y + tick} M ${x1} ${y - tick} V ${y + tick}`} />
      <path d={`M ${x} ${y0} V ${y1} M ${x - tick} ${y0} H ${x + tick} M ${x - tick} ${y1} H ${x + tick}`} />
      <text x={(x0 + x1) / 2} y={y + 4 * k} {...text}>
        {((x1 - x0) * mpp).toFixed(2)} m
      </text>
      <text x={x} y={(y0 + y1) / 2 + 4 * k} transform={`rotate(-90 ${x} ${(y0 + y1) / 2})`} {...text}>
        {((y1 - y0) * mpp).toFixed(2)} m
      </text>
    </g>
  )
}
