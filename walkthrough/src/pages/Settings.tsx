import { useState } from 'react'
import { DEFAULT_CATALOG } from '../project/catalog'
import { CATEGORIES } from '../project/inspection'
import { catalogOf, uid, useApp } from '../project/store'
import type { FinishOption } from '../project/types'
import { card, ghost, input, primary, Shell } from './Shell'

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
    <Shell crumbs="הגדרות וקטלוג" actions={<button className={primary} onClick={save}>{saved ? 'נשמר ✓' : 'שמירה'}</button>}>
      <div className="mx-auto max-w-4xl space-y-8 p-6">
        <section className={`${card} space-y-4 p-5`}>
          <h2 className="font-semibold">הפרטים שלכם</h2>
          <p className="text-sm text-black/55">מופיעים בדוח הפיקוח ובקישור ללקוח. הטלפון משמש לשליחת ההערות אליכם בוואטסאפ.</p>
          <div className="grid gap-4 sm:grid-cols-3">
            {(
              [
                ['name', 'שם'],
                ['company', 'משרד / חברה'],
                ['license', 'מספר רישיון / רישום'],
                ['phone', 'טלפון'],
                ['email', 'אימייל'],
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
                ['logo', 'לוגו לדוח'],
                ['signature', 'חתימה (תמונה)'],
              ] as const
            ).map(([k, label]) => (
              <div key={k} className="text-sm">
                <span className="mb-1 block font-medium">{label}</span>
                <div className="flex items-center gap-3">
                  {pro[k] ? <img src={pro[k]} alt="" className="h-14 max-w-40 rounded border border-rule bg-sheet object-contain p-1" /> : <span className="grid h-14 w-32 place-items-center rounded border border-dashed border-black/20 text-xs text-black/40">אין</span>}
                  <label className={`${ghost} cursor-pointer`}>
                    העלאה
                    <input type="file" accept="image/*" hidden onChange={async (e) => {
                      const f = e.target.files?.[0]
                      if (f) setPro({ ...pro, [k]: await shrink(f) })
                    }} />
                  </label>
                  {pro[k] && <button className="text-redpen" onClick={() => setPro({ ...pro, [k]: undefined })}>הסרה</button>}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className={`${card} space-y-3 p-5`}>
          <h2 className="font-semibold">עוזר התוכנית (AI)</h2>
          <p className="text-sm text-pencil">
            בלי חיבור, העוזר מבין פקודות קצרות ("דירת 4 חדרים עם מרפסת", "הגדל את הסלון ב-1 מטר"). עם חיבור לשרת, Claude מבין גם תיאורים חופשיים. מדביקים כאן את כתובת הפונקציה ב-Supabase ואת המפתח הציבורי (anon). מפתח Claude עצמו נשמר רק בשרת, אף פעם לא כאן.
          </p>
          <label className="block text-sm">
            <span className="mb-1 block font-medium">כתובת הפונקציה</span>
            <input className={input} dir="ltr" value={assistant.url} onChange={(e) => setAssistant({ ...assistant, url: e.target.value })} placeholder="https://xxxx.supabase.co/functions/v1/plan-assistant" />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium">מפתח ציבורי (anon key)</span>
            <input className={input} dir="ltr" value={assistant.key} onChange={(e) => setAssistant({ ...assistant, key: e.target.value })} placeholder="eyJhbGciOi…" />
          </label>
        </section>

        <section className={`${card} p-5`}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-semibold">קטלוג גמרים</h2>
              <p className="text-sm text-black/55">"סטנדרט" כלול במחיר. לשדרוג מגדירים תוספת למ"ר או סכום קבוע.</p>
            </div>
            <div className="flex gap-2">
              <button className={ghost} onClick={() => setCatalog((c) => [...c, { id: uid(), category: 'floor', name: 'ריצוף חדש', texture: 'porcelain', color: '#ffffff', standard: false, price: 0, unit: 'sqm' }])}>+ ריצוף</button>
              <button className={ghost} onClick={() => setCatalog((c) => [...c, { id: uid(), category: 'wall', name: 'צבע חדש', color: '#e8e2d6', standard: false, price: 0, unit: 'flat' }])}>+ צבע קיר</button>
              <button className={ghost} onClick={() => confirm('לחזור לקטלוג ההתחלתי?') && setCatalog(DEFAULT_CATALOG)}>איפוס</button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="text-black/50">
                <tr>
                  <th className="p-2 text-start font-medium">סוג</th>
                  <th className="p-2 text-start font-medium">שם</th>
                  <th className="p-2 text-start font-medium">מראה</th>
                  <th className="p-2 text-start font-medium">גוון</th>
                  <th className="p-2 text-start font-medium">סטנדרט</th>
                  <th className="p-2 text-start font-medium">תוספת ₪</th>
                  <th className="p-2 text-start font-medium">לפי</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {catalog.map((o) => (
                  <tr key={o.id} className="border-t border-black/5">
                    <td className="p-2 text-black/60">{o.category === 'floor' ? 'ריצוף' : 'צבע'}</td>
                    <td className="p-2"><input className={input} value={o.name} onChange={(e) => set(o.id, { name: e.target.value })} /></td>
                    <td className="p-2">
                      {o.category === 'floor' ? (
                        <select className={input} value={o.texture} onChange={(e) => set(o.id, { texture: e.target.value as FinishOption['texture'] })}>
                          <option value="oak">פרקט</option>
                          <option value="porcelain">אריח גדול</option>
                          <option value="tile">אריח קטן</option>
                          <option value="deck">דק</option>
                        </select>
                      ) : '—'}
                    </td>
                    <td className="p-2"><input type="color" value={o.color} onChange={(e) => set(o.id, { color: e.target.value })} className="h-8 w-12 cursor-pointer rounded" /></td>
                    <td className="p-2"><input type="checkbox" checked={o.standard} onChange={(e) => set(o.id, { standard: e.target.checked })} /></td>
                    <td className="p-2"><input type="number" min={0} className={`${input} w-24`} value={o.price} onChange={(e) => set(o.id, { price: +e.target.value || 0 })} /></td>
                    <td className="p-2">
                      <select className={input} value={o.unit} onChange={(e) => set(o.id, { unit: e.target.value as FinishOption['unit'] })}>
                        <option value="sqm">מ"ר</option>
                        <option value="flat">קבוע</option>
                      </select>
                    </td>
                    <td className="p-2"><button className="text-redpen" onClick={() => setCatalog((c) => c.filter((x) => x.id !== o.id))} aria-label="מחיקה">✕</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className={`${card} p-5`}>
          <h2 className="font-semibold">ספריית תקנים לליקויים</h2>
          <p className="mb-3 text-sm text-black/55">
            מה שכתוב כאן מתווסף אוטומטית לכל ליקוי בתחום, ומודפס בדוח. הנוסח ההתחלתי הוא נקודת פתיחה: כדאי לבדוק אותו מול הנוסח העדכני של התקנים ולהתאים לסגנון שלכם.
          </p>
          <div className="space-y-2">
            {CATEGORIES.map((c) => (
              <label key={c.id} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="w-36 shrink-0">{c.icon} {c.name}</span>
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
