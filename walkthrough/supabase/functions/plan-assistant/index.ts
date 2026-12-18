// Plan assistant: turns a request ("4-room apartment with a balcony", "make the living room bigger"; Hebrew works too) into plan
// operations for the walkthrough app. Runs as a Supabase Edge Function so the Claude API key stays
// on the server; the browser only ever sees { reply, ops }.
//
// Also reads the size numbers written on a plan image (body.task = 'read-dimensions'), handwriting
// included, so the app can size a sketch to its written measurements.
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
const str = { anyOf: [{ type: 'string' }, { type: 'null' }] }
// Must match the app (src/assistant/catalog.ts, src/data/plan.ts, src/project/catalog.ts): the app rejects anything else.
const FURNITURE = ['sofa', 'sectional', 'armchair', 'pouf', 'coffeeTable', 'tvUnit', 'rug', 'sideboard', 'diningTable', 'chair', 'officeChair', 'island', 'counter', 'fridge', 'washer', 'bed', 'bunkBed', 'crib', 'nightstand', 'dresser', 'wardrobe', 'mirror', 'desk', 'bookcase', 'shelf', 'piano', 'lamp', 'floorLamp', 'plant', 'artwork', 'bathtub', 'vanity', 'toilet', 'bench', 'sunLounger', 'grill']
const NEAR = ['window', 'corner', 'center', 'wall', 'door']
const VIEWS = ['city', 'beach', 'sea', 'forest', 'mountains', 'desert', 'park', 'night-city']
const FLOORS = ['oak', 'oak-smoked', 'porcelain', 'porcelain-grey', 'terrazzo', 'tile', 'deck']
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
  {
    name: 'add_furniture',
    ...obj('Add furniture. The app finds a free spot itself (against a wall, clear of doors; chairs go around the table, nightstands beside the bed, a table lamp on a nightstand). room: a room name from the plan, or null to let the app pick a fitting room. color: a hex colour like #3e6aa8 or null. near: where in the room, or null. width/depth only for an unusual size, else null.', {
      item: { type: 'string', enum: FURNITURE },
      room: str,
      count: num,
      color: str,
      near: { anyOf: [{ type: 'string', enum: NEAR }, { type: 'null' }] },
      width: num,
      depth: num,
    }),
  },
  { name: 'remove_furniture', ...obj('Remove furniture. item "all" clears a room (or the whole plan with room null). count null = all matching pieces.', { item: { type: 'string', enum: [...FURNITURE, 'all'] }, room: str, count: num }) },
  { name: 'move_furniture', ...obj('Move a piece that is already in the plan: to another room (to_room) and/or to a spot in its room (near). room: where it is now, or null.', { item: { type: 'string', enum: FURNITURE }, room: str, to_room: str, near: { anyOf: [{ type: 'string', enum: NEAR }, { type: 'null' }] } }) },
  { name: 'color_furniture', ...obj('Recolour furniture already in the plan. color is a hex colour like #5f8a5a.', { item: { type: 'string', enum: [...FURNITURE, 'all'] }, room: str, color: { type: 'string' } }) },
  { name: 'furnish_room', ...obj('Replace the furniture of a room with a full, sensible set for its use. room "all" furnishes every room.', { room: { type: 'string' } }) },
  { name: 'set_outside', ...obj('Change what is seen through the windows.', { view: { type: 'string', enum: VIEWS } }) },
  { name: 'set_floor', ...obj('Change the floor finish. room null = all indoor rooms except bathrooms and balconies.', { material: { type: 'string', enum: FLOORS }, room: str }) },
  { name: 'set_wall_paint', ...obj('Paint all the walls. color is a hex colour like #a7b59b.', { color: { type: 'string' } }) },
]

const SYSTEM = `You are the plan assistant inside a web app for building inspectors and contractors in Israel. Users describe apartments or changes to the current floor plan, its furniture, finishes and the view outside; you change it by calling the tools, and the app redraws walls, doors, windows and furniture automatically.

How to work:
- Act on the request with the tools in the same answer. Several tool calls are fine; they run in order.
- Sizes are in meters (width = east-west, depth = north-south). Typical Israeli sizes: living room 5x4.2, kitchen 3x3, master bedroom 3.6x3.4, kids room 3x3, safe room (ממ"ד) 3x3, bathroom 2.2x2, balcony 4x2.
- Name rooms in the user's language. In English use plain names: Living room, Kitchen, Main bedroom, Kids room, Safe room, Bathroom, Balcony, Study.
- Room edits on a traced plan (generated=false) are limited to rename, remove and ceiling height. Say so plainly if asked for more. Furniture, the view outside, floors and wall paint work on every plan.
- Furniture: use add_furniture with the closest item from the list (a "couch" is sofa, a "bookshelf" is bookcase, a "TV" is tvUnit, a "bbq" is grill). For a set ("dining set", "home office") call it once per piece. For "furnish the bedroom" use furnish_room. Translate colour words to hex.
- The view outside: set_outside. Pick the closest of the views ("Tel Aviv beach" is beach, "Swiss Alps" is mountains, "Central Park" is park).
- If something isn't possible (no such item, a material the catalog lacks), do the closest thing and say what you substituted.
- If the request is unclear, make the most likely change and say what you assumed.
- Reply in the user's language (English by default), one or two short sentences, plain text, no markdown. Say what you changed, not how.`

type Turn = { role: 'user' | 'assistant'; text: string }

// ---------- reading the numbers on a plan image ----------

const READ_SYSTEM = `You read floor plans and hand sketches of apartments for an app that builds a 3D model at true size.
Find every number on the image that is a LENGTH: dimension-line numbers, numbers written along walls, and room sizes like "3.40 x 2.80".
Skip everything else: areas (m², מ"ר), dates, scales ("1:50"), drawing numbers, phone numbers, heights marked as such, door/window codes, grid letters.
For each length give the text exactly as written (keep "x" between two sizes), and a tight box around the written text in pixels of the image you were given (x0,y0 top-left, x1,y1 bottom-right), and whether it is written sideways (reading up or down the page).
Read handwriting carefully; if a digit is unclear give your best reading. Report through the tool only.`

const READ_TOOL = {
  name: 'report_numbers',
  description: 'Every length written on the plan, with where it is.',
  strict: true,
  input_schema: {
    type: 'object',
    properties: {
      numbers: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            text: { type: 'string' },
            x0: { type: 'number' },
            y0: { type: 'number' },
            x1: { type: 'number' },
            y1: { type: 'number' },
            sideways: { type: 'boolean' },
          },
          required: ['text', 'x0', 'y0', 'x1', 'y1', 'sideways'],
          additionalProperties: false,
        },
      },
    },
    required: ['numbers'],
    additionalProperties: false,
  },
}

async function readDimensions(body: { image?: unknown; w?: unknown; h?: unknown }) {
  const m = typeof body.image === 'string' ? /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(body.image) : null
  if (!m || m[2].length > 7_000_000) return json({ error: 'bad image' }, 400)
  try {
    const res = await client.beta.messages.create({
      model: 'claude-opus-5-5',
      max_tokens: 8000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: READ_SYSTEM,
      tools: [READ_TOOL] as Anthropic.Beta.BetaToolUnion[],
      tool_choice: { type: 'tool', name: 'report_numbers' },
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: m[1] as 'image/jpeg', data: m[2] } },
            { type: 'text', text: `The image is ${Number(body.w) || 0} x ${Number(body.h) || 0} pixels. List the lengths written on it.` },
          ],
        },
      ],
    })
    const use = res.content.find((b) => b.type === 'tool_use')
    const numbers = use && use.type === 'tool_use' ? ((use.input as { numbers?: unknown }).numbers ?? []) : []
    return json({ numbers })
  } catch (e) {
    console.error(e)
    const status = e instanceof Anthropic.APIError ? e.status ?? 502 : 502
    return json({ error: 'reader unavailable' }, status === 429 ? 429 : 502)
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)

  let body: { message?: unknown; plan?: unknown; history?: unknown; task?: unknown; image?: unknown; w?: unknown; h?: unknown }
  try {
    body = await req.json()
  } catch {
    return json({ error: 'bad json' }, 400)
  }
  if (body.task === 'read-dimensions') return readDimensions(body)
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
