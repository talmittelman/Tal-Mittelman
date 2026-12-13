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

/** Names are matched loosely: "the living room", "living", "Living room" all find their room; Hebrew still works. */
export function norm(s: string) {
  return s
    .replace(/[״"׳']/g, '"')
    .replace(/[֑-ׇ]/g, '')
    .toLowerCase()
    .replace(/^(את|של|the)\s+/, '')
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
  /** One line per change, for the reply. */
  done: string[]
  /** Things that could not be done, and why. */
  failed: string[]
}

const size = (r: RoomSpec) => `${r.w} × ${r.d} m`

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
        if (o.balcony === true && !program.rooms.some((r) => kindOf(r) === 'balcony')) program.rooms.push({ id: rid(), name: 'Balcony', w: 4, d: 1.8 })
        const total = program.rooms.filter((r) => kindOf(r) !== 'balcony').reduce((s, r) => s + area(r), 0)
        done.push(`Created a plan: ${program.rooms.map((r) => r.name).join(', ')}. About ${Math.round(total)} m² without the balcony.`)
        regen = true
        break
      }
      case 'add_room': {
        if (!program) {
          failed.push(`Adding "${o.name}": on a hand-drawn plan, add rooms with the Room tool. You can also ask me for a new plan from scratch.`)
          break
        }
        const k = kindOf({ name: o.name, w: 0, d: 0 })
        const [tw, td] = TYPICAL[k]
        const r: RoomSpec = { id: rid(), name: o.name.trim(), w: clampM(o.width ?? tw), d: clampM(o.depth ?? td) }
        program.rooms.push(r)
        done.push(`Added ${r.name}, ${size(r)}.`)
        regen = true
        break
      }
      case 'resize_room': {
        if (!program) {
          failed.push(`Resizing: on a hand-drawn plan, drag the walls with the Select and edit tool.`)
          break
        }
        const r = findRoom(program.rooms, o.room)
        if (!r) {
          failed.push(`No room called "${o.room}". Rooms: ${program.rooms.map((x) => x.name).join(', ')}.`)
          break
        }
        const k = o.scale ?? 1
        r.w = clampM(o.width ?? r.w * Math.sqrt(k) + (o.delta ?? 0))
        r.d = clampM(o.depth ?? r.d * Math.sqrt(k))
        done.push(`${r.name} is now ${size(r)}.`)
        regen = true
        break
      }
      case 'remove_room': {
        if (program) {
          const r = findRoom(program.rooms, o.room)
          if (!r) {
            failed.push(`No room called "${o.room}".`)
            break
          }
          program.rooms = program.rooms.filter((x) => x !== r)
          done.push(`Removed ${r.name}.`)
          regen = true
        } else {
          const r = findRoom(d.rooms, o.room)
          if (!r) {
            failed.push(`No room called "${o.room}".`)
            break
          }
          d = { ...d, rooms: d.rooms.filter((x) => x !== r) }
          done.push(`Removed the room label ${r.name}. The walls stay.`)
        }
        break
      }
      case 'rename_room': {
        const name = o.new_name.trim()
        if (program) {
          const r = findRoom(program.rooms, o.room)
          if (!r) {
            failed.push(`No room called "${o.room}".`)
            break
          }
          done.push(`Renamed ${r.name} to ${name}.`)
          r.name = name
          regen = true
        } else {
          const r = findRoom(d.rooms, o.room)
          if (!r) {
            failed.push(`No room called "${o.room}".`)
            break
          }
          done.push(`Renamed ${r.name} to ${name}.`)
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
        done.push(`Ceiling height is now ${h} m.`)
        break
      }
    }
  }

  if (regen && program) {
    if (!program.rooms.length) {
      d = { ...emptyDrawing(), image: d.image }
      done.push('No rooms left, so the plan is empty.')
    } else d = { ...generateDrawing(program), image: d.image }
    if (handEdited) done.push('Note: your manual edits to the drawing were replaced. Undo brings them back.')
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
