// Pack a project into a URL-safe string, optionally locked with a password.
//
// Why encryption and not a login screen: the app is hosted as static files (GitHub Pages),
// so there is no server to check a password, and shotbox's Basic-auth middleware can't run.
// A screen that only hides the model would be bypassed by opening dev tools. Instead the
// project is encrypted with a key derived from the password (PBKDF2 + AES-GCM, WebCrypto),
// so without the password the link holds nothing readable.
//
// Data lives in the URL fragment (#...), which browsers never send to a server.

const PBKDF2_ITERATIONS = 250_000
const enc = new TextEncoder()
const dec = new TextDecoder()

function toBase64Url(bytes: Uint8Array): string {
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/')
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4))
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

async function pipe(bytes: Uint8Array<ArrayBuffer>, stream: CompressionStream | DecompressionStream) {
  const res = new Response(new Blob([bytes]).stream().pipeThrough(stream))
  return new Uint8Array(await res.arrayBuffer())
}

const compress = (b: Uint8Array<ArrayBuffer>) => pipe(b, new CompressionStream('deflate-raw'))
const decompress = (b: Uint8Array<ArrayBuffer>) => pipe(b, new DecompressionStream('deflate-raw'))

async function deriveKey(password: string, salt: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

export class WrongPasswordError extends Error {
  constructor() {
    super('wrong password')
  }
}

/** Token format: "p.<data>" for an open link, "e.<data>" for a password-locked one. */
export async function encodeToken(value: unknown, password?: string): Promise<string> {
  const packed = await compress(enc.encode(JSON.stringify(value)))
  if (!password) return 'p.' + toBase64Url(packed)

  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await deriveKey(password, salt)
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, packed))
  const out = new Uint8Array(salt.length + iv.length + cipher.length)
  out.set(salt, 0)
  out.set(iv, salt.length)
  out.set(cipher, salt.length + iv.length)
  return 'e.' + toBase64Url(out)
}

export function isLocked(token: string): boolean {
  return token.startsWith('e.')
}

export async function decodeToken<T>(token: string, password?: string): Promise<T> {
  const [kind, data] = [token.slice(0, 1), token.slice(2)]
  let packed = fromBase64Url(data)
  if (kind === 'e') {
    if (!password) throw new WrongPasswordError()
    const salt = packed.slice(0, 16)
    const iv = packed.slice(16, 28)
    const key = await deriveKey(password, salt)
    try {
      packed = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, packed.slice(28)))
    } catch {
      throw new WrongPasswordError()
    }
  } else if (kind !== 'p') {
    throw new Error('unknown share token')
  }
  return JSON.parse(dec.decode(await decompress(packed))) as T
}
