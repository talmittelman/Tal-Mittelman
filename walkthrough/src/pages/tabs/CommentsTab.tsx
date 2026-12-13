import { useState } from 'react'
import type { Plan } from '../../data/plan'
import { ils } from '../../project/catalog'
import { upgradeCost } from '../../project/pricing'
import { useApp } from '../../project/store'
import { PRO_FALLBACK, STAGES, type CommentStatus, type FinishOption, type Project } from '../../project/types'
import { go } from '../../router'
import { card, ghost, input, primary } from '../Shell'

export const STATUS: Record<CommentStatus, { label: string; cls: string }> = {
  open: { label: 'פתוח', cls: 'bg-orange-100 text-orange-800' },
  progress: { label: 'בטיפול', cls: 'bg-yellow-100 text-yellow-800' },
  done: { label: 'טופל', cls: 'bg-emerald-100 text-emerald-800' },
}

export function CommentsTab({ project, plan, catalog }: { project: Project; plan: Plan; catalog: FinishOption[] }) {
  const [filter, setFilter] = useState<'all' | CommentStatus>('all')
  const [importUrl, setImportUrl] = useState('')
  const update = (fn: (p: Project) => Project) => useApp.getState().update(project.id, fn)
  const roomName = (id: string | null) => plan.rooms.find((r) => r.id === id)?.name ?? 'מחוץ לחדרים'
  const shown = project.comments.map((c, i) => ({ c, n: i + 1 })).filter(({ c }) => filter === 'all' || c.status === filter)
  const received = project.links.filter((l) => l.received)

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto max-w-4xl space-y-6 p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold">הערות לקוח</h2>
            <p className="text-sm text-black/55">כל הערה מוצמדת לנקודה בסיור. "הצגה בסיור" פותח את הסיור מול הנקודה.</p>
          </div>
          <div className="flex gap-2">
            <select className={`${input} w-auto`} value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}>
              <option value="all">הכל ({project.comments.length})</option>
              {(Object.keys(STATUS) as CommentStatus[]).map((s) => (
                <option key={s} value={s}>{STATUS[s].label} ({project.comments.filter((c) => c.status === s).length})</option>
              ))}
            </select>
            <a className={primary} href={`#/p/${project.id}/report`}>דוח הערות לקוח</a>
          </div>
        </div>

        <div className="space-y-3">
          {shown.map(({ c, n }) => (
            <div key={c.id} className={`${card} flex gap-4 p-4`}>
              <div className="grid size-8 shrink-0 place-items-center rounded-full bg-[#1f2a37] text-sm font-bold text-white">{n}</div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-black/55">
                  <span className="font-semibold text-black/80">{roomName(c.roomId)}</span>
                  <span>· שלב {STAGES.find((s) => s.id === c.stage)?.name}</span>
                  <span>· {c.authorName || (c.author === 'client' ? 'לקוח' : PRO_FALLBACK)}</span>
                  <span>· {new Date(c.createdAt).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' })}</span>
                </div>
                <p className="mt-1 whitespace-pre-wrap">{c.text}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <select
                    className={`rounded-full px-3 py-1 text-xs font-medium outline-none ${STATUS[c.status].cls}`}
                    value={c.status}
                    onChange={(e) => update((p) => ({ ...p, comments: p.comments.map((x) => (x.id === c.id ? { ...x, status: e.target.value as CommentStatus } : x)) }))}
                  >
                    {(Object.keys(STATUS) as CommentStatus[]).map((s) => <option key={s} value={s}>{STATUS[s].label}</option>)}
                  </select>
                  <button className={`${ghost} py-1 text-xs`} onClick={() => go(`/p/${project.id}/tour?pin=${c.id}`)}>הצגה בסיור</button>
                  <button className={`${ghost} py-1 text-xs text-rose-700`} onClick={() => confirm('למחוק את ההערה? אי אפשר לבטל.') && update((p) => ({ ...p, comments: p.comments.filter((x) => x.id !== c.id) }))}>מחיקה</button>
                </div>
              </div>
            </div>
          ))}
          {!shown.length && (
            <div className={`${card} p-8 text-center text-sm text-black/50`}>
              עוד אין הערות לקוח. שלחו ללקוח קישור מהלשונית "קישור ללקוח", וההערות שלו יופיעו כאן.
            </div>
          )}
        </div>

        {received.length > 0 && (
          <div className="space-y-3">
            <h3 className="font-semibold">בחירות גמר של הלקוח</h3>
            {received.map((l) => {
              const cost = upgradeCost(plan, catalog, l.received!.selections)
              return (
                <div key={l.id} className={`${card} p-4 text-sm`}>
                  <div className="mb-2 font-medium">{l.received!.clientName || l.label}</div>
                  {cost.lines.length ? (
                    <ul className="space-y-1">
                      {cost.lines.map((x, i) => (
                        <li key={i} className="flex justify-between gap-3"><span>{x.label}</span><span className="tabular-nums">{ils(x.amount)}</span></li>
                      ))}
                      <li className="flex justify-between gap-3 border-t border-black/10 pt-1 font-semibold"><span>סה"כ תוספת</span><span>{ils(cost.total)}</span></li>
                    </ul>
                  ) : (
                    <div className="text-black/55">הלקוח נשאר עם הגמרים הבסיסיים.</div>
                  )}
                </div>
              )
            })}
          </div>
        )}

        <form
          className={`${card} space-y-2 p-4`}
          onSubmit={(e) => {
            e.preventDefault()
            const hash = importUrl.slice(importUrl.indexOf('#'))
            if (hash.startsWith('#/r/')) location.hash = hash
          }}
        >
          <div className="text-sm font-medium">קיבלתם הערות מלקוח בקישור?</div>
          <div className="text-xs text-black/50">לוחצים על הקישור שהלקוח שלח, או מדביקים אותו כאן.</div>
          <div className="flex gap-2">
            <input className={input} dir="ltr" value={importUrl} onChange={(e) => setImportUrl(e.target.value)} placeholder="https://…#/r/…" />
            <button className={ghost} disabled={!importUrl.includes('#/r/')}>ייבוא</button>
          </div>
        </form>
      </div>
    </div>
  )
}
