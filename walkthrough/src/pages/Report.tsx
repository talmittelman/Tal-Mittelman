import { useEffect, useMemo } from 'react'
import { ils } from '../project/catalog'
import { projectPlan } from '../project/convert'
import { upgradeCost } from '../project/pricing'
import { catalogOf, useApp, useProject } from '../project/store'
import { PRO_FALLBACK, STAGES } from '../project/types'
import { STATUS } from './tabs/CommentsTab'

/** Printable review report. "Save as PDF" from the browser's print dialog. */
export function Report({ id }: { id: string }) {
  const project = useProject(id)
  const settings = useApp((s) => s.settings)
  const plan = useMemo(() => (project ? projectPlan(project) : null), [project])
  useEffect(() => {
    document.title = project ? `Client comments report: ${project.name}` : 'Client comments report'
  }, [project])
  if (!project || !plan) return null
  const catalog = catalogOf(settings)
  const roomName = (rid: string | null) => plan.rooms.find((r) => r.id === rid)?.name ?? '—'
  const received = project.links.filter((l) => l.received)

  return (
    <div className="print-root bg-surface p-8 text-ink print:p-0" dir="ltr">
      <div className="mx-auto max-w-3xl">
        <div className="mb-6 flex gap-2 print:hidden">
          <button className="rounded-button bg-action px-4 py-2 text-sm font-bold text-on-action" onClick={() => window.print()}>Print or save as PDF</button>
          <a className="rounded-control bg-black/5 px-4 py-2 text-sm" href={`#/p/${id}/comments`}>Back</a>
        </div>
        <header className="mb-6 border-b-2 border-ink pb-4">
          <div className="text-sm text-muted">Client comments before construction</div>
          <h1 className="text-2xl font-bold">{project.name}</h1>
          <div className="mt-1 text-sm">
            {[project.client && `Client: ${project.client}`, project.address, settings.pro.name && `Prepared by ${settings.pro.name}${settings.pro.company ? `, ${settings.pro.company}` : ''}`].filter(Boolean).join(' · ')}
          </div>
          <div className="text-sm text-muted">Date: {new Date().toLocaleDateString('en-GB')}</div>
        </header>

        <h2 className="mb-2 text-lg font-semibold">Comments ({project.comments.length})</h2>
        <table className="mb-8 w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-black/20 text-start">
              <th className="p-2 text-start">#</th>
              <th className="p-2 text-start">Room</th>
              <th className="p-2 text-start">Stage</th>
              <th className="p-2 text-start">Comment</th>
              <th className="p-2 text-start">From</th>
              <th className="p-2 text-start">Status</th>
            </tr>
          </thead>
          <tbody>
            {project.comments.map((c, i) => (
              <tr key={c.id} className="break-inside-avoid border-b border-line align-top">
                <td className="p-2 font-bold">{i + 1}</td>
                <td className="p-2">{roomName(c.roomId)}</td>
                <td className="p-2">{STAGES.find((s) => s.id === c.stage)?.name}</td>
                <td className="whitespace-pre-wrap p-2">{c.text}</td>
                <td className="p-2">{c.authorName || (c.author === 'client' ? 'Client' : PRO_FALLBACK)}</td>
                <td className="p-2">{STATUS[c.status].label}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {received.map((l) => {
          const cost = upgradeCost(plan, catalog, l.received!.selections)
          return (
            <section key={l.id} className="mb-6 break-inside-avoid">
              <h2 className="mb-2 text-lg font-semibold">Finish choices: {l.received!.clientName || l.label}</h2>
              {cost.lines.length ? (
                <table className="w-full text-sm">
                  <tbody>
                    {cost.lines.map((x, i) => (
                      <tr key={i} className="border-b border-line"><td className="p-2">{x.label}</td><td className="p-2 text-end tabular-nums">{ils(x.amount)}</td></tr>
                    ))}
                    <tr className="font-bold"><td className="p-2">Total extra</td><td className="p-2 text-end">{ils(cost.total)}</td></tr>
                  </tbody>
                </table>
              ) : (
                <p className="text-sm">No upgrades. The standard finishes stay.</p>
              )}
            </section>
          )
        })}
        <p className="mt-10 text-xs text-muted">The 3D model illustrates the design and does not replace construction drawings. Upgrade prices follow the catalog of {settings.pro.name || PRO_FALLBACK}.</p>
      </div>
    </div>
  )
}
