import { useRef, useState } from 'react'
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
    const p = await useApp.getState().create({
      name: name.trim() || 'פרויקט חדש',
      client: client.trim(),
      address: address.trim(),
      drawing: { ...emptyDrawing(), image },
    })
    go(`/p/${p.id}/plan`)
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

          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              pick(e.dataTransfer.files[0])
            }}
            onClick={() => file.current?.click()}
            className="cursor-pointer rounded-2xl border-2 border-dashed border-black/15 p-6 text-center transition hover:border-[#c8832b] hover:bg-[#fffaf2]"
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
          {err && <div className="text-sm text-rose-600">{err}</div>}

          <div className="flex flex-wrap gap-2 pt-2">
            <button className={primary} disabled={busy} onClick={create}>
              {image ? 'המשך לשרטוט על התוכנית' : 'התחלה בלי תוכנית (שרטוט מאפס)'}
            </button>
            <a href="#/" className={ghost}>ביטול</a>
          </div>
        </div>
      </div>
    </Shell>
  )
}
