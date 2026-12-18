// "Present to your client" as a dialog over the planner (Figma "Present to client (dialog)"):
// who it is for, how long it works, which options they see and what they may do. Then the link.
import { useState } from 'react'
import { drawingToPlan } from '../../project/convert'
import { activeOf, optionsOf } from '../../project/options'
import { baseFloorId } from '../../project/pricing'
import { clientUrl, compactPlan } from '../../project/share'
import { uid, useApp } from '../../project/store'
import { STAGES, type ClientPayload, type FinishOption, type Professional, type Project, type ShareLink } from '../../project/types'

const DAY = 86_400_000
const field = 'h-12 w-full rounded-control bg-surface px-3 text-base outline-none ring-1 ring-inset ring-line-strong focus:ring-2 focus:ring-focus'
const label = 'mb-1.5 block text-sm font-bold'
const btn = 'inline-flex h-12 items-center justify-center rounded-button px-4 text-sm font-bold transition-colors disabled:opacity-40'

export function PresentDialog({ project, catalog, pro, onClose }: { project: Project; catalog: FinishOption[]; pro: Professional; onClose: () => void }) {
  const options = optionsOf(project)
  const [who, setWho] = useState(project.client)
  const [days, setDays] = useState(14)
  const [shown, setShown] = useState<string[]>(options.map((o) => o.id))
  const [comments, setComments] = useState(true)
  const [finishes, setFinishes] = useState(true)
  const [busy, setBusy] = useState(false)
  const [link, setLink] = useState<ShareLink | null>(null)
  const [copied, setCopied] = useState(false)
  const picked = options.filter((o) => shown.includes(o.id))
  const ready = picked.length > 0 && picked.every((o) => o.drawing.walls.length > 0)

  const payload = (id: string, expiresAt: number): ClientPayload => {
    const plans = picked.map((o) => ({ id: o.id, name: o.name, plan: compactPlan(drawingToPlan(o.drawing, project.name)) }))
    const first = plans.find((x) => x.id === activeOf(project)) ?? plans[0]
    return {
      v: 1,
      projectId: project.id,
      linkId: id,
      projectName: project.name,
      // Logo and signature stay out: they'd make the link huge.
      pro: { name: pro.name, company: pro.company, phone: pro.phone },
      plan: first.plan,
      options: plans.length > 1 ? [first, ...plans.filter((x) => x !== first)] : undefined,
      stages: STAGES.map((s) => s.id).filter((s) => s !== 'furniture' || first.plan.furniture.length > 0),
      allowFinishes: finishes,
      allowComments: comments,
      catalog,
      selections: { floors: Object.fromEntries(first.plan.rooms.map((r) => [r.id, baseFloorId(project, r)])), wall: project.wallFinish },
      expiresAt,
    }
  }

  const create = async () => {
    setBusy(true)
    const id = uid()
    const expiresAt = Date.now() + days * DAY
    const p = payload(id, expiresAt)
    const url = await clientUrl(p)
    const l: ShareLink = { id, label: who.trim() || 'Client', createdAt: Date.now(), expiresAt, stages: p.stages, allowFinishes: finishes, revoked: false, url }
    useApp.getState().update(project.id, (q) => ({ ...q, links: [l, ...q.links], client: q.client || who.trim() }))
    setLink(l)
    setBusy(false)
  }
  const preview = async () => window.open(await clientUrl(payload('preview', Date.now() + DAY)), '_blank', 'noreferrer')
  const copy = async () => {
    if (!link) return
    await navigator.clipboard?.writeText(link.url)
    setCopied(true)
  }
  const whatsapp = (l: ShareLink) => `https://wa.me/?text=${encodeURIComponent(`Hi${l.label ? ' ' + l.label : ''}, here is the design for "${project.name}" in 3D. Walk through it and leave comments right where they apply: ${l.url}`)}`

  const toggle = (id: string) => setShown(shown.includes(id) ? shown.filter((x) => x !== id) : [...shown, id])
  const check = (on: boolean, set: ((v: boolean) => void) | null, text: string, soon?: boolean) => (
    <label className={`flex items-center gap-2.5 text-[15px] ${soon ? 'text-muted' : 'cursor-pointer'}`}>
      <input type="checkbox" checked={on} disabled={!set} onChange={(e) => set?.(e.target.checked)} className="peer sr-only" />
      <span aria-hidden className={`grid size-5 place-items-center rounded-full ring-1 ring-inset peer-focus-visible:ring-2 peer-focus-visible:ring-focus ${on ? 'bg-action text-on-action ring-action' : 'ring-line-strong'}`}>
        {on && (
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M2.5 6.2 5 8.5l4.5-5" />
          </svg>
        )}
      </span>
      {text}
      {soon && <span className="rounded-pill bg-panel px-2 py-0.5 text-[11px] font-bold">Soon</span>}
    </label>
  )

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-[rgb(26_28_30/0.35)] p-3" onPointerDown={(e) => e.target === e.currentTarget && onClose()} role="dialog" aria-modal="true" aria-labelledby="present-title" dir="ltr">
      <div className="max-h-full w-full max-w-[560px] overflow-y-auto rounded-sheet bg-surface p-7 shadow-[0_30px_80px_-20px_rgb(26_28_30/0.5)]" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
        <h2 id="present-title" className="font-display text-[1.75rem] font-semibold leading-tight">
          Present to your client
        </h2>
        <p className="mt-1 text-[15px] leading-relaxed text-muted">They open the link without signing up, walk through the options you pick, leave comments on the spot and send them back to you.</p>

        {!link ? (
          <>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <label>
                <span className={label}>Who is it for</span>
                <input autoFocus className={field} value={who} onChange={(e) => setWho(e.target.value)} placeholder="The Levy family" />
              </label>
              <label>
                <span className={label}>Valid for</span>
                <select className={field} value={days} onChange={(e) => setDays(+e.target.value)}>
                  {[3, 7, 14, 30].map((d) => (
                    <option key={d} value={d}>
                      {d} days
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="mt-5">
              <span className={label}>Options to show</span>
              <div className="flex flex-wrap gap-2">
                {options.map((o) => (
                  <button key={o.id} type="button" aria-pressed={shown.includes(o.id)} onClick={() => toggle(o.id)} className={`h-9 rounded-control px-3 text-sm ring-1 ring-inset ${shown.includes(o.id) ? 'bg-action-soft font-bold text-on-action-soft ring-action-soft' : 'ring-line-strong hover:bg-panel'}`}>
                    {o.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-5 space-y-2.5">
              <span className={label}>The client can</span>
              {check(comments, setComments, 'Leave comments on the spot')}
              {check(finishes, setFinishes, 'Swap finishes from your list and see the price')}
              {check(false, null, 'Approve an option and sign off', true)}
              {check(false, null, 'See prices per item', true)}
            </div>

            {!pro.name && (
              <p className="mt-4 rounded-control bg-panel p-3 text-sm">
                Add your name and phone in{' '}
                <a className="font-bold underline" href="#/settings">
                  Settings
                </a>{' '}
                so the client sees who the link is from.
              </p>
            )}
            {!ready && <p className="mt-4 text-sm text-critical">{picked.length ? 'Each option you show needs walls first.' : 'Pick at least one option.'}</p>}

            <div className="mt-6 flex flex-wrap justify-end gap-2">
              <button className={`${btn} ring-1 ring-inset ring-line-strong hover:bg-panel`} disabled={!ready} onClick={preview}>
                Preview as client
              </button>
              <button className={`${btn} bg-action text-on-action hover:bg-action-hover`} disabled={busy || !ready} onClick={create}>
                {busy ? 'Creating…' : 'Create link'}
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="mt-5 rounded-button bg-action-soft p-4 text-sm text-on-action-soft">
              <b>Link ready for {link.label}.</b> It works until {new Date(link.expiresAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}. Their comments come back to Feedback.
            </div>
            <input readOnly value={link.url} onFocus={(e) => e.target.select()} className={`${field} mt-3 text-sm text-muted`} />
            <div className="mt-6 flex flex-wrap justify-end gap-2">
              <a className={`${btn} ring-1 ring-inset ring-line-strong hover:bg-panel`} href={link.url} target="_blank" rel="noreferrer">
                Preview as client
              </a>
              <a className={`${btn} ring-1 ring-inset ring-line-strong hover:bg-panel`} href={whatsapp(link)} target="_blank" rel="noreferrer">
                Send on WhatsApp
              </a>
              <button className={`${btn} bg-action text-on-action hover:bg-action-hover`} onClick={copy}>
                {copied ? 'Copied ✓' : 'Copy link'}
              </button>
            </div>
          </>
        )}
        <button onClick={onClose} className="sr-only focus:not-sr-only">
          Close
        </button>
      </div>
    </div>
  )
}
