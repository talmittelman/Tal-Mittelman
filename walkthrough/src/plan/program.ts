// A "program" is the brief of a plan: which rooms, roughly how big. The generator turns it into a
// drawing; the assistant edits the program and regenerates. Sizes in meters.

export type RoomKind = 'living' | 'kitchen' | 'dining' | 'bedroom' | 'kids' | 'mamad' | 'bath' | 'balcony' | 'hall' | 'utility' | 'office' | 'other'

export interface RoomSpec {
  /** Stable id, so regenerating keeps per-room choices (floor finishes) attached. */
  id?: string
  name: string
  /** Width (along the facade) and depth, in meters. The generator may stretch a room to close a row. */
  w: number
  d: number
  kind?: RoomKind
}

export interface Program {
  rooms: RoomSpec[]
  /** Floor to ceiling, meters. */
  height: number
}

const KINDS: [RoomKind, RegExp][] = [
  ['utility', /מרפסת שירות|כביסה|מחסן|laundry|utility|storage|store ?room|pantry/i],
  ['balcony', /מרפסת|balcony|terrace|patio|deck/i],
  ['mamad', /ממ"?ד|ממ״ד|מרחב מוגן|safe ?room|shelter|mamad|\bmmd\b/i],
  ['kitchen', /מטבח|kitchen/i],
  ['dining', /פינת אוכל|חדר אוכל|dining/i],
  ['living', /סלון|מגורים|טרקלין|living|lounge|family room/i],
  ['bath', /רחצה|אמבטיה|מקלחת|שירותים|שרותים|bath|shower|toilet|wc|restroom|en ?suite/i],
  ['kids', /ילדים|ילד|נוער|משחקים|תינוק|kid|child|nursery|play ?room|baby/i],
  ['office', /עבודה|משרד|סטודיו|ספרייה|study|office|studio|library/i],
  ['bedroom', /שינה|הורים|אורחים|חדר\s*\d|bed ?room|master|guest|room\s*\d/i],
  ['utility', /מחסן|כביסה|שירות|ארון|חדר ארונות|closet|wardrobe/i],
  ['hall', /מסדרון|כניסה|מבואה|פרוזדור|hall|corridor|entry|entrance|lobby|foyer/i],
]

export function kindOf(r: RoomSpec): RoomKind {
  if (r.kind) return r.kind
  for (const [k, re] of KINDS) if (re.test(r.name)) return k
  return 'other'
}

/** Typical sizes for a new room of each kind, used when the user names a room without a size. GUESS: common Israeli new-build sizes. */
export const TYPICAL: Record<RoomKind, [number, number]> = {
  living: [5, 4.5],
  kitchen: [3, 3.5],
  dining: [3, 3],
  bedroom: [3.6, 3.5],
  kids: [3, 3],
  mamad: [3, 3],
  bath: [2, 2.4],
  balcony: [4, 1.8],
  hall: [2, 1.6],
  utility: [1.6, 1.6],
  office: [3, 3],
  other: [3, 3],
}

/**
 * Standard program for an "N-room" apartment in the Israeli sense: N counts the living room and
 * every bedroom, the safe room (ממ"ד) included. GUESS: proportions of a typical new build.
 */
export function standardProgram(n: number, opts: { balcony?: boolean; baths?: number } = {}): Program {
  const N = Math.max(1, Math.min(7, Math.round(n)))
  const rooms: RoomSpec[] = [
    { name: 'Living room', w: N >= 5 ? 6 : 5, d: 4.5 },
    { name: 'Kitchen', w: 3, d: 3.5 },
  ]
  const beds = N - 1
  if (beds >= 1) rooms.push({ name: beds >= 2 ? 'Main bedroom' : 'Bedroom', w: 3.6, d: 3.5 })
  if (beds >= 2) rooms.push({ name: 'Safe room', w: 3, d: 3 })
  for (let i = 3; i <= beds; i++) rooms.push({ name: beds > 3 ? `Kids room ${i - 2}` : 'Kids room', w: 3, d: 3.2 })
  const baths = opts.baths ?? (N >= 4 ? 2 : 1)
  rooms.push({ name: 'Bathroom', w: 2.2, d: 2.4 })
  if (baths >= 2) rooms.push({ name: 'Main shower', w: 1.8, d: 2.2 })
  if (opts.balcony !== false && N >= 3) rooms.push({ name: 'Balcony', w: 4, d: 1.8 })
  return { rooms, height: 2.7 }
}

export const area = (r: RoomSpec) => r.w * r.d
