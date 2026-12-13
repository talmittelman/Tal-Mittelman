// First-person walking. No pointer lock: the mouse stays a normal cursor.
//   Click / tap the floor  → walk there (a ring marks the spot).
//   Drag (mouse or finger) → look around.
//   WASD / arrows + Shift  → walk with the keyboard; the on-screen joystick does the same on touch.
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { MathUtils, Raycaster, Vector2 } from 'three'
import type { Plan } from '../data/plan'
import type { Built } from '../lib/build'
import { roomAt } from '../lib/build'
import { resolve } from '../lib/collide'
import { findPath, navGrid } from '../lib/nav'
import { input, player } from '../lib/player'
import { useTour } from '../store/useTour'

const RADIUS = 0.22 // body radius for collisions
const WALK = 1.45 // m/s, a relaxed indoor pace
const RUN = 2.8
const CLICK_WALK = 2.0 // click-to-walk is a little brisker, it's a "go there" gesture
const MOUSE_SENS = 0.0035
const TOUCH_SENS = 0.0055
const PITCH_LIMIT = MathUtils.degToRad(80)
const DRAG_PX = 6 // a press that moves less than this is a click, not a drag
const STOP_AT = 0.12 // m from the target

const KEYMAP: Record<string, [number, number]> = {
  KeyW: [0, 1], ArrowUp: [0, 1],
  KeyS: [0, -1], ArrowDown: [0, -1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0],
  KeyD: [1, 0], ArrowRight: [1, 0],
}

function look(dx: number, dy: number, sens: number) {
  // Drag the view like Street View: the scene follows your finger or cursor.
  player.yaw += dx * sens
  player.pitch = MathUtils.clamp(player.pitch + dy * sens, -PITCH_LIMIT, PITCH_LIMIT)
}

export function Walker({ plan, built }: { plan: Plan; built: Built }) {
  const { gl, camera, scene } = useThree()

  const grid = useMemo(() => navGrid(plan, built.blockers), [plan, built])

  useEffect(() => {
    const el = gl.domElement
    const tour = useTour.getState
    const ray = new Raycaster()
    const ndc = new Vector2()
    const drags = new Map<number, { x: number; y: number; sx: number; sy: number; moved: boolean }>()

    /** Floor point under the cursor, pulled back from walls and furniture so you stop in front of them. */
    const floorAt = (clientX: number, clientY: number): { x: number; z: number } | null => {
      const r = el.getBoundingClientRect()
      ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1)
      ray.setFromCamera(ndc, camera)
      const hit = ray.intersectObjects(scene.children, true).find((h) => h.object.userData.walk !== false)
      if (!hit) return null
      let { x, z } = hit.point
      if (hit.point.y > 0.05) {
        // Hit a wall or furniture: aim for the floor just in front of it.
        const dx = x - camera.position.x
        const dz = z - camera.position.z
        const d = Math.hypot(dx, dz)
        if (d < 0.5) return null
        x -= (dx / d) * 0.45
        z -= (dz / d) * 0.45
      }
      if (!roomAt(plan, x, z)) return null
      // A spot inside furniture or a wall → the nearest free spot next to it.
      ;[x, z] = resolve(x, z, RADIUS, built.blockers)
      return { x, z }
    }

    const onKey = (down: boolean) => (e: KeyboardEvent) => {
      if (!(e.code in KEYMAP) && !e.code.startsWith('Shift')) return
      if (down) {
        input.keys.add(e.code)
        input.target = null
        input.path = []
        input.goal = null
      } else input.keys.delete(e.code)
      if (e.code.startsWith('Arrow')) e.preventDefault()
    }
    const kd = onKey(true)
    const ku = onKey(false)
    const blur = () => input.keys.clear()

    const onDown = (e: PointerEvent) => {
      if (!tour().started) return
      drags.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false })
      el.setPointerCapture(e.pointerId)
    }
    const onMove = (e: PointerEvent) => {
      if (!tour().started) return
      const p = drags.get(e.pointerId)
      if (!p) {
        if (e.pointerType === 'mouse') input.hover = tour().mode === 'walk' ? floorAt(e.clientX, e.clientY) : null
        el.style.cursor = tour().mode === 'comment' ? 'crosshair' : ''
        return
      }
      if (!p.moved && Math.hypot(e.clientX - p.sx, e.clientY - p.sy) < DRAG_PX) return
      p.moved = true
      input.hover = null
      look(e.clientX - p.x, e.clientY - p.y, e.pointerType === 'touch' ? TOUCH_SENS : MOUSE_SENS)
      p.x = e.clientX
      p.y = e.clientY
      el.style.cursor = 'grabbing'
    }
    const onUp = (e: PointerEvent) => {
      const p = drags.get(e.pointerId)
      drags.delete(e.pointerId)
      el.style.cursor = ''
      if (!p || p.moved || !tour().started) return
      if (tour().mode === 'comment') {
        // Drop a pin on whatever surface is under the cursor (wall, floor, furniture…).
        const r = el.getBoundingClientRect()
        ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
        ray.setFromCamera(ndc, camera)
        const hit = ray.intersectObjects(scene.children, true).find((h) => h.object.userData.walk !== false && h.distance < 40)
        if (hit) tour().setPending({ x: hit.point.x, y: hit.point.y, z: hit.point.z })
        tour().setMode('walk')
        return
      }
      tour().setOpenPin(null)
      const t = floorAt(e.clientX, e.clientY)
      if (!t) return
      // Through doorways instead of into the wall in between.
      const path = findPath(grid, player, t) ?? [t]
      input.target = path[0]
      input.path = path.slice(1)
      input.goal = t
    }
    const onLeave = () => (input.hover = null)

    window.addEventListener('keydown', kd)
    window.addEventListener('keyup', ku)
    window.addEventListener('blur', blur)
    el.addEventListener('pointerdown', onDown)
    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerup', onUp)
    el.addEventListener('pointercancel', onUp)
    el.addEventListener('pointerleave', onLeave)
    return () => {
      window.removeEventListener('keydown', kd)
      window.removeEventListener('keyup', ku)
      window.removeEventListener('blur', blur)
      el.removeEventListener('pointerdown', onDown)
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerup', onUp)
      el.removeEventListener('pointercancel', onUp)
      el.removeEventListener('pointerleave', onLeave)
    }
  }, [gl, camera, scene, plan, built, grid])

  const bob = useRef(0)
  const stuck = useRef({ t: 0, d: Infinity })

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
    if (Math.hypot(mx, my) > 0.01) {
      input.target = null
      input.path = []
      input.goal = null
    }

    const sin = Math.sin(player.yaw)
    const cos = Math.cos(player.yaw)
    let dx = 0
    let dz = 0
    let moving = false
    let running = false

    if (input.target) {
      // Walk straight toward the clicked spot, turning to face it gently.
      const tx = input.target.x - player.x
      const tz = input.target.z - player.z
      const d = Math.hypot(tx, tz)
      const last = !input.path.length
      if (d < (last ? STOP_AT : 0.3)) {
        input.target = input.path.shift() ?? null
        if (!input.target) input.goal = null
        stuck.current = { t: 0, d: Infinity }
      } else {
        // Ease in only over the last half meter of the whole walk, not at each corner.
        const step = Math.min(d, CLICK_WALK * dt * (last ? Math.min(1, d / 0.6 + 0.35) : 1))
        dx = (tx / d) * step
        dz = (tz / d) * step
        const want = Math.atan2(-tx, -tz) // yaw that faces the target
        let diff = want - player.yaw
        diff = Math.atan2(Math.sin(diff), Math.cos(diff))
        if (d > 0.5) player.yaw += diff * Math.min(1, dt * 3)
        moving = true
        // Give up if a wall or furniture stops progress (no path finding yet).
        if (d < stuck.current.d - 0.01) stuck.current = { t: 0, d }
        else if ((stuck.current.t += dt) > 0.4) {
          input.target = null
          input.path = []
          input.goal = null
        }
      }
    } else {
      stuck.current = { t: 0, d: Infinity }
      const mag = Math.hypot(mx, my)
      if (mag > 1) {
        mx /= mag
        my /= mag
      }
      if (mag > 0.01) {
        running = input.keys.has('ShiftLeft') || input.keys.has('ShiftRight') || Math.hypot(input.joy.x, input.joy.y) > 0.95
        const speed = (running ? RUN : WALK) * dt
        // Forward is -z rotated by yaw; right is +x rotated by yaw.
        dx = (-sin * my + cos * mx) * speed
        dz = (-cos * my - sin * mx) * speed
        moving = true
      }
    }

    if (moving) {
      ;[player.x, player.z] = resolve(player.x + dx, player.z + dz, RADIUS, built.blockers)
      bob.current += dt * (running ? 11 : 8)
    }

    camera.position.set(player.x, plan.eye + Math.sin(bob.current) * 0.018, player.z)
    camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ')

    const room = roomAt(plan, player.x, player.z)
    const id = room?.id ?? null
    if (useTour.getState().roomId !== id) useTour.getState().setRoom(id)
  })

  return null
}
