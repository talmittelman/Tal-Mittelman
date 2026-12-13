import type { Plan } from '../data/plan'
import type { Drawing } from '../editor/types'

export type StageId = 'structure' | 'plaster' | 'finish' | 'furniture'

export const STAGES: { id: StageId; name: string; hint: string }[] = [
  { id: 'structure', name: 'שלד', hint: 'בטון וקירות בלוקים, פתחים בלי מסגרות' },
  { id: 'plaster', name: 'טיח', hint: 'קירות חלקים, מסגרות דלתות וחלונות' },
  { id: 'finish', name: 'גמר', hint: 'ריצוף, צבע ופרטי גמר מהקטלוג' },
  { id: 'furniture', name: 'ריהוט', hint: 'ריהוט להמחשת גודל החדרים' },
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
}

export interface Professional {
  name: string
  company: string
  phone: string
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
