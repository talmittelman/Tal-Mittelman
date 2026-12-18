import { create } from 'zustand'
import { STAGES, type Stage } from './stages'

interface StageState {
  /** Stage currently shown in the walkthrough. */
  current: Stage
  /** Stages the viewer may switch to. A share link can narrow this, e.g. only "structure" during framing. */
  allowed: Stage[]
  setStage: (stage: Stage) => void
  setAllowed: (allowed: Stage[], current?: Stage) => void
}

export const useStageStore = create<StageState>((set, get) => ({
  current: 'furniture',
  allowed: [...STAGES],
  setStage: (stage) => {
    if (get().allowed.includes(stage)) set({ current: stage })
  },
  setAllowed: (allowed, current) => {
    const list = STAGES.filter((s) => allowed.includes(s))
    const safe = list.length ? list : ['structure' as Stage]
    const next = current && safe.includes(current) ? current : safe[safe.length - 1]
    set({ allowed: safe, current: next })
  },
}))
