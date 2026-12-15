// The plan format. Everything in the 3D scene, the collisions and the mini-map is built from this
// one data object, so a future "trace walls over an uploaded drawing" editor only has to produce it.
//
// Units are meters. Top view: x grows to the east (right), z grows to the south (down on the map).

export type OpeningKind = 'door' | 'window' | 'slider' | 'passage'

export interface Opening {
  kind: OpeningKind
  /** Distance along the wall from its start point to the opening's near edge. */
  from: number
  /** Distance along the wall from its start point to the opening's far edge. */
  to: number
  /** Sill height (0 for doors and passages). */
  bottom: number
  /** Head height. */
  top: number
  /** A closed door: drawn with its leaf and blocks the way (e.g. the front door). */
  closed?: boolean
}

export interface Wall {
  /** Start and end points [x, z]. Walls are straight segments; any angle works. */
  a: [number, number]
  b: [number, number]
  thickness: number
  height: number
  openings?: Opening[]
  /** 'railing' renders as a low glass balustrade instead of plaster. */
  style?: 'plaster' | 'railing'
}

export type FloorFinish = 'oak' | 'porcelain' | 'tile' | 'deck'

export interface Room {
  id: string
  name: string
  /** Axis-aligned room rectangle [x0, z0, x1, z1]. Polygons can come later. */
  rect: [number, number, number, number]
  floor: FloorFinish
  /** Catalog option id of the floor finish (defaults to `floor`). */
  finish?: string
  /** Rooms without a ceiling are outdoors (balcony). */
  ceiling: boolean
  /** Where "jump to room" drops you, and which way you face (radians, 0 = looking north / -z). */
  spawn: [number, number, number]
}

export type FurnitureKind =
  | 'sofa' | 'armchair' | 'coffeeTable' | 'tvUnit' | 'rug'
  | 'diningTable' | 'chair'
  | 'counter' | 'island' | 'fridge'
  | 'bed' | 'nightstand' | 'wardrobe' | 'desk'
  | 'bathtub' | 'vanity' | 'toilet'
  | 'plant' | 'bench' | 'shelf'
  | 'lamp' | 'floorLamp' | 'bookcase' | 'sideboard' | 'pouf' | 'sectional' | 'piano' | 'crib' | 'bunkBed' | 'dresser' | 'mirror' | 'washer' | 'sunLounger' | 'grill' | 'artwork' | 'officeChair'

export interface Furniture {
  /** Stable id, so a piece can be picked, moved and rotated on the plan and in the walk. */
  id?: string
  kind: FurnitureKind
  /** Center [x, z] of the footprint. */
  at: [number, number]
  /** Footprint [width along x, depth along z] before rotation. */
  size: [number, number]
  height: number
  /** Rotation in quarter turns (0-3), clockwise seen from above. */
  turn?: 0 | 1 | 2 | 3
  /** Free rotation in radians, same sense as `turn` (turn 1 = π/2). Set once a piece is turned by hand; wins over `turn`. */
  angle?: number
  color?: string
  /** Id of the room it stands in, for pieces placed by the assistant (kept when the plan is regenerated). */
  room?: string
  /** Placed by the assistant, not by the plan generator. */
  added?: boolean
}

export const OUTSIDE_VIEWS = ['city', 'beach', 'sea', 'forest', 'mountains', 'desert', 'park', 'night-city'] as const
/** What you see through the windows. 'city' is the default. */
export type OutsideView = (typeof OUTSIDE_VIEWS)[number]

export interface Plan {
  name: string
  /** Eye height of the visitor. */
  eye: number
  walls: Wall[]
  rooms: Room[]
  furniture: Furniture[]
  /** Starting position [x, z, yaw]. */
  start: [number, number, number]
  /** Set for drawn plans: the tour picks where to stand and which way to face. */
  autoStart?: boolean
  /** Scenery outside the windows; missing = 'city'. */
  outside?: OutsideView
}

/** A piece's rotation in radians (three.js y rotation): its free angle, or its quarter turn. */
export const rotOf = (f: Pick<Furniture, 'turn' | 'angle'>) => f.angle ?? ((f.turn ?? 0) * Math.PI) / 2
