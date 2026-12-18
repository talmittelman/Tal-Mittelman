import type { ReactNode } from 'react'
import type { Stage } from './stages'
import { isLayerVisible } from './stages'
import { useStageStore } from './store'

/**
 * Wrap any part of the scene in the stage it belongs to:
 *   <StageLayer stage="finishes"><Tiles /></StageLayer>
 * The group stays mounted and only toggles `visible`, so switching stages is instant
 * and models are not reloaded.
 */
export function StageLayer({ stage, children }: { stage: Stage; children: ReactNode }) {
  const current = useStageStore((s) => s.current)
  return <group visible={isLayerVisible(stage, current)}>{children}</group>
}
