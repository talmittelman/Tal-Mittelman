// Bottom sheet for one defect: photos, trade, severity, quick phrases, status. Built for one
// thumb on a phone: everything is a tap, typing is optional. It rises over the lower part of the
// screen only, so the plan and the spot being marked stay visible above it.
import { Box, Camera, Images, Trash2, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { CATEGORIES, DEFECT_STATUS, SEVERITY, STATUS_ORDER, categoryOf, fmtDate, readPhoto, standardFor } from '../project/inspection'
import type { Defect, DefectStatus, Severity } from '../project/types'
import { StatusGlyph, TradeIcon } from '../ui/icons'

export type DefectDraft = Pick<Defect, 'category' | 'severity' | 'text' | 'standard' | 'photos' | 'status'>

interface Props {
  title: string
  initial: DefectDraft
  isNew: boolean
  no?: number
  history?: Defect['history']
  standards?: Record<string, string>
  roomName?: string
  onSave: (d: DefectDraft) => void
  onClose: () => void
  onDelete?: () => void
  onShow3D?: () => void
}

/** Share of the screen height the sheet takes, so the plan can keep the spot above it. */
export const SHEET_COVER = { new: 0.64, existing: 0.72 }

const label = 'mb-2 text-sm font-semibold'

export function DefectSheet({ title, initial, isNew, no, history, standards, roomName, onSave, onClose, onDelete, onShow3D }: Props) {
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
  const height = isNew ? SHEET_COVER.new : SHEET_COVER.existing

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center" dir="rtl" onClick={onClose}>
      <div
        className="sheet-up flex w-full max-w-lg flex-col rounded-t-[var(--radius-sheet)] bg-sheet shadow-[0_-12px_40px_-12px_#13294b66] ring-1 ring-line"
        style={{ height: `${height * 100}dvh` }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={title}
      >
        <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-line" />
        <div className="flex items-center gap-3 px-5 pb-3 pt-2">
          {no != null && <span className="grid h-8 min-w-8 place-items-center rounded-lg px-1.5 text-sm font-bold text-white" style={{ background: SEVERITY[d.severity].color }}>{no}</span>}
          <div className="min-w-0 flex-1">
            <div className="text-lg font-bold leading-tight">{title}</div>
            {roomName && <div className="text-sm text-ink/60">{roomName}</div>}
          </div>
          <button onClick={onClose} className="grid size-10 place-items-center rounded-full text-ink/60 hover:bg-ink/5" aria-label="סגירה">
            <X className="size-5" strokeWidth={1.75} />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto border-t border-line px-5 py-4">
          {/* Photos first: on site, the photo is the defect. */}
          <section className="flex gap-2 overflow-x-auto pb-1">
            <button onClick={() => camera.current?.click()} className="flex size-20 shrink-0 flex-col items-center justify-center gap-1 rounded-2xl bg-ink text-sm font-semibold text-white active:scale-95">
              <Camera className="size-6" strokeWidth={1.75} />
              {busy ? 'מעבד…' : 'צילום'}
            </button>
            {d.photos.map((src, i) => (
              <div key={i} className="relative size-20 shrink-0">
                <img src={src} alt={`תמונה ${i + 1}`} onClick={() => setViewer(src)} className="size-20 rounded-2xl object-cover ring-1 ring-line" />
                <button
                  onClick={() => set({ photos: d.photos.filter((_, j) => j !== i) })}
                  className="absolute -left-1.5 -top-1.5 grid size-6 place-items-center rounded-full bg-ink text-white ring-2 ring-sheet"
                  aria-label="הסרת תמונה"
                >
                  <X className="size-3.5" strokeWidth={2.5} />
                </button>
              </div>
            ))}
            <button onClick={() => gallery.current?.click()} className="flex size-20 shrink-0 flex-col items-center justify-center gap-1 rounded-2xl text-xs border-2 border-dashed border-line text-ink/70 active:scale-95">
              <Images className="size-5" strokeWidth={1.75} />
              מהגלריה
            </button>
            <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => (addPhotos(e.target.files), (e.target.value = ''))} />
            <input ref={gallery} type="file" accept="image/*" multiple hidden onChange={(e) => (addPhotos(e.target.files), (e.target.value = ''))} />
          </section>

          <section>
            <div className={label}>תחום</div>
            <div className="-mx-5 grid auto-cols-max grid-flow-col grid-rows-2 gap-1.5 overflow-x-auto px-5 pb-1">
              {CATEGORIES.map((c) => {
                const on = d.category === c.id
                return (
                  <button
                    key={c.id}
                    onClick={() => set({ category: c.id, standard: standardFor(c.id, standards) })}
                    aria-pressed={on}
                    className={`flex items-center gap-1.5 rounded-full py-2 pe-3.5 ps-2.5 text-sm transition active:scale-95 ${on ? 'bg-ink font-semibold text-white' : 'bg-paper text-ink'}`}
                  >
                    <TradeIcon id={c.id} className="size-4" />
                    {c.name}
                  </button>
                )
              })}
            </div>
          </section>

          <section>
            <div className={label}>חומרה</div>
            <div className="grid grid-cols-3 gap-1 rounded-full bg-paper p-1">
              {(Object.keys(SEVERITY) as Severity[]).map((s) => {
                const on = d.severity === s
                return (
                  <button
                    key={s}
                    onClick={() => set({ severity: s })}
                    aria-pressed={on}
                    className={`flex items-center justify-center gap-2 rounded-full py-2 text-sm transition ${on ? 'bg-sheet font-semibold shadow-[0_1px_3px_#13294b33]' : 'text-ink/70'}`}
                  >
                    <span className="size-2.5 rounded-full" style={{ background: SEVERITY[s].color }} />
                    {SEVERITY[s].name}
                  </button>
                )
              })}
            </div>
          </section>

          <section>
            <div className={label}>תיאור</div>
            <div className="mb-2 flex flex-wrap gap-1.5">
              {cat.phrases.map((p) => {
                const used = d.text.includes(p)
                return (
                  <button key={p} onClick={() => addPhrase(p)} className={`rounded-full px-3 py-1.5 text-sm ring-1 transition active:scale-95 ${used ? 'bg-ink/5 text-ink/50 ring-transparent' : 'ring-line'}`}>
                    {p}
                  </button>
                )
              })}
            </div>
            <textarea
              value={d.text}
              onChange={(e) => set({ text: e.target.value })}
              rows={2}
              placeholder="בחרו ניסוח למעלה, או הקלידו / הכתיבו"
              className="w-full resize-none rounded-xl bg-sheet p-3 text-sm outline-none ring-1 ring-line focus:ring-2 focus:ring-ink"
            />
            <label className="mt-2 block text-xs text-ink/60">
              דרישה (תקן / מפרט)
              <input value={d.standard} onChange={(e) => set({ standard: e.target.value })} className="mt-1 w-full rounded-lg bg-paper px-2.5 py-2 text-xs text-ink/80 outline-none focus:ring-2 focus:ring-ink" />
            </label>
          </section>

          {!isNew && (
            <section>
              <div className={label}>מצב הטיפול</div>
              <div className="grid grid-cols-4 gap-1">
                {STATUS_ORDER.map((s: DefectStatus) => {
                  const on = d.status === s
                  return (
                    <button
                      key={s}
                      onClick={() => set({ status: s })}
                      aria-pressed={on}
                      className={`flex flex-col items-center gap-1.5 rounded-xl px-1 py-2.5 text-xs leading-tight transition ${on ? 'bg-ink font-semibold text-white' : 'bg-paper text-ink/75'}`}
                    >
                      <span className={on ? 'rounded-full bg-white p-0.5' : 'p-0.5'}>
                        <StatusGlyph status={s} size={18} />
                      </span>
                      {DEFECT_STATUS[s].short}
                    </button>
                  )
                })}
              </div>
              {history && history.length > 0 && (
                <ol className="mt-4 border-s-2 border-line ps-4">
                  {[...history].reverse().map((h, i) => (
                    <li key={i} className="relative pb-3 text-sm last:pb-0">
                      <span className="absolute -start-[1.4rem] top-0.5 rounded-full bg-sheet">
                        <StatusGlyph status={h.status} size={14} />
                      </span>
                      <span className="font-medium">{DEFECT_STATUS[h.status].name}</span>
                      <span className="text-ink/55"> · {fmtDate(new Date(h.at).toISOString().slice(0, 10))}</span>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          )}
        </div>

        <div className="flex gap-2 border-t border-line px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <button onClick={() => onSave(d)} disabled={busy} className="flex-1 rounded-full bg-tag py-3.5 text-base font-bold text-ink transition hover:bg-tag-deep active:scale-[0.98] disabled:opacity-50">
            {isNew ? 'שמירת ליקוי' : 'שמירה'}
          </button>
          {onShow3D && (
            <button onClick={onShow3D} className="flex items-center gap-1.5 rounded-full px-4 text-sm font-semibold ring-1 ring-line" aria-label="הצגה בסיור">
              <Box className="size-4" strokeWidth={1.75} />
              הצגה בסיור
            </button>
          )}
          {onDelete && (
            <button onClick={() => confirm(`למחוק את ${title}? הוא יימחק גם מהדוחות. אי אפשר לבטל.`) && onDelete()} className="grid size-12 place-items-center rounded-full text-crit ring-1 ring-line" aria-label="מחיקת הליקוי">
              <Trash2 className="size-5" strokeWidth={1.75} />
            </button>
          )}
        </div>
      </div>
      {viewer && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-ink/95 p-4" onClick={(e) => (e.stopPropagation(), setViewer(null))}>
          <img src={viewer} alt="" className="max-h-full max-w-full rounded-lg" />
        </div>
      )}
    </div>
  )
}
