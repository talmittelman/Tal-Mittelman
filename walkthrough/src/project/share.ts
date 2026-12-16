// Client links without a server: the payload is JSON, deflate-compressed, base64url-encoded and put
// in the URL *fragment* (#…), which browsers never send to the server. Works from static hosting on
// any device. Limits (documented in the UI): the link can't truly be revoked or made single-use —
// expiry is checked in the client's browser. Supabase will replace this with a short id.
import type { ClientPayload, ReturnPayload } from './types'

async function pack(obj: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(obj))
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'))
  const buf = new Uint8Array(await new Response(stream).arrayBuffer())
  let bin = ''
  for (const b of buf) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function unpack<T>(s: string): Promise<T> {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/')
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4))
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0))
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  return JSON.parse(await new Response(stream).text()) as T
}

const base = () => `${location.origin}${location.pathname}`

export const clientUrl = async (p: ClientPayload) => `${base()}#/c/${await pack(p)}`
export const returnUrl = async (p: ReturnPayload) => `${base()}#/r/${await pack(p)}`
export const readClient = (s: string) => unpack<ClientPayload>(s)
export const readReturn = (s: string) => unpack<ReturnPayload>(s)

/** Rounds plan numbers to cm so links stay short. */
export function compactPlan<T>(plan: T): T {
  return JSON.parse(JSON.stringify(plan, (_, v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v)))
}
