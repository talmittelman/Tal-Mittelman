import type { Plan, Room } from '../data/plan'
import { roomArea } from './convert'
import type { FinishOption, Project, Selections } from './types'

export const baseFloorId = (p: Pick<Project, 'floors'>, r: Room) => p.floors[r.id] ?? r.finish ?? r.floor

export function findOption(catalog: FinishOption[], id: string | undefined) {
  return id ? catalog.find((o) => o.id === id) : undefined
}

export interface CostLine {
  label: string
  option: FinishOption
  amount: number
}

/** Upgrade cost of a client's selections over the project's base finishes. */
export function upgradeCost(plan: Plan, catalog: FinishOption[], sel: Selections): { lines: CostLine[]; total: number } {
  const lines: CostLine[] = []
  for (const r of plan.rooms) {
    const o = findOption(catalog, sel.floors[r.id])
    if (!o || o.standard) continue
    const amount = o.unit === 'sqm' ? o.price * roomArea(r) : o.price
    lines.push({ label: `${r.name} · ${o.name} (${roomArea(r).toFixed(1)} מ"ר)`, option: o, amount })
  }
  const w = findOption(catalog, sel.wall)
  if (w && !w.standard) lines.push({ label: `קירות · ${w.name}`, option: w, amount: w.price })
  return { lines, total: lines.reduce((s, l) => s + l.amount, 0) }
}
