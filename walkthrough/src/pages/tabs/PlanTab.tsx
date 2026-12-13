import { useEffect, useRef, useState } from 'react'
import { AssistantPanel } from '../../assistant/AssistantPanel'
import { applyOps } from '../../assistant/ops'
import { uploadImage } from '../../editor/autotrace'
import { readPlanFile } from '../../editor/io'
import { PlanCanvas } from '../../editor/PlanCanvas'
import { SidePanel, ToolRail } from '../../editor/Panels'
import { useEditor } from '../../editor/store'
import type { Tool } from '../../editor/types'
import { planToDrawing } from '../../project/convert'
import { useApp } from '../../project/store'
import type { Project } from '../../project/types'
import { go, query } from '../../router'

const KEY_TOOLS: Record<string, Tool> = { v: 'select', c: 'calibrate', w: 'wall', d: 'door', n: 'window', r: 'room' }

export function PlanTab({ project }: { project: Project }) {
  const ask = query().get('ai')
  const [assistant, setAssistant] = useState(ask != null)
  const walls = useEditor((s) => s.plan.walls.length)
  const image = useEditor((s) => !!s.plan.image)
  const [manual, setManual] = useState(query().get('draw') != null)

  useEffect(() => {
    useEditor.getState().open(project.id, project.drawing)
    setAssistant(query().get('ai') != null)
  }, [project.id]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement) return
      const s = useEditor.getState()
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        return e.shiftKey ? s.redo() : s.undo()
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') return s.redo()
      if (e.key === 'Delete' || e.key === 'Backspace') return s.deleteSelected()
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const t = KEY_TOOLS[e.key.toLowerCase()]
      if (t) s.setTool(t)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  if (project.source === 'demo') return <DemoPlan project={project} />

  return (
    <div className="flex h-full flex-col md:flex-row">
      <ToolRail />
      <main className="relative min-h-0 min-w-0 flex-1">
        <PlanCanvas />
        <AutoNotice />
        {!walls && !image && !manual && !assistant && <PlanStart onAssistant={() => setAssistant(true)} onManual={() => setManual(true)} />}
        {assistant ? (
          <AssistantPanel projectId={project.id} initial={ask || undefined} onClose={() => setAssistant(false)} />
        ) : (
          <button
            onClick={() => setAssistant(true)}
            className="fixed bottom-4 left-4 z-30 flex items-center gap-2 rounded-tool bg-survey md:absolute md:bottom-14 md:z-10 px-4 py-2.5 text-sm font-semibold text-graphite shadow-lg hover:bg-survey-deep"
          >
            <span className="rounded-[3px] bg-graphite px-1 text-[11px] font-bold leading-4 text-survey">AI</span>
            עוזר התוכנית
          </button>
        )}
      </main>
      <SidePanel />
    </div>
  )
}

/** First screen of an empty plan: the four ways in, so drawing is never a hidden tool. */
function PlanStart({ onAssistant, onManual }: { onAssistant: () => void; onManual: () => void }) {
  const file = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const template = (n: number) => {
    const s = useEditor.getState()
    s.commit((d) => applyOps(d, [{ op: 'create_plan', rooms_count: n, balcony: n >= 3 }]).drawing)
    s.setTool('select')
  }
  const option = 'flex flex-col items-start gap-1 rounded-tool border border-rule bg-sheet p-4 text-start transition-colors hover:border-graphite'
  return (
    <div className="fixed inset-0 z-40 overflow-y-auto bg-[#1b1e24]/80 p-4 backdrop-blur-sm md:absolute md:z-10" dir="rtl">
      <div className="mx-auto mt-[2vh] max-w-2xl md:mt-[6vh] rounded-tool bg-film p-5 shadow-2xl sm:p-6">
        <h2 className="font-display text-5xl leading-none">איך מתחילים את התוכנית?</h2>
        <p className="mb-5 mt-2 text-sm text-pencil">מכל דרך מגיעים לאותו מקום: תוכנית עם קירות, דלתות וחלונות, שאפשר לסמן עליה ליקויים ולסייר בה בתלת-ממד.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <button onClick={onAssistant} className={`${option} border-graphite bg-survey hover:bg-survey-deep sm:col-span-2`}>
            <span className="font-semibold">לתאר במילים לעוזר</span>
            <span className="text-sm">"דירת 4 חדרים עם מרפסת וחדר עבודה". התוכנית מוכנה תוך שנייה, ואפשר לשנות אותה במילים.</span>
          </button>
          <button className={option} disabled={busy} onClick={() => file.current?.click()}>
            <span className="font-semibold">{busy ? 'קורא את התוכנית…' : 'מתוכנית קיימת: PDF או תמונה'}</span>
            <span className="text-sm text-pencil">מעלים את תוכנית האדריכל, והקירות, הדלתות, החלונות והחדרים מזוהים לבד. אחר כך בודקים, מתקנים ומכיילים מרחק אחד.</span>
          </button>
          <div className={option}>
            <span className="font-semibold">להתחיל מתבנית</span>
            <span className="mb-1 text-sm text-pencil">דירה טיפוסית, ואז מתאימים.</span>
            <span className="flex flex-wrap gap-1.5">
              {[3, 4, 5].map((n) => (
                <button key={n} onClick={() => template(n)} className="rounded-tool bg-graphite px-3 py-1.5 text-sm text-sheet hover:bg-black">
                  {n} חדרים
                </button>
              ))}
            </span>
          </div>
          <button onClick={onManual} className={`${option} sm:col-span-2`}>
            <span className="font-semibold">לשרטט ידנית מאפס</span>
            <span className="text-sm text-pencil">קיר אחרי קיר על רשת של מטר.</span>
          </button>
        </div>
        {err && <div className="mt-3 text-sm text-redpen">{err}</div>}
        <a href="#/" className="mt-4 inline-block text-sm text-pencil underline underline-offset-4 md:hidden">
          חזרה לפרויקטים
        </a>
        <input
          ref={file}
          type="file"
          accept="application/pdf,image/png,image/jpeg,image/webp"
          hidden
          onChange={async (e) => {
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
          }}
        />
      </div>
    </div>
  )
}

/** The demo apartment is built in code; a copy of it can be edited like any drawn plan. */
function DemoPlan({ project }: { project: Project }) {
  const copy = async () => {
    const p = await useApp.getState().create({ name: `${project.name} (עותק לעריכה)`, client: project.client, address: project.address, drawing: planToDrawing(project) })
    go(`/p/${p.id}/plan?ai=`)
  }
  return (
    <div className="grid h-full place-items-center p-8 text-center">
      <div className="max-w-md">
        <h2 className="font-display text-5xl leading-none">התוכנית של דירת הדמו</h2>
        <p className="mt-2 text-sm text-pencil">דירת הדמו נעולה לעריכה כדי שתמיד תהיה דוגמה נקייה. אפשר ליצור ממנה עותק ולשנות בו הכל: קירות, חדרים, ובמילים דרך העוזר.</p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <button onClick={copy} className="rounded-tool bg-survey px-4 py-2 text-sm font-semibold text-graphite hover:bg-survey-deep">
            עותק לעריכה עם עוזר AI
          </button>
          <a href="#/new" className="rounded-tool px-4 py-2 text-sm ring-1 ring-inset ring-rule hover:bg-black/[0.04]">
            פרויקט חדש
          </a>
        </div>
      </div>
    </div>
  )
}

/** After a plan was read automatically: what was found, and the two things left to do. */
function AutoNotice() {
  const plan = useEditor((s) => s.plan)
  const [hidden, setHidden] = useState(false)
  if (!plan.auto || plan.calibrated || hidden || !plan.walls.length) return null
  const doors = plan.openings.filter((o) => o.kind === 'door').length
  const windows = plan.openings.length - doors
  return (
    <div className="absolute inset-x-3 top-3 z-20 mx-auto max-w-xl rounded-tool border border-graphite bg-sheet p-3 text-sm shadow-lg" dir="rtl" role="status">
      <div className="flex items-start gap-2">
        <div className="flex-1">
          <div className="font-semibold">
            זיהינו {plan.walls.length} קירות, {doors} דלתות, {windows} חלונות ו-{plan.rooms.length} חדרים
          </div>
          <div className="mt-0.5 text-pencil">
            בדקו מול התוכנית ותקנו בכלי "בחירה ועריכה". אחר כך כיילו מרחק אחד שאתם יודעים, למשל רוחב דלת, כדי שכל המידות יהיו מדויקות.
          </div>
          <button onClick={() => useEditor.getState().setTool('calibrate')} className="mt-2 rounded-tool bg-graphite px-3 py-1.5 text-sheet">
            לכיול המידה
          </button>
        </div>
        <button onClick={() => setHidden(true)} className="rounded-tool px-2 py-1 text-pencil hover:bg-black/5" aria-label="סגירה">
          ✕
        </button>
      </div>
    </div>
  )
}
