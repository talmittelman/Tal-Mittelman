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

const chip = 'rounded-tool px-3 py-2.5 text-sm ring-1 ring-inset transition-transform active:scale-95'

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
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/35 sm:items-center" dir="rtl" onClick={onClose}>
      <div className="flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-[14px] bg-sheet shadow-2xl sm:rounded-[14px]" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-rule px-5 py-3">
          <div>
            <div className="font-display text-[2rem] leading-none">{title}</div>
            {roomName && <div className="text-sm text-pencil">{roomName}</div>}
          </div>
          <button onClick={onClose} className="grid size-10 place-items-center rounded-tool text-pencil hover:bg-film" aria-label="סגירה">
            ✕
          </button>
        </div>

        <div className="space-y-5 overflow-y-auto px-5 py-4">
          {/* Photos first: on site, the photo is the defect. */}
          <section>
            <div className="flex gap-2 overflow-x-auto pb-1">
              <button onClick={() => camera.current?.click()} className="grid size-20 shrink-0 place-items-center rounded-tool bg-graphite text-sheet">
                <span className="text-center text-sm leading-tight">
                  <span className="block text-2xl">📷</span>
                  {busy ? 'מעבד…' : 'צילום'}
                </span>
              </button>
              {d.photos.map((src, i) => (
                <div key={i} className="relative size-20 shrink-0">
                  <img src={src} alt={`תמונה ${i + 1}`} onClick={() => setViewer(src)} className="size-20 rounded-tool object-cover" />
                  <button
                    onClick={() => set({ photos: d.photos.filter((_, j) => j !== i) })}
                    className="absolute -left-1.5 -top-1.5 grid size-6 place-items-center rounded-full bg-black/70 text-xs text-white"
                    aria-label="הסרת תמונה"
                  >
                    ✕
                  </button>
                </div>
              ))}
              <button onClick={() => gallery.current?.click()} className="grid size-20 shrink-0 place-items-center rounded-tool text-xs text-pencil ring-1 ring-inset ring-rule">
                מהגלריה
              </button>
            </div>
            <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => (addPhotos(e.target.files), (e.target.value = ''))} />
            <input ref={gallery} type="file" accept="image/*" multiple hidden onChange={(e) => (addPhotos(e.target.files), (e.target.value = ''))} />
          </section>

          <section>
            <div className="mb-2 text-sm font-medium">תחום</div>
            <div className="grid grid-cols-3 gap-2">
              {CATEGORIES.map((c) => (
                <button
                  key={c.id}
                  onClick={() => set({ category: c.id, standard: standardFor(c.id, standards) })}
                  className={`rounded-tool px-2 py-2.5 text-xs ring-1 ring-inset transition-transform active:scale-95 ${d.category === c.id ? 'bg-graphite font-semibold text-sheet ring-graphite' : 'bg-white ring-rule'}`}
                >
                  <span className="block text-lg leading-none">{c.icon}</span>
                  {c.name}
                </button>
              ))}
            </div>
          </section>

          <section>
            <div className="mb-2 text-sm font-medium">חומרה</div>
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
            <div className="mb-2 text-sm font-medium">תיאור</div>
            <div className="mb-2 flex flex-wrap gap-1.5">
              {cat.phrases.map((p) => (
                <button key={p} onClick={() => addPhrase(p)} className="rounded-tool bg-film px-3 py-2 text-xs ring-1 ring-inset ring-rule active:scale-95">
                  + {p}
                </button>
              ))}
            </div>
            <textarea
              value={d.text}
              onChange={(e) => set({ text: e.target.value })}
              rows={2}
              placeholder="בחרו ניסוח למעלה, או הקלידו / הכתיבו"
              className="w-full resize-none rounded-tool bg-white p-3 text-sm outline-none ring-1 ring-rule focus:ring-2 focus:ring-ink"
            />
            <label className="mt-2 block text-xs text-pencil">
              דרישה (תקן / מפרט)
              <input value={d.standard} onChange={(e) => set({ standard: e.target.value })} className="mt-1 w-full rounded-tool bg-film px-2 py-1.5 text-xs text-graphite outline-none ring-1 ring-rule focus:ring-2 focus:ring-ink" />
            </label>
          </section>

          {!isNew && (
            <section>
              <div className="mb-2 text-sm font-medium">סטטוס</div>
              <div className="grid grid-cols-2 gap-2">
                {STATUS_ORDER.map((s: DefectStatus) => (
                  <button
                    key={s}
                    onClick={() => set({ status: s })}
                    aria-pressed={d.status === s}
                    className={`${chip} ${d.status === s ? 'font-semibold text-white ring-transparent' : 'bg-white ring-rule'}`}
                    style={d.status === s ? { background: DEFECT_STATUS[s].color } : undefined}
                  >
                    {DEFECT_STATUS[s].name}
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>

        <div className="flex flex-wrap gap-2 border-t border-rule px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <button onClick={() => onSave(d)} disabled={busy} className="flex-1 rounded-tool bg-survey py-3.5 font-semibold text-graphite hover:bg-survey-deep disabled:opacity-50">
            {isNew ? 'שמירת ליקוי' : 'שמירה'}
          </button>
          {onShow3D && (
            <button onClick={onShow3D} className="rounded-tool px-4 py-3 text-sm ring-1 ring-inset ring-rule">
              הצגה בסיור
            </button>
          )}
          {onDelete && (
            <button onClick={() => confirm(`למחוק את ${title}? הוא יימחק גם מהדוחות. אי אפשר לבטל.`) && onDelete()} className="rounded-tool px-4 py-3 text-sm text-redpen">
              מחיקה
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
