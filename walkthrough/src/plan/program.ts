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
  ['utility', /מרפסת שירות|כביסה|מחסן/],
  ['balcony', /מרפסת/],
  ['mamad', /ממ"?ד|ממ״ד|מרחב מוגן/],
  ['kitchen', /מטבח/],
  ['dining', /פינת אוכל|חדר אוכל/],
  ['living', /סלון|מגורים|טרקלין/],
  ['bath', /רחצה|אמבטיה|מקלחת|שירותים|שרותים/],
  ['kids', /ילדים|ילד|נוער|משחקים|תינוק/],
  ['office', /עבודה|משרד|סטודיו|ספרייה/],
  ['bedroom', /שינה|הורים|אורחים|חדר\s*\d/],
  ['utility', /מחסן|כביסה|שירות|ארון|חדר ארונות/],
  ['hall', /מסדרון|כניסה|מבואה|פרוזדור/],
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
 * every bedroom, the ממ"ד included. GUESS: proportions of a typical new build.
 */
export function standardProgram(n: number, opts: { balcony?: boolean; baths?: number } = {}): Program {
  const N = Math.max(1, Math.min(7, Math.round(n)))
  const rooms: RoomSpec[] = [
    { name: 'סלון', w: N >= 5 ? 6 : 5, d: 4.5 },
    { name: 'מטבח', w: 3, d: 3.5 },
  ]
  const beds = N - 1
  if (beds >= 1) rooms.push({ name: beds >= 2 ? 'חדר שינה הורים' : 'חדר שינה', w: 3.6, d: 3.5 })
  if (beds >= 2) rooms.push({ name: 'ממ"ד', w: 3, d: 3 })
  for (let i = 3; i <= beds; i++) rooms.push({ name: beds > 3 ? `חדר ילדים ${i - 2}` : 'חדר ילדים', w: 3, d: 3.2 })
  const baths = opts.baths ?? (N >= 4 ? 2 : 1)
  rooms.push({ name: 'חדר רחצה', w: 2.2, d: 2.4 })
  if (baths >= 2) rooms.push({ name: 'מקלחת הורים', w: 1.8, d: 2.2 })
  if (opts.balcony !== false && N >= 3) rooms.push({ name: 'מרפסת', w: 4, d: 1.8 })
  return { rooms, height: 2.7 }
}

export const area = (r: RoomSpec) => r.w * r.d
