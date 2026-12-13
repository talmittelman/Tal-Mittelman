// Turning an uploaded plan (PDF or image) into a background image for tracing.
import type { PlanImage } from './types'

const MAX_SIDE = 2600 // px; enough detail to trace, small enough to store in the browser

function toJpeg(src: CanvasImageSource, w: number, h: number, name: string): PlanImage {
  const s = Math.min(1, MAX_SIDE / Math.max(w, h))
  const c = document.createElement('canvas')
  c.width = Math.round(w * s)
  c.height = Math.round(h * s)
  const g = c.getContext('2d')!
  g.fillStyle = '#fff'
  g.fillRect(0, 0, c.width, c.height)
  g.drawImage(src, 0, 0, c.width, c.height)
  return { src: c.toDataURL('image/jpeg', 0.85), w: c.width, h: c.height, name }
}

export function readImage(file: File): Promise<PlanImage> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      resolve(toJpeg(img, img.naturalWidth, img.naturalHeight, file.name))
      URL.revokeObjectURL(url)
    }
    img.onerror = () => reject(new Error('לא הצלחנו לפתוח את התמונה. נסו קובץ JPG או PNG.'))
    img.src = url
  })
}

/** First page of a PDF, rendered with pdf.js (loaded only when a PDF is actually uploaded). */
export async function readPdf(file: File): Promise<PlanImage> {
  const pdfjs = await import('pdfjs-dist')
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
  const page = await doc.getPage(1)
  const base = page.getViewport({ scale: 1 })
  const viewport = page.getViewport({ scale: Math.min(4, MAX_SIDE / Math.max(base.width, base.height)) })
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(viewport.width)
  canvas.height = Math.round(viewport.height)
  await page.render({ canvas, canvasContext: canvas.getContext('2d')!, viewport }).promise
  return toJpeg(canvas, canvas.width, canvas.height, file.name)
}

export const readPlanFile = (f: File) => (f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf') ? readPdf(f) : readImage(f))
