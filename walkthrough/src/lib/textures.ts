// Procedural floor textures drawn on a canvas at startup: no image files to download, and each
// finish is one function to tweak. One texture tile covers TILE_M meters of floor.
import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three'
import type { FloorFinish } from '../data/plan'

export const TILE_M: Record<FloorFinish, number> = { oak: 2.4, porcelain: 1.2, tile: 0.9, deck: 1.8 }

const cache = new Map<FloorFinish, CanvasTexture>()

// Deterministic noise so the floor looks the same on every load.
function rng(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
}

function draw(finish: FloorFinish): HTMLCanvasElement {
  const S = 1024
  const c = document.createElement('canvas')
  c.width = c.height = S
  const g = c.getContext('2d')!
  const rand = rng(finish.length * 7919 + 17)

  if (finish === 'oak' || finish === 'deck') {
    const rows = finish === 'oak' ? 12 : 8
    const h = S / rows
    const base = finish === 'oak' ? [184, 146, 104] : [128, 98, 72]
    for (let r = 0; r < rows; r++) {
      let x = -rand() * S * 0.5
      while (x < S) {
        const len = S * (finish === 'oak' ? 0.45 + rand() * 0.4 : 1.2)
        const k = 0.86 + rand() * 0.22
        g.fillStyle = `rgb(${base[0] * k},${base[1] * k},${base[2] * k})`
        g.fillRect(x, r * h, len, h)
        // Grain streaks.
        for (let i = 0; i < 14; i++) {
          g.strokeStyle = `rgba(60,38,20,${0.04 + rand() * 0.06})`
          g.lineWidth = 1 + rand() * 2
          const y = r * h + rand() * h
          g.beginPath()
          g.moveTo(x, y)
          g.bezierCurveTo(x + len * 0.3, y + (rand() - 0.5) * 6, x + len * 0.6, y + (rand() - 0.5) * 6, x + len, y)
          g.stroke()
        }
        g.fillStyle = finish === 'oak' ? 'rgba(50,32,18,0.35)' : 'rgba(20,14,8,0.7)'
        g.fillRect(x, r * h, 2, h) // board end joint
        x += len
      }
      g.fillStyle = finish === 'oak' ? 'rgba(50,32,18,0.3)' : 'rgba(20,14,8,0.75)'
      g.fillRect(0, r * h, S, finish === 'oak' ? 2 : 6) // seam between boards
    }
  } else {
    // Porcelain: large light tiles. Tile: smaller, cooler bathroom tiles.
    const n = finish === 'porcelain' ? 2 : 3
    const t = S / n
    const base = finish === 'porcelain' ? [214, 208, 198] : [196, 202, 204]
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const k = 0.97 + rand() * 0.06
        g.fillStyle = `rgb(${base[0] * k},${base[1] * k},${base[2] * k})`
        g.fillRect(i * t, j * t, t, t)
        for (let s = 0; s < 400; s++) {
          g.fillStyle = `rgba(120,110,100,${rand() * 0.05})`
          g.fillRect(i * t + rand() * t, j * t + rand() * t, 2 + rand() * 6, 2 + rand() * 6)
        }
      }
    g.fillStyle = 'rgba(120,115,108,0.85)'
    for (let i = 0; i <= n; i++) {
      g.fillRect(i * t - 2, 0, 4, S)
      g.fillRect(0, i * t - 2, S, 4)
    }
  }
  return c
}

export function floorTexture(finish: FloorFinish, maxAnisotropy: number) {
  let tex = cache.get(finish)
  if (!tex) {
    tex = new CanvasTexture(draw(finish))
    tex.wrapS = tex.wrapT = RepeatWrapping
    tex.colorSpace = SRGBColorSpace
    tex.anisotropy = maxAnisotropy
    cache.set(finish, tex)
  }
  return tex
}
