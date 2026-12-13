import type React from "react"
import type { Plan } from '../data/plan'
import type { Built } from '../lib/build'
import { isTouch, useTour } from '../store/useTour'
import { Joystick } from './Joystick'
import { MiniMap } from './MiniMap'

const glass = 'rounded-full border border-white/15 bg-black/45 px-4 py-1.5 backdrop-blur-md'

export function Hud({ plan, built, title, topLeft }: { plan: Plan; built: Built; title?: string; topLeft?: React.ReactNode }) {
  const { started, roomId } = useTour()
  const room = plan.rooms.find((r) => r.id === roomId)

  return (
    <div className="pointer-events-none absolute inset-0 select-none text-sm">
      {/* Top bar: project name and the room you're standing in. */}
      <div className="absolute inset-x-0 top-[max(1rem,env(safe-area-inset-top))] flex items-start justify-between gap-3 px-4">
        <div className={glass}>
          <span className="opacity-60">{title ?? plan.name}</span>
        </div>
        <div className="flex flex-col items-end gap-2">
          {started && room && (
            <div key={room.id} className={`${glass} animate-[fade_.4s_ease] text-base font-medium`}>
              {room.name}
            </div>
          )}
          {started && topLeft}
        </div>
      </div>

      {started && (
        <>
          <div className={`absolute ${isTouch ? 'right-4 top-16' : 'bottom-4 right-4'}`} data-minimap>
            <MiniMap plan={plan} built={built} />
          </div>

          {isTouch ? (
            <Joystick />
          ) : (
            <div className={`${glass} absolute left-1/2 top-4 hidden -translate-x-1/2 whitespace-nowrap text-xs opacity-80 xl:block`}>
              Click the floor to walk there · Drag to look · WASD or arrows to walk freely
            </div>
          )}
        </>
      )}
    </div>
  )
}
