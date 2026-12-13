import { useMemo } from 'react'
import { PlanView } from '../inspect/PlanView'
import { projectPlan } from '../project/convert'
import { fmtDate, SEVERITY, visitsOf } from '../project/inspection'
import { useApp } from '../project/store'
import type { Project } from '../project/types'
import { accent, Shell } from './Shell'

export function Dashboard() {
  const projects = useApp((s) => s.projects)
  return (
    <Shell actions={<a href="#/new" className={accent}>+ פרויקט חדש</a>}>
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <h1 className="font-display text-6xl leading-[0.9] sm:text-7xl">הפרויקטים שלי</h1>
        <p className="mb-8 mt-2 max-w-[60ch] text-pencil">ליקויים מהטלפון, דוח ביקור ממותג בלחיצה, וסיור תלת-ממד שהלקוח מבין.</p>
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((p) => (
            <Sheet key={p.id} project={p} />
          ))}
          <a
            href="#/new"
            className="grid min-h-72 place-items-center rounded-tool border-2 border-dashed border-rule text-pencil transition-colors hover:border-graphite hover:text-graphite"
          >
            <span className="text-center">
              <span className="block text-3xl leading-none">+</span>
              פרויקט חדש מתוכנית PDF או תמונה
            </span>
          </a>
        </div>
      </div>
    </Shell>
  )
}

/** A project as a drawing sheet: the plan with today's red-pen marks, and a title block underneath. */
function Sheet({ project: p }: { project: Project }) {
  const plan = useMemo(() => projectPlan(p), [p.source, p.drawing]) // eslint-disable-line react-hooks/exhaustive-deps
  const open = (p.defects ?? []).filter((d) => d.status !== 'verified')
  const comments = p.comments.filter((c) => c.status !== 'done').length
  const last = visitsOf(p).at(-1)
  const hasPlan = plan.walls.length > 0

  return (
    <a href={`#/p/${p.id}`} className="group flex flex-col overflow-hidden rounded-tool border border-graphite/80 bg-sheet transition-colors hover:border-graphite">
      <div className="relative h-52 border-b border-graphite/80">
        {hasPlan ? (
          <PlanView plan={plan} markers={open.map((d) => ({ id: d.id, no: d.no, x: d.x, z: d.z, color: SEVERITY[d.severity].color }))} className="pointer-events-none h-full" print />
        ) : p.drawing.image ? (
          <img src={p.drawing.image.src} alt="" className="h-full w-full object-contain p-3 mix-blend-multiply" />
        ) : (
          <div className="grid h-full place-items-center text-sm text-pencil">עוד אין תוכנית</div>
        )}
        {p.source === 'demo' && <span className="absolute right-2 top-2 rounded-tool bg-graphite px-2 py-0.5 text-xs text-sheet">דוגמה</span>}
      </div>
      {/* Title block, as on a drawing sheet: each cell is one fact. */}
      <div className="grid grid-cols-3 text-sm">
        <div className="col-span-3 border-b border-rule px-3 py-2.5">
          <div className="truncate font-semibold group-hover:underline">{p.name}</div>
          <div className="truncate text-xs text-pencil">{[p.client, p.address].filter(Boolean).join(', ') || 'עוד לא הוזנו לקוח וכתובת'}</div>
        </div>
        <Cell label="ליקויים פתוחים" value={open.length} red={open.length > 0} />
        <Cell label="ביקור אחרון" value={last ? fmtDate(last.date) : 'אין'} />
        <Cell label="הערות לקוח" value={comments} last />
      </div>
    </a>
  )
}

function Cell({ label, value, red, last }: { label: string; value: string | number; red?: boolean; last?: boolean }) {
  return (
    <div className={`px-3 py-2 ${last ? '' : 'border-e border-rule'}`}>
      <div className="text-[11px] text-pencil">{label}</div>
      <div className={`tabular-nums font-semibold ${red ? 'text-redpen' : ''}`}>{value}</div>
    </div>
  )
}
