import type { Plan } from './plan'

// A made-up 4.5-room apartment (~108 m² + balcony), laid out like a typical new Israeli build:
// open living/kitchen facing the balcony, a safe room, master bedroom, kids' room and a bathroom.
// It is a demo, not a real project: every number here is a stand-in.
//
//   x →  0        3.5       7         9.5       12
//   z  -2 ┌──────── balcony ──────┐
//       0 ├─────────────────────────┬───────────────────┐
//         │ kitchen   living/dining │  master bedroom   │
//       4 │                         ├──door─────────────┤
//         │                          corridor            │
//     5.4 │                         ├──door──┬──door────┤
//       6 ├──passage──┬──door───────┤  kids  │ bathroom │
//         │  entry    │   mamad     │        │          │
//       9 └─door(W)───┴─────────────┴────────┴──────────┘

const EXT = 0.25 // exterior wall
const INT = 0.12 // partition
const H = 2.7 // floor to ceiling

export const demoApartment: Plan = {
  name: 'Demo apartment, 4.5 rooms',
  eye: 1.62,
  start: [1.0, 7.5, -0.75],

  walls: [
    // ── exterior ──
    {
      a: [0, 0], b: [12, 0], thickness: EXT, height: H,
      openings: [
        { kind: 'slider', from: 1.5, to: 5, bottom: 0, top: 2.35 },
        { kind: 'window', from: 8.5, to: 11, bottom: 0.9, top: 2.25 },
      ],
    },
    { a: [12, 0], b: [12, 9], thickness: EXT, height: H, openings: [{ kind: 'window', from: 4.3, to: 5.1, bottom: 1.0, top: 2.2 }] },
    {
      a: [0, 9], b: [12, 9], thickness: EXT, height: H,
      openings: [
        { kind: 'window', from: 5.0, to: 6.0, bottom: 1.0, top: 2.0 }, // mamad (small, armored in real life)
        { kind: 'window', from: 7.7, to: 9.1, bottom: 0.9, top: 2.25 },
        { kind: 'window', from: 10.3, to: 11.3, bottom: 1.6, top: 2.2 },
      ],
    },
    {
      a: [0, 0], b: [0, 9], thickness: EXT, height: H,
      openings: [
        { kind: 'window', from: 1.4, to: 3.2, bottom: 1.1, top: 2.2 }, // over the kitchen counter
        { kind: 'door', from: 7.0, to: 8.0, bottom: 0, top: 2.15, closed: true }, // front door
      ],
    },

    // ── partitions ──
    {
      a: [0, 6], b: [7, 6], thickness: INT, height: H,
      openings: [
        { kind: 'passage', from: 0.6, to: 2.8, bottom: 0, top: 2.4 },
        { kind: 'door', from: 5.6, to: 6.45, bottom: 0, top: 2.1 },
      ],
    },
    { a: [3.5, 6], b: [3.5, 9], thickness: INT, height: H },
    { a: [7, 0], b: [7, 4], thickness: INT, height: H },
    { a: [7, 5.4], b: [7, 9], thickness: INT, height: H },
    { a: [7, 4], b: [12, 4], thickness: INT, height: H, openings: [{ kind: 'door', from: 0.6, to: 1.5, bottom: 0, top: 2.1 }] },
    {
      a: [7, 5.4], b: [12, 5.4], thickness: INT, height: H,
      openings: [
        { kind: 'door', from: 0.6, to: 1.5, bottom: 0, top: 2.1 },
        { kind: 'door', from: 3.0, to: 3.8, bottom: 0, top: 2.1 },
      ],
    },
    { a: [9.5, 5.4], b: [9.5, 9], thickness: INT, height: H },

    // ── balcony glass railing ──
    { a: [0, -2], b: [7, -2], thickness: 0.05, height: 1.05, style: 'railing' },
    { a: [0, -2], b: [0, 0], thickness: 0.05, height: 1.05, style: 'railing' },
    { a: [7, -2], b: [7, 0], thickness: 0.05, height: 1.05, style: 'railing' },
  ],

  rooms: [
    { id: 'living', name: 'Living and kitchen', rect: [0, 0, 7, 6], floor: 'oak', ceiling: true, spawn: [3.4, 4.6, 0.35] },
    { id: 'balcony', name: 'Balcony', rect: [0, -2, 7, 0], floor: 'deck', ceiling: false, spawn: [3.4, -0.9, Math.PI] },
    { id: 'entry', name: 'Entry', rect: [0, 6, 3.5, 9], floor: 'porcelain', ceiling: true, spawn: [1.0, 7.5, -0.75] },
    { id: 'mamad', name: 'Safe room', rect: [3.5, 6, 7, 9], floor: 'porcelain', ceiling: true, spawn: [5.6, 6.7, Math.PI] },
    { id: 'corridor', name: 'Hall', rect: [7, 4, 12, 5.4], floor: 'porcelain', ceiling: true, spawn: [7.4, 4.7, -Math.PI / 2] },
    { id: 'master', name: 'Main bedroom', rect: [7, 0, 12, 4], floor: 'oak', ceiling: true, spawn: [8.1, 3.4, -0.6] },
    { id: 'kids', name: 'Kids room', rect: [7, 5.4, 9.5, 9], floor: 'oak', ceiling: true, spawn: [8.0, 6.1, Math.PI] },
    { id: 'bath', name: 'Bathroom', rect: [9.5, 5.4, 12, 9], floor: 'tile', ceiling: true, spawn: [10.4, 6.0, Math.PI] },
  ],

  furniture: [
    // kitchen
    { kind: 'counter', at: [0.45, 2.6], size: [3.6, 0.62], height: 0.9, turn: 1 },
    { kind: 'fridge', at: [0.47, 0.5], size: [0.7, 0.66], height: 2.0, turn: 1 },
    { kind: 'island', at: [2.0, 2.6], size: [2.2, 0.9], height: 0.92, turn: 1 },
    // dining
    { kind: 'diningTable', at: [3.9, 4.7], size: [1.8, 0.95], height: 0.75 },
    { kind: 'chair', at: [3.4, 4.0], size: [0.46, 0.46], height: 0.9 },
    { kind: 'chair', at: [4.4, 4.0], size: [0.46, 0.46], height: 0.9 },
    { kind: 'chair', at: [3.4, 5.4], size: [0.46, 0.46], height: 0.9, turn: 2 },
    { kind: 'chair', at: [4.4, 5.4], size: [0.46, 0.46], height: 0.9, turn: 2 },
    // living
    { kind: 'rug', at: [5.45, 1.8], size: [2.6, 1.9], height: 0.012, turn: 1 },
    { kind: 'sofa', at: [4.45, 1.8], size: [2.4, 0.95], height: 0.82, turn: 1 },
    { kind: 'coffeeTable', at: [5.45, 1.8], size: [1.1, 0.6], height: 0.38, turn: 1 },
    { kind: 'tvUnit', at: [6.72, 1.8], size: [1.9, 0.4], height: 0.5, turn: 3 },
    { kind: 'armchair', at: [5.6, 3.3], size: [0.82, 0.82], height: 0.8, turn: 2 },
    { kind: 'plant', at: [6.55, 0.5], size: [0.5, 0.5], height: 1.4 },
    // balcony
    { kind: 'bench', at: [5.3, -1.6], size: [1.6, 0.5], height: 0.45, turn: 2 },
    { kind: 'plant', at: [0.5, -1.55], size: [0.55, 0.55], height: 1.1 },
    // entry
    { kind: 'shelf', at: [3.24, 7.6], size: [1.2, 0.36], height: 0.9, turn: 3 },
    // mamad (study / guest room)
    { kind: 'desk', at: [6.6, 7.6], size: [1.3, 0.6], height: 0.75, turn: 3 },
    { kind: 'shelf', at: [3.76, 7.6], size: [1.6, 0.36], height: 1.9, turn: 1 },
    // master bedroom
    { kind: 'bed', at: [10.8, 2.0], size: [1.8, 2.1], height: 0.55, turn: 3 },
    { kind: 'nightstand', at: [11.6, 0.65], size: [0.5, 0.42], height: 0.52, turn: 3 },
    { kind: 'nightstand', at: [11.6, 3.35], size: [0.5, 0.42], height: 0.52, turn: 3 },
    { kind: 'wardrobe', at: [7.37, 1.7], size: [2.6, 0.62], height: 2.4, turn: 1 },
    // kids' room
    { kind: 'bed', at: [8.95, 7.75], size: [0.95, 2.0], height: 0.5, turn: 2 },
    { kind: 'desk', at: [7.38, 8.3], size: [1.1, 0.55], height: 0.75, turn: 1 },
    { kind: 'wardrobe', at: [7.37, 6.6], size: [1.2, 0.6], height: 2.2, turn: 1 },
    // bathroom
    { kind: 'bathtub', at: [10.75, 8.5], size: [1.7, 0.75], height: 0.56, turn: 2 },
    { kind: 'vanity', at: [11.62, 6.6], size: [1.0, 0.5], height: 0.86, turn: 3 },
    { kind: 'toilet', at: [9.9, 7.2], size: [0.4, 0.66], height: 0.78, turn: 1 },
  ],
}
