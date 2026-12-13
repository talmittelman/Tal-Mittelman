// Bottom sheet for one defect: photos, category, severity, quick phrases, status. Built for one
// thumb on a phone: everything is a tap, typing is optional.
import { useRef, useState } from 'react'
import { CATEGORIES, DEFECT_STATUS, SEVERITY, STATUS_ORDER, categoryOf, readPhoto, standardFor } from '../project/inspection'
import type { Defect, DefectStatus, Severity } from '../project/types'

export type DefectDraft = Pick<Defect, 'category' | 'severity' | 'text' | 'standard' | 'photos' | 'status'>

interface Props {
  title: string
  initial: DefectDraft
  isNew: boolean
  standards?: Record<string, string>
  roomName?: string
  onSave: (d: DefectDraft) => void
  onClose: () => void
  onDelete?: () => void
  onShow3D?: () => void
}

const chip = 'rounded-control px-3 py-2.5 text-sm ring-1 ring-inset transition-transform active:scale-95'

export function DefectSheet({ title, initial, isNew, standards, roomName, onSave, onClose, onDelete, onShow3D }: Props) {
  const [d, setD] = useState<DefectDraft>(initial)
  const [busy, setBusy] = useState(false)
  const [viewer, setViewer] = useState<string | null>(null)
  const camera = useRef<HTMLInputElement>(null)
  const gallery = useRef<HTMLInputElement>(null)
  const cat = categoryOf(d.category)
  const set = (patch: Partial<DefectDraft>) => setD((x) => ({ ...x, ...patch }))

  const addPhotos = async (files: FileList | null) => {
    if (!files?.length) return
    setBusy(true)
    try {
      const shots = await Promise.all([...files].map((f) => readPhoto(f)))
      setD((x) => ({ ...x, photos: [...x.photos, ...shots] }))
    } finally {
      setBusy(false)
    }
  }

  const addPhrase = (p: string) => set({ text: d.text ? (d.text.includes(p) ? d.text : `${d.text}. ${p}`) : p })

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/35 sm:items-center" dir="ltr" onClick={onClose}>
      <div className="flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-[14px] bg-surface shadow-2xl sm:rounded-[14px]" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <div>
            <div className="font-display text-2xl font-semibold leading-tight">{title}</div>
            {roomName && <div className="text-sm text-muted">{roomName}</div>}
          </div>
          <button onClick={onClose} className="grid size-10 place-items-center rounded-control text-muted hover:bg-canvas" aria-label="Close">
            ✕
          </button>
        </div>

        <div className="space-y-5 overflow-y-auto px-5 py-4">
          {/* Photos first: on site, the photo is the defect. */}
          <section>
            <div className="flex gap-2 overflow-x-auto pb-1">
              <button onClick={() => camera.current?.click()} className="grid size-20 shrink-0 place-items-center rounded-control bg-action-soft font-bold text-on-action-soft">
                <span className="text-center text-sm leading-tight">
                  <span className="block text-2xl">📷</span>
                  {busy ? 'Processing…' : 'Take photo'}
                </span>
              </button>
              {d.photos.map((src, i) => (
                <div key={i} className="relative size-20 shrink-0">
                  <img src={src} alt={`Photo ${i + 1}`} onClick={() => setViewer(src)} className="size-20 rounded-control object-cover" />
                  <button
                    onClick={() => set({ photos: d.photos.filter((_, j) => j !== i) })}
                    className="absolute -right-1.5 -top-1.5 grid size-6 place-items-center rounded-full bg-black/70 text-xs text-white"
                    aria-label="Remove photo"
                  >
                    ✕
                  </button>
                </div>
              ))}
              <button onClick={() => gallery.current?.click()} className="grid size-20 shrink-0 place-items-center rounded-control text-xs text-muted ring-1 ring-inset ring-line">
                From gallery
              </button>
            </div>
            <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => (addPhotos(e.target.files), (e.target.value = ''))} />
            <input ref={gallery} type="file" accept="image/*" multiple hidden onChange={(e) => (addPhotos(e.target.files), (e.target.value = ''))} />
          </section>

          <section>
            <div className="mb-2 text-sm font-medium">Trade</div>
            <div className="grid grid-cols-3 gap-2">
              {CATEGORIES.map((c) => (
                <button
                  key={c.id}
                  onClick={() => set({ category: c.id, standard: standardFor(c.id, standards) })}
                  className={`rounded-control px-2 py-2.5 text-xs ring-1 ring-inset transition-transform active:scale-95 ${d.category === c.id ? 'bg-action-soft font-bold text-on-action-soft ring-action-soft' : 'bg-white ring-line'}`}
                >
                  {c.name}
                </button>
              ))}
            </div>
          </section>

          <section>
            <div className="mb-2 text-sm font-medium">Severity</div>
            <div className="flex gap-2">
              {(Object.keys(SEVERITY) as Severity[]).map((s) => (
                <button
                  key={s}
                  onClick={() => set({ severity: s })}
                  aria-pressed={d.severity === s}
                  className={`${chip} flex-1 font-semibold ${d.severity === s ? 'text-white ring-transparent' : 'bg-white ring-current'}`}
                  style={d.severity === s ? { background: SEVERITY[s].color } : { color: SEVERITY[s].color }}
                >
                  {SEVERITY[s].name}
                </button>
              ))}
            </div>
          </section>

          <section>
            <div className="mb-2 text-sm font-medium">Description</div>
            <div className="mb-2 flex flex-wrap gap-1.5">
              {cat.phrases.map((p) => (
                <button key={p} onClick={() => addPhrase(p)} className="rounded-control bg-canvas px-3 py-2 text-xs ring-1 ring-inset ring-line active:scale-95">
                  + {p}
                </button>
              ))}
            </div>
            <textarea
              value={d.text}
              onChange={(e) => set({ text: e.target.value })}
              rows={2}
              placeholder="Pick a wording above, or type or dictate"
              className="w-full resize-none rounded-control bg-white p-3 text-sm outline-none ring-1 ring-line focus:ring-2 focus:ring-focus"
            />
            <label className="mt-2 block text-xs text-muted">
              Requirement (standard or spec)
              <input value={d.standard} onChange={(e) => set({ standard: e.target.value })} className="mt-1 w-full rounded-control bg-canvas px-2 py-1.5 text-xs text-ink outline-none ring-1 ring-line focus:ring-2 focus:ring-focus" />
            </label>
          </section>

          {!isNew && (
            <section>
              <div className="mb-2 text-sm font-medium">Status</div>
              <div className="grid grid-cols-2 gap-2">
                {STATUS_ORDER.map((s: DefectStatus) => (
                  <button
                    key={s}
                    onClick={() => set({ status: s })}
                    aria-pressed={d.status === s}
                    className={`${chip} ${d.status === s ? 'font-semibold text-white ring-transparent' : 'bg-white ring-line'}`}
                    style={d.status === s ? { background: DEFECT_STATUS[s].color } : undefined}
                  >
                    {DEFECT_STATUS[s].name}
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>

        <div className="flex flex-wrap gap-2 border-t border-line px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <button onClick={() => onSave(d)} disabled={busy} className="flex-1 rounded-control bg-action py-3.5 font-semibold text-on-action hover:bg-action-hover disabled:opacity-50">
            {isNew ? 'Save defect' : 'Save'}
          </button>
          {onShow3D && (
            <button onClick={onShow3D} className="rounded-control px-4 py-3 text-sm ring-1 ring-inset ring-line">
              Show in walkthrough
            </button>
          )}
          {onDelete && (
            <button onClick={() => confirm(`Delete ${title}? It will be removed from reports too. This can’t be undone.`) && onDelete()} className="rounded-control px-4 py-3 text-sm text-critical">
              Delete
            </button>
          )}
        </div>
      </div>
      {viewer && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/90 p-4" onClick={(e) => (e.stopPropagation(), setViewer(null))}>
          <img src={viewer} alt="" className="max-h-full max-w-full rounded-lg" />
        </div>
      )}
    </div>
  )
}
