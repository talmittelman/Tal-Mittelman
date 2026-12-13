// What the plan assistant can do. The same operations come from the built-in Hebrew command
// reader (works offline, no key) and from Claude through the server proxy, so both paths change
// the plan in exactly the same, checkable way.
import { emptyDrawing, type Drawing } from '../editor/types'
import { generateDrawing, stampOf } from '../plan/generate'
import { area, kindOf, standardProgram, TYPICAL, type Program, type RoomSpec } from '../plan/program'

export type Op =
  | { op: 'create_plan'; rooms_count?: number | null; rooms?: { name: string; width: number; depth: number }[] | null; balcony?: boolean | null }
  | { op: 'add_room'; name: string; width?: number | null; depth?: number | null }
  | { op: 'resize_room'; room: string; width?: number | null; depth?: number | null; scale?: number | null; delta?: number | null }
  | { op: 'remove_room'; room: string }
  | { op: 'rename_room'; room: string; new_name: string }
  | { op: 'set_height'; meters: number }

const rid = () => `r${Math.random().toString(36).slice(2, 9)}`
const clampM = (v: number, lo = 0.8, hi = 15) => Math.round(Math.min(hi, Math.max(lo, v)) * 10) / 10

/** Hebrew names are matched loosely: "הסלון", "את חדר השינה", "חדר הורים" all find their room. */
export function norm(s: string) {
  return s
    .replace(/[״"׳']/g, '"')
    .replace(/[֑-ׇ]/g, '')
    .replace(/^(את|של)\s+/, '')
    .split(/\s+/)
    .map((w) => (w.length > 2 && /^[הלבו]/.test(w) && !/^(הורים|הורי)/.test(w) ? w.slice(1) : w))
    .join(' ')
    .replace(/"/g, '')
    .trim()
}

export function findRoom<T extends { name: string }>(rooms: T[], query: string): T | undefined {
  const q = norm(query)
  if (!q) return undefined
  const qk = kindOf({ name: q, w: 0, d: 0 })
  let best: T | undefined
  let score = 0
  for (const r of rooms) {
    const n = norm(r.name)
    const s = n === q ? 4 : n.includes(q) || q.includes(n) ? 3 : qk !== 'other' && kindOf({ name: n, w: 0, d: 0 }) === qk ? 2 : 0
    if (s > score) [best, score] = [r, s]
  }
  return best
}

export interface Applied {
  drawing: Drawing
  /** One line per change, in Hebrew, for the reply. */
  done: string[]
  /** Things that could not be done, and why. */
  failed: string[]
}

const size = (r: RoomSpec) => `${r.w} על ${r.d} מ'`

export function applyOps(start: Drawing, ops: Op[]): Applied {
  let d = start
  let program: Program | undefined = d.program ? structuredClone(d.program) : undefined
  const done: string[] = []
  const failed: string[] = []
  const handEdited = !!program && !!d.stamp && d.stamp !== stampOf(d)
  let regen = false

  for (const o of ops) {
    switch (o.op) {
      case 'create_plan': {
        if (o.rooms?.length) {
          program = { rooms: o.rooms.map((r) => ({ id: rid(), name: r.name.trim(), w: clampM(r.width), d: clampM(r.depth) })), height: program?.height ?? 2.7 }
        } else {
          const n = o.rooms_count ?? 4
          program = standardProgram(n, { balcony: o.balcony ?? undefined })
          program.rooms.forEach((r) => (r.id = rid()))
        }
        if (o.balcony === true && !program.rooms.some((r) => kindOf(r) === 'balcony')) program.rooms.push({ id: rid(), name: 'מרפסת', w: 4, d: 1.8 })
        const total = program.rooms.filter((r) => kindOf(r) !== 'balcony').reduce((s, r) => s + area(r), 0)
        done.push(`יצרתי תוכנית: ${program.rooms.map((r) => r.name).join(', ')}. בערך ${Math.round(total)} מ"ר בלי המרפסת.`)
        regen = true
        break
      }
      case 'add_room': {
        if (!program) {
          failed.push(`הוספת "${o.name}": בתוכנית ששורטטה ידנית מוסיפים חדר עם כלי "חדר". אפשר לבקש ממני תוכנית חדשה מאפס.`)
          break
        }
        const k = kindOf({ name: o.name, w: 0, d: 0 })
        const [tw, td] = TYPICAL[k]
        const r: RoomSpec = { id: rid(), name: o.name.trim(), w: clampM(o.width ?? tw), d: clampM(o.depth ?? td) }
        program.rooms.push(r)
        done.push(`הוספתי ${r.name}, ${size(r)}.`)
        regen = true
        break
      }
      case 'resize_room': {
        if (!program) {
          failed.push(`שינוי גודל: בתוכנית ששורטטה ידנית גוררים את הקירות בכלי "בחירה ועריכה".`)
          break
        }
        const r = findRoom(program.rooms, o.room)
        if (!r) {
          failed.push(`לא מצאתי חדר בשם "${o.room}". החדרים: ${program.rooms.map((x) => x.name).join(', ')}.`)
          break
        }
        const k = o.scale ?? 1
        r.w = clampM(o.width ?? r.w * Math.sqrt(k) + (o.delta ?? 0))
        r.d = clampM(o.depth ?? r.d * Math.sqrt(k))
        done.push(`${r.name} עכשיו ${size(r)}.`)
        regen = true
        break
      }
      case 'remove_room': {
        if (program) {
          const r = findRoom(program.rooms, o.room)
          if (!r) {
            failed.push(`לא מצאתי חדר בשם "${o.room}".`)
            break
          }
          program.rooms = program.rooms.filter((x) => x !== r)
          done.push(`הסרתי את ${r.name}.`)
          regen = true
        } else {
          const r = findRoom(d.rooms, o.room)
          if (!r) {
            failed.push(`לא מצאתי חדר בשם "${o.room}".`)
            break
          }
          d = { ...d, rooms: d.rooms.filter((x) => x !== r) }
          done.push(`הסרתי את סימון החדר ${r.name}. הקירות נשארו.`)
        }
        break
      }
      case 'rename_room': {
        const name = o.new_name.trim()
        if (program) {
          const r = findRoom(program.rooms, o.room)
          if (!r) {
            failed.push(`לא מצאתי חדר בשם "${o.room}".`)
            break
          }
          done.push(`שיניתי את השם של ${r.name} ל${name}.`)
          r.name = name
          regen = true
        } else {
          const r = findRoom(d.rooms, o.room)
          if (!r) {
            failed.push(`לא מצאתי חדר בשם "${o.room}".`)
            break
          }
          done.push(`שיניתי את השם של ${r.name} ל${name}.`)
          d = { ...d, rooms: d.rooms.map((x) => (x === r ? { ...x, name } : x)) }
        }
        break
      }
      case 'set_height': {
        const h = clampM(o.meters, 2.2, 6)
        if (program) {
          program.height = h
          regen = true
        } else d = { ...d, walls: d.walls.map((w) => (w.style === 'railing' ? w : { ...w, height: h })) }
        done.push(`גובה התקרה עכשיו ${h} מ'.`)
        break
      }
    }
  }

  if (regen && program) {
    if (!program.rooms.length) {
      d = { ...emptyDrawing(), image: d.image }
      done.push('לא נשארו חדרים, אז התוכנית ריקה.')
    } else d = { ...generateDrawing(program), image: d.image }
    if (handEdited) done.push('שימו לב: שינויים ידניים שעשיתם בשרטוט הוחלפו. "ביטול" מחזיר אותם.')
  }
  return { drawing: d, done, failed }
}

/** What the assistant is told about the current plan. */
export function summarize(d: Drawing) {
  const m = d.metersPerPx
  return {
    generated: !!d.program,
    rooms: d.program
      ? d.program.rooms.map((r) => ({ name: r.name, width: r.w, depth: r.d }))
      : d.rooms.map((r) => ({ name: r.name, width: +(Math.abs(r.b.x - r.a.x) * m).toFixed(1), depth: +(Math.abs(r.b.y - r.a.y) * m).toFixed(1) })),
    walls: d.walls.length,
    ceiling_height: d.program?.height ?? d.walls[0]?.height ?? 2.7,
  }
}
