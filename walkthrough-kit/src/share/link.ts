import { STAGES, isStage, type Stage } from '../stages'
import { decodeToken, encodeToken } from './codec'

/** What a client receives. `model` is whatever the walkthrough app needs to rebuild the scene. */
export interface SharedProject<M = unknown> {
  v: 1
  projectId: string
  name: string
  /** Stages the client may switch between. */
  stages: Stage[]
  /** Stage the walkthrough opens on. */
  openOn: Stage
  /** ISO date after which the link refuses to open. Soft limit: see README. */
  expires?: string
  model: M
}

export interface ShareOptions {
  stages?: Stage[]
  openOn?: Stage
  password?: string
  expiresInDays?: number
}

const HASH_KEY = 'share='

export async function buildShareLink<M>(
  project: { id: string; name: string; model: M },
  opts: ShareOptions = {},
  baseUrl = location.origin + location.pathname,
): Promise<string> {
  const stages = STAGES.filter((s) => (opts.stages ?? STAGES).includes(s))
  const payload: SharedProject<M> = {
    v: 1,
    projectId: project.id,
    name: project.name,
    stages,
    openOn: opts.openOn && stages.includes(opts.openOn) ? opts.openOn : stages[stages.length - 1],
    expires: opts.expiresInDays
      ? new Date(Date.now() + opts.expiresInDays * 86_400_000).toISOString()
      : undefined,
    model: project.model,
  }
  const token = await encodeToken(payload, opts.password || undefined)
  return `${baseUrl}#${HASH_KEY}${token}`
}

/** The token in the current URL, or null when this is not a share link. */
export function readShareToken(hash = location.hash): string | null {
  const h = hash.replace(/^#/, '')
  return h.startsWith(HASH_KEY) ? h.slice(HASH_KEY.length) : null
}

export class ExpiredLinkError extends Error {
  constructor() {
    super('link expired')
  }
}

export async function openShareToken<M>(token: string, password?: string): Promise<SharedProject<M>> {
  const p = await decodeToken<SharedProject<M>>(token, password)
  if (p.v !== 1 || !Array.isArray(p.stages) || !p.stages.every(isStage)) throw new Error('bad share link')
  if (p.expires && Date.now() > Date.parse(p.expires)) throw new ExpiredLinkError()
  return p
}
