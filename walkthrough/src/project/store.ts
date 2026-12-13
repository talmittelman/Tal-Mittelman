import { create } from 'zustand'
import { emptyDrawing } from '../editor/types'
import { DEFAULT_CATALOG } from './catalog'
import { repo, type Settings } from './repo'
import type { FinishOption, Project } from './types'

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)

interface AppState {
  ready: boolean
  projects: Project[]
  settings: Settings
  load: () => Promise<void>
  create: (p: Partial<Project>) => Promise<Project>
  update: (id: string, fn: (p: Project) => Project) => void
  remove: (id: string) => Promise<void>
  saveSettings: (s: Settings) => Promise<void>
}

const DEFAULT_SETTINGS: Settings = { pro: { name: '', company: '', phone: '' }, catalog: null }

export const catalogOf = (s: Settings): FinishOption[] => s.catalog ?? DEFAULT_CATALOG

// Writes are debounced per project so dragging a wall doesn't hit IndexedDB 60×/s.
const timers = new Map<string, ReturnType<typeof setTimeout>>()
function persist(p: Project) {
  clearTimeout(timers.get(p.id))
  timers.set(p.id, setTimeout(() => repo.saveProject(p), 300))
}

export const useApp = create<AppState>((set, get) => ({
  ready: false,
  projects: [],
  settings: DEFAULT_SETTINGS,

  load: async () => {
    let [projects, settings] = await Promise.all([repo.listProjects(), repo.getSettings()])
    // The sample apartment predates site visits: give it a sample visit once.
    projects = projects.map((p) => (p.id === 'demo' && !p.visits ? { ...p, ...sampleInspection() } : p))
    if (!projects.length) {
      // First visit: seed the sample apartment so there's something to walk and share right away.
      const demo = sampleProject()
      await repo.saveProject(demo)
      projects = [demo]
    }
    set({ ready: true, projects, settings: settings ?? DEFAULT_SETTINGS })
  },

  create: async (partial) => {
    const now = Date.now()
    const p: Project = {
      id: uid(),
      name: 'פרויקט חדש',
      client: '',
      address: '',
      createdAt: now,
      updatedAt: now,
      source: 'drawing',
      drawing: emptyDrawing(),
      wallFinish: 'white',
      floors: {},
      comments: [],
      links: [],
      ...partial,
    }
    await repo.saveProject(p)
    set({ projects: [p, ...get().projects] })
    return p
  },

  update: (id, fn) => {
    let next: Project | undefined
    set({
      projects: get().projects.map((p) => {
        if (p.id !== id) return p
        next = { ...fn(p), updatedAt: Date.now() }
        return next
      }),
    })
    if (next) persist(next)
  },

  remove: async (id) => {
    await repo.deleteProject(id)
    set({ projects: get().projects.filter((p) => p.id !== id) })
  },

  saveSettings: async (settings) => {
    await repo.saveSettings(settings)
    set({ settings })
  },
}))

export function sampleProject(): Project {
  const now = Date.now()
  return {
    id: 'demo',
    name: 'דירת דמו · 4.5 חדרים',
    client: 'משפחת לוי (דוגמה)',
    address: 'רחוב הדוגמה 12, קומה 5',
    createdAt: now,
    updatedAt: now,
    source: 'demo',
    drawing: emptyDrawing(),
    wallFinish: 'white',
    floors: {},
    comments: [],
    links: [],
    ...sampleInspection(),
  }
}

/** A sample site visit on the demo apartment, so the inspector flow has something to open. */
function sampleInspection(): Pick<Project, 'visits' | 'defects'> {
  const at = Date.now()
  const d = new Date()
  const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  const visitId = 'demo-visit-1'
  const base = { visitId, y: 1.2, photos: [], createdAt: at, status: 'open' as const, history: [{ status: 'open' as const, at, visitId }] }
  return {
    visits: [{ id: visitId, date: iso, stage: 'plaster', title: 'ביקור 1 · טיח (דוגמה)', notes: 'ביקור דוגמה. הליקויים כאן להמחשה בלבד.', createdAt: at }],
    defects: [
      { ...base, id: 'demo-d1', no: 1, x: 10.6, z: 8.2, roomId: 'bath', category: 'waterproofing', severity: 'critical', text: 'איטום חסר בחדר רטוב, בפינת המקלחת', standard: 'ת"י 1476 (איטום) ומפרט כללי (פרק 05)' },
      { ...base, id: 'demo-d2', no: 2, x: 2.2, z: 1.2, roomId: 'living', category: 'plaster', severity: 'major', text: 'סדקים בטיח. טיח לא ישר', standard: 'ת"י 1920 (טיח) ומפרט כללי (פרק 09)' },
      { ...base, id: 'demo-d3', no: 3, x: 3.4, z: -1.2, roomId: 'balcony', category: 'railings', severity: 'critical', text: 'גובה מעקה נמוך', standard: 'ת"י 1142 (מעקות ומסעדים)' },
      { ...base, id: 'demo-d4', no: 4, x: 9.8, z: 2.0, roomId: 'master', category: 'electric', severity: 'minor', text: 'נקודה חסרה לפי תוכנית', standard: 'חוק החשמל ותקנותיו, ת"י 61439 (לוחות)' },
    ],
  }
}

export const useProject = (id: string) => useApp((s) => s.projects.find((p) => p.id === id))
