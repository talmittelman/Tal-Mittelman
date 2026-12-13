import { useState } from 'react'
import type { Plan, Room } from '../../data/plan'
import { uid, useApp } from '../../project/store'
import { PRO_FALLBACK, type FinishOption, type Project, type StageId } from '../../project/types'
import { query } from '../../router'
import { TourView } from '../../tour/TourView'
import { defectMarkers } from '../../project/inspection'

export function TourTab({ project, plan, floorOf, wallColor }: { project: Project; plan: Plan; floorOf: (r: Room) => FinishOption | undefined; wallColor: string }) {
  const hasFurniture = plan.furniture.length > 0
  const [stage, setStage] = useState<StageId>(hasFurniture ? 'furniture' : 'finish')
  const q = query()
  const pinId = q.get('pin')
  const defectId = q.get('defect')
  const focus = project.comments.find((c) => c.id === pinId) ?? project.defects?.find((d) => d.id === defectId) ?? null

  if (!plan.walls.length) {
    return (
      <div className="grid h-full place-items-center p-8 text-center text-black/60">
        <div>
          עוד אין קירות בתוכנית. <a className="underline" href={`#/p/${project.id}/plan`}>לשרטוט התוכנית</a>
        </div>
      </div>
    )
  }

  return (
    <TourView
      plan={plan}
      title={project.name}
      stage={stage}
      stages={hasFurniture ? ['structure', 'plaster', 'finish', 'furniture'] : ['structure', 'plaster', 'finish']}
      onStage={setStage}
      floorOf={floorOf}
      wallColor={wallColor}
      pins={project.comments}
      markers={defectMarkers(project.defects ?? [])}
      focus={focus}
      onComment={(c) =>
        useApp.getState().update(project.id, (p) => ({
          ...p,
          comments: [...p.comments, { ...c, id: uid(), stage, author: 'pro', authorName: useApp.getState().settings.pro.name || PRO_FALLBACK, createdAt: Date.now(), status: 'open' }],
        }))
      }
    />
  )
}
