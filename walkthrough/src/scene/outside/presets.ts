// The outside views: what you see through the windows, and the daylight that comes with it.
// Each view sets the sky, the sun (direction, colour, strength), the haze and the exposure,
// so the interior light always matches the scenery instead of looking pasted on.
import { OUTSIDE_VIEWS, type OutsideView } from '../../data/plan'

export type { OutsideView }
export { OUTSIDE_VIEWS }

export interface OutsidePreset {
  id: OutsideView
  name: string
  hint: string
  /** Sun direction: degrees above the horizon, and compass degrees (0 = north / -z, 90 = east / +x). */
  sun: { elevation: number; azimuth: number; color: string; intensity: number }
  sky: { turbidity: number; rayleigh: number; mie: number; mieG: number }
  /** Sky-and-ground fill light. */
  fill: { sky: string; ground: string; intensity: number }
  /** Distance haze. */
  fog: { color: string; near: number; far: number }
  exposure: number
  /** Interior lamps on (evening and night views). */
  lamps: number
  night?: boolean
}

export const OUTSIDE: Record<OutsideView, OutsidePreset> = {
  city: {
    id: 'city', name: 'City', hint: 'Neighbouring blocks and the street below, late morning',
    sun: { elevation: 38, azimuth: 215, color: '#fff1dc', intensity: 3.2 },
    sky: { turbidity: 5, rayleigh: 1.3, mie: 0.004, mieG: 0.8 },
    fill: { sky: '#dce8f6', ground: '#b5a690', intensity: 0.33 },
    fog: { color: '#c9d4de', near: 120, far: 900 },
    exposure: 1.0, lamps: 0.6,
  },
  beach: {
    id: 'beach', name: 'Beach', hint: 'Sand, palms and the sea, bright midday',
    sun: { elevation: 52, azimuth: 200, color: '#fff6e8', intensity: 3.6 },
    sky: { turbidity: 3, rayleigh: 1.6, mie: 0.003, mieG: 0.85 },
    fill: { sky: '#cfe6fa', ground: '#e8d6b4', intensity: 0.39 },
    fog: { color: '#d4e6f2', near: 200, far: 1600 },
    exposure: 0.95, lamps: 0.3,
  },
  sea: {
    id: 'sea', name: 'Open sea', hint: 'Nothing but water to the horizon, soft afternoon light',
    sun: { elevation: 24, azimuth: 250, color: '#ffe8c8', intensity: 3.0 },
    sky: { turbidity: 4, rayleigh: 1.8, mie: 0.005, mieG: 0.85 },
    fill: { sky: '#cfe0f2', ground: '#8aa4b4', intensity: 0.36 },
    fog: { color: '#d6e2ec', near: 200, far: 1800 },
    exposure: 1.0, lamps: 0.5,
  },
  forest: {
    id: 'forest', name: 'Forest', hint: 'Pines and oaks all around, dappled morning light',
    sun: { elevation: 30, azimuth: 120, color: '#fff0d6', intensity: 2.8 },
    sky: { turbidity: 6, rayleigh: 1.4, mie: 0.006, mieG: 0.8 },
    fill: { sky: '#d6e6ee', ground: '#6f7a52', intensity: 0.36 },
    fog: { color: '#c3d0c8', near: 60, far: 520 },
    exposure: 1.0, lamps: 0.6,
  },
  mountains: {
    id: 'mountains', name: 'Mountains', hint: 'Alpine meadow and snowy peaks, crisp clear air',
    sun: { elevation: 34, azimuth: 160, color: '#fff4e4', intensity: 3.4 },
    sky: { turbidity: 2, rayleigh: 1.1, mie: 0.002, mieG: 0.8 },
    fill: { sky: '#d2e4f6', ground: '#8f9a6e', intensity: 0.36 },
    fog: { color: '#cbd8e6', near: 300, far: 2600 },
    exposure: 0.95, lamps: 0.4,
  },
  desert: {
    id: 'desert', name: 'Desert', hint: 'Sand dunes and warm late-afternoon sun',
    sun: { elevation: 18, azimuth: 255, color: '#ffd9a8', intensity: 3.0 },
    sky: { turbidity: 9, rayleigh: 2.2, mie: 0.008, mieG: 0.85 },
    fill: { sky: '#e4dccb', ground: '#d4a873', intensity: 0.36 },
    fog: { color: '#e6d3b8', near: 150, far: 1400 },
    exposure: 0.95, lamps: 0.5,
  },
  park: {
    id: 'park', name: 'Park', hint: 'Lawns, trees and a pond below, low houses beyond',
    sun: { elevation: 42, azimuth: 190, color: '#fff2de', intensity: 3.2 },
    sky: { turbidity: 4, rayleigh: 1.3, mie: 0.004, mieG: 0.8 },
    fill: { sky: '#d8e8f4', ground: '#7d8f5a', intensity: 0.36 },
    fog: { color: '#cad8e0', near: 120, far: 900 },
    exposure: 1.0, lamps: 0.5,
  },
  'night-city': {
    id: 'night-city', name: 'City at night', hint: 'Lit windows and a dark sky, lamps on inside',
    sun: { elevation: 30, azimuth: 140, color: '#9fb4dc', intensity: 0.25 },
    sky: { turbidity: 10, rayleigh: 0.5, mie: 0.005, mieG: 0.8 },
    fill: { sky: '#1b2436', ground: '#141313', intensity: 0.15 },
    fog: { color: '#0d121c', near: 150, far: 1000 },
    exposure: 1.15, lamps: 2.2, night: true,
  },
}

export const outsidePreset = (v?: OutsideView) => OUTSIDE[v ?? 'city'] ?? OUTSIDE.city

/** Unit vector toward the sun, in scene axes (x east, y up, z south). */
export function sunDirection(p: OutsidePreset): [number, number, number] {
  const el = (p.sun.elevation * Math.PI) / 180
  const az = (p.sun.azimuth * Math.PI) / 180
  return [Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)]
}
