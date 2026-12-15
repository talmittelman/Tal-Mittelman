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
  // small exports (a phone screenshot of a plan) are blown up so their small print reads
  const s = Math.min(2.5, LONG / Math.max(img.w, img.h))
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

type Mark = { kind: 'glyph' | 'dot' | 'mid'; x0: number; x1: number }
/** Connected dark marks of one text line, left to right. */
function marksOf(im: ImageData): Mark[] {
  const { width: W, height: H, data } = im
  const lab = new Int32Array(W * H)
  const comps: { x0: number; x1: number; y0: number; y1: number; n: number }[] = []
  const stack: number[] = []
  for (let p0 = 0; p0 < W * H; p0++) {
    if (lab[p0] || data[p0 * 4] > 140) continue
    const cpt = { x0: W, x1: 0, y0: H, y1: 0, n: 0 }
    comps.push(cpt)
    lab[p0] = comps.length
    stack.push(p0)
    while (stack.length) {
      const p = stack.pop()!
      const x = p % W, y = (p - x) / W
      cpt.n++
      if (x < cpt.x0) cpt.x0 = x
      if (x > cpt.x1) cpt.x1 = x
      if (y < cpt.y0) cpt.y0 = y
      if (y > cpt.y1) cpt.y1 = y
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const u = x + dx, v = y + dy
          if (u < 0 || v < 0 || u >= W || v >= H) continue
          const q = v * W + u
          if (lab[q] || data[q * 4] > 140) continue
          lab[q] = comps.length
          stack.push(q)
        }
    }
  }
  const tall = comps.filter((c) => c.y0 > 0 && c.y1 < H - 1).sort((a, b) => b.y1 - b.y0 - (a.y1 - a.y0))
  if (!tall.length) return []
  const ref = tall[Math.min(tall.length - 1, Math.floor(tall.length / 4))] // a digit, not the odd tall stroke
  const digits = tall.filter((c) => c.y1 - c.y0 >= (ref.y1 - ref.y0) * 0.8)
  const top = median(digits.map((c) => c.y0)), bot = median(digits.map((c) => c.y1)), h = bot - top
  if (h < 8) return []
  const out: Mark[] = []
  for (const c of comps) {
    const ch = c.y1 - c.y0 + 1, cw = c.x1 - c.x0 + 1, cy = (c.y0 + c.y1) / 2
    if (c.y1 < top - h * 0.3 || c.y0 > bot + h * 0.3) continue
    if (ch < h * 0.3 && cw < h * 0.3) {
      if (ch < h * 0.07) continue
      if (cy > top + h * 0.78) out.push({ kind: 'dot', x0: c.x0, x1: c.x1 })
      else if (cy > top + h * 0.3 && cy < top + h * 0.72) out.push({ kind: 'mid', x0: c.x0, x1: c.x1 })
    } else if (ch >= h * 0.38) out.push({ kind: 'glyph', x0: c.x0, x1: c.x1 })
  }
  return out.sort((a, b) => a.x0 - b.x0)
}
const median = (a: number[]) => [...a].sort((p, q) => p - q)[Math.floor(a.length / 2)] ?? 0

export type PageText = {
  /** what can be a size: "3.40", "4.3×3.45m", "2m" */
  numbers: Word[]
  /** every clearly read word, numbers too: lettering the wall reader must not take for walls */
  words: Word[]
  /** lines of lettering as written ("Bedroom 1", "Bath / laundry"): room names */
  labels: { text: string; box: Box }[]
}

export async function readWords(img: PlanImage, onProgress?: (f: number) => void): Promise<Word[]> {
  return (await readText(img, onProgress)).numbers
}

let last: { src: string; text: PageText } | null = null
/** Everything written on the page. The last page read is kept, so asking twice costs nothing. */
export async function readText(img: PlanImage, onProgress?: (f: number) => void): Promise<PageText> {
  if (last?.src === img.src) return last.text
  const w = await worker()
  const out: Word[] = []
  const all: Word[] = []
  const labels: PageText['labels'] = []
  const dbg = (globalThis as { OCR_DEBUG?: boolean }).OCR_DEBUG
  for (const turn of [false, true]) {
    const { c, s } = await canvasOf(img, turn)
    // back to image px (undo the quarter turn: canvas (u,v) <- image (x,y) with u = h - y, v = x)
    const toImg = (x0: number, y0: number, x1: number, y1: number): Box =>
      turn ? { x0: y0 / s, x1: y1 / s, y0: (c.width - x1) / s, y1: (c.width - x0) / s } : { x0: x0 / s, y0: y0 / s, x1: x1 / s, y1: y1 / s }
    // 1. the whole page, any text: this finds where the numbers are
    await w.setParameters({ tessedit_pageseg_mode: '11' as never, tessedit_char_whitelist: '' })
    const r = await w.recognize(c, {}, { blocks: true })
    const lines = (r.data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.map((l) => l.words)))
    if (dbg) console.info('OCRRAW ' + lines.map((l) => l.map((x) => `${x.text}(${Math.round(x.confidence)})`).join(' ')).join(' / '))
    for (const ws of lines) {
      const good = ws.filter((x) => x.confidence >= 60 && (x.text.match(/[A-Za-z0-9]/g) ?? []).length >= 2)
      for (const x of good) all.push({ text: x.text.trim(), box: toImg(x.bbox.x0, x.bbox.y0, x.bbox.x1, x.bbox.y1), conf: x.confidence, vertical: turn })
      const named = ws.filter((x) => x.confidence >= 60 && (/[A-Za-z]{2}/.test(x.text) || /^[\d/&-]+$/.test(x.text.trim())))
      if (!turn && named.some((x) => /[A-Za-z]{2}/.test(x.text)))
        labels.push({
          text: named.map((x) => x.text.trim()).join(' '),
          box: toImg(Math.min(...named.map((x) => x.bbox.x0)), Math.min(...named.map((x) => x.bbox.y0)), Math.max(...named.map((x) => x.bbox.x1)), Math.max(...named.map((x) => x.bbox.y1))),
        })
    }
    // runs of number-like words on a line ("4.3 × 3.45 m · 14.8 m²", "0", "2 m")
    const numberish = (t: string) => /\d/.test(t) ? /^[^A-Za-z]*[\d][\d.,:xX×%*\-–·•mMcC²?()~≈]*$/.test(t) && !/^[A-Za-z]{2}/.test(t) : /^[xX×%*·•\-–:]$|^c?m[²2?*]?[.:\-–]?$/.test(t)
    // "1 m" under a scale bar often comes out as "Tm", "lm", "Im"
    const one = (t: string) => /^[TIl|]\s?m$/.test(t)
    const runs: { x0: number; y0: number; x1: number; y1: number }[] = []
    for (const ws of lines) {
      let cur: (typeof runs)[number] | null = null, digits = false
      const close = () => { if (cur && digits) runs.push(cur); cur = null; digits = false }
      for (let i = 0; i < ws.length; i++) {
        const wd = ws[i]
        const t = wd.text.trim()
        const hgt = wd.bbox.y1 - wd.bbox.y0
        // a bare whole number beside a word is a name or a count ("Bedroom 2", "3 bedrooms"), not a size
        const word = (o?: (typeof ws)[number]) => !!o && /^[A-Za-z]{3,}/.test(o.text.trim()) && Math.min(Math.abs(o.bbox.x0 - wd.bbox.x1), Math.abs(wd.bbox.x0 - o.bbox.x1)) < hgt * 1.6
        if (/^\d{1,2}$/.test(t) && (word(ws[i - 1]) || word(ws[i + 1]))) {
          close()
          continue
        }
        if (!numberish(t) || (cur && wd.bbox.x0 - cur.x1 > Math.max(hgt, cur.y1 - cur.y0) * 1.6)) close()
        if (one(t)) {
          // read well enough already: the bar's label
          close()
          if (wd.confidence >= 30) out.push({ text: '1m', box: toImg(wd.bbox.x0, wd.bbox.y0, wd.bbox.x1, wd.bbox.y1), conf: wd.confidence, vertical: turn })
          continue
        }
        if (!numberish(t)) continue
        if (!cur) cur = { ...wd.bbox }
        else cur = { x0: Math.min(cur.x0, wd.bbox.x0), y0: Math.min(cur.y0, wd.bbox.y0), x1: Math.max(cur.x1, wd.bbox.x1), y1: Math.max(cur.y1, wd.bbox.y1) }
        if (/\d/.test(t)) digits = true
      }
      close()
    }
    // 2. each run again, cut out, contrast pulled up, blown up, read as one line of digits:
    // small grey print loses its decimal points on the first pass
    await w.setParameters({ tessedit_pageseg_mode: '7' as never, tessedit_char_whitelist: '0123456789.,x×m ' })
    const ctx = c.getContext('2d', { willReadFrequently: true })!
    for (const run of runs.slice(0, 120)) {
      const hgt = run.y1 - run.y0
      if (hgt < 5 || run.x1 - run.x0 < 3) continue
      const pad = Math.round(hgt * 0.45)
      const X0 = Math.max(0, run.x0 - pad), Y0 = Math.max(0, run.y0 - pad)
      const W = Math.min(c.width, run.x1 + pad) - X0, H = Math.min(c.height, run.y1 + pad) - Y0
      const k = Math.max(1, Math.min(6, 56 / hgt))
      const src = ctx.getImageData(X0, Y0, W, H)
      const g = new Float32Array(W * H)
      for (let i = 0; i < W * H; i++) g[i] = 0.299 * src.data[i * 4] + 0.587 * src.data[i * 4 + 1] + 0.114 * src.data[i * 4 + 2]
      const sorted = Float32Array.from(g).sort()
      const lo = sorted[Math.floor(sorted.length * 0.01)], hi = sorted[Math.floor(sorted.length * 0.6)]
      if (hi - lo < 25) continue
      for (let i = 0; i < W * H; i++) {
        const v = Math.max(0, Math.min(255, ((g[i] - lo) / (hi - lo)) * 255))
        src.data[i * 4] = src.data[i * 4 + 1] = src.data[i * 4 + 2] = v
        src.data[i * 4 + 3] = 255
      }
      const small = document.createElement('canvas')
      small.width = W
      small.height = H
      small.getContext('2d')!.putImageData(src, 0, 0)
      const big = document.createElement('canvas')
      big.width = Math.round(W * k)
      big.height = Math.round(H * k)
      const bctx = big.getContext('2d')!
      bctx.imageSmoothingQuality = 'high'
      bctx.drawImage(small, 0, 0, big.width, big.height)
      // the marks on the line: full-height glyphs, decimal points (small, on the baseline) and a
      // middle dot ("4.3 × 3.45 m · 14.8 m²": what follows it is an area, cut it off)
      const marks = marksOf(bctx.getImageData(0, 0, big.width, big.height))
      const cut = marks.find((m) => m.kind === 'mid')
      if (cut) {
        bctx.fillStyle = '#fff'
        bctx.fillRect(cut.x0 - 2, 0, big.width, big.height)
      }
      const rr = await w.recognize(big, {}, { blocks: true })
      const ws = (rr.data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.flatMap((l) => l.words)))
      let text = ws.map((x) => x.text).join(' ').trim()
      // decimal points are the first thing small print loses: put them back where the page has them
      const seq = marks.filter((m) => m.kind !== 'mid' && (!cut || m.x0 < cut.x0))
      const chars = text.replace(/[\s.,]/g, '')
      const fixed = seq.filter((m) => m.kind === 'glyph').length === chars.length && seq.some((m) => m.kind === 'dot')
      if (fixed) {
        let i = 0, t = ''
        for (const m of seq) t += m.kind === 'dot' ? '.' : chars[i++]
        text = t
      }
      const conf = ws.length ? Math.min(...ws.map((x) => x.confidence)) : 0
      if (dbg) console.info(`OCRLINE ${text} (${Math.round(conf)})`)
      if (!ws.length) continue
      const box = toImg(run.x0, run.y0, run.x1, run.y1)
      // a size pair first: "4.3 × 3.45 m" (whatever follows, an area mostly, is left out)
      const flat = text.replace(/\s+/g, '').replace(/,/g, '.')
      const pair = /^(\d+(?:\.\d+)?)m?[x×](\d+(?:\.\d+)?)(c?m)?/.exec(flat)
      if (pair) {
        if (conf >= 20 || fixed) out.push({ text: `${pair[1]}×${pair[2]}${pair[3] ?? ''}`, box, conf, vertical: turn })
        continue
      }
      if (fixed) {
        const t = flat.replace(/^\.+|\.+$/g, '')
        if (/^\d+(?:\.\d+)?(?:c?m)?$/.test(t) && conf >= 30) out.push({ text: t, box, conf, vertical: turn })
        continue
      }
      // else single numbers, each at its own spot
      for (let i = 0; i < ws.length; i++) {
        let t = ws[i].text.trim().replace(/,/g, '.').replace(/^\.+|\.+$/g, '')
        if (/^m[\d²]/.test(ws[i + 1]?.text.trim() ?? '')) continue // an area
        if (/^\d+(?:\.\d+)?$/.test(t) && /^c?m$/.test(ws[i + 1]?.text.trim() ?? '')) t += ws[++i].text.trim()
        if (!/^\d+(?:\.\d+)?(?:c?m)?$/.test(t) || ws[i].confidence < 30) continue
        const b0 = ws[i].bbox
        out.push({ text: t, box: toImg(X0 + b0.x0 / k, Y0 + b0.y0 / k, X0 + b0.x1 / k, Y0 + b0.y1 / k), conf: ws[i].confidence, vertical: turn })
      }
    }
    onProgress?.(turn ? 1 : 0.5)
  }
  const text = { numbers: out, words: [...all, ...out], labels }
  last = { src: img.src, text }
  return text
}
