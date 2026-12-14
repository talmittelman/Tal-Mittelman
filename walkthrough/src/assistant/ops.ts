// What the plan assistant can do. The same operations come from the built-in Hebrew command
// reader (works offline, no key) and from Claude through the server proxy, so both paths change
// the plan in exactly the same, checkable way.
import { OUTSIDE_VIEWS, type Furniture, type FurnitureKind, type OutsideView } from '../data/plan'
import { emptyDrawing, type Drawing, type RoomRect } from '../editor/types'
import { generateDrawing, stampOf } from '../plan/generate'
import { area, kindOf, standardProgram, TYPICAL, type Program, type RoomKind, type RoomSpec } from '../plan/program'
import { COLORS, colorName, findColor, FLOORS, FURNITURE, specOf, viewName } from './catalog'
import { SAME_ROOM } from './decor'
import { inRoom, place, roomBox, type Near } from './place'

/** "a sofa", "an armchair". */
const a = (s: string) => `${/^[aeiou]/i.test(s) ? 'an' : 'a'} ${s}`

export type Op =
  | { op: 'create_plan'; rooms_count?: number | null; rooms?: { name: string; width: number; depth: number }[] | null; balcony?: boolean | null }
  | { op: 'add_room'; name: string; width?: number | null; depth?: number | null }
  | { op: 'resize_room'; room: string; width?: number | null; depth?: number | null; scale?: number | null; delta?: number | null }
  | { op: 'remove_room'; room: string }
  | { op: 'rename_room'; room: string; new_name: string }
  | { op: 'set_height'; meters: number }
  | { op: 'add_furniture'; item: FurnitureKind; room?: string | null; count?: number | null; color?: string | null; near?: Near | null; width?: number | null; depth?: number | null }
  | { op: 'remove_furniture'; item: FurnitureKind | 'all'; room?: string | null; count?: number | null }
  | { op: 'move_furniture'; item: FurnitureKind; room?: string | null; to_room?: string | null; near?: Near | null }
  | { op: 'color_furniture'; item: FurnitureKind | 'all'; room?: string | null; color: string }
  | { op: 'furnish_room'; room: string }
  | { op: 'set_outside'; view: OutsideView }
  | { op: 'set_floor'; material: string; room?: string | null }
  | { op: 'set_wall_paint'; color: string }

export const FURNITURE_KINDS = FURNITURE.map((f) => f.kind)
export const NEARS: Near[] = ['window', 'corner', 'center', 'wall', 'door']
export const FLOOR_IDS = FLOORS.map((f) => f.id)
export { OUTSIDE_VIEWS }

/** What a full room gets from "furnish the bedroom", in placing order (big pieces first). */
const ROOM_KIT: Partial<Record<RoomKind, (FurnitureKind | 'singleBed')[]>> = {
  living: ['tvUnit', 'sofa', 'rug', 'coffeeTable', 'armchair', 'floorLamp', 'plant', 'artwork'],
  dining: ['diningTable', 'chair', 'chair', 'chair', 'chair', 'sideboard', 'artwork'],
  kitchen: ['counter', 'fridge', 'diningTable', 'chair', 'chair'],
  bedroom: ['bed', 'nightstand', 'nightstand', 'wardrobe', 'dresser', 'lamp', 'artwork'],
  kids: ['singleBed', 'desk', 'officeChair', 'wardrobe', 'rug', 'bookcase'],
  mamad: ['singleBed', 'desk', 'officeChair', 'shelf'],
  office: ['desk', 'officeChair', 'bookcase', 'armchair', 'floorLamp', 'plant'],
  bath: ['bathtub', 'vanity', 'toilet'],
  balcony: ['sunLounger', 'sunLounger', 'plant', 'plant', 'grill'],
  hall: ['bench', 'mirror', 'plant'],
  utility: ['washer', 'shelf'],
  other: ['sofa', 'rug', 'floorLamp', 'plant'],
}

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
  /** Rooms whose floor the assistant set: their override in the project's Finishes tab is cleared so the new floor shows. */
  floorsSet: string[]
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

  const floorsSet: string[] = []
  const roomsOf = (k: RoomKind) => d.rooms.filter((r) => kindOf({ name: r.name, w: 0, d: 0 }) === k)
  const bigFirst = (rs: RoomRect[]) => [...rs].sort((a, b) => areaOf(b) - areaOf(a))
  const areaOf = (r: RoomRect) => {
    const b = roomBox(d, r)
    return (b.x1 - b.x0) * (b.z1 - b.z0)
  }
  /** The room asked for, or the rooms a piece usually goes to, best first. */
  let lastRoom: string | undefined
  const roomsFor = (asked: string | null | undefined, prefer: RoomKind[]): RoomRect[] | string => {
    if (!d.rooms.length) return 'There are no rooms marked on this plan yet. Mark them with the Room tool on the Plan page, or ask me for a new plan.'
    if (asked === SAME_ROOM) {
      // The first piece of the set didn't fit, and that was already said.
      const r = d.rooms.find((x) => x.id === lastRoom)
      return r ? [r] : ''
    }
    if (asked) {
      const r = findRoom(d.rooms, asked)
      return r ? [r] : `No room called "${asked}". Rooms: ${d.rooms.map((x) => x.name).join(', ')}.`
    }
    const out: RoomRect[] = []
    // Only rooms where the piece makes sense; a sofa never ends up in the bathroom unless asked.
    for (const k of [...prefer, 'other' as RoomKind]) out.push(...bigFirst(roomsOf(k)).filter((r) => !out.includes(r)))
    if (!out.length) return `There is no ${prefer.slice(0, 2).join(' or ')} room in this plan. Say which room it should go in.`
    return out
  }
  const resolveColor = (c: string | null | undefined) => {
    if (!c) return undefined
    if (/^#[0-9a-f]{6}$/i.test(c)) return c.toLowerCase()
    return findColor(c.toLowerCase())?.e[1]
  }
  const matching = (item: FurnitureKind | 'all', room: string | null | undefined) => {
    const r = room ? findRoom(d.rooms, room) : undefined
    if (room && !r) return { why: `No room called "${room}".` }
    const list = (d.furniture ?? []).filter((f) => (item === 'all' || f.kind === item || (item === 'sofa' && f.kind === 'sectional')) && (!r || inRoom(d, f, r)))
    return { list, r }
  }
  const nameIn = (f: Furniture) => {
    const r = d.rooms.find((x) => inRoom(d, f, x))
    return r ? ` in ${r.name}` : ''
  }

  /** Room edits are collected and the plan regenerated once; furniture and finishes need the new rooms first. */
  const flush = () => {
    if (!regen || !program) return
    regen = false
    const old = d
    if (!program.rooms.length) {
      d = { ...emptyDrawing(), image: d.image }
      done.push('No rooms left, so the plan is empty.')
      return
    }
    d = { ...generateDrawing(program), image: d.image, outside: old.outside, wallPaint: old.wallPaint }
    // Keep floors picked for rooms that are still there, and put the pieces the assistant added back in their rooms.
    d.rooms = d.rooms.map((r) => {
      const before = old.rooms.find((x) => x.id === r.id)
      return before ? { ...r, floor: before.floor } : r
    })
    const lost: string[] = []
    for (const f of (old.furniture ?? []).filter((x) => x.added)) {
      const same = d.rooms.find((x) => x.id === f.room)
      const kind = same ? kindOf({ name: same.name, w: 0, d: 0 }) : undefined
      // Its own room first, then another room of the same kind.
      const rooms = [same, ...(kind ? roomsOf(kind) : [])].filter((r): r is RoomRect => !!r)
      let item: Furniture | undefined
      for (const r of rooms) if ((item = place(d, r, { kind: f.kind, color: f.color, size: f.size }).item)) break
      if (item) d = { ...d, furniture: [...(d.furniture ?? []), item] }
      else lost.push(specOf(f.kind)?.name ?? f.kind)
    }
    if (lost.length) failed.push(`After the change there was no space left for: ${lost.join(', ')}. Undo brings them back.`)
    if (handEdited) done.push('Note: your manual edits to the drawing were replaced. Undo brings them back.')
  }

  for (const o of ops) {
    if (!['create_plan', 'add_room', 'resize_room', 'remove_room', 'rename_room', 'set_height'].includes(o.op)) flush()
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
      case 'add_furniture': {
        const spec = specOf(o.item)
        if (!spec) {
          failed.push(`I don't have "${o.item}" in my furniture list yet.`)
          break
        }
        const rooms = roomsFor(o.room, spec.rooms)
        if (typeof rooms === 'string') {
          if (rooms) failed.push(rooms)
          break
        }
        const n = Math.max(1, Math.min(12, Math.round(o.count ?? 1)))
        const color = resolveColor(o.color)
        if (o.color && !color) failed.push(`I don't know the colour "${o.color}", so I kept the usual one. Colours I know: ${COLORS.map((c) => c[0][0]).join(', ')}.`)
        const size: [number, number] | undefined = o.width || o.depth ? [o.width ?? spec.size[0], o.depth ?? spec.size[1]] : undefined
        let placed = 0
        let where: RoomRect | undefined
        let why = ''
        for (let i = 0; i < n; i++) {
          let ok = false
          for (const r of where ? [where] : rooms) {
            const p = place(d, r, { kind: o.item, color, near: o.near ?? undefined, size })
            if (p.item) {
              d = { ...d, furniture: [...(d.furniture ?? []), p.item] }
              if (p.note && !failed.includes(p.note)) failed.push(p.note)
              where = r
              lastRoom = r.id
              placed++
              ok = true
              break
            }
            why ||= p.why ?? ''
            if (o.room) break
          }
          if (!ok) break
        }
        const what = placed > 1 ? `${placed} ${color ? `${colorName(color)} ` : ''}${spec.name}s` : a(`${color ? `${colorName(color)} ` : ''}${spec.name}`)
        const near = o.near ? ` ${o.near === 'center' ? 'in the middle' : o.near === 'corner' ? 'in a corner' : `by the ${o.near}`}` : ''
        if (placed) done.push(`Added ${what} to ${where!.name}${near}.`)
        const tried = o.room && o.room !== SAME_ROOM ? '' : ` I tried ${rooms.map((r) => r.name).join(', ')}.`
        if (placed < n) failed.push(placed ? `Only ${placed} of ${n} fit. ${why}` : (rooms.length > 1 ? `No free spot for ${a(spec.name)} (${spec.size[0]} × ${spec.size[1]} m).${tried} Remove something or name a room.` : why) || `No free spot for ${a(spec.name)}.`)
        break
      }
      case 'remove_furniture': {
        const m = matching(o.item, o.room)
        if ('why' in m) {
          failed.push(m.why!)
          break
        }
        const list = o.count ? m.list.slice(-o.count) : m.list
        if (!list.length) {
          failed.push(`There is no ${o.item === 'all' ? 'furniture' : specOf(o.item).name}${m.r ? ` in ${m.r.name}` : ''} to remove.`)
          break
        }
        d = { ...d, furniture: (d.furniture ?? []).filter((f) => !list.includes(f)) }
        done.push(o.item === 'all' ? `Cleared the furniture${m.r ? ` from ${m.r.name}` : ''} (${list.length} pieces).` : `Removed ${list.length > 1 ? `${list.length} ${specOf(o.item).name}s` : `the ${specOf(o.item).name}${nameIn(list[0])}`}.`)
        break
      }
      case 'move_furniture': {
        const m = matching(o.item, o.to_room ? null : o.room)
        if ('why' in m) {
          failed.push(m.why!)
          break
        }
        const f = m.list.at(-1)
        if (!f) {
          failed.push(`There is no ${specOf(o.item).name} to move. Say "add a ${specOf(o.item).name}" to put one in.`)
          break
        }
        const from = d.rooms.find((x) => inRoom(d, f, x))
        const to = o.to_room ? findRoom(d.rooms, o.to_room) : from
        if (!to) {
          failed.push(o.to_room ? `No room called "${o.to_room}".` : `I couldn't tell which room the ${specOf(o.item).name} is in.`)
          break
        }
        const rest = (d.furniture ?? []).filter((x) => x !== f)
        const p = place({ ...d, furniture: rest }, to, { kind: f.kind, color: f.color, size: f.size, near: o.near ?? undefined }, rest)
        if (!p.item) {
          failed.push(p.why ?? `No free spot for the ${specOf(o.item).name}.`)
          break
        }
        d = { ...d, furniture: [...rest, p.item] }
        done.push(`Moved the ${specOf(o.item).name}${to !== from ? ` to ${to.name}` : ''}${o.near ? ` ${o.near === 'center' ? 'to the middle' : o.near === 'corner' ? 'into a corner' : `by the ${o.near}`}` : ''}.`)
        break
      }
      case 'color_furniture': {
        const color = resolveColor(o.color)
        if (!color) {
          failed.push(`I don't know the colour "${o.color}". Colours I know: ${COLORS.map((c) => c[0][0]).join(', ')}.`)
          break
        }
        const m = matching(o.item, o.room)
        if ('why' in m) {
          failed.push(m.why!)
          break
        }
        if (!m.list.length) {
          failed.push(`There is no ${o.item === 'all' ? 'furniture' : specOf(o.item).name}${m.r ? ` in ${m.r.name}` : ''} to colour.`)
          break
        }
        d = { ...d, furniture: (d.furniture ?? []).map((f) => (m.list.includes(f) ? { ...f, color } : f)) }
        done.push(`Made ${o.item === 'all' ? 'the furniture' : `the ${specOf(o.item).name}${m.list.length > 1 ? 's' : ''}`}${m.r ? ` in ${m.r.name}` : ''} ${colorName(color)}.`)
        break
      }
      case 'furnish_room': {
        const all = /^(all|everything|every room|whole apartment|apartment|כל הדירה|הדירה|כל החדרים)$/i.test(o.room.trim())
        const list = all ? d.rooms : [findRoom(d.rooms, o.room)].filter((r): r is RoomRect => !!r)
        if (!list.length) {
          failed.push(d.rooms.length ? `No room called "${o.room}". Rooms: ${d.rooms.map((x) => x.name).join(', ')}.` : 'There are no rooms marked on this plan yet.')
          break
        }
        for (const r of list) {
        const k = kindOf({ name: r.name, w: 0, d: 0 })
        const kit = ROOM_KIT[k] ?? ROOM_KIT.other!
        const before = (d.furniture ?? []).filter((f) => inRoom(d, f, r))
        let furn = (d.furniture ?? []).filter((f) => !before.includes(f))
        const got: string[] = []
        for (const k of kit) {
          const kind = k === 'singleBed' ? 'bed' : k
          const p = place({ ...d, furniture: furn }, r, { kind, size: k === 'singleBed' ? [0.95, 2.0] : undefined }, furn)
          if (p.item) {
            furn = [...furn, p.item]
            got.push(k === 'singleBed' ? 'single bed' : specOf(kind).name)
          }
        }
        d = { ...d, furniture: furn }
        const counted = [...new Set(got)].map((g) => {
          const c = got.filter((x) => x === g).length
          return c > 1 ? `${c} ${g}s` : g
        })
        done.push(got.length ? `Furnished ${r.name}: ${counted.join(', ')}.` : `${r.name} is too small to furnish.`)
        }
        break
      }
      case 'set_outside': {
        if (!OUTSIDE_VIEWS.includes(o.view)) {
          failed.push(`I can't show "${o.view}" outside yet. Views I have: ${OUTSIDE_VIEWS.map(viewName).join(', ')}.`)
          break
        }
        d = { ...d, outside: o.view === 'city' ? undefined : o.view }
        done.push(`The windows now look out on ${viewName(o.view)}.`)
        break
      }
      case 'set_floor': {
        const fl = FLOORS.find((f) => f.id === o.material)
        if (!fl) {
          failed.push(`I don't have the floor "${o.material}". Floors I have: ${FLOORS.map((f) => f.name).join(', ')}.`)
          break
        }
        let targets: RoomRect[]
        if (o.room) {
          // "the bedrooms": every room of that kind.
          const k = kindOf({ name: norm(o.room), w: 0, d: 0 })
          const plural = /s$|(?:^|\s)חדרי|ים$|ות$/.test(norm(o.room)) && k !== 'other'
          const r = plural ? undefined : findRoom(d.rooms, o.room)
          targets = plural ? [...roomsOf(k), ...(k === 'bedroom' ? roomsOf('kids') : [])] : r ? [r] : []
          if (!targets.length) {
            failed.push(`No room called "${o.room}". Rooms: ${d.rooms.map((x) => x.name).join(', ')}.`)
            break
          }
        } else targets = d.rooms.filter((r) => !r.outdoor && !['bath', 'utility'].includes(kindOf({ name: r.name, w: 0, d: 0 })))
        if (!targets.length) {
          failed.push('There are no rooms marked on this plan yet.')
          break
        }
        d = { ...d, rooms: d.rooms.map((r) => (targets.includes(r) ? { ...r, floor: fl.id } : r)) }
        floorsSet.push(...targets.map((r) => r.id))
        done.push(`${o.room ? targets.map((r) => r.name).join(', ') : 'The rooms (not the bathrooms or balcony)'} now ${targets.length === 1 ? 'has' : 'have'} ${fl.name} floors.`)
        break
      }
      case 'set_wall_paint': {
        const color = resolveColor(o.color)
        if (!color) {
          failed.push(`I don't know the colour "${o.color}". Colours I know: ${COLORS.map((c) => c[0][0]).join(', ')}.`)
          break
        }
        d = { ...d, wallPaint: color }
        done.push(`Painted the walls ${colorName(color)}. Paint shows from the Finish stage on.`)
        break
      }
    }
  }

  flush()
  return { drawing: d, done, failed, floorsSet }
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
    furniture: (d.furniture ?? []).map((f) => ({ item: f.kind, room: d.rooms.find((r) => inRoom(d, f, r))?.name ?? null, ...(f.color ? { color: f.color } : {}) })),
    outside: d.outside ?? 'city',
    wall_paint: d.wallPaint ?? null,
    floors: d.rooms.map((r) => ({ room: r.name, material: r.floor })),
  }
}
