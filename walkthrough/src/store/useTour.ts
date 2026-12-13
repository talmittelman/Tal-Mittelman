import { create } from 'zustand'

interface TourState {
  started: boolean
  /** Mouse is captured (desktop pointer lock). */
  locked: boolean
  roomId: string | null
  start: () => void
  setLocked: (v: boolean) => void
  setRoom: (id: string | null) => void
}

export const useTour = create<TourState>((set) => ({
  started: false,
  locked: false,
  roomId: null,
  start: () => set({ started: true }),
  setLocked: (locked) => set({ locked }),
  setRoom: (roomId) => set({ roomId }),
}))

export const isTouch = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches
