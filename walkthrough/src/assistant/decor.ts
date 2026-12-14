// Reads the furniture, view and finish asks, in English and Hebrew, before the room commands get
// a turn: "add a red armchair by the window in the living room", "put a piano in the living room",
// "furnish the bedroom", "remove the rug", "make the sofa green", "move the desk to the kids room",
// "change the view to a beach", "oak floors in the bedrooms", "paint the walls sage".
// Returns null when the sentence is not about any of these, so the room reader can try it.
import type { FurnitureKind } from '../data/plan'
import { findColor, findFloor, findFurniture, findSet, findView, specOf } from './catalog'
import type { Op } from './ops'
import type { Near } from './place'

/** Room placeholder for the later pieces of a set: "wherever the first piece went". */
export const SAME_ROOM = '@same'

const HE = /[֐-׿]/

const NEAR_EN: [RegExp, Near][] = [
  [/\b(?:by|next to|near|beside|under|in front of|facing|at|close to)\s+(?:the\s+|a\s+)?(?:big\s+)?windows?\b/i, 'window'],
  [/\b(?:by|next to|near|beside|close to)\s+the\s+(?:front\s+|entrance\s+)?door\b/i, 'door'],
  [/\b(?:in|into|to)\s+(?:the\s+|a\s+)?corner\b|\bcorner\b/i, 'corner'],
  [/\b(?:in|to|into)\s+the\s+(?:middle|center|centre)\b(?:\s+of)?/i, 'center'],
  [/\b(?:against|along|on|by)\s+(?:the\s+|a\s+)?wall\b/i, 'wall'],
]
const NEAR_HE: [RegExp, Near][] = [
  [/(?:ליד|מול|על יד|קרוב ל|צמוד ל|מתחת ל)-?\s*(?:ה)?חלו(?:ן|נות)/, 'window'],
  [/(?:ליד|על יד|קרוב ל)-?\s*(?:ה)?(?:דלת|כניסה)/, 'door'],
  [/(?:^|\s)(?:ב|ל)פינה(?=\s|$)/, 'corner'],
  [/(?:^|\s)(?:ב|ל)(?:אמצע|מרכז)(?=\s|$)/, 'center'],
  [/(?:ליד|צמוד ל|על|לאורך)-?\s*(?:ה)?קיר(?=\s|$)/, 'wall'],
]

const DIM = /(\d+(?:\.\d+)?)\s*(?:m|meters?|metres?|מ'|מטר)?\s*(?:by|x|×|\*|על)\s*(\d+(?:\.\d+)?)/i

function near(t: string): { near?: Near; rest: string } {
  for (const [re, n] of HE.test(t) ? NEAR_HE : NEAR_EN) {
    if (re.test(t)) return { near: n, rest: t.replace(re, ' ').replace(/\s+/g, ' ').trim() }
  }
  return { rest: t }
}

/** "in the living room", "to the kids room", "בסלון", "לחדר השינה". */
function roomPhrase(t: string): string | undefined {
  if (HE.test(t)) {
    const words = t.split(/\s+/)
    // The room starts at the first word glued to ב / ל (or "של"), e.g. "בחדר השינה".
    const i = words.findIndex(
      (w) => /^(?:ב|ל|ל-|ב-)[א-ת]/.test(w) && !/^(?:בבקשה|לי|לו|לה|לנו|ליד|לאורך|בצבע)$/.test(w) && !/^ל(?:הוסיף|הזיז|העביר|צבוע|שים|רהט|הוריד|הסיר|מחוק|החליף|שנות)/.test(w) && !findColor(w),
    )
    if (i < 0) return undefined
    const r = words.slice(i).join(' ').replace(/^(?:ב|ל)-?/, '').trim()
    return r.length > 1 ? r : undefined
  }
  const all = [...t.matchAll(/\b(?:in|into|to|inside|for|on|of|from)\s+(?:the\s+|my\s+|our\s+)?([a-z][a-z0-9 '-]*?)\s*(?=$|[.!?,]|\s+(?:and|with|plus|please)\b)/gi)]
  const m = all.at(-1)
  if (!m) return undefined
  const r = m[1].replace(/\b(?:please|too|also|as well|room please)\b/gi, '').trim()
  return r.length > 1 && !/^(?:it|them|there|here|a|an|one)$/i.test(r) ? r : undefined
}

/** The room unless it names another piece of furniture ("a lamp on the nightstand" puts it there anyway). */
function roomOf(t: string) {
  const r = roomPhrase(t)
  if (!r || findFurniture(r) || /^(?:wall|floor|window|door|קיר|רצפה|חלון|דלת)/i.test(r)) return undefined
  return r
}

function count(t: string): number | undefined {
  const m = t.match(/(?:^|\s)(\d{1,2})(?=\s|$)/)
  return m ? +m[1] : undefined
}

const V = {
  help: /^(?:help|\?|what can you do\??|what do you know\??|what can i (?:ask|say)\??|commands|options|עזרה|מה אתה יודע(?: לעשות)?\??|מה את יודעת(?: לעשות)?\??|מה אפשר(?: לבקש| לעשות)?\??|מה אפשר לכתוב\??)$/i,
  view: /\b(?:views?|outside|out of the windows?|through the windows?|scenery|landscape|overlook(?:s|ing)?|backdrop|surroundings|looking out|look out)\b|(?:^|\s)(?:ה)?נוף|בחוץ|מחוץ|מהחלון|מהחלונות|(?:^|\s)(?:ה)?סביבה|תפאורה/i,
  home: /\b(?:apartment|flat|house|home|building|place)\b.*\b(?:on|by|at|near|in|to|facing)\b|(?:הדירה|הבית|הבניין).*(?:על|ליד|ב|מול)/i,
  walls: /\bwalls?\b|(?:^|\s)(?:ה|את ה|ל)?קירות|(?:^|\s)(?:ה)?קיר(?=\s|$)/i,
  floor: /\bfloor(?:s|ing)?\b|\bparquet\b|\btiles?\b|ריצוף|(?:^|\s)(?:ה|ל|ב)?רצפ(?:ה|ות|ת)|פרקט|אריחים/i,
  remove: /^(?:remove|delete|take out|take away|get rid of|drop|lose|no more|without)\b|^(?:מחק|מחקי|תמחק|תמחקי|הסר|הסירי|תסיר|תסירי|הורד|תוריד|תורידי|הוציא|תוציא|תוציאי|בלי|ללא|להוריד|להסיר)(?=\s|$)/i,
  clear: /^(?:clear|empty)\s+(?:out\s+)?(?:the\s+)?(.+)$|^(?:remove|delete|take out)\s+(?:all\s+)?(?:the\s+)?furniture(?:\s+(?:from|in)\s+(?:the\s+)?(.+))?$|^(?:רוקן|תרוקן|רוקני|פנה|תפנה)\s+(?:את\s+)?(.+)$|^(?:מחק|תמחק|הסר|תסיר|הוצא|תוציא|תוריד|הורד)\s+(?:את\s+)?(?:כל\s+)?(?:ה)?רהיטים(?:\s+(?:מ|ב)(.+))?$/i,
  move: /^(?:move|shift|relocate|slide|push|turn)\b|^(?:put|place|set)\s+the\b|^(?:הזז|תזיז|הזיזי|העבר|תעביר|תעבירי|להזיז|להעביר)(?=\s|$)/i,
  furnish: /^(?:furnish|refurnish|decorate|stage|fill(?:\s+up)?|add furniture to|put furniture in|design the interior of)\s+(?:the\s+|my\s+)?(.+)$|^(?:רהט|תרהט|רהטי|תרהטי|לרהט|תרהיט|הוסף רהיטים ל|תוסיף רהיטים ל|תשים רהיטים ב|שים רהיטים ב|רהיטים ל)\s*-?\s*(?:את\s+)?(.+)$/i,
  color: /\b(?:make|paint|colou?r|change|turn|recolou?r|switch)\b|(?:^|\s)(?:צבע|תצבע|תצבעי|צבעי|לצבוע|שנה|תשנה|תשני|תהפוך|תעשה|בצבע|שיהיה|שתהיה|יהיה|תהיה)(?=\s|$)/i,
  add: /^(?:add|put|place|include|bring|get|give me|i want|i'd like|we want|we need|i need|there should be|insert)\b|^(?:הוסף|הוסיפי|תוסיף|תוסיפי|להוסיף|שים|תשים|תשימי|שימי|הכנס|תכניס|תכניסי|רוצה|אני רוצה|צריך|אני צריך|צריכה|תביא|תביאי|הבא)(?=\s|$)/i,
}

/** Room words that are also furniture words: "חדר ארונות" is a room, not wardrobes. */
const ROOMY = /(?:^|\s)(?:ה|ב|ל)?חדר\s+(?:ה)?$/

export type DecorResult = { ops: Op[] } | { help: true } | null

export function readDecor(raw: string): DecorResult {
  const t = raw.trim().replace(/[.!]+$/, '')
  if (V.help.test(t)) return { help: true }

  // ---- The view outside ----
  if (V.view.test(t) || V.home.test(t)) {
    const v = findView(t)
    if (v) return { ops: [{ op: 'set_outside', view: v.e.id }] }
  }

  // ---- Walls ----
  if (V.walls.test(t) && !findFurniture(t.replace(V.walls, ' '))) {
    const c = findColor(t)
    if (c) return { ops: [{ op: 'set_wall_paint', color: c.e[1] }] }
  }

  // ---- Floors ----
  if (V.floor.test(t) && !/(?:height|ceiling|גובה|תקרה)/i.test(t)) {
    const f = findFloor(t.replace(/\bfloor(?:s|ing)?\b/gi, ' '))
    if (f) {
      const room = roomPhrase(f.rest.replace(V.floor, ' '))
      const all = !room || /^(?:all|every|whole|the whole|apartment|flat|everywhere|the apartment|כל|הדירה|כל הדירה)/i.test(room)
      return { ops: [{ op: 'set_floor', material: f.e.id, room: all ? null : room }] }
    }
  }

  // ---- Furniture ----
  const cl = t.match(V.clear)
  if (cl) {
    const room = (cl[1] ?? cl[2] ?? cl[3] ?? cl[4])?.trim()
    if (!room || !findFurniture(room)) return { ops: [{ op: 'remove_furniture', item: 'all', room: room || null }] }
  }
  const fu = t.match(V.furnish)
  if (fu) {
    const room = (fu[1] ?? fu[2] ?? '').replace(/\b(?:with furniture|please)\b/gi, '').trim()
    return { ops: [{ op: 'furnish_room', room: room || 'all' }] }
  }

  // Several pieces in one ask: "a sofa, a rug and two lamps in the living room".
  const parts = chunks(t)
  if (!parts.some((p) => findSet(p) || findFurniture(p))) return null
  // Room and spot are said once, usually at the end, and go for every piece.
  const bare = stripFurniture(t)
  const { near: n, rest: spot } = near(bare)
  const shared = findColor(spot)?.rest ?? spot
  const ctx = { room: roomOf(shared) ?? null, near: n ?? null, whole: t }
  const ops = parts.flatMap((p) => one(p, ctx) ?? [])
  return ops.length ? { ops } : null
}

function chunks(t: string): string[] {
  const bits = t.split(/(\s*,\s*(?:and\s+)?|\s+and\s+|\s+plus\s+|\s+with\s+(?=(?:a|an|two|three|four|\d)\b)|\s+ו(?=[א-ת]))/i)
  const out: string[] = []
  let cur = bits[0]
  for (let i = 1; i < bits.length; i += 2) {
    const next = bits[i + 1] ?? ''
    if ((findSet(next) || findFurniture(next)) && (findSet(cur) || findFurniture(cur))) {
      out.push(cur)
      cur = next
    } else cur += bits[i] + next
  }
  out.push(cur)
  return out.map((x) => x.trim()).filter(Boolean)
}

function stripFurniture(t: string) {
  let s = t
  for (let g = 0; g < 8; g++) {
    const hit = findSet(s) ?? findFurniture(s)
    if (!hit) break
    s = hit.rest
  }
  return s
}

function one(t: string, ctx: { room: string | null; near: Near | null; whole: string }): Op[] | null {
  const he = HE.test(t)
  const set = findSet(t)
  const f = set ? undefined : findFurniture(t)
  if (!set && !f) return null
  const word = set?.word ?? f!.word
  // "חדר ארונות", "חדר משחקים": a room.
  if (he) {
    const at = t.indexOf(word)
    if (at > 0 && ROOMY.test(t.slice(0, at))) return null
  }
  const rest = near((set ?? f)!.rest).rest
  const room = ctx.room
  const n = ctx.near
  const col = findColor(rest)
  const kind = f?.e.kind as FurnitureKind | undefined
  const w = ctx.whole

  if (V.remove.test(w)) {
    if (set) return set.e.items.map((i) => ({ op: 'remove_furniture', item: i.kind, room }) as Op)
    // "the rug" is one rug; "the rugs" or "all the rugs" are all of them.
    const plural = /\b(?:all|every)\b|כל ה/i.test(t) || /s$/i.test(word) || (he && /(?:ים|ות)(?=\s|$)/.test(t.slice(t.indexOf(word.slice(0, 2)))))
    return [{ op: 'remove_furniture', item: kind!, room, count: count(rest) ?? (plural ? null : 1) }]
  }
  if (kind && V.move.test(w)) {
    // "move the sofa to the bedroom" moves it there; "move the sofa by the window" stays in its room.
    return [{ op: 'move_furniture', item: kind, to_room: room, near: n }]
  }
  if (kind && col && V.color.test(w) && !V.add.test(w)) {
    return [{ op: 'color_furniture', item: kind, room, color: col.e[1] }]
  }
  // Anything else that names furniture is an "add": "a piano in the living room", "2 armchairs".
  // A set stays together: the pieces after the first go to the room the first one landed in.
  if (set) return set.e.items.map((i, k) => ({ op: 'add_furniture', item: i.kind, room: room ?? (k ? SAME_ROOM : null), count: i.count ?? null, color: null, near: k ? null : n }) as Op)
  const dm = rest.match(DIM)
  const spec = specOf(kind!)
  // A size given for a piece is in meters; anything over 4 m is more likely a misread.
  const sized = dm && +dm[1] <= 4 && +dm[2] <= 4 ? { width: +dm[1], depth: +dm[2] } : {}
  return [{ op: 'add_furniture', item: spec.kind, room, count: count(rest.replace(DIM, ' ')) ?? null, color: col?.e[1] ?? null, near: n, ...sized }]
}

/** A view named inside a new-plan request: "4-room apartment by the beach", "דירת 4 חדרים מול הים". */
export function viewIn(text: string): { view: Op & { op: 'set_outside' }; rest: string } | undefined {
  const v = findView(text)
  if (!v) return undefined
  const at = text.indexOf(v.word)
  const before = text.slice(0, at)
  const m = before.match(/(?:\b(?:by|on|near|facing|overlooking|at|in|with)\s+(?:a\s+|an\s+|the\s+)?(?:\w+\s+)?|(?:^|\s)(?:ליד|מול|על|עם נוף|עם|נוף|ב)\s*(?:ל|ה)?)$/i)
  const glued = /[והלבשמכ]$/.test(before) // Hebrew: "מול הים", "בחוף"
  if (!m && !glued && !V.view.test(text)) return undefined
  const cut = m ? before.slice(0, before.length - m[0].length) : before
  return { view: { op: 'set_outside', view: v.e.id }, rest: (cut + ' ' + text.slice(at + v.word.length)).replace(/\b(?:views?)\b|נוף/gi, ' ').replace(/\s+/g, ' ').trim() }
}

export const CAPABILITIES = [
  'Here is what I can do without the online assistant:',
  '• Plan: "4-room apartment with a balcony", "add a study 3 by 3", "make the kitchen bigger", "delete the balcony", "rename the safe room to Study", "ceiling height 3".',
  '• Furniture: "add a sofa", "put a piano in the living room by the window", "add 2 red armchairs", "add a dining set", "furnish the bedroom", "furnish the whole apartment", "move the desk to the kids room", "make the sofa green", "remove the rug", "clear the balcony".',
  '• View outside: "change the view to a beach" (also sea, forest, mountains, desert, park, city at night, city).',
  '• Finishes: "oak floors in the bedroom", "grey tiles everywhere", "paint the walls sage".',
  'Every change can be undone. Furniture shows in the Furniture stage of the 3D walk.',
].join('\n')

export const CAPABILITIES_HE = [
  'מה אפשר לבקש בלי העוזר המקוון:',
  '• תוכנית: "דירת 4 חדרים עם מרפסת", "הוסף חדר עבודה 3 על 3", "הגדל את המטבח", "מחק את המרפסת", "גובה תקרה 3".',
  '• ריהוט: "הוסף ספה", "שים פסנתר בסלון ליד החלון", "הוסף 2 כורסאות אדומות", "הוסף שולחן עם כיסאות", "רהט את חדר השינה", "רהט את כל הדירה", "הזז את השולחן עבודה לחדר הילדים", "תצבע את הספה בירוק", "מחק את השטיח", "רוקן את המרפסת".',
  '• נוף מהחלון: "שנה את הנוף לחוף ים" (גם ים, יער, הרים, מדבר, פארק, עיר בלילה, עיר).',
  '• גימורים: "פרקט בחדר השינה", "ריצוף אפור בכל הדירה", "צבע את הקירות בירוק מרווה".',
  'כל שינוי אפשר לבטל. הריהוט מופיע בשלב "Furniture" בסיור התלת־ממדי.',
].join('\n')
