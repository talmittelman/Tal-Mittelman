// After a plan image is uploaded: read walls, doors, windows and rooms from it in one step.
import { detectPlan } from './detect'
import { useEditor } from './store'
import type { Drawing, PlanImage } from './types'

/** Drawing with the image and whatever could be read from it; falls back to the bare image. */
export async function traceImage(base: Drawing, image: PlanImage): Promise<Drawing> {
  const d: Drawing = { ...base, image, calibrated: base.image === image && base.calibrated, walls: [], openings: [], rooms: [], furniture: undefined, program: undefined, stamp: undefined, auto: undefined }
  try {
    return (await detectPlan(d)).drawing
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
  s.setTool(next.walls.length ? 'select' : 'calibrate')
}

/** Upload flow used by every "upload a plan" button. Walls already drawn are kept untouched. */
export async function uploadImage(image: PlanImage) {
  const s = useEditor.getState()
  if (s.plan.walls.length) {
    s.setImage(image)
    s.setTool('calibrate')
    return
  }
  const next = await traceImage(s.plan, image)
  s.commit(() => next)
  s.setTool(next.walls.length ? 'select' : 'calibrate')
}
