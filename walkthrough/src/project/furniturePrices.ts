// The studio's furniture price list, per kind of piece, in ₪.
// GUESS: placeholder retail prices for a mid-range Israeli studio list, until the designer sets their own.
import type { Furniture, FurnitureKind } from '../data/plan'
import type { Drawing } from '../editor/types'
import { findOption } from './pricing'
import type { FinishOption } from './types'

export const SUPPLIER = 'Studio list'

export const FURNITURE_PRICE: Record<FurnitureKind, number> = {
  sofa: 4900, sectional: 7400, armchair: 1650, pouf: 450, coffeeTable: 1200, tvUnit: 2300, rug: 2100, sideboard: 2600,
  diningTable: 2800, chair: 390, officeChair: 850, island: 9500, counter: 14000, fridge: 6200, washer: 2400,
  bed: 3900, bunkBed: 2900, crib: 1300, nightstand: 450, dresser: 1900, wardrobe: 5200, mirror: 650,
  desk: 1100, bookcase: 1400, shelf: 900, piano: 12000, lamp: 320, floorLamp: 690, plant: 280, artwork: 750,
  bathtub: 3200, vanity: 2700, toilet: 1500, bench: 950, sunLounger: 1100, grill: 2200,
}

export const priceOf = (f: Pick<Furniture, 'kind'>) => FURNITURE_PRICE[f.kind] ?? 0

export const ils = (n: number) => `₪${Math.round(n).toLocaleString('en-US')}`

/** Room area in m² from the drawing (rooms are rectangles in plan pixels). */
export function roomArea(d: Drawing, roomId: string) {
  const r = d.rooms.find((x) => x.id === roomId)
  if (!r) return 0
  const m = d.metersPerPx
  return Math.abs((r.b.x - r.a.x) * m * (r.b.y - r.a.y) * m)
}

/** Which room a point (meters) is in. */
export function roomIdAt(d: Drawing, x: number, z: number) {
  const m = d.metersPerPx
  return d.rooms.find((r) => x >= Math.min(r.a.x, r.b.x) * m && x <= Math.max(r.a.x, r.b.x) * m && z >= Math.min(r.a.y, r.b.y) * m && z <= Math.max(r.a.y, r.b.y) * m)?.id ?? null
}

/** What one design option costs: furniture from the price list plus floor upgrades. Optionally one room only. */
export function optionTotal(d: Drawing, catalog: FinishOption[], roomId?: string | null) {
  let sum = 0
  for (const f of d.furniture ?? []) {
    if (roomId !== undefined && (f.room ?? roomIdAt(d, f.at[0], f.at[1])) !== roomId) continue
    sum += priceOf(f)
  }
  for (const r of d.rooms) {
    if (roomId !== undefined && r.id !== roomId) continue
    const o = findOption(catalog, r.floor)
    if (o?.price && o.unit === 'sqm') sum += o.price * roomArea(d, r.id)
  }
  return Math.round(sum)
}
