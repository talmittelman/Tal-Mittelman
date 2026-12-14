// What the assistant knows about: furniture it can place, colours, floor materials and the views
// outside the windows. Plain data, shared by the English and Hebrew readers and by the Claude path
// (the server's tool schema lists the same ids), so every route ends in the same checked change.
import type { FurnitureKind, OutsideView } from '../data/plan'
import type { RoomKind } from '../plan/program'

/** How a piece stands in a room: backed onto a wall, out in the open, or hung on a wall. */
export type Mount = 'wall' | 'free' | 'hung'

export interface FurnitureSpec {
  kind: FurnitureKind
  /** Name used in replies. */
  name: string
  /** Width (along the wall it backs onto) × depth, meters. GUESS: common retail sizes. */
  size: [number, number]
  height: number
  mount: Mount
  /** Rooms it goes to when the request names none, best first. */
  rooms: RoomKind[]
  /** Words that name it. English singular and plural, then Hebrew. Longest match wins. */
  words: string[]
  /** Tall pieces keep clear of windows. */
  tall?: boolean
}

export const FURNITURE: FurnitureSpec[] = [
  { kind: 'sofa', name: 'sofa', size: [2.2, 0.95], height: 0.82, mount: 'wall', rooms: ['living', 'office'], words: ['sofa', 'sofas', 'couch', 'couches', 'settee', 'loveseat', 'ספה', 'ספות', 'כורסה זוגית'] },
  { kind: 'sectional', name: 'corner sofa', size: [2.8, 1.7], height: 0.82, mount: 'wall', rooms: ['living'], words: ['corner sofa', 'sectional', 'sectional sofa', 'l-shaped sofa', 'l sofa', 'ספה פינתית', 'ספת פינה', 'פינתית'] },
  { kind: 'armchair', name: 'armchair', size: [0.82, 0.82], height: 0.8, mount: 'free', rooms: ['living', 'bedroom', 'office'], words: ['armchair', 'armchairs', 'arm chair', 'easy chair', 'reading chair', 'כורסה', 'כורסא', 'כורסאות', 'כורסות'] },
  { kind: 'pouf', name: 'pouf', size: [0.5, 0.5], height: 0.42, mount: 'free', rooms: ['living', 'bedroom', 'kids'], words: ['pouf', 'poufs', 'ottoman', 'ottomans', 'footstool', 'פוף', 'פופים', 'הדום'] },
  { kind: 'coffeeTable', name: 'coffee table', size: [1.1, 0.6], height: 0.38, mount: 'free', rooms: ['living'], words: ['coffee table', 'coffee tables', 'low table', 'שולחן סלון', 'שולחן קפה', 'שולחן נמוך'] },
  { kind: 'tvUnit', name: 'TV and TV unit', size: [1.8, 0.4], height: 0.5, mount: 'wall', rooms: ['living', 'bedroom', 'kids'], words: ['tv', 'tvs', 'television', 'tv unit', 'tv stand', 'tv cabinet', 'media unit', 'screen', 'טלוויזיה', 'טלויזיה', 'מזנון טלוויזיה', 'מסך'] },
  { kind: 'rug', name: 'rug', size: [2.4, 1.7], height: 0.012, mount: 'free', rooms: ['living', 'bedroom', 'kids'], words: ['rug', 'rugs', 'carpet', 'carpets', 'mat', 'שטיח', 'שטיחים'] },
  { kind: 'sideboard', name: 'sideboard', size: [1.6, 0.45], height: 0.8, mount: 'wall', rooms: ['dining', 'living'], words: ['sideboard', 'sideboards', 'buffet', 'credenza', 'console', 'console table', 'מזנון', 'קונסולה', 'שידה נמוכה'] },
  { kind: 'diningTable', name: 'dining table', size: [1.8, 0.95], height: 0.75, mount: 'free', rooms: ['dining', 'kitchen', 'living'], words: ['dining table', 'dining tables', 'kitchen table', 'table', 'tables', 'שולחן אוכל', 'שולחן', 'שולחנות'] },
  { kind: 'chair', name: 'chair', size: [0.46, 0.46], height: 0.9, mount: 'free', rooms: ['dining', 'kitchen'], words: ['dining chair', 'dining chairs', 'chair', 'chairs', 'stool', 'stools', 'כיסא', 'כסא', 'כיסאות', 'כסאות', 'שרפרף'] },
  { kind: 'officeChair', name: 'office chair', size: [0.6, 0.6], height: 1.0, mount: 'free', rooms: ['office', 'kids', 'bedroom'], words: ['office chair', 'desk chair', 'computer chair', 'כיסא משרדי', 'כיסא מחשב', 'כסא משרדי'] },
  { kind: 'island', name: 'kitchen island', size: [2.0, 0.9], height: 0.92, mount: 'free', rooms: ['kitchen'], words: ['kitchen island', 'island', 'islands', 'אי', 'אי במטבח', 'אי מטבח'] },
  { kind: 'counter', name: 'kitchen counter', size: [2.4, 0.62], height: 0.9, mount: 'wall', rooms: ['kitchen'], words: ['kitchen counter', 'counter', 'counters', 'kitchen cabinets', 'kitchenette', 'שיש', 'מטבחון', 'ארונות מטבח'] },
  { kind: 'fridge', name: 'fridge', size: [0.7, 0.66], height: 2.0, mount: 'wall', rooms: ['kitchen'], tall: true, words: ['fridge', 'fridges', 'refrigerator', 'freezer', 'מקרר', 'מקפיא'] },
  { kind: 'washer', name: 'washing machine', size: [0.6, 0.6], height: 0.85, mount: 'wall', rooms: ['utility', 'bath', 'kitchen'], words: ['washing machine', 'washer', 'dryer', 'tumble dryer', 'מכונת כביסה', 'מייבש', 'מייבש כביסה'] },
  { kind: 'bed', name: 'bed', size: [1.6, 2.05], height: 0.55, mount: 'wall', rooms: ['bedroom', 'kids', 'mamad'], words: ['double bed', 'queen bed', 'king bed', 'bed', 'beds', 'מיטה זוגית', 'מיטה', 'מיטות'] },
  { kind: 'bunkBed', name: 'bunk bed', size: [1.0, 2.05], height: 1.7, mount: 'wall', rooms: ['kids', 'mamad'], tall: true, words: ['bunk bed', 'bunk beds', 'bunkbed', 'loft bed', 'מיטת קומותיים', 'קומותיים', 'מיטה קומותיים'] },
  { kind: 'crib', name: 'baby crib', size: [1.25, 0.68], height: 0.95, mount: 'wall', rooms: ['kids', 'bedroom'], words: ['crib', 'cribs', 'cot', 'baby bed', 'baby crib', 'עריסה', 'מיטת תינוק', 'לול'] },
  { kind: 'nightstand', name: 'nightstand', size: [0.45, 0.4], height: 0.5, mount: 'wall', rooms: ['bedroom', 'kids'], words: ['nightstand', 'nightstands', 'bedside table', 'bedside tables', 'night table', 'שידת לילה', 'שידות לילה', 'שידה ליד המיטה'] },
  { kind: 'dresser', name: 'dresser', size: [1.2, 0.5], height: 0.85, mount: 'wall', rooms: ['bedroom', 'kids'], words: ['dresser', 'dressers', 'chest of drawers', 'drawers', 'commode', 'שידה', 'שידות', 'שידת מגירות', 'קומודה'] },
  { kind: 'wardrobe', name: 'wardrobe', size: [2.0, 0.6], height: 2.3, mount: 'wall', rooms: ['bedroom', 'kids', 'hall'], tall: true, words: ['wardrobe', 'wardrobes', 'closet', 'closets', 'armoire', 'ארון', 'ארונות', 'ארון בגדים', 'ארון קיר'] },
  { kind: 'mirror', name: 'floor mirror', size: [0.8, 0.06], height: 1.8, mount: 'wall', rooms: ['bedroom', 'hall', 'bath'], tall: true, words: ['mirror', 'mirrors', 'floor mirror', 'מראה', 'מראות'] },
  { kind: 'desk', name: 'desk', size: [1.2, 0.6], height: 0.75, mount: 'wall', rooms: ['office', 'kids', 'mamad', 'bedroom'], words: ['desk', 'desks', 'writing desk', 'work desk', 'שולחן עבודה', 'שולחן כתיבה', 'שולחן מחשב'] },
  { kind: 'bookcase', name: 'bookcase', size: [1.0, 0.35], height: 2.0, mount: 'wall', rooms: ['living', 'office', 'kids'], tall: true, words: ['bookcase', 'bookcases', 'bookshelf', 'bookshelves', 'library shelf', 'ספרייה', 'ספריה', 'כוננית ספרים', 'כוננית'] },
  { kind: 'shelf', name: 'shelf unit', size: [1.2, 0.36], height: 1.9, mount: 'wall', rooms: ['office', 'mamad', 'hall', 'utility'], tall: true, words: ['shelf', 'shelves', 'shelving', 'shelf unit', 'מדף', 'מדפים'] },
  { kind: 'piano', name: 'piano', size: [1.5, 0.6], height: 1.2, mount: 'wall', rooms: ['living', 'office'], words: ['piano', 'pianos', 'upright piano', 'keyboard', 'פסנתר', 'פסנתרים'] },
  { kind: 'lamp', name: 'table lamp', size: [0.35, 0.35], height: 0.55, mount: 'free', rooms: ['living', 'bedroom', 'office'], words: ['table lamp', 'desk lamp', 'lamp', 'lamps', 'מנורת שולחן', 'מנורה', 'מנורות'] },
  { kind: 'floorLamp', name: 'floor lamp', size: [0.4, 0.4], height: 1.6, mount: 'free', rooms: ['living', 'bedroom', 'office'], words: ['floor lamp', 'floor lamps', 'standing lamp', 'standard lamp', 'מנורה עומדת', 'מנורת רצפה', 'מנורות עומדות'] },
  { kind: 'plant', name: 'plant', size: [0.5, 0.5], height: 1.4, mount: 'free', rooms: ['living', 'balcony', 'hall'], words: ['plant', 'plants', 'house plant', 'tree', 'pot plant', 'עציץ', 'עציצים', 'צמח', 'צמחים', 'צמחיה'] },
  { kind: 'artwork', name: 'picture on the wall', size: [1.0, 0.04], height: 0.7, mount: 'hung', rooms: ['living', 'bedroom', 'dining', 'hall'], words: ['artwork', 'painting', 'paintings', 'picture', 'pictures', 'art', 'poster', 'posters', 'frame', 'תמונה', 'תמונות', 'ציור', 'ציורים', 'פוסטר'] },
  { kind: 'bathtub', name: 'bathtub', size: [1.7, 0.75], height: 0.56, mount: 'wall', rooms: ['bath'], words: ['bathtub', 'bath tub', 'tub', 'jacuzzi', 'אמבטיה', 'אמבט', 'ג׳קוזי', "ג'קוזי"] },
  { kind: 'vanity', name: 'vanity with sink', size: [0.8, 0.48], height: 0.85, mount: 'wall', rooms: ['bath'], words: ['vanity', 'sink', 'basin', 'washbasin', 'כיור', 'ארון אמבטיה'] },
  { kind: 'toilet', name: 'toilet', size: [0.4, 0.65], height: 0.75, mount: 'wall', rooms: ['bath'], words: ['toilet', 'toilets', 'אסלה', 'אסלות'] },
  { kind: 'bench', name: 'bench', size: [1.4, 0.45], height: 0.45, mount: 'wall', rooms: ['balcony', 'hall'], words: ['bench', 'benches', 'ספסל', 'ספסלים'] },
  { kind: 'sunLounger', name: 'sun lounger', size: [0.7, 1.9], height: 0.4, mount: 'free', rooms: ['balcony'], words: ['sun lounger', 'sun loungers', 'lounger', 'deck chair', 'sunbed', 'daybed', 'כיסא נוח', 'כסא נוח', 'מיטת שיזוף', 'שזלונג'] },
  { kind: 'grill', name: 'barbecue grill', size: [1.2, 0.6], height: 1.1, mount: 'wall', rooms: ['balcony'], words: ['barbecue', 'bbq', 'grill', 'grills', 'מנגל', 'גריל', 'ברביקיו'] },
]

/** Asks that mean several pieces at once. */
export const SETS: { name: string; words: string[]; items: { kind: FurnitureKind; count?: number }[]; rooms: RoomKind[] }[] = [
  { name: 'dining set', words: ['dining set', 'table and chairs', 'table with chairs', 'סט אוכל', 'שולחן וכיסאות', 'שולחן עם כיסאות', 'שולחן אוכל עם כיסאות'], items: [{ kind: 'diningTable' }, { kind: 'chair', count: 4 }], rooms: ['dining', 'kitchen', 'living'] },
  { name: 'home office', words: ['home office', 'work corner', 'workspace', 'office corner', 'פינת עבודה', 'עמדת עבודה'], items: [{ kind: 'desk' }, { kind: 'officeChair' }, { kind: 'bookcase' }], rooms: ['office', 'mamad', 'kids', 'bedroom', 'living'] },
  { name: 'reading corner', words: ['reading corner', 'reading nook', 'פינת קריאה'], items: [{ kind: 'armchair' }, { kind: 'floorLamp' }, { kind: 'bookcase' }], rooms: ['living', 'bedroom', 'office'] },
  { name: 'lounge set', words: ['lounge set', 'living room set', 'seating area', 'פינת ישיבה', 'סלון מלא'], items: [{ kind: 'sofa' }, { kind: 'coffeeTable' }, { kind: 'armchair', count: 2 }, { kind: 'rug' }], rooms: ['living'] },
  { name: 'balcony set', words: ['balcony set', 'outdoor set', 'patio set', 'garden furniture', 'פינת ישיבה במרפסת', 'ריהוט גן', 'ריהוט מרפסת'], items: [{ kind: 'sunLounger', count: 2 }, { kind: 'plant', count: 2 }], rooms: ['balcony'] },
]

/** Colour names → paint/fabric colours. English, then Hebrew (masculine and feminine forms). */
export const COLORS: [string[], string][] = [
  [['white', 'לבן', 'לבנה', 'לבנים'], '#f2f0eb'],
  [['off-white', 'off white', 'ivory', 'שמנת', 'אוף וייט'], '#efe9dc'],
  [['cream', 'קרם'], '#ece2cf'],
  [['beige', 'sand', 'בז׳', "בז'", 'בז', 'חול'], '#d9c7a8'],
  [['greige', 'גרייג׳'], '#d6d0c6'],
  [['light grey', 'light gray', 'אפור בהיר', 'אפורה בהירה'], '#c9c8c4'],
  [['dark grey', 'dark gray', 'charcoal', 'graphite', 'אפור כהה', 'אפורה כהה', 'פחם', 'גרפיט'], '#4a4c4f'],
  [['grey', 'gray', 'אפור', 'אפורה'], '#8e8f8c'],
  [['black', 'שחור', 'שחורה'], '#232427'],
  [['navy', 'navy blue', 'dark blue', 'כחול כהה', 'כחולה כהה', 'נייבי'], '#25365a'],
  [['light blue', 'sky blue', 'baby blue', 'תכלת', 'כחול בהיר'], '#b9d3e6'],
  [['blue', 'כחול', 'כחולה'], '#3e6aa8'],
  [['teal', 'petrol', 'טורקיז', 'פטרול'], '#2f7f80'],
  [['sage', 'sage green', 'ירוק מרווה', 'מרווה'], '#a7b59b'],
  [['olive', 'olive green', 'זית', 'ירוק זית'], '#6f7448'],
  [['dark green', 'forest green', 'emerald', 'ירוק כהה', 'ירוקה כהה', 'אמרלד'], '#2f5641'],
  [['green', 'ירוק', 'ירוקה'], '#5f8a5a'],
  [['yellow', 'mustard', 'צהוב', 'צהובה', 'חרדל'], '#d7a93b'],
  [['orange', 'terracotta', 'כתום', 'כתומה', 'טרקוטה'], '#c46a3c'],
  [['pink', 'blush', 'ורוד', 'ורודה'], '#e3b3b5'],
  [['red', 'אדום', 'אדומה'], '#a8322d'],
  [['burgundy', 'wine', 'bordeaux', 'בורדו'], '#6b2430'],
  [['purple', 'lilac', 'lavender', 'סגול', 'סגולה', 'לילך'], '#8f7aa8'],
  [['brown', 'walnut', 'chocolate', 'חום', 'חומה', 'אגוז'], '#6b4a33'],
  [['light wood', 'natural wood', 'oak', 'עץ בהיר', 'עץ טבעי', 'אלון'], '#b48c62'],
  [['dark wood', 'עץ כהה'], '#5a3f2c'],
]

/** Floor materials, mapped onto the finish catalog ids (project/catalog.ts). */
export const FLOORS: { id: string; name: string; words: string[] }[] = [
  { id: 'oak-smoked', name: 'smoked oak wood', words: ['dark wood', 'dark oak', 'smoked oak', 'walnut', 'עץ כהה', 'אלון מעושן', 'פרקט כהה'] },
  { id: 'oak', name: 'natural oak wood', words: ['wood', 'wooden', 'oak', 'parquet', 'parquet floor', 'laminate', 'hardwood', 'עץ', 'פרקט', 'אלון', 'למינציה'] },
  { id: 'porcelain-grey', name: 'grey porcelain 120×60', words: ['grey tiles', 'gray tiles', 'grey porcelain', 'gray porcelain', 'concrete look', 'concrete', 'polished concrete', 'אפור', 'פורצלן אפור', 'בטון', 'בטון מוחלק'] },
  { id: 'terrazzo', name: 'warm terrazzo', words: ['terrazzo', 'טרצו', 'טראצו'] },
  { id: 'porcelain', name: 'light porcelain 60×60', words: ['porcelain', 'marble', 'stone', 'light tiles', 'white tiles', 'tiles', 'פורצלן', 'שיש', 'אבן', 'קרמיקה', 'אריחים'] },
  { id: 'tile', name: 'bathroom tile 30×30', words: ['small tiles', 'bathroom tiles', 'mosaic', 'פסיפס', 'אריחים קטנים'] },
  { id: 'deck', name: 'wood deck', words: ['deck', 'decking', 'דק', 'דק עץ'] },
]

export const VIEWS: { id: OutsideView; name: string; words: string[] }[] = [
  { id: 'beach', name: 'a beach', words: ['beach', 'beachfront', 'seaside', 'coast', 'shore', 'sand', 'חוף', 'חוף ים', 'חוף הים', 'חול'] },
  { id: 'sea', name: 'open sea', words: ['sea', 'ocean', 'sea view', 'ocean view', 'marina', 'ים', 'נוף לים', 'נוף ים', 'אוקיינוס', 'מרינה'] },
  { id: 'forest', name: 'a forest', words: ['forest', 'woods', 'trees', 'woodland', 'jungle', 'יער', 'עצים', 'ג׳ונגל'] },
  { id: 'mountains', name: 'mountains', words: ['mountain', 'mountains', 'hills', 'alps', 'valley', 'הרים', 'הר', 'גבעות', 'עמק', 'נוף הררי'] },
  { id: 'desert', name: 'a desert', words: ['desert', 'dunes', 'negev', 'מדבר', 'דיונות', 'נגב'] },
  { id: 'park', name: 'a park', words: ['park', 'garden', 'lawn', 'gardens', 'greenery', 'פארק', 'גן', 'גינה', 'דשא', 'ירוק'] },
  { id: 'night-city', name: 'the city at night', words: ['city at night', 'night city', 'night', 'city lights', 'skyline at night', 'nighttime', 'עיר בלילה', 'לילה', 'אורות העיר'] },
  { id: 'city', name: 'the city', words: ['city', 'street', 'town', 'urban', 'buildings', 'skyline', 'neighbourhood', 'neighborhood', 'עיר', 'רחוב', 'בניינים', 'שכונה', 'עירוני'] },
]

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** Hebrew prefixes (ה, ו, ל, ב, ש, מ, כ) glue to the next word, so a Hebrew word may carry one or two of them. */
// Final letters (ם ן ץ ף ך) are compared as their usual forms, so "אדום" also finds "אדומות"; a Hebrew
// word may take a plural or feminine ending, and the second word of a pair may carry ה ("שולחן העבודה").
const finals = (s: string) => s.replace(/ם/g, 'מ').replace(/ן/g, 'נ').replace(/ץ/g, 'צ').replace(/ף/g, 'פ').replace(/ך/g, 'כ')
const boundary = (w: string) =>
  /[֐-׿]/.test(w)
    ? new RegExp(`(?:^|[\\s,.\\-])(?:[והלבשמכ]{0,2})${finals(w).split(/\s+/).map(esc).join('\\s+(?:ה)?')}(?:ה|ים|ות|ית|יות)?(?=$|[\\s,.!?])`)
    : new RegExp(`\\b${esc(w)}\\b`, 'i')

/** Every word of every entry, longest first, so "coffee table" wins over "table". */
function index<T>(entries: T[], words: (e: T) => string[]) {
  return entries
    .flatMap((e) => words(e).map((w) => ({ e, w, re: boundary(w) })))
    .sort((a, b) => b.w.length - a.w.length)
}
const FURN_IDX = index(FURNITURE, (f) => f.words)
const SET_IDX = index(SETS, (s) => s.words)
const COLOR_IDX = index(COLORS, (c) => c[0])
const FLOOR_IDX = index(FLOORS, (f) => f.words)
const VIEW_IDX = index(VIEWS, (v) => v.words)

export interface Found<T> {
  e: T
  /** The text with the matched words taken out. */
  rest: string
  word: string
}

function find<T>(idx: { e: T; w: string; re: RegExp }[], text: string): Found<T> | undefined {
  const plain = finals(text)
  for (const x of idx) {
    const m = plain.match(x.re)
    if (m) return { e: x.e, word: x.w, rest: (text.slice(0, m.index) + ' ' + text.slice(m.index! + m[0].length)).replace(/\s+/g, ' ').trim() }
  }
}

export const findFurniture = (t: string) => find(FURN_IDX, t)
export const findSet = (t: string) => find(SET_IDX, t)
export const findColor = (t: string) => find(COLOR_IDX, t)
export const findFloor = (t: string) => find(FLOOR_IDX, t)
export const findView = (t: string) => find(VIEW_IDX, t)
export const specOf = (k: FurnitureKind) => FURNITURE.find((f) => f.kind === k)!
export const colorName = (hex: string) => COLORS.find((c) => c[1] === hex)?.[0][0] ?? hex
export const viewName = (v: OutsideView) => VIEWS.find((x) => x.id === v)?.name ?? v
