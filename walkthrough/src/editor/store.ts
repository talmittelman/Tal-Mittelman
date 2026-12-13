// Editor state for the open project's drawing, with undo/redo. Ported from plan-editor/, but the
// drawing now belongs to a project and is saved through the app store (IndexedDB).
import { create } from 'zustand'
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
  calibration: { a: Pt; b: Pt } | null
  /** Show the uploaded plan image under the drawing. */
  showImage: boolean
  toggleImage: () => void

  open: (projectId: string, d: Drawing) => void
  setTool: (t: Tool) => void
  select: (id: string | null) => void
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
}

const ROOM_NAMES = ['Living room', 'Kitchen', 'Bedroom', 'Bathroom', 'Safe room', 'Hall', 'Balcony']

export const useEditor = create<State>((set, get) => ({
  projectId: null,
  plan: emptyDrawing(),
  past: [],
  future: [],
  tool: 'select',
  selectedId: null,
  calibration: null,
  showImage: true,
  toggleImage: () => set({ showImage: !get().showImage }),

  open: (projectId, d) => {
    if (get().projectId === projectId) return
    set({
      projectId,
      plan: { ...emptyDrawing(), ...d, rooms: d.rooms ?? [] },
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
  select: (selectedId) => set({ selectedId }),

  commit: (fn) => {
    const { plan, past } = get()
    set({ plan: fn(plan), past: [...past.slice(-99), plan], future: [] })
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

  setImage: (image) => get().commit((p) => ({ ...p, image, calibrated: false })),
  setCalibrationPoints: (calibration) => set({ calibration }),
  applyCalibration: (meters) => {
    const c = get().calibration
    if (!c || !(meters > 0)) return
    const px = Math.hypot(c.b.x - c.a.x, c.b.y - c.a.y)
    if (px < 1) return
    get().commit((p) => {
      const mpp = meters / px
      if (!p.auto) return { ...p, metersPerPx: mpp, calibrated: true }
      // Read automatically: thicknesses and opening widths were measured in pixels, so they scale too.
      const k = mpp / p.metersPerPx
      const r = (v: number) => Math.round(v * k * 100) / 100
      return {
        ...p,
        metersPerPx: mpp,
        calibrated: true,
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
    }))
    set({ selectedId: null })
  },
}))

// Every change to the drawing is saved into its project.
useEditor.subscribe((s, prev) => {
  if (s.plan === prev.plan || !s.projectId || s.projectId !== prev.projectId) return
  const plan = s.plan
  useApp.getState().update(s.projectId, (p) => ({ ...p, drawing: plan }))
})
