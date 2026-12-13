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
    document.title = project ? `דוח הערות לקוח · ${project.name}` : 'דוח הערות לקוח'
  }, [project])
  if (!project || !plan) return null
  const catalog = catalogOf(settings)
  const roomName = (rid: string | null) => plan.rooms.find((r) => r.id === rid)?.name ?? '—'
  const received = project.links.filter((l) => l.received)

  return (
    <div className="print-root bg-white p-8 text-[#1f2a37] print:p-0" dir="rtl">
      <div className="mx-auto max-w-3xl">
        <div className="mb-6 flex gap-2 print:hidden">
          <button className="rounded-full bg-[#1f2a37] px-4 py-2 text-sm text-white" onClick={() => window.print()}>הדפסה / שמירה כ-PDF</button>
          <a className="rounded-full bg-black/5 px-4 py-2 text-sm" href={`#/p/${id}/comments`}>חזרה</a>
        </div>
        <header className="mb-6 border-b-2 border-[#1f2a37] pb-4">
          <div className="text-sm text-black/55">דוח הערות לקוח לפני ביצוע</div>
          <h1 className="text-2xl font-bold">{project.name}</h1>
          <div className="mt-1 text-sm">
            {[project.client && `לקוח: ${project.client}`, project.address, settings.pro.name && `הוכן על ידי ${settings.pro.name}${settings.pro.company ? `, ${settings.pro.company}` : ''}`].filter(Boolean).join(' · ')}
          </div>
          <div className="text-sm text-black/55">תאריך: {new Date().toLocaleDateString('he-IL')}</div>
        </header>

        <h2 className="mb-2 text-lg font-semibold">הערות ({project.comments.length})</h2>
        <table className="mb-8 w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-black/20 text-start">
              <th className="p-2 text-start">#</th>
              <th className="p-2 text-start">חדר</th>
              <th className="p-2 text-start">שלב</th>
              <th className="p-2 text-start">הערה</th>
              <th className="p-2 text-start">מאת</th>
              <th className="p-2 text-start">סטטוס</th>
            </tr>
          </thead>
          <tbody>
            {project.comments.map((c, i) => (
              <tr key={c.id} className="break-inside-avoid border-b border-black/10 align-top">
                <td className="p-2 font-bold">{i + 1}</td>
                <td className="p-2">{roomName(c.roomId)}</td>
                <td className="p-2">{STAGES.find((s) => s.id === c.stage)?.name}</td>
                <td className="whitespace-pre-wrap p-2">{c.text}</td>
                <td className="p-2">{c.authorName || (c.author === 'client' ? 'לקוח' : PRO_FALLBACK)}</td>
                <td className="p-2">{STATUS[c.status].label}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {received.map((l) => {
          const cost = upgradeCost(plan, catalog, l.received!.selections)
          return (
            <section key={l.id} className="mb-6 break-inside-avoid">
              <h2 className="mb-2 text-lg font-semibold">בחירות גמר: {l.received!.clientName || l.label}</h2>
              {cost.lines.length ? (
                <table className="w-full text-sm">
                  <tbody>
                    {cost.lines.map((x, i) => (
                      <tr key={i} className="border-b border-black/10"><td className="p-2">{x.label}</td><td className="p-2 text-end tabular-nums">{ils(x.amount)}</td></tr>
                    ))}
                    <tr className="font-bold"><td className="p-2">סה"כ תוספת</td><td className="p-2 text-end">{ils(cost.total)}</td></tr>
                  </tbody>
                </table>
              ) : (
                <p className="text-sm">ללא שדרוגים. הגמרים הבסיסיים נשארו.</p>
              )}
            </section>
          )
        })}
        <p className="mt-10 text-xs text-black/45">המודל התלת-ממדי ממחיש את התכנון ואינו מחליף תוכניות עבודה. מחירי השדרוגים לפי הקטלוג של {settings.pro.name || PRO_FALLBACK}.</p>
      </div>
    </div>
  )
}
