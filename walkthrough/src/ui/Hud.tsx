import type React from 'react'
import { useEffect, useState } from 'react'
import type { Plan } from '../data/plan'
import type { Built } from '../lib/build'
import { isTouch, useTour } from '../store/useTour'
import { Joystick } from './Joystick'
import { MiniMap } from './MiniMap'

const COACH_KEY = 'tour-coached'

/**
 * Over the 3D view: where you are (room name, top left), the map (top right) and, the first
 * time, a short "how to move" card that leaves as soon as you move.
 */
export function Hud({ plan, built, title, topLeft, map = true }: { plan: Plan; built: Built; title?: string; topLeft?: React.ReactNode; map?: boolean }) {
  const { started, roomId } = useTour()
  const room = plan.rooms.find((r) => r.id === roomId)
  const [coach, setCoach] = useState(() => !localStorage.getItem(COACH_KEY))

  useEffect(() => {
    if (!started || !coach) return
    const done = () => {
      localStorage.setItem(COACH_KEY, '1')
      setCoach(false)
    }
    const t = setTimeout(done, 9000)
    window.addEventListener('pointerup', done, { once: true })
    window.addEventListener('keydown', done, { once: true })
    return () => {
      clearTimeout(t)
      window.removeEventListener('pointerup', done)
      window.removeEventListener('keydown', done)
    }
  }, [started, coach])

  return (
    <div className="pointer-events-none absolute inset-0 select-none text-sm text-ink">
      <div className="absolute left-3 top-[max(0.75rem,env(safe-area-inset-top))] flex max-w-[55%] flex-col items-start gap-2 sm:left-4">
        <div className="rounded-button border border-line bg-surface/95 px-3.5 py-2 shadow-[0_6px_24px_-10px_rgb(26_28_30/0.45)] backdrop-blur">
          <div className="truncate text-xs text-muted">{title ?? plan.name}</div>
          {started && room && (
            <div key={room.id} className="animate-[fade_.4s_ease] truncate font-display text-xl font-semibold leading-tight">
              {room.name}
            </div>
          )}
        </div>
        {started && topLeft}
      </div>

      {started && (
        <>
          {map && (
            <div className="absolute right-3 top-[max(0.75rem,env(safe-area-inset-top))] sm:right-4" data-minimap>
              <MiniMap plan={plan} built={built} />
            </div>
          )}
          {isTouch && <Joystick />}
          {coach && (
            <div className="absolute inset-0 grid place-items-center p-6">
              <div className="flex animate-[fade_.4s_ease] items-center gap-5 rounded-sheet bg-ink/85 px-6 py-5 text-surface shadow-2xl backdrop-blur">
                <Tip
                  icon={<path d="M12 21c-3-2-5-4.5-5-7.5V8a1.5 1.5 0 0 1 3 0v4m0-6a1.5 1.5 0 0 1 3 0v6m0-5a1.5 1.5 0 0 1 3 0v5m0-3a1.5 1.5 0 0 1 3 0v3.5c0 4-2.5 6.5-5 8" />}
                  text={isTouch ? 'Tap the floor to walk there' : 'Click the floor to walk there'}
                />
                <span className="h-10 w-px bg-surface/25" />
                <Tip icon={<path d="M4 12h16M4 12l3-3M4 12l3 3M20 12l-3-3M20 12l-3 3" />} text="Drag to look around" />
                {!isTouch && (
                  <>
                    <span className="hidden h-10 w-px bg-surface/25 sm:block" />
                    <Tip className="hidden sm:flex" icon={<path d="M9 4h6v6H9zM3 14h6v6H3zM9 14h6v6H9zM15 14h6v6h-6z" />} text="Or use W A S D" />
                  </>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}

function Tip({ icon, text, className = 'flex' }: { icon: React.ReactNode; text: string; className?: string }) {
  return (
    <div className={`${className} w-24 flex-col items-center gap-2 text-center text-[13px] font-bold leading-snug sm:w-28`}>
      <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {icon}
      </svg>
      {text}
    </div>
  )
}
