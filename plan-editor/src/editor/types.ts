// Plan model. Wall endpoints live in *image pixels* so that re-calibrating the scale
// later keeps the drawing glued to the plan underneath. Everything else is in meters.

export type Pt = { x: number; y: number }

export type Wall = {
  id: string
  a: Pt
  b: Pt
  thickness: number // m
  height: number // m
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

export type PlanImage = { src: string; w: number; h: number; name?: string }

export type Plan = {
  version: 1
  name: string
  image: PlanImage | null
  metersPerPx: number
  calibrated: boolean
  walls: Wall[]
  openings: Opening[]
}

export type Tool = 'select' | 'calibrate' | 'wall' | 'door' | 'window'

export type GlbUnit = 'm' | 'cm' | 'mm' | 'in' | 'ft'
export const GLB_UNIT_SCALE: Record<GlbUnit, number> = { m: 1, cm: 0.01, mm: 0.001, in: 0.0254, ft: 0.3048 }

// Defaults — GUESSES based on common Israeli residential practice; editable per element.
export const DEFAULTS = {
  wallHeight: 2.7, // floor-to-ceiling, typical apartment
  wallThickness: 0.2, // block wall incl. plaster
  door: { width: 0.9, height: 2.1, sill: 0 },
  window: { width: 1.2, height: 1.2, sill: 0.9 },
  // Before calibration: assume 1 image pixel = 1 cm. Almost always wrong for scans — the UI nags until calibrated.
  metersPerPx: 0.01,
  blankCanvas: { w: 2000, h: 1500 },
}
