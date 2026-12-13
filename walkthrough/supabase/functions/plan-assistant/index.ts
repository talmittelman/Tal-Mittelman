// Plan assistant: turns a request ("4-room apartment with a balcony", "make the living room bigger"; Hebrew works too) into plan
// operations for the walkthrough app. Runs as a Supabase Edge Function so the Claude API key stays
// on the server; the browser only ever sees { reply, ops }.
//
// Deploy:  supabase functions deploy plan-assistant
// Secret:  supabase secrets set ANTHROPIC_API_KEY=sk-ant-...
// Optional: supabase secrets set ALLOWED_ORIGIN=https://talmittelman.github.io
import Anthropic from 'npm:@anthropic-ai/sdk'

const client = new Anthropic() // reads ANTHROPIC_API_KEY
const ORIGIN = Deno.env.get('ALLOWED_ORIGIN') ?? '*'
const cors = {
  'access-control-allow-origin': ORIGIN,
  'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info',
  'access-control-allow-methods': 'POST, OPTIONS',
}

const num = { anyOf: [{ type: 'number' }, { type: 'null' }] }
const obj = (description: string, properties: Record<string, unknown>) => ({
  description,
  strict: true,
  input_schema: { type: 'object', properties, required: Object.keys(properties), additionalProperties: false },
})

// One tool per operation; Claude may call several in one answer, applied in order by the app.
const TOOLS = [
  {
    name: 'create_plan',
    ...obj(
      'Replace the whole plan with a new apartment. Give rooms_count for a standard Israeli apartment (counts living room + bedrooms incl. ממ"ד; 4.5 adds a study), or list rooms explicitly with sizes in meters. Leave the other field null.',
      {
        rooms_count: num,
        rooms: {
          anyOf: [
            {
              type: 'array',
              items: { type: 'object', properties: { name: { type: 'string' }, width: { type: 'number' }, depth: { type: 'number' } }, required: ['name', 'width', 'depth'], additionalProperties: false },
            },
            { type: 'null' },
          ],
        },
        balcony: { anyOf: [{ type: 'boolean' }, { type: 'null' }] },
      },
    ),
  },
  { name: 'add_room', ...obj('Add a room. Sizes in meters, null for a typical size.', { name: { type: 'string' }, width: num, depth: num }) },
  {
    name: 'resize_room',
    ...obj('Resize an existing room, named as in the plan. Use width/depth for an absolute size, scale for "bigger/smaller" (e.g. 1.25), or delta to add meters to the width. Null for unused fields.', {
      room: { type: 'string' },
      width: num,
      depth: num,
      scale: num,
      delta: num,
    }),
  },
  { name: 'remove_room', ...obj('Remove a room from the plan.', { room: { type: 'string' } }) },
  { name: 'rename_room', ...obj('Rename a room.', { room: { type: 'string' }, new_name: { type: 'string' } }) },
  { name: 'set_height', ...obj('Set the ceiling height of the whole plan, in meters.', { meters: { type: 'number' } }) },
]

const SYSTEM = `You are the plan assistant inside a web app for building inspectors and contractors in Israel. Users describe apartments or changes to the current floor plan; you change the plan by calling the tools, and the app redraws walls, doors, windows and furniture automatically.

How to work:
- Act on the request with the tools in the same answer. Several tool calls are fine; they run in order.
- Sizes are in meters (width = east-west, depth = north-south). Typical Israeli sizes: living room 5x4.2, kitchen 3x3, master bedroom 3.6x3.4, kids room 3x3, safe room (ממ"ד) 3x3, bathroom 2.2x2, balcony 4x2.
- Name rooms in the user's language. In English use plain names: Living room, Kitchen, Main bedroom, Kids room, Safe room, Bathroom, Balcony, Study.
- Edits on a traced plan (generated=false) are limited to rename, remove and ceiling height. Say so plainly if asked for more.
- If the request is unclear, make the most likely change and say what you assumed.
- Reply in the user's language (English by default), one or two short sentences, plain text, no markdown. Say what you changed, not how.`

type Turn = { role: 'user' | 'assistant'; text: string }

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)

  let body: { message?: unknown; plan?: unknown; history?: unknown }
  try {
    body = await req.json()
  } catch {
    return json({ error: 'bad json' }, 400)
  }
  const message = typeof body.message === 'string' ? body.message.slice(0, 1500) : ''
  if (!message.trim()) return json({ error: 'empty message' }, 400)
  const history = (Array.isArray(body.history) ? body.history : [])
    .filter((t): t is Turn => t && (t.role === 'user' || t.role === 'assistant') && typeof t.text === 'string')
    .slice(-8)

  // Earlier turns as plain text, then the current plan and request in the last user message.
  const messages: Anthropic.Beta.BetaMessageParam[] = []
  for (const t of history) {
    const last = messages.at(-1)
    if (last?.role === t.role) last.content += `\n${t.text.slice(0, 1500)}`
    else messages.push({ role: t.role, content: t.text.slice(0, 1500) })
  }
  if (messages[0]?.role === 'assistant') messages.shift()
  const now = `Current plan:\n${JSON.stringify(body.plan ?? {}).slice(0, 6000)}\n\nRequest:\n${message}`
  if (messages.at(-1)?.role === 'user') messages.at(-1)!.content += `\n\n${now}`
  else messages.push({ role: 'user', content: now })

  try {
    const res = await client.beta.messages.create({
      model: 'claude-opus-5-5',
      max_tokens: 8000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default', // a declined request is re-run on a fallback model inside the same call
      thinking: { type: 'adaptive' },
      output_config: { effort: 'low' }, // short mapping task: fast answers matter more than depth
      system: SYSTEM,
      tools: TOOLS as Anthropic.Beta.BetaToolUnion[],
      tool_choice: { type: 'auto' },
      messages,
    })

    if (res.stop_reason === 'refusal') return json({ reply: 'I can’t help with that request. Try phrasing it as a change to the plan.', ops: [] })
    if (res.stop_reason === 'max_tokens') return json({ reply: 'That request is too long. Try splitting it into a few short messages.', ops: [] })

    const reply = res.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join(' ').trim()
    const ops = res.content.flatMap((b) => (b.type === 'tool_use' ? [{ op: b.name, ...(b.input as Record<string, unknown>) }] : []))
    return json({ reply, ops })
  } catch (e) {
    console.error(e)
    const status = e instanceof Anthropic.APIError ? e.status ?? 502 : 502
    return json({ error: 'assistant unavailable' }, status === 429 ? 429 : 502)
  }
})

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...cors, 'content-type': 'application/json' } })
}
