// True-size bench: runs the plan reader + the size reader on a folder of images (Playwright).
// Start the app first (npm run dev), then: node run_measure.mjs DIR [name-filter]
// For each image writes OUTDIR/<name>.measure.json with, per reader, the px->meters maps:
//   guess   what the app did before (scale guessed from wall thickness / plan size)
//   ocr     numbers read in the browser (Tesseract)
//   exact   the numbers as written, at their exact spots (a perfect reader; needs <name>.truth.json with dims)
//   ai-sim  the same with the spots off by up to 2% of the page, the way a vision model places them
// Then: python3 score_measure.py DIR OUTDIR
import { chromium } from 'playwright'
import fs from 'fs'
import path from 'path'
const dir = process.argv[2] || './plans'
const only = process.argv[3]
const out = process.env.OUTDIR || './out-measure'; fs.mkdirSync(out, { recursive: true })
const readers = (process.env.READERS || 'guess,ocr,exact,ai-sim').split(',')
const browser = await chromium.launch()
const page = await browser.newPage()
page.on('console', (m) => { if (m.type() === 'error') console.log('  [page]', m.text().slice(0, 300)) })
await page.goto(process.env.APP || 'http://localhost:5173/', { waitUntil: 'load' })
const files = fs.readdirSync(dir).filter((f) => /\.(png|jpe?g)$/i.test(f) && (!only || f.includes(only))).sort()
for (const f of files) {
  const buf = fs.readFileSync(path.join(dir, f))
  const tp = path.join(dir, f.replace(/\.\w+$/, '.truth.json'))
  const truth = fs.existsSync(tp) ? JSON.parse(fs.readFileSync(tp, 'utf8')) : null
  const src = `data:image/${f.endsWith('png') ? 'png' : 'jpeg'};base64,${buf.toString('base64')}`
  const t0 = Date.now()
  const res = await page.evaluate(async ({ src, truth, readers }) => {
    const el = new Image(); el.src = src; await el.decode()
    const { detectPlan } = await import('/src/editor/detect.ts')
    const { emptyDrawing } = await import('/src/editor/types.ts')
    const M = await import('/src/editor/measure.ts')
    const base = { ...emptyDrawing(), image: { src, w: el.naturalWidth, h: el.naturalHeight } }
    let det
    try { det = await detectPlan(base) } catch (e) { det = { drawing: base, rooms: 0, walls: 0 } }
    const d = det.drawing
    const out = { angle: det.angle || 0, size: [el.naturalWidth, el.naturalHeight], walls: det.walls, rooms: det.rooms, readers: {} }
    const lin = (r) => ({ x: { px: [], m: [], r }, y: { px: [], m: [], r } })
    // seeded jitter, same every run
    let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    const truthWords = (jit) => {
      if (!truth?.dims) return []
      const W = Math.max(...out.size)
      const groups = new Map()
      for (const dm of truth.dims) { const k = dm.at_px.join(','); groups.set(k, [...(groups.get(k) || []), dm]) }
      return [...groups.values()].map((g) => {
        const text = g.length === 2 ? `${g[0].text}x${g[1].text}` : g[0].text
        const vertical = g.length === 1 && g[0].axis === 'y' && !(truth.style?.modes || []).every((m) => m === 'room')
        const hgt = truth.text_px || W * 0.012, len = hgt * 0.5 * text.length
        const j = () => (jit ? (rnd() * 2 - 1) * 0.02 * W : 0)
        // the reader works on the straightened copy: move the spot there too
        let [x, y] = g[0].at_px
        if (out.angle) { const cx = out.size[0] / 2, cy = out.size[1] / 2, c = Math.cos(-out.angle), s = Math.sin(-out.angle); [x, y] = [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c] }
        x += j(); y += j()
        const box = vertical ? { x0: x - hgt / 2, x1: x + hgt / 2, y0: y - len / 2, y1: y + len / 2 } : { x0: x - len / 2, x1: x + len / 2, y0: y - hgt / 2, y1: y + hgt / 2 }
        return { text, box, conf: 99, vertical }
      })
    }
    for (const rd of readers) {
      const t = Date.now()
      if (rd === 'guess') { out.readers.guess = { map: lin(d.metersPerPx), n: 0, used: 0 }; continue }
      if ((rd === 'exact' || rd === 'ai-sim') && !truth?.dims) continue
      if (rd === 'ocr') {
        const { readPlan } = await import('/src/editor/readPlan.ts')
        const full = await readPlan(base)
        const f = full.fit, ok = full.drawing.measure?.source === 'dims'
        out.readers.ocr = { map: ok ? { x: f.x, y: f.y } : lin(full.detect.drawing.metersPerPx), n: full.drawing.measure?.count ?? 0, used: ok ? f.used.length : 0, warped: f?.warped, unit: f?.unit, ms: Date.now() - t }
        continue
      }
      const words = truthWords(rd === 'ai-sim')
      const r = await M.measurePlan(d, { words, sketch: !!det.sketch })
      const f = r.fit
      out.readers[rd] = {
        map: r.drawing.measure?.source === 'dims' ? { x: f.x, y: f.y } : lin(d.metersPerPx),
        n: r.readings.length, used: r.drawing.measure?.source === 'dims' ? f.used.length : 0, warped: f?.warped, unit: f?.unit, ms: Date.now() - t,
        words: rd === 'ocr' ? r.words.map((w) => w.text + (w.vertical ? '|' : '')) : undefined,
        readings: r.readings.map((q) => [q.axis, Math.round(q.a), Math.round(q.b), q.text, q.how]),
      }
    }
    return out
  }, { src, truth, readers }).catch((e) => ({ error: String(e) }))
  if (res.error) { console.log(f, 'ERROR', res.error); continue }
  fs.writeFileSync(path.join(out, f.replace(/\.\w+$/, '.measure.json')), JSON.stringify(res))
  console.log(f, Date.now() - t0, 'ms', Object.entries(res.readers).map(([k, v]) => `${k}:${v.used}/${v.n}${v.warped ? 'W' : ''}`).join(' '))
}
await browser.close()
