// Editor state for the open project's drawing, with undo/redo. Ported from plan-editor/, but the
// drawing now belongs to a project and is saved through the app store (IndexedDB).
import { create } from 'zustand'
import { rotOf, type Furniture, type FurnitureKind } from '../data/plan'
import { specOf } from '../assistant/catalog'
import { keepInside, roomAtM } from './furniture'
import { useApp } from '../project/store'
import { clampOpeningT, wallLengthM } from './geometry'
import { DEFAULTS, emptyDrawing, type Drawing, type Opening, type OpeningKind, type PlanImage, type Pt, type RoomRect, type Tool, type Wall } from './types'

const uid = () => Math.random().toString(36).slice(2, 10)

type State = {
  projectId: string | null
  plan: Drawing
  past: Drawing[]
  future: Drawing[]
  tool: Tool
  selectedId: string | null
  /** Where along the picked wall it was clicked (0..1), for "door here" fixes. */
  pickedAt: number | null
  calibration: { a: Pt; b: Pt } | null
  /** Show the uploaded plan image under the drawing. */
  showImage: boolean
  toggleImage: () => void

  /** Load a project's drawing. `force` reloads the same project (another design option). */
  open: (projectId: string, d: Drawing, force?: boolean) => void
  setTool: (t: Tool) => void
  select: (id: string | null, at?: number) => void
  commit: (fn: (p: Drawing) => Drawing) => void
  undo: () => void
  redo: () => void

  setImage: (img: PlanImage) => void
  setCalibrationPoints: (c: { a: Pt; b: Pt } | null) => void
  applyCalibration: (meters: number) => void
  addWall: (a: Pt, b: Pt) => string
  updateWall: (id: string, patch: Partial<Wall>, record?: boolean) => void
  addOpening: (wallId: string, t: number, kind: OpeningKind) => void
  updateOpening: (id: string, patch: Partial<Opening>) => void
  addRoom: (a: Pt, b: Pt) => void
  updateRoom: (id: string, patch: Partial<RoomRect>) => void
  deleteSelected: () => void
  /** Fix a misread spot: open a gap (passage) of the given width in a wall, splitting it in two. */
  openGap: (wallId: string, t: number, widthM: number) => void
  /** Turn a door into a window or back, with that kind's usual height and sill. */
  switchKind: (id: string) => void
  /** Change a piece of furniture. `record` false = live drag preview, no undo step (commit once before). */
  updateFurniture: (id: string, patch: Partial<Furniture>, record?: boolean) => void
  /** Turn the picked piece by `rad` (positive = counter-clockwise seen from above). */
  rotateFurniture: (id: string, rad: number) => void
  duplicateFurniture: (id: string) => void
  /** Drop a new piece from the catalog at a point (meters), inside the room under it, and pick it. */
  addFurnitureAt: (kind: FurnitureKind, at: [number, number]) => void
}

const ROOM_NAMES = ['Living room', 'Kitchen', 'Bedroom', 'Bathroom', 'Safe room', 'Hall', 'Balcony']

export const useEditor = create<State>((set, get) => ({
  projectId: null,
  plan: emptyDrawing(),
  past: [],
  future: [],
  tool: 'select',
  selectedId: null,
  pickedAt: null,
  calibration: null,
  showImage: true,
  toggleImage: () => set({ showImage: !get().showImage }),

  open: (projectId, d, force) => {
    if (get().projectId === projectId && !force) return
    const ided = withIds({ ...emptyDrawing(), ...d, rooms: d.rooms ?? [] })
    // Older projects get furniture ids once, saved, so the 3D walk can pick the same pieces.
    if (ided.furniture !== d.furniture) queueMicrotask(() => useApp.getState().update(projectId, (p) => ({ ...p, drawing: { ...p.drawing, furniture: ided.furniture } })))
    set({
      projectId,
      plan: ided,
      past: [],
      future: [],
      selectedId: null,
      calibration: null,
      // Always open in Select: a drawing tool waiting under the cursor is a trap.
      tool: 'select',
      showImage: true,
    })
  },
  setTool: (tool) => set({ tool, calibration: null, selectedId: tool === 'select' ? get().selectedId : null }),
  select: (selectedId, at) => set({ selectedId, pickedAt: at ?? null }),

  commit: (fn) => {
    const { plan, past } = get()
    set({ plan: withIds(fn(plan)), past: [...past.slice(-99), plan], future: [] })
  },
  undo: () => {
    const { past, plan, future } = get()
    if (!past.length) return
    set({ plan: past[past.length - 1], past: past.slice(0, -1), future: [plan, ...future], selectedId: null })
  },
  redo: () => {
    const { past, plan, future } = get()
    if (!future.length) return
    set({ plan: future[0], past: [...past, plan], future: future.slice(1), selectedId: null })
  },

  setImage: (image) => get().commit((p) => ({ ...p, image, calibrated: false, measure: undefined })),
  setCalibrationPoints: (calibration) => set({ calibration }),
  applyCalibration: (meters) => {
    const c = get().calibration
    if (!c || !(meters > 0)) return
    const px = Math.hypot(c.b.x - c.a.x, c.b.y - c.a.y)
    if (px < 1) return
    get().commit((p) => {
      const mpp = meters / px
      const measure = { source: 'user' as const, count: 1, used: 1, spread: 0, warped: false }
      if (!p.auto) return { ...p, metersPerPx: mpp, calibrated: true, measure }
      // Read automatically: thicknesses and opening widths were measured in pixels, so they scale too.
      const k = mpp / p.metersPerPx
      const r = (v: number) => Math.round(v * k * 100) / 100
      return {
        ...p,
        metersPerPx: mpp,
        calibrated: true,
        measure,
        walls: p.walls.map((w) => ({ ...w, thickness: r(w.thickness) })),
        openings: p.openings.map((o) => ({ ...o, width: r(o.width) })),
      }
    })
    set({ calibration: null, tool: 'select' })
  },

  addWall: (a, b) => {
    const id = uid()
    get().commit((p) => ({ ...p, walls: [...p.walls, { id, a, b, thickness: DEFAULTS.wallThickness, height: DEFAULTS.wallHeight }] }))
    return id
  },
  updateWall: (id, patch, record = true) => {
    const fn = (p: Drawing) => ({ ...p, walls: p.walls.map((w) => (w.id === id ? { ...w, ...patch } : w)) })
    if (record) get().commit(fn)
    else set({ plan: fn(get().plan) })
  },
  addOpening: (wallId, t, kind) => {
    const { plan } = get()
    const wall = plan.walls.find((w) => w.id === wallId)
    if (!wall) return
    const d = DEFAULTS[kind]
    const id = uid()
    const tt = clampOpeningT(t, d.width, wallLengthM(wall, plan.metersPerPx))
    get().commit((p) => ({ ...p, openings: [...p.openings, { id, wallId, t: tt, kind, ...d }] }))
    set({ selectedId: id })
  },
  updateOpening: (id, patch) =>
    get().commit((p) => ({
      ...p,
      openings: p.openings.map((o) => {
        if (o.id !== id) return o
        const next = { ...o, ...patch }
        const wall = p.walls.find((w) => w.id === o.wallId)
        if (wall) next.t = clampOpeningT(next.t, next.width, wallLengthM(wall, p.metersPerPx))
        return next
      }),
    })),
  addRoom: (a, b) => {
    const id = uid()
    const n = get().plan.rooms.length
    const name = ROOM_NAMES[n] ?? `Room ${n + 1}`
    const floor = name === 'Bathroom' ? 'tile' : name === 'Balcony' ? 'deck' : name.startsWith('Bedroom') ? 'oak' : 'porcelain'
    get().commit((p) => ({ ...p, rooms: [...p.rooms, { id, name, a, b, floor }] }))
    set({ selectedId: id })
  },
  updateRoom: (id, patch) => get().commit((p) => ({ ...p, rooms: p.rooms.map((r) => (r.id === id ? { ...r, ...patch } : r)) })),
  deleteSelected: () => {
    const id = get().selectedId
    if (!id) return
    get().commit((p) => ({
      ...p,
      walls: p.walls.filter((w) => w.id !== id),
      openings: p.openings.filter((o) => o.id !== id && o.wallId !== id),
      rooms: p.rooms.filter((r) => r.id !== id),
      furniture: p.furniture?.filter((f) => f.id !== id),
    }))
    set({ selectedId: null })
  },
  openGap: (wallId, t, widthM) => {
    const { plan } = get()
    const w = plan.walls.find((x) => x.id === wallId)
    if (!w) return
    const len = wallLengthM(w, plan.metersPerPx)
    const half = Math.min(widthM, len) / 2 / Math.max(len, 1e-6)
    const t0 = Math.max(0, t - half), t1 = Math.min(1, t + half)
    const at = (u: number) => ({ x: w.a.x + (w.b.x - w.a.x) * u, y: w.a.y + (w.b.y - w.a.y) * u })
    const first = { ...w, id: uid(), b: at(t0) }
    const second = { ...w, id: uid(), a: at(t1) }
    const keep = [first, second].filter((p) => wallLengthM(p, plan.metersPerPx) >= 0.05)
    get().commit((p) => ({
      ...p,
      walls: [...p.walls.filter((x) => x.id !== wallId), ...keep],
      // openings keep their place on whichever piece they fall on; ones inside the gap go
      openings: p.openings.flatMap((o) => {
        if (o.wallId !== wallId) return [o]
        if (o.t < t0 && t0 > 0) return [{ ...o, wallId: first.id, t: o.t / t0 }]
        if (o.t > t1 && t1 < 1) return [{ ...o, wallId: second.id, t: (o.t - t1) / (1 - t1) }]
        return []
      }),
    }))
    set({ selectedId: null, pickedAt: null })
  },
  switchKind: (id) => {
    const o = get().plan.openings.find((x) => x.id === id)
    if (!o) return
    const kind: OpeningKind = o.kind === 'door' ? 'window' : 'door'
    const d = DEFAULTS[kind]
    get().updateOpening(id, { kind, height: d.height, sill: d.sill })
  },
  updateFurniture: (id, patch, record = true) => {
    const fn = (p: Drawing): Drawing => ({ ...p, furniture: p.furniture?.map((f) => (f.id === id ? { ...f, ...patch } : f)) })
    if (record) get().commit(fn)
    else set({ plan: fn(get().plan) })
  },
  rotateFurniture: (id, rad) => {
    const f = get().plan.furniture?.find((x) => x.id === id)
    if (!f) return
    // Keep whole quarter turns as turns; anything else becomes a free angle.
    const a = Math.atan2(Math.sin(rotOf(f) + rad), Math.cos(rotOf(f) + rad))
    const q = Math.round(a / (Math.PI / 2))
    const exact = Math.abs(a - q * (Math.PI / 2)) < 1e-3
    const turned: Partial<Furniture> = exact ? { turn: (((q % 4) + 4) % 4) as 0 | 1 | 2 | 3, angle: undefined } : { angle: a }
    // A long piece turned next to a wall slides out just enough to stay clear of it.
    const to = keepInside(get().plan, { ...f, ...turned }, f.at, roomAtM(get().plan, f.at[0], f.at[1]))
    get().updateFurniture(id, { ...turned, at: to.at })
  },
  duplicateFurniture: (id) => {
    const f = get().plan.furniture?.find((x) => x.id === id)
    if (!f) return
    // A step to the side, so the copy is visible; the user drags it where it goes.
    const moved = { ...f, id: uid(), added: true }
    const to = keepInside(get().plan, moved, [f.at[0] + 0.3, f.at[1] + 0.3], roomAtM(get().plan, f.at[0], f.at[1]))
    const copy: Furniture = { ...moved, at: to.at, ...(to.room ? { room: to.room.id } : {}) }
    get().commit((p) => ({ ...p, furniture: [...(p.furniture ?? []), copy] }))
    set({ selectedId: copy.id })
  },
  addFurnitureAt: (kind, at) => {
    const spec = specOf(kind)
    const piece: Furniture = { id: uid(), kind, at, size: [...spec.size] as [number, number], height: spec.height, added: true }
    const to = keepInside(get().plan, piece, at, roomAtM(get().plan, at[0], at[1]))
    const f: Furniture = { ...piece, at: to.at, ...(to.room ? { room: to.room.id } : {}) }
    get().commit((p) => ({ ...p, furniture: [...(p.furniture ?? []), f] }))
    set({ selectedId: f.id!, tool: 'select' })
  },
}))

/** Every piece of furniture gets an id, so it can be picked. Older drawings and the generator leave them out. */
function withIds(d: Drawing): Drawing {
  if (!d.furniture?.some((f) => !f.id)) return d
  return { ...d, furniture: d.furniture.map((f) => (f.id ? f : { ...f, id: uid() })) }
}

// Every change to the drawing is saved into its project.
useEditor.subscribe((s, prev) => {
  if (s.plan === prev.plan || !s.projectId || s.projectId !== prev.projectId) return
  const plan = s.plan
  useApp.getState().update(s.projectId, (p) => ({ ...p, drawing: plan }))
})
