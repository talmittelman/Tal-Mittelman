// Comment pins in the 3D view: a dot on the surface plus a numbered badge that opens the text.
import { Html } from '@react-three/drei'
import type { PinComment } from '../project/types'
import { useTour } from '../store/useTour'

const noRaycast = () => {}
const STATUS_COLOR = { open: '#f97316', progress: '#eab308', done: '#22c55e' } as const

export function Pins({ pins }: { pins: PinComment[] }) {
  const openPin = useTour((s) => s.openPin)
  const pending = useTour((s) => s.pending)
  return (
    <group>
      {pins.map((c, i) => (
        <group key={c.id} position={[c.x, c.y, c.z]}>
          <mesh raycast={noRaycast} userData={{ walk: false }}>
            <sphereGeometry args={[0.05, 16, 12]} />
            <meshBasicMaterial color={STATUS_COLOR[c.status]} />
          </mesh>
          <Html distanceFactor={6} zIndexRange={[20, 0]}>
            {/* Zero-size anchor at the pin, so the badge sits centered above it in RTL and LTR alike. */}
            <div style={{ position: 'relative', width: 0, height: 0 }}>
            <button
              dir="rtl"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => useTour.getState().setOpenPin(openPin === c.id ? null : c.id)}
              className="pointer-events-auto absolute bottom-3 left-0 flex w-max -translate-x-1/2 items-start gap-2 rounded-2xl border border-white/30 bg-black/70 px-2.5 py-1.5 text-start text-white shadow-xl backdrop-blur-md"
            >
              <span className="grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold text-black" style={{ background: STATUS_COLOR[c.status] }}>
                {i + 1}
              </span>
              {openPin === c.id && (
                <span className="block w-56 whitespace-pre-wrap text-sm leading-snug">
                  {c.text}
                  <span className="mt-1 block text-[11px] opacity-60">
                    {c.authorName || (c.author === 'client' ? 'לקוח' : 'בעל המקצוע')} · {new Date(c.createdAt).toLocaleDateString('he-IL')}
                  </span>
                </span>
              )}
            </button>
            </div>
          </Html>
        </group>
      ))}
      {pending && (
        <mesh position={[pending.x, pending.y, pending.z]} raycast={noRaycast} userData={{ walk: false }}>
          <sphereGeometry args={[0.07, 16, 12]} />
          <meshBasicMaterial color="#ffcf8a" />
        </mesh>
      )}
    </group>
  )
}
