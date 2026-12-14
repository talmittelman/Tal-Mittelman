import { create } from 'zustand'

export type TourMode = 'walk' | 'comment'

interface TourState {
  started: boolean
  roomId: string | null
  /** 'comment': the next click on any surface drops a pin instead of walking. */
  mode: TourMode
  /** A spot picked for a new comment, waiting for its text. */
  pending: { x: number; y: number; z: number } | null
  /** Comment whose bubble is open. */
  openPin: string | null
  /** Furniture in the walk can be picked, dragged and turned (the professional's own project). */
  editFurniture: boolean
  setEditFurniture: (on: boolean) => void
  start: () => void
  setRoom: (id: string | null) => void
  setMode: (m: TourMode) => void
  setPending: (p: TourState['pending']) => void
  setOpenPin: (id: string | null) => void
  reset: () => void
}

export const useTour = create<TourState>((set) => ({
  started: false,
  roomId: null,
  mode: 'walk',
  pending: null,
  openPin: null,
  editFurniture: false,
  setEditFurniture: (editFurniture) => set({ editFurniture }),
  start: () => set({ started: true }),
  setRoom: (roomId) => set({ roomId }),
  setMode: (mode) => set({ mode }),
  setPending: (pending) => set({ pending }),
  setOpenPin: (openPin) => set({ openPin }),
  reset: () => set({ started: false, roomId: null, mode: 'walk', pending: null, openPin: null }),
}))

export const isTouch = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches
