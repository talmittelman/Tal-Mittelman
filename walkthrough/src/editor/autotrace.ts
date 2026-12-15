// After a plan image is uploaded: read walls, doors, windows and rooms from it in one step.
import { useApp } from '../project/store'
import { detectPlan } from './detect'
import { readNumbersWithClaude } from './readRemote'
import { measurePlan } from './measure'
import { useEditor } from './store'
import type { Drawing, PlanImage } from './types'

/** Drawing with the image and whatever could be read from it; falls back to the bare image. */
export async function traceImage(base: Drawing, image: PlanImage): Promise<Drawing> {
  const d: Drawing = { ...base, image, calibrated: base.image === image && base.calibrated, walls: [], openings: [], rooms: [], furniture: undefined, program: undefined, stamp: undefined, auto: undefined }
  let read: Drawing
  let sketch = true
  try {
    const r = await detectPlan(d)
    read = r.drawing
    sketch = !!r.sketch
  } catch (e) {
    console.warn('plan reading failed', e)
    return d
  }
  return d.calibrated ? read : sizeFromNumbers(read, sketch)
}

/**
 * True sizes from the numbers written on the plan. With the project's server connected, Claude
 * reads them (handwriting too); otherwise the browser's own text reader does (printed numbers).
 * If neither finds numbers that agree, the drawing keeps its guessed scale and says so.
 */
export async function sizeFromNumbers(d: Drawing, sketch = true): Promise<Drawing> {
  const cfg = useApp.getState().settings?.assistant
  if (cfg?.url && d.image) {
    try {
      const words = await readNumbersWithClaude(cfg, d.image)
      const r = await measurePlan(d, { words, reader: 'ai', sketch })
      if (r.drawing.measure?.source === 'dims') return r.drawing
    } catch (e) {
      console.warn('reading sizes with Claude failed, using the browser reader', e)
    }
  }
  try {
    return (await measurePlan(d, { reader: 'ocr', sketch })).drawing
  } catch (e) {
    console.warn('reading sizes failed', e)
    return { ...d, measure: { source: 'guess', count: 0, used: 0, spread: 0, warped: false } }
  }
}

/** Replace the open drawing with one read from its image (one undo step). */
export async function retraceOpen() {
  const s = useEditor.getState()
  if (!s.plan.image) return
  const next = await traceImage(s.plan, s.plan.image)
  s.commit(() => next)
  s.setTool('select')
}

/** Upload flow used by every "upload a plan" button. Walls already drawn are kept untouched. */
export async function uploadImage(image: PlanImage) {
  const s = useEditor.getState()
  if (s.plan.walls.length) {
    s.setImage(image)
    s.setTool('select')
    return
  }
  const next = await traceImage(s.plan, image)
  s.commit(() => next)
  s.setTool('select')
}
