// Line icons for trades and defect states, drawn in the same stroke as the plan.
import {
  AppWindow,
  BrickWall,
  Construction,
  DoorOpen,
  Droplets,
  Fence,
  Grid3x3,
  MapPin,
  Paintbrush,
  PaintRoller,
  ShowerHead,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import type { DefectStatus } from '../project/types'
import { DEFECT_STATUS } from '../project/inspection'

const TRADE: Record<string, LucideIcon> = {
  concrete: Construction,
  masonry: BrickWall,
  plaster: PaintRoller,
  tiling: Grid3x3,
  waterproofing: Droplets,
  plumbing: ShowerHead,
  electric: Zap,
  windows: AppWindow,
  doors: DoorOpen,
  railings: Fence,
  paint: Paintbrush,
  other: MapPin,
}

export function TradeIcon({ id, className }: { id: string; className?: string }) {
  const I = TRADE[id] ?? MapPin
  return <I className={className ?? 'size-5'} strokeWidth={1.75} aria-hidden />
}

/** Lifecycle glyph: an empty ring fills a quarter at a time as the defect moves toward closed. */
export function StatusGlyph({ status, size = 16 }: { status: DefectStatus; size?: number }) {
  const c = DEFECT_STATUS[status].color
  const step = { open: 0, contractor: 1, fixed: 2, verified: 3 }[status]
  const r = 6
  const arc = (frac: number) => {
    const a = frac * Math.PI * 2 - Math.PI / 2
    return `M8 8 L8 2 A${r} ${r} 0 ${frac > 0.5 ? 1 : 0} 1 ${8 + r * Math.cos(a)} ${8 + r * Math.sin(a)} Z`
  }
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-label={DEFECT_STATUS[status].name} role="img" className="shrink-0">
      {status === 'verified' ? (
        <>
          <circle cx="8" cy="8" r="7" fill={c} />
          <path d="M4.8 8.2 7 10.3 11.2 5.9" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </>
      ) : (
        <>
          <circle cx="8" cy="8" r="7" fill="none" stroke={c} strokeWidth="1.6" strokeDasharray={step === 0 ? '2.2 1.6' : undefined} />
          {step > 0 && <path d={arc(step / 3)} fill={c} />}
        </>
      )}
    </svg>
  )
}
