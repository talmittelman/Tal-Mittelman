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
    if (!projects.length) {
      // First visit: seed the sample apartment so there's something to walk and share right away.
      const demo = sampleProject()
      await repo.saveProject(demo)
      projects = [demo]
    }
    // The sample apartment once carried a sample site visit (inspector version): drop it.
    projects = projects.map((p) => (p.id === 'demo' && (p.visits || p.defects) ? { ...p, visits: undefined, defects: undefined } : p))
    set({ ready: true, projects, settings: settings ?? DEFAULT_SETTINGS })
  },

  create: async (partial) => {
    const now = Date.now()
    const p: Project = {
      id: uid(),
      name: 'New project',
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
    name: 'Demo apartment, 4.5 rooms',
    client: 'The Levy family (sample)',
    address: '12 Sample Street, 5th floor',
    createdAt: now,
    updatedAt: now,
    source: 'demo',
    drawing: emptyDrawing(),
    wallFinish: 'white',
    floors: {},
    comments: [],
    links: [],
  }
}

export const useProject = (id: string) => useApp((s) => s.projects.find((p) => p.id === id))
