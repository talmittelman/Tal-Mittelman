import { useEffect, useState } from 'react'
import { readReturn } from '../project/share'
import { useApp, useProject } from '../project/store'
import type { ReturnPayload } from '../project/types'
import { go } from '../router'
import { card, ghost, primary, Shell } from './Shell'

/** The professional opens the link the client sent back → comments and selections join the project. */
export function ImportReview({ data }: { data: string }) {
  const [r, setR] = useState<ReturnPayload | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    readReturn(data).then(setR, () => setErr('הקישור לא נפתח, כנראה שהוא נקטע בהעתקה. בקשו מהלקוח לשלוח אותו שוב.'))
  }, [data])
  const project = useProject(r?.projectId ?? '')
  const link = project?.links.find((l) => l.id === r?.linkId)

  const body = (() => {
    if (err) return <p>{err}</p>
    if (!r) return <p>קורא את ההערות…</p>
    if (!project)
      return (
        <p>
          הפרויקט של ההערות האלה לא שמור במכשיר הזה. פתחו את הקישור במחשב או בטלפון שבו יצרתם את הפרויקט.
        </p>
      )
    if (link?.revoked) return <p>הקישור של הלקוח הושבת, ולכן ההערות לא יובאו.</p>
    const fresh = r.comments.filter((c) => !project.comments.some((x) => x.id === c.id))
    return (
      <>
        <p className="mb-1">
          <b>{r.clientName || 'הלקוח'}</b> שלח {r.comments.length} הערות על <b>{project.name}</b>, {fresh.length} מהן חדשות.
        </p>
        {link && link.expiresAt < r.sentAt && <p className="mb-2 text-sm text-amber-700">שימו לב: ההערות נשלחו אחרי שתוקף הקישור פג.</p>}
        <div className="mt-4 flex gap-2">
          <button
            className={primary}
            onClick={() => {
              useApp.getState().update(project.id, (p) => ({
                ...p,
                comments: [...p.comments, ...fresh],
                links: p.links.map((l) => (l.id === r.linkId ? { ...l, received: { at: r.sentAt, clientName: r.clientName, selections: r.selections, count: r.comments.length } } : l)),
              }))
              go(`/p/${project.id}/comments`)
            }}
          >
            ייבוא לפרויקט
          </button>
          <a className={ghost} href="#/">ביטול</a>
        </div>
      </>
    )
  })()

  return (
    <Shell crumbs="הערות לקוח">
      <div className="mx-auto max-w-xl p-6">
        <div className={`${card} p-6`}>{body}</div>
      </div>
    </Shell>
  )
}
