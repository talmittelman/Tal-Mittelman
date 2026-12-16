import { useRef, useState } from 'react'
import { traceImage } from '../editor/autotrace'
import { readPlanFile } from '../editor/io'
import { emptyDrawing, type PlanImage } from '../editor/types'
import { go } from '../router'
import { useApp } from '../project/store'
import { accent, card, ghost, input, Shell } from './Shell'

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
      setErr((e as Error).message || 'Couldn’t open the file. Try a PDF or an image (JPG, PNG).')
    } finally {
      setBusy(false)
    }
  }

  const create = async () => {
    setBusy(true)
    const drawing = path === 'upload' && image ? await traceImage(emptyDrawing(), image) : { ...emptyDrawing(), image: null }
    const p = await useApp.getState().create({
      name: name.trim() || 'New project',
      client: client.trim(),
      address: address.trim(),
      drawing,
    })
    const ask = path === 'ai' ? `?ai=${encodeURIComponent(brief.trim())}` : path === 'draw' ? '?draw=1' : ''
    go(`/p/${p.id}/plan${ask}`)
  }

  return (
    <Shell crumbs="New project">
      <div className="mx-auto max-w-2xl p-6">
        <h1 className="mb-6 text-2xl font-semibold">New project</h1>
        <div className={`${card} space-y-4 p-6`}>
          <label className="block text-sm">
            <span className="mb-1 block font-medium">Project name</span>
            <input className={input} value={name} onChange={(e) => setName(e.target.value)} placeholder="For example: Apartment 12, Building B" />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="mb-1 block font-medium">Client name</span>
              <input className={input} value={client} onChange={(e) => setClient(e.target.value)} />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block font-medium">Address</span>
              <input className={input} value={address} onChange={(e) => setAddress(e.target.value)} />
            </label>
          </div>

          <div>
            <span className="mb-1 block text-sm font-medium">How do you want to make the plan?</span>
            <div className="grid grid-cols-3 gap-1 rounded-control bg-black/[0.05] p-1" role="tablist">
              {([
                ['upload', 'From an existing plan', 'PDF or image'],
                ['ai', 'Describe it to the AI assistant', 'In words, in a second'],
                ['draw', 'Draw from scratch', 'Wall by wall'],
              ] as const).map(([id, label, sub]) => (
                <button key={id} role="tab" aria-selected={path === id} onClick={() => setPath(id)} className={`rounded-[4px] px-2 py-2 text-center text-sm leading-tight ${path === id ? 'bg-surface font-semibold shadow-sm' : 'text-muted hover:text-ink'}`}>
                  {label}
                  <span className="block text-xs font-normal text-muted">{sub}</span>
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
              className="cursor-pointer rounded-control border-2 border-dashed border-black/15 p-6 text-center transition hover:border-ink hover:bg-surface"
            >
              {image ? (
                <img src={image.src} alt="The plan" className="mx-auto max-h-64 rounded-lg" />
              ) : (
                <>
                                    <div className="mt-2 font-medium">{busy ? 'Loading the file…' : 'Drop a plan here, or click to choose'}</div>
                  <div className="text-sm text-muted">PDF (first page) or image: JPG, PNG</div>
                </>
              )}
              <input ref={file} type="file" accept="application/pdf,image/png,image/jpeg,image/webp" hidden onChange={(e) => pick(e.target.files?.[0])} />
            </div>
          )}
          {path === 'ai' && (
            <label className="block text-sm">
              <span className="mb-1 block text-muted">Describe the apartment. The assistant draws a plan with walls, doors, windows and furniture, and you can change it in words later.</span>
              <textarea className={`${input} min-h-24`} value={brief} onChange={(e) => setBrief(e.target.value)} placeholder="For example: 4-room apartment with a balcony, a 5 by 4 living room and a study" />
            </label>
          )}
          {path === 'draw' && <p className="text-sm text-muted">Opens a blank drawing sheet with a 1 m grid. Click to draw walls, then add doors, windows and rooms.</p>}
          {err && <div className="text-sm text-critical">{err}</div>}

          <div className="flex flex-wrap gap-2 pt-2">
            <button className={accent} disabled={busy} onClick={create}>
              {busy && image ? 'Reading the plan…' : path === 'ai' ? 'Create the plan' : path === 'draw' ? 'Open the drawing sheet' : image ? 'Read the plan and build the model' : 'Open the drawing sheet (you can upload there)'}
            </button>
            <a href="#/" className={ghost}>Cancel</a>
          </div>
        </div>
      </div>
    </Shell>
  )
}
