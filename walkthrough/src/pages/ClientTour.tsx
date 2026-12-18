// What the client sees when opening the link: the tour, pins, finishes picker, and "send to the
// professional". Their work is kept in this browser per link, so closing the tab loses nothing.
import { useEffect, useMemo, useState } from 'react'
import type { Room } from '../data/plan'
import { ils } from '../project/catalog'
import { roomArea } from '../project/convert'
import { findOption, upgradeCost } from '../project/pricing'
import { readClient, returnUrl } from '../project/share'
import { uid } from '../project/store'
import { PRO_FALLBACK, type ClientPayload, type PinComment, type Selections, type StageId } from '../project/types'
import { TourView } from '../tour/TourView'
import { StartOverlay } from '../ui/StartOverlay'

interface Draft {
  name: string
  comments: PinComment[]
  selections: Selections
}

const pill = 'pointer-events-auto rounded-full border border-white/20 bg-black/55 px-3 py-1.5 text-sm text-white shadow-lg backdrop-blur-md hover:bg-black/70'

export function ClientTour({ data }: { data: string }) {
  const [payload, setPayload] = useState<ClientPayload | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    readClient(data).then(setPayload, () => setError('The link didn’t open, probably because it was cut off when copied. Ask your designer to send it again.'))
  }, [data])

  if (error) return <Message text={error} />
  if (!payload) return <Message text="Loading the walkthrough…" />
  if (payload.expiresAt < Date.now()) return <Message text={`This link expired on ${new Date(payload.expiresAt).toLocaleDateString('en-GB')}. Ask ${payload.pro.name || PRO_FALLBACK} for a new one.`} />
  return <Tour p={payload} />
}

function Message({ text }: { text: string }) {
  return (
    <div className="grid h-full place-items-center bg-[#101418] p-8 text-center text-white" dir="ltr">
      <p className="max-w-sm text-lg">{text}</p>
    </div>
  )
}

function Tour({ p }: { p: ClientPayload }) {
  const key = `client-draft:${p.linkId}`
  const [draft, setDraft] = useState<Draft>(() => {
    try {
      const saved = localStorage.getItem(key)
      if (saved) return JSON.parse(saved) as Draft
    } catch {
      /* ignore */
    }
    return { name: '', comments: [], selections: p.selections }
  })
  useEffect(() => localStorage.setItem(key, JSON.stringify(draft)), [key, draft])

  const [stage, setStage] = useState<StageId>(p.stages.includes('finish') ? 'finish' : p.stages[p.stages.length - 1])
  // Several design options: the client switches between them; each comment remembers which one it was on.
  const [optionId, setOptionId] = useState(p.options?.[0]?.id)
  const plan = p.options?.find((o) => o.id === optionId)?.plan ?? p.plan
  const [panel, setPanel] = useState<'none' | 'finishes' | 'send'>('none')
  const floorOf = useMemo(() => (r: Room) => findOption(p.catalog, draft.selections.floors[r.id] ?? r.finish ?? r.floor), [p.catalog, draft.selections])
  const wallColor = findOption(p.catalog, draft.selections.wall)?.color ?? '#efebe4'
  const cost = upgradeCost(plan, p.catalog, draft.selections)
  const from = p.pro.name ? `${p.pro.name}${p.pro.company ? ` · ${p.pro.company}` : ''}` : PRO_FALLBACK

  return (
    <div className="h-full">
      <TourView
        plan={plan}
        title={p.options ? `${p.projectName} · ${p.options.find((o) => o.id === optionId)?.name}` : p.projectName}
        corner={
          p.options && (
            <div className="pointer-events-auto flex gap-0.5 rounded-button border border-line bg-surface/95 p-1 shadow-sm" role="tablist" aria-label="Design option">
              {p.options.map((o) => (
                <button key={o.id} role="tab" aria-selected={o.id === optionId} onClick={() => setOptionId(o.id)} className={`rounded-[8px] px-3 py-1.5 text-sm ${o.id === optionId ? 'bg-action font-bold text-on-action' : 'text-muted hover:text-ink'}`}>
                  {o.name}
                </button>
              ))}
            </div>
          )
        }
        stage={stage}
        stages={p.stages}
        onStage={setStage}
        floorOf={floorOf}
        wallColor={wallColor}
        pins={draft.comments.filter((c) => !p.options || (c.option ?? p.options[0].id) === optionId)}
        onComment={p.allowComments === false ? undefined : (c) => setDraft((d) => ({ ...d, comments: [...d.comments, { ...c, id: uid(), stage, author: 'client', authorName: d.name || undefined, createdAt: Date.now(), status: 'open', linkId: p.linkId, option: optionId }] }))}
        intro={
          <StartOverlay kicker={`You were invited by ${from}`} title={p.projectName}>
            <p className="mb-5 leading-relaxed opacity-85">
              Walk around the property before it is built. Tap "Add comment", then any spot, wall or corner to leave a comment right there.
              {p.allowFinishes && ' You can also choose finishes and see the added cost.'} When you’re done, tap "Send".
            </p>
          </StartOverlay>
        }
        toolbar={
          <>
            {p.allowFinishes && (
              <button className={pill} onClick={() => setPanel(panel === 'finishes' ? 'none' : 'finishes')}>
                Finishes{cost.total > 0 ? ` · ${ils(cost.total)}` : ''}
              </button>
            )}
            <button className={`${pill} !bg-action font-semibold !text-on-action`} onClick={() => setPanel('send')}>
              Send to {p.pro.name || PRO_FALLBACK} ({draft.comments.length})
            </button>
          </>
        }
      />

      {panel === 'finishes' && (
        <Sheet title="Choose finishes" onClose={() => setPanel('none')}>
          <p className="mb-3 text-sm text-white/60">Your choice shows right away in the walkthrough ("Finish" stage). Prices are on top of the standard finish.</p>
          {plan.rooms.map((r) => (
            <label key={r.id} className="mb-3 block text-sm">
              <span className="mb-1 block">{r.name} · {roomArea(r).toFixed(1)} m²</span>
              <select
                className="w-full rounded-xl bg-white/10 px-3 py-2 outline-none ring-1 ring-white/15"
                value={draft.selections.floors[r.id] ?? r.finish ?? r.floor}
                onChange={(e) => {
                  setStage('finish')
                  setDraft((d) => ({ ...d, selections: { ...d.selections, floors: { ...d.selections.floors, [r.id]: e.target.value } } }))
                }}
              >
                {p.catalog.filter((o) => o.category === 'floor').map((o) => (
                  <option key={o.id} value={o.id} className="text-black">
                    {o.name} · {o.standard ? 'Included' : `+${ils(o.unit === 'sqm' ? o.price * roomArea(r) : o.price)}`}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <label className="mb-3 block text-sm">
            <span className="mb-1 block">Wall colour</span>
            <select
              className="w-full rounded-xl bg-white/10 px-3 py-2 outline-none ring-1 ring-white/15"
              value={draft.selections.wall}
              onChange={(e) => {
                setStage('finish')
                setDraft((d) => ({ ...d, selections: { ...d.selections, wall: e.target.value } }))
              }}
            >
              {p.catalog.filter((o) => o.category === 'wall').map((o) => (
                <option key={o.id} value={o.id} className="text-black">{o.name} · {o.standard ? 'Included' : `+${ils(o.price)}`}</option>
              ))}
            </select>
          </label>
          <div className="mt-4 flex justify-between border-t border-white/15 pt-3 font-semibold">
            <span>Total extra</span>
            <span>{ils(cost.total)}</span>
          </div>
        </Sheet>
      )}

      {panel === 'send' && <SendSheet p={p} draft={draft} setDraft={setDraft} onClose={() => setPanel('none')} total={cost.total} />}
    </div>
  )
}

function Sheet({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/40 sm:items-center" dir="ltr" onClick={onClose}>
      <div className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-white/15 bg-[#14181d] p-5 text-white shadow-2xl sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button onClick={onClose} className="rounded-full px-3 py-1 text-white/60 hover:bg-white/10" aria-label="Close">✕</button>
        </div>
        {children}
      </div>
    </div>
  )
}

function SendSheet({ p, draft, setDraft, onClose, total }: { p: ClientPayload; draft: Draft; setDraft: (fn: (d: Draft) => Draft) => void; onClose: () => void; total: number }) {
  const [url, setUrl] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const make = async () => {
    const comments = draft.comments.map((c) => ({ ...c, authorName: c.authorName || draft.name || undefined }))
    setUrl(await returnUrl({ v: 1, projectId: p.projectId, linkId: p.linkId, clientName: draft.name, comments, selections: draft.selections, sentAt: Date.now() }))
  }
  const phone = p.pro.phone.replace(/\D/g, '').replace(/^0/, '972')
  const msg = url ? `My comments on "${p.projectName}" (${draft.comments.length} comments${total ? `, upgrades ${ils(total)}` : ''}): ${url}` : ''

  return (
    <Sheet title="Send your comments" onClose={onClose}>
      {!url ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            make()
          }}
        >
          <p className="mb-3 text-sm text-white/70">
            {draft.comments.length ? `You have ${draft.comments.length} comments` : 'You haven’t left any comments yet'}
            {total ? ` and upgrades worth ${ils(total)}` : ''}. Your comments are sent as a link, and {p.pro.name || PRO_FALLBACK} opens it on their side.
          </p>
          <label className="mb-4 block text-sm">
            <span className="mb-1 block">Your name</span>
            <input required value={draft.name} onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} className="w-full rounded-xl bg-white/10 px-3 py-2 outline-none ring-1 ring-white/15 focus:ring-action" />
          </label>
          <button className="w-full rounded-full bg-action py-3 font-semibold text-on-action">Continue</button>
        </form>
      ) : (
        <div className="space-y-2">
          <a className="block rounded-full bg-[#25d366] py-3 text-center font-semibold text-black" href={`https://wa.me/${phone}?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer">
            Send on WhatsApp
          </a>
          <button
            className="block w-full rounded-full bg-white/10 py-3 text-center"
            onClick={async () => {
              await navigator.clipboard?.writeText(msg)
              setCopied(true)
            }}
          >
            {copied ? 'Copied ✓ Paste it into any app' : 'Copy'}
          </button>
          {'share' in navigator && (
            <button className="block w-full rounded-full bg-white/10 py-3 text-center" onClick={() => navigator.share({ text: msg }).catch(() => {})}>
              Share…
            </button>
          )}
          <p className="pt-2 text-xs text-white/50">Your comments are saved here too. You can keep adding and send again.</p>
        </div>
      )}
    </Sheet>
  )
}
