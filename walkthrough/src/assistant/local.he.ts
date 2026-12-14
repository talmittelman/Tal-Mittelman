// Built-in Hebrew command reader. It covers the common asks without any server or key:
// "דירת 4 חדרים עם מרפסת", "הוסף חדר עבודה 3 על 3", "הגדל את הסלון ל-6 על 5",
// "הקטן את המטבח", "מחק את המרפסת", "שנה את השם של ממ"ד לחדר עבודה", "גובה תקרה 3".
// Anything it can't read gets a short help reply; with the server connected, Claude takes those.
import type { Op } from './ops'
import { CAPABILITIES_HE, readDecor, viewIn } from './decor'

const WORDS: Record<string, number> = {
  אחד: 1, אחת: 1, שניים: 2, שתיים: 2, שני: 2, שתי: 2, שלוש: 3, שלושה: 3, ארבע: 4, ארבעה: 4,
  חמש: 5, חמישה: 5, שש: 6, שישה: 6, שבע: 7, שבעה: 7, שמונה: 8,
}

function digits(s: string) {
  return s
    .replace(/(\d)\s*וחצי/g, '$1.5')
    // Hebrew letters are not "word" characters for \b, so whole words are found by spaces.
    .replace(new RegExp(`(?<=^|\\s)(${Object.keys(WORDS).join('|')})(\\s+וחצי)?(?=\\s|$)`, 'g'), (_, w: string, half?: string) => String(WORDS[w] + (half ? 0.5 : 0)))
}

const DIM = /(\d+(?:\.\d+)?)\s*(?:מ'|מטר|מ)?\s*(?:על|x|X|×|\*|כפול)\s*(\d+(?:\.\d+)?)/
const AREA = /(\d+(?:\.\d+)?)\s*(?:מ"ר|מ״ר|מטר מרובע|מ"ר)/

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

/** The room's name, once the verb, sizes and filler words are taken out. */
function nameOf(s: string) {
  return s
    .replace(DIM, '')
    .replace(AREA, '')
    .replace(/(?<=^|\s)(בגודל|של|במידות|מידות|לגודל|בשטח|גודל|עוד|חדש|חדשה|בבקשה|גם|מטר|מ')(?=\s|$)/g, '')
    .replace(/\s(ל|ל-|ב|ב-)\s*$/, '')
    .replace(/[.,!?]+$/, '')
    .replace(/\s+/g, ' ')
    .trim()
}

const VERB = {
  create: /^(?:תיצור|צור|צרי|ליצור|תבנה|בנה|בני|תכנן|תכנני|תעשה|תן|תני|אני רוצה|רוצה|ת[צ]?ייר|שרטט|תשרטט)?\s*(?:לי\s+)?(?:תוכנית\s+(?:של|ל)?\s*)?(?:דירה|דירת|בית|יחידה|פנטהאוז|דופלקס)?\s*(?:של|עם|בת|ב)?\s*(\d+(?:\.5)?)\s*חדרים(.*)$/,
  add: /^(?:הוסף|הוסיפי|תוסיף|תוסיפי|להוסיף|הוספת|הוסיפו|צריך|אני צריך|אני רוצה|רוצה)\s+(?:גם\s+)?(?:עוד\s+)?(.+)$/,
  remove: /^(?:מחק|מחקי|תמחק|תמחקי|הסר|הסירי|תסיר|תסירי|להסיר|הורד|תוריד|להוריד|בלי|ללא)\s+(?:את\s+)?(.+)$/,
  grow: /^(?:הגדל|הגדילי|תגדיל|תגדילי|להגדיל|הרחב|תרחיב|הרחיבי)\s+(?:את\s+)?(.+)$/,
  shrink: /^(?:הקטן|הקטיני|תקטין|תקטיני|להקטין|צמצם|תצמצם)\s+(?:את\s+)?(.+)$/,
  resize: /^(?:שנה|שני|תשנה|תשני|קבע|תקבע|עדכן)\s+(?:את\s+)?(?:הגודל|גודל|המידות|מידות)\s+(?:של\s+)?(.+)$/,
  sized: /^(.+?)\s+(?:יהיה|תהיה|צריך להיות|צריכה להיות|ב-?גודל|בגודל)\s+(.+)$/,
  rename: /^(?:שנה|שני|תשנה|תשני|קרא|תקרא)\s+(?:את\s+)?(?:השם\s+של\s+|שם\s+)?(.+?)\s+(?:ל-?|לשם\s+)(.+)$/,
  height: /(?:גובה|תקרה|תקרות)[^\d]*(\d+(?:\.\d+)?)/,
}

export interface LocalResult {
  ops: Op[]
  /** Set when nothing could be read. */
  help?: string
}

export const HELP_HE =
  'אפשר לכתוב למשל: "הוסף ספה ושטיח לסלון", "רהט את חדר השינה", "שנה את הנוף לחוף ים", "פרקט בחדרי השינה", "הוסף חדר עבודה 3 על 3", "הקטן את המטבח". כתבו "עזרה" לרשימה המלאה.'

export function readCommandHe(text: string): LocalResult {
  const ops: Op[] = []
  const whole = readDecor(text)
  if (whole && 'help' in whole) return { ops, help: CAPABILITIES_HE }
  const t = digits(text.replace(/[״]/g, '"').replace(/\s+/g, ' ').trim())
  // Several asks in one message: split on sentence marks and "ואז / וגם".
  // "הגדל את הסלון ותוסיף חדר כביסה": a ו glued to a second verb starts a second ask too.
  const parts = t
    .split(/\.(?=\s|$)|[;\n!?]+|,\s*(?=(?:ו?הוס|ו?הגד|ו?הקט|ו?מחק|ו?שנה|ו?בלי|ו?תשים|ו?שים|ו?הזז|ו?תזיז|ו?רהט|ו?תרהט|ו?צבע|ו?תצבע))|\s+(?:ואז|וגם|ואחר כך)\s+|\s+(?=ו(?:תוסיף|הוסף|תגדיל|הגדל|תקטין|הקטן|תמחק|מחק|הסר|תסיר|תוריד|הורד|תשנה|שנה|תקרא|קרא|תרחיב|הרחב|תשים|שים|תזיז|הזז|תעביר|העבר|תרהט|רהט|תצבע|צבע|תרוקן|רוקן)\s)/)
    .map((s) => s.trim().replace(/^ו(?=(?:תוסיף|הוסף|תגדיל|הגדל|תקטין|הקטן|תמחק|מחק|הסר|תסיר|תוריד|הורד|תשנה|שנה|תקרא|קרא|תרחיב|הרחב|תשים|שים|תזיז|הזז|תעביר|העבר|תרהט|רהט|תצבע|צבע|תרוקן|רוקן)\s)/, ''))
    .filter(Boolean)

  for (const raw of parts) {
    const p = raw.replace(/^ו(?=[הומתשלב])/, '')
    let m: RegExpMatchArray | null

    if ((m = p.match(VERB.create))) {
      const n = +m[1]
      const view = viewIn(m[2] ?? '')
      const rest = view ? view.rest : m[2] ?? ''
      if (view) ops.push(view.view)
      const balcony = /בלי מרפסת|ללא מרפסת/.test(rest) ? false : /מרפסת/.test(rest) ? true : undefined
      ops.push({ op: 'create_plan', rooms_count: Math.floor(n), balcony })
      // "4.5 rooms": the half is a small study, as in Israeli listings.
      if (n % 1 && !/עבודה|משרד/.test(rest)) ops.push({ op: 'add_room', name: 'חדר עבודה', width: 2.4, depth: 2.6 })
      // Extras after "עם": "עם חדר עבודה ומחסן".
      const extras = rest.replace(/(בלי|ללא) מרפסת|מרפסת/g, '').match(/עם\s+(.+)/)
      if (extras) {
        for (const e of extras[1].split(/\s+ו(?=\S)|,/).map((x) => x.trim()).filter(Boolean)) {
          const name = nameOf(e)
          if (name.length > 1) ops.push({ op: 'add_room', name, ...dims(e) })
        }
      }
      continue
    }
    // Furniture, the view and finishes next: "הוסף ספה" is a sofa, not a room called ספה.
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
      ops.push({ op: 'rename_room', room: m[1], new_name: m[2] })
      continue
    }
    if ((m = p.match(VERB.remove))) {
      ops.push({ op: 'remove_room', room: nameOf(m[1]) })
      continue
    }
    if ((m = p.match(VERB.grow)) || (m = p.match(VERB.shrink))) {
      const grow = VERB.grow.test(p)
      const d = dims(m[1])
      const target = m[1].split(/\s+(?:ל-?|ב-?)(?=\s*\d)|\s+ל(?=\d)/)[0]
      const by = m[1].match(/ב-?\s*(\d+(?:\.\d+)?)\s*(?:מ'|מטר)/)
      if (d.width) ops.push({ op: 'resize_room', room: nameOf(target), ...d })
      // "הגדל את הסלון ב-1 מטר": that much wider (or narrower).
      else if (by) ops.push({ op: 'resize_room', room: nameOf(target), delta: (grow ? 1 : -1) * +by[1] })
      else ops.push({ op: 'resize_room', room: nameOf(target), scale: grow ? 1.25 : 0.8 })
      continue
    }
    if ((m = p.match(VERB.resize)) || (m = p.match(VERB.sized))) {
      const d = dims(m[2] ?? m[1])
      const target = (m[2] ? m[1] : m[1].split(/\s+(?:ל-?)(?=\s*\d)/)[0]) ?? ''
      if (d.width) {
        ops.push({ op: 'resize_room', room: nameOf(target), ...d })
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
  return ops.length ? { ops } : { ops, help: `לא הבנתי את הבקשה. ${HELP_HE}` }
}
