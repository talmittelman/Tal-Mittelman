import { STAGES, STAGE_LABELS } from './stages'
import { useStageStore } from './store'

/** HUD control: one button per stage. Stages the share link did not allow are hidden. */
export function StageToggle() {
  const { current, allowed, setStage } = useStageStore()
  const visible = STAGES.filter((s) => allowed.includes(s))
  if (visible.length < 2) return null
  return (
    <div className="stage-toggle" role="radiogroup" aria-label="שלב בנייה">
      {visible.map((stage) => (
        <button
          key={stage}
          role="radio"
          aria-checked={current === stage}
          className={current === stage ? 'active' : ''}
          onClick={() => setStage(stage)}
        >
          {STAGE_LABELS[stage]}
        </button>
      ))}
    </div>
  )
}
