import { useState } from 'react'
import { DEFAULT_CATALOG } from '../project/catalog'
import { CATEGORIES } from '../project/inspection'
import { catalogOf, uid, useApp } from '../project/store'
import type { FinishOption } from '../project/types'
import { accent, card, ghost, input, Shell } from './Shell'

export function Settings() {
  const settings = useApp((s) => s.settings)
  const [pro, setPro] = useState(settings.pro)
  const [catalog, setCatalog] = useState<FinishOption[]>(catalogOf(settings))
  const [saved, setSaved] = useState(false)
  const [standards, setStandards] = useState<Record<string, string>>(settings.standards ?? {})
  const [assistant, setAssistant] = useState(settings.assistant ?? { url: '', key: '' })
  const set = (id: string, patch: Partial<FinishOption>) => setCatalog((c) => c.map((o) => (o.id === id ? { ...o, ...patch } : o)))

  const save = async () => {
    await useApp.getState().saveSettings({ pro, catalog, standards, assistant: assistant.url.trim() ? { url: assistant.url.trim(), key: assistant.key.trim() } : undefined })
    setSaved(true)
    setTimeout(() => setSaved(false), 1500)
  }

  return (
    <Shell crumbs="Settings and catalog" actions={<button className={accent} onClick={save}>{saved ? 'Saved ✓' : 'Save'}</button>}>
      <div className="mx-auto max-w-4xl space-y-8 p-6">
        <section className={`${card} space-y-4 p-5`}>
          <h2 className="font-semibold">Your details</h2>
          <p className="text-sm text-muted">Shown on the inspection report and the client link. Your phone number is used to send comments to you on WhatsApp.</p>
          <div className="grid gap-4 sm:grid-cols-3">
            {(
              [
                ['name', 'Name'],
                ['company', 'Office or company'],
                ['license', 'License or registration number'],
                ['phone', 'Phone'],
                ['email', 'Email'],
              ] as const
            ).map(([k, label]) => (
              <label key={k} className="block text-sm">
                <span className="mb-1 block font-medium">{label}</span>
                <input className={input} value={pro[k] ?? ''} onChange={(e) => setPro({ ...pro, [k]: e.target.value })} dir={k === 'phone' || k === 'email' ? 'ltr' : undefined} />
              </label>
            ))}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {(
              [
                ['logo', 'Report logo'],
                ['signature', 'Signature (image)'],
              ] as const
            ).map(([k, label]) => (
              <div key={k} className="text-sm">
                <span className="mb-1 block font-medium">{label}</span>
                <div className="flex items-center gap-3">
                  {pro[k] ? <img src={pro[k]} alt="" className="h-14 max-w-40 rounded border border-line bg-surface object-contain p-1" /> : <span className="grid h-14 w-32 place-items-center rounded border border-dashed border-black/20 text-xs text-muted">None</span>}
                  <label className={`${ghost} cursor-pointer`}>
                    Upload
                    <input type="file" accept="image/*" hidden onChange={async (e) => {
                      const f = e.target.files?.[0]
                      if (f) setPro({ ...pro, [k]: await shrink(f) })
                    }} />
                  </label>
                  {pro[k] && <button className="text-critical" onClick={() => setPro({ ...pro, [k]: undefined })}>Remove</button>}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className={`${card} space-y-3 p-5`}>
          <h2 className="font-semibold">Plan assistant (AI)</h2>
          <p className="text-sm text-muted">
            Without a connection, the assistant understands short commands ("4-room apartment with a balcony", "make the living room 1 meter bigger"). Connected to a server, Claude also understands free descriptions. Paste your Supabase function URL and public (anon) key here. The Claude key itself is kept only on the server, never here.
          </p>
          <label className="block text-sm">
            <span className="mb-1 block font-medium">Function URL</span>
            <input className={input} dir="ltr" value={assistant.url} onChange={(e) => setAssistant({ ...assistant, url: e.target.value })} placeholder="https://xxxx.supabase.co/functions/v1/plan-assistant" />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium">Public key (anon key)</span>
            <input className={input} dir="ltr" value={assistant.key} onChange={(e) => setAssistant({ ...assistant, key: e.target.value })} placeholder="eyJhbGciOi…" />
          </label>
        </section>

        <section className={`${card} p-5`}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-semibold">Finishes catalog</h2>
              <p className="text-sm text-muted">"Standard" is included in the price. For an upgrade, set an extra cost per m² or a flat amount.</p>
            </div>
            <div className="flex gap-2">
              <button className={ghost} onClick={() => setCatalog((c) => [...c, { id: uid(), category: 'floor', name: 'New flooring', texture: 'porcelain', color: '#ffffff', standard: false, price: 0, unit: 'sqm' }])}>+ Flooring</button>
              <button className={ghost} onClick={() => setCatalog((c) => [...c, { id: uid(), category: 'wall', name: 'New colour', color: '#e8e2d6', standard: false, price: 0, unit: 'flat' }])}>+ Wall colour</button>
              <button className={ghost} onClick={() => confirm('Reset to the starter catalog?') && setCatalog(DEFAULT_CATALOG)}>Reset</button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="text-muted">
                <tr>
                  <th className="p-2 text-start font-medium">Type</th>
                  <th className="p-2 text-start font-medium">Name</th>
                  <th className="p-2 text-start font-medium">Look</th>
                  <th className="p-2 text-start font-medium">Shade</th>
                  <th className="p-2 text-start font-medium">Standard</th>
                  <th className="p-2 text-start font-medium">Extra ₪</th>
                  <th className="p-2 text-start font-medium">Per</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {catalog.map((o) => (
                  <tr key={o.id} className="border-t border-black/5">
                    <td className="p-2 text-muted">{o.category === 'floor' ? 'Flooring' : 'Paint'}</td>
                    <td className="p-2"><input className={input} value={o.name} onChange={(e) => set(o.id, { name: e.target.value })} /></td>
                    <td className="p-2">
                      {o.category === 'floor' ? (
                        <select className={input} value={o.texture} onChange={(e) => set(o.id, { texture: e.target.value as FinishOption['texture'] })}>
                          <option value="oak">Wood</option>
                          <option value="porcelain">Large tile</option>
                          <option value="tile">Small tile</option>
                          <option value="deck">Deck</option>
                        </select>
                      ) : '—'}
                    </td>
                    <td className="p-2"><input type="color" value={o.color} onChange={(e) => set(o.id, { color: e.target.value })} className="h-8 w-12 cursor-pointer rounded" /></td>
                    <td className="p-2"><input type="checkbox" checked={o.standard} onChange={(e) => set(o.id, { standard: e.target.checked })} /></td>
                    <td className="p-2"><input type="number" min={0} className={`${input} w-24`} value={o.price} onChange={(e) => set(o.id, { price: +e.target.value || 0 })} /></td>
                    <td className="p-2">
                      <select className={input} value={o.unit} onChange={(e) => set(o.id, { unit: e.target.value as FinishOption['unit'] })}>
                        <option value="sqm">m²</option>
                        <option value="flat">Flat</option>
                      </select>
                    </td>
                    <td className="p-2"><button className="text-critical" onClick={() => setCatalog((c) => c.filter((x) => x.id !== o.id))} aria-label="Delete">✕</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className={`${card} p-5`}>
          <h2 className="font-semibold">Standards library for defects</h2>
          <p className="mb-3 text-sm text-muted">
            Text here is added automatically to every defect in that trade and printed in the report. The starter wording is a starting point: check it against the current standards and adapt it to your style.
          </p>
          <div className="space-y-2">
            {CATEGORIES.map((c) => (
              <label key={c.id} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="w-36 shrink-0">{c.name}</span>
                <input className={`${input} min-w-0 flex-1`} value={standards[c.id] ?? c.standard} onChange={(e) => setStandards({ ...standards, [c.id]: e.target.value })} />
              </label>
            ))}
          </div>
        </section>
      </div>
    </Shell>
  )
}

/** Logos and signatures go into every report: keep them small. */
async function shrink(file: File, max = 600): Promise<string> {
  const bmp = await createImageBitmap(file)
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * k)
  c.height = Math.round(bmp.height * k)
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
  return c.toDataURL('image/png')
}
