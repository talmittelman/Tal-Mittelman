// After a plan image is uploaded: read walls, doors, windows and rooms from it in one step.
import { useApp } from '../project/store'
import { readNumbersWithClaude } from './readRemote'
import { readPlan } from './readPlan'
import { useEditor } from './store'
import type { Drawing, PlanImage } from './types'

/**
 * Drawing with the image and whatever could be read from it; falls back to the bare image.
 * True sizes come from the numbers written on the plan: with the project's server connected,
 * Claude reads them (handwriting too); otherwise the browser's own text reader does (printed
 * numbers). If neither finds numbers that agree, the drawing keeps its guessed scale and says so.
 */
export async function traceImage(base: Drawing, image: PlanImage): Promise<Drawing> {
  const d: Drawing = { ...base, image, calibrated: base.image === image && base.calibrated, walls: [], openings: [], rooms: [], furniture: undefined, program: undefined, stamp: undefined, auto: undefined }
  const cfg = useApp.getState().settings?.assistant
  try {
    return (await readPlan(d, { numbers: cfg?.url ? (img) => readNumbersWithClaude(cfg, img) : undefined })).drawing
  } catch (e) {
    console.warn('plan reading failed', e)
    return d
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
