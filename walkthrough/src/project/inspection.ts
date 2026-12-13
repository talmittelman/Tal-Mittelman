// Defect categories, severities and statuses for site inspections.
// The standard references are a starting library for Israeli residential work. They name the
// standard only (no clause numbers) and every inspector can rewrite them in Settings — they must be
// checked against the current text of each standard before a report is relied on.
import type { Defect, DefectStatus, Project, Severity, Visit } from './types'

export interface Category {
  id: string
  name: string
  icon: string
  standard: string
  /** One-tap phrases for the description, so the inspector barely types on site. */
  phrases: string[]
}

export const CATEGORIES: Category[] = [
  { id: 'concrete', name: 'שלד ובטון', icon: '🧱', standard: 'ת"י 466 (בטון) ותוכניות הקונסטרוקציה', phrases: ['סגרגציה / חצץ חשוף', 'סדק בבטון', 'ברזל זיון חשוף', 'סטייה ממידות התוכנית'] },
  { id: 'masonry', name: 'בנייה וקירות', icon: '🧱', standard: 'מפרט כללי לעבודות בנייה (פרק 04)', phrases: ['קיר לא מאונך', 'חוסר חגורה / עמודון', 'מישקים לא מלאים', 'סטייה ממיקום בתוכנית'] },
  { id: 'plaster', name: 'טיח', icon: '🪣', standard: 'ת"י 1920 (טיח) ומפרט כללי (פרק 09)', phrases: ['סדקים בטיח', 'טיח לא ישר', 'פינות לא חדות', 'רטיבות בטיח'] },
  { id: 'tiling', name: 'ריצוף וחיפוי', icon: '🔲', standard: 'ת"י 1555 (ריצוף וחיפוי)', phrases: ['אריח חלול (נקישה)', 'הפרשי מפלס בין אריחים', 'רובה חסרה / סדוקה', 'שיפוע לא תקין לניקוז', 'אריח סדוק / שבור'] },
  { id: 'waterproofing', name: 'איטום ורטיבות', icon: '💧', standard: 'ת"י 1476 (איטום) ומפרט כללי (פרק 05)', phrases: ['סימני רטיבות', 'איטום חסר בחדר רטוב', 'הגבהת איטום לא מספקת', 'נזילה'] },
  { id: 'plumbing', name: 'אינסטלציה', icon: '🚿', standard: 'ת"י 1205 (מתקני תברואה) והל"ת', phrases: ['נזילה בחיבור', 'שיפוע ניקוז לא תקין', 'חסר מחסום רצפה', 'לחץ מים נמוך'] },
  { id: 'electric', name: 'חשמל', icon: '⚡', standard: 'חוק החשמל ותקנותיו, ת"י 61439 (לוחות)', phrases: ['נקודה חסרה לפי תוכנית', 'שקע לא מחובר', 'לוח לא מסומן', 'כיסוי חסר'] },
  { id: 'windows', name: 'חלונות ואלומיניום', icon: '🪟', standard: 'ת"י 1068 (חלונות) ומפרט כללי (פרק 12)', phrases: ['חלון לא נסגר הרמטית', 'אטימה חסרה סביב המשקוף', 'זכוכית שרוטה', 'ניקוז מסילה חסום'] },
  { id: 'doors', name: 'דלתות', icon: '🚪', standard: 'מפרט כללי (פרק 06, נגרות) ומפרט היצרן', phrases: ['דלת לא נסגרת', 'משקוף לא מאונך', 'פגיעה בכנף', 'מנעול לא תקין'] },
  { id: 'railings', name: 'מעקות ובטיחות', icon: '🛡️', standard: 'ת"י 1142 (מעקות ומסעדים)', phrases: ['גובה מעקה נמוך', 'מרווח בין חלקי המעקה גדול', 'מעקה לא יציב', 'חסר מעקה'] },
  { id: 'paint', name: 'צבע וגמר', icon: '🎨', standard: 'מפרט כללי לעבודות צביעה (פרק 11)', phrases: ['כתמים / אי אחידות', 'שכבה דקה', 'התקלפות', 'לכלוך צבע על אביזרים'] },
  { id: 'other', name: 'אחר', icon: '📌', standard: 'לפי התוכניות והמפרט הטכני', phrases: ['לא תואם לתוכנית', 'עבודה לא גמורה', 'ניקיון'] },
]

export const categoryOf = (id: string) => CATEGORIES.find((c) => c.id === id) ?? CATEGORIES[CATEGORIES.length - 1]
export const standardFor = (id: string, own?: Record<string, string>) => own?.[id] ?? categoryOf(id).standard

export const SEVERITY: Record<Severity, { name: string; color: string }> = {
  critical: { name: 'חמור', color: '#c8102e' },
  major: { name: 'בינוני', color: '#9a5b00' },
  minor: { name: 'קל', color: '#2d5b8c' },
}

export const DEFECT_STATUS: Record<DefectStatus, { name: string; short: string; color: string }> = {
  open: { name: 'פתוח', short: 'פתוח', color: '#c8102e' },
  contractor: { name: 'אצל הקבלן', short: 'אצל הקבלן', color: '#9a5b00' },
  fixed: { name: 'הקבלן דיווח שתוקן', short: 'דווח כתוקן', color: '#2d5b8c' },
  verified: { name: 'נבדק ונסגר', short: 'נסגר', color: '#1f7a4d' },
}
export const STATUS_ORDER: DefectStatus[] = ['open', 'contractor', 'fixed', 'verified']

export const visitsOf = (p: Project): Visit[] => [...(p.visits ?? [])].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)
export const defectsOf = (p: Project): Defect[] => p.defects ?? []
export const isOpen = (d: Defect) => d.status !== 'verified'

/** What a visit covers: defects found on it, plus earlier ones still open when it started. */
export function visitScope(p: Project, v: Visit) {
  const visits = visitsOf(p)
  const idx = visits.findIndex((x) => x.id === v.id)
  const before = new Set(visits.slice(0, idx).map((x) => x.id))
  const found = defectsOf(p).filter((d) => d.visitId === v.id)
  const carried = defectsOf(p).filter((d) => before.has(d.visitId) && (isOpen(d) || d.history.some((h) => h.visitId === v.id)))
  return { found, carried }
}

export const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
export const fmtDate = (iso: string) => iso.split('-').reverse().join('.')

/** Phone photos are 3–8 MB; keep ~150 KB JPEGs so a project with hundreds of photos still fits. */
export async function readPhoto(file: File, max = 1400): Promise<string> {
  const bmp = await createImageBitmap(file)
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * k)
  c.height = Math.round(bmp.height * k)
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
  bmp.close()
  return c.toDataURL('image/jpeg', 0.72)
}

type MarkerInput = Pick<Defect, 'id' | 'no' | 'x' | 'y' | 'z' | 'category' | 'severity' | 'status' | 'text'> & { photos?: string[] }

/** Defects as 3D posts for the tour (closed ones are left out). */
export const defectMarkers = (ds: MarkerInput[]) =>
  ds
    .filter((d) => d.status !== 'verified')
    .map((d) => ({
      id: d.id,
      x: d.x,
      y: d.y,
      z: d.z,
      label: String(d.no),
      color: SEVERITY[d.severity].color,
      title: categoryOf(d.category).name,
      body: [d.text, `${SEVERITY[d.severity].name} · ${DEFECT_STATUS[d.status].name}`].filter(Boolean).join(' · '),
      photo: d.photos?.[0],
    }))
