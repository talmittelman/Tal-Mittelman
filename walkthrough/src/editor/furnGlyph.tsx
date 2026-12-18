// Plan symbols for furniture, as on an architect's sheet: a sofa has arms and a back, a bed has
// pillows, a bath has its basin. Drawn centred on 0,0 in a w × d box (back edge at -d/2, front at +d/2).
import type { FurnitureKind } from '../data/plan'

export function FurnGlyph({ kind, w, d, sw, stroke, fill = 'none' }: { kind: FurnitureKind; w: number; d: number; sw: number; stroke: string; fill?: string }) {
  const x0 = -w / 2
  const y0 = -d / 2
  const p = { fill: 'none', stroke, strokeWidth: sw, vectorEffect: 'non-scaling-stroke' as const }
  const box = (x: number, y: number, bw: number, bh: number, rx = Math.min(bw, bh) * 0.12) => <rect x={x} y={y} width={Math.max(bw, 0)} height={Math.max(bh, 0)} rx={rx} {...p} />
  const outline = <rect x={x0} y={y0} width={w} height={d} rx={Math.min(w, d) * 0.08} fill={fill} stroke={stroke} strokeWidth={sw} vectorEffect="non-scaling-stroke" />
  const arm = Math.min(w * 0.12, d * 0.22)
  const back = d * 0.24
  switch (kind) {
    case 'sofa':
    case 'bench':
      return (
        <g>
          {outline}
          {box(x0, y0, w, back, 0)}
          {box(x0, y0, arm, d, 0)}
          {box(-x0 - arm, y0, arm, d, 0)}
          <line x1={0} y1={y0 + back} x2={0} y2={-y0} {...p} />
        </g>
      )
    case 'sectional':
      return (
        <g>
          <path d={`M${x0} ${y0}H${-x0}V${y0 + d * 0.55}H${x0 + w * 0.34}V${-y0}H${x0}Z`} fill={fill} {...{ stroke, strokeWidth: sw, vectorEffect: 'non-scaling-stroke' }} />
          <path d={`M${x0} ${y0 + d * 0.2}H${-x0}M${x0 + w * 0.12} ${y0 + d * 0.2}V${-y0}`} {...p} />
        </g>
      )
    case 'armchair':
      return (
        <g>
          {outline}
          {box(x0, y0, w, back, 0)}
          {box(x0, y0, w * 0.2, d, 0)}
          {box(-x0 - w * 0.2, y0, w * 0.2, d, 0)}
        </g>
      )
    case 'bed':
    case 'bunkBed':
    case 'crib': {
      const pw = kind === 'bed' && w > 1.2 * d * 0.6 ? 2 : 1
      const gap = w * 0.06
      const pwid = (w - gap * (pw + 1)) / pw
      return (
        <g>
          {outline}
          {Array.from({ length: pw }, (_, i) => box(x0 + gap + i * (pwid + gap), y0 + d * 0.05, pwid, d * 0.14))}
          <line x1={x0} y1={y0 + d * 0.28} x2={-x0} y2={y0 + d * 0.28} {...p} />
        </g>
      )
    }
    case 'diningTable':
    case 'desk': {
      const cw = Math.min(w * 0.22, 0.45)
      return (
        <g>
          {box(x0 + w * 0.1, y0 + d * 0.18, w * 0.8, d * 0.64)}
          {kind === 'diningTable' &&
            [-1, 1].flatMap((s) => [-1, 1].map((t) => box(t * w * 0.2 - cw / 2, s > 0 ? -y0 - d * 0.16 : y0, cw, d * 0.16)))}
        </g>
      )
    }
    case 'coffeeTable':
    case 'tvUnit':
    case 'sideboard':
    case 'counter':
    case 'island':
    case 'dresser':
    case 'nightstand':
    case 'bookcase':
    case 'shelf':
    case 'wardrobe':
      return (
        <g>
          {outline}
          {kind === 'counter' && (
            <>
              <circle cx={x0 + w * 0.2} cy={0} r={Math.min(d * 0.2, w * 0.06)} {...p} />
              <circle cx={x0 + w * 0.33} cy={0} r={Math.min(d * 0.2, w * 0.06)} {...p} />
              {box(-x0 - w * 0.3, y0 + d * 0.2, w * 0.18, d * 0.6)}
            </>
          )}
          {kind === 'wardrobe' && <line x1={0} y1={y0} x2={0} y2={-y0} {...p} />}
          {kind === 'tvUnit' && <line x1={x0 + w * 0.2} y1={y0 + d * 0.2} x2={-x0 - w * 0.2} y2={y0 + d * 0.2} {...p} strokeWidth={sw * 2} />}
        </g>
      )
    case 'rug':
      return (
        <g>
          <rect x={x0} y={y0} width={w} height={d} fill={fill} stroke={stroke} strokeWidth={sw} vectorEffect="non-scaling-stroke" />
          {box(x0 + w * 0.08, y0 + d * 0.1, w * 0.84, d * 0.8, 0)}
        </g>
      )
    case 'bathtub':
      return (
        <g>
          {outline}
          <rect x={x0 + w * 0.1} y={y0 + d * 0.12} width={w * 0.8} height={d * 0.76} rx={Math.min(w, d) * 0.35} {...p} />
        </g>
      )
    case 'toilet':
      return (
        <g>
          {box(x0, y0, w, d * 0.28)}
          <ellipse cx={0} cy={y0 + d * 0.62} rx={w * 0.42} ry={d * 0.34} {...p} />
        </g>
      )
    case 'vanity':
      return (
        <g>
          {outline}
          <ellipse cx={0} cy={0} rx={w * 0.3} ry={d * 0.3} {...p} />
        </g>
      )
    case 'plant':
    case 'lamp':
    case 'floorLamp':
    case 'pouf':
      return (
        <g>
          <circle cx={0} cy={0} r={Math.min(w, d) / 2} fill={fill} stroke={stroke} strokeWidth={sw} vectorEffect="non-scaling-stroke" />
          {kind !== 'pouf' && <circle cx={0} cy={0} r={Math.min(w, d) / 5} {...p} />}
        </g>
      )
    case 'chair':
    case 'officeChair':
      return (
        <g>
          {outline}
          {box(x0, y0, w, d * 0.2, 0)}
        </g>
      )
    default:
      return (
        <g>
          {outline}
          {d > w * 0.15 && <line x1={x0} y1={y0 + d * 0.18} x2={-x0} y2={y0 + d * 0.18} {...p} />}
        </g>
      )
  }
}
