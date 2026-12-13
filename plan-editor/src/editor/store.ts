import { create } from 'zustand'
import { clampOpeningT, wallLengthM } from './geometry'
import { DEFAULTS, type GlbUnit, type Opening, type OpeningKind, type Plan, type PlanImage, type Pt, type Tool, type Wall } from './types'

const STORAGE_KEY = 'plan-editor:v1'
const uid = () => Math.random().toString(36).slice(2, 10)

export const emptyPlan = (): Plan => ({
  version: 1,
  name: 'פרויקט חדש',
  image: null,
  metersPerPx: DEFAULTS.metersPerPx,
  calibrated: false,
  walls: [],
  openings: [],
})

function loadSaved(): Plan {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const p = JSON.parse(raw) as Plan
      if (p.version === 1) return p
    }
  } catch {
    /* corrupted or unavailable storage → start fresh */
  }
  return emptyPlan()
}

export type GlbModel = { url: string; name: string; unit: GlbUnit; visible: boolean }

type State = {
  plan: Plan
  past: Plan[]
  future: Plan[]
  tool: Tool
  selectedId: string | null
  calibration: { a: Pt; b: Pt } | null // two points picked, waiting for the real length
  glb: GlbModel | null
  showTraced: boolean
  showPlanOnFloor: boolean
  walkMode: boolean
  saveError: string | null

  setTool: (t: Tool) => void
  select: (id: string | null) => void
  commit: (fn: (p: Plan) => Plan) => void
  undo: () => void
  redo: () => void

  setImage: (img: PlanImage) => void
  setCalibrationPoints: (c: { a: Pt; b: Pt } | null) => void
  applyCalibration: (meters: number) => void
  addWall: (a: Pt, b: Pt) => string
  updateWall: (id: string, patch: Partial<Wall>, record?: boolean) => void
  addOpening: (wallId: string, t: number, kind: OpeningKind) => void
  updateOpening: (id: string, patch: Partial<Opening>) => void
  deleteSelected: () => void
  loadPlan: (p: Plan) => void
  newPlan: () => void

  setGlb: (g: GlbModel | null) => void
  set: (patch: Partial<Pick<State, 'showTraced' | 'showPlanOnFloor' | 'walkMode'>>) => void
}

export const useEditor = create<State>((set, get) => ({
  plan: loadSaved(),
  past: [],
  future: [],
  tool: 'wall',
  selectedId: null,
  calibration: null,
  glb: null,
  showTraced: true,
  showPlanOnFloor: true,
  walkMode: false,
  saveError: null,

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
    get().commit((p) => ({ ...p, metersPerPx: meters / px, calibrated: true }))
    set({ calibration: null, tool: 'wall' })
  },

  addWall: (a, b) => {
    const id = uid()
    get().commit((p) => ({
      ...p,
      walls: [...p.walls, { id, a, b, thickness: DEFAULTS.wallThickness, height: DEFAULTS.wallHeight }],
    }))
    return id
  },
  // record=false lets endpoint drags update live and push a single undo step at drag start.
  updateWall: (id, patch, record = true) => {
    const fn = (p: Plan) => ({ ...p, walls: p.walls.map((w) => (w.id === id ? { ...w, ...patch } : w)) })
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
  deleteSelected: () => {
    const id = get().selectedId
    if (!id) return
    get().commit((p) => ({
      ...p,
      walls: p.walls.filter((w) => w.id !== id),
      openings: p.openings.filter((o) => o.id !== id && o.wallId !== id),
    }))
    set({ selectedId: null })
  },
  loadPlan: (plan) => {
    get().commit(() => plan)
    set({ selectedId: null, calibration: null })
  },
  newPlan: () => {
    get().commit(() => emptyPlan())
    set({ selectedId: null, calibration: null })
  },

  setGlb: (glb) => {
    const old = get().glb
    if (old && old.url !== glb?.url) URL.revokeObjectURL(old.url)
    set({ glb })
  },
  set: (patch) => set(patch),
}))

// Autosave. The plan image is a data URL, so big scans can blow the ~5 MB localStorage quota:
// in that case we say so in the UI instead of silently losing work.
let timer: ReturnType<typeof setTimeout> | undefined
useEditor.subscribe((s, prev) => {
  if (s.plan === prev.plan) return
  clearTimeout(timer)
  timer = setTimeout(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(s.plan))
      if (useEditor.getState().saveError) useEditor.setState({ saveError: null })
    } catch {
      useEditor.setState({ saveError: 'השמירה האוטומטית נכשלה (התמונה גדולה מדי). שמרו קובץ JSON ידנית.' })
    }
  }, 400)
})
