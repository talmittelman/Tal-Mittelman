import type { FinishOption } from './types'

// Starter catalog. Prices are placeholders (GUESS) — each professional edits their own in Settings.
export const DEFAULT_CATALOG: FinishOption[] = [
  { id: 'oak', category: 'floor', name: 'Natural oak wood', texture: 'oak', color: '#ffffff', standard: true, price: 0, unit: 'sqm' },
  { id: 'oak-smoked', category: 'floor', name: 'Smoked oak wood', texture: 'oak', color: '#9c8270', standard: false, price: 120, unit: 'sqm' },
  { id: 'porcelain', category: 'floor', name: 'Light porcelain 60×60', texture: 'porcelain', color: '#ffffff', standard: true, price: 0, unit: 'sqm' },
  { id: 'porcelain-grey', category: 'floor', name: 'Grey porcelain 120×60', texture: 'porcelain', color: '#b3b1ad', standard: false, price: 90, unit: 'sqm' },
  { id: 'terrazzo', category: 'floor', name: 'Warm terrazzo', texture: 'porcelain', color: '#e9d6c0', standard: false, price: 220, unit: 'sqm' },
  { id: 'tile', category: 'floor', name: 'Bathroom tile 30×30', texture: 'tile', color: '#ffffff', standard: true, price: 0, unit: 'sqm' },
  { id: 'deck', category: 'floor', name: 'Wood deck for balcony', texture: 'deck', color: '#ffffff', standard: true, price: 0, unit: 'sqm' },
  { id: 'white', category: 'wall', name: 'White paint', color: '#efebe4', standard: true, price: 0, unit: 'flat' },
  { id: 'cream', category: 'wall', name: 'Cream paint', color: '#ece2cf', standard: false, price: 900, unit: 'flat' },
  { id: 'greige', category: 'wall', name: 'Greige paint', color: '#d6d0c6', standard: false, price: 1500, unit: 'flat' },
]

export const ils = (n: number) => `₪${Math.round(n).toLocaleString('en-GB')}`
