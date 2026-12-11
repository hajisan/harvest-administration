import type { ReactNode } from 'react'
import { Icon, type Glyph } from './Icon'

interface Props {
  tone: 'ok' | 'warn' | 'danger' | 'neutral'
  /** Always an icon and a word, so colour never carries the meaning alone. */
  icon: Glyph
  children: ReactNode
}

/** A small status mark for one thing (StatusBadge in the design system). */
export function StatusBadge({ tone, icon, children }: Props) {
  return (
    <span className={`hv-badge hv-badge-${tone}`}>
      <Icon icon={icon} />
      {children}
    </span>
  )
}
