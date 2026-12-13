import { Plus } from 'lucide-react'
import { useMemo } from 'react'
import { PlanView } from '../inspect/PlanView'
import { projectPlan } from '../project/convert'
import { isOpen, SEVERITY } from '../project/inspection'
import { useApp } from '../project/store'
import type { Project } from '../project/types'
import { primary, Shell } from './Shell'

/** Each project is shown by its own plan, with its open defects already on it. */
function ProjectCard({ p }: { p: Project }) {
  const plan = useMemo(() => projectPlan(p), [p.source, p.drawing, p.name]) // eslint-disable-line react-hooks/exhaustive-deps
  const open = (p.defects ?? []).filter(isOpen)
  const comments = p.comments.filter((c) => c.status !== 'done').length
  const last = [...(p.visits ?? [])].sort((a, b) => a.date.localeCompare(b.date)).at(-1)
  const markers = open.map((d) => ({ id: d.id, no: d.no, x: d.x, z: d.z, color: SEVERITY[d.severity].color }))

  return (
    <a href={`#/p/${p.id}`} className="group block overflow-hidden rounded-[var(--radius-sheet)] bg-sheet ring-1 ring-line transition hover:ring-ink/40">
      <div className="relative h-44 border-b border-line bg-paper">
        {plan.walls.length ? (
          <PlanView plan={plan} markers={markers} className="h-full p-2" print />
        ) : p.drawing.image ? (
          <img src={p.drawing.image.src} alt="" className="h-full w-full object-contain p-2 opacity-80" />
        ) : (
          <div className="grid-paper grid h-full place-items-center text-sm text-ink/55">התוכנית עוד לא שורטטה</div>
        )}
        {p.source === 'demo' && <span className="absolute end-2 top-2 rounded-full bg-sheet px-2.5 py-0.5 text-xs font-medium ring-1 ring-line">דוגמה</span>}
      </div>
      <div className="p-4">
        <div className="font-bold underline-offset-4 group-hover:underline">{p.name}</div>
        <div className="truncate text-sm text-ink/60">{[p.client, p.address].filter(Boolean).join(', ') || 'עוד לא הוזנו לקוח וכתובת'}</div>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <span className={open.length ? 'font-semibold text-crit' : 'text-ink/60'}>{open.length ? `${open.length} ליקויים פתוחים` : 'אין ליקויים פתוחים'}</span>
          <span className="text-ink/60">{last ? `ביקור אחרון ${last.date.split('-').reverse().join('.')}` : 'עוד לא היה ביקור'}</span>
          {comments > 0 && <span className="font-semibold text-tag-deep">{comments} הערות לקוח</span>}
        </div>
      </div>
    </a>
  )
}

export function Dashboard() {
  const projects = useApp((s) => s.projects)
  return (
    <Shell
      actions={
        <a href="#/new" className={`${primary} flex items-center gap-1.5`}>
          <Plus className="size-4" strokeWidth={2.25} />
          פרויקט חדש
        </a>
      }
    >
      <div className="mx-auto max-w-5xl p-4 sm:p-6">
        <h1 className="text-2xl font-bold sm:text-3xl">הפרויקטים שלי</h1>
        <p className="mb-6 mt-1 max-w-[60ch] text-ink/65">כל פרויקט הוא תוכנית אחת: מסמנים עליה ליקויים בכל ביקור, מפיקים דוח ממותג, ומראים ללקוח סיור תלת-ממד.</p>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((p) => (
            <ProjectCard key={p.id} p={p} />
          ))}
          <a href="#/new" className="grid-paper flex min-h-60 flex-col items-center justify-center gap-2 rounded-[var(--radius-sheet)] text-ink/70 ring-1 ring-line transition hover:text-ink hover:ring-ink/40">
            <span className="grid size-12 place-items-center rounded-full bg-sheet ring-1 ring-line">
              <Plus className="size-5" strokeWidth={2} />
            </span>
            <span className="font-semibold">פרויקט חדש</span>
            <span className="text-sm">מעלים PDF או תמונה של התוכנית</span>
          </a>
        </div>
      </div>
    </Shell>
  )
}
