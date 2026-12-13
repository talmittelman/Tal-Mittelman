import type * as THREE from 'three'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import type { Plan, PlanImage } from './types'

/** The traced 3D group, registered by Scene3D so the toolbar can export it. */
export const exportTarget: { current: THREE.Object3D | null } = { current: null }

export function download(blob: Blob, filename: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}

const safeName = (s: string) => s.replace(/[^\p{L}\p{N}_-]+/gu, '_') || 'plan'

export function savePlanJson(plan: Plan) {
  download(new Blob([JSON.stringify(plan)], { type: 'application/json' }), `${safeName(plan.name)}.plan.json`)
}

export async function readPlanJson(file: File): Promise<Plan> {
  const p = JSON.parse(await file.text()) as Plan
  if (p.version !== 1 || !Array.isArray(p.walls)) throw new Error('קובץ תוכנית לא תקין')
  return p
}

export function readImage(file: File): Promise<PlanImage> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onerror = () => reject(r.error)
    r.onload = () => {
      const img = new Image()
      img.onload = () => resolve({ src: r.result as string, w: img.naturalWidth, h: img.naturalHeight, name: file.name })
      img.onerror = () => reject(new Error('לא ניתן לקרוא את התמונה'))
      img.src = r.result as string
    }
    r.readAsDataURL(file)
  })
}

export async function exportGlb(name: string) {
  const target = exportTarget.current
  if (!target) throw new Error('אין מודל לייצוא')
  const result = await new GLTFExporter().parseAsync(target, { binary: true, onlyVisible: true })
  download(new Blob([result as ArrayBuffer], { type: 'model/gltf-binary' }), `${safeName(name)}.glb`)
}
