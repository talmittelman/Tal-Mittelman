// Build stages of a project, in the order they happen on site.
// Stages are cumulative: "finishes" shows the structure plus the finishes,
// "furniture" shows everything. A layer belongs to the stage it first appears in.
export const STAGES = ['structure', 'finishes', 'furniture'] as const
export type Stage = (typeof STAGES)[number]

export const STAGE_LABELS: Record<Stage, string> = {
  structure: 'שלד',
  finishes: 'גמרים',
  furniture: 'ריהוט',
}

export function stageIndex(stage: Stage): number {
  return STAGES.indexOf(stage)
}

/** Is a layer that belongs to `layer` visible when the viewer is at `current`? */
export function isLayerVisible(layer: Stage, current: Stage): boolean {
  return stageIndex(layer) <= stageIndex(current)
}

export function isStage(value: unknown): value is Stage {
  return typeof value === 'string' && (STAGES as readonly string[]).includes(value)
}
