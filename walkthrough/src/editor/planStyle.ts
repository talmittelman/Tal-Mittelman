// How the plan sheet is drawn: the "Architect sheet". Colours come from design/tokens.json
// (component.plan), so the sheet, the Figma library and any export stay in step.
import { color, component } from '../design/tokens.gen'
import type { RoomRect } from './types'

export type RoomKind = 'wet' | 'sleep' | 'live' | 'out'

export const C = {
  ground: component['plan.ground'],
  paper: component['plan.room'],
  wall: component['plan.wall'],
  wallEdge: component['plan.wall-edge'],
  label: component['plan.label'],
  sub: component['plan.sub'],
  grid: component['plan.grid'],
  dim: component['plan.dim'],
  glass: component['plan.glass'],
  tint: {
    wet: component['plan.room-wet'],
    sleep: component['plan.room-sleep'],
    live: component['plan.room-live'],
    out: component['plan.room-out'],
  } satisfies Record<RoomKind, string>,
  walker: component['plan.you'],
  pick: color.action,
  soft: color['action-soft'],
  scale: color.focus,
} as const

const WET = /bath|shower|wc|toilet|ensuite|en-suite|laundry|utility/i
const SLEEP = /bed|kids|master|safe|study|nursery|guest/i
const OUT = /balcony|terrace|garden|patio|deck|yard/i

/** The kind of room, read from its name, for the floor tint on the sheet. */
export const roomKind = (r: RoomRect): RoomKind => (r.outdoor || OUT.test(r.name) ? 'out' : WET.test(r.name) ? 'wet' : SLEEP.test(r.name) ? 'sleep' : 'live')
