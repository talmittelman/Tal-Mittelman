// The walkable 3D view with its HUD, used by the professional (preview) and the client (shared link).
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Plan, Room } from '../data/plan'
import { buildPlan, roomAt } from '../lib/build'
import { resolve } from '../lib/collide'
import { bestYaw } from '../lib/nav'
import { player, teleport } from '../lib/player'
import type { FinishOption, PinComment, StageId } from '../project/types'
import { STAGES } from '../project/types'
import type { TourMarker } from '../scene/Pins'
import { TourCanvas } from '../scene/TourCanvas'
import { isTouch, useTour } from '../store/useTour'
import { Hud } from '../ui/Hud'
import { FurnitureBar } from './FurnitureBar'

export interface TourViewProps {
  plan: Plan
  title?: string
  stage: StageId
  stages: StageId[]
  onStage: (s: StageId) => void
  floorOf: (r: Room) => FinishOption | undefined
  wallColor: string
  pins: PinComment[]
  /** Defects from site visits, standing on the floor. */
  markers?: TourMarker[]
  /** Present = the visitor may drop comment pins. */
  onComment?: (c: { x: number; y: number; z: number; roomId: string | null; text: string }) => void
  /** Open with the camera looking at this comment or defect. */
  focus?: { id: string; x: number; z: number } | null
  /** Card shown before the tour starts; omit to start right away. */
  intro?: ReactNode
  /** Extra controls under the room name (top corner). */
  corner?: ReactNode
  /** Extra buttons in the bottom toolbar. */
  toolbar?: ReactNode
  /** Buttons at the start of the bottom toolbar, before the comment button. */
  toolbarStart?: ReactNode
  /** The page draws its own comment button (it sets the tour's comment mode). */
  ownCommentButton?: boolean
  /** The small map in the corner. Off when the plan itself is on screen next to the walk. */
  map?: boolean
  /** The professional's own project: furniture can be picked, dragged and turned in the walk. */
  editable?: boolean
  /** Show the picked piece's bar on top of the walk. Off where the page shows its own card for it. */
  editBar?: boolean
}

const chip = 'rounded-[8px] px-3 py-2 text-sm transition-colors'

export function TourView(props: TourViewProps) {
  const { plan, stage, stages, onStage, floorOf, wallColor, pins, onComment, focus, intro } = props
  const built = useMemo(() => buildPlan(plan), [plan])
  const look = useMemo(() => ({ stage, floorOf, wallColor }), [stage, floorOf, wallColor])
  const started = useTour((s) => s.started)
  const mode = useTour((s) => s.mode)
  const pending = useTour((s) => s.pending)
  const [text, setText] = useState('')
  const editable = !!props.editable && stage === 'furniture'
  useEffect(() => {
    useTour.getState().setEditFurniture(editable)
    return () => useTour.getState().setEditFurniture(false)
  }, [editable])

  // New plan (or first mount): reset the HUD state and stand at the start, or in front of a comment.
  // When the same project's plan is edited while walking (the AI assistant), stay where you are.
  const shown = useRef<{ plan: Plan; focus?: string } | null>(null)
  useEffect(() => {
    const edited = shown.current && shown.current.plan !== plan && shown.current.focus === focus?.id
    shown.current = { plan, focus: focus?.id }
    if (edited) {
      const [x, z] = resolve(player.x, player.z, 0.22, built.blockers)
      if (roomAt(plan, x, z)) {
        teleport(x, z, player.yaw)
        return
      }
    }
    useTour.getState().reset()
    if (focus) {
      const room = roomAt(plan, focus.x, focus.z)
      const [cx, cz] = room ? [(room.rect[0] + room.rect[2]) / 2, (room.rect[1] + room.rect[3]) / 2] : plan.start
      let dx = focus.x - cx
      let dz = focus.z - cz
      const d = Math.hypot(dx, dz) || 1
      dx /= d
      dz /= d
      // Stand ~2 m back so the whole spot is in view, but stay inside the same room.
      const back = 2
      const [rx0, rz0, rx1, rz1] = room?.rect ?? [-1e9, -1e9, 1e9, 1e9]
      const clamp = (v: number, a: number, b: number) => Math.min(b - 0.35, Math.max(a + 0.35, v))
      const [x, z] = resolve(clamp(focus.x - dx * back, rx0, rx1), clamp(focus.z - dz * back, rz0, rz1), 0.22, built.blockers)
      const yaw = Math.atan2(-(focus.x - x), -(focus.z - z))
      teleport(x, z, yaw)
      useTour.getState().setOpenPin(focus.id)
    } else if (plan.autoStart) {
      const [x, z] = resolve(plan.start[0], plan.start[1], 0.3, built.blockers)
      teleport(x, z, bestYaw(plan, built.blockers, x, z))
    } else teleport(plan.start[0], plan.start[1], plan.start[2])
    if (!intro) useTour.getState().start()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan, focus?.id])

  const save = () => {
    if (!pending || !text.trim() || !onComment) return
    onComment({ ...pending, roomId: roomAt(plan, pending.x, pending.z)?.id ?? null, text: text.trim() })
    setText('')
    useTour.getState().setPending(null)
  }

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#101418] text-[#f1f3f5]" dir="ltr">
      <TourCanvas plan={plan} built={built} look={look} pins={pins} markers={props.markers} />
      <Hud plan={plan} built={built} title={props.title} topLeft={props.corner} map={props.map} />
      {editable && started && props.editBar !== false && <FurnitureBar />}

      {started && (
        <div className="pointer-events-none absolute inset-x-0 bottom-[max(0.75rem,env(safe-area-inset-bottom))] flex justify-center px-2">
          <div className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-1 rounded-button border border-line bg-surface/95 p-1 text-ink shadow-[0_6px_24px_-10px_rgb(26_28_30/0.45)] backdrop-blur">
            {stages.length > 1 && (
              <div className="flex gap-0.5" role="tablist" aria-label="Construction stage">
                {STAGES.filter((s) => stages.includes(s.id)).map((s) => (
                  <button
                    key={s.id}
                    role="tab"
                    aria-selected={s.id === stage}
                    title={s.hint}
                    onClick={() => onStage(s.id)}
                    className={`${chip} ${s.id === stage ? 'bg-action-soft font-bold text-on-action-soft' : 'text-muted hover:bg-panel hover:text-ink'}`}
                  >
                    {s.name}
                  </button>
                ))}
              </div>
            )}
            {props.toolbarStart}
            {stages.length > 1 && ((onComment && !props.ownCommentButton) || props.toolbar) && <span className="mx-1 hidden h-6 w-px bg-line sm:block" />}
            {onComment && !props.ownCommentButton && (
              <button
                onClick={() => useTour.getState().setMode(mode === 'comment' ? 'walk' : 'comment')}
                aria-pressed={mode === 'comment'}
                className={`${chip} font-bold ${mode === 'comment' ? 'bg-ink text-surface' : 'hover:bg-panel'}`}
              >
                {mode === 'comment' ? (isTouch ? 'Tap a spot… (cancel)' : 'Click a spot… (cancel)') : '+ Comment'}
              </button>
            )}
            {props.toolbar}
          </div>
        </div>
      )}

      {pending && onComment && (
        <div className="absolute inset-x-0 bottom-0 z-10 flex justify-center p-3">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              save()
            }}
            className="w-full max-w-md rounded-sheet border border-line bg-surface p-4 text-ink shadow-2xl"
          >
            <div className="mb-2 text-base font-bold">Comment on this spot</div>
            <textarea
              autoFocus
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={3}
              placeholder="For example: move the socket to the other side of the bed"
              className="w-full resize-none rounded-control bg-surface p-3 text-base outline-none ring-1 ring-line-strong focus:ring-2 focus:ring-focus"
            />
            <div className="mt-3 flex gap-2">
              <button disabled={!text.trim()} className="rounded-button bg-action px-5 py-2.5 text-sm font-bold text-on-action hover:bg-action-hover disabled:opacity-40">
                Save comment
              </button>
              <button type="button" onClick={() => useTour.getState().setPending(null)} className="rounded-button px-4 py-2.5 text-sm font-bold text-muted hover:bg-panel">
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {!started && intro}
    </div>
  )
}
