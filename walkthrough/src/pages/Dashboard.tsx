import { useMemo, useRef, useState } from 'react'
import { traceImage } from '../editor/autotrace'
import { readPlanFile } from '../editor/io'
import { emptyDrawing } from '../editor/types'
import { color } from '../design/tokens.gen'
import { PlanView } from '../editor/PlanView'
import { projectPlan } from '../project/convert'
import { useApp } from '../project/store'
import type { Project } from '../project/types'
import { go } from '../router'
import { accent, Shell } from './Shell'

export function Dashboard() {
  const projects = useApp((s) => s.projects)
  return (
    <Shell actions={<a href="#/new" className={accent}>+ New project</a>}>
      <div className="mx-auto max-w-[1104px] px-4 pb-16 pt-9 sm:px-6 lg:px-0">
        <h1 className="text-center font-display text-4xl font-semibold leading-[1.05] sm:text-5xl">My projects</h1>
        <p className="mx-auto mb-6 mt-3 max-w-[60ch] text-center text-muted">Turn a plan into design options your client can walk through, comment on and approve.</p>
        <QuickPlan />
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((p) => (
            <Sheet key={p.id} project={p} />
          ))}
        </div>
      </div>
    </Shell>
  )
}

/** A project card: its plan, who it is for, and where it stands with the client. */
function Sheet({ project: p }: { project: Project }) {
  const plan = useMemo(() => projectPlan(p), [p.source, p.drawing]) // eslint-disable-line react-hooks/exhaustive-deps
  const open = p.comments.filter((c) => c.status !== 'done' && c.author === 'client')
  const sent = p.links.filter((l) => !l.revoked).at(0)
  const status = !sent ? 'Draft' : 'With client'
  const hasPlan = plan.walls.length > 0
  const options = p.options?.length ?? 1
  const sub = [p.client, options > 1 ? `${options} options` : null, p.links.length > 1 ? `round ${p.links.length}` : null].filter(Boolean).join(', ') || p.address || 'No client yet'

  return (
    <a href={`#/p/${p.id}`} className="group flex flex-col overflow-hidden rounded-[12px] border border-line bg-surface transition-shadow hover:shadow-[0_10px_30px_-14px_rgb(26_28_30/0.35)]">
      <div className="relative grid h-52 place-items-center overflow-hidden border-b border-line bg-surface p-3">
        {hasPlan ? (
          <div className="absolute inset-x-[12%] inset-y-3 bg-canvas">
            <PlanView plan={plan} markers={open.map((c, i) => ({ id: c.id, no: i + 1, x: c.x, z: c.z, color: color.critical }))} className="pointer-events-none h-full w-full" print />
          </div>
        ) : p.drawing.image ? (
          <img src={p.drawing.image.src} alt="" className="h-full w-full object-contain mix-blend-multiply" />
        ) : (
          <span className="text-center text-sm text-muted">
            No plan yet
            <span className="mt-1 block font-semibold text-ink underline decoration-action decoration-2 underline-offset-4">Draw the plan</span>
          </span>
        )}
        {p.source === 'demo' && <span className="absolute left-3 top-3 rounded-pill bg-panel px-2.5 py-0.5 text-xs font-bold text-ink ring-1 ring-line">Sample</span>}
      </div>
      <div className="border-b border-line px-3.5 py-3">
        <div className="truncate text-[15px] font-bold group-hover:underline">{p.name}</div>
        <div className="truncate text-[13px] text-muted">{sub}</div>
      </div>
      <div className="grid grid-cols-3 text-sm">
        <Cell label="Status" value={status} />
        <Cell label="Client link" value={sent ? (sent.received ? `Reply ${fmtDay(sent.received.at)}` : `Sent ${fmtDay(sent.createdAt)}`) : 'Not sent'} />
        <Cell label="Open comments" value={open.length} red={open.length > 0} />
      </div>
    </a>
  )
}

function Cell({ label, value, red }: { label: string; value: string | number; red?: boolean }) {
  return (
    <div className="px-3.5 py-2.5">
      <div className="text-[11px] text-muted">{label}</div>
      <div className={`truncate font-bold tabular-nums ${red ? 'text-critical' : ''}`}>{value}</div>
    </div>
  )
}

const fmtDay = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

const PLAN_FILES = 'application/pdf,image/png,image/jpeg,image/webp'

/**
 * Describe an apartment, or hand over a sketch: either way you land on a project with a drawn plan.
 * A file or photo goes through the same plan reader as the upload in New project.
 */
function QuickPlan() {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [over, setOver] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const camera = useRef<HTMLInputElement>(null)

  const start = async () => {
    const brief = text.trim()
    const p = await useApp.getState().create({ name: brief ? brief.slice(0, 40) : 'New project' })
    go(`/p/${p.id}/plan?ai=${encodeURIComponent(brief)}`)
  }

  const upload = async (f: File | undefined) => {
    if (!f || busy) return
    setBusy(true)
    setErr(null)
    try {
      const image = await readPlanFile(f)
      const drawing = await traceImage(emptyDrawing(), image)
      const name = text.trim().slice(0, 40) || f.name.replace(/\.[^.]+$/, '').replace(/^image$/i, '') || 'Plan from sketch'
      const p = await useApp.getState().create({ name, drawing })
      go(`/p/${p.id}/plan`)
    } catch (e) {
      setErr((e as Error).message || 'Couldn’t open the file. Try a PDF or an image (JPG, PNG).')
      setBusy(false)
    }
  }

  return (
    <div className="mb-8">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          start()
        }}
        onDragOver={(e) => {
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setOver(false)
          upload(e.dataTransfer.files?.[0])
        }}
        aria-busy={busy}
        className={`flex flex-col gap-2.5 rounded-[12px] border bg-surface p-3 sm:flex-row sm:items-center ${over ? 'border-action ring-2 ring-action-soft' : 'border-ink'}`}
      >
        <span className="flex shrink-0 items-center gap-2 text-sm font-semibold">
          <span className="rounded-[4px] bg-action-soft px-1 text-[11px] font-bold leading-4 text-on-action-soft">AI</span>
          Start a plan
        </span>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={busy}
          placeholder={busy ? 'Reading your plan…' : 'Describe it: 4-room apartment with a balcony and a study'}
          className="h-12 min-w-0 flex-1 rounded-control border border-line-strong bg-white px-3 text-[15px] outline-none focus:border-ink"
        />
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => file.current?.click()}
            disabled={busy}
            title="Upload a PDF, a scan or a photo of your sketch. We read the walls, doors and rooms."
            className="flex h-12 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-button border border-line-strong bg-surface px-4 text-sm font-bold hover:bg-panel disabled:opacity-50 sm:flex-none"
          >
            <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 16V4M6 10l6-6 6 6M4 20h16" />
            </svg>
            {busy ? 'Reading…' : 'Upload sketch'}
          </button>
          <button
            type="button"
            onClick={() => camera.current?.click()}
            disabled={busy}
            aria-label="Take a photo of a sketch"
            className="flex items-center justify-center rounded-control border border-line-strong bg-surface px-3 py-2 hover:bg-panel disabled:opacity-50 sm:hidden"
          >
            <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
              <circle cx="12" cy="13" r="3.5" />
            </svg>
          </button>
          <button disabled={busy} className="h-12 flex-1 rounded-button bg-action px-5 text-sm font-bold text-on-action hover:bg-action-hover disabled:opacity-50 sm:flex-none">
            Create plan
          </button>
        </div>
        <input ref={file} type="file" accept={PLAN_FILES} hidden onChange={(e) => (upload(e.target.files?.[0]), (e.target.value = ''))} />
        <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => (upload(e.target.files?.[0]), (e.target.value = ''))} />
      </form>
      <p className={`mt-1.5 text-xs ${err ? 'text-critical' : 'text-muted'}`} role={err ? 'alert' : undefined}>
        {err ?? 'Describe the apartment, or upload a PDF, a scan or a photo of a sketch (you can drop it here). Either way you get a plan with walls, doors and rooms.'}
      </p>
    </div>
  )
}
