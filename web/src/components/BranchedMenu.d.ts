import type { ComponentProps, JSX } from 'react'
import type { HugeiconsIcon } from '@hugeicons/react'

export type MenuIcon = ComponentProps<typeof HugeiconsIcon>['icon']
export type MenuItem = { value: string; label: string; href: string; icon?: MenuIcon }
export type MenuSection = { label: string; children: MenuItem[] }
export default function BranchedMenu(props: {
  items: MenuSection[]; label: string; active?: string; defaultOpen?: number | number[]
  onSelect?: (value: string, item: MenuItem) => void; onToggle?: (index: number, open: boolean) => void
  color?: string; accentColor?: string; lineColor?: string; width?: number; rowHeight?: number; indent?: number; trunk?: number
  radius?: number; lineWidth?: number; fontSize?: number; drawDuration?: number; foldDuration?: number; className?: string
}): JSX.Element
