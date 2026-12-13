// Comment pins in the 3D view: a dot on the surface plus a numbered badge that opens the text.
import { Html } from '@react-three/drei'
import type { RefObject } from 'react'
import { PRO_FALLBACK, type PinComment } from '../project/types'
import { useTour } from '../store/useTour'

const noRaycast = () => {}
const STATUS_COLOR = { open: '#f97316', progress: '#eab308', done: '#22c55e' } as const

export function Pins({ pins, portal }: { pins: PinComment[]; portal?: RefObject<HTMLElement> }) {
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
          <Html distanceFactor={6} zIndexRange={[20, 0]} portal={portal as React.MutableRefObject<HTMLElement>}>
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
                    {c.authorName || (c.author === 'client' ? 'לקוח' : PRO_FALLBACK)} · {new Date(c.createdAt).toLocaleDateString('he-IL')}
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

/** A defect marked on the 2D plan: a post standing on the floor with a numbered tag on top. */
export interface TourMarker {
  id: string
  x: number
  y: number
  z: number
  label: string
  color: string
  title: string
  body?: string
  photo?: string
}

export function MarkerPins({ markers, portal }: { markers: TourMarker[]; portal?: RefObject<HTMLElement> }) {
  const openPin = useTour((s) => s.openPin)
  return (
    <group>
      {markers.map((m) => (
        <group key={m.id} position={[m.x, 0, m.z]}>
          <mesh position={[0, m.y / 2, 0]} raycast={noRaycast} userData={{ walk: false }}>
            <cylinderGeometry args={[0.012, 0.012, m.y, 6]} />
            <meshBasicMaterial color={m.color} />
          </mesh>
          <mesh position={[0, 0.005, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={noRaycast} userData={{ walk: false }}>
            <ringGeometry args={[0.09, 0.14, 24]} />
            <meshBasicMaterial color={m.color} />
          </mesh>
          <Html position={[0, m.y, 0]} occlude zIndexRange={[20, 0]} portal={portal as React.MutableRefObject<HTMLElement>}>
            <div style={{ position: 'relative', width: 0, height: 0 }}>
              <button
                dir="rtl"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => useTour.getState().setOpenPin(openPin === m.id ? null : m.id)}
                className="pointer-events-auto absolute bottom-0 left-0 flex w-max -translate-x-1/2 items-start gap-2 rounded-xl border-2 bg-white/95 px-2 py-1.5 text-start text-[#1f2a37] shadow-xl"
                style={{ borderColor: m.color }}
              >
                <span className="grid size-6 shrink-0 place-items-center rounded-md text-xs font-bold text-white" style={{ background: m.color }}>
                  {m.label}
                </span>
                {openPin === m.id ? (
                  <span className="block w-60 text-sm leading-snug">
                    <b>{m.title}</b>
                    {m.body && <span className="block">{m.body}</span>}
                    {m.photo && <img src={m.photo} alt="" className="mt-1.5 max-h-40 w-full rounded-lg object-cover" />}
                  </span>
                ) : (
                  <span className="text-xs font-medium">{m.title}</span>
                )}
              </button>
            </div>
          </Html>
        </group>
      ))}
    </group>
  )
}
