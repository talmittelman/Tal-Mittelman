// Finding the numbers written on a plan, in the browser (Tesseract, WebAssembly, served from
// public/ocr by scripts/ocr-assets.mjs). No server, no key. Good on printed plans (CAD, PDF
// exports, clear scans); weak on handwriting, which is what the Claude reader is for.
//
// The page is read twice: as it is, and turned a quarter so numbers written along vertical
// dimension lines read too. Only things that look like lengths are kept.

import type { PlanImage } from './types'

export type Box = { x0: number; y0: number; x1: number; y1: number } // image px
export type Word = { text: string; box: Box; conf: number; vertical: boolean }

const BASE = `${import.meta.env.BASE_URL}ocr/`
const LONG = 3000 // px: long side the page is read at (small print needs the pixels)

let workerP: Promise<import('tesseract.js').Worker> | null = null
async function worker() {
  if (!workerP) {
    workerP = (async () => {
      const T = await import('tesseract.js')
      const w = await T.createWorker('eng', 1, {
        workerPath: `${BASE}worker.min.js`,
        corePath: BASE,
        langPath: BASE,
        gzip: true,
        cacheMethod: 'none',
        workerBlobURL: false,
      })
      await w.setParameters({
        tessedit_pageseg_mode: '11' as never, // sparse text: labels scattered over a drawing
        tessedit_char_whitelist: '0123456789.,xX×m',
      })
      return w
    })()
    workerP.catch(() => (workerP = null))
  }
  return workerP
}

async function canvasOf(img: PlanImage, turn: boolean) {
  const el = new Image()
  el.src = img.src
  await el.decode()
  const s = Math.min(1.6, LONG / Math.max(img.w, img.h))
  const w = Math.round(img.w * s)
  const h = Math.round(img.h * s)
  const c = document.createElement('canvas')
  c.width = turn ? h : w
  c.height = turn ? w : h
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, c.width, c.height)
  if (turn) {
    // a quarter turn clockwise: text that reads bottom-to-top becomes level
    ctx.translate(h, 0)
    ctx.rotate(Math.PI / 2)
  }
  ctx.drawImage(el, 0, 0, w, h)
  return { c, s }
}

/** A length as written: "3.40", "3,40", "340", "3.40m", "2500". Unit is decided later for the whole plan. */
export function parseLength(t: string): number | null {
  const s = t.replace(/m$/i, '').replace(',', '.')
  if (!/^\d{1,5}(\.\d{1,3})?$/.test(s)) return null
  const v = parseFloat(s)
  return v > 0 ? v : null
}

export async function readWords(img: PlanImage, onProgress?: (f: number) => void): Promise<Word[]> {
  const w = await worker()
  const out: Word[] = []
  for (const turn of [false, true]) {
    const { c, s } = await canvasOf(img, turn)
    const r = await w.recognize(c, {}, { blocks: true })
    const words = (r.data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.flatMap((l) => l.words)))
    for (const wd of words) {
      const t = wd.text.trim()
      if (!t || wd.confidence < 30) continue
      const { x0, y0, x1, y1 } = wd.bbox
      // back to image px (undo the quarter turn: canvas (u,v) <- image (x,y) with u = h - y, v = x)
      const box = turn
        ? { x0: y0 / s, x1: y1 / s, y0: (c.width - x1) / s, y1: (c.width - x0) / s }
        : { x0: x0 / s, y0: y0 / s, x1: x1 / s, y1: y1 / s }
      out.push({ text: t, box, conf: wd.confidence, vertical: turn })
    }
    onProgress?.(turn ? 1 : 0.5)
  }
  return out
}
