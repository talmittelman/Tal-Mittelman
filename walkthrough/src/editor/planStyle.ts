// How the plan sheet is drawn. "sheet" is the look that is live today; the others are proposals
// that can be previewed with ?look=studio or ?look=night in the address (or from the console with
// usePlanLook.getState().setLook). Once one is approved its colours move into design/tokens.json.
import { create } from 'zustand'
import { color, component } from '../design/tokens.gen'
import type { RoomRect } from './types'

export type LookId = 'sheet' | 'studio' | 'night'
type RoomKind = 'wet' | 'sleep' | 'live' | 'out'

export type PlanLook = {
  id: LookId
  name: string
  ground: string
  paper: string
  wall: string
  /** A thin line around the walls, so they read as one cut mass. */
  wallEdge: string | null
  label: string
  sub: string
  grid: string
  gridKind: 'lines' | 'dots'
  /** Floor tint per kind of room; null leaves the paper showing. */
  tint: Record<RoomKind, string> | null
  glass: string | null
  /** Overall dimension strings outside the walls and each room's sides under its name. */
  dims: boolean
  dim: string
  imageOpacity: number
  /** Blend for the uploaded plan underneath (dark sheets need the scan inverted). */
  imageFilter: string
  pick: string
  soft: string
  scale: string
  walker: string
}

const base = { pick: color.action, soft: color['action-soft'], scale: color.focus, walker: color.critical }

export const LOOKS: Record<LookId, PlanLook> = {
  sheet: {
    ...base,
    id: 'sheet',
    name: 'Current',
    ground: component['plan.ground'],
    paper: component['plan.room'],
    wall: component['plan.wall'],
    wallEdge: null,
    label: component['plan.wall'],
    sub: component['plan.label'],
    grid: component['plan.grid'],
    gridKind: 'lines',
    tint: null,
    glass: null,
    dims: false,
    dim: component['plan.label'],
    imageOpacity: 0.42,
    imageFilter: 'grayscale(1)',
  },
  studio: {
    ...base,
    id: 'studio',
    name: 'Architect sheet',
    ground: '#e9e9e4',
    paper: '#fdfdfb',
    wall: '#2a2d31',
    wallEdge: '#0f1113',
    label: '#1a1c1e',
    sub: '#5d6166',
    grid: '#c9cbc4',
    gridKind: 'dots',
    tint: { wet: '#dfeaf0', sleep: '#f3ecdf', live: '#f8f5ee', out: '#e3ecdd' },
    glass: '#bcd6e6',
    dims: true,
    dim: '#5d6166',
    imageOpacity: 0.22,
    imageFilter: 'grayscale(1)',
  },
  night: {
    ...base,
    id: 'night',
    name: 'Night blueprint',
    ground: '#0f151b',
    paper: '#17202a',
    wall: '#eef2f5',
    wallEdge: null,
    label: '#eef2f5',
    sub: '#93a1ae',
    grid: '#2a3743',
    gridKind: 'lines',
    tint: { wet: '#1b2f3d', sleep: '#262a33', live: '#1c2732', out: '#1b2e2a' },
    glass: '#6fb7dc',
    dims: true,
    dim: '#93a1ae',
    imageOpacity: 0.3,
    imageFilter: 'grayscale(1) invert(1)',
    pick: '#4fd1a5',
    soft: '#1f4a3d',
  },
}

const WET = /bath|shower|wc|toilet|ensuite|en-suite|laundry|utility/i
const SLEEP = /bed|kids|master|safe|study|nursery|guest/i
const OUT = /balcony|terrace|garden|patio|deck|yard/i

export const roomKind = (r: RoomRect): RoomKind => (r.outdoor || OUT.test(r.name) ? 'out' : WET.test(r.name) ? 'wet' : SLEEP.test(r.name) ? 'sleep' : 'live')

const KEY = 'plan-look'
const asked = () => {
  if (typeof location === 'undefined') return null
  const q = new URLSearchParams(location.hash.split('?')[1] ?? '').get('look')
  return q && q in LOOKS ? (q as LookId) : null
}
const stored = () => {
  const v = typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY)
  return v && v in LOOKS ? (v as LookId) : 'sheet'
}

export const usePlanLook = create<{ look: LookId; setLook: (l: LookId) => void }>((set) => ({
  look: asked() ?? stored(),
  setLook: (look) => {
    localStorage.setItem(KEY, look)
    set({ look })
  },
}))

export const useLook = () => LOOKS[usePlanLook((s) => s.look)]
