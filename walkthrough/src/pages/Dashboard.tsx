import { useMemo, useState } from 'react'
import { PlanView } from '../inspect/PlanView'
import { projectPlan } from '../project/convert'
import { fmtDate, SEVERITY, visitsOf } from '../project/inspection'
import { useApp } from '../project/store'
import type { Project } from '../project/types'
import { go } from '../router'
import { accent, Shell } from './Shell'

export function Dashboard() {
  const projects = useApp((s) => s.projects)
  return (
    <Shell actions={<a href="#/new" className={accent}>+ New project</a>}>
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <h1 className="font-display text-4xl font-semibold leading-[1.05] sm:text-5xl">My projects</h1>
        <p className="mb-6 mt-2 max-w-[60ch] text-muted">Defects from your phone, a branded visit report in one tap, and a 3D walkthrough your client understands.</p>
        <QuickPlan />
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((p) => (
            <Sheet key={p.id} project={p} />
          ))}
          <a
            href="#/new"
            className="grid min-h-72 place-items-center rounded-control border-2 border-dashed border-line text-muted transition-colors hover:border-ink hover:text-ink"
          >
            <span className="text-center">
              <span className="block text-3xl leading-none">+</span>
              New project: from a PDF or image, described to AI, or drawn from scratch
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
    <a href={`#/p/${p.id}`} className="group flex flex-col overflow-hidden rounded-control border border-ink/80 bg-surface transition-colors hover:border-ink">
      <div className="relative h-52 border-b border-ink/80">
        {hasPlan ? (
          <PlanView plan={plan} markers={open.map((d) => ({ id: d.id, no: d.no, x: d.x, z: d.z, color: SEVERITY[d.severity].color }))} className="pointer-events-none h-full" print />
        ) : p.drawing.image ? (
          <img src={p.drawing.image.src} alt="" className="h-full w-full object-contain p-3 mix-blend-multiply" />
        ) : (
          <div className="grid h-full place-items-center text-center text-sm text-muted">
            <span>
              No plan yet
              <span className="mt-1 block font-semibold text-ink underline decoration-action decoration-2 underline-offset-4">Draw the plan</span>
            </span>
          </div>
        )}
        {p.source === 'demo' && <span className="absolute left-2 top-2 rounded-pill bg-panel px-2.5 py-0.5 text-xs font-bold text-ink ring-1 ring-line">Sample</span>}
      </div>
      {/* Title block, as on a drawing sheet: each cell is one fact. */}
      <div className="grid grid-cols-3 text-sm">
        <div className="col-span-3 border-b border-line px-3 py-2.5">
          <div className="truncate font-semibold group-hover:underline">{p.name}</div>
          <div className="truncate text-xs text-muted">{[p.client, p.address].filter(Boolean).join(', ') || 'No client or address yet'}</div>
        </div>
        <Cell label="Open defects" value={open.length} red={open.length > 0} />
        <Cell label="Last visit" value={last ? fmtDate(last.date) : 'None'} />
        <Cell label="Client comments" value={comments} last />
      </div>
    </a>
  )
}

function Cell({ label, value, red, last }: { label: string; value: string | number; red?: boolean; last?: boolean }) {
  return (
    <div className={`px-3 py-2 ${last ? '' : 'border-e border-line'}`}>
      <div className="text-[11px] text-muted">{label}</div>
      <div className={`tabular-nums font-semibold ${red ? 'text-critical' : ''}`}>{value}</div>
    </div>
  )
}

/** Describe an apartment, get a project with a drawn plan: the shortest way from nothing to a model. */
function QuickPlan() {
  const [text, setText] = useState('')
  const start = async () => {
    const brief = text.trim()
    const p = await useApp.getState().create({ name: brief ? brief.slice(0, 40) : 'New project' })
    go(`/p/${p.id}/plan?ai=${encodeURIComponent(brief)}`)
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        start()
      }}
      className="mb-8 flex flex-col gap-2 rounded-control border border-ink bg-surface p-3 sm:flex-row sm:items-center"
    >
      <span className="flex shrink-0 items-center gap-2 text-sm font-semibold">
        <span className="rounded-[4px] bg-action-soft px-1 text-[11px] font-bold leading-4 text-on-action-soft">AI</span>
        Plan in words
      </span>
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="For example: 4-room apartment with a balcony and a study"
        className="min-w-0 flex-1 rounded-control border border-line bg-white px-3 py-2 text-sm outline-none focus:border-ink"
      />
      <button className="rounded-control bg-action px-4 py-2 text-sm font-semibold text-on-action hover:bg-action-hover">Create plan</button>
    </form>
  )
}
