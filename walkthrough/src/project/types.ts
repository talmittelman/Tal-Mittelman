import type { Plan } from '../data/plan'
import type { Drawing } from '../editor/types'

/** What the app calls its user when no name is set in Settings. v1 audience = interior designers. */
export const PRO_FALLBACK = 'your designer'

export type StageId = 'structure' | 'plaster' | 'finish' | 'furniture'

export const STAGES: { id: StageId; name: string; hint: string }[] = [
  { id: 'structure', name: 'Structure', hint: 'Concrete and block walls, openings without frames' },
  { id: 'plaster', name: 'Plaster', hint: 'Smooth walls, door and window frames' },
  { id: 'finish', name: 'Finish', hint: 'Flooring, paint and finish details from the catalog' },
  { id: 'furniture', name: 'Furniture', hint: 'Furniture to show the size of each room' },
]

export type PriceUnit = 'sqm' | 'flat'

export interface FinishOption {
  id: string
  category: 'floor' | 'wall'
  name: string
  /** Floor: which procedural texture to use. */
  texture?: 'oak' | 'porcelain' | 'tile' | 'deck'
  /** Tint multiplied over the texture (floors) or the paint colour (walls). */
  color: string
  standard: boolean
  /** Extra cost over the standard option, in ₪. */
  price: number
  unit: PriceUnit
}

export interface Catalog {
  options: FinishOption[]
}

export type CommentStatus = 'open' | 'progress' | 'done'

export interface PinComment {
  id: string
  /** Point on the surface the client clicked, world meters. */
  x: number
  y: number
  z: number
  roomId: string | null
  stage: StageId
  text: string
  author: 'client' | 'pro'
  authorName?: string
  createdAt: number
  status: CommentStatus
  /** Which share link it came through. */
  linkId?: string
  /** Design option it was left on (id from Project.options); none = the first option. */
  option?: string
}

/** What a client picked from the catalog, per room (floor) and for the walls. */
export interface Selections {
  floors: Record<string, string> // roomId → option id
  wall?: string // option id
}

export interface ShareLink {
  id: string
  label: string
  createdAt: number
  expiresAt: number
  stages: StageId[]
  allowFinishes: boolean
  revoked: boolean
  url: string
  /** Last review imported back from the client through this link. */
  received?: { at: number; clientName: string; selections: Selections; count: number }
}

// ---- Inspection (site visits and defects) ----

export type Severity = 'critical' | 'major' | 'minor'
/** open → handed to the contractor → contractor says fixed → inspector verified on site. */
export type DefectStatus = 'open' | 'contractor' | 'fixed' | 'verified'

export interface Defect {
  id: string
  /** Number shown on the plan and in reports, stable for the project's life. */
  no: number
  /** Visit where it was found. */
  visitId: string
  /** Position on the plan, world meters (y = height for the 3D pin). */
  x: number
  y: number
  z: number
  roomId: string | null
  category: string
  severity: Severity
  status: DefectStatus
  text: string
  /** Standard / spec reference printed in the report (filled from the category, editable). */
  standard: string
  /** JPEG data URLs, downscaled on the phone before saving. */
  photos: string[]
  createdAt: number
  /** Every status change, with the visit it happened on. */
  history: { status: DefectStatus; at: number; visitId?: string }[]
}

export interface Visit {
  id: string
  /** yyyy-mm-dd */
  date: string
  stage: StageId
  title: string
  /** General notes printed at the top of the report. */
  notes: string
  createdAt: number
}

export interface Project {
  id: string
  name: string
  client: string
  address: string
  createdAt: number
  updatedAt: number
  /** 'drawing' = traced or drawn in the editor; 'demo' = the built-in sample apartment. */
  source: 'drawing' | 'demo'
  drawing: Drawing
  wallFinish: string // catalog option id
  /** Base floor finish per room id (catalog option id); falls back to the room's default. */
  floors: Record<string, string>
  comments: PinComment[]
  links: ShareLink[]
  /** Design options A, B, C… The active one's drawing is `drawing`; the copy here is from when it was last left. */
  options?: DesignOption[]
  /** Id of the option shown in `drawing`. */
  activeOption?: string
  visits?: Visit[]
  defects?: Defect[]
}

/** One design option of a project: its own furniture, finishes and layout. */
export interface DesignOption {
  id: string
  name: string
  drawing: Drawing
}

export interface Professional {
  name: string
  company: string
  phone: string
  /** Engineer / inspector licence number, printed on reports. */
  license?: string
  email?: string
  /** Image data URLs for the report header and signature. */
  logo?: string
  signature?: string
}

/** Everything a client link carries. Stored compressed in the URL, so a link works on any device. */
export interface ClientPayload {
  v: 1
  projectId: string
  linkId: string
  projectName: string
  pro: Professional
  plan: Plan
  stages: StageId[]
  allowFinishes: boolean
  catalog: FinishOption[]
  selections: Selections
  expiresAt: number
  /** More than one design option: the client switches between them. `plan` is the first. */
  options?: { id: string; name: string; plan: Plan }[]
  /** The client may pin comments (default yes). */
  allowComments?: boolean
  /** Open defects shown to the client as pins (no photos, to keep the link short). */
  defects?: Pick<Defect, 'id' | 'no' | 'x' | 'y' | 'z' | 'category' | 'severity' | 'status' | 'text'>[]
}

/** What the client sends back. */
export interface ReturnPayload {
  v: 1
  projectId: string
  linkId: string
  clientName: string
  comments: PinComment[]
  selections: Selections
  sentAt: number
}
