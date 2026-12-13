// Storage. v1 keeps everything in this browser (IndexedDB) — Tal's choice for the first version.
// The rest of the app only talks to `Repo`, so a Supabase implementation can replace LocalRepo
// without touching any screen.
import { createStore, del, get, keys, set } from 'idb-keyval'
import type { FinishOption, Professional, Project } from './types'

export interface Settings {
  pro: Professional
  catalog: FinishOption[] | null // null = use the default catalog
  /** Inspector's own standard references per defect category; missing = the built-in default. */
  standards?: Record<string, string>
  /** Where the AI plan assistant runs (a Supabase Edge Function). Empty = built-in commands only. */
  assistant?: { url: string; key: string }
}

export interface Repo {
  listProjects(): Promise<Project[]>
  getProject(id: string): Promise<Project | undefined>
  saveProject(p: Project): Promise<void>
  deleteProject(id: string): Promise<void>
  getSettings(): Promise<Settings | undefined>
  saveSettings(s: Settings): Promise<void>
}

const projects = createStore('walkthrough', 'projects')
const meta = createStore('walkthrough-meta', 'meta')

export const LocalRepo: Repo = {
  async listProjects() {
    const ks = await keys(projects)
    const all = await Promise.all(ks.map((k) => get<Project>(k, projects)))
    return all.filter((p): p is Project => !!p).sort((a, b) => b.updatedAt - a.updatedAt)
  },
  getProject: (id) => get<Project>(id, projects),
  saveProject: (p) => set(p.id, p, projects),
  deleteProject: (id) => del(id, projects),
  getSettings: () => get<Settings>('settings', meta),
  saveSettings: (s) => set('settings', s, meta),
}

export const repo: Repo = LocalRepo
