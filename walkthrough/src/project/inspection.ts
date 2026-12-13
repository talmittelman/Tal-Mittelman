// Defect categories, severities and statuses for site inspections.
// The standard references are a starting library for Israeli residential work. They name the
// standard only (no clause numbers) and every inspector can rewrite them in Settings — they must be
// checked against the current text of each standard before a report is relied on.
import type { Defect, DefectStatus, Project, Severity, Visit } from './types'
import { color } from '../design/tokens.gen'

export interface Category {
  id: string
  name: string
  icon: string
  standard: string
  /** One-tap phrases for the description, so the inspector barely types on site. */
  phrases: string[]
}

export const CATEGORIES: Category[] = [
  { id: 'concrete', name: 'Structure and concrete', icon: '🧱', standard: 'SI 466 (concrete) and the structural drawings', phrases: ['Honeycombing / exposed aggregate', 'Crack in concrete', 'Exposed rebar', 'Deviation from plan dimensions'] },
  { id: 'masonry', name: 'Masonry and walls', icon: '🧱', standard: 'General specification for building works (chapter 04)', phrases: ['Wall out of plumb', 'Missing tie beam / column', 'Unfilled joints', 'Deviation from plan location'] },
  { id: 'plaster', name: 'Plaster', icon: '🪣', standard: 'SI 1920 (plaster) and general specification (chapter 09)', phrases: ['Cracks in plaster', 'Uneven plaster', 'Corners not sharp', 'Damp in plaster'] },
  { id: 'tiling', name: 'Tiling', icon: '🔲', standard: 'SI 1555 (floor and wall tiling)', phrases: ['Hollow tile (tap test)', 'Lippage between tiles', 'Missing / cracked grout', 'Wrong slope to drain', 'Cracked / broken tile'] },
  { id: 'waterproofing', name: 'Waterproofing and damp', icon: '💧', standard: 'SI 1476 (waterproofing) and general specification (chapter 05)', phrases: ['Signs of damp', 'Missing waterproofing in wet room', 'Waterproofing upstand too low', 'Leak'] },
  { id: 'plumbing', name: 'Plumbing', icon: '🚿', standard: 'SI 1205 (sanitary installations) and plumbing code', phrases: ['Leak at joint', 'Wrong drain slope', 'Missing floor trap', 'Low water pressure'] },
  { id: 'electric', name: 'Electrical', icon: '⚡', standard: 'Electricity law and regulations, SI 61439 (switchboards)', phrases: ['Point missing per plan', 'Socket not connected', 'Panel not labelled', 'Missing cover'] },
  { id: 'windows', name: 'Windows and aluminium', icon: '🪟', standard: 'SI 1068 (windows) and general specification (chapter 12)', phrases: ['Window doesn’t seal', 'Missing seal around frame', 'Scratched glass', 'Blocked track drainage'] },
  { id: 'doors', name: 'Doors', icon: '🚪', standard: 'General specification (chapter 06, joinery) and manufacturer spec', phrases: ['Door doesn’t close', 'Frame out of plumb', 'Damaged door leaf', 'Faulty lock'] },
  { id: 'railings', name: 'Railings and safety', icon: '🛡️', standard: 'SI 1142 (railings and handrails)', phrases: ['Railing too low', 'Gap between railing parts too wide', 'Railing not stable', 'Missing railing'] },
  { id: 'paint', name: 'Paint and finish', icon: '🎨', standard: 'General specification for painting (chapter 11)', phrases: ['Stains / uneven colour', 'Coat too thin', 'Peeling', 'Paint on fittings'] },
  { id: 'other', name: 'Other', icon: '📌', standard: 'Per the drawings and technical specification', phrases: ['Doesn’t match the plan', 'Unfinished work', 'Cleaning'] },
]

export const categoryOf = (id: string) => CATEGORIES.find((c) => c.id === id) ?? CATEGORIES[CATEGORIES.length - 1]
export const standardFor = (id: string, own?: Record<string, string>) => own?.[id] ?? categoryOf(id).standard

export const SEVERITY: Record<Severity, { name: string; color: string }> = {
  critical: { name: 'Critical', color: color.critical },
  major: { name: 'Medium', color: color.medium },
  minor: { name: 'Minor', color: color.minor },
}

export const DEFECT_STATUS: Record<DefectStatus, { name: string; short: string; color: string }> = {
  open: { name: 'Open', short: 'Open', color: color.critical },
  contractor: { name: 'With contractor', short: 'With contractor', color: color.medium },
  fixed: { name: 'Contractor reported fixed', short: 'Reported fixed', color: color.minor },
  verified: { name: 'Checked and closed', short: 'Closed', color: color.verified },
}
export const STATUS_ORDER: DefectStatus[] = ['open', 'contractor', 'fixed', 'verified']

export const visitsOf = (p: Project): Visit[] => [...(p.visits ?? [])].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)
export const defectsOf = (p: Project): Defect[] => p.defects ?? []
export const isOpen = (d: Defect) => d.status !== 'verified'

/** What a visit covers: defects found on it, plus earlier ones still open when it started. */
export function visitScope(p: Project, v: Visit) {
  const visits = visitsOf(p)
  const idx = visits.findIndex((x) => x.id === v.id)
  const before = new Set(visits.slice(0, idx).map((x) => x.id))
  const found = defectsOf(p).filter((d) => d.visitId === v.id)
  const carried = defectsOf(p).filter((d) => before.has(d.visitId) && (isOpen(d) || d.history.some((h) => h.visitId === v.id)))
  return { found, carried }
}

export const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
export const fmtDate = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

/** Phone photos are 3–8 MB; keep ~150 KB JPEGs so a project with hundreds of photos still fits. */
export async function readPhoto(file: File, max = 1400): Promise<string> {
  const bmp = await createImageBitmap(file)
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * k)
  c.height = Math.round(bmp.height * k)
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
  bmp.close()
  return c.toDataURL('image/jpeg', 0.72)
}

type MarkerInput = Pick<Defect, 'id' | 'no' | 'x' | 'y' | 'z' | 'category' | 'severity' | 'status' | 'text'> & { photos?: string[] }

/** Defects as 3D posts for the tour (closed ones are left out). */
export const defectMarkers = (ds: MarkerInput[]) =>
  ds
    .filter((d) => d.status !== 'verified')
    .map((d) => ({
      id: d.id,
      x: d.x,
      y: d.y,
      z: d.z,
      label: String(d.no),
      color: SEVERITY[d.severity].color,
      title: categoryOf(d.category).name,
      body: [d.text, `${SEVERITY[d.severity].name} · ${DEFECT_STATUS[d.status].name}`].filter(Boolean).join(' · '),
      photo: d.photos?.[0],
    }))
