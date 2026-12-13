import { useRef, useState } from 'react'
import { traceImage } from '../editor/autotrace'
import { readPlanFile } from '../editor/io'
import { emptyDrawing, type PlanImage } from '../editor/types'
import { go } from '../router'
import { useApp } from '../project/store'
import { card, ghost, input, primary, Shell } from './Shell'

export function NewProject() {
  const [name, setName] = useState('')
  const [client, setClient] = useState('')
  const [address, setAddress] = useState('')
  const [image, setImage] = useState<PlanImage | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [path, setPath] = useState<'upload' | 'ai' | 'draw'>('upload')
  const [brief, setBrief] = useState('')
  const file = useRef<HTMLInputElement>(null)

  const pick = async (f: File | undefined) => {
    if (!f) return
    setBusy(true)
    setErr(null)
    try {
      setImage(await readPlanFile(f))
      if (!name) setName(f.name.replace(/\.[^.]+$/, ''))
    } catch (e) {
      setErr((e as Error).message || 'לא הצלחנו לפתוח את הקובץ. נסו PDF או תמונה (JPG, PNG).')
    } finally {
      setBusy(false)
    }
  }

  const create = async () => {
    setBusy(true)
    const drawing = path === 'upload' && image ? await traceImage(emptyDrawing(), image) : { ...emptyDrawing(), image: null }
    const p = await useApp.getState().create({
      name: name.trim() || 'פרויקט חדש',
      client: client.trim(),
      address: address.trim(),
      drawing,
    })
    const ask = path === 'ai' ? `?ai=${encodeURIComponent(brief.trim())}` : path === 'draw' ? '?draw=1' : ''
    go(`/p/${p.id}/plan${ask}`)
  }

  return (
    <Shell crumbs="פרויקט חדש">
      <div className="mx-auto max-w-2xl p-6">
        <h1 className="mb-6 text-2xl font-semibold">פרויקט חדש</h1>
        <div className={`${card} space-y-4 p-6`}>
          <label className="block text-sm">
            <span className="mb-1 block font-medium">שם הפרויקט</span>
            <input className={input} value={name} onChange={(e) => setName(e.target.value)} placeholder="למשל: דירה 12, בניין B" />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="mb-1 block font-medium">שם הלקוח</span>
              <input className={input} value={client} onChange={(e) => setClient(e.target.value)} />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block font-medium">כתובת</span>
              <input className={input} value={address} onChange={(e) => setAddress(e.target.value)} />
            </label>
          </div>

          <div>
            <span className="mb-1 block text-sm font-medium">איך יוצרים את התוכנית?</span>
            <div className="grid grid-cols-3 gap-1 rounded-tool bg-black/[0.05] p-1" role="tablist">
              {([
                ['upload', 'מתוכנית קיימת', 'PDF או תמונה'],
                ['ai', 'בתיאור לעוזר AI', 'במילים, תוך שנייה'],
                ['draw', 'שרטוט מאפס', 'קיר אחרי קיר'],
              ] as const).map(([id, label, sub]) => (
                <button key={id} role="tab" aria-selected={path === id} onClick={() => setPath(id)} className={`rounded-[4px] px-2 py-2 text-center text-sm leading-tight ${path === id ? 'bg-sheet font-semibold shadow-sm' : 'text-pencil hover:text-graphite'}`}>
                  {label}
                  <span className="block text-xs font-normal text-pencil">{sub}</span>
                </button>
              ))}
            </div>
          </div>

          {path === 'upload' && (
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault()
                pick(e.dataTransfer.files[0])
              }}
              onClick={() => file.current?.click()}
              className="cursor-pointer rounded-tool border-2 border-dashed border-black/15 p-6 text-center transition hover:border-graphite hover:bg-sheet"
            >
              {image ? (
                <img src={image.src} alt="התוכנית" className="mx-auto max-h-64 rounded-lg" />
              ) : (
                <>
                  <div className="text-3xl">📐</div>
                  <div className="mt-2 font-medium">{busy ? 'טוען את הקובץ…' : 'גררו לכאן תוכנית, או לחצו לבחירה'}</div>
                  <div className="text-sm text-black/50">PDF (העמוד הראשון) או תמונה: JPG, PNG</div>
                </>
              )}
              <input ref={file} type="file" accept="application/pdf,image/png,image/jpeg,image/webp" hidden onChange={(e) => pick(e.target.files?.[0])} />
            </div>
          )}
          {path === 'ai' && (
            <label className="block text-sm">
              <span className="mb-1 block text-pencil">תארו את הדירה. העוזר משרטט תוכנית עם קירות, דלתות, חלונות וריהוט, ואפשר לשנות אותה אחר כך במילים.</span>
              <textarea className={`${input} min-h-24`} value={brief} onChange={(e) => setBrief(e.target.value)} placeholder="למשל: דירת 4 חדרים עם מרפסת, סלון 5 על 4 וחדר עבודה" />
            </label>
          )}
          {path === 'draw' && <p className="text-sm text-pencil">נפתח דף שרטוט ריק עם רשת של מטר. משרטטים קירות בלחיצות, ומוסיפים דלתות, חלונות וחדרים.</p>}
          {err && <div className="text-sm text-redpen">{err}</div>}

          <div className="flex flex-wrap gap-2 pt-2">
            <button className={primary} disabled={busy} onClick={create}>
              {busy && image ? 'קורא את התוכנית…' : path === 'ai' ? 'ליצירת התוכנית' : path === 'draw' ? 'לדף השרטוט' : image ? 'קריאת התוכנית ובניית המודל' : 'לדף השרטוט (אפשר להעלות שם)'}
            </button>
            <a href="#/" className={ghost}>ביטול</a>
          </div>
        </div>
      </div>
    </Shell>
  )
}
