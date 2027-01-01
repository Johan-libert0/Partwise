import type { JSX } from 'react'

export type RibbonPoint = { label: string; value: number }
export default function ActivityRibbon<P extends RibbonPoint>(props: {
  data: P[]; label: string; unit?: string; index?: number; defaultIndex?: number; onIndexChange?: (index: number, point: P) => void
  formatValue?: (v: number) => string; color?: string; width?: number | string; height?: number; strokeWidth?: number
  rounded?: boolean; showGrid?: boolean; showDelta?: boolean; showRange?: boolean; className?: string
  domain?: [number, number]; formatScale?: (v: number) => string; delta?: { value: number; text: string } | null; onRelease?: () => void; marks?: { at: number; label: string; title: string; url: string }[]
}): JSX.Element | null
