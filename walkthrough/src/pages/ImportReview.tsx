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
    readReturn(data).then(setR, () => setErr('The link didn’t open, probably because it was cut off when copied. Ask the client to send it again.'))
  }, [data])
  const project = useProject(r?.projectId ?? '')
  const link = project?.links.find((l) => l.id === r?.linkId)

  const body = (() => {
    if (err) return <p>{err}</p>
    if (!r) return <p>Reading the comments…</p>
    if (!project)
      return (
        <p>
          The project for these comments isn’t saved on this device. Open the link on the computer or phone where you created the project.
        </p>
      )
    if (link?.revoked) return <p>The client link was turned off, so the comments weren’t imported.</p>
    const fresh = r.comments.filter((c) => !project.comments.some((x) => x.id === c.id))
    return (
      <>
        <p className="mb-1">
          <b>{r.clientName || 'The client'}</b> sent {r.comments.length} comments on <b>{project.name}</b>, {fresh.length} of them new.
        </p>
        {link && link.expiresAt < r.sentAt && <p className="mb-2 text-sm text-amber-700">Note: these comments were sent after the link expired.</p>}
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
            Import into project
          </button>
          <a className={ghost} href="#/">Cancel</a>
        </div>
      </>
    )
  })()

  return (
    <Shell crumbs="Client comments">
      <div className="mx-auto max-w-xl p-6">
        <div className={`${card} p-6`}>{body}</div>
      </div>
    </Shell>
  )
}
