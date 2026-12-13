import { useState } from 'react'
import type { Plan } from '../../data/plan'
import { baseFloorId } from '../../project/pricing'
import { clientUrl, compactPlan } from '../../project/share'
import { uid, useApp } from '../../project/store'
import { STAGES, type FinishOption, type Professional, type Project, type ShareLink, type StageId } from '../../project/types'
import { accent, card, ghost, input } from '../Shell'

const DAY = 86_400_000

export function ShareTab({ project, plan, catalog, pro }: { project: Project; plan: Plan; catalog: FinishOption[]; pro: Professional }) {
  const hasFurniture = plan.furniture.length > 0
  const available = STAGES.filter((s) => s.id !== 'furniture' || hasFurniture)
  const [label, setLabel] = useState(project.client)
  const [days, setDays] = useState(14)
  const [stages, setStages] = useState<StageId[]>(available.map((s) => s.id))
  const [allowFinishes, setAllowFinishes] = useState(true)
  const openDefects = (project.defects ?? []).filter((d) => d.status !== 'verified')
  const [showDefects, setShowDefects] = useState(openDefects.length > 0)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState<string | null>(null)

  const create = async () => {
    setBusy(true)
    const id = uid()
    const expiresAt = Date.now() + days * DAY
    const url = await clientUrl({
      v: 1,
      projectId: project.id,
      linkId: id,
      projectName: project.name,
      // Logo and signature stay out: they'd make the link huge.
      pro: { name: pro.name, company: pro.company, phone: pro.phone },
      plan: compactPlan(plan),
      stages: STAGES.map((s) => s.id).filter((s) => stages.includes(s)),
      allowFinishes,
      catalog,
      selections: { floors: Object.fromEntries(plan.rooms.map((r) => [r.id, baseFloorId(project, r)])), wall: project.wallFinish },
      expiresAt,
      defects: showDefects ? compactPlan(openDefects.map(({ id, no, x, y, z, category, severity, status, text }) => ({ id, no, x, y, z, category, severity, status, text }))) : undefined,
    })
    const link: ShareLink = { id, label: label.trim() || 'Client', createdAt: Date.now(), expiresAt, stages, allowFinishes, revoked: false, url }
    useApp.getState().update(project.id, (p) => ({ ...p, links: [link, ...p.links] }))
    setBusy(false)
  }

  const copy = async (l: ShareLink) => {
    await navigator.clipboard?.writeText(l.url)
    setCopied(l.id)
    setTimeout(() => setCopied(null), 1500)
  }
  const revoke = (l: ShareLink) => useApp.getState().update(project.id, (p) => ({ ...p, links: p.links.map((x) => (x.id === l.id ? { ...x, revoked: true } : x)) }))
  const whatsapp = (l: ShareLink) =>
    `https://wa.me/?text=${encodeURIComponent(`Hi${l.label ? ' ' + l.label : ''}, here is the 3D walkthrough of "${project.name}". You can walk around the property and leave comments right where they apply: ${l.url}`)}`

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto max-w-3xl space-y-6 p-6">
        <div>
          <h2 className="text-xl font-semibold">Client link</h2>
          <p className="text-sm text-muted">The client opens it without signing up, walks the property, leaves comments on the spots themselves and picks finishes. Then they send the comments back to you in one tap.</p>
        </div>

        {!pro.name && (
          <div className="rounded-control bg-amber-50 p-3 text-sm text-amber-800">
            Add your name and phone in <a className="underline" href="#/settings">Settings</a> so the client sees who the link is from.
          </div>
        )}

        <div className={`${card} space-y-4 p-5`}>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="mb-1 block font-medium">Who is the link for</span>
              <input className={input} value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Client name" />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block font-medium">Valid for</span>
              <select className={input} value={days} onChange={(e) => setDays(+e.target.value)}>
                {[3, 7, 14, 30].map((d) => <option key={d} value={d}>{d} days</option>)}
              </select>
            </label>
          </div>
          <div className="text-sm">
            <span className="mb-1 block font-medium">Stages the client sees</span>
            <div className="flex flex-wrap gap-2">
              {available.map((s) => (
                <label key={s.id} className={`cursor-pointer rounded-control px-3 py-1.5 ring-1 ${stages.includes(s.id) ? 'bg-action-soft font-bold text-on-action-soft ring-action-soft' : 'ring-line'}`}>
                  <input type="checkbox" className="hidden" checked={stages.includes(s.id)} onChange={(e) => setStages(e.target.checked ? [...stages, s.id] : stages.filter((x) => x !== s.id))} />
                  {s.name}
                </label>
              ))}
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={allowFinishes} onChange={(e) => setAllowFinishes(e.target.checked)} />
            The client can pick finish upgrades from the catalog and see the added cost
          </label>
          {openDefects.length > 0 && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={showDefects} onChange={(e) => setShowDefects(e.target.checked)} />
              Show the client the {openDefects.length} open defects in the walkthrough (without photos)
            </label>
          )}
          <button className={accent} disabled={busy || !stages.length || !plan.walls.length} onClick={create}>
            {busy ? 'Creating…' : 'Create link'}
          </button>
          {!plan.walls.length && <div className="text-sm text-muted">Draw walls before you send a link.</div>}
        </div>

        <div className="space-y-3">
          {project.links.map((l) => {
            const expired = l.expiresAt < Date.now()
            const state = l.revoked ? 'Turned off' : expired ? 'Expired' : `Valid until ${new Date(l.expiresAt).toLocaleDateString('en-GB')}`
            return (
              <div key={l.id} className={`${card} p-4 ${l.revoked || expired ? 'opacity-60' : ''}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="font-semibold">{l.label}</div>
                  <span className="text-xs text-muted">{state}</span>
                  <span className="text-xs text-muted">· {l.stages.map((s) => STAGES.find((x) => x.id === s)?.name).join(', ')}</span>
                  {l.received && (
                    <span className="rounded-control bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700">
                      Received {l.received.count} comments · {new Date(l.received.at).toLocaleDateString('en-GB')}
                    </span>
                  )}
                </div>
                {!l.revoked && !expired && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button className={ghost} onClick={() => copy(l)}>{copied === l.id ? 'Copied ✓' : 'Copy link'}</button>
                    <a className={ghost} href={whatsapp(l)} target="_blank" rel="noreferrer">Send on WhatsApp</a>
                    <a className={ghost} href={l.url} target="_blank" rel="noreferrer">Preview as client</a>
                    <button className={`${ghost} text-critical`} onClick={() => revoke(l)}>Turn off link</button>
                  </div>
                )}
              </div>
            )
          })}
        </div>

        <p className="text-xs leading-relaxed text-muted">
          For now, data is saved on this device only. "Turn off" stops comments from this link being imported, but the client can still open the walkthrough until it expires.
        </p>
      </div>
    </div>
  )
}
