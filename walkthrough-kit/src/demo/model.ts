// A tiny demo apartment, stored as plain data so it can travel inside a share link.
// In the real app this is whatever the plan-to-3D step produces (or a URL to a GLB).
export type Wall = [x1: number, z1: number, x2: number, z2: number]
export interface Piece {
  name: string
  x: number
  z: number
  w: number
  d: number
  h: number
  color: string
}
export interface DemoModel {
  size: [w: number, d: number]
  wallHeight: number
  walls: Wall[]
  wallColor: string
  floorColor: string
  furniture: Piece[]
}

export const demoModel: DemoModel = {
  size: [10, 8],
  wallHeight: 2.7,
  walls: [
    [-5, -4, 5, -4],
    [5, -4, 5, 4],
    [5, 4, -5, 4],
    [-5, 4, -5, -4],
    [0, -4, 0, 1], // living / bedroom split, with a door gap below
    [0, 2.2, 0, 4],
    [0, 0, 5, 0], // bedroom / bathroom
  ],
  wallColor: '#efe9df',
  floorColor: '#b98d5e',
  furniture: [
    { name: 'sofa', x: -2.5, z: 2.8, w: 2.4, d: 0.9, h: 0.8, color: '#5b6b7a' },
    { name: 'table', x: -2.5, z: 0.8, w: 1.2, d: 0.7, h: 0.45, color: '#6d4c33' },
    { name: 'kitchen', x: -3.6, z: -3.4, w: 2.6, d: 0.6, h: 0.9, color: '#d8d4cc' },
    { name: 'bed', x: 2.5, z: 2.2, w: 1.8, d: 2.0, h: 0.5, color: '#c9c2b8' },
    { name: 'vanity', x: 3.8, z: -3.5, w: 1.2, d: 0.5, h: 0.85, color: '#ffffff' },
  ],
}
