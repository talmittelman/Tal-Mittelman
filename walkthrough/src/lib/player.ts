// Per-frame state lives outside React (no re-render 60 times a second). UI that needs to follow it
// (the mini-map marker) reads it in its own animation frame.
import { demoApartment } from '../data/demoApartment'

const [x, z, yaw] = demoApartment.start

export const player = {
  x,
  z,
  yaw, // radians, 0 = looking north (-z), positive turns left
  pitch: 0,
}

export const input = {
  keys: new Set<string>(),
  /** Virtual joystick, -1..1 on each axis (y up = forward). */
  joy: { x: 0, y: 0 },
  /** Click-to-walk: the next waypoint on the floor, or null. */
  target: null as { x: number; z: number } | null,
  /** Waypoints after `target`, ending at the clicked spot (through doorways). */
  path: [] as { x: number; z: number }[],
  /** The clicked spot itself, for the ring on the floor. */
  goal: null as { x: number; z: number } | null,
  /** Where a click would send you right now (desktop hover), or null. */
  hover: null as { x: number; z: number } | null,
}

export function teleport(tx: number, tz: number, tyaw: number) {
  player.x = tx
  player.z = tz
  player.yaw = tyaw
  player.pitch = 0
  input.target = null
  input.path = []
  input.goal = null
}
