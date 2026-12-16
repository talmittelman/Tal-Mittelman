import { useMemo, useState } from 'react'
import { demoApartment } from '../data/demoApartment'
import { OUTSIDE_VIEWS, type OutsideView, type Room } from '../data/plan'
import { DEFAULT_CATALOG } from '../project/catalog'
import { findOption } from '../project/pricing'
import type { StageId } from '../project/types'
import { TourView } from '../tour/TourView'
import { StartOverlay } from '../ui/StartOverlay'

/** The public demo (portfolio link): the sample apartment with stages, nothing saved. */
export function DemoTour() {
  const [stage, setStage] = useState<StageId>('furniture')
  // The demo link can open on any outside view: …/walkthrough/?outside=beach#/demo
  const plan = useMemo(() => {
    const v = new URLSearchParams(window.location.search).get('outside') as OutsideView | null
    return v && OUTSIDE_VIEWS.includes(v) ? { ...demoApartment, outside: v } : demoApartment
  }, [])
  const floorOf = useMemo(() => (r: Room) => findOption(DEFAULT_CATALOG, r.finish ?? r.floor), [])
  return (
    <div className="h-full">
      <TourView
        plan={plan}
        stage={stage}
        stages={['structure', 'plaster', 'finish', 'furniture']}
        onStage={setStage}
        floorOf={floorOf}
        wallColor="#efebe4"
        pins={[]}
        intro={<StartOverlay title={demoApartment.name} />}
        toolbar={<a href="#/" className="pointer-events-auto rounded-full border border-white/20 bg-black/55 px-3 py-1.5 text-sm text-white backdrop-blur-md">Open the full app</a>}
      />
    </div>
  )
}
