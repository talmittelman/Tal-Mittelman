import { useRef, useState } from 'react'
import { wallLengthM } from './geometry'
import { retraceOpen, uploadImage } from './autotrace'
import { readPlanFile } from './io'
import { useEditor } from './store'
import type { Tool } from './types'

const btn = 'rounded-lg px-2.5 py-1.5 text-sm transition-colors disabled:opacity-40'
const field = 'w-24 rounded-md bg-sheet px-2 py-1 text-sm outline-none ring-1 ring-rule focus:ring-ink'

const TOOLS: { id: Tool; label: string; key: string }[] = [
  { id: 'calibrate', label: 'כיול קנה מידה', key: 'C' },
  { id: 'wall', label: 'קיר', key: 'W' },
  { id: 'door', label: 'דלת', key: 'D' },
  { id: 'window', label: 'חלון', key: 'N' },
  { id: 'room', label: 'חדר', key: 'R' },
  { id: 'select', label: 'בחירה ועריכה', key: 'V' },
]

export function ToolRail() {
  const tool = useEditor((s) => s.tool)
  const setTool = useEditor((s) => s.setTool)
  const { undo, redo, past, future } = useEditor()
  return (
    <nav className="flex shrink-0 flex-row gap-1 overflow-x-auto border-b border-rule bg-sheet p-2 md:w-44 md:flex-col md:border-b-0 md:border-e">
      {TOOLS.map((t) => (
        <button key={t.id} onClick={() => setTool(t.id)} className={`${btn} flex shrink-0 items-center justify-between gap-3 text-start ${tool === t.id ? 'bg-graphite text-white' : 'bg-black/[0.04] hover:bg-black/[0.08]'}`}>
          <span>{t.label}</span>
          <kbd className="hidden text-[10px] opacity-50 md:inline">{t.key}</kbd>
        </button>
      ))}
      <div className="flex gap-1 md:mt-2">
        <button className={`${btn} bg-black/[0.04] hover:bg-black/[0.08]`} onClick={undo} disabled={!past.length} title="Ctrl+Z">↶ בטל</button>
        <button className={`${btn} bg-black/[0.04] hover:bg-black/[0.08]`} onClick={redo} disabled={!future.length} title="Ctrl+Shift+Z">↷</button>
      </div>
    </nav>
  )
}

const HINTS: Record<Tool, string> = {
  select: 'לחצו על קיר, פתח או חדר כדי לבחור. גררו נקודות קצה של קיר, או דלת/חלון לאורך הקיר. Delete למחיקה.',
  calibrate: 'לחצו על שתי נקודות שהמרחק ביניהן ידוע (למשל קו מידה בשרטוט), ואז הקלידו את המרחק האמיתי.',
  wall: 'לחיצה מתחילה קיר, לחיצה נוספת מסיימת וממשיכה לקיר הבא. Esc, קליק ימני או דאבל-קליק מסיימים את הרצף.',
  door: 'לחצו על קיר כדי להוסיף דלת.',
  window: 'לחצו על קיר כדי להוסיף חלון.',
  room: 'גררו מלבן מפינה לפינה של חדר. כל חדר מקבל רצפה, תקרה ושם במפה.',
}

function Num({ label, value, onChange, step = 0.05 }: { label: string; value: number; onChange: (v: number) => void; step?: number }) {
  return (
    <label className="flex items-center justify-between gap-2 text-sm">
      <span className="text-black/60">{label}</span>
      <input type="number" className={field} step={step} min={0} value={+value.toFixed(3)} onChange={(e) => {
        const v = parseFloat(e.target.value)
        if (Number.isFinite(v) && v >= 0) onChange(v)
      }} />
    </label>
  )
}

export function SidePanel() {
  const s = useEditor()
  const { plan } = s
  const [meters, setMeters] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const wall = plan.walls.find((w) => w.id === s.selectedId)
  const opening = plan.openings.find((o) => o.id === s.selectedId)
  const room = plan.rooms.find((r) => r.id === s.selectedId)
  const totalLen = plan.walls.reduce((sum, w) => sum + wallLengthM(w, plan.metersPerPx), 0)
  const section = 'space-y-2 border-b border-rule p-4'
  const h = 'text-xs font-semibold text-black/45'
  const del = `${btn} w-full bg-rose-50 text-redpen hover:bg-rose-100`

  return (
    <aside className="max-h-72 shrink-0 overflow-y-auto border-t border-rule bg-sheet md:max-h-none md:w-80 md:border-s md:border-t-0">
      <div className={section}>
        <div className="text-sm leading-relaxed text-black/75">{HINTS[s.tool]}</div>
      </div>

      <div className={section}>
        <div className={h}>תוכנית רקע</div>
        <button className={`${btn} w-full bg-black/[0.04] hover:bg-black/[0.08]`} disabled={busy} onClick={() => file.current?.click()}>
          {busy ? 'טוען…' : plan.image ? 'החלפת התוכנית (PDF או תמונה)' : 'העלאת תוכנית (PDF או תמונה)'}
        </button>
        {plan.image && (
          <button
            className={`${btn} w-full bg-black/[0.04] hover:bg-black/[0.08]`}
            disabled={busy}
            onClick={async () => {
              if (plan.walls.length && !confirm('הזיהוי יחליף את הקירות שכבר משורטטים. אפשר לבטל אחר כך. להמשיך?')) return
              setBusy(true)
              await retraceOpen()
              setBusy(false)
            }}
          >
            {busy ? 'קורא את התוכנית…' : 'זיהוי קירות אוטומטי מהתוכנית'}
          </button>
        )}
        {err && <div className="text-sm text-redpen">{err}</div>}
        <input ref={file} type="file" accept="application/pdf,image/png,image/jpeg,image/webp" hidden onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f) return
          setBusy(true)
          setErr(null)
          try {
            await uploadImage(await readPlanFile(f))
          } catch (x) {
            setErr((x as Error).message || 'לא הצלחנו לפתוח את הקובץ. נסו PDF או תמונה (JPG, PNG).')
          } finally {
            setBusy(false)
          }
        }} />
      </div>

      <div className={section}>
        <div className={h}>קנה מידה</div>
        {plan.calibrated ? (
          <div className="text-sm text-emerald-700">מכויל · 1 מ' = {(1 / plan.metersPerPx).toFixed(1)} פיקסלים</div>
        ) : (
          <div className="text-sm text-amber-700">המידות עדיין משוערות. כיילו קנה מידה כדי שהמידות יהיו נכונות.</div>
        )}
        {s.calibration && (
          <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); s.applyCalibration(parseFloat(meters)); setMeters('') }}>
            <span className="text-sm">מרחק אמיתי:</span>
            <input autoFocus className={field} type="number" step="0.01" min="0" value={meters} onChange={(e) => setMeters(e.target.value)} placeholder="מטרים" />
            <button className={`${btn} bg-graphite text-white`}>שמירת המרחק</button>
          </form>
        )}
      </div>

      {wall && (
        <div className={section}>
          <div className={h}>קיר</div>
          <div className="text-sm">אורך: {wallLengthM(wall, plan.metersPerPx).toFixed(2)} מ'</div>
          <Num label="עובי (מ')" value={wall.thickness} step={0.01} onChange={(v) => s.updateWall(wall.id, { thickness: v })} />
          <Num label="גובה (מ')" value={wall.height} onChange={(v) => s.updateWall(wall.id, { height: v })} />
          <button className={del} onClick={s.deleteSelected}>מחיקת קיר</button>
        </div>
      )}
      {opening && (
        <div className={section}>
          <div className={h}>{opening.kind === 'door' ? 'דלת' : 'חלון'}</div>
          <Num label="רוחב (מ')" value={opening.width} onChange={(v) => s.updateOpening(opening.id, { width: v })} />
          <Num label="גובה (מ')" value={opening.height} onChange={(v) => s.updateOpening(opening.id, { height: v })} />
          {opening.kind === 'window' && <Num label="גובה אדן (מ')" value={opening.sill} onChange={(v) => s.updateOpening(opening.id, { sill: v })} />}
          <label className="flex items-center justify-between gap-2 text-sm">
            <span className="text-black/60">מיקום על הקיר</span>
            <input type="range" min={0} max={1} step={0.005} value={opening.t} onChange={(e) => s.updateOpening(opening.id, { t: parseFloat(e.target.value) })} />
          </label>
          <button className={del} onClick={s.deleteSelected}>מחיקה</button>
        </div>
      )}
      {room && (
        <div className={section}>
          <div className={h}>חדר</div>
          <label className="flex items-center justify-between gap-2 text-sm">
            <span className="text-black/60">שם</span>
            <input className={`${field} w-40`} value={room.name} onChange={(e) => s.updateRoom(room.id, { name: e.target.value })} />
          </label>
          <div className="text-xs text-black/50">את הריצוף בוחרים בלשונית "גמרים".</div>
          <button className={del} onClick={s.deleteSelected}>מחיקת חדר</button>
        </div>
      )}

      <div className="p-4 text-xs text-black/50">
        {plan.walls.length} קירות · {totalLen.toFixed(1)} מ' · {plan.openings.filter((o) => o.kind === 'door').length} דלתות · {plan.openings.filter((o) => o.kind === 'window').length} חלונות · {plan.rooms.length} חדרים
      </div>
    </aside>
  )
}
