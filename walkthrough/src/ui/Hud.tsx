import type { Plan } from '../data/plan'
import type { Built } from '../lib/build'
import { isTouch, useTour } from '../store/useTour'
import { Joystick } from './Joystick'
import { MiniMap } from './MiniMap'

const glass = 'rounded-full border border-white/15 bg-black/45 px-4 py-1.5 backdrop-blur-md'

export function Hud({ plan, built }: { plan: Plan; built: Built }) {
  const { started, locked, roomId } = useTour()
  const room = plan.rooms.find((r) => r.id === roomId)

  return (
    <div className="pointer-events-none fixed inset-0 select-none text-sm">
      {/* Top bar: project name and the room you're standing in. */}
      <div className="absolute inset-x-0 top-[max(1rem,env(safe-area-inset-top))] flex items-start justify-between gap-3 px-4">
        <div className={glass}>
          <span className="opacity-60">{plan.name}</span>
        </div>
        {started && room && (
          <div key={room.id} className={`${glass} animate-[fade_.4s_ease] text-base font-medium`}>
            {room.name}
          </div>
        )}
      </div>

      {started && (
        <>
          {/* Crosshair. */}
          <div className="absolute left-1/2 top-1/2 size-1.5 -translate-1/2 rounded-full bg-white/70 shadow" />

          <div className={`absolute ${isTouch ? 'right-4 top-16' : 'bottom-4 right-4'}`}>
            <MiniMap plan={plan} built={built} />
          </div>

          {isTouch ? (
            <Joystick />
          ) : (
            <div className={`${glass} absolute bottom-4 left-4 text-xs opacity-80`}>
              {locked ? 'WASD / חיצים להליכה · Shift מהר יותר · Esc לשחרור העכבר' : 'לחצו על התמונה כדי להסתכל עם העכבר · או גררו'}
            </div>
          )}
        </>
      )}
    </div>
  )
}
