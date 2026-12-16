// Built-in command reader. It covers the common asks without any server or key:
// "4-room apartment with a balcony", "add a study 3 by 3", "make the living room 6 by 5",
// "make the kitchen smaller", "delete the balcony", "rename the safe room to study", "ceiling height 3".
// Hebrew commands still work through local.he.ts. Anything it can't read gets a short help reply;
// with the server connected, Claude takes those.
import type { Op } from './ops'
import { CAPABILITIES, readDecor, viewIn } from './decor'
import { readCommandHe } from './local.he'

const WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8 }
const NUM = `(\\d+(?:\\.\\d+)?)`
const M = `(?:m|meters?|metres?)`
const DIM = new RegExp(`${NUM}\\s*${M}?\\s*(?:by|x|×|\\*)\\s*${NUM}`, 'i')
const AREA = new RegExp(`${NUM}\\s*(?:m2|m²|sq\\.?\\s*m|square\\s+met(?:er|re)s?)`, 'i')
const BY = new RegExp(`\\bby\\s*${NUM}\\s*${M}?`, 'i')

function digits(s: string) {
  return s
    .replace(/(\d)\s*and a half/gi, '$1.5')
    .replace(new RegExp(`\\b(${Object.keys(WORDS).join('|')})\\b`, 'gi'), (w) => String(WORDS[w.toLowerCase()]))
}

function dims(s: string): { width?: number; depth?: number } {
  const m = s.match(DIM)
  if (m) return { width: +m[1], depth: +m[2] }
  const a = s.match(AREA)
  if (a) {
    const w = Math.round(Math.sqrt(+a[1] * 1.2) * 10) / 10
    return { width: w, depth: Math.round((+a[1] / w) * 10) / 10 }
  }
  return {}
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** The room's name, once the verb, sizes and filler words are taken out. */
function nameOf(s: string) {
  return cap(
    s
      .replace(DIM, '')
      .replace(AREA, '')
      .replace(BY, '')
      .replace(/\b(a|an|the|another|new|of|sized?|size|please|also|too|more|to|with|area|at)\b/gi, '')
      .replace(/[.,!?]+$/, '')
      .replace(/\s+/g, ' ')
      .trim(),
  )
}

const VERB = {
  create: /^(?:create|make|build|draw|design|generate|give me|i want|i need|start)?\s*(?:me\s+)?(?:a\s+|an\s+)?(?:new\s+)?(?:plan\s+(?:for|of)\s+)?(?:a\s+|an\s+)?(\d+(?:\.5)?)[\s-]*(room|bedroom|bed)s?\b\s*(?:apartment|flat|house|home|unit|plan|penthouse|duplex)?(.*)$/i,
  add: /^(?:add|include|i need|i want|we need|put in)\s+(?:also\s+)?(.+)$/i,
  remove: /^(?:delete|remove|drop|take out|get rid of|no|without)\s+(.+)$/i,
  grow: /^(?:enlarge|grow|expand|widen|extend|make bigger)\s+(.+)$/i,
  shrink: /^(?:shrink|reduce|narrow|make smaller)\s+(.+)$/i,
  resize: /^(?:make|set|resize|change)\s+(?:the\s+)?(?:size\s+of\s+(?:the\s+)?)?(.+?)\s+(?:to\s+|be\s+)?(\d.*)$/i,
  rename: /^(?:rename|call)\s+(.+?)\s+(?:to|as)\s+(.+)$/i,
  height: /(?:ceiling|height)[^\d]*(\d+(?:\.\d+)?)/i,
}

export interface LocalResult {
  ops: Op[]
  /** Set when nothing could be read. */
  help?: string
}

export const HELP =
  'Try for example: "add a sofa and a rug to the living room", "furnish the bedroom", "change the view to a beach", "oak floors in the bedrooms", "add a study 3 by 3", "make the kitchen smaller". Type "help" for everything I can do.'

export function readCommand(text: string): LocalResult {
  if (/[֐-׿]/.test(text)) return readCommandHe(text)
  const ops: Op[] = []
  const whole = readDecor(text)
  if (whole && 'help' in whole) return { ops, help: CAPABILITIES }
  // "make the living room bigger by 1 m" reads as "enlarge the living room by 1 m".
  const t = digits(text.replace(/\s+/g, ' ').trim())
    .replace(/\bmake\s+(.+?)\s+(?:bigger|larger|wider)\b/gi, 'enlarge $1')
    .replace(/\bmake\s+(.+?)\s+(?:smaller|narrower)\b/gi, 'shrink $1')
  const parts = t
    .split(/\.(?=\s|$)|[;\n!?]+|,\s*(?:and\s+)?(?=(?:add|enlarge|shrink|delete|remove|rename|make|set|put|place|move|paint|change|furnish|clear)\b)|\s+(?:and then|then|and also)\s+|\s+and\s+(?=(?:add|enlarge|shrink|delete|remove|rename|make|set|grow|expand|put|place|move|paint|change|furnish|clear)\b)/i)
    .map((s) => s.trim())
    .filter(Boolean)

  for (const p of parts) {
    let m: RegExpMatchArray | null
    if ((m = p.match(VERB.create))) {
      // An "N-bedroom" home has N + 1 rooms in the room count the generator uses (living room included).
      const n = +m[1] + (/bed/i.test(m[2]) ? 1 : 0)
      // "… by the beach": the view outside, set once the plan exists.
      const view = viewIn(m[3] ?? '')
      const rest = view ? view.rest : m[3] ?? ''
      if (view) ops.push(view.view)
      const balcony = /\b(?:no|without)\s+(?:a\s+)?balcony/i.test(rest) ? false : /balcony/i.test(rest) ? true : undefined
      ops.push({ op: 'create_plan', rooms_count: Math.floor(n), balcony })
      // "4.5 rooms": the half is a small study, as in Israeli listings.
      if (n % 1 && !/study|office/i.test(rest)) ops.push({ op: 'add_room', name: 'Study', width: 2.4, depth: 2.6 })
      const extras = rest.replace(/(?:(?:no|without)\s+(?:a\s+)?)?balcony/gi, '').match(/\bwith\s+(.+)/i)
      if (extras) {
        for (const e of extras[1].split(/\s+and\s+|,/i).map((x) => x.trim()).filter(Boolean)) {
          const name = nameOf(e)
          if (name.length > 1) ops.push({ op: 'add_room', name, ...dims(e) })
        }
      }
      continue
    }
    // Furniture, the view outside and finishes next: "add a sofa" is a sofa, not a room called Sofa.
    const decor = readDecor(p)
    if (decor && 'ops' in decor) {
      ops.push(...decor.ops)
      continue
    }
    if ((m = p.match(VERB.height))) {
      ops.push({ op: 'set_height', meters: +m[1] })
      continue
    }
    if ((m = p.match(VERB.rename)) && !DIM.test(p)) {
      ops.push({ op: 'rename_room', room: m[1], new_name: nameOf(m[2]) })
      continue
    }
    if ((m = p.match(VERB.remove))) {
      ops.push({ op: 'remove_room', room: nameOf(m[1]) })
      continue
    }
    if ((m = p.match(VERB.grow)) || (m = p.match(VERB.shrink))) {
      const grow = VERB.grow.test(p)
      const d = dims(m[1])
      const target = m[1].split(/\s+(?:to|by)\s+(?=\d)/i)[0]
      const by = m[1].match(BY)
      if (d.width) ops.push({ op: 'resize_room', room: nameOf(target), ...d })
      else if (by) ops.push({ op: 'resize_room', room: nameOf(target), delta: (grow ? 1 : -1) * +by[1] })
      else ops.push({ op: 'resize_room', room: nameOf(target), scale: grow ? 1.25 : 0.8 })
      continue
    }
    if ((m = p.match(VERB.resize))) {
      const d = dims(m[2])
      if (d.width) {
        ops.push({ op: 'resize_room', room: nameOf(m[1]), ...d })
        continue
      }
    }
    if ((m = p.match(VERB.add))) {
      const name = nameOf(m[1])
      if (name.length > 1) {
        ops.push({ op: 'add_room', name, ...dims(m[1]) })
        continue
      }
    }
  }
  return ops.length ? { ops } : { ops, help: `I didn’t understand that. ${HELP}` }
}
