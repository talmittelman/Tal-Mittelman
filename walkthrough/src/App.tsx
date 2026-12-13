import { useEffect } from 'react'
import { ClientTour } from './pages/ClientTour'
import { Dashboard } from './pages/Dashboard'
import { DemoTour } from './pages/DemoTour'
import { ImportReview } from './pages/ImportReview'
import { NewProject } from './pages/NewProject'
import { ProjectPage, type TabId } from './pages/ProjectPage'
import { Report } from './pages/Report'
import { Settings } from './pages/Settings'
import { useApp } from './project/store'
import { VisitPage } from './inspect/VisitPage'
import { VisitReport } from './inspect/VisitReport'
import { useRoute } from './router'

const TABS: TabId[] = ['visits', 'plan', 'tour', 'finishes', 'share', 'comments']

export function App() {
  const route = useRoute()
  const ready = useApp((s) => s.ready)
  const [head, a, b, c, d] = route

  // The client link and the public demo never touch the professional's storage.
  const needsData = head !== 'c' && head !== 'demo'
  useEffect(() => {
    if (needsData && !ready) useApp.getState().load()
  }, [needsData, ready])

  if (head === 'c' && a) return <ClientTour data={a} />
  if (head === 'demo') return <DemoTour />
  if (!ready) return <div className="grid h-full place-items-center bg-[#f6f4f0] text-black/50">טוען…</div>
  if (head === 'r' && a) return <ImportReview data={a} />
  if (head === 'new') return <NewProject />
  if (head === 'settings') return <Settings />
  if (head === 'p' && a) {
    if (b === 'report') return <Report id={a} />
    if (b === 'v' && c) return d === 'report' ? <VisitReport id={a} visitId={c} /> : <VisitPage id={a} visitId={c} />
    return <ProjectPage id={a} tab={TABS.includes(b as TabId) ? (b as TabId) : 'visits'} />
  }
  return <Dashboard />
}
