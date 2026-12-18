// Design options A, B, C… of one project. The active option lives in project.drawing so every
// screen keeps working on one drawing; the others wait in project.options.
import { useEditor } from '../editor/store'
import { uid, useApp } from './store'
import type { DesignOption, Project } from './types'

const FIRST = 'a'

/** The project's options, with the active one's drawing up to date. A project without options has one: Option A. */
export function optionsOf(p: Project): DesignOption[] {
  const list = p.options?.length ? p.options : [{ id: FIRST, name: 'Option A', drawing: p.drawing }]
  const active = activeOf(p)
  return list.map((o) => (o.id === active ? { ...o, drawing: p.drawing } : o))
}

export const activeOf = (p: Project) => p.activeOption ?? p.options?.[0]?.id ?? FIRST
export const optionName = (p: Project, id?: string) => optionsOf(p).find((o) => o.id === (id ?? activeOf(p)))?.name ?? 'Option A'

/** Show another option: park the current drawing, load the other one into the editor. */
export function switchOption(projectId: string, id: string) {
  const p = useApp.getState().projects.find((x) => x.id === projectId)
  if (!p || activeOf(p) === id) return
  const list = optionsOf(p)
  const next = list.find((o) => o.id === id)
  if (!next) return
  useApp.getState().update(projectId, (q) => ({ ...q, options: list, activeOption: id, drawing: next.drawing }))
  useEditor.getState().open(projectId, next.drawing, true)
}

/** A new option, starting as a copy of the one on screen. */
export function addOption(projectId: string) {
  const p = useApp.getState().projects.find((x) => x.id === projectId)
  if (!p) return
  const list = optionsOf(p)
  const letter = String.fromCharCode(65 + list.length)
  const o: DesignOption = { id: uid(), name: `Option ${letter}`, drawing: structuredClone(p.drawing) }
  useApp.getState().update(projectId, (q) => ({ ...q, options: [...list, o] }))
  switchOption(projectId, o.id)
}
