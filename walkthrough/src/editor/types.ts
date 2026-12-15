// Drawing model used by the plan editor. Wall endpoints live in *image pixels* so that
// re-calibrating the scale later keeps the drawing glued to the plan underneath.
// Everything else is in meters. (Ported from plan-editor/, plus rooms.)

import type { Furniture, OutsideView } from '../data/plan'
import type { Program } from '../plan/program'

export type Pt = { x: number; y: number }

export type Wall = {
  id: string
  a: Pt
  b: Pt
  thickness: number // m
  height: number // m
  /** A low glass balustrade (balcony edge) instead of a full wall. */
  style?: 'railing'
}

export type OpeningKind = 'door' | 'window'

export type Opening = {
  id: string
  wallId: string
  t: number // center position along the wall, 0..1 from a to b
  kind: OpeningKind
  width: number // m
  height: number // m
  sill: number // m above floor (0 for doors)
}

/** A room is a rectangle in image pixels with a name; its floor finish is chosen from the catalog. */
export type RoomRect = {
  id: string
  name: string
  a: Pt
  b: Pt
  floor: string // catalog option id
  /** Outdoors (balcony): no ceiling. */
  outdoor?: boolean
}

/** Where the plan's sizes come from: numbers written on it, one length the user typed, or a guess. */
export type Measure = {
  source: 'dims' | 'user' | 'guess'
  /** Who read the numbers: the browser's text reader, or Claude through the project's server. */
  reader?: 'ocr' | 'ai'
  /** Numbers found / numbers that agree and were used. */
  count: number
  used: number
  /** Typical disagreement between the numbers and the drawing (log ratio; 0.01 = 1%). */
  spread: number
  /** A sketch not drawn to scale: stretched piece by piece to its numbers. */
  warped: boolean
  unit?: 'm' | 'cm' | 'mm'
}

export type PlanImage = { src: string; w: number; h: number; name?: string }

export type Drawing = {
  version: 1
  image: PlanImage | null
  metersPerPx: number
  calibrated: boolean
  walls: Wall[]
  openings: Opening[]
  rooms: RoomRect[]
  /** Set when the plan was generated from a room list (assistant or template), so it can be regenerated. */
  program?: Program
  /** Fingerprint of the generated geometry: tells whether it was edited by hand since. */
  stamp?: string
  furniture?: Furniture[]
  /** Walls were read from the plan image automatically; sizes in meters follow the calibration. */
  auto?: boolean
  /** Scenery outside the windows (assistant: "change the view to a beach"). */
  outside?: OutsideView
  /** How the sizes were set (shown on the Plan page). */
  measure?: Measure
  /** Wall paint picked in words, as a colour; overrides the project's catalog wall finish in the 3D walk. */
  wallPaint?: string
}

export type Tool = 'select' | 'calibrate' | 'wall' | 'door' | 'window' | 'room'

// Defaults — GUESSES based on common Israeli residential practice; editable per element.
export const DEFAULTS = {
  wallHeight: 2.7,
  wallThickness: 0.2,
  door: { width: 0.9, height: 2.1, sill: 0 },
  window: { width: 1.2, height: 1.2, sill: 0.9 },
  // Before calibration: assume 1 image pixel = 1 cm. The UI nags until calibrated.
  metersPerPx: 0.01,
  blankCanvas: { w: 2000, h: 1500 },
}

export const emptyDrawing = (): Drawing => ({
  version: 1,
  image: null,
  metersPerPx: DEFAULTS.metersPerPx,
  calibrated: false,
  walls: [],
  openings: [],
  rooms: [],
})
