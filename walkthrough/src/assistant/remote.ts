// Claude, through the project's own server function (supabase/functions/plan-assistant). The API
// key lives only on that server; the app sends the request text and a summary of the plan.
import type { Drawing } from '../editor/types'
import { FLOOR_IDS, FURNITURE_KINDS, NEARS, OUTSIDE_VIEWS, summarize, type Op } from './ops'

export interface AssistantConfig {
  url: string
  key: string
}

export interface Turn {
  role: 'user' | 'assistant'
  text: string
}

const OPS = new Set([
  'create_plan', 'add_room', 'resize_room', 'remove_room', 'rename_room', 'set_height',
  'add_furniture', 'remove_furniture', 'move_furniture', 'color_furniture', 'furnish_room', 'set_outside', 'set_floor', 'set_wall_paint',
])
const KINDS = new Set<string>(FURNITURE_KINDS)

/** Keep only well-formed operations: the server's answer is checked like any outside input. */
function clean(ops: unknown): Op[] {
  if (!Array.isArray(ops)) return []
  return ops.filter((o): o is Op => {
    if (!o || typeof o !== 'object' || !OPS.has((o as Op).op)) return false
    const x = o as Record<string, unknown>
    const num = (k: string) => x[k] == null || (typeof x[k] === 'number' && Number.isFinite(x[k]))
    const str = (k: string) => typeof x[k] === 'string' && (x[k] as string).length < 80
    const opt = (k: string) => x[k] == null || str(k)
    switch (x.op) {
      case 'create_plan':
        return num('rooms_count') && (x.rooms == null || (Array.isArray(x.rooms) && x.rooms.every((r) => r && typeof r.name === 'string' && typeof r.width === 'number' && typeof r.depth === 'number')))
      case 'add_room':
        return str('name') && num('width') && num('depth')
      case 'resize_room':
        return str('room') && num('width') && num('depth') && num('scale') && num('delta')
      case 'remove_room':
        return str('room')
      case 'rename_room':
        return str('room') && str('new_name')
      case 'set_height':
        return typeof x.meters === 'number'
      case 'add_furniture':
        return KINDS.has(x.item as string) && opt('room') && num('count') && opt('color') && (x.near == null || NEARS.includes(x.near as never)) && num('width') && num('depth')
      case 'remove_furniture':
        return (KINDS.has(x.item as string) || x.item === 'all') && opt('room') && num('count')
      case 'move_furniture':
        return KINDS.has(x.item as string) && opt('room') && opt('to_room') && (x.near == null || NEARS.includes(x.near as never))
      case 'color_furniture':
        return (KINDS.has(x.item as string) || x.item === 'all') && opt('room') && str('color')
      case 'furnish_room':
        return str('room')
      case 'set_outside':
        return OUTSIDE_VIEWS.includes(x.view as never)
      case 'set_floor':
        return FLOOR_IDS.includes(x.material as string) && opt('room')
      case 'set_wall_paint':
        return str('color')
    }
    return false
  })
}

export async function askClaude(cfg: AssistantConfig, message: string, drawing: Drawing, history: Turn[]): Promise<{ reply: string; ops: Op[] }> {
  const res = await fetch(cfg.url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${cfg.key}`, apikey: cfg.key },
    body: JSON.stringify({ message, plan: summarize(drawing), history: history.slice(-8) }),
    signal: AbortSignal.timeout(60000),
  })
  if (!res.ok) throw new Error(`Server returned ${res.status}`)
  const data = (await res.json()) as { reply?: unknown; ops?: unknown }
  return { reply: typeof data.reply === 'string' ? data.reply : '', ops: clean(data.ops) }
}
