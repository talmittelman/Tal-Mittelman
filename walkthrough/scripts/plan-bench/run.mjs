// Run the app's plan reader on a folder of plan images in a real browser (Playwright).
// Start the app first (npm run dev), then: node run.mjs DIR [name-filter]
// Writes <name>.json (the drawing read) and <name>.overlay.png (red walls, green doors, blue windows).
// FORCE=drawn|sketch picks one reader; APP=url points at another dev server.
import { chromium } from 'playwright'
import fs from 'fs'
import path from 'path'
const dir = process.argv[2] || './plans'
const only = process.argv[3]
const out = process.env.OUTDIR || './out'; fs.mkdirSync(out, { recursive: true })
const browser = await chromium.launch()
const page = await browser.newPage()
page.on('console', (m) => { if (m.type() === 'error' || m.text().startsWith('detect')) console.log('  [page]', m.text().slice(0, 300)) })
await page.goto(process.env.APP || 'http://localhost:5173/', { waitUntil: 'load' })
if (process.env.DEBUG) { await page.evaluate(() => localStorage.setItem('detect-debug', '1')); await page.reload({ waitUntil: 'load' }) }
if (process.env.FORCE) await page.evaluate((f) => localStorage.setItem('detect-force', f), process.env.FORCE)
const files = fs.readdirSync(dir).filter((f) => /\.(png|jpe?g)$/i.test(f) && (!only || f.includes(only))).sort()
const summary = {}
for (const f of files) {
  const buf = fs.readFileSync(path.join(dir, f))
  const src = `data:image/${f.endsWith('png') ? 'png' : 'jpeg'};base64,${buf.toString('base64')}`
  const t0 = Date.now()
  const res = await page.evaluate(async ({ src, NOTEXT }) => {
    const el = new Image(); el.src = src; await el.decode()
    const { readPlan } = await import('/src/editor/readPlan.ts')
    const { emptyDrawing } = await import('/src/editor/types.ts')
    const base = { ...emptyDrawing(), image: { src, w: el.naturalWidth, h: el.naturalHeight } }
    const full = await readPlan(base, { noText: NOTEXT })
    const r = full.detect
    const d = r.drawing
    const fin = full.drawing
    // overlay
    const S = Math.min(1, 1600 / Math.max(el.naturalWidth, el.naturalHeight))
    const c = document.createElement('canvas'); c.width = Math.round(el.naturalWidth * S); c.height = Math.round(el.naturalHeight * S)
    const ctx = c.getContext('2d')
    const bg = new Image(); bg.src = d.image.src; await bg.decode()
    ctx.globalAlpha = 0.35; ctx.drawImage(bg, 0, 0, c.width, c.height); ctx.globalAlpha = 1
    for (const rm of d.rooms) { ctx.strokeStyle = 'rgba(160,0,200,.7)'; ctx.setLineDash([6, 4]); ctx.lineWidth = 2; ctx.strokeRect(rm.a.x * S, rm.a.y * S, (rm.b.x - rm.a.x) * S, (rm.b.y - rm.a.y) * S) }
    ctx.setLineDash([])
    for (const w of d.walls) {
      const px = Math.max(2, (w.thickness / d.metersPerPx) * S)
      ctx.strokeStyle = 'rgba(220,0,0,.75)'; ctx.lineWidth = px; ctx.lineCap = 'butt'
      ctx.beginPath(); ctx.moveTo(w.a.x * S, w.a.y * S); ctx.lineTo(w.b.x * S, w.b.y * S); ctx.stroke()
      for (const o of d.openings.filter((o) => o.wallId === w.id)) {
        const len = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y), half = o.width / d.metersPerPx / 2 / len
        const p = (t) => ({ x: (w.a.x + (w.b.x - w.a.x) * t) * S, y: (w.a.y + (w.b.y - w.a.y) * t) * S })
        const q0 = p(o.t - half), q1 = p(o.t + half)
        ctx.strokeStyle = o.kind === 'door' ? 'rgba(0,170,0,.95)' : 'rgba(0,90,255,.95)'; ctx.lineWidth = px + 4
        ctx.beginPath(); ctx.moveTo(q0.x, q0.y); ctx.lineTo(q1.x, q1.y); ctx.stroke()
      }
    }
    const W = (dd) => { const xs = dd.walls.flatMap((w) => [w.a.x, w.b.x]), ys = dd.walls.flatMap((w) => [w.a.y, w.b.y]); return [((Math.max(...xs) - Math.min(...xs)) * dd.metersPerPx).toFixed(2), ((Math.max(...ys) - Math.min(...ys)) * dd.metersPerPx).toFixed(2)] }
    for (const rm of d.rooms) { ctx.fillStyle = 'rgba(120,0,160,1)'; ctx.font = '13px sans-serif'; const fr = fin.rooms[d.rooms.indexOf(rm)]; ctx.fillText(`${fr?.name ?? ''} ${fr ? (Math.abs(fr.b.x - fr.a.x) * fin.metersPerPx).toFixed(2) + '×' + (Math.abs(fr.b.y - fr.a.y) * fin.metersPerPx).toFixed(2) : ''}`, rm.a.x * S + 4, rm.a.y * S + 14) }
    return { measure: fin.measure, size: W(fin), names: fin.rooms.map((x) => x.name), walls: r.walls, doors: r.doors, windows: r.windows, rooms: r.rooms, mpp: d.metersPerPx, png: c.toDataURL('image/png'), drawing: { ...d, image: null } }
  }, { src, NOTEXT: !!process.env.NOTEXT }).catch((e) => ({ error: String(e) }))
  if (res.error) { console.log(f, 'ERROR', res.error); continue }
  fs.writeFileSync(path.join(out, f.replace(/\.\w+$/, '.overlay.png')), Buffer.from(res.png.split(',')[1], 'base64'))
  fs.writeFileSync(path.join(out, f.replace(/\.\w+$/, '.json')), JSON.stringify(res.drawing))
  summary[f] = { measure: res.measure, size: res.size, names: res.names, walls: res.walls, doors: res.doors, windows: res.windows, rooms: res.rooms, ms: Date.now() - t0 }
  console.log(f, JSON.stringify(summary[f]))
}
await browser.close()
