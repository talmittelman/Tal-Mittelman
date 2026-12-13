import { useMemo } from 'react'
import { demoApartment } from './data/demoApartment'
import { buildPlan } from './lib/build'
import { TourCanvas } from './scene/TourCanvas'
import { Hud } from './ui/Hud'
import { StartOverlay } from './ui/StartOverlay'

export function App() {
  const plan = demoApartment
  const built = useMemo(() => buildPlan(plan), [plan])
  return (
    <>
      <TourCanvas plan={plan} built={built} />
      <Hud plan={plan} built={built} />
      <StartOverlay title={plan.name} />
    </>
  )
}
