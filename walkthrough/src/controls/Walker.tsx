// First-person walking.
//   Desktop: click to capture the mouse, move the mouse to look, WASD / arrows to walk, Shift to
//            walk faster, Esc to release. If pointer lock is unavailable (e.g. inside an iframe),
//            drag with the mouse to look.
//   Touch:   drag anywhere on the view to look; the on-screen joystick walks (see ui/Joystick).
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import { MathUtils } from 'three'
import type { Plan } from '../data/plan'
import type { Built } from '../lib/build'
import { roomAt } from '../lib/build'
import { resolve } from '../lib/collide'
import { input, player } from '../lib/player'
import { useTour } from '../store/useTour'

const RADIUS = 0.22 // body radius for collisions
const WALK = 1.45 // m/s, a relaxed indoor pace
const RUN = 2.8
const MOUSE_SENS = 0.0022
const TOUCH_SENS = 0.0055
const PITCH_LIMIT = MathUtils.degToRad(80)

const KEYMAP: Record<string, [number, number]> = {
  KeyW: [0, 1], ArrowUp: [0, 1],
  KeyS: [0, -1], ArrowDown: [0, -1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0],
  KeyD: [1, 0], ArrowRight: [1, 0],
}

function look(dx: number, dy: number, sens: number) {
  player.yaw -= dx * sens
  player.pitch = MathUtils.clamp(player.pitch - dy * sens, -PITCH_LIMIT, PITCH_LIMIT)
}

export function Walker({ plan, built }: { plan: Plan; built: Built }) {
  const { gl, camera } = useThree()

  useEffect(() => {
    const el = gl.domElement
    const tour = useTour.getState
    const drags = new Map<number, { x: number; y: number }>()

    const onKey = (down: boolean) => (e: KeyboardEvent) => {
      if (!(e.code in KEYMAP) && !e.code.startsWith('Shift')) return
      if (down) input.keys.add(e.code)
      else input.keys.delete(e.code)
      if (e.code.startsWith('Arrow')) e.preventDefault()
    }
    const kd = onKey(true)
    const ku = onKey(false)
    const blur = () => input.keys.clear()

    const onDown = (e: PointerEvent) => {
      if (!tour().started) return
      if (e.pointerType === 'mouse' && !document.pointerLockElement) {
        // Ask for pointer lock; drag-to-look keeps working if the browser refuses.
        el.requestPointerLock?.()?.catch?.(() => {})
      }
      drags.set(e.pointerId, { x: e.clientX, y: e.clientY })
      el.setPointerCapture(e.pointerId)
    }
    const onMove = (e: PointerEvent) => {
      if (!tour().started) return
      if (document.pointerLockElement === el) {
        look(e.movementX, e.movementY, MOUSE_SENS)
        return
      }
      const p = drags.get(e.pointerId)
      if (!p) return
      look(e.clientX - p.x, e.clientY - p.y, e.pointerType === 'touch' ? TOUCH_SENS : MOUSE_SENS * 1.6)
      p.x = e.clientX
      p.y = e.clientY
    }
    const onUp = (e: PointerEvent) => drags.delete(e.pointerId)
    const onLock = () => tour().setLocked(document.pointerLockElement === el)

    window.addEventListener('keydown', kd)
    window.addEventListener('keyup', ku)
    window.addEventListener('blur', blur)
    el.addEventListener('pointerdown', onDown)
    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerup', onUp)
    el.addEventListener('pointercancel', onUp)
    document.addEventListener('pointerlockchange', onLock)
    return () => {
      window.removeEventListener('keydown', kd)
      window.removeEventListener('keyup', ku)
      window.removeEventListener('blur', blur)
      el.removeEventListener('pointerdown', onDown)
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerup', onUp)
      el.removeEventListener('pointercancel', onUp)
      document.removeEventListener('pointerlockchange', onLock)
    }
  }, [gl])

  const bob = useRef(0)
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05)

    // Desired direction in view space: x = strafe right, y = forward.
    let mx = input.joy.x
    let my = input.joy.y
    for (const k of input.keys) {
      const v = KEYMAP[k]
      if (v) {
        mx += v[0]
        my += v[1]
      }
    }
    const mag = Math.hypot(mx, my)
    if (mag > 1) {
      mx /= mag
      my /= mag
    }
    const running = input.keys.has('ShiftLeft') || input.keys.has('ShiftRight') || Math.hypot(input.joy.x, input.joy.y) > 0.95
    const speed = (running ? RUN : WALK) * dt

    if (mag > 0.01) {
      const sin = Math.sin(player.yaw)
      const cos = Math.cos(player.yaw)
      // Forward is -z rotated by yaw; right is +x rotated by yaw.
      const dx = (-sin * my + cos * mx) * speed
      const dz = (-cos * my - sin * mx) * speed
      ;[player.x, player.z] = resolve(player.x + dx, player.z + dz, RADIUS, built.blockers)
      bob.current += Math.min(mag, 1) * dt * (running ? 11 : 8)
    }

    camera.position.set(player.x, plan.eye + Math.sin(bob.current) * 0.018, player.z)
    camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ')

    const room = roomAt(plan, player.x, player.z)
    const id = room?.id ?? null
    if (useTour.getState().roomId !== id) useTour.getState().setRoom(id)
  })

  return null
}
