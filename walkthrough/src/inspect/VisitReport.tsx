// Branded visit report: what the inspector actually sells. Print → Save as PDF.
import { useEffect, useMemo } from 'react'
import { categoryOf, DEFECT_STATUS, fmtDate, SEVERITY, visitScope, visitsOf } from '../project/inspection'
import { projectPlan } from '../project/convert'
import { useApp, useProject } from '../project/store'
import type { Defect } from '../project/types'
import { STAGES } from '../project/types'
import { PlanView, PenNo } from './PlanView'

export function VisitReport({ id, visitId }: { id: string; visitId: string }) {
  const project = useProject(id)
  const pro = useApp((s) => s.settings.pro)
  const plan = useMemo(() => (project ? projectPlan(project) : null), [project?.source, project?.drawing]) // eslint-disable-line react-hooks/exhaustive-deps
  const visit = project?.visits?.find((v) => v.id === visitId)
  const no = project && visit ? visitsOf(project).findIndex((v) => v.id === visitId) + 1 : 0
  useEffect(() => {
    if (project && visit) document.title = `Inspection report ${no} · ${project.name} · ${fmtDate(visit.date)}`
  }, [project, visit, no])
  if (!project || !plan || !visit) return null

  const { found, carried } = visitScope(project, visit)
  const room = (rid: string | null) => plan.rooms.find((r) => r.id === rid)?.name ?? '—'
  const changedHere = (d: Defect) => d.history.filter((h) => h.visitId === visit.id).at(-1)
  const stillOpen = [...carried, ...found].filter((d) => d.status !== 'verified')
  const bySeverity = (['critical', 'major', 'minor'] as const).map((s) => [s, found.filter((d) => d.severity === s).length] as const)

  return (
    <div className="print-root bg-surface text-ink" dir="ltr">
      <div className="mx-auto max-w-3xl p-6 print:max-w-none print:p-0">
        <div className="mb-6 flex flex-wrap gap-2 print:hidden">
          <button className="rounded-button bg-action px-5 py-2.5 text-sm font-bold text-on-action" onClick={() => window.print()}>
            Print or save as PDF
          </button>
          <a className="rounded-control bg-black/5 px-4 py-2.5 text-sm" href={`#/p/${id}/v/${visitId}`}>
            Back to visit
          </a>
          {!pro.name && (
            <a className="rounded-control bg-amber-50 px-4 py-2.5 text-sm text-amber-800" href="#/settings">
              Add your logo, name and license number in Settings
            </a>
          )}
        </div>

        <header className="flex items-start justify-between gap-6 border-b-2 border-ink pb-4">
          <div>
            <div className="text-sm text-muted">Inspection report, visit {no}</div>
            <h1 className="text-2xl font-bold">{project.name}</h1>
            <div className="mt-1 text-sm">{[project.address, project.client && `Client: ${project.client}`].filter(Boolean).join(' · ')}</div>
            <div className="text-sm">
              Visit date: {fmtDate(visit.date)} · Stage: {STAGES.find((s) => s.id === visit.stage)?.name}
            </div>
          </div>
          <div className="shrink-0 text-end text-sm">
            {pro.logo && <img src={pro.logo} alt="" className="mb-2 ms-auto max-h-16 max-w-40 object-contain" />}
            <div className="font-semibold">{pro.name}</div>
            {pro.company && <div>{pro.company}</div>}
            {pro.license && <div>License {pro.license}</div>}
            <div dir="ltr" className="text-right">{[pro.phone, pro.email].filter(Boolean).join(' · ')}</div>
          </div>
        </header>

        <section className="my-5 grid grid-cols-2 gap-3 text-center sm:grid-cols-4">
          {[
            ['New defects', found.length],
            ['Open after this visit', stillOpen.length],
            ['Closed this visit', carried.filter((d) => changedHere(d)?.status === 'verified').length],
            ['New critical', bySeverity[0][1]],
          ].map(([l, n]) => (
            <div key={l as string} className="rounded-control border border-line p-3">
              <div className="text-2xl font-bold">{n}</div>
              <div className="text-xs text-muted">{l}</div>
            </div>
          ))}
        </section>

        {visit.notes && (
          <section className="mb-5">
            <h2 className="mb-1 font-semibold">General notes</h2>
            <p className="whitespace-pre-wrap text-sm leading-relaxed">{visit.notes}</p>
          </section>
        )}

        {(found.length > 0 || carried.length > 0) && (
          <section className="avoid-break mb-6">
            <h2 className="mb-2 font-semibold">Defect locations</h2>
            <PlanView
              print
              plan={plan}
              markers={[...carried, ...found].map((d) => ({ id: d.id, no: d.no, x: d.x, z: d.z, color: d.status === 'verified' ? DEFECT_STATUS.verified.color : SEVERITY[d.severity].color, faded: d.status === 'verified' }))}
              className="h-[360px] rounded-control border border-line"
            />
            <div className="mt-2 flex flex-wrap gap-4 text-xs text-muted">
              {(['critical', 'major', 'minor'] as const).map((s) => (
                <span key={s} className="flex items-center gap-1">
                  <span className="size-3 rounded-full" style={{ background: SEVERITY[s].color }} />
                  {SEVERITY[s].name}
                </span>
              ))}
              <span className="flex items-center gap-1">
                <span className="size-3 rounded-full border-2" style={{ borderColor: DEFECT_STATUS.verified.color }} />
                Closed
              </span>
            </div>
          </section>
        )}

        {found.length > 0 && <h2 className="mb-3 text-lg font-semibold">Defects found in this visit</h2>}
        <div className="space-y-4">
          {found.map((d) => (
            <article key={d.id} className="avoid-break rounded-control border border-line p-4">
              <div className="flex flex-wrap items-center gap-2">
                <PenNo no={d.no} color={SEVERITY[d.severity].color} />
                <span className="font-semibold">{categoryOf(d.category).name}</span>
                <span className="text-sm text-muted">· {room(d.roomId)}</span>
                <span className="ms-auto rounded-control px-2 py-0.5 text-xs" style={{ background: SEVERITY[d.severity].color + '22', color: SEVERITY[d.severity].color }}>
                  Severity: {SEVERITY[d.severity].name}
                </span>
              </div>
              {d.text && <p className="mt-2 text-sm leading-relaxed">{d.text}</p>}
              {d.standard && <p className="mt-1 text-xs text-muted">Requirement: {d.standard}</p>}
              {d.photos.length > 0 && (
                <div className={`mt-3 grid gap-2 ${d.photos.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
                  {d.photos.slice(0, 4).map((src, i) => (
                    <img key={i} src={src} alt="" className={`w-full rounded-lg object-cover ${d.photos.length === 1 ? 'max-h-72' : 'h-44'}`} />
                  ))}
                </div>
              )}
              <div className="mt-2 text-xs text-muted">Status: {DEFECT_STATUS[d.status].name}{d.status === 'fixed' ? ', Not yet checked' : ''}</div>
            </article>
          ))}
        </div>

        {carried.length > 0 && (
          <section className="avoid-break mt-8">
            <h2 className="mb-2 text-lg font-semibold">Defects from earlier visits</h2>
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-black/20 text-muted">
                  <th className="p-2 text-start font-medium">#</th>
                  <th className="p-2 text-start font-medium">Defect</th>
                  <th className="p-2 text-start font-medium">Location</th>
                  <th className="p-2 text-start font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {carried.map((d) => (
                  <tr key={d.id} className="border-b border-line">
                    <td className="p-2">{d.no}</td>
                    <td className="p-2">
                      {categoryOf(d.category).name}
                      {d.text ? ` · ${d.text}` : ''}
                    </td>
                    <td className="p-2">{room(d.roomId)}</td>
                    <td className="p-2 font-medium" style={{ color: DEFECT_STATUS[d.status].color }}>
                      {DEFECT_STATUS[d.status].name}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        <footer className="avoid-break mt-10 flex items-end justify-between gap-6 border-t border-black/15 pt-4 text-sm">
          <p className="max-w-md text-xs leading-relaxed text-muted">
            This report records what was inspected and visible during the visit on the date and at the construction stage stated. Defects that were not visible at the time are not included. Defect locations are marked on the apartment plan. References to standards and specifications identify the requirement.
          </p>
          <div className="text-center">
            {pro.signature ? <img src={pro.signature} alt="Signature" className="mx-auto max-h-16" /> : <div className="h-12 w-40 border-b border-black/40" />}
            <div className="mt-1">{pro.name || 'Inspector’s signature'}</div>
          </div>
        </footer>
      </div>
    </div>
  )
}
