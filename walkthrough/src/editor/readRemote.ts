// Claude reads the numbers on a plan (handwriting too), through the project's own server
// function (supabase/functions/plan-assistant, task "read-dimensions"). The API key stays on the
// server. Answers come back as words with boxes, like the browser reader's, and go through the
// same pairing and checks (measure.ts), so a misread number is dropped like any other.
import type { AssistantConfig } from '../assistant/remote'
import type { Word } from './ocr'
import type { PlanImage } from './types'

const SEND = 2000 // px, long side of the copy sent

async function jpeg(img: PlanImage) {
  const el = new Image()
  el.src = img.src
  await el.decode()
  const s = Math.min(1, SEND / Math.max(img.w, img.h))
  const c = document.createElement('canvas')
  c.width = Math.round(img.w * s)
  c.height = Math.round(img.h * s)
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, c.width, c.height)
  ctx.drawImage(el, 0, 0, c.width, c.height)
  return { src: c.toDataURL('image/jpeg', 0.9), w: c.width, h: c.height, s }
}

export async function readNumbersWithClaude(cfg: AssistantConfig, img: PlanImage): Promise<Word[]> {
  const sent = await jpeg(img)
  const res = await fetch(cfg.url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${cfg.key}`, apikey: cfg.key },
    body: JSON.stringify({ task: 'read-dimensions', image: sent.src, w: sent.w, h: sent.h }),
    signal: AbortSignal.timeout(90000),
  })
  if (!res.ok) throw new Error(`Server returned ${res.status}`)
  const data = (await res.json()) as { numbers?: unknown }
  const list = Array.isArray(data.numbers) ? data.numbers : []
  const out: Word[] = []
  for (const n of list) {
    if (!n || typeof n !== 'object') continue
    const { text, x0, y0, x1, y1, sideways } = n as Record<string, unknown>
    if (typeof text !== 'string' || text.length > 24 || ![x0, y0, x1, y1].every((v) => typeof v === 'number' && Number.isFinite(v))) continue
    const k = 1 / sent.s
    out.push({
      // "3,40" and spaces around "x" are tidied the same way as the browser reader's output
      text: text.replace(/\s+/g, '').replace(/[×*]/g, 'x'),
      box: { x0: Math.min(x0 as number, x1 as number) * k, y0: Math.min(y0 as number, y1 as number) * k, x1: Math.max(x0 as number, x1 as number) * k, y1: Math.max(y0 as number, y1 as number) * k },
      conf: 90,
      vertical: !!sideways,
    })
  }
  return out
}
