import { useRef, useState } from 'react'
import { wallLengthM } from './geometry'
import { exportGlb, readImage, readPlanJson, savePlanJson } from './io'
import { useEditor } from './store'
import { GLB_UNIT_SCALE, type GlbUnit, type Tool } from './types'

const btn = 'rounded-md px-2.5 py-1.5 text-sm transition-colors disabled:opacity-40'
const ghost = `${btn} bg-white/5 hover:bg-white/10`
const field = 'w-20 rounded bg-black/40 px-2 py-1 text-sm outline-none ring-1 ring-white/10 focus:ring-sky-400'

const TOOLS: { id: Tool; label: string; key: string }[] = [
  { id: 'select', label: 'בחירה', key: 'V' },
  { id: 'calibrate', label: 'כיול קנה מידה', key: 'C' },
  { id: 'wall', label: 'קיר', key: 'W' },
  { id: 'door', label: 'דלת', key: 'D' },
  { id: 'window', label: 'חלון', key: 'N' },
]

export function TopBar({ view, setView }: { view: 'split' | '2d' | '3d'; setView: (v: 'split' | '2d' | '3d') => void }) {
  const s = useEditor()
  const imgInput = useRef<HTMLInputElement>(null)
  const jsonInput = useRef<HTMLInputElement>(null)
  const glbInput = useRef<HTMLInputElement>(null)
  const [err, setErr] = useState<string | null>(null)
  const guard = async (fn: () => Promise<void> | void) => {
    try {
      setErr(null)
      await fn()
    } catch (e) {
      setErr((e as Error).message)
    }
  }
  return (
    <header className="flex flex-wrap items-center gap-2 border-b border-white/10 bg-[#12141a] px-3 py-2">
      <input
        className="w-44 rounded bg-transparent px-1 text-base font-medium outline-none focus:ring-1 focus:ring-sky-400"
        value={s.plan.name}
        onChange={(e) => useEditor.setState({ plan: { ...s.plan, name: e.target.value } })}
      />
      <span className="mx-1 h-5 w-px bg-white/10" />
      <button className={`${btn} bg-sky-600 hover:bg-sky-500`} onClick={() => imgInput.current?.click()}>
        העלאת תוכנית (תמונה)
      </button>
      <button className={ghost} onClick={() => glbInput.current?.click()}>
        ייבוא GLB (SketchUp / Revit)
      </button>
      <span className="mx-1 h-5 w-px bg-white/10" />
      <button className={ghost} onClick={() => savePlanJson(s.plan)}>שמירה</button>
      <button className={ghost} onClick={() => jsonInput.current?.click()}>פתיחה</button>
      <button className={ghost} onClick={() => guard(() => exportGlb(s.plan.name))} disabled={!s.plan.walls.length}>
        ייצוא GLB
      </button>
      <button className={ghost} onClick={() => confirm('להתחיל תוכנית חדשה? (אפשר לבטל עם Ctrl+Z)') && s.newPlan()}>חדש</button>
      <span className="mx-1 h-5 w-px bg-white/10" />
      <button className={ghost} onClick={s.undo} disabled={!s.past.length} title="Ctrl+Z">↶</button>
      <button className={ghost} onClick={s.redo} disabled={!s.future.length} title="Ctrl+Shift+Z">↷</button>
      <div className="ms-auto flex overflow-hidden rounded-md ring-1 ring-white/10">
        {(['2d', 'split', '3d'] as const).map((v) => (
          <button key={v} className={`px-3 py-1.5 text-sm ${view === v ? 'bg-white/15' : 'hover:bg-white/5'}`} onClick={() => setView(v)}>
            {v === '2d' ? 'תוכנית' : v === '3d' ? 'תלת-ממד' : 'מפוצל'}
          </button>
        ))}
      </div>
      {(err || s.saveError) && <div className="w-full text-sm text-rose-400">{err ?? s.saveError}</div>}

      <input ref={imgInput} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => {
        const f = e.target.files?.[0]
        if (f) guard(async () => { s.setImage(await readImage(f)); s.setTool('calibrate') })
        e.target.value = ''
      }} />
      <input ref={jsonInput} type="file" accept=".json,application/json" hidden onChange={(e) => {
        const f = e.target.files?.[0]
        if (f) guard(async () => s.loadPlan(await readPlanJson(f)))
        e.target.value = ''
      }} />
      <input ref={glbInput} type="file" accept=".glb,.gltf,model/gltf-binary" hidden onChange={(e) => {
        const f = e.target.files?.[0]
        if (f) s.setGlb({ url: URL.createObjectURL(f), name: f.name, unit: 'm', visible: true })
        e.target.value = ''
      }} />
    </header>
  )
}

export function ToolRail() {
  const tool = useEditor((s) => s.tool)
  const setTool = useEditor((s) => s.setTool)
  return (
    <nav className="flex flex-col gap-1 border-e border-white/10 bg-[#12141a] p-2">
      {TOOLS.map((t) => (
        <button key={t.id} onClick={() => setTool(t.id)} className={`${btn} flex items-center justify-between gap-3 text-start ${tool === t.id ? 'bg-sky-600' : 'bg-white/5 hover:bg-white/10'}`}>
          <span>{t.label}</span>
          <kbd className="text-[10px] opacity-60">{t.key}</kbd>
        </button>
      ))}
    </nav>
  )
}

const HINTS: Record<Tool, string> = {
  select: 'לחצו על קיר/פתח לבחירה. גררו נקודות קצה של קיר, או גררו דלת/חלון לאורך הקיר. Delete למחיקה.',
  calibrate: 'לחצו על שתי נקודות שהמרחק ביניהן ידוע (למשל קו מידה בשרטוט), ואז הקלידו את המרחק האמיתי.',
  wall: 'לחיצה = התחלה, לחיצה נוספת = סוף קיר (ממשיך אוטומטית). Esc / קליק ימני / דאבל-קליק לסיום שרשרת.',
  door: 'לחצו על קיר כדי להוסיף דלת.',
  window: 'לחצו על קיר כדי להוסיף חלון.',
}

function Num({ label, value, onChange, step = 0.05 }: { label: string; value: number; onChange: (v: number) => void; step?: number }) {
  return (
    <label className="flex items-center justify-between gap-2 text-sm">
      <span className="text-white/70">{label}</span>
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
  const wall = plan.walls.find((w) => w.id === s.selectedId)
  const opening = plan.openings.find((o) => o.id === s.selectedId)
  const totalLen = plan.walls.reduce((sum, w) => sum + wallLengthM(w, plan.metersPerPx), 0)
  const section = 'space-y-2 border-b border-white/10 p-3'
  const h = 'text-xs font-medium uppercase tracking-wide text-white/50'

  return (
    <aside className="w-72 shrink-0 overflow-y-auto border-s border-white/10 bg-[#12141a]">
      <div className={section}>
        <div className="text-sm text-white/80">{HINTS[s.tool]}</div>
      </div>

      <div className={section}>
        <div className={h}>קנה מידה</div>
        {plan.calibrated ? (
          <div className="text-sm text-emerald-400">מכויל · 1 מ' = {(1 / plan.metersPerPx).toFixed(1)} פיקסלים</div>
        ) : (
          <div className="text-sm text-amber-400">לא מכויל — המידות הן הערכה (1 פיקסל = 1 ס"מ). השתמשו בכלי הכיול.</div>
        )}
        {s.calibration && (
          <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); s.applyCalibration(parseFloat(meters)); setMeters('') }}>
            <span className="text-sm">מרחק אמיתי:</span>
            <input autoFocus className={field} type="number" step="0.01" min="0" value={meters} onChange={(e) => setMeters(e.target.value)} placeholder="מטרים" />
            <button className={`${btn} bg-sky-600`}>החל</button>
          </form>
        )}
      </div>

      {wall && (
        <div className={section}>
          <div className={h}>קיר</div>
          <div className="text-sm">אורך: {wallLengthM(wall, plan.metersPerPx).toFixed(2)} מ'</div>
          <Num label="עובי (מ')" value={wall.thickness} step={0.01} onChange={(v) => s.updateWall(wall.id, { thickness: v })} />
          <Num label="גובה (מ')" value={wall.height} onChange={(v) => s.updateWall(wall.id, { height: v })} />
          <button className={`${btn} w-full bg-rose-600/80 hover:bg-rose-600`} onClick={s.deleteSelected}>מחיקת קיר</button>
        </div>
      )}
      {opening && (
        <div className={section}>
          <div className={h}>{opening.kind === 'door' ? 'דלת' : 'חלון'}</div>
          <Num label="רוחב (מ')" value={opening.width} onChange={(v) => s.updateOpening(opening.id, { width: v })} />
          <Num label="גובה (מ')" value={opening.height} onChange={(v) => s.updateOpening(opening.id, { height: v })} />
          {opening.kind === 'window' && <Num label="גובה אדן (מ')" value={opening.sill} onChange={(v) => s.updateOpening(opening.id, { sill: v })} />}
          <label className="flex items-center justify-between gap-2 text-sm">
            <span className="text-white/70">מיקום על הקיר</span>
            <input type="range" min={0} max={1} step={0.005} value={opening.t} onChange={(e) => s.updateOpening(opening.id, { t: parseFloat(e.target.value) })} />
          </label>
          <button className={`${btn} w-full bg-rose-600/80 hover:bg-rose-600`} onClick={s.deleteSelected}>מחיקה</button>
        </div>
      )}

      <div className={section}>
        <div className={h}>תלת-ממד</div>
        <Check label="הצג מודל משורטט" checked={s.showTraced} onChange={(v) => s.set({ showTraced: v })} />
        <Check label="התוכנית על הרצפה" checked={s.showPlanOnFloor} onChange={(v) => s.set({ showPlanOnFloor: v })} />
        <button id="walk-toggle" className={`${btn} w-full ${s.walkMode ? 'bg-amber-600' : 'bg-emerald-600 hover:bg-emerald-500'}`} onClick={() => s.set({ walkMode: !s.walkMode })}>
          {s.walkMode ? 'חזרה למבט מלמעלה' : 'סיור בגוף ראשון'}
        </button>
      </div>

      {s.glb && (
        <div className={section}>
          <div className={h}>מודל מיובא</div>
          <div className="truncate text-sm" dir="ltr">{s.glb.name}</div>
          <label className="flex items-center justify-between gap-2 text-sm">
            <span className="text-white/70">יחידות הקובץ</span>
            <select className={field} value={s.glb.unit} onChange={(e) => s.setGlb({ ...s.glb!, unit: e.target.value as GlbUnit })}>
              {Object.keys(GLB_UNIT_SCALE).map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
          </label>
          <Check label="הצג" checked={s.glb.visible} onChange={(v) => s.setGlb({ ...s.glb!, visible: v })} />
          <button className={`${btn} w-full bg-white/5 hover:bg-white/10`} onClick={() => s.setGlb(null)}>הסרה</button>
        </div>
      )}

      <div className="p-3 text-xs text-white/50">
        {plan.walls.length} קירות · {totalLen.toFixed(1)} מ' אורך כולל · {plan.openings.filter((o) => o.kind === 'door').length} דלתות · {plan.openings.filter((o) => o.kind === 'window').length} חלונות
      </div>
    </aside>
  )
}

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  )
}
