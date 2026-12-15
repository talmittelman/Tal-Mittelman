import { useMemo } from 'react'
import type { Room } from '../data/plan'
import { projectPlan } from '../project/convert'
import { findOption, baseFloorId } from '../project/pricing'
import { catalogOf, useApp, useProject } from '../project/store'
import { CommentsTab } from './tabs/CommentsTab'
import { FinishesTab } from './tabs/FinishesTab'
import { PlanTab } from './tabs/PlanTab'
import { ShareTab } from './tabs/ShareTab'
import { TourTab } from './tabs/TourTab'
import { Shell } from './Shell'

// The designer's loop: design it, pick materials, present it, read the client's feedback.
// The full-screen 3D walk stays reachable at /tour (links from comments and the assistant) but has no
// tab of its own: Design already shows the walk beside the plan.
const TABS = [
  { id: 'plan', label: 'Design' },
  { id: 'share', label: 'Present' },
  { id: 'comments', label: 'Feedback' },
] as const

export type TabId = (typeof TABS)[number]['id'] | 'tour' | 'finishes'

export function ProjectPage({ id, tab: asked }: { id: string; tab?: TabId }) {
  const project = useProject(id)
  const settings = useApp((s) => s.settings)
  const catalog = catalogOf(settings)
  const drawing = project?.drawing
  const plan = useMemo(() => (project ? projectPlan(project) : null), [project?.source, project?.name, drawing]) // eslint-disable-line react-hooks/exhaustive-deps
  const floors = project?.floors
  const floorOf = useMemo(() => (r: Room) => findOption(catalog, baseFloorId({ floors: floors ?? {} }, r)), [catalog, floors])

  if (!project || !plan) {
    return (
      <Shell>
        <div className="p-10 text-center text-muted">
          This project isn’t in this browser. <a className="underline" href="#/">Back to projects</a>
        </div>
      </Shell>
    )
  }

  const open = project.comments.filter((c) => c.status !== 'done').length
  const empty = project.source !== 'demo' && !project.drawing?.walls.length
  const tab: TabId = asked ?? 'plan'
  // Paint picked in words (assistant) wins over the catalog finish.
  const wallColor = project.drawing?.wallPaint ?? findOption(catalog, project.wallFinish)?.color ?? '#efebe4'

  // A drawn project lives in the planner: Present and Feedback open over it, as in the Figma screens.
  if (project.source !== 'demo' && (tab === 'plan' || tab === 'share' || tab === 'comments'))
    return <PlanTab project={project} plan={plan} floorOf={floorOf} wallColor={wallColor} overlay={tab === 'share' ? 'present' : tab === 'comments' ? 'feedback' : null} />

  return (
    <Shell crumbs={<span className="font-medium">{project.name}</span>}>
      <div className="flex h-full flex-col">
        {/* The planner workspace has its own top bar with Feedback and Present. */}
        {<nav className="flex shrink-0 gap-1 overflow-x-auto border-b border-line bg-surface px-3">
          {TABS.map((t) => (
            <a key={t.id} href={`#/p/${id}/${t.id}`} className={`shrink-0 border-b-2 px-3 py-2.5 text-sm ${tab === t.id || (tab === 'tour' && t.id === 'plan') ? 'border-ink font-semibold' : 'border-transparent text-muted hover:text-ink'}`}>
              {t.label}
              {t.id === 'comments' && open > 0 && <span className="ms-1.5 rounded-control bg-medium px-1.5 text-xs tabular-nums text-white">{open}</span>}
              {t.id === 'plan' && empty && <span className="ms-1.5 rounded-control bg-action px-1.5 text-xs font-semibold text-on-action">Start here</span>}
            </a>
          ))}
        </nav>}
        <div className="min-h-0 flex-1">
          {/* The sample is locked, so its Design tab shows the 3D walk (it offers an editable copy). */}
          {tab === 'plan' && project.source === 'demo' && <TourTab project={project} plan={plan} floorOf={floorOf} wallColor={wallColor} />}
          {tab === 'plan' && project.source !== 'demo' && <PlanTab project={project} plan={plan} floorOf={floorOf} wallColor={wallColor} />}
          {tab === 'tour' && <TourTab project={project} plan={plan} floorOf={floorOf} wallColor={wallColor} />}
          {tab === 'finishes' && <FinishesTab project={project} plan={plan} catalog={catalog} />}
          {tab === 'share' && <ShareTab project={project} plan={plan} catalog={catalog} pro={settings.pro} />}
          {tab === 'comments' && <CommentsTab project={project} plan={plan} catalog={catalog} />}
        </div>
      </div>
    </Shell>
  )
}
