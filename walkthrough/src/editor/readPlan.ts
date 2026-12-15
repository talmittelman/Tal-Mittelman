// Reading a plan image end to end: lettering first (so names and numbers are not taken for walls
// and room names are known), then walls, then true sizes from the written numbers or scale bar.
// When the sizes found differ a lot from the first guess, the walls are read once more with the
// right scale, because what counts as a door-sized gap depends on it.
import { detectPlan, straightenPlan, type DetectResult } from './detect'
import { measurePlan, type Fit } from './measure'
import { readText, type PageText, type Word } from './ocr'
import type { Drawing, Measure } from './types'

export type ReadOpts = {
  /** numbers from a better reader (Claude); the browser reader still finds the lettering */
  numbers?: (img: NonNullable<Drawing['image']>) => Promise<Word[]>
  /** skip the browser text reader (tests of the wall reader alone) */
  noText?: boolean
}
export type PlanRead = { drawing: Drawing; sketch: boolean; angle: number; detect: DetectResult; text: PageText | null; fit: Fit | null }

export async function readPlan(base0: Drawing, opts: ReadOpts = {}): Promise<PlanRead> {
  const { base, angle } = await straightenPlan(base0)
  let text: PageText | null = null
  if (!opts.noText) {
    try {
      text = await readText(base.image!)
    } catch (e) {
      console.warn('reading text failed', e)
    }
  }
  const erase = text?.words.map((w) => w.box)
  let det = await detectPlan(base, { erase, straight: true })
  let drawing = det.drawing
  let fit: Fit | null = null
  const guess: Measure = { source: 'guess', count: 0, used: 0, spread: 0, warped: false }
  if (!base.calibrated) {
    let words: Word[] | undefined = text?.numbers
    let reader: Measure['reader'] = 'ocr'
    if (opts.numbers) {
      try {
        words = await opts.numbers(base.image!)
        reader = 'ai'
      } catch (e) {
        console.warn('reading sizes with Claude failed, using the browser reader', e)
      }
    }
    if (!words) drawing = { ...drawing, measure: guess }
    else {
      const size = async (dt: DetectResult, ws: Word[], rd: Measure['reader']) => measurePlan(dt.drawing, { words: ws, reader: rd, sketch: !!dt.sketch })
      let m = await size(det, words, reader)
      if (m.drawing.measure?.source !== 'dims' && reader === 'ai' && text) m = await size(det, (words = text.numbers), (reader = 'ocr'))
      // the first guess was well off: read the walls again knowing the scale
      const r = m.fit?.r
      if (m.drawing.measure?.source === 'dims' && r && Math.abs(Math.log(r / det.drawing.metersPerPx)) > 0.18) {
        try {
          const det2 = await detectPlan({ ...base, calibrated: true, metersPerPx: r }, { erase, straight: true })
          const d2: DetectResult = { ...det2, drawing: { ...det2.drawing, calibrated: false } }
          const m2 = await size(d2, words, reader)
          if (m2.drawing.measure?.source === 'dims' && m2.fit!.used.length >= m.fit!.used.length) (det = d2), (m = m2)
        } catch {
          // keep the first reading
        }
      }
      drawing = m.drawing
      fit = m.fit
    }
  }
  if (text) drawing = nameRooms(drawing, text, det.drawing)
  return { drawing, sketch: !!det.sketch, angle, detect: det, text, fit }
}

/** Rooms take the name written in them ("Bedroom 1"). Label spots are in the image as read (before any warp). */
function nameRooms(d: Drawing, text: PageText, before: Drawing): Drawing {
  const taken = new Set<string>()
  const rooms = d.rooms.map((r, i) => {
    const b = before.rooms[i] ?? r
    const x0 = Math.min(b.a.x, b.b.x), x1 = Math.max(b.a.x, b.b.x), y0 = Math.min(b.a.y, b.b.y), y1 = Math.max(b.a.y, b.b.y)
    const inside = text.labels
      .filter((l) => {
        const cx = (l.box.x0 + l.box.x1) / 2, cy = (l.box.y0 + l.box.y1) / 2
        return cx > x0 && cx < x1 && cy > y0 && cy < y1 && l.text.length <= 28 && !taken.has(l.text + cx)
      })
      // the biggest lettering in the room is its name
      .sort((p, q) => q.box.y1 - q.box.y0 - (p.box.y1 - p.box.y0))
    if (!inside.length) return r
    // a name on two lines ("West" over "hall"): lines of the same size stacked close together
    const top = inside[0]
    const hgt = top.box.y1 - top.box.y0
    const same = inside.filter((l) => Math.abs(l.box.y1 - l.box.y0 - hgt) < hgt * 0.25)
    const stacked = same.filter((l) => l.box.x0 < top.box.x1 && l.box.x1 > top.box.x0 && Math.abs((l.box.y0 + l.box.y1) / 2 - (top.box.y0 + top.box.y1) / 2) < hgt * 1.9).sort((p, q) => p.box.y0 - q.box.y0)
    for (const l of stacked) taken.add(l.text + (l.box.x0 + l.box.x1) / 2)
    return { ...r, name: stacked.map((l) => l.text).join(' ') }
  })
  return { ...d, rooms }
}
